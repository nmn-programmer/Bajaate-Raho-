/*
 * Decouple file decoding and DSP processing from the real-time audio callback thread.
 * Spawns a dedicated producer thread that fills a bounded PCM ring buffer ahead of playback.
 * Used by `src-tauri/src/audio_engine.rs` to eliminate disk I/O and decoder micro-stutters.
 */

use std::collections::VecDeque;
use std::sync::{Arc, Condvar, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use rodio::source::SeekError;
use rodio::Source;

const PRODUCER_BATCH_SAMPLES: usize = 2048;
const CONSUMER_CHUNK_SAMPLES: usize = 512;
const INITIAL_PREFILL_SAMPLES: usize = 8192;
const INITIAL_PREFILL_TIMEOUT: Duration = Duration::from_millis(350);
const CONSUMER_WAIT_TIMEOUT: Duration = Duration::from_millis(40);
const SEEK_TIMEOUT: Duration = Duration::from_secs(5);

struct SeekRequest {
    pos: Duration,
    reply: std::sync::mpsc::Sender<Result<(), SeekError>>,
}

struct RingState {
    buffer: VecDeque<f32>,
    eof: bool,
    stopped: bool,
    pending_seek: Option<SeekRequest>,
}

struct SharedRing {
    state: Mutex<RingState>,
    cvar: Condvar,
    max_samples: usize,
    low_water: usize,
}

/// Wraps any `rodio::Source<Item = f32>` behind a bounded background-decoded PCM ring buffer.
pub struct BufferedDspSource {
    shared: Arc<SharedRing>,
    local_buf: Vec<f32>,
    local_idx: usize,
    channels: rodio::ChannelCount,
    sample_rate: rodio::SampleRate,
    total_duration: Option<Duration>,
    producer_handle: Option<JoinHandle<()>>,
}

impl BufferedDspSource {
    pub fn new<S>(inner: S) -> Self
    where
        S: Source<Item = f32> + Send + 'static,
    {
        let channels = inner.channels();
        let sample_rate = inner.sample_rate();
        let total_duration = inner.total_duration();

        // Keep ~400ms of decoded PCM buffered in RAM (clamped to ~64KB-384KB).
        let samples_per_sec = (sample_rate.max(8000) as usize) * (channels.max(1) as usize);
        let max_samples = (samples_per_sec * 2 / 5).clamp(16_384, 96_000);
        let low_water = (max_samples * 3) / 4;

        let shared = Arc::new(SharedRing {
            state: Mutex::new(RingState {
                buffer: VecDeque::with_capacity(max_samples),
                eof: false,
                stopped: false,
                pending_seek: None,
            }),
            cvar: Condvar::new(),
            max_samples,
            low_water,
        });

        let thread_shared = Arc::clone(&shared);
        let producer_handle = std::thread::Builder::new()
            .name("bajaate-audio-decoder".to_string())
            .spawn(move || run_producer_loop(inner, thread_shared))
            .ok();

        // Synchronously wait for the initial audio burst so frame 0 starts without underrun.
        if producer_handle.is_some() {
            let target_prefill = INITIAL_PREFILL_SAMPLES.min(max_samples);
            let deadline = Instant::now() + INITIAL_PREFILL_TIMEOUT;
            if let Ok(mut guard) = shared.state.lock() {
                while guard.buffer.len() < target_prefill && !guard.eof && !guard.stopped {
                    let remaining = deadline.saturating_duration_since(Instant::now());
                    if remaining.is_zero() {
                        break;
                    }
                    let (next_guard, wait_res) =
                        match shared.cvar.wait_timeout(guard, remaining) {
                            Ok(pair) => pair,
                            Err(poisoned) => poisoned.into_inner(),
                        };
                    guard = next_guard;
                    if wait_res.timed_out() {
                        break;
                    }
                }
            }
        }

        Self {
            shared,
            local_buf: Vec::with_capacity(CONSUMER_CHUNK_SAMPLES),
            local_idx: 0,
            channels,
            sample_rate,
            total_duration,
            producer_handle,
        }
    }

    fn refill_local(&mut self) -> bool {
        self.local_buf.clear();
        self.local_idx = 0;

        let Ok(mut guard) = self.shared.state.lock() else {
            return false;
        };

        if guard.buffer.is_empty() && !guard.eof && !guard.stopped {
            let (next_guard, _) = match self.shared.cvar.wait_timeout(guard, CONSUMER_WAIT_TIMEOUT) {
                Ok(pair) => pair,
                Err(poisoned) => poisoned.into_inner(),
            };
            guard = next_guard;
        }

        let to_take = guard.buffer.len().min(CONSUMER_CHUNK_SAMPLES);
        if to_take > 0 {
            self.local_buf.extend(guard.buffer.drain(..to_take));
        }

        let should_wake_producer = guard.buffer.len() <= self.shared.low_water;
        drop(guard);

        if should_wake_producer {
            self.shared.cvar.notify_all();
        }

        !self.local_buf.is_empty()
    }
}

fn run_producer_loop<S>(mut inner: S, shared: Arc<SharedRing>)
where
    S: Source<Item = f32> + Send + 'static,
{
    let mut batch = Vec::with_capacity(PRODUCER_BATCH_SAMPLES);

    loop {
        let seek_req = {
            let Ok(mut guard) = shared.state.lock() else {
                return;
            };
            loop {
                if guard.stopped {
                    return;
                }
                if let Some(req) = guard.pending_seek.take() {
                    break Some(req);
                }
                if !guard.eof && guard.buffer.len() < shared.max_samples {
                    break None;
                }
                guard = match shared.cvar.wait(guard) {
                    Ok(g) => g,
                    Err(poisoned) => poisoned.into_inner(),
                };
            }
        };

        if let Some(req) = seek_req {
            let res = inner.try_seek(req.pos);
            if res.is_ok() {
                if let Ok(mut guard) = shared.state.lock() {
                    guard.buffer.clear();
                    guard.eof = false;
                }
                // Warm a small batch immediately after seek so resume is instantaneous.
                batch.clear();
                for _ in 0..PRODUCER_BATCH_SAMPLES {
                    match inner.next() {
                        Some(s) => batch.push(s),
                        None => break,
                    }
                }
                if let Ok(mut guard) = shared.state.lock() {
                    if guard.pending_seek.is_none() && !guard.stopped {
                        if batch.len() < PRODUCER_BATCH_SAMPLES {
                            guard.eof = true;
                        }
                        guard.buffer.extend(batch.drain(..));
                    }
                }
            }
            let _ = req.reply.send(res);
            shared.cvar.notify_all();
            continue;
        }

        batch.clear();
        let mut hit_eof = false;
        for _ in 0..PRODUCER_BATCH_SAMPLES {
            match inner.next() {
                Some(sample) => batch.push(sample),
                None => {
                    hit_eof = true;
                    break;
                }
            }
        }

        if let Ok(mut guard) = shared.state.lock() {
            if guard.stopped {
                return;
            }
            if guard.pending_seek.is_some() {
                continue;
            }
            if !batch.is_empty() {
                guard.buffer.extend(batch.drain(..));
            }
            if hit_eof {
                guard.eof = true;
            }
        }
        shared.cvar.notify_all();
    }
}

impl Iterator for BufferedDspSource {
    type Item = f32;

    #[inline]
    fn next(&mut self) -> Option<Self::Item> {
        if self.local_idx < self.local_buf.len() {
            let sample = self.local_buf[self.local_idx];
            self.local_idx += 1;
            return Some(sample);
        }
        if self.refill_local() {
            let sample = self.local_buf[0];
            self.local_idx = 1;
            Some(sample)
        } else {
            None
        }
    }
}

impl Source for BufferedDspSource {
    fn current_span_len(&self) -> Option<usize> {
        None
    }

    fn channels(&self) -> rodio::ChannelCount {
        self.channels
    }

    fn sample_rate(&self) -> rodio::SampleRate {
        self.sample_rate
    }

    fn total_duration(&self) -> Option<Duration> {
        self.total_duration
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.local_buf.clear();
        self.local_idx = 0;

        let (reply_tx, reply_rx) = std::sync::mpsc::channel();
        {
            let Ok(mut guard) = self.shared.state.lock() else {
                return Err(SeekError::NotSupported {
                    underlying_source: "BufferedDspSource lock poisoned",
                });
            };
            if guard.stopped {
                return Err(SeekError::NotSupported {
                    underlying_source: "BufferedDspSource stopped",
                });
            }
            guard.pending_seek = Some(SeekRequest {
                pos,
                reply: reply_tx,
            });
        }
        self.shared.cvar.notify_all();

        reply_rx.recv_timeout(SEEK_TIMEOUT).unwrap_or({
            Err(SeekError::NotSupported {
                underlying_source: "BufferedDspSource seek timed out",
            })
        })
    }
}

impl Drop for BufferedDspSource {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.shared.state.lock() {
            guard.stopped = true;
        }
        self.shared.cvar.notify_all();
        if let Some(handle) = self.producer_handle.take() {
            let _ = handle.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::num::NonZero;

    struct CountingSource {
        pos: usize,
        len: usize,
    }

    impl Iterator for CountingSource {
        type Item = f32;

        fn next(&mut self) -> Option<Self::Item> {
            if self.pos >= self.len {
                return None;
            }
            let val = self.pos as f32;
            self.pos += 1;
            Some(val)
        }
    }

    impl Source for CountingSource {
        fn current_span_len(&self) -> Option<usize> {
            None
        }

        fn channels(&self) -> rodio::ChannelCount {
            NonZero::new(2).map(|n| n.get()).unwrap_or(2)
        }

        fn sample_rate(&self) -> rodio::SampleRate {
            NonZero::new(44100).map(|n| n.get()).unwrap_or(44100)
        }

        fn total_duration(&self) -> Option<Duration> {
            Some(Duration::from_secs(1))
        }

        fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
            let target = (pos.as_secs_f64() * 44100.0 * 2.0) as usize;
            self.pos = target.min(self.len);
            Ok(())
        }
    }

    #[test]
    fn buffered_source_streams_all_samples_and_seeks() {
        let inner = CountingSource {
            pos: 0,
            len: 50_000,
        };
        let mut buffered = BufferedDspSource::new(inner);

        for expected in 0..5000 {
            assert_eq!(buffered.next(), Some(expected as f32));
        }

        buffered
            .try_seek(Duration::from_millis(500))
            .expect("seek should succeed");
        let after_seek = buffered.next().expect("sample after seek");
        assert!(after_seek >= 40_000.0, "expected seek near 44100, got {after_seek}");
    }
}
