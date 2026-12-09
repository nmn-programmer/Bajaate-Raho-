/*
 * Implement dsp engine behavior in the native desktop layer.
 * Handle work that needs Rust, operating-system APIs, or native audio.
 * Commands are registered by Tauri and called through `lib/native/`.
 */

use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::f32::consts::PI;
use std::fs::File;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rodio::Source;

use crate::native_decoder::{DecoderTelemetry, InstrumentedDecoder};

pub const EQ_FREQUENCIES: [f32; 10] = [
    32.0, 64.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0,
];

const MAX_CHANNELS: usize = 8;
const FFT_SIZE: usize = 512;

#[derive(Debug, Clone, Deserialize)]
pub struct DspConfigPayload {
    #[serde(rename = "equalizerEnabled")]
    pub equalizer_enabled: bool,
    #[serde(rename = "equalizerGains")]
    pub equalizer_gains: Vec<f32>,
    #[serde(rename = "bassBoostDb")]
    pub bass_boost_db: f32,
    #[serde(rename = "volumeNormalization")]
    pub volume_normalization: bool,
    #[serde(rename = "targetLUFS")]
    pub target_lufs: f32,
    #[serde(rename = "measuredLUFS")]
    pub measured_lufs: Option<f32>,
    #[serde(rename = "karaokeVocalSuppressor")]
    pub karaoke_enabled: bool,
    #[serde(rename = "playbackSpeed")]
    pub playback_speed: f32,
}

#[derive(Debug, Clone, Serialize)]
pub struct VisualizerFrame {
    #[serde(rename = "frequencyData")]
    pub frequency_data: Vec<u8>,
    #[serde(rename = "waveData")]
    pub wave_data: Vec<u8>,
}

/// Lock-free atomic store for DSP parameters + gated FFT ring buffer.
pub struct DspSharedState {
    pub version: AtomicU64,
    pub eq_enabled: AtomicBool,
    pub eq_gains_bits: [AtomicU32; 10],
    pub bass_boost_bits: AtomicU32,
    pub normalization_enabled: AtomicBool,
    pub target_lufs_bits: AtomicU32,
    pub measured_lufs_bits: AtomicU32,
    pub karaoke_enabled: AtomicBool,
    pub playback_speed_bits: AtomicU32,
    pub visualizer_active: AtomicBool,
    ring_snapshot: Mutex<[f32; FFT_SIZE]>,
    smoothing_prev: Mutex<Vec<f32>>,
}

impl DspSharedState {
    pub fn new() -> Self {
        Self {
            version: AtomicU64::new(1),
            eq_enabled: AtomicBool::new(false),
            eq_gains_bits: std::array::from_fn(|_| AtomicU32::new(0.0f32.to_bits())),
            bass_boost_bits: AtomicU32::new(0.0f32.to_bits()),
            normalization_enabled: AtomicBool::new(false),
            target_lufs_bits: AtomicU32::new((-14.0f32).to_bits()),
            measured_lufs_bits: AtomicU32::new((-14.0f32).to_bits()),
            karaoke_enabled: AtomicBool::new(false),
            playback_speed_bits: AtomicU32::new(1.0f32.to_bits()),
            visualizer_active: AtomicBool::new(false),
            ring_snapshot: Mutex::new([0.0; FFT_SIZE]),
            smoothing_prev: Mutex::new(vec![0.0; FFT_SIZE / 2]),
        }
    }

    pub fn update_config(&self, cfg: &DspConfigPayload) {
        self.eq_enabled
            .store(cfg.equalizer_enabled, Ordering::Relaxed);
        for (i, slot) in self.eq_gains_bits.iter().enumerate() {
            let g = cfg
                .equalizer_gains
                .get(i)
                .copied()
                .filter(|v| v.is_finite())
                .unwrap_or(0.0)
                .clamp(-12.0, 12.0);
            slot.store(g.to_bits(), Ordering::Relaxed);
        }
        let bass = if cfg.bass_boost_db.is_finite() {
            cfg.bass_boost_db.clamp(0.0, 12.0)
        } else {
            0.0
        };
        self.bass_boost_bits
            .store(bass.to_bits(), Ordering::Relaxed);
        self.normalization_enabled
            .store(cfg.volume_normalization, Ordering::Relaxed);
        let target = if cfg.target_lufs.is_finite() {
            cfg.target_lufs.clamp(-30.0, -5.0)
        } else {
            -14.0
        };
        self.target_lufs_bits
            .store(target.to_bits(), Ordering::Relaxed);
        if let Some(measured) = cfg.measured_lufs.filter(|m| m.is_finite()) {
            self.measured_lufs_bits
                .store(measured.clamp(-70.0, 0.0).to_bits(), Ordering::Relaxed);
        }
        self.karaoke_enabled
            .store(cfg.karaoke_enabled, Ordering::Relaxed);
        let speed = if cfg.playback_speed.is_finite() {
            cfg.playback_speed.clamp(0.5, 2.0)
        } else {
            1.0
        };
        self.playback_speed_bits
            .store(speed.to_bits(), Ordering::Relaxed);
        self.version.fetch_add(1, Ordering::Release);
    }

