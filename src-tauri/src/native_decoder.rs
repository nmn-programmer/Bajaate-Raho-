//! Shared file decoder for inspection and playback. Keep both paths identical:
//! a generic Read+Seek wrapper loses the file length needed by MP4 demuxers.
use std::fs::File;
use std::io::BufReader;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use rodio::{Decoder, Source};

pub fn open_decoder(file: File) -> Result<Decoder<BufReader<File>>, String> {
    open_decoder_with_capacity(file, 8 * 1024)
}

pub fn open_decoder_with_capacity(
    file: File,
    buffer_capacity: usize,
) -> Result<Decoder<BufReader<File>>, String> {
    let byte_len = file.metadata().ok().map(|m| m.len());
    // A malformed file must not terminate the native audio command thread.
    let reader = BufReader::with_capacity(buffer_capacity.max(8 * 1024), file);
    std::panic::catch_unwind(|| {
        let mut builder = Decoder::builder().with_data(reader).with_seekable(true);
        if let Some(len) = byte_len {
            builder = builder.with_byte_len(len);
        }
        builder.build()
    })
    .map_err(|_| "Audio decoder failed while opening this file; try a separate converted copy".to_string())?
    .map_err(|error| error.to_string())
}

#[derive(Debug, Default)]
pub struct DecoderTelemetry {
    pub samples_yielded: AtomicU64,
    pub stream_eof: AtomicBool,
}

impl DecoderTelemetry {
    pub fn new() -> Self {
        Self {
            samples_yielded: AtomicU64::new(0),
            stream_eof: AtomicBool::new(false),
        }
    }

    pub fn samples(&self) -> u64 {
        self.samples_yielded.load(Ordering::Relaxed)
    }

    pub fn is_eof(&self) -> bool {
        self.stream_eof.load(Ordering::Acquire)
    }
}

pub struct InstrumentedDecoder {
    inner: Decoder<BufReader<File>>,
    telemetry: Arc<DecoderTelemetry>,
}

impl Iterator for InstrumentedDecoder {
    type Item = rodio::Sample;

    fn next(&mut self) -> Option<Self::Item> {
        match self.inner.next() {
            Some(sample) => {
                self.telemetry.samples_yielded.fetch_add(1, Ordering::Relaxed);
                Some(sample)
            }
            None => {
                self.telemetry.stream_eof.store(true, Ordering::Release);
                None
            }
        }
    }
}

impl Source for InstrumentedDecoder {
    fn current_span_len(&self) -> Option<usize> {
        self.inner.current_span_len()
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
            self.telemetry.stream_eof.store(false, Ordering::Release);
        }
        res
    }
}

pub fn open_instrumented_decoder(
    file: File,
    telemetry: Arc<DecoderTelemetry>,
) -> Result<InstrumentedDecoder, String> {
    open_instrumented_decoder_with_capacity(file, telemetry, 8 * 1024)
}

pub fn open_instrumented_decoder_with_capacity(
    file: File,
    telemetry: Arc<DecoderTelemetry>,
    buffer_capacity: usize,
) -> Result<InstrumentedDecoder, String> {
    let inner = open_decoder_with_capacity(file, buffer_capacity)?;
    Ok(InstrumentedDecoder { inner, telemetry })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mp4_files_decode_and_seek_with_length_available() {
        for name in ["aac-tail-moov.m4a", "alac-faststart.m4a"] {
            let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures").join(name);
            let mut decoder = open_decoder(File::open(path).unwrap()).unwrap();
            assert!(decoder.next().is_some(), "{name} has no samples");
            decoder.try_seek(std::time::Duration::from_millis(100)).unwrap();
            assert!(decoder.next().is_some(), "{name} seek lost audio");
            assert!(decoder.total_duration().unwrap().as_secs_f64() > 0.2);
        }
    }

    #[test]
    fn instrumented_decoder_tracks_samples_and_eof() {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/aac-tail-moov.m4a");
        let telemetry = Arc::new(DecoderTelemetry::new());
        let mut decoder = open_instrumented_decoder(File::open(path).unwrap(), Arc::clone(&telemetry)).unwrap();
        assert!(decoder.next().is_some());
        assert_eq!(telemetry.samples(), 1);
        assert!(!telemetry.is_eof());
    }

    #[test]
    fn malformed_file_returns_error_without_panicking() {
        let file = File::open(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml")).unwrap();
        assert!(open_decoder(file).is_err());
    }
}
