//! Test helpers: small WAV files, so the engine and player tests need no fixtures and no sound card.
use std::path::Path;

/// A 16-bit PCM WAV of `ms` milliseconds, every sample at `level`.
pub fn wav(path: &Path, rate: u32, channels: u16, ms: u32, level: i16) {
    let frames = (rate as u64 * ms as u64 / 1000) as u32;
    let data = frames * channels as u32 * 2;
    let mut b = Vec::with_capacity(44 + data as usize);
    b.extend_from_slice(b"RIFF");
    b.extend_from_slice(&(36 + data).to_le_bytes());
    b.extend_from_slice(b"WAVEfmt ");
    b.extend_from_slice(&16u32.to_le_bytes());
    b.extend_from_slice(&1u16.to_le_bytes());
    b.extend_from_slice(&channels.to_le_bytes());
    b.extend_from_slice(&rate.to_le_bytes());
    b.extend_from_slice(&(rate * channels as u32 * 2).to_le_bytes());
    b.extend_from_slice(&(channels * 2).to_le_bytes());
    b.extend_from_slice(&16u16.to_le_bytes());
    b.extend_from_slice(b"data");
    b.extend_from_slice(&data.to_le_bytes());
    for _ in 0..frames * channels as u32 {
        b.extend_from_slice(&level.to_le_bytes());
    }
    std::fs::write(path, b).unwrap();
}

/// An empty folder of its own under the temp folder.
pub fn dir(name: &str) -> std::path::PathBuf {
    let d = std::env::temp_dir().join(format!("xcmp-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

/// Polls until `f` holds (true) or the time is up (false).
pub fn until(ms: u64, mut f: impl FnMut() -> bool) -> bool {
    let t = std::time::Instant::now();
    while t.elapsed().as_millis() < ms as u128 {
        if f() {
            return true;
        }
        std::thread::sleep(std::time::Duration::from_millis(5));
    }
    f()
}