    pub fn set_measured_lufs(&self, lufs: f32) {
        if lufs.is_finite() {
            self.measured_lufs_bits
                .store(lufs.clamp(-70.0, 0.0).to_bits(), Ordering::Relaxed);
            self.version.fetch_add(1, Ordering::Release);
        }
    }

    pub fn set_visualizer_active(&self, active: bool) {
        self.visualizer_active.store(active, Ordering::Release);
        if !active {
            if let Ok(mut guard) = self.ring_snapshot.try_lock() {
                guard.fill(0.0);
            }
        }
    }

    pub fn snapshot_params(&self) -> DspParamSnapshot {
        let mut gains = [0.0f32; 10];
        for (i, slot) in self.eq_gains_bits.iter().enumerate() {
            gains[i] = f32::from_bits(slot.load(Ordering::Relaxed));
        }
        DspParamSnapshot {
            version: self.version.load(Ordering::Acquire),
            eq_enabled: self.eq_enabled.load(Ordering::Relaxed),
            eq_gains: gains,
            bass_boost_db: f32::from_bits(self.bass_boost_bits.load(Ordering::Relaxed)),
            normalization_enabled: self.normalization_enabled.load(Ordering::Relaxed),
            target_lufs: f32::from_bits(self.target_lufs_bits.load(Ordering::Relaxed)),
            measured_lufs: f32::from_bits(self.measured_lufs_bits.load(Ordering::Relaxed)),
            karaoke_enabled: self.karaoke_enabled.load(Ordering::Relaxed),
            playback_speed: f32::from_bits(self.playback_speed_bits.load(Ordering::Relaxed)),
        }
    }

    pub fn push_visualizer_window(&self, block: &[f32; FFT_SIZE]) {
        if !self.visualizer_active.load(Ordering::Relaxed) {
            return;
        }
        if let Ok(mut guard) = self.ring_snapshot.try_lock() {
            guard.copy_from_slice(block);
        }
    }

    pub fn compute_visualizer_frame(&self) -> VisualizerFrame {
        if !self.visualizer_active.load(Ordering::Relaxed) {
            return VisualizerFrame {
                frequency_data: Vec::new(),
                wave_data: Vec::new(),
            };
        }
        let samples = match self.ring_snapshot.lock() {
            Ok(g) => *g,
            Err(_) => [0.0; FFT_SIZE],
        };

        let mut wave_data = Vec::with_capacity(FFT_SIZE);
        for &s in &samples {
            let scaled = (s.clamp(-1.0, 1.0) * 127.5 + 128.0).clamp(0.0, 255.0) as u8;
            wave_data.push(scaled);
        }

        let mut re = [0.0f32; FFT_SIZE];
        let mut im = [0.0f32; FFT_SIZE];
        let n_minus_1 = (FFT_SIZE - 1) as f32;
        for i in 0..FFT_SIZE {
            // Hann window
            let w = 0.5 * (1.0 - (2.0 * PI * i as f32 / n_minus_1).cos());
            re[i] = samples[i] * w;
        }

        radix2_fft(&mut re, &mut im);

        let bin_count = FFT_SIZE / 2;
        let mut frequency_data = Vec::with_capacity(bin_count);
        let min_db = -95.0f32;
        let max_db = -18.0f32;
        let inv_span = 1.0 / (max_db - min_db);

        let mut prev_guard = self.smoothing_prev.lock().ok();
        let norm = 2.0 / FFT_SIZE as f32;

        for k in 0..bin_count {
            let mag = (re[k] * re[k] + im[k] * im[k]).sqrt() * norm;
            let smoothed = if let Some(ref mut prev) = prev_guard {
                let s = prev[k] * 0.72 + mag * 0.28;
                prev[k] = s;
                s
            } else {
                mag
            };
            let db = if smoothed > 1e-9 {
                20.0 * smoothed.log10()
            } else {
                -100.0
            };
            let norm_byte = ((db - min_db) * inv_span * 255.0).clamp(0.0, 255.0) as u8;
            frequency_data.push(norm_byte);
        }

        VisualizerFrame {
            frequency_data,
            wave_data,
        }
    }
}

#[derive(Clone, Debug)]
pub struct DspParamSnapshot {
    pub version: u64,
    pub eq_enabled: bool,
    pub eq_gains: [f32; 10],
    pub bass_boost_db: f32,
    pub normalization_enabled: bool,
    pub target_lufs: f32,
    pub measured_lufs: f32,
    pub karaoke_enabled: bool,
    pub playback_speed: f32,
}

