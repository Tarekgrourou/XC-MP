//! Album artwork thumbnails (Stage 5B), served to the UI as `xcart://album/<id>?s=<px>`.
//!
//! - Source, from the user's files only: a folder image first (cover / folder / front / albumart*), then the
//!   embedded front cover of the album's first readable track (next track if missing or unreadable).
//! - Cache key = source path + size + mtime: the thumbnail file name carries all three, and the source is
//!   re-checked on every request, so changed art regenerates. "No art" is remembered with a probe
//!   (folder mtime + newest track mtime) and looked for again when that changes.
//! - A drive that is offline (the album's folder can't be reached): covers made before are still served, and nothing
//!   is recorded.
//! - Lazy: only requested thumbnails are made (the grid asks for visible cards). At most 2 worker threads,
//!   newest request first, older requests beyond 64 are dropped (the card asks again when it is shown).
//! - Never during a library scan: generation waits; cached thumbnails are still served.
//! - Files outside the library (Open with: temporary queue entries, negative ids) use the same source rule and the
//!   same thumbnail files. Nothing about them goes in the database, and they do not wait for a scan (a file opened
//!   while the app starts would otherwise stay blank through the boot scan).
//! - Decoding has explicit limits (dimensions and memory). A failed, oversized or tiny image is "no art",
//!   never an error or a panic.

use crate::db;
use crate::library::Library;
use image::{ImageReader, Limits};
use lofty::config::ParseOptions;
use lofty::file::TaggedFileExt;
use lofty::picture::PictureType;
use lofty::probe::Probe;
use rusqlite::{params, OptionalExtension};
use std::collections::{HashMap, VecDeque};
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Instant, UNIX_EPOCH};

/// Thumbnail edge sizes: cards (256), large grid tiles at 3–4 across (512, CR-05) and headers (600).
/// 256 and 600 are made together on first request; 512 only when a large tile asks for it.
pub const SIZES: [u32; 3] = [256, 512, 600];
const LARGE_TILE: u32 = 512;

/// The cached size that serves a request for `px`.
pub fn size_for(px: u32) -> u32 {
    SIZES.into_iter().find(|s| px <= *s).unwrap_or(SIZES[SIZES.len() - 1])
}
const MAX_SIDE: u32 = 8000;
const MAX_ALLOC: u64 = 192 * 1024 * 1024;
/// Images smaller than this on either side are treated as no art (tracking pixels, broken placeholders).
const MIN_SIDE: u32 = 16;
const QUEUE_CAP: usize = 64;
/// Lookups waiting for a thread; past this the oldest is told to ask again (a fast drag through a big grid).
const LOOK_CAP: usize = 1024;
const WORKERS: usize = 2;
const FOLDER_NAMES: [&str; 4] = ["cover", "folder", "front", "albumart"];
const IMAGE_EXT: [&str; 4] = ["jpg", "jpeg", "png", "webp"];

pub enum Reply {
    /// JPEG bytes
    Image(Vec<u8>),
    /// the album has no usable art: the UI shows the disc placeholder
    None,
    /// not now (scan running or dropped from the queue): the UI shows the placeholder and asks again later
    Later,
}

type Respond = Box<dyn FnOnce(Reply) + Send>;

struct Job {
    /// album id; negative: a temporary entry (`loose`)
    album: i64,
    px: u32,
    respond: Respond,
}

#[derive(Default)]
pub struct Stats {
    pub made: AtomicU64,
    pub made_us: Mutex<Vec<u64>>,
    pub hits: AtomicU64,
    pub none: AtomicU64,
    pub dropped: AtomicU64,
    pub later: AtomicU64,
}

pub struct ArtService {
    lib: Arc<Library>,
    dir: PathBuf,
    scanning: Arc<dyn Fn() -> bool + Send + Sync>,
    /// asked for: is it in the cache?
    looks: Mutex<VecDeque<Job>>,
    look_cv: Condvar,
    /// to be made
    queue: Mutex<VecDeque<Job>>,
    cv: Condvar,
    loose: Mutex<HashMap<i64, Loose>>,
    pub stats: Stats,
    /// M12: connections not in use now; opening one for every cover costs more than the lookup
    readers: Mutex<Vec<rusqlite::Connection>>,
    writer: Mutex<Option<rusqlite::Connection>>,
    opened: AtomicUsize,
}

