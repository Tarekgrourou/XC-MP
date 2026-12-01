//! Converts decoded audio to the output format: channel layout (mono → both, stereo → first two device
//! channels, other device channels silent), then sample rate (rubato sinc, only when the rates differ).
//!
//! Bookkeeping is exact: after `finish`, the total output is round(total input × out_rate / in_rate) frames,
//! with the resampler's start-up delay removed. That keeps track boundaries sample-placed (gapless) and
//! positions accurate. One Converter persists across tracks of the same rate, so the resampler state
//! carries over a gapless boundary.

use rubato::audioadapter_buffers::direct::InterleavedSlice;
use rubato::{Async, FixedAsync, Indexing, Resampler, SincInterpolationParameters, SincInterpolationType, WindowFunction};

const CHUNK: usize = 1024;

pub struct Converter {
    pub in_rate: u32,
    pub out_rate: u32,
    in_ch: usize,
    out_ch: usize,
    rs: Option<Async<f32>>,
    /// pending input (out_ch wide, in_rate) waiting for a full resampler chunk
    pending: Vec<f32>,
    out: Vec<f32>,
    scratch: Vec<f32>,
    /// resampler output frames still to drop (its start-up delay)
    delay_left: usize,
    total_in: u64,
    total_out: u64,
}

impl Converter {
    pub fn new(in_rate: u32, in_ch: usize, out_rate: u32, out_ch: usize) -> Result<Converter, String> {
        let rs = if in_rate == out_rate {
            None
        } else {
            let params = SincInterpolationParameters::new(128, WindowFunction::Blackman2)
                .oversampling_factor(256)
                .interpolation(SincInterpolationType::Quadratic);
            let r = Async::<f32>::new_sinc(out_rate as f64 / in_rate as f64, 1.0, &params, CHUNK, out_ch, FixedAsync::Input)
                .map_err(|e| format!("resampler: {e}"))?;
            Some(r)
        };
        let delay_left = rs.as_ref().map_or(0, |r| r.output_delay());
        Ok(Converter { in_rate, out_rate, in_ch, out_ch, rs, pending: Vec::new(), out: Vec::new(), scratch: Vec::new(), delay_left, total_in: 0, total_out: 0 })
    }

    /// Same output format and input rate → this converter can carry on across a track boundary (gapless).
    pub fn accepts(&self, in_rate: u32, in_ch: usize) -> bool {
        self.in_rate == in_rate && (self.in_ch == in_ch || self.rs.is_none())
    }

    pub fn set_input_channels(&mut self, in_ch: usize) {
        self.in_ch = in_ch;
    }

    /// Map channels and apply a linear gain (ReplayGain) into `dst` (appended).
    fn map(&self, input: &[f32], gain: f32, dst: &mut Vec<f32>) {
        let (ic, oc) = (self.in_ch, self.out_ch);
        for frame in input.chunks_exact(ic) {
            let (l, r) = if ic == 1 { (frame[0], frame[0]) } else { (frame[0], frame[1]) };
            if oc == 1 {
                dst.push((l + r) * 0.5 * gain);
            } else {
                dst.push(l * gain);
                dst.push(r * gain);
                for _ in 2..oc {
                    dst.push(0.0);
                }
            }
        }
    }

    /// Feed decoded samples; returns converted output available now (interleaved, out_ch wide).
    pub fn push(&mut self, input: &[f32], gain: f32) -> &[f32] {
        self.out.clear();
        self.total_in += (input.len() / self.in_ch) as u64;
        if self.rs.is_none() {
            let mut out = std::mem::take(&mut self.out);
            self.map(input, gain, &mut out);
            self.out = out;
            self.total_out += (self.out.len() / self.out_ch) as u64;
            return &self.out;
        }
        let mut pending = std::mem::take(&mut self.pending);
        self.map(input, gain, &mut pending);
        self.pending = pending;
        self.run(false);
        &self.out
    }

    /// End of stream (or a rate change): drain the resampler so the output length is exact.
    pub fn finish(&mut self) -> &[f32] {
        self.out.clear();
        if self.rs.is_some() {
            self.run(true);
        }
        &self.out
    }

    fn run(&mut self, flush: bool) {
        let oc = self.out_ch;
        let Some(rs) = self.rs.as_mut() else { return };
        loop {
            let need = rs.input_frames_next();
            let have = self.pending.len() / oc;
            let target = ((self.total_in as u128 * self.out_rate as u128 + self.in_rate as u128 / 2) / self.in_rate as u128) as u64;
            if have < need {
                if !flush || self.total_out >= target {
                    break;
                }
            }
            let out_max = rs.output_frames_max();
            self.scratch.resize(out_max * oc, 0.0);
            let take = have.min(need);
            let mut padded;
            let input: &[f32] = if take < need {
                padded = self.pending[..take * oc].to_vec();
                padded.resize(need * oc, 0.0);
                &padded
            } else {
                &self.pending[..need * oc]
            };
            let Ok(ia) = InterleavedSlice::new(input, oc, need) else { break };
            let Ok(mut oa) = InterleavedSlice::new_mut(&mut self.scratch, oc, out_max) else { break };
            let idx = Indexing { partial_len: if take < need { Some(take) } else { None }, ..Default::default() };
            let Ok((_, produced)) = rs.process_into_buffer(&ia, &mut oa, Some(&idx)) else { break };
            self.pending.drain(..take * oc);
            let mut frames = &self.scratch[..produced * oc];
            if self.delay_left > 0 {
                let d = self.delay_left.min(produced);
                self.delay_left -= d;
                frames = &frames[d * oc..];
            }
            // never emit more than the exact expected length (the padded tail is dropped)
            let allowed = target.saturating_sub(self.total_out) as usize;
            let n = (frames.len() / oc).min(if flush { allowed } else { usize::MAX });
            self.out.extend_from_slice(&frames[..n * oc]);
            self.total_out += n as u64;
            if flush && self.total_out >= target {
                break;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn passthrough_maps_channels() {
        let mut c = Converter::new(44100, 1, 44100, 2).unwrap();
        assert_eq!(c.push(&[0.5, -0.5], 1.0), &[0.5, 0.5, -0.5, -0.5]);
    }

    #[test]
    fn resampled_length_is_exact() {
        let mut c = Converter::new(44100, 2, 48000, 2).unwrap();
        let mut total = 0usize;
        let block = vec![0.1f32; 2 * 4410];
        for _ in 0..25 {
            total += c.push(&block, 1.0).len() / 2;
        }
        total += c.finish().len() / 2;
        // 25 × 4410 frames at 44.1 kHz = 2.5 s → 120,000 frames at 48 kHz
        assert_eq!(total, 120_000);
    }
}
