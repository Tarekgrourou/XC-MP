//! Stage 4 gate tests for the playback engine.
//!   playtest gapless  <fixtures>   offline capture of the sine pairs (44.1 kHz bit-exact, 48 kHz resampled)
//!   playtest seekacc  <fixtures>   sample-accurate seek on the 10-hour FLAC (block index in the audio), MP3 position
//!   playtest storm    <fixtures>   300 random seeks + 50-seek scrub through the whole engine (capture sink)
//!   playtest loss     <fixtures>   S-10 on the real default device at volume 0: lost → paused → resume at position
//!   playtest loopback <fixtures>   real device + WASAPI loopback recording of the sine pair (audible, quiet)
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Receiver};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use xcmp_lib::audio::decode::Source;
use xcmp_lib::audio::engine::{Engine, Event, Feed, PlayItem, Sink, State};

struct ListFeed(Vec<PlayItem>);
impl Feed for ListFeed {
    fn next_after(&self, seq: u64) -> Option<PlayItem> {
        self.0.iter().find(|i| i.seq == seq + 1).cloned()
    }
    fn unplayable(&self, item: &PlayItem, reason: &str) {
        eprintln!("unplayable {}: {reason}", item.path.display());
    }
}

fn items(paths: &[PathBuf], duration_ms: u64) -> Vec<PlayItem> {
    paths.iter().enumerate().map(|(i, p)| PlayItem { seq: i as u64 + 1, track_id: i as i64 + 1, path: p.clone(), gain: 1.0, duration_ms }).collect()
}

fn engine(sink: Sink, list: Vec<PlayItem>) -> (Engine, Receiver<Event>) {
    let (tx, rx) = channel();
    let tx = Mutex::new(tx);
    let e = Engine::start(sink, Arc::new(ListFeed(list)), Box::new(move |ev| {
        let _ = tx.lock().unwrap().send(ev);
    }));
    (e, rx)
}

fn wait_for(rx: &Receiver<Event>, timeout: Duration, mut pred: impl FnMut(&Event) -> bool) -> bool {
    let t0 = Instant::now();
    while t0.elapsed() < timeout {
        if let Ok(ev) = rx.recv_timeout(Duration::from_millis(50)) {
            if pred(&ev) {
                return true;
            }
        }
    }
    false
}

fn pct(mut v: Vec<f64>) -> Value {
    if v.is_empty() {
        return json!({ "n": 0 });
    }
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let q = |p: f64| (v[((p * v.len() as f64) as usize).min(v.len() - 1)] * 100.0).round() / 100.0;
    json!({ "n": v.len(), "p50": q(0.5), "p95": q(0.95), "max": q(1.0) })
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let fx = PathBuf::from(args.get(2).cloned().unwrap_or_else(|| "D:\\XCMP-Fixtures".into()));
    let out = match args.get(1).map(String::as_str) {
        Some("gapless") => gapless(&fx),
        Some("seekacc") => seekacc(&fx),
        Some("storm") => storm(&fx),
        Some("loss") => loss(&fx),
        Some("loopback") => loopback(&fx),
        Some("playcount") => playcount(&fx),
        Some("probe") => {
            let mut r = Vec::new();
            for e in std::fs::read_dir(&fx).unwrap().flatten() {
                let p = e.path();
                let res = Source::open(&p).map(|s| format!("ok {} Hz {} ch {:?} frames", s.rate, s.channels, s.total_frames)).unwrap_or_else(|e| e);
                r.push(json!({ "file": p.file_name().map(|f| f.to_string_lossy().to_string()), "result": res }));
            }
            json!(r)
        }
        _ => {
            eprintln!("usage: playtest gapless|seekacc|storm|loss|loopback <fixtures>");
            std::process::exit(2);
        }
    };
    println!("{}", serde_json::to_string_pretty(&out).unwrap());
}

/// Offline render through the whole engine; compares with the ideal sine.
fn render(paths: &[PathBuf], rate: u32) -> Vec<f32> {
    let buf = Arc::new(Mutex::new(Vec::new()));
    let (e, rx) = engine(Sink::Capture { rate, channels: 2, out: buf.clone(), realtime: false }, items(paths, 20_000));
    e.set_volume(1.0, false);
    e.play(items(paths, 20_000)[0].clone(), 0, false);
    let ended = wait_for(&rx, Duration::from_secs(60), |ev| matches!(ev, Event::Ended { .. }));
    assert!(ended, "engine did not reach the end");
    drop(e);
    let v = buf.lock().unwrap().clone();
    v
}

