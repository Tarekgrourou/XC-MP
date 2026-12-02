//! Headless Stage 3 bench and verifier.
//!   scanbench cold        <lib> <db>   fresh database, cold scan, index build
//!   scanbench incremental <lib> <db>   boot scan with no changes
//!   scanbench mutate      <lib> <db>   retag 100, add 200, delete 50 (test library only), then incremental scan
//!   scanbench verify      <lib> <db>   compare the database with <lib>/manifest.json
//!   scanbench search      <lib> <db>   filter / search and row-fetch timings
//!   scanbench real        <dir>        read every file in a real folder (read-only) and report failures
use rusqlite::params;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::Instant;
use xcmp_lib::{db, library, scan, tags};

fn pct(mut v: Vec<f64>) -> Value {
    if v.is_empty() {
        return json!({ "n": 0 });
    }
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let q = |p: f64| (v[((p * v.len() as f64) as usize).min(v.len() - 1)] * 100.0).round() / 100.0;
    json!({ "n": v.len(), "p50": q(0.5), "p95": q(0.95), "p99": q(0.99), "max": q(1.0) })
}

fn is_testlib(lib: &Path) -> bool {
    lib.join(".xcmp-testlib").exists()
}

fn music_root(lib: &Path) -> PathBuf {
    if lib.join("Music").exists() { lib.join("Music") } else { lib.to_path_buf() }
}

fn scan(dbp: &Path, lib: &Path, cold: bool) -> Value {
    let mut c = db::open(dbp).unwrap();
    let root = music_root(lib);
    let id = scan::add_source(&c, &root.to_string_lossy()).unwrap();
    let paused = AtomicBool::new(false);
    let stats = scan::scan_source(&mut c, id, &root, cold, &paused, &|_| {}).unwrap();
    drop(c);
    let lib_ = library::Library::open(dbp).unwrap();
    let (index_ms, n) = lib_.rebuild().unwrap();
    json!({ "stats": stats, "indexBuildMs": index_ms, "indexedTracks": n })
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let cmd = args.get(1).map(String::as_str).unwrap_or("");
    let lib = PathBuf::from(args.get(2).cloned().unwrap_or_default());
    let dbp = PathBuf::from(args.get(3).cloned().unwrap_or_else(|| "scanbench.db".into()));
    let out = match cmd {
        "cold" => {
            for ext in ["", "-wal", "-shm"] {
                let _ = std::fs::remove_file(format!("{}{ext}", dbp.display()));
            }
            scan(&dbp, &lib, true)
        }
        "incremental" => scan(&dbp, &lib, false),
        "mutate" => mutate(&lib, &dbp),
        "verify" => verify(&lib, &dbp),
        "search" => search(&dbp),
        "art" => art(&lib, &dbp),
        "seed-history" => seed_history(&dbp),
        "home" => home_bench(&dbp),
        "lyrics" => lyrics_check(&lib),
        "real" => real(&lib),
        "dump" => dump(&lib),
        _ => {
            eprintln!("usage: scanbench cold|incremental|mutate|verify|search <lib> <db> · scanbench real <dir>");
            std::process::exit(2);
        }
    };
    println!("{}", serde_json::to_string_pretty(&out).unwrap());
}

