//! One open file: Symphonia demux + decode to interleaved f32 at the file's own rate.
//! Every Symphonia call is matched as a Result (no unwrap on file data). Seeks are sample-accurate:
//! after `seek`, decoded samples before the target frame are dropped.

use std::fs::File;
use std::path::Path;
use symphonia::core::codecs::audio::{AudioDecoder, AudioDecoderOptions};
use symphonia::core::errors::Error;
use symphonia::core::formats::probe::Hint;
use symphonia::core::formats::{FormatOptions, FormatReader, SeekMode, SeekTo, TrackType};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::units::{TimeBase, Timestamp};

pub struct Source {
    format: Box<dyn FormatReader>,
    decoder: Box<dyn AudioDecoder>,
    track_id: u32,
    pub rate: u32,
    /// 1 or 2 (more is not in v1: downmixing is out of scope)
    pub channels: usize,
    time_base: Option<TimeBase>,
    pub total_frames: Option<u64>,
    /// Codec name for messages (S-07)
    pub codec: String,
    buf: Vec<f32>,
    /// After a seek: decoded frames before this frame index are dropped.
    target: Option<u64>,
    /// Frame index (file rate) of the first sample of the next chunk returned by `next`.
    pub position: u64,
    errors: u32,
}

impl Source {
    /// Opens a file for decoding. A panic inside Symphonia on a broken file becomes an error for that file
    /// (shown as unplayable, S-07) instead of killing the audio thread.
    pub fn open(path: &Path) -> Result<Source, String> {
        std::panic::catch_unwind(|| Self::open_inner(path)).unwrap_or_else(|_| Err("decoder panicked".into()))
    }

    fn open_inner(path: &Path) -> Result<Source, String> {
        let file = File::open(path).map_err(|e| format!("open: {e}"))?;
        let mss = MediaSourceStream::new(Box::new(file), Default::default());
        let mut hint = Hint::new();
        if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            hint.with_extension(ext);
        }
        let format = symphonia::default::get_probe()
            .probe(&hint, mss, FormatOptions::default(), MetadataOptions::default())
            .map_err(|e| format!("probe: {e}"))?;
        let track = format.default_track(TrackType::Audio).ok_or("no audio track")?;
        let params = track.codec_params.as_ref().and_then(|p| p.audio()).ok_or("no audio codec parameters")?;
        let rate = params.sample_rate.ok_or("unknown sample rate")?;
        let channels = params.channels.as_ref().map(|c| c.count()).unwrap_or(0);
        if channels == 0 || channels > 2 {
            return Err(format!("{channels} channels (only mono and stereo in v1)"));
        }
        let codec = format!("{:?}", params.codec);
        let decoder = symphonia::default::get_codecs()
            .make_audio_decoder(params, &AudioDecoderOptions::default())
            .map_err(|e| format!("decoder: {e}"))?;
        let (track_id, time_base, total_frames) = (track.id, track.time_base, track.num_frames);
        Ok(Source { format, decoder, track_id, rate, channels, time_base, total_frames, codec, buf: Vec::new(), target: None, position: 0, errors: 0 })
    }

    fn ts_for_frame(&self, frame: u64) -> Timestamp {
        match self.time_base {
            Some(tb) if !(tb.numer.get() == 1 && tb.denom.get() == self.rate) => {
                // ts = seconds / (numer / denom)
                let ts = (frame as u128 * tb.denom.get() as u128) / (tb.numer.get() as u128 * self.rate as u128);
                Timestamp::new(ts as i64)
            }
            _ => Timestamp::new(frame as i64),
        }
    }

    fn frame_for_ts(&self, ts: Timestamp) -> u64 {
        let ts = ts.get().max(0) as u128;
        match self.time_base {
            Some(tb) if !(tb.numer.get() == 1 && tb.denom.get() == self.rate) => {
                (ts * tb.numer.get() as u128 * self.rate as u128 / tb.denom.get() as u128) as u64
            }
            _ => ts as u64,
        }
    }

    /// Sample-accurate seek to a frame (file rate). Returns the frame playback will continue from.
    pub fn seek(&mut self, frame: u64) -> Result<u64, String> {
        let frame = self.total_frames.map_or(frame, |t| frame.min(t.saturating_sub(1)));
        let to = SeekTo::Timestamp { ts: self.ts_for_frame(frame), track_id: self.track_id };
        match self.format.seek(SeekMode::Accurate, to) {
            Ok(_) => {}
            Err(e) => return Err(format!("seek: {e}")),
        }
        self.decoder.reset();
        self.target = Some(frame);
        self.position = frame;
        Ok(frame)
    }

    /// Next chunk of interleaved f32 samples (file rate, `channels` wide), or None at the end of the file.
    /// A decoder panic mid-file is an error for this file (the caller ends it and moves on).
    pub fn next(&mut self) -> Result<Option<&[f32]>, String> {
        let this = self;
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(move || {
            let this = this; // moved in, so the closure is FnOnce and the slice can outlive it
            this.next_inner()
        })).unwrap_or_else(|_| Err("decoder panicked".into()))
    }

    fn next_inner(&mut self) -> Result<Option<&[f32]>, String> {
        loop {
            let packet = match self.format.next_packet() {
                Ok(Some(p)) => p,
                Ok(None) => return Ok(None),
                Err(Error::IoError(e)) if e.kind() == std::io::ErrorKind::UnexpectedEof => return Ok(None),
                Err(Error::ResetRequired) => {
                    self.decoder.reset();
                    continue;
                }
                Err(e) => return Err(format!("read: {e}")),
            };
            if packet.track_id != self.track_id {
                continue;
            }
            let pts_frame = self.frame_for_ts(packet.pts);
            let decoded = match self.decoder.decode(&packet) {
                Ok(b) => b,
                Err(Error::DecodeError(_)) => {
                    // a damaged packet: skip it, but give up on a file that is mostly damage
                    self.errors += 1;
                    if self.errors > 50 {
                        return Err("too many decode errors".into());
                    }
                    continue;
                }
                Err(Error::ResetRequired) => {
                    self.decoder.reset();
                    continue;
                }
                Err(e) => return Err(format!("decode: {e}")),
            };
            let frames = decoded.frames();
            if frames == 0 {
                continue;
            }
            self.buf.resize(decoded.samples_interleaved(), 0.0);
            decoded.copy_to_slice_interleaved(&mut self.buf);
            let ch = self.channels;
            let mut start = 0usize;
            if let Some(target) = self.target {
                if pts_frame + frames as u64 <= target {
                    continue; // entirely before the seek target
                }
                start = target.saturating_sub(pts_frame) as usize;
                self.target = None;
                self.position = target;
            }
            self.position = pts_frame + frames as u64;
            return Ok(Some(&self.buf[start * ch..frames * ch]));
        }
    }
}