fn analyse(out: &[f32], rate: u32, split_src: u64, total_src: u64) -> Value {
    let frames = out.len() / 2;
    let expected = (total_src as u128 * rate as u128 / 44_100) as usize;
    let amp = 16383.0 / 32768.0;
    let ideal = |n: usize| ((2.0 * std::f64::consts::PI * 440.0 * n as f64 / rate as f64).sin() * amp) as f32;
    // the first 5 ms are the engine's fade-in, the very end may carry resampler ringing: compare the middle
    let skip = (rate as f64 * 0.01) as usize;
    let split = (split_src as u128 * rate as u128 / 44_100) as usize;
    let mut max_err = 0f32;
    let mut max_err_boundary = 0f32;
    let mut max_err_at = 0usize;
    for n in skip..frames.saturating_sub(skip) {
        let e = (out[n * 2] - ideal(n)).abs().max((out[n * 2 + 1] - ideal(n)).abs());
        if e > max_err {
            max_err = e;
            max_err_at = n;
        }
        if n + 200 > split && n < split + 200 {
            max_err_boundary = max_err_boundary.max(e);
        }
    }
    // largest second difference (a click shows up as a spike) at the boundary vs elsewhere
    let d2 = |n: usize| (out[(n + 1) * 2] - 2.0 * out[n * 2] + out[(n - 1) * 2]).abs();
    let d2_boundary = (split.saturating_sub(50)..(split + 50).min(frames - 1)).map(d2).fold(0f32, f32::max);
    let d2_typical = (skip..frames - skip).step_by(97).map(d2).fold(0f32, f32::max);
    let db = |x: f32| if x <= 0.0 { -200.0 } else { 20.0 * (x as f64 / amp as f64).log10() };
    // best-fit constant delay (in output samples) and the error left after removing it
    let fit = |d: f64| {
        let mut m = 0f64;
        for n in (skip..frames.saturating_sub(skip)).step_by(7) {
            let ideal_d = (2.0 * std::f64::consts::PI * 440.0 * (n as f64 - d) / rate as f64).sin() * amp as f64;
            m = m.max((out[n * 2] as f64 - ideal_d).abs());
        }
        m
    };
    let mut best = (0.0f64, f64::MAX);
    let mut d = -3.0;
    while d <= 3.0 {
        let e = fit(d);
        if e < best.1 {
            best = (d, e);
        }
        d += 0.005;
    }
    json!({
        "rate": rate, "framesOut": frames, "framesExpected": expected,
        "maxErrorDbRelToSine": (db(max_err) * 10.0).round() / 10.0, "maxErrorAtFrame": max_err_at,
        "boundaryFrame": split, "maxErrorAroundBoundaryDb": (db(max_err_boundary) * 10.0).round() / 10.0,
        "secondDiffAtBoundary": d2_boundary, "secondDiffMaxElsewhere": d2_typical,
        "bestFitDelaySamples": (best.0 * 1000.0).round() / 1000.0, "errorAfterDelayDb": (db(best.1 as f32) * 10.0).round() / 10.0,
    })
}

fn gapless(fx: &Path) -> Value {
    let meta: Value = serde_json::from_str(&std::fs::read_to_string(fx.join("gapless/split.json")).unwrap()).unwrap();
    let (split, total) = (meta["split"].as_u64().unwrap(), meta["total"].as_u64().unwrap());
    let g = fx.join("gapless");
    let mut res = Vec::new();
    for (name, pair) in [("flac", ["sine-a.flac", "sine-b.flac"]), ("wav", ["sine-a.wav", "sine-b.wav"]), ("flac→wav", ["sine-a.flac", "sine-b.wav"])] {
        for rate in [44_100u32, 48_000] {
            let out = render(&[g.join(pair[0]), g.join(pair[1])], rate);
            let mut a = analyse(&out, rate, split, total);
            a["pair"] = json!(name);
            res.push(a);
        }
    }
    json!(res)
}