fn verify(lib: &Path, dbp: &Path) -> Value {
    let m: Value = serde_json::from_str(&std::fs::read_to_string(lib.join("manifest.json")).unwrap()).unwrap();
    let c = db::open_reader(dbp).unwrap();
    let locked = lib.join("Locked").to_string_lossy().to_string();

    struct T { id: i64, album: Option<i64>, unsupported: bool, year: Option<i32>, disc: Option<u32>, track: Option<u32> }
    let mut by_path: HashMap<String, T> = HashMap::new();
    {
        let mut q = c.prepare("SELECT path, id, album_id, unsupported, year, disc, track_no FROM tracks").unwrap();
        let rows = q.query_map([], |r| Ok((r.get::<_, String>(0)?, T { id: r.get(1)?, album: r.get(2)?, unsupported: r.get::<_, i64>(3)? != 0, year: r.get(4)?, disc: r.get(5)?, track: r.get(6)? }))).unwrap();
        for r in rows { let (p, t) = r.unwrap(); by_path.insert(p, t); }
    }
    let mut artists: HashMap<i64, Vec<String>> = HashMap::new();
    {
        let mut q = c.prepare("SELECT ta.track_id, a.name FROM track_artists ta JOIN artists a ON a.id = ta.artist_id ORDER BY ta.track_id, ta.pos").unwrap();
        for r in q.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?))).unwrap() {
            let (t, a) = r.unwrap();
            artists.entry(t).or_default().push(a);
        }
    }
    let tracks_db = by_path.iter().filter(|(p, t)| !t.unsupported && !p.starts_with(&locked)).count();
    let unsupported_db = by_path.values().filter(|t| t.unsupported).count();

    // Albums: every intended album → exactly one album id; different intended albums → different ids.
    let (mut split, mut not_found, mut merged) = (Vec::new(), 0usize, 0usize);
    let mut owner: HashMap<i64, i64> = HashMap::new();
    for a in m["albums"].as_array().unwrap() {
        let mut ids = HashSet::new();
        for p in a["paths"].as_array().unwrap() {
            match by_path.get(p.as_str().unwrap()) {
                Some(t) => { ids.insert(t.album); }
                None => not_found += 1,
            }
        }
        if ids.len() > 1 { split.push(a["dir"].clone()); }
        for id in ids.into_iter().flatten() {
            let intended = a["id"].as_i64().unwrap();
            if let Some(prev) = owner.insert(id, intended) { if prev != intended { merged += 1; } }
        }
    }
    let albums_db: i64 = c.query_row("SELECT COUNT(*) FROM albums WHERE folder NOT LIKE ?1 || '%'", params![locked], |r| r.get(0)).unwrap();

    // Field checks: artists (split), year (malformed → NULL), disc / track.
    let (mut artist_bad, mut year_bad, mut num_bad, mut checked) = (Vec::new(), Vec::new(), 0usize, 0usize);
    for ch in m["checks"].as_array().unwrap() {
        let Some(t) = by_path.get(ch["path"].as_str().unwrap()) else { continue };
        checked += 1;
        let want = dedupe(ch["artists"].as_array().unwrap().iter().map(|v| v.as_str().unwrap().to_string()).collect());
        let got = artists.get(&t.id).cloned().unwrap_or_default();
        if got != want && artist_bad.len() < 10 { artist_bad.push(json!({ "path": ch["path"], "format": ch["format"], "want": want, "got": got })); }
        if got != want { /* counted below */ }
        let want_year = ch["year"].as_i64().map(|y| y as i32);
        if t.year != want_year && year_bad.len() < 10 { year_bad.push(json!({ "path": ch["path"], "want": want_year, "got": t.year })); }
        if t.disc != ch["disc"].as_u64().map(|d| d as u32) || t.track != ch["track"].as_u64().map(|d| d as u32) { num_bad += 1; }
    }
    let artist_mismatch = m["checks"].as_array().unwrap().iter().filter(|ch| {
        by_path.get(ch["path"].as_str().unwrap()).is_some_and(|t| {
            let want = dedupe(ch["artists"].as_array().unwrap().iter().map(|v| v.as_str().unwrap().to_string()).collect());
            artists.get(&t.id).cloned().unwrap_or_default() != want
        })
    }).count();
    let year_mismatch = m["checks"].as_array().unwrap().iter().filter(|ch| by_path.get(ch["path"].as_str().unwrap()).is_some_and(|t| t.year != ch["year"].as_i64().map(|y| y as i32))).count();

    json!({
        "tracks": { "expected": m["expected"]["tracks"], "db": tracks_db },
        "unsupported": { "expected": m["expected"]["unsupported"], "db": unsupported_db },
        "albums": { "expected": m["expected"]["albums"], "db": albums_db, "intendedAlbumsSplit": split.len(), "intendedAlbumsMerged": merged, "pathsNotInDb": not_found, "splitExamples": split.iter().take(5).collect::<Vec<_>>() },
        "fieldChecks": { "checked": checked, "artistMismatches": artist_mismatch, "yearMismatches": year_mismatch, "discTrackMismatches": num_bad, "artistExamples": artist_bad, "yearExamples": year_bad },
    })
}

/// The generator can list the same guest twice; the scanner (correctly) keeps each artist once.
fn dedupe(v: Vec<String>) -> Vec<String> {
    let mut seen = HashSet::new();
    v.into_iter().filter(|a| seen.insert(a.to_lowercase())).collect()
}

