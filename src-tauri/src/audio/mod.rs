//! Playback engine (Stage 4): Symphonia decode -> convert -> lock-free ring buffer -> cpal (WASAPI shared).
pub mod convert;
pub mod decode;
pub mod engine;
pub mod output;
#[cfg(test)]
pub mod testkit;