fn seekacc(fx: &Path) -> Value {
    let meta: Value = serde_json::from_str(&std::fs::read_to_string(fx.join("seek/long.json")).unwrap()).unwrap();
    let blocks = meta["flac"]["blocks"].as_u64().unwrap();
    let path = fx.join("seek/long-10h.flac");
    let mut src = Source::open(&path).unwrap();
    let mut seed = 0x9e3779b97f4a7c15u64;
    let (mut ok, mut wrong, mut times) = (0, Vec::new(), Vec::new());
    for _ in 0..300 {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        let target = seed % ((blocks - 1) * 256);
        let t = Instant::now();
        let landed = src.seek(target).unwrap();
        let first = src.next().unwrap().expect("samples after seek")[0];
        times.push(t.elapsed().as_secs_f64() * 1000.0);
        // sample value encodes (block mod 32000) − 16000
        let v = (first * 32768.0).round() as i64;
        let block_mod = ((v + 16000).rem_euclid(65536)) % 32000;
        let want = (target / 256) as i64 % 32000;
        if landed == target && block_mod == want {
            ok += 1;
        } else if wrong.len() < 5 {
            wrong.push(json!({ "target": target, "landed": landed, "blockMod": block_mod, "want": want }));
        }
    }
    // MP3: position after seek (frame accuracy, ±1 MPEG frame = 1152 samples)
    let mut mp3 = Source::open(&fx.join("seek/long-2h.mp3")).unwrap();
    let (mut mp3_ok, mut mp3_times, mut mp3_bad) = (0, Vec::new(), Vec::new());
    for i in 0..100u64 {
        let target = (i * 2_718_281) % (7000 * 44_100);
        let t = Instant::now();
        let landed = mp3.seek(target).unwrap();
        let _ = mp3.next().unwrap();
        mp3_times.push(t.elapsed().as_secs_f64() * 1000.0);
        let after = mp3.position;
        if landed == target && after >= target && after <= target + 1152 * 2 {
            mp3_ok += 1;
        } else if mp3_bad.len() < 5 {
            mp3_bad.push(json!({ "target": target, "landed": landed, "after": after }));
        }
    }
    json!({ "flac10h": { "seeks": 300, "sampleExact": ok, "examples": wrong, "seekToFirstAudioMs": pct(times) },
            "mp3_2h": { "seeks": 100, "withinOneFrame": mp3_ok, "examples": mp3_bad, "seekToFirstAudioMs": pct(mp3_times) } })
}

fn working_set_mb() -> f64 {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
        use windows_sys::Win32::System::Threading::GetCurrentProcess;
        let mut c: PROCESS_MEMORY_COUNTERS = std::mem::zeroed();
        c.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
        if GetProcessMemoryInfo(GetCurrentProcess(), &mut c, c.cb) != 0 {
            return (c.WorkingSetSize as f64 / 1048576.0 * 10.0).round() / 10.0;
        }
    }
    0.0
}

fn storm(fx: &Path) -> Value {
    let mut res = serde_json::Map::new();
    for (name, file, dur_ms) in [("flac10h", "seek/long-10h.flac", 36_000_000u64), ("mp3_2h", "seek/long-2h.mp3", 7_200_000)] {
        let buf = Arc::new(Mutex::new(Vec::new()));
        let list = items(&[fx.join(file)], dur_ms);
        let (e, _rx) = engine(Sink::Capture { rate: 44_100, channels: 2, out: buf.clone(), realtime: true }, list.clone());
        e.play(list[0].clone(), 0, false);
        std::thread::sleep(Duration::from_millis(300));
        *buf.lock().unwrap() = Vec::new();
        let mem_before = working_set_mb();
        let mut seed = 42u64;
        let mut lat = Vec::new();
        let n_seeks: usize = std::env::var("PT_SEEKS").ok().and_then(|v| v.parse().ok()).unwrap_or(350);
        for i in 0..n_seeks {
            seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
            let ms = (seed >> 20) % dur_ms;
            let t = Instant::now();
            e.seek(ms);
            if i < 300 {
                // random seeks: wait until the engine reports the new position
                let mut ok = false;
                while t.elapsed() < Duration::from_secs(2) {
                    if let Some(s) = e.status() {
                        if s.position_ms >= ms && s.position_ms < ms + 1000 {
                            ok = true;
                            break;
                        }
                    }
                    std::thread::sleep(Duration::from_millis(1));
                }
                if !ok && std::env::var("PT_DEBUG").is_ok() {
                    eprintln!("seek {i} to {ms} ms not confirmed; status {:?}", e.status());
                }
                lat.push(if ok { t.elapsed().as_secs_f64() * 1000.0 } else { 9999.0 });
                *buf.lock().unwrap() = Vec::new();
            } else {
                std::thread::sleep(Duration::from_millis(40)); // scrub: 50 seeks in 2 s
            }
        }
        std::thread::sleep(Duration::from_millis(500));
        let status = e.status();
        *buf.lock().unwrap() = Vec::new();
        let mem_after = working_set_mb();
        res.insert(name.into(), json!({ "seeks": 350, "seekToPositionMs": pct(lat), "responsiveAfter": status.is_some(), "stateAfter": status.map(|s| format!("{:?}", s.state)),
            "workingSetMbBefore": mem_before, "workingSetMbAfter": mem_after }));
        drop(e);
    }
    Value::Object(res)
}