fn mutate(lib: &Path, dbp: &Path) -> Value {
    assert!(is_testlib(lib), "refusing to modify a folder without the .xcmp-testlib marker");
    use lofty::config::WriteOptions;
    use lofty::file::TaggedFileExt;
    use lofty::prelude::*;
    let root = music_root(lib);
    let mut flacs: Vec<PathBuf> = walkdir::WalkDir::new(&root).into_iter().filter_map(Result::ok)
        .filter(|e| e.path().extension().is_some_and(|x| x == "flac") && !e.path().to_string_lossy().contains("Awkward"))
        .map(|e| e.into_path()).collect();
    flacs.sort();
    let step = flacs.len() / 400;
    let (retag, rest): (Vec<_>, Vec<_>) = flacs.iter().step_by(step).take(350).enumerate().partition(|(i, _)| *i < 100);
    let (copy, delete): (Vec<_>, Vec<_>) = rest.into_iter().partition(|(i, _)| *i < 300);
    for (_, p) in &retag {
        let mut f = lofty::read_from_path(p).unwrap();
        if let Some(tag) = f.primary_tag_mut() { tag.set_title("Retagged by scanbench".into()); }
        f.save_to_path(p, WriteOptions::default()).unwrap();
    }
    let added_dir = root.join("Added by scanbench");
    std::fs::create_dir_all(&added_dir).unwrap();
    for (i, p) in &copy { std::fs::copy(p, added_dir.join(format!("{i:03} copy.flac"))).unwrap(); }
    for (_, p) in &delete { std::fs::remove_file(p).unwrap(); }
    let r = scan(dbp, lib, false);
    let c = db::open_reader(dbp).unwrap();
    let retitled: i64 = c.query_row("SELECT COUNT(*) FROM tracks WHERE title = 'Retagged by scanbench'", [], |r| r.get(0)).unwrap();
    let missing: i64 = c.query_row("SELECT COUNT(*) FROM tracks WHERE missing = 1", [], |r| r.get(0)).unwrap();
    json!({ "changes": { "retagged": retag.len(), "added": copy.len(), "deleted": delete.len() }, "scan": r, "after": { "tracksWithNewTitle": retitled, "tracksMarkedMissing": missing } })
}

