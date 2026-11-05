//! Shared file decoder for inspection and playback. Keep both paths identical:
//! a generic Read+Seek wrapper loses the file length needed by MP4 demuxers.
use std::fs::File;
use std::io::BufReader;
use rodio::Decoder;

pub fn open_decoder(file: File) -> Result<Decoder<BufReader<File>>, String> {
    // A malformed file must not terminate the native audio command thread.
    std::panic::catch_unwind(|| Decoder::try_from(file))
        .map_err(|_| "Audio decoder failed while opening this file; try a separate converted copy".to_string())?
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use rodio::Source;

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
    fn malformed_file_returns_error_without_panicking() {
        let file = File::open(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml")).unwrap();
        assert!(open_decoder(file).is_err());
    }
}