/// A file outside the library, by its temporary queue id.
struct Loose {
    path: PathBuf,
    /// "no art" was the answer at this probe (folder mtime + file mtime)
    none_at: Option<i64>,
}

#[derive(Clone)]
struct Source {
    kind: &'static str,
    path: PathBuf,
    size: i64,
    mtime: i64,
}

fn stamp(p: &Path) -> Option<(i64, i64)> {
    let md = std::fs::metadata(p).ok()?;
    let mtime = md.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as i64;
    Some((md.len() as i64, mtime))
}

/// Can the album's folder be reached? Not when its drive is offline.
fn folder_there(c: &rusqlite::Connection, album: i64) -> bool {
    c.query_row("SELECT folder FROM albums WHERE id = ?1", params![album], |r| r.get::<_, String>(0)).is_ok_and(|f| Path::new(&f).is_dir())
}

/// FNV-1a 64: a stable hash of the source path for the thumbnail file name.
fn fnv(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in s.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x0100_0000_01b3);
    }
    h
}

/// A borrowed connection; it goes back when dropped.
struct Reader<'a>(&'a ArtService, Option<rusqlite::Connection>);

impl std::ops::Deref for Reader<'_> {
    type Target = rusqlite::Connection;
    fn deref(&self) -> &rusqlite::Connection {
        self.1.as_ref().expect("connection")
    }
}

impl Drop for Reader<'_> {
    fn drop(&mut self) {
        if let Ok(mut free) = self.0.readers.lock() {
            free.extend(self.1.take());
        }
    }
}

/// Waits for a job: newest first, the cards the user is looking at now.
fn next(queue: &Mutex<VecDeque<Job>>, cv: &Condvar) -> Job {
    let mut q = queue.lock().unwrap();
    loop {
        if let Some(j) = q.pop_back() {
            return j;
        }
        q = cv.wait(q).unwrap();
    }
}

impl ArtService {
    pub fn start(lib: Arc<Library>, dir: PathBuf, scanning: Arc<dyn Fn() -> bool + Send + Sync>) -> Arc<ArtService> {
        let _ = std::fs::create_dir_all(&dir);
        let s = Arc::new(ArtService { lib, dir, scanning, looks: Mutex::new(VecDeque::new()), look_cv: Condvar::new(), queue: Mutex::new(VecDeque::new()), cv: Condvar::new(), loose: Mutex::new(HashMap::new()), stats: Stats::default(), readers: Mutex::new(Vec::new()), writer: Mutex::new(None), opened: Default::default() });
        for i in 0..WORKERS {
            let s2 = s.clone();
            std::thread::Builder::new().name(format!("art-{i}")).spawn(move || s2.work()).expect("art worker");
            let s2 = s.clone();
            std::thread::Builder::new().name(format!("art-look-{i}")).spawn(move || s2.look()).expect("art lookup");
        }
        s
    }

    pub fn cache_dir(&self) -> &Path {
        &self.dir
    }

    fn thumb_path(&self, src: &Source, px: u32) -> PathBuf {
        self.dir.join(format!("{:016x}-{}-{}-{}.jpg", fnv(&src.path.to_string_lossy()), src.size, src.mtime, px))
    }

    /// A file outside the library got the temporary queue id `id` (negative): its art can be requested by that id.
    pub fn add_loose(&self, id: i64, path: &Path) {
        self.loose.lock().unwrap().insert(id, Loose { path: path.to_path_buf(), none_at: None });
    }

    /// Only hands the request over (H11): the lookup reads the database and the file dates, which may sit on a slow
    /// disk, and this is called on the window's thread.
    pub fn request(self: &Arc<Self>, album: i64, px: u32, respond: Respond) {
        let job = Job { album, px: size_for(px), respond };
        // a temporary entry has no database row to look up: the worker looks for its thumbnail
        let (queue, cv, cap) = if album < 0 { (&self.queue, &self.cv, QUEUE_CAP) } else { (&self.looks, &self.look_cv, LOOK_CAP) };
        self.push(queue, cv, cap, job);
    }