fn search(dbp: &Path) -> Value {
    let lib = library::Library::open(dbp).unwrap();
    let (index_ms, n) = lib.rebuild().unwrap();
    let sort = library::SortSpec { key: library::SortKey::Artist, dir: 1 };
    let t = Instant::now();
    lib.query(sort, "", false, 0, 200).unwrap();
    let first_sort_ms = t.elapsed().as_secs_f64() * 1000.0;
    let queries = [
        "lantern", "harbour", "salt road", "ghost", "okafor", "eloise", "velvet signal", "the", "sea", "glass house",
        "storm", "collection", "greatest hits", "box", "ليل", "مدينة", "夜", "風", "a", "gh", "lo", "sun/moon", "ac/dc", "zzzz",
        "rain frost", "night radio", "copper", "kestrel", "island", "marble city",
    ];
    let mut fts = Vec::new();
    let mut mem = Vec::new();
    let mut per_query = Vec::new();
    for round in 0..7 {
        for q in queries {
            let t = Instant::now();
            let v = lib.query(sort, q, false, 0, 200).unwrap();
            let total = t.elapsed().as_secs_f64() * 1000.0;
            if v.filter_path == "fts" { fts.push(total) } else { mem.push(total) }
            if round == 0 { per_query.push(json!({ "q": q, "path": v.filter_path, "matches": v.count, "ms": (total * 100.0).round() / 100.0 })); }
        }
    }
    // Row fetch: random 200-row windows of the full view.
    let v = lib.query(sort, "", false, 0, 200).unwrap();
    let mut fetch = Vec::new();
    let mut seed = 12345u64;
    for _ in 0..500 {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        let start = ((seed >> 33) as usize) % v.count.max(1);
        let start = start / 200 * 200;
        let t = Instant::now();
        let rows = lib.rows(v.view_id, start, 200).unwrap();
        assert!(!rows.is_empty());
        fetch.push(t.elapsed().as_secs_f64() * 1000.0);
    }
    // Sort columns (cold, then cached).
    let mut sorts = Vec::new();
    for key in [library::SortKey::Title, library::SortKey::Album, library::SortKey::Year, library::SortKey::Duration, library::SortKey::Format] {
        for _ in 0..2 {
            let v = lib.query(library::SortSpec { key, dir: 1 }, "", false, 0, 200).unwrap();
            sorts.push(json!({ "key": format!("{key:?}"), "cached": v.sort_cached, "sortMs": (v.sort_ms * 100.0).round() / 100.0 }));
        }
    }
    // 5A sort columns (cold, then cached).
    for key in [library::SortKey::Genre, library::SortKey::Bitrate, library::SortKey::SampleRate, library::SortKey::Plays, library::SortKey::Added,
                library::SortKey::LastPlayed, library::SortKey::Filename, library::SortKey::Path, library::SortKey::Size, library::SortKey::Library] {
        for _ in 0..2 {
            let v = lib.query(library::SortSpec { key, dir: 1 }, "", false, 0, 200).unwrap();
            sorts.push(json!({ "key": format!("{key:?}"), "cached": v.sort_cached, "sortMs": (v.sort_ms * 100.0).round() / 100.0 }));
        }
    }
    // 5A global search (Ctrl K): grouped artists / albums / tracks, 5 per group, ranked.
    let mut global = Vec::new();
    let mut global_q = Vec::new();
    for round in 0..7 {
        for q in queries {
            let t = Instant::now();
            let r = lib.search(q, 5).unwrap();
            let ms = t.elapsed().as_secs_f64() * 1000.0;
            global.push(ms);
            if round == 0 {
                global_q.push(json!({ "q": q, "artists": r.artists.len(), "albums": r.albums.len(), "tracks": r.track_total, "ms": (ms * 100.0).round() / 100.0 }));
            }
        }
    }
    // 5B albums: query per sort (cold then cached), filters, rows, detail.
    use xcmp_lib::albums::{AlbumSort, FormatFilter};
    let mut album_q = Vec::new();
    for key in [AlbumSort::Artist, AlbumSort::Title, AlbumSort::Year, AlbumSort::Added, AlbumSort::LastPlayed, AlbumSort::Plays] {
        for _ in 0..2 {
            let v = lib.albums_query(key, 1, FormatFilter::All, None, 0, 120);
            album_q.push(json!({ "key": format!("{key:?}"), "ms": (v.ms * 100.0).round() / 100.0, "count": v.count, "rail": v.rail.len() }));
        }
    }
    let mut album_filter = Vec::new();
    for f in [FormatFilter::Flac, FormatFilter::HiRes, FormatFilter::Lossy] {
        let v = lib.albums_query(AlbumSort::Artist, 1, f, None, 0, 120);
        album_filter.push(json!({ "filter": format!("{f:?}"), "ms": (v.ms * 100.0).round() / 100.0, "count": v.count }));
    }
    let av = lib.albums_query(AlbumSort::Artist, 1, FormatFilter::All, None, 0, 120);
    let mut album_rows = Vec::new();
    let mut album_detail = Vec::new();
    for i in 0..300usize {
        let start = (i * 7919) % av.count.max(1) / 60 * 60;
        let t = Instant::now();
        let rows = lib.albums_rows(av.view_id, start, 60);
        album_rows.push(t.elapsed().as_secs_f64() * 1000.0);
        if i < 100 {
            if let Some(a) = rows.first() {
                let t = Instant::now();
                lib.album_detail(a.id).unwrap();
                album_detail.push(t.elapsed().as_secs_f64() * 1000.0);
            }
        }
    }
    // 5C artists: query per sort (cold then cached), filter, detail
    use xcmp_lib::artists::ArtistSort;
    let mut artist_q = Vec::new();
    for key in [ArtistSort::Name, ArtistSort::Plays, ArtistSort::Recent, ArtistSort::Added] {
        for _ in 0..2 {
            let v = lib.artists_query(key, 1, "", 0, 120);
            artist_q.push(json!({ "key": format!("{key:?}"), "ms": (v.ms * 100.0).round() / 100.0, "count": v.count, "rail": v.rail.len() }));
        }
    }
    let fv = lib.artists_query(ArtistSort::Name, 1, "har", 0, 120);
    let all_artists = lib.artists_query(ArtistSort::Name, 1, "", 0, 100_000);
    let mut artist_detail = Vec::new();
    for a in all_artists.rows.iter().step_by((all_artists.rows.len() / 100).max(1)).take(100) {
        let t = Instant::now();
        lib.artist_detail(a.id).unwrap();
        artist_detail.push(t.elapsed().as_secs_f64() * 1000.0);
    }
    json!({ "indexBuildMs": index_ms, "tracks": n, "firstArtistSortMs": first_sort_ms,
            "artists": { "count": all_artists.count, "query": artist_q, "filterMs": (fv.ms * 100.0).round() / 100.0, "filterCount": fv.count, "detail": pct(artist_detail) },
            "albums": { "count": av.count, "query": album_q, "filters": album_filter, "rows60": pct(album_rows), "detail": pct(album_detail) },
            "filterFts": pct(fts), "filterMemory": pct(mem), "rowFetch200": pct(fetch), "queries": per_query, "sorts": sorts,
            "globalSearch": pct(global), "globalQueries": global_q })
}