fn loss(fx: &Path) -> Value {
    let list = items(&[fx.join("gapless/sine-whole.wav")], 20_000);
    let (e, rx) = engine(Sink::Device(None), list.clone());
    e.set_volume(0.0, false); // silent: the test exercises the path, not the speakers
    e.play(list[0].clone(), 0, false);
    std::thread::sleep(Duration::from_millis(1500));
    let before = e.status().unwrap();
    let t = Instant::now();
    e.simulate_device_loss();
    let got_lost = wait_for(&rx, Duration::from_secs(2), |ev| matches!(ev, Event::OutputLost { .. }));
    let lost_ms = t.elapsed().as_secs_f64() * 1000.0;
    let during = e.status().unwrap();
    std::thread::sleep(Duration::from_millis(1000));
    let still = e.status().unwrap(); // nothing plays on any device while lost
    e.set_paused(false); // the user clicks Resume
    std::thread::sleep(Duration::from_millis(600));
    let after = e.status().unwrap();
    json!({
        "positionBeforeMs": before.position_ms, "device": before.device.map(|d| d.name),
        "outputLostEvent": got_lost, "lostDetectedMs": (lost_ms * 10.0).round() / 10.0,
        "stateWhileLost": format!("{:?}", during.state), "outputLostFlag": during.output_lost, "deviceWhileLost": still.device.map(|d| d.name),
        "positionWhileLostMs": still.position_ms, "stillPausedAfter1s": still.state == State::Paused,
        "stateAfterResume": format!("{:?}", after.state), "positionAfterResumeMs": after.position_ms,
    })
}