    fn look(self: Arc<Self>) {
        loop {
            let job = next(&self.looks, &self.look_cv);
            let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| self.answer(job)));
        }
    }

    /// Answer from the cache when the recorded source is unchanged; otherwise queue a job.
    fn answer(&self, job: Job) {
        let Job { album, px, respond } = job;
        match self.cached(album, px) {
            Some(Reply::Image(b)) => {
                self.stats.hits.fetch_add(1, Ordering::Relaxed);
                return respond(Reply::Image(b));
            }
            Some(Reply::None) => {
                self.stats.none.fetch_add(1, Ordering::Relaxed);
                return respond(Reply::None);
            }
            _ => {}
        }
        if (self.scanning)() {
            self.stats.later.fetch_add(1, Ordering::Relaxed);
            return respond(Reply::Later);
        }
        self.push(&self.queue, &self.cv, QUEUE_CAP, Job { album, px, respond });
    }

    fn push(&self, queue: &Mutex<VecDeque<Job>>, cv: &Condvar, cap: usize, job: Job) {
        let dropped = {
            let mut q = queue.lock().unwrap();
            q.push_back(job);
            if q.len() > cap { q.pop_front() } else { None }
        };
        cv.notify_one();
        if let Some(j) = dropped {
            self.stats.dropped.fetch_add(1, Ordering::Relaxed);
            (j.respond)(Reply::Later);
        }
    }

    fn reader(&self) -> Option<Reader<'_>> {
        let free = self.readers.lock().unwrap().pop();
        let c = match free {
            Some(c) => c,
            None => {
                self.opened.fetch_add(1, Ordering::Relaxed);
                db::open_reader(self.lib.db_path()).ok()?
            }
        };
        Some(Reader(self, Some(c)))
    }

    fn cached(&self, album: i64, px: u32) -> Option<Reply> {
        let c = self.reader()?;
        let row: (String, Option<String>, Option<i64>, Option<i64>, i64) = c
            .query_row("SELECT kind, src_path, src_size, src_mtime, probe FROM album_art WHERE album_id = ?1", params![album], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
            })
            .optional()
            .ok()??;
        let (kind, path, size, mtime, probe) = row;
        if kind == "none" {
            return (probe == self.probe(&c, album) || !folder_there(&c, album)).then_some(Reply::None);
        }
        let path = PathBuf::from(path?);
        let Some((s, m)) = stamp(&path) else {
            if folder_there(&c, album) {
                return None; // the image is gone: look for another
            }
            // M14: the drive is offline. The cover made before is still right, under the name it was recorded with
            let src = Source { kind: "", path, size: size?, mtime: mtime? };
            return std::fs::read(self.thumb_path(&src, px)).ok().map(Reply::Image);
        };
        if Some(s) != size || Some(m) != mtime {
            return None; // source changed: regenerate
        }
        let src = Source { kind: if kind == "folder" { "folder" } else { "embedded" }, path, size: s, mtime: m };
        // A folder image may have been added since an embedded cover was found: folder art wins.
        if src.kind == "embedded" && self.probe(&c, album) != probe {
            return None;
        }
        std::fs::read(self.thumb_path(&src, px)).ok().map(Reply::Image)
    }

    /// Folder mtime + newest track mtime: changes when art files are added or tracks are retagged.
    fn probe(&self, c: &rusqlite::Connection, album: i64) -> i64 {
        let (folder, newest): (String, i64) = c
            .query_row("SELECT al.folder, COALESCE(MAX(t.mtime), 0) FROM albums al LEFT JOIN tracks t ON t.album_id = al.id WHERE al.id = ?1", params![album], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .unwrap_or_default();
        let fm = stamp(Path::new(&folder)).map_or(0, |s| s.1);
        fm.wrapping_mul(31).wrapping_add(newest)
    }

    fn work(self: Arc<Self>) {
        loop {
            let job = next(&self.queue, &self.cv);
            if job.album >= 0 && (self.scanning)() {
                self.stats.later.fetch_add(1, Ordering::Relaxed);
                (job.respond)(Reply::Later);
                continue;
            }
            // A cache hit may have appeared since the job was queued (same album at another size, or twice).
            let cached = if job.album < 0 { self.cached_loose(job.album, job.px) } else { self.cached(job.album, job.px) };
            if let Some(Reply::Image(b)) = cached {
                self.stats.hits.fetch_add(1, Ordering::Relaxed);
                (job.respond)(Reply::Image(b));
                continue;
            }
            let t = Instant::now();
            let reply = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| if job.album < 0 { self.make_loose(job.album, job.px) } else { self.make(job.album, job.px) })).unwrap_or(Reply::None);
            match &reply {
                Reply::Image(_) => {
                    self.stats.made.fetch_add(1, Ordering::Relaxed);
                    self.stats.made_us.lock().unwrap().push(t.elapsed().as_micros() as u64);
                }
                Reply::None => {
                    self.stats.none.fetch_add(1, Ordering::Relaxed);
                }
                Reply::Later => {}
            }
            (job.respond)(reply);
        }
    }

    fn make(&self, album: i64, px: u32) -> Reply {
        let Some(c) = self.reader() else { return Reply::Later };
        let probe = self.probe(&c, album);
        let folder: Option<String> = c.query_row("SELECT folder FROM albums WHERE id = ?1", params![album], |r| r.get(0)).ok();
        let Some(folder) = folder else { return Reply::None };
        let tracks: Vec<(String, bool)> = c
            .prepare("SELECT path, missing FROM tracks WHERE album_id = ?1 ORDER BY COALESCE(disc, 1), track_no, path")
            .and_then(|mut st| st.query_map(params![album], |r| Ok((r.get(0)?, r.get(1)?)))?.collect())
            .unwrap_or_default();
        drop(c);

        let there = Path::new(&folder).is_dir();
        let files = tracks.into_iter().filter(|t| !t.1).map(|t| PathBuf::from(t.0));
        let made = find_art(Path::new(&folder), files).and_then(|(src, img)| self.write_thumbs(&src, &img, px).map(|out| (src, out)));
        let Some((src, out)) = made else {
            if there {
                self.record(album, None, probe);
            } // else the drive is offline: nothing is known about its cover (M14)
            return Reply::None;
        };
        self.record(album, Some(&src), probe);
        Reply::Image(out)
    }

    /// Temporary entry: the thumbnail of the source `find_art` would pick, when that file is unchanged. None: make it
    /// (a better candidate without a thumbnail may be new, or unreadable).
    fn cached_loose(&self, id: i64, px: u32) -> Option<Reply> {
        let path = self.loose.lock().unwrap().get(&id)?.path.clone();
        let src = folder_candidates(path.parent()?).into_iter().next().unwrap_or(path);
        let (size, mtime) = stamp(&src)?;
        std::fs::read(self.thumb_path(&Source { kind: "", path: src, size, mtime }, px)).ok().map(Reply::Image)
    }

    fn make_loose(&self, id: i64, px: u32) -> Reply {
        let Some((path, none_at)) = self.loose.lock().unwrap().get(&id).map(|l| (l.path.clone(), l.none_at)) else { return Reply::None };
        let Some(folder) = path.parent() else { return Reply::None };
        let at = |p: &Path| stamp(p).map_or(0, |s| s.1);
        let probe = at(folder).wrapping_mul(31).wrapping_add(at(&path));
        if none_at == Some(probe) {
            return Reply::None;
        }
        match find_art(folder, std::iter::once(path.clone())).and_then(|(src, img)| self.write_thumbs(&src, &img, px)) {
            Some(out) => Reply::Image(out),
            None => {
                if let Some(l) = self.loose.lock().unwrap().get_mut(&id) {
                    l.none_at = Some(probe);
                }
                Reply::None
            }
        }
    }

    /// Writes the thumbnail files of a source and returns the one asked for. None: the image can't be encoded.
    fn write_thumbs(&self, src: &Source, img: &image::DynamicImage, px: u32) -> Option<Vec<u8>> {
        let mut out = Vec::new();
        for size in SIZES {
            if size == LARGE_TILE && px != LARGE_TILE {
                continue; // only for large grid tiles: keeps scan-time work and disk use as in 1.0
            }
            // make the sizes from one decode; the large ones are cheap once the image is in memory
            let thumb = if img.width() > size || img.height() > size { img.thumbnail(size, size) } else { img.clone() };
            let mut buf = Vec::new();
            let enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 85);
            if thumb.to_rgb8().write_with_encoder(enc).is_err() {
                return None;
            }
            let path = self.thumb_path(src, size);
            let tmp = path.with_extension("tmp");
            if std::fs::write(&tmp, &buf).is_ok() {
                let _ = std::fs::rename(&tmp, &path);
            }
            if size == px {
                out = buf;
            }
        }
        Some(out)
    }

    fn record(&self, album: i64, src: Option<&Source>, probe: i64) {
        let mut w = self.writer.lock().unwrap();
        if w.is_none() {
            self.opened.fetch_add(1, Ordering::Relaxed);
            *w = db::open(self.lib.db_path()).ok();
        }
        let Some(c) = w.as_ref() else { return };
        let _ = match src {
            Some(s) => c.execute(
                "INSERT OR REPLACE INTO album_art(album_id, kind, src_path, src_size, src_mtime, probe) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![album, s.kind, s.path.to_string_lossy(), s.size, s.mtime, probe],
            ),
            None => c.execute("INSERT OR REPLACE INTO album_art(album_id, kind, probe) VALUES (?1, 'none', ?2)", params![album, probe]),
        };
    }

    /// Settings › Clear artwork cache: removes every thumbnail (only the cache's own .jpg files). They are made again
    /// from the music files when next shown. Returns the bytes freed.
    pub fn clear_cache(&self) -> u64 {
        let Ok(dir) = std::fs::read_dir(&self.dir) else { return 0 };
        dir.flatten()
            .filter(|e| e.path().extension().is_some_and(|x| x == "jpg"))
            .filter_map(|e| {
                let len = e.metadata().map(|m| m.len()).unwrap_or(0);
                std::fs::remove_file(e.path()).ok().map(|_| len)
            })
            .sum()
    }

    /// Size of the thumbnail cache on disk (Settings › Library, gate report).
    pub fn cache_bytes(&self) -> u64 {
        std::fs::read_dir(&self.dir).map(|d| d.flatten().filter_map(|e| e.metadata().ok()).map(|m| m.len()).sum()).unwrap_or(0)
    }
}