/// 5B: every album through the real thumbnail service (2 threads), checked against <lib>/art-manifest.json.
/// Pass 1 generates (cold), pass 2 is served from the cache.
fn art(libdir: &Path, dbp: &Path) -> Value {
    use std::sync::mpsc;
    use xcmp_lib::art::{ArtService, Reply};
    let expect: HashMap<String, Value> = serde_json::from_str(&std::fs::read_to_string(libdir.join("art-manifest.json")).unwrap()).unwrap();
    let norm = |s: &str| s.replace('/', "\\").to_lowercase();
    let expect: HashMap<String, Value> = expect.into_iter().map(|(k, v)| (norm(&k), v)).collect();
    let lib = std::sync::Arc::new(library::Library::open(dbp).unwrap());
    lib.rebuild().unwrap();
    let albums: Vec<(i64, String)> = {
        let c = db::open_reader(dbp).unwrap();
        let mut st = c.prepare("SELECT id, folder FROM albums ORDER BY id").unwrap();
        st.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().map(|r| r.unwrap()).collect()
    };
    let dir = dbp.with_extension("art");
    let _ = std::fs::remove_dir_all(&dir);
    // "Never during a library scan": while the scan flag is up, requests answer "later" and nothing is made.
    let scanning = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(true));
    let flag = scanning.clone();
    let svc = ArtService::start(lib.clone(), dir, std::sync::Arc::new(move || flag.load(std::sync::atomic::Ordering::Relaxed)));
    let during_scan = {
        let (tx, rx) = mpsc::channel();
        for (id, _) in albums.iter().take(40) {
            let tx = tx.clone();
            svc.request(*id, 256, Box::new(move |r| { let _ = tx.send(matches!(r, Reply::Later)); }));
        }
        drop(tx);
        let later = rx.iter().filter(|l| *l).count();
        json!({ "requests": 40, "later": later, "made": svc.stats.made.load(std::sync::atomic::Ordering::Relaxed), "cacheBytes": svc.cache_bytes() })
    };
    scanning.store(false, std::sync::atomic::Ordering::Relaxed);
    let run = |pass: &str| {
        let t = Instant::now();
        let mut out: HashMap<i64, &'static str> = HashMap::new();
        let mut req_ms = Vec::new();
        for chunk in albums.chunks(48) {
            let (tx, rx) = mpsc::channel();
            for (id, _) in chunk {
                let (tx, id, t0) = (tx.clone(), *id, Instant::now());
                svc.request(id, 256, Box::new(move |r| {
                    let k = match r { Reply::Image(_) => "image", Reply::None => "none", Reply::Later => "later" };
                    let _ = tx.send((id, k, t0.elapsed().as_secs_f64() * 1000.0));
                }));
            }
            drop(tx);
            for (id, k, ms) in rx {
                out.insert(id, k);
                req_ms.push(ms);
            }
        }
        let wall = t.elapsed().as_secs_f64();
        (pass.to_string(), out, wall, req_ms)
    };
    let (_, first, wall1, _) = run("cold");
    let made = svc.stats.made.load(std::sync::atomic::Ordering::Relaxed);
    let made_ms: Vec<f64> = svc.stats.made_us.lock().unwrap().iter().map(|u| *u as f64 / 1000.0).collect();
    let (_, second, wall2, hit_ms) = run("cached");
    // check against the manifest (kind recorded in album_art)
    let kinds: HashMap<i64, String> = {
        let c = db::open_reader(dbp).unwrap();
        let mut st = c.prepare("SELECT album_id, kind FROM album_art").unwrap();
        st.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).unwrap().map(|r| r.unwrap()).collect()
    };
    let (mut ok, mut wrong, mut unlisted) = (0, Vec::new(), 0);
    let mut cases: HashMap<String, Value> = HashMap::new();
    for (id, folder) in &albums {
        let got = kinds.get(id).cloned().unwrap_or_else(|| "?".into());
        match expect.get(&norm(folder)) {
            Some(e) => {
                let want = e["expect"].as_str().unwrap();
                let case = e["case"].as_str().unwrap();
                if case != "bulk" {
                    cases.insert(format!("{case}#{id}"), json!({ "expect": want, "got": got, "reply": first.get(id) }));
                }
                if got == want { ok += 1 } else { wrong.push(json!({ "album": id, "folder": folder, "expect": want, "got": got })) }
            }
            None => unlisted += 1,
        }
    }
    let count = |m: &HashMap<i64, &str>, k: &str| m.values().filter(|v| **v == k).count();
    json!({
        "albums": albums.len(),
        "duringScan": during_scan,
        "cold": { "wallS": (wall1 * 100.0).round() / 100.0, "images": count(&first, "image"), "none": count(&first, "none"), "later": count(&first, "later"),
                  "made": made, "perThumbMs": pct(made_ms), "thumbsPerS": (made as f64 / wall1 * 10.0).round() / 10.0 },
        "cached": { "wallS": (wall2 * 100.0).round() / 100.0, "images": count(&second, "image"), "none": count(&second, "none"), "requestMs": pct(hit_ms) },
        "cacheBytes": svc.cache_bytes(),
        "manifest": { "ok": ok, "wrong": wrong.len(), "wrongSample": wrong.into_iter().take(10).collect::<Vec<_>>(), "unlisted": unlisted },
        "edgeCases": cases,
    })
}

