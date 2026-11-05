# Decoder fixtures

These small synthetic tones contain no third-party recordings. Generated with FFmpeg:

```sh
ffmpeg -f lavfi -i 'sine=frequency=440:duration=0.3' -c:a aac aac-tail-moov.m4a
ffmpeg -f lavfi -i 'sine=frequency=440:duration=0.3' -c:a alac -movflags +faststart alac-faststart.m4a
```

The first file puts MP4 metadata after audio data. Opening both files and seeking exercises the byte-length/seekability bug that previously panicked the native decoder. The fixtures run without FFmpeg at test time; optional real-file conversion tests require it.