/// The art of a folder of tracks: its first readable folder image, else the cover in the first track that has one.
fn find_art(folder: &Path, tracks: impl Iterator<Item = PathBuf>) -> Option<(Source, image::DynamicImage)> {
    for p in folder_candidates(folder) {
        if let (Some((size, mtime)), Ok(bytes)) = (stamp(&p), std::fs::read(&p)) {
            if let Some(img) = decode(&bytes) {
                return Some((Source { kind: "folder", path: p, size, mtime }, img));
            }
        }
    }
    for p in tracks {
        let Some((size, mtime)) = stamp(&p) else { continue };
        let Some(bytes) = embedded_cover(&p) else { continue };
        return decode(&bytes).map(|img| (Source { kind: "embedded", path: p, size, mtime }, img)); // first readable track only
    }
    None
}

/// Folder images by name priority. Album folders named "CD1" / "Disc 2" also look one level up.
fn folder_candidates(folder: &Path) -> Vec<PathBuf> {
    let mut dirs = vec![folder.to_path_buf()];
    let name = folder.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    let disc_folder = ["cd", "disc", "disk"].iter().any(|p| name.strip_prefix(p).is_some_and(|r| r.trim().chars().next().is_some_and(|c| c.is_ascii_digit())));
    if disc_folder {
        if let Some(parent) = folder.parent() {
            dirs.push(parent.to_path_buf());
        }
    }
    let mut out = Vec::new();
    for d in dirs {
        let Ok(entries) = std::fs::read_dir(&d) else { continue };
        let mut found: Vec<(usize, PathBuf)> = entries
            .flatten()
            .filter_map(|e| {
                let p = e.path();
                let ext = p.extension()?.to_string_lossy().to_lowercase();
                if !IMAGE_EXT.contains(&ext.as_str()) {
                    return None;
                }
                let stem = p.file_stem()?.to_string_lossy().to_lowercase();
                let rank = FOLDER_NAMES.iter().position(|n| stem == *n || (*n == "albumart" && stem.starts_with(n)))?;
                Some((rank, p))
            })
            .collect();
        found.sort();
        out.extend(found.into_iter().map(|(_, p)| p));
    }
    out
}