/// 5C test data: dated play events so every Home section has something to show. Throwaway databases only:
/// refuses the app's own database (under com.xcmp.desktop) and any database not in a temp / scratch folder.
fn seed_history(dbp: &Path) -> Value {
    let p = dbp.to_string_lossy().to_lowercase().replace('\\', "/");
    if p.contains("com.xcmp.desktop") || !(p.contains("/temp/") || p.contains("scratch")) {
        eprintln!("seed-history: refusing {p}: throwaway databases only (temp / scratch folders)");
        std::process::exit(3);
    }
    let c = db::open(dbp).unwrap();
    let now = db::now_ms();
    let day = 86_400_000i64;
    // albums in album-id order with their tracks in album order
    let mut st = c.prepare("SELECT album_id, id FROM tracks WHERE album_id IS NOT NULL AND missing = 0 AND unsupported = 0 ORDER BY album_id, COALESCE(disc, 1), track_no, path").unwrap();
    let mut albums: Vec<(i64, Vec<i64>)> = Vec::new();
    for r in st.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))).unwrap() {
        let (a, t) = r.unwrap();
        match albums.last_mut() {
            Some((id, v)) if *id == a => v.push(t),
            _ => albums.push((a, vec![t])),
        }
    }
    let albums: Vec<(i64, Vec<i64>)> = albums.into_iter().filter(|(_, v)| v.len() >= 4).collect();
    let tx = c.unchecked_transaction().unwrap();
    let mut n = 0usize;
    let mut ins = |t: i64, at: i64| {
        tx.execute("INSERT INTO play_events(track_id, played_at) VALUES (?1, ?2)", params![t, at]).unwrap();
        n += 1;
    };
    let pick = |k: usize| &albums[(k * 7919) % albums.len()];
    // unfinished this week: 4 albums, stopped partway, 1–5 days ago
    for k in 0..4 {
        let (_, tr) = pick(k);
        let stop = tr.len() / 2;
        for (i, t) in tr.iter().take(stop).enumerate() {
            ins(*t, now - (k as i64 + 1) * day + i as i64 * 240_000);
        }
    }
    // heavy rotation: 10 albums played fully several times over the last 25 days
    for k in 4..14 {
        let (_, tr) = pick(k);
        for rep in 0..(14 - k) {
            for (i, t) in tr.iter().enumerate() {
                ins(*t, now - ((rep * 2 + 7) as i64) * day + i as i64 * 240_000);
            }
        }
    }
    // rediscover: 8 albums last played 200–600 days ago
    for k in 14..22 {
        let (_, tr) = pick(k);
        for (i, t) in tr.iter().enumerate() {
            ins(*t, now - (200 + (k as i64 - 14) * 50) * day + i as i64 * 240_000);
        }
    }
    drop(ins);
    tx.commit().unwrap();
    json!({ "playEvents": n, "albumsWithHistory": 22 })
}