impl DspParamSnapshot {
    pub fn normalization_gain_linear(&self) -> f32 {
        if !self.normalization_enabled {
            return 1.0;
        }
        let delta_db = (self.target_lufs - self.measured_lufs).clamp(-12.0, 6.0);
        10.0f32.powf(delta_db / 20.0)
    }

    pub fn is_eq_active(&self) -> bool {
        self.eq_enabled && self.eq_gains.iter().any(|g| g.abs() >= 0.05)
    }
}

#[derive(Clone, Copy)]
struct BiquadCoeffs {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
}

impl BiquadCoeffs {
    fn bypass() -> Self {
        Self {
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            a1: 0.0,
            a2: 0.0,
        }
    }

    fn low_shelf(freq_hz: f32, sample_rate: f32, gain_db: f32) -> Self {
        if gain_db.abs() < 0.05 || sample_rate <= 0.0 {
            return Self::bypass();
        }
        let safe_freq = freq_hz.min(sample_rate * 0.45).max(10.0);
        let a = 10.0f32.powf(gain_db / 40.0);
        let w0 = 2.0 * PI * safe_freq / sample_rate;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let alpha = sin_w0 * 0.5 * 2.0f32.sqrt(); // Q = 0.7071 -> S = 1
        let two_sqrt_a_alpha = 2.0 * a.sqrt() * alpha;

        let b0 = a * ((a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha);
        let b1 = 2.0 * a * ((a - 1.0) - (a + 1.0) * cos_w0);
        let b2 = a * ((a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha);
        let a0 = (a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha;
        let a1 = -2.0 * ((a - 1.0) + (a + 1.0) * cos_w0);
        let a2 = (a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha;
        Self::normalize(b0, b1, b2, a0, a1, a2)
    }

    fn high_shelf(freq_hz: f32, sample_rate: f32, gain_db: f32) -> Self {
        if gain_db.abs() < 0.05 || sample_rate <= 0.0 {
            return Self::bypass();
        }
        let safe_freq = freq_hz.min(sample_rate * 0.45).max(10.0);
        let a = 10.0f32.powf(gain_db / 40.0);
        let w0 = 2.0 * PI * safe_freq / sample_rate;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let alpha = sin_w0 * 0.5 * 2.0f32.sqrt();
        let two_sqrt_a_alpha = 2.0 * a.sqrt() * alpha;

        let b0 = a * ((a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha);
        let b1 = -2.0 * a * ((a - 1.0) + (a + 1.0) * cos_w0);
        let b2 = a * ((a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha);
        let a0 = (a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha;
        let a1 = 2.0 * ((a - 1.0) - (a + 1.0) * cos_w0);
        let a2 = (a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha;
        Self::normalize(b0, b1, b2, a0, a1, a2)
    }

    fn peaking(freq_hz: f32, sample_rate: f32, q: f32, gain_db: f32) -> Self {
        if gain_db.abs() < 0.05 || sample_rate <= 0.0 {
            return Self::bypass();
        }
        let safe_freq = freq_hz.min(sample_rate * 0.45).max(10.0);
        let a = 10.0f32.powf(gain_db / 40.0);
        let w0 = 2.0 * PI * safe_freq / sample_rate;
        let cos_w0 = w0.cos();
        let alpha = w0.sin() / (2.0 * q.max(0.1));

        let b0 = 1.0 + alpha * a;
        let b1 = -2.0 * cos_w0;
        let b2 = 1.0 - alpha * a;
        let a0 = 1.0 + alpha / a;
        let a1 = -2.0 * cos_w0;
        let a2 = 1.0 - alpha / a;
        Self::normalize(b0, b1, b2, a0, a1, a2)
    }

    fn normalize(b0: f32, b1: f32, b2: f32, a0: f32, a1: f32, a2: f32) -> Self {
        if a0.abs() < 1e-12 || !a0.is_finite() {
            return Self::bypass();
        }
        let inv = 1.0 / a0;
        Self {
            b0: b0 * inv,
            b1: b1 * inv,
            b2: b2 * inv,
            a1: a1 * inv,
            a2: a2 * inv,
        }
    }
}

#[derive(Clone, Copy, Default)]
struct BiquadState {
    z1: f32,
    z2: f32,
}

impl BiquadState {
    #[inline]
    fn process(&mut self, x: f32, c: &BiquadCoeffs) -> f32 {
        // Transposed Direct Form II
        let y = c.b0 * x + self.z1;
        let next_z1 = c.b1 * x - c.a1 * y + self.z2;
        let next_z2 = c.b2 * x - c.a2 * y;
        if !y.is_finite() || !next_z1.is_finite() {
            self.z1 = 0.0;
            self.z2 = 0.0;
            return x;
        }
        self.z1 = next_z1;
        self.z2 = next_z2;
        y
    }

    fn reset(&mut self) {
        self.z1 = 0.0;
        self.z2 = 0.0;
    }
}

/// Real-time Pitch-Preserving WSOLA (Waveform Similarity Overlap-Add) time-stretcher.
struct WsolaStretcher {
    channels: usize,
    win_frames: usize,
    hop_out: usize,
    search_delta: usize,
    hann: Vec<f32>,
    in_buf: Vec<f32>,
    prev_tail: Vec<f32>,
    out_queue: VecDeque<f32>,
    has_prev_tail: bool,
    frac_pos: f64,
    input_eof: bool,
}

impl WsolaStretcher {
    fn new(channels: usize, sample_rate: u32) -> Self {
        let ch = channels.max(1);
        let win_frames = ((sample_rate as f32 * 0.032).round() as usize).max(64) & !1;
        let hop_out = win_frames / 2;
        let search_delta = ((sample_rate as f32 * 0.010).round() as usize).clamp(16, hop_out);
        let denom = (win_frames - 1) as f32;
        let hann: Vec<f32> = (0..win_frames)
            .map(|i| 0.5 * (1.0 - (2.0 * PI * i as f32 / denom).cos()))
            .collect();

        Self {
            channels: ch,
            win_frames,
            hop_out,
            search_delta,
            hann,
            in_buf: Vec::with_capacity(win_frames * ch * 4),
            prev_tail: vec![0.0; hop_out * ch],
            out_queue: VecDeque::with_capacity(hop_out * ch * 2),
            has_prev_tail: false,
            frac_pos: 0.0,
            input_eof: false,
        }
    }

    fn reset(&mut self) {
        self.in_buf.clear();
        self.prev_tail.fill(0.0);
        self.out_queue.clear();
        self.has_prev_tail = false;
        self.frac_pos = 0.0;
        self.input_eof = false;
    }

    fn fill_until_ready(&mut self, next_frame: &mut impl FnMut(&mut Vec<f32>) -> bool, speed: f32) {
        if !self.out_queue.is_empty() {
            return;
        }
        let ch = self.channels;
        let ha = (self.hop_out as f64 * speed as f64).max(1.0);

        while self.out_queue.is_empty() {
            let min_needed_frames = if !self.has_prev_tail {
                self.win_frames
            } else {
                let nominal = self.frac_pos.round() as usize;
                nominal + self.search_delta + self.win_frames
            };

            while !self.input_eof && (self.in_buf.len() / ch) < min_needed_frames {
                if !next_frame(&mut self.in_buf) {
                    self.input_eof = true;
                    break;
                }
            }

            let avail_frames = self.in_buf.len() / ch;
            if avail_frames == 0 {
                if self.has_prev_tail {
                    self.out_queue.extend(self.prev_tail.iter().copied());
                    self.prev_tail.fill(0.0);
                    self.has_prev_tail = false;
                }
                break;
            }

            if avail_frames < self.win_frames && self.input_eof {
                if self.has_prev_tail {
                    for f in 0..self.hop_out {
                        let w = self.hann[f];
                        for c in 0..ch {
                            let s = if f < avail_frames {
                                self.in_buf[f * ch + c] * w
                            } else {
                                0.0
                            };
                            self.out_queue.push_back(self.prev_tail[f * ch + c] + s);
                        }
                    }
                    self.prev_tail.fill(0.0);
                    self.has_prev_tail = false;
                } else {
                    self.out_queue.extend(self.in_buf.drain(..));
                }
                self.in_buf.clear();
                break;
            }

            if !self.has_prev_tail {
                for f in 0..self.hop_out {
                    let w = self.hann[f];
                    for c in 0..ch {
                        self.out_queue.push_back(self.in_buf[f * ch + c] * w);
                    }
                }
                for f in 0..self.hop_out {
                    let src_f = f + self.hop_out;
                    let w = self.hann[src_f];
                    for c in 0..ch {
                        self.prev_tail[f * ch + c] = self.in_buf[src_f * ch + c] * w;
                    }
                }
                self.has_prev_tail = true;
                self.frac_pos = ha;
            } else {
                let nominal = self.frac_pos.round() as isize;
                let max_start = (avail_frames - self.win_frames) as isize;
                let lo = (nominal - self.search_delta as isize).max(0);
                let hi = (nominal + self.search_delta as isize).min(max_start);

                let best_start = if hi <= lo {
                    lo.max(0) as usize
                } else {
                    self.find_best_alignment(lo as usize, hi as usize, ch)
                };

                for f in 0..self.hop_out {
                    let w = self.hann[f];
                    for c in 0..ch {
                        let s = self.in_buf[(best_start + f) * ch + c] * w;
                        self.out_queue.push_back(self.prev_tail[f * ch + c] + s);
                    }
                }
                for f in 0..self.hop_out {
                    let w = self.hann[self.hop_out + f];
                    for c in 0..ch {
                        self.prev_tail[f * ch + c] =
                            self.in_buf[(best_start + self.hop_out + f) * ch + c] * w;
                    }
                }

                self.frac_pos = best_start as f64 + ha;
            }

            // Discard frames well behind search range so memory stays bounded (~25ms).
            let safe_keep_from = (self.frac_pos.floor() as usize).saturating_sub(self.search_delta);
            if safe_keep_from > self.hop_out {
                let drop_frames = safe_keep_from;
                self.in_buf.drain(..drop_frames * ch);
                self.frac_pos -= drop_frames as f64;
            }
        }
    }

    fn find_best_alignment(&self, lo: usize, hi: usize, ch: usize) -> usize {
        let mut best_pos = lo;
        let mut best_score = f32::NEG_INFINITY;
        // Stride by 2 samples on correlation comparison for near-zero CPU overhead.
        for start in lo..=hi {
            let mut dot = 0.0f32;
            let mut energy = 1e-6f32;
            let mut f = 0;
            while f < self.hop_out {
                let a = self.prev_tail[f * ch];
                let b = self.in_buf[(start + f) * ch];
                dot += a * b;
                energy += b * b;
                f += 2;
            }
            let score = dot / energy.sqrt();
            if score > best_score {
                best_score = score;
                best_pos = start;
            }
        }
        best_pos
    }
}

pub struct PlaybackProgressTracker {
    samples_consumed: AtomicU64,
    channels: AtomicU32,
    sample_rate: AtomicU32,
}

impl PlaybackProgressTracker {
    pub fn new(channels: u16, sample_rate: u32, start_secs: f64) -> Self {
        let ch = channels.max(1) as u32;
        let sr = sample_rate.max(1);
        let initial_samples = if start_secs.is_finite() && start_secs > 0.0 {
            (start_secs * ch as f64 * sr as f64).round() as u64
        } else {
            0
        };
        Self {
            samples_consumed: AtomicU64::new(initial_samples),
            channels: AtomicU32::new(ch),
            sample_rate: AtomicU32::new(sr),
        }
    }

    pub fn set_position_secs(&self, pos_secs: f64) {
        let ch = self.channels.load(Ordering::Relaxed).max(1) as f64;
        let sr = self.sample_rate.load(Ordering::Relaxed).max(1) as f64;
        let samples = (pos_secs.max(0.0) * ch * sr).round() as u64;
        self.samples_consumed.store(samples, Ordering::Release);
    }

    pub fn add_samples(&self, count: u64) {
        self.samples_consumed.fetch_add(count, Ordering::Relaxed);
    }

    pub fn position_secs(&self) -> f64 {
        let ch = self.channels.load(Ordering::Relaxed).max(1) as f64;
        let sr = self.sample_rate.load(Ordering::Relaxed).max(1) as f64;
        self.samples_consumed.load(Ordering::Acquire) as f64 / (ch * sr)
    }
}

/// Real-time rodio::Source DSP processor wrapping InstrumentedDecoder.
pub struct DspSource {
    inner: InstrumentedDecoder,
    shared: Arc<DspSharedState>,
    progress: Arc<PlaybackProgressTracker>,
    channels: usize,
    sample_rate: u32,
    last_version: u64,
    params: DspParamSnapshot,
    eq_coeffs: [BiquadCoeffs; 10],
    bass_coeff: BiquadCoeffs,
    eq_states: [[BiquadState; 10]; MAX_CHANNELS],
    bass_states: [BiquadState; MAX_CHANNELS],
    norm_gain_smooth: f32,
    target_norm_gain: f32,
    wsola: WsolaStretcher,
    staged_frame: Vec<f32>,
    staged_frame_idx: usize,
    vis_accum: [f32; FFT_SIZE],
    vis_idx: usize,
}

impl DspSource {
    pub fn new(
        inner: InstrumentedDecoder,
        shared: Arc<DspSharedState>,
        progress: Arc<PlaybackProgressTracker>,
    ) -> Self {
        let channels = inner.channels() as usize;
        let sample_rate = inner.sample_rate();
        let params = shared.snapshot_params();
        let target_norm_gain = params.normalization_gain_linear();
        let mut src = Self {
            inner,
            shared,
            progress,
            channels: channels.clamp(1, MAX_CHANNELS),
            sample_rate,
            last_version: params.version,
            params,
            eq_coeffs: [BiquadCoeffs::bypass(); 10],
            bass_coeff: BiquadCoeffs::bypass(),
            eq_states: [[BiquadState::default(); 10]; MAX_CHANNELS],
            bass_states: [BiquadState::default(); MAX_CHANNELS],
            norm_gain_smooth: target_norm_gain,
            target_norm_gain,
            wsola: WsolaStretcher::new(channels, sample_rate),
            staged_frame: Vec::with_capacity(channels.clamp(1, MAX_CHANNELS)),
            staged_frame_idx: 0,
            vis_accum: [0.0; FFT_SIZE],
            vis_idx: 0,
        };
        src.recompute_coeffs();
        src
    }

    fn sync_params_if_changed(&mut self) {
        let ver = self.shared.version.load(Ordering::Acquire);
        if ver != self.last_version {
            let next = self.shared.snapshot_params();
            self.last_version = next.version;
            self.params = next;
            self.recompute_coeffs();
        }
    }

    fn recompute_coeffs(&mut self) {
        let fs = self.sample_rate as f32;
        self.bass_coeff = BiquadCoeffs::low_shelf(80.0, fs, self.params.bass_boost_db);
        if self.params.is_eq_active() {
            for i in 0..10 {
                let gain = self.params.eq_gains[i];
                let freq = EQ_FREQUENCIES[i];
                self.eq_coeffs[i] = if i == 0 {
                    BiquadCoeffs::low_shelf(freq, fs, gain)
                } else if i == 9 {
                    BiquadCoeffs::high_shelf(freq, fs, gain)
                } else {
                    BiquadCoeffs::peaking(freq, fs, 1.4, gain)
                };
            }
        } else {
            self.eq_coeffs = [BiquadCoeffs::bypass(); 10];
        }
        self.target_norm_gain = self.params.normalization_gain_linear();
    }

    /// Reads 1 interleaved frame directly from inner decoder and tracks true progress.
    fn pull_raw_frame(&mut self, out: &mut [f32]) -> bool {
        for slot in out.iter_mut() {
            match self.inner.next() {
                Some(s) => *slot = s,
                None => return false,
            }
        }
        self.progress.add_samples(out.len() as u64);
        true
    }

    /// Reads 1 interleaved frame either directly or via WSOLA time-stretch.
    fn next_stretched_frame(&mut self) -> Option<&[f32]> {
        let ch = self.channels;
        self.staged_frame.resize(ch, 0.0);

        let speed = self.params.playback_speed;
        if (speed - 1.0).abs() < 0.01 {
            // Drain any leftover WSOLA queue first so switching speed back to 1.0x is seamless
            if self.wsola.out_queue.len() >= ch {
                for slot in self.staged_frame.iter_mut() {
                    *slot = self.wsola.out_queue.pop_front().unwrap_or(0.0);
                }
                return Some(&self.staged_frame);
            }
            self.wsola.reset();
            let mut raw = [0.0f32; MAX_CHANNELS];
            if !self.pull_raw_frame(&mut raw[..ch]) {
                return None;
            }
            self.staged_frame.copy_from_slice(&raw[..ch]);
            return Some(&self.staged_frame);
        }

        let inner = &mut self.inner;
        let progress = &self.progress;
        self.wsola.fill_until_ready(
            &mut |buf| {
                let mut frame_ok = true;
                let start = buf.len();
                for _ in 0..ch {
                    match inner.next() {
                        Some(s) => buf.push(s),
                        None => {
                            frame_ok = false;
                            break;
                        }
                    }
                }
                if frame_ok {
                    progress.add_samples(ch as u64);
                    true
                } else {
                    buf.truncate(start);
                    false
                }
            },
            speed,
        );

        if self.wsola.out_queue.len() < ch {
            return None;
        }
        for slot in self.staged_frame.iter_mut() {
            *slot = self.wsola.out_queue.pop_front().unwrap_or(0.0);
        }
        Some(&self.staged_frame)
    }

    fn process_staged_frame(&mut self) {
        let ch = self.channels;
        // 1. Optional Stereo Center Vocal Cancellation (L - R)
        if self.params.karaoke_enabled && ch >= 2 {
            let side = (self.staged_frame[0] - self.staged_frame[1]) * 0.70710677;
            self.staged_frame[0] = side;
            self.staged_frame[1] = side;
        }

        let bass_active = self.params.bass_boost_db > 0.05;
        let eq_active = self.params.is_eq_active();
        let active_bands: [bool; 10] = if eq_active {
            std::array::from_fn(|b| self.params.eq_gains[b].abs() >= 0.05)
        } else {
            [false; 10]
        };

        // 2. Smooth loudness normalization ramp
        self.norm_gain_smooth += (self.target_norm_gain - self.norm_gain_smooth) * 0.002;
        let norm_g = self.norm_gain_smooth;

        for c in 0..ch {
            let mut s = self.staged_frame[c];
            if bass_active {
                s = self.bass_states[c].process(s, &self.bass_coeff);
            }
            if eq_active {
                for b in 0..10 {
                    if active_bands[b] {
                        s = self.eq_states[c][b].process(s, &self.eq_coeffs[b]);
                    }
                }
            }
            s *= norm_g;
            // Transparent soft-knee peak limiter above 0.92
            let abs_s = s.abs();
            if abs_s > 0.92 {
                let excess = abs_s - 0.92;
                let limited = 0.92 + 0.075 * (excess / (excess + 0.075));
                s = limited.copysign(s);
            }
            self.staged_frame[c] = s;
        }

        // 3. Gated visualizer mono accumulator (0 overhead when inactive)
        if self.shared.visualizer_active.load(Ordering::Relaxed) {
            let mono = if ch >= 2 {
                (self.staged_frame[0] + self.staged_frame[1]) * 0.5
            } else {
                self.staged_frame[0]
            };
            self.vis_accum[self.vis_idx] = mono;
            self.vis_idx += 1;
            if self.vis_idx >= FFT_SIZE {
                self.shared.push_visualizer_window(&self.vis_accum);
                self.vis_idx = 0;
            }
        }
    }
}

impl Iterator for DspSource {
    type Item = rodio::Sample;

    fn next(&mut self) -> Option<Self::Item> {
        if self.staged_frame_idx < self.staged_frame.len() {
            let sample = self.staged_frame[self.staged_frame_idx];
            self.staged_frame_idx += 1;
            return Some(sample);
        }

        self.sync_params_if_changed();
        if self.next_stretched_frame().is_none() {
            return None;
        }
        self.process_staged_frame();
        let sample = self.staged_frame[0];
        self.staged_frame_idx = 1;
        Some(sample)
    }
}

impl Source for DspSource {
    fn current_span_len(&self) -> Option<usize> {
        if (self.params.playback_speed - 1.0).abs() >= 0.01 {
            None
        } else {
            self.inner.current_span_len()
        }
    }

    fn channels(&self) -> rodio::ChannelCount {
        self.inner.channels()
    }

    fn sample_rate(&self) -> rodio::SampleRate {
        self.inner.sample_rate()
    }

    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), rodio::source::SeekError> {
        let res = self.inner.try_seek(pos);
        if res.is_ok() {
            self.progress.set_position_secs(pos.as_secs_f64());
            self.wsola.reset();
            self.staged_frame.clear();
            self.staged_frame_idx = 0;
            for ch_states in &mut self.eq_states {
                for state in ch_states.iter_mut() {
                    state.reset();
                }
            }
            for state in &mut self.bass_states {
                state.reset();
            }
        }
        res
    }
}

/// Computes an EBU R128 / ITU-R BS.1770 loudness estimate in LUFS on a representative
/// window of the audio file natively in Rust without loading the file into WebKit.
pub fn compute_file_lufs(path: &Path) -> Result<f32, String> {
    let file = File::open(path).map_err(|e| format!("Cannot open file for LUFS: {e}"))?;
    let telemetry = Arc::new(DecoderTelemetry::new());
    let mut decoder = crate::native_decoder::open_instrumented_decoder(file, telemetry)?;
    let ch = decoder.channels().max(1) as usize;
    let sr = decoder.sample_rate().max(1) as f64;
    let dur_secs = decoder.total_duration().map(|d| d.as_secs_f64()).unwrap_or(0.0);

    // Seek near 35% of track if > 45s so intro silence doesn't bias loudness estimate
    let window_secs = 24.0;
    if dur_secs > 45.0 {
        let start = ((dur_secs - window_secs) * 0.4).max(0.0);
        let _ = decoder.try_seek(Duration::from_secs_f64(start));
    }

    let max_samples = (window_secs * sr * ch as f64) as usize;
    let mut sum_sq = 0.0f64;
    let mut count = 0usize;

    // Decimate by 2 for 2x faster scanning while keeping accurate RMS estimate
    let mut step = 0usize;
    for sample in decoder {
        if count >= max_samples {
            break;
        }
        if step & 1 == 0 {
            let s = sample as f64;
            sum_sq += s * s;
            count += 1;
        }
        step += 1;
    }

    if count == 0 {
        return Ok(-14.0);
    }
    let mean_sq = sum_sq / count as f64;
    if mean_sq <= 1e-10 {
        return Ok(-70.0);
    }
    let lufs = -0.691 + 10.0 * mean_sq.log10();
    Ok((lufs as f32).clamp(-70.0, 0.0))
}

fn radix2_fft(re: &mut [f32; FFT_SIZE], im: &mut [f32; FFT_SIZE]) {
    let n = FFT_SIZE;
    let mut j = 0usize;
    for i in 1..n {
        let mut bit = n >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }

    let mut len = 2usize;
    while len <= n {
        let half = len >> 1;
        let ang = -2.0 * PI / len as f32;
        let wlen_re = ang.cos();
        let wlen_im = ang.sin();
        let mut i = 0usize;
        while i < n {
            let mut w_re = 1.0f32;
            let mut w_im = 0.0f32;
            for k in 0..half {
                let u_re = re[i + k];
                let u_im = im[i + k];
                let v_re = re[i + k + half] * w_re - im[i + k + half] * w_im;
                let v_im = re[i + k + half] * w_im + im[i + k + half] * w_re;
                re[i + k] = u_re + v_re;
                im[i + k] = u_im + v_im;
                re[i + k + half] = u_re - v_re;
                im[i + k + half] = u_im - v_im;
                let next_w_re = w_re * wlen_re - w_im * wlen_im;
                w_im = w_re * wlen_im + w_im * wlen_re;
                w_re = next_w_re;
            }
            i += len;
        }
        len <<= 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn biquad_lowshelf_boosts_low_frequency_energy_without_nan() {
        let fs = 44100.0f32;
        let coeff = BiquadCoeffs::low_shelf(80.0, fs, 9.0);
        let mut st = BiquadState::default();
        let mut in_energy = 0.0f32;
        let mut out_energy = 0.0f32;
        for i in 0..2000 {
            let x = 0.3 * (2.0 * PI * 60.0 * i as f32 / fs).sin();
            let y = st.process(x, &coeff);
            assert!(y.is_finite());
            if i > 500 {
                in_energy += x * x;
                out_energy += y * y;
            }
        }
        assert!(out_energy > in_energy * 2.5);
    }

    #[test]
    fn biquad_filters_remain_finite_and_stable_at_supported_edge_rates() {
        let sample_rates = [8_000.0f32, 16_000.0, 44_100.0, 48_000.0, 96_000.0];
        let frequencies = [10.0f32, 32.0, 80.0, 1_000.0, 16_000.0, 48_000.0];
        let gains = [-12.0f32, -6.0, 6.0, 12.0];

        for sample_rate in sample_rates {
            for frequency in frequencies {
                for gain in gains {
                    let filters = [
                        BiquadCoeffs::low_shelf(frequency, sample_rate, gain),
                        BiquadCoeffs::high_shelf(frequency, sample_rate, gain),
                        BiquadCoeffs::peaking(frequency, sample_rate, 1.4, gain),
                    ];
                    for coeff in filters {
                        assert!(
                            [coeff.b0, coeff.b1, coeff.b2, coeff.a1, coeff.a2]
                                .iter()
                                .all(|value| value.is_finite()),
                            "non-finite coefficient at fs={sample_rate}, f={frequency}, gain={gain}"
                        );
                        assert!(coeff.a2.abs() < 1.0);
                        assert!(1.0 + coeff.a1 + coeff.a2 > 0.0);
                        assert!(1.0 - coeff.a1 + coeff.a2 > 0.0);

                        let mut state = BiquadState::default();
                        for index in 0..8_192 {
                            let input = if index == 0 { 1.0 } else { 0.0 };
                            let output = state.process(input, &coeff);
                            assert!(output.is_finite());
                            assert!(output.abs() < 64.0);
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn fft_peaks_at_expected_frequency_bin() {
        let sr = 44100.0f32;
        let target_bin = 32usize;
        let tone_hz = target_bin as f32 * sr / FFT_SIZE as f32;
        let mut re = [0.0f32; FFT_SIZE];
        let mut im = [0.0f32; FFT_SIZE];
        for i in 0..FFT_SIZE {
            re[i] = (2.0 * PI * tone_hz * i as f32 / sr).sin();
        }
        radix2_fft(&mut re, &mut im);
        let peak_bin = (1..FFT_SIZE / 2)
            .max_by(|&a, &b| {
                let ma = re[a] * re[a] + im[a] * im[a];
                let mb = re[b] * re[b] + im[b] * im[b];
                ma.total_cmp(&mb)
            })
            .unwrap();
        assert_eq!(peak_bin, target_bin);
    }

    #[test]
    fn wsola_time_stretcher_changes_output_length_cleanly() {
        let mut wsola = WsolaStretcher::new(1, 44100);
        let total_in_samples = 22050usize;
        let mut idx = 0usize;
        let mut out_count = 0usize;
        loop {
            wsola.fill_until_ready(
                &mut |buf| {
                    if idx >= total_in_samples {
                        return false;
                    }
                    let s = 0.4 * (2.0 * PI * 440.0 * idx as f32 / 44100.0).sin();
                    buf.push(s);
                    idx += 1;
                    true
                },
                1.5,
            );
            if wsola.out_queue.is_empty() {
                break;
            }
            out_count += wsola.out_queue.len();
            wsola.out_queue.clear();
        }
        // At 1.5x speed, output count should be roughly 2/3 of input count
        assert!(out_count > 10_000 && out_count < 18_500, "unexpected out_count={out_count}");
    }

    #[test]
    fn compute_file_lufs_reads_fixture_safely() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/aac-tail-moov.m4a");
        if path.exists() {
            let lufs = compute_file_lufs(&path).unwrap();
            assert!((-70.0..=0.0).contains(&lufs));
        }
    }
}