/// Front cover (or the first picture) embedded in an audio file; None when unreadable.
fn embedded_cover(path: &Path) -> Option<Vec<u8>> {
    let opts = ParseOptions::new().read_cover_art(true).read_properties(false);
    let tagged = Probe::open(path).ok()?.options(opts).guess_file_type().ok()?.read().ok()?;
    let mut first: Option<Vec<u8>> = None;
    for tag in tagged.tags() {
        for pic in tag.pictures() {
            if pic.pic_type() == PictureType::CoverFront {
                return Some(pic.data().to_vec());
            }
            if first.is_none() {
                first = Some(pic.data().to_vec());
            }
        }
    }
    first
}

/// Decode with explicit limits. Oversized, corrupt or tiny images → None.
pub fn decode(bytes: &[u8]) -> Option<image::DynamicImage> {
    let mut reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format().ok()?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_SIDE);
    limits.max_image_height = Some(MAX_SIDE);
    limits.max_alloc = Some(MAX_ALLOC);
    reader.limits(limits);
    let img = reader.decode().ok()?;
    (img.width() >= MIN_SIDE && img.height() >= MIN_SIDE).then_some(img)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn jpeg(w: u32, h: u32) -> Vec<u8> {
        let img = image::RgbImage::from_fn(w, h, |x, y| image::Rgb([(x % 256) as u8, (y % 256) as u8, 128]));
        let mut buf = Vec::new();
        image::DynamicImage::ImageRgb8(img).write_with_encoder(image::codecs::jpeg::JpegEncoder::new(&mut buf)).unwrap();
        buf
    }

    #[test]
    fn decode_limits() {
        assert!(decode(&jpeg(300, 200)).is_some()); // non-square
        assert!(decode(&jpeg(1, 1)).is_none()); // tiny → no art
        assert!(decode(b"not an image at all").is_none()); // corrupt
        let mut cut = jpeg(400, 400);
        cut.truncate(cut.len() / 3);
        let _ = decode(&cut); // truncated: the lenient JPEG decoder may return the readable part; never panics
    }

    #[test]
    fn requested_sizes_map_to_cached_ones() {
        assert_eq!(size_for(64), 256);
        assert_eq!(size_for(256), 256);
        assert_eq!(size_for(300), 512);
        assert_eq!(size_for(512), 512);
        assert_eq!(size_for(600), 600);
        assert_eq!(size_for(2000), 600);
    }

    #[test]
    fn fnv_is_stable() {
        assert_eq!(fnv("a"), 0xaf63dc4c8601ec8c);
    }

    /// A FLAC with no audio frames: STREAMINFO, then an embedded front cover when given.
    fn flac(cover: Option<&[u8]>) -> Vec<u8> {
        let mut f = b"fLaC".to_vec();
        let info = [0x10, 0, 0x10, 0, 0, 0, 0, 0, 0, 0, 0x0A, 0xC4, 0x42, 0xF0, 0, 0, 0, 0].into_iter().chain([0u8; 16]);
        f.extend([if cover.is_some() { 0 } else { 0x80 }, 0, 0, 34]);
        f.extend(info);
        if let Some(c) = cover {
            let mut b = Vec::new();
            b.extend(3u32.to_be_bytes());
            b.extend(10u32.to_be_bytes());
            b.extend(b"image/jpeg");
            b.extend([0u8; 20]); // no description, size and depth unset
            b.extend((c.len() as u32).to_be_bytes());
            b.extend(c);
            f.push(0x86);
            f.extend(&(b.len() as u32).to_be_bytes()[1..]);
            f.extend(b);
        }
        f
    }

    fn ask(s: &Arc<ArtService>, id: i64) -> Reply {
        let (tx, rx) = std::sync::mpsc::channel();
        s.request(id, 256, Box::new(move |r| drop(tx.send(r))));
        rx.recv_timeout(std::time::Duration::from_secs(20)).unwrap()
    }

    /// Width of the thumbnail: the test covers differ only in size.
    fn width(r: Reply) -> Option<u32> {
        match r {
            Reply::Image(b) => Some(decode(&b).unwrap().width()),
            Reply::None => None,
            Reply::Later => panic!("later"),
        }
    }

    /// M12: covers reuse a few database connections; each request used to open its own.
    #[test]
    fn covers_share_a_few_connections() {
        let root = std::env::temp_dir().join(format!("xcmp-artconn-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("a")).unwrap();
        std::fs::write(root.join("a/cover.jpg"), jpeg(60, 60)).unwrap();
        let lib = Arc::new(Library::open(&root.join("library.db")).unwrap());
        let c = db::open(lib.db_path()).unwrap();
        for id in 1..=20 {
            c.execute("INSERT INTO albums(id, gkey, title, folder) VALUES (?1, 'k' || ?1, 'In', ?2)", params![id, root.join("a").to_string_lossy()]).unwrap();
        }
        let s = ArtService::start(lib.clone(), root.join("art"), Arc::new(|| false));
        for _ in 0..2 {
            for id in 1..=20 {
                assert_eq!(width(ask(&s, id)), Some(60));
            }
        }
        let n = s.opened.load(Ordering::Relaxed);
        assert!(n <= WORKERS * 2 + 1, "{n} connections opened");
        drop(c);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// H11: asking for a cover only hands the work over, also when its thumbnail is there already. The lookup reads the
    /// database and the file dates (a sleeping disk takes seconds).
    #[test]
    fn a_request_never_works_on_the_callers_thread() {
        let root = std::env::temp_dir().join(format!("xcmp-artthread-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("a")).unwrap();
        std::fs::write(root.join("a/cover.jpg"), jpeg(60, 60)).unwrap();
        let lib = Arc::new(Library::open(&root.join("library.db")).unwrap());
        let c = db::open(lib.db_path()).unwrap();
        c.execute("INSERT INTO albums(id, gkey, title, folder) VALUES (1, 'k', 'In', ?1)", params![root.join("a").to_string_lossy()]).unwrap();
        let scan = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let sc = scan.clone();
        let s = ArtService::start(lib.clone(), root.join("art"), Arc::new(move || sc.load(Ordering::Relaxed)));
        assert_eq!(width(ask(&s, 1)), Some(60));
        scan.store(true, Ordering::Relaxed); // made covers are shown during a scan too, more of them than the queue holds
        let (tx, rx) = std::sync::mpsc::channel();
        for _ in 0..QUEUE_CAP * 3 {
            let tx = tx.clone();
            s.request(1, 256, Box::new(move |r| tx.send((std::thread::current().id(), matches!(r, Reply::Image(_)))).unwrap()));
        }
        drop(tx);
        let got: Vec<_> = rx.iter().collect();
        assert_eq!(got.len(), QUEUE_CAP * 3);
        assert!(got.iter().all(|g| g.1), "covers that exist are never dropped");
        assert!(got.iter().all(|g| g.0 != std::thread::current().id()), "not on the caller's thread");
        drop(c);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// M14: with the drive offline, or the folder gone, a cover made before is still served, and it is not forgotten.
    #[test]
    fn covers_stay_while_the_drive_is_offline() {
        let root = std::env::temp_dir().join(format!("xcmp-artoff-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("a")).unwrap();
        std::fs::create_dir_all(root.join("b")).unwrap();
        std::fs::write(root.join("a/cover.jpg"), jpeg(60, 60)).unwrap();
        std::fs::write(root.join("b/t.flac"), flac(Some(&jpeg(40, 40)))).unwrap(); // embedded cover
        let lib = Arc::new(Library::open(&root.join("library.db")).unwrap());
        let c = db::open(lib.db_path()).unwrap();
        for (id, d) in [(1, "a"), (2, "b")] {
            c.execute("INSERT INTO albums(id, gkey, title, folder) VALUES (?1, 'k' || ?1, 'In', ?2)", params![id, root.join(d).to_string_lossy()]).unwrap();
        }
        c.execute("INSERT INTO sources(id, path) VALUES (1, ?1)", params![root.to_string_lossy()]).unwrap();
        c.execute("INSERT INTO tracks(id, source_id, path, size, mtime, added_at, title, album_id) VALUES (1, 1, ?1, 1, 1, 0, 'T', 2)", params![root.join("b/t.flac").to_string_lossy()]).unwrap();
        let s = ArtService::start(lib.clone(), root.join("art"), Arc::new(|| false));
        assert_eq!([1, 2].map(|i| width(ask(&s, i))), [Some(60), Some(40)]);
        let recorded = || c.query_row("SELECT group_concat(kind) FROM album_art", [], |r| r.get::<_, String>(0)).unwrap();
        let before = recorded();
        for d in ["a", "b"] {
            std::fs::rename(root.join(d), root.join(format!("{d}-off"))).unwrap();
        }
        assert_eq!([1, 2].map(|i| width(ask(&s, i))), [Some(60), Some(40)], "served from the cache");
        s.clear_cache();
        assert_eq!([1, 2].map(|i| width(ask(&s, i))), [None, None], "nothing cached: the placeholder");
        assert_eq!(recorded(), before, "an offline album is never written down as having no cover");
        for d in ["a", "b"] {
            std::fs::rename(root.join(format!("{d}-off")), root.join(d)).unwrap();
        }
        assert_eq!([1, 2].map(|i| width(ask(&s, i))), [Some(60), Some(40)], "back online: made again");
        // the folder is there and its cover is not: really no art
        std::fs::remove_file(root.join("a/cover.jpg")).unwrap();
        assert_eq!(width(ask(&s, 1)), None);
        drop(c);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn files_outside_the_library() {
        let root = std::env::temp_dir().join(format!("xcmp-loose-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        for d in ["embedded", "folder", "none", "lib"] {
            std::fs::create_dir_all(root.join(d)).unwrap();
            std::fs::write(root.join(d).join("a.flac"), flac((d != "none").then(|| jpeg(40, 40)).as_deref())).unwrap();
        }
        std::fs::write(root.join("folder/folder.jpg"), jpeg(60, 60)).unwrap(); // wins over the embedded cover
        let lib = Arc::new(Library::open(&root.join("library.db")).unwrap());
        let c = db::open(lib.db_path()).unwrap();
        c.execute("INSERT INTO albums(id, gkey, title, folder) VALUES (1, 'k', 'In', ?1)", params![root.join("folder").to_string_lossy()]).unwrap();
        // a scan is running: only library art waits for it
        let scan = Arc::new(std::sync::atomic::AtomicBool::new(true));
        let start = || {
            let sc = scan.clone();
            let s = ArtService::start(lib.clone(), root.join("art"), Arc::new(move || sc.load(Ordering::Relaxed)));
            for (i, d) in ["embedded", "folder", "none"].iter().enumerate() {
                s.add_loose(-1 - i as i64, &root.join(d).join("a.flac"));
            }
            s
        };
        let s = start();
        assert!(matches!(ask(&s, 1), Reply::Later));
        assert_eq!([-1, -2, -3, -9].map(|i| width(ask(&s, i))), [Some(40), Some(60), None, None]);
        // next run: the same thumbnail files answer, nothing is made again
        let s = start();
        assert_eq!([-1, -2].map(|i| width(ask(&s, i))), [Some(40), Some(60)]);
        assert_eq!((s.stats.hits.load(Ordering::Relaxed), s.stats.made.load(Ordering::Relaxed)), (2, 0));
        // art added later is found
        std::fs::write(root.join("none/cover.jpg"), jpeg(80, 80)).unwrap();
        assert_eq!(width(ask(&s, -3)), Some(80));
        // library album: as before, and the only one recorded in the database; the music folders are untouched
        scan.store(false, Ordering::Relaxed);
        assert_eq!(width(ask(&s, 1)), Some(60));
        assert_eq!(c.query_row("SELECT COUNT(*), MIN(album_id) FROM album_art", [], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?))).unwrap(), (1, 1));
        assert_eq!(std::fs::read_dir(root.join("embedded")).unwrap().count(), 1);
        drop(c);
        let _ = std::fs::remove_dir_all(&root);
    }
}