/// 5C: every lyrics fixture through the real reader, checked against <lib>/lyrics-manifest.json.
fn lyrics_check(libdir: &Path) -> Value {
    let m: HashMap<String, String> = serde_json::from_str(&std::fs::read_to_string(libdir.join("lyrics-manifest.json")).unwrap()).unwrap();
    let (mut ok, mut wrong, mut ms) = (0, Vec::new(), Vec::new());
    for (path, case) in &m {
        let t = Instant::now();
        let l = xcmp_lib::lyrics::read(Path::new(path));
        ms.push(t.elapsed().as_secs_f64() * 1000.0);
        let got = match &l {
            None => "none",
            Some(l) if l.synced => "synced",
            Some(_) => "plain",
        };
        let want = match case.as_str() {
            "lrc" | "lrc-offset-tags" => "synced",
            "empty" => "none",
            _ => "plain",
        };
        if got == want { ok += 1 } else { wrong.push(json!({ "path": path, "case": case, "got": got })) }
    }
    // a file without lyrics, and a missing file
    let none = xcmp_lib::lyrics::read(Path::new("Z:/does/not/exist.flac")).is_none();
    json!({ "files": m.len(), "ok": ok, "wrong": wrong, "readMs": pct(ms), "missingFileIsNone": none })
}

fn home_bench(dbp: &Path) -> Value {
    let lib = library::Library::open(dbp).unwrap();
    lib.rebuild().unwrap();
    let mut ms = Vec::new();
    let mut last = None;
    for _ in 0..20 {
        let t = Instant::now();
        last = Some(lib.home().unwrap());
        ms.push(t.elapsed().as_secs_f64() * 1000.0);
    }
    let h = last.unwrap();
    json!({ "homeMs": pct(ms), "cont": h.cont.is_some(), "unfinished": h.unfinished.len(), "rotation": h.rotation.len(), "favorites": h.favorites.len(),
            "artistsBack": h.artists_back.len(), "added": h.added.len(), "addedTotal": h.added_total, "rediscover": h.rediscover.len(), "plays30": h.plays30 })
}

fn real(dir: &Path) -> Value {
    let mut by_codec: HashMap<String, usize> = HashMap::new();
    let mut failures = Vec::new();
    let (mut n, mut no_title, mut no_artist, mut no_album, mut bad_year) = (0, 0, 0, 0, 0);
    let t = Instant::now();
    for e in walkdir::WalkDir::new(dir).into_iter().filter_map(Result::ok) {
        if !e.file_type().is_file() || !tags::is_audio_ext(e.path()) { continue; }
        n += 1;
        match tags::read(e.path()) {
            tags::ReadResult::Ok(p) => {
                *by_codec.entry(p.codec.clone().unwrap_or_else(|| "?".into())).or_default() += 1;
                if p.title.is_none() { no_title += 1 }
                if p.artists.is_empty() { no_artist += 1 }
                if p.album.is_none() { no_album += 1 }
                if p.year.is_none() { bad_year += 1 }
            }
            tags::ReadResult::Unsupported { codec, reason } => failures.push(json!({ "path": e.path().to_string_lossy(), "codec": codec, "reason": reason })),
        }
    }
    json!({ "files": n, "ms": t.elapsed().as_millis(), "byCodec": by_codec, "failures": failures,
            "missingFields": { "title": no_title, "artist": no_artist, "album": no_album, "yearMissingOrMalformed": bad_year } })
}

/// Every tag item lofty returns for one file (debugging tag reads).
fn dump(path: &Path) -> Value {
    use lofty::file::TaggedFileExt;
    let f = lofty::probe::Probe::open(path).unwrap().guess_file_type().unwrap().read();
    match f {
        Ok(f) => {
            let tags: Vec<Value> = f.tags().iter().map(|t| json!({
                "type": format!("{:?}", t.tag_type()),
                "items": t.items().map(|i| json!([format!("{:?}", i.key()), format!("{:?}", i.value())])).collect::<Vec<_>>()
            })).collect();
            json!({ "fileType": format!("{:?}", f.file_type()), "tags": tags, "parsed": format!("{:?}", tags::read(path)) })
        }
        Err(e) => json!({ "error": e.to_string(), "parsed": format!("{:?}", tags::read(path)) }),
    }
}