fn loopback(fx: &Path) -> Value {
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    let host = cpal::default_host();
    let dev = host.default_output_device().expect("output device");
    let cfg = dev.default_output_config().expect("config");
    let (rate, ch) = (cfg.sample_rate(), cfg.channels() as usize);
    let rec = Arc::new(Mutex::new(Vec::<f32>::new()));
    let r2 = rec.clone();
    // input stream on the render device = WASAPI loopback
    let stream = dev
        .build_input_stream::<f32, _, _>(cpal::StreamConfig { channels: ch as u16, sample_rate: rate, buffer_size: cpal::BufferSize::Default }, move |d: &[f32], _| r2.lock().unwrap().extend_from_slice(d), |e| eprintln!("loopback: {e}"), None)
        .expect("loopback stream");
    stream.play().unwrap();
    let g = fx.join("gapless");
    let list = items(&[g.join("sine-a.flac"), g.join("sine-b.flac")], 20_000);
    let (e, rx) = engine(Sink::Device(None), list.clone());
    e.set_volume(0.35, false);
    e.play(list[0].clone(), 0, false);
    let ended = wait_for(&rx, Duration::from_secs(30), |ev| matches!(ev, Event::Ended { .. }));
    let underruns = e.status().map(|s| s.underruns);
    std::thread::sleep(Duration::from_millis(300));
    drop(stream);
    drop(e);
    let raw = rec.lock().unwrap().clone();
    let left: Vec<f32> = raw.chunks_exact(ch).map(|f| f[0]).collect();
    // find where the tone is (above a threshold), then look for gaps (≥ 2 ms near-silence) and clicks
    let thr = left.iter().fold(0f32, |m, x| m.max(x.abs())) * 0.25;
    let start = left.iter().position(|x| x.abs() > thr).unwrap_or(0);
    let end = left.iter().rposition(|x| x.abs() > thr).unwrap_or(0);
    let win = (rate as f64 * 0.002) as usize;
    let mut gaps = 0;
    let mut i = start + win;
    while i + win < end.saturating_sub(win) {
        if left[i..i + win].iter().all(|x| x.abs() < thr * 0.2) {
            gaps += 1;
            i += win;
        }
        i += win / 2;
    }
    let d2: Vec<f32> = (start + 1..end - 1).map(|n| (left[n + 1] - 2.0 * left[n] + left[n - 1]).abs()).collect();
    let mut sorted = d2.clone();
    sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let typical = sorted.get(sorted.len() * 999 / 1000).copied().unwrap_or(0.0);
    let worst = sorted.last().copied().unwrap_or(0.0);
    let tone_secs = (end - start) as f64 / rate as f64;
    // where are the five largest spikes, relative to the expected track boundary?
    let boundary = start + (220_513f64 / 44_100.0 * rate as f64) as usize;
    let mut idx: Vec<usize> = (0..d2.len()).collect();
    idx.sort_by(|a, b| d2[*b].partial_cmp(&d2[*a]).unwrap());
    let top: Vec<Value> = idx.iter().take(5).map(|i| json!({ "atSeconds": ((start + 1 + i) as f64 / rate as f64 * 1000.0).round() / 1000.0, "msFromBoundary": (((start + 1 + i) as f64 - boundary as f64) / rate as f64 * 1000.0).round(), "secondDiff": d2[*i] })).collect();
    let near = |r: usize| d2[boundary.saturating_sub(start + 1 + r)..(boundary + r - start - 1).min(d2.len())].iter().fold(0f32, |m, x| m.max(*x));
    json!({ "engineUnderruns": underruns, "boundarySeconds": ((boundary - start) as f64 / rate as f64 * 1000.0).round() / 1000.0, "secondDiffWithin20msOfBoundary": near((rate / 50) as usize), "topSpikes": top,
            "deviceRate": rate, "channels": ch, "reachedEnd": ended, "toneSeconds": (tone_secs * 1000.0).round() / 1000.0, "expectedSeconds": 20.0,
            "gapsOver2ms": gaps, "secondDiffP999": typical, "secondDiffMax": worst, "clickRatio": if typical > 0.0 { worst / typical } else { 0.0 } })
}

/// Play-count rule: counts at min(50 % of duration, 4 min) of audio actually played; seeking forward doesn't count.
fn playcount(fx: &Path) -> Value {
    let run = |seek_to: Option<u64>| {
        let buf = Arc::new(Mutex::new(Vec::new()));
        let list = items(&[fx.join("gapless/sine-whole.wav")], 20_000);
        let (e, rx) = engine(Sink::Capture { rate: 44_100, channels: 2, out: buf.clone(), realtime: false }, list.clone());
        e.play(list[0].clone(), 0, false);
        if let Some(ms) = seek_to {
            e.seek(ms);
        }
        let mut counted_at: Option<usize> = None;
        let t0 = Instant::now();
        while t0.elapsed() < Duration::from_secs(20) {
            match rx.recv_timeout(Duration::from_millis(20)) {
                Ok(Event::PlayCounted { .. }) => counted_at = Some(buf.lock().unwrap().len() / 2),
                Ok(Event::Ended { .. }) => break,
                _ => {}
            }
        }
        let total = buf.lock().unwrap().len() / 2;
        (counted_at.map(|f| (f as f64 / 44.1).round() / 1000.0), total as f64 / 44_100.0)
    };
    let (full_at, full_len) = run(None);
    let (skip_at, skip_len) = run(Some(15_000));
    json!({
        "track20s_countedAtSecondsPlayed": full_at, "playedSeconds": (full_len * 100.0).round() / 100.0, "ruleSeconds": 10.0,
        "seekTo15s_counted": skip_at.is_some(), "seekTo15s_playedSeconds": (skip_len * 100.0).round() / 100.0,
    })
}
