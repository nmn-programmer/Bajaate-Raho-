/*
 * Implement library scanner behavior in the native desktop layer.
 * Handle work that needs Rust, operating-system APIs, or native audio.
 * Commands are registered by Tauri and called through `lib/native/`.
 */

use lofty::file::{AudioFile, TaggedFileExt};
use lofty::picture::PictureType as LoftyPictureType;
use lofty::tag::{Accessor, ItemKey};
use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::fs::File;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

use crate::audio_payload;
use crate::local_paths;
use crate::native_decoder::open_decoder;
use crate::sidecars;

pub const SUPPORTED_AUDIO_EXTENSIONS: [&str; 15] = [
    "webm", "caf", "m4b", "mp3", "flac", "wav", "m4a", "ogg", "oga", "aac", "opus", "wma",
    "aiff", "aif", "alac",
];

pub const SUPPORTED_PLAYLIST_EXTENSIONS: [&str; 3] = ["m3u", "m3u8", "pls"];

pub fn is_supported_audio_ext(ext: &str) -> bool {
    let lower = ext.to_ascii_lowercase();
    SUPPORTED_AUDIO_EXTENSIONS.contains(&lower.as_str())
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ScannedNativeTrack {
    #[serde(rename = "filePath")]
    pub file_path: String,
    #[serde(rename = "fileName")]
    pub file_name: String,
    #[serde(rename = "relativePath")]
    pub relative_path: String,
    pub title: Option<String>,
    pub artist: Option<String>,
    #[serde(rename = "albumArtist")]
    pub album_artist: Option<String>,
    pub album: Option<String>,
    pub year: Option<i32>,
    pub genre: Option<String>,
    pub bpm: Option<i32>,
    #[serde(rename = "trackNumber")]
    pub track_number: Option<u32>,
    #[serde(rename = "musicalKey")]
    pub musical_key: Option<String>,
    pub comment: Option<String>,
    pub duration: Option<i32>,
    #[serde(rename = "fileSize")]
    pub file_size: u64,
    pub format: String,
    #[serde(rename = "coverArt")]
    pub cover_art: Option<String>,
    #[serde(rename = "lrcLyrics")]
    pub lrc_lyrics: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ScanResult {
    pub warnings: Vec<String>,
    pub tracks: Vec<ScannedNativeTrack>,
    pub playlists: Vec<ScannedPlaylist>,
    #[serde(rename = "folderPath")]
    pub folder_path: String,
    #[serde(rename = "totalScanned")]
    pub total_scanned: usize,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ScannedPlaylist {
    #[serde(rename = "filePath")]
    pub file_path: String,
    #[serde(rename = "relativePath")]
    pub relative_path: String,
    pub content: String,
}

pub fn get_app_cache_subdir(subdir: &str) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(app_data) = std::env::var("LOCALAPPDATA") {
            let p = Path::new(&app_data).join("BajaateRaho").join(subdir);
            let _ = std::fs::create_dir_all(&p);
            return p;
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            let p = Path::new(&home)
                .join("Library")
                .join("Caches")
                .join("BajaateRaho")
                .join(subdir);
            let _ = std::fs::create_dir_all(&p);
            return p;
        }
    }
    #[cfg(target_os = "linux")]
    {
        if let Ok(cache) = std::env::var("XDG_CACHE_HOME") {
            let p = Path::new(&cache).join("bajaateraho").join(subdir);
            let _ = std::fs::create_dir_all(&p);
            return p;
        } else if let Ok(home) = std::env::var("HOME") {
            let p = Path::new(&home).join(".cache").join("bajaateraho").join(subdir);
            let _ = std::fs::create_dir_all(&p);
            return p;
        }
    }
    let p = std::env::temp_dir().join(format!("bajaate_raho_{subdir}"));
    let _ = std::fs::create_dir_all(&p);
    p
}

pub fn get_covers_cache_dir() -> PathBuf {
    get_app_cache_subdir("covers_cache")
}

pub fn get_remote_cache_dir() -> PathBuf {
    get_app_cache_subdir("remote_cache")
}

pub fn resolve_audio_file_path(input_path: &str) -> Option<PathBuf> {
    local_paths::resolve(input_path, Path::is_file)
}

pub fn resolve_audio_folder_path(input_path: &str) -> Option<PathBuf> {
    local_paths::resolve(input_path, Path::is_dir)
}

pub fn read_bounded_file(path: &Path, limit: usize) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let file = File::open(path).map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    file.take((limit + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > limit {
        return Err(format!("File exceeds {limit} byte read limit"));
    }
    Ok(bytes)
}

pub fn cache_sidecar_file(src_path: &Path) -> Option<String> {
    let data = read_bounded_file(src_path, 20 * 1024 * 1024).ok()?;
    let mut hasher = DefaultHasher::new();
    src_path.hash(&mut hasher);
    data.hash(&mut hasher);
    let ext = src_path.extension().and_then(|s| s.to_str()).unwrap_or("jpg");
    let target = get_covers_cache_dir().join(format!("{:016x}.{}", hasher.finish(), ext));
    if !target.exists() && std::fs::write(&target, data).is_err() {
        return None;
    }
    Some(target.to_string_lossy().to_string())
}

pub fn find_sidecar_lyrics(path: &Path) -> Option<String> {
    sidecars::Sidecars::load(path.parent()?).lyrics(path)
}

pub fn find_sidecar_artwork(path: &Path) -> Option<String> {
    sidecars::Sidecars::load(path.parent()?).artwork(path)
}

pub fn cache_embedded_artwork(track_path: &Path, mime_type: &str, data: &[u8]) -> Option<String> {
    if data.len() < 100 {
        return None;
    }
    let mut hasher = DefaultHasher::new();
    track_path.hash(&mut hasher);
    data.hash(&mut hasher);
    let hash = hasher.finish();
    let mime = mime_type.to_ascii_lowercase();
    let ext = if mime.contains("png") {
        "png"
    } else if mime.contains("webp") {
        "webp"
    } else if mime.contains("gif") {
        "gif"
    } else if mime.contains("bmp") {
        "bmp"
    } else {
        "jpg"
    };
    let cache_dir = get_covers_cache_dir();
    let target_file = cache_dir.join(format!("{:016x}.{}", hash, ext));
    if !target_file.exists() && std::fs::write(&target_file, data).is_err() {
        return None;
    }
    Some(target_file.to_string_lossy().to_string())
}

#[derive(Default)]
pub struct ProbedMeta {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album_artist: Option<String>,
    pub album: Option<String>,
    pub year: Option<i32>,
    pub genre: Option<String>,
    pub bpm: Option<i32>,
    pub track_number: Option<u32>,
    pub musical_key: Option<String>,
    pub comment: Option<String>,
    pub duration: Option<i32>,
    pub cover_art: Option<String>,
    pub lrc_lyrics: Option<String>,
    pub bitrate: Option<u32>,
    pub sample_rate: Option<u32>,
    pub channels: Option<u8>,
}

pub fn read_audio_meta(path: &Path) -> Result<ProbedMeta, String> {
    let tagged = std::panic::catch_unwind(|| lofty::read_from_path(path))
        .map_err(|_| "Metadata parser failed for this file".to_string())?
        .map_err(|e| e.to_string())?;
    let mut meta = ProbedMeta::default();

    let props = tagged.properties();
    let secs = props.duration().as_secs_f64();
    if secs >= 1.0 {
        meta.duration = Some(secs.round() as i32);
    }
    meta.bitrate = props.audio_bitrate().or_else(|| props.overall_bitrate());
    meta.sample_rate = props.sample_rate();
    meta.channels = props.channels();

    if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
        let clean = |v: Option<std::borrow::Cow<str>>| {
            v.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
        };
        meta.title = clean(tag.title());
        meta.artist = clean(tag.artist());
        meta.album_artist = tag
            .get_string(&ItemKey::AlbumArtist)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        meta.album = clean(tag.album());
        meta.genre = clean(tag.genre());
        meta.year = tag.year().map(|y| y as i32);
        meta.track_number = tag.track();
        meta.bpm = tag
            .get_string(&ItemKey::Bpm)
            .or_else(|| tag.get_string(&ItemKey::IntegerBpm))
            .and_then(|v| v.parse::<f64>().ok())
            .filter(|v| v.is_finite() && *v > 0.0 && *v <= i32::MAX as f64)
            .map(|v| v.round() as i32);
        meta.musical_key = tag.get_string(&ItemKey::InitialKey).map(str::to_string);
        meta.comment = tag.get_string(&ItemKey::Comment).map(str::to_string);

        if let Some(l) = tag.get_string(&ItemKey::Lyrics) {
            let t = l.trim();
            if !t.is_empty() {
                meta.lrc_lyrics = Some(t.to_string());
            }
        }

        let pics = tag.pictures();
        let pic = pics
            .iter()
            .find(|p| p.pic_type() == LoftyPictureType::CoverFront)
            .or_else(|| pics.first());
        if let Some(pic) = pic {
            let mime = pic.mime_type().map(|m| m.as_str()).unwrap_or("image/jpeg");
            meta.cover_art = cache_embedded_artwork(path, mime, pic.data());
        }
    }

    for tag in tagged.tags() {
        let clean = |v: Option<std::borrow::Cow<str>>| {
            v.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
        };
        if meta.title.is_none() {
            meta.title = clean(tag.title());
        }
        if meta.artist.is_none() {
            meta.artist = clean(tag.artist());
        }
        if meta.album_artist.is_none() {
            meta.album_artist = tag
                .get_string(&ItemKey::AlbumArtist)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string);
        }
        if meta.album.is_none() {
            meta.album = clean(tag.album());
        }
        if meta.genre.is_none() {
            meta.genre = clean(tag.genre());
        }
        if meta.year.is_none() {
            meta.year = tag.year().map(|y| y as i32);
        }
        if meta.track_number.is_none() {
            meta.track_number = tag.track();
        }
        if meta.bpm.is_none() {
            meta.bpm = tag
                .get_string(&ItemKey::Bpm)
                .or_else(|| tag.get_string(&ItemKey::IntegerBpm))
                .and_then(|v| v.parse::<f64>().ok())
                .filter(|v| v.is_finite() && *v > 0.0 && *v <= i32::MAX as f64)
                .map(|v| v.round() as i32);
        }
        if meta.musical_key.is_none() {
            meta.musical_key = tag.get_string(&ItemKey::InitialKey).map(str::to_string);
        }
        if meta.comment.is_none() {
            meta.comment = tag.get_string(&ItemKey::Comment).map(str::to_string);
        }
        if meta.lrc_lyrics.is_none() {
            meta.lrc_lyrics = tag
                .get_string(&ItemKey::Lyrics)
                .map(str::trim)
                .filter(|v| !v.is_empty())
                .map(str::to_string);
        }
        if meta.cover_art.is_none() {
            let pics = tag.pictures();
            if let Some(pic) = pics
                .iter()
                .find(|p| p.pic_type() == LoftyPictureType::CoverFront)
                .or_else(|| pics.first())
            {
                meta.cover_art = cache_embedded_artwork(
                    path,
                    pic.mime_type().map(|m| m.as_str()).unwrap_or("image/jpeg"),
                    pic.data(),
                );
            }
        }
    }
    Ok(meta)
}

#[derive(Debug, Serialize)]
pub struct AudioProbe {
    #[serde(rename = "payloadStatus")]
    pub payload_status: Option<audio_payload::PayloadStatus>,
    pub exists: bool,
    pub readable: bool,
    #[serde(rename = "resolvedPath")]
    pub resolved_path: Option<String>,
    #[serde(rename = "fileSize")]
    pub file_size: u64,
    pub format: String,
    #[serde(rename = "nativeDecodable")]
    pub native_decodable: bool,
    #[serde(rename = "decodeError")]
    pub decode_error: Option<String>,
    pub duration: Option<i32>,
    pub title: Option<String>,
    pub artist: Option<String>,
    #[serde(rename = "albumArtist")]
    pub album_artist: Option<String>,
    pub album: Option<String>,
    pub year: Option<i32>,
    pub genre: Option<String>,
    #[serde(rename = "trackNumber")]
    pub track_number: Option<u32>,
    #[serde(rename = "coverArt")]
    pub cover_art: Option<String>,
    #[serde(rename = "lrcLyrics")]
    pub lrc_lyrics: Option<String>,
    pub bitrate: Option<u32>,
    #[serde(rename = "sampleRate")]
    pub sample_rate: Option<u32>,
    pub channels: Option<u8>,
}

pub fn probe_audio_file_sync(file_path: &str) -> AudioProbe {
    let mut probe = AudioProbe {
        payload_status: None,
        exists: false,
        readable: false,
        resolved_path: None,
        file_size: 0,
        format: String::new(),
        native_decodable: false,
        decode_error: None,
        duration: None,
        title: None,
        artist: None,
        album_artist: None,
        album: None,
        year: None,
        genre: None,
        track_number: None,
        cover_art: None,
        lrc_lyrics: None,
        bitrate: None,
        sample_rate: None,
        channels: None,
    };

    let Some(resolved) = resolve_audio_file_path(file_path) else {
        return probe;
    };
    probe.exists = true;
    probe.resolved_path = Some(resolved.to_string_lossy().to_string());
    probe.format = resolved
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    probe.file_size = std::fs::metadata(&resolved).map(|m| m.len()).unwrap_or(0);

    match File::open(&resolved) {
        Ok(mut file) => {
            probe.readable = true;
            if let Ok(metadata) = file.metadata() {
                probe.file_size = metadata.len();
                probe.payload_status = audio_payload::inspect(&mut file, metadata.len())
                    .ok()
                    .flatten();
            }
            if probe.payload_status.is_some() {
                return probe;
            }
            match open_decoder(file) {
                Ok(_) => probe.native_decodable = true,
                Err(e) => probe.decode_error = Some(e),
            }
        }
        Err(e) => {
            probe.decode_error = Some(format!("Cannot open file: {}", e));
            return probe;
        }
    }

    if let Ok(m) = read_audio_meta(&resolved) {
        probe.duration = m.duration;
        probe.title = m.title;
        probe.artist = m.artist;
        probe.album_artist = m.album_artist;
        probe.album = m.album;
        probe.year = m.year;
        probe.genre = m.genre;
        probe.track_number = m.track_number;
        probe.cover_art = m.cover_art;
        probe.lrc_lyrics = m.lrc_lyrics;
        probe.bitrate = m.bitrate;
        probe.sample_rate = m.sample_rate;
        probe.channels = m.channels;
    }
    if probe.cover_art.is_none() {
        probe.cover_art = find_sidecar_artwork(&resolved);
    }
    if probe.lrc_lyrics.is_none() {
        probe.lrc_lyrics = find_sidecar_lyrics(&resolved);
    }
    probe
}

#[tauri::command]
pub async fn probe_audio_file(file_path: String) -> Result<AudioProbe, String> {
    tauri::async_runtime::spawn_blocking(move || probe_audio_file_sync(&file_path))
        .await
        .map_err(|e| e.to_string())
}

#[derive(Debug, Serialize)]
pub struct FfAudioDiagnostic {
    #[serde(rename = "resolvedPath")]
    pub resolved_path: String,
    #[serde(rename = "audioCodec")]
    pub audio_codec: Option<String>,
    pub duration: Option<f64>,
    #[serde(rename = "audioStreams")]
    pub audio_streams: usize,
    #[serde(rename = "videoStreams")]
    pub video_streams: usize,
}

pub fn same_file_snapshot(a: &std::fs::Metadata, b: &std::fs::Metadata) -> bool {
    let base_match =
        a.is_file() && b.is_file() && a.len() == b.len() && a.modified().ok() == b.modified().ok();
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        return base_match && a.dev() == b.dev() && a.ino() == b.ino();
    }
    #[cfg(not(unix))]
    {
        base_match
    }
}

pub fn regular_file_snapshot(path: &Path) -> Result<std::fs::Metadata, String> {
    let metadata = std::fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err("Not a regular file, or is a symbolic link".into());
    }
    Ok(metadata)
}

pub fn create_unique_file(dir: &Path, name: &str) -> Result<(PathBuf, File), String> {
    let name_path = Path::new(name);
    let stem = name_path
        .file_stem()
        .and_then(|v| v.to_str())
        .unwrap_or("track");
    let ext = name_path.extension().and_then(|v| v.to_str());
    for index in 0u64.. {
        let candidate = if index == 0 {
            name.to_string()
        } else if let Some(ext) = ext {
            format!("{stem} ({index}).{ext}")
        } else {
            format!("{stem} ({index})")
        };
        let path = dir.join(candidate);
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
        {
            Ok(file) => return Ok((path, file)),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("Cannot allocate destination name".into())
}

pub fn sync_directory(dir: &Path) -> Result<(), String> {
    #[cfg(unix)]
    {
        File::open(dir)
            .and_then(|file| file.sync_all())
            .map_err(|e| format!("Cannot sync directory {}: {e}", dir.display()))?;
    }
    #[cfg(not(unix))]
    {
        let _ = dir;
    }
    Ok(())
}

pub struct StagedFile(pub PathBuf);
impl Drop for StagedFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

pub fn run_media_process(
    command: &mut std::process::Command,
    timeout: std::time::Duration,
) -> Result<(std::process::ExitStatus, Vec<u8>, Vec<u8>), String> {
    use std::io::Read;
    use std::process::Stdio;
    fn drain<R: Read>(mut reader: R, limit: usize) -> Vec<u8> {
        let mut captured = Vec::new();
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let keep = n.min(limit.saturating_sub(captured.len()));
                    captured.extend_from_slice(&buf[..keep]);
                }
            }
        }
        captured
    }
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| {
            format!("Could not start media tool (install FFmpeg and make it available on PATH): {e}")
        })?;
    let stdout = child.stdout.take().ok_or("Could not capture tool output")?;
    let stderr = child.stderr.take().ok_or("Could not capture tool errors")?;
    let out_thread = std::thread::spawn(move || drain(stdout, 1024 * 1024));
    let err_thread = std::thread::spawn(move || drain(stderr, 8192));
    let started = std::time::Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Ok(status),
            Ok(None) if started.elapsed() < timeout => {
                std::thread::sleep(std::time::Duration::from_millis(50))
            }
            Ok(None) => {
                let _ = child.kill();
                let _ = child.wait();
                break Err(format!(
                    "Media tool timed out after {} seconds",
                    timeout.as_secs()
                ));
            }
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                break Err(format!("Cannot wait for media tool: {e}"));
            }
        }
    };
    let out = out_thread.join().unwrap_or_default();
    let err = err_thread.join().unwrap_or_default();
    Ok((status?, out, err))
}

pub fn ffprobe_audio(path: &Path) -> Result<FfAudioDiagnostic, String> {
    let mut command = std::process::Command::new("ffprobe");
    command
        .args([
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type,codec_name:format=duration",
            "-of",
            "json",
        ])
        .arg(path);
    let (status, stdout, stderr) = run_media_process(&mut command, std::time::Duration::from_secs(15))?;
    if !status.success() {
        return Err(format!(
            "ffprobe could not read the file: {}",
            String::from_utf8_lossy(&stderr)
                .chars()
                .take(2000)
                .collect::<String>()
        ));
    }
    let parsed: serde_json::Value = serde_json::from_slice(&stdout)
        .map_err(|e| format!("Invalid or oversized ffprobe output: {e}"))?;
    let streams = parsed
        .get("streams")
        .and_then(|v| v.as_array())
        .ok_or("ffprobe returned no stream information")?;
    let audio: Vec<_> = streams
        .iter()
        .filter(|v| v.get("codec_type").and_then(|x| x.as_str()) == Some("audio"))
        .collect();
    let video_streams = streams
        .iter()
        .filter(|v| v.get("codec_type").and_then(|x| x.as_str()) == Some("video"))
        .count();
    Ok(FfAudioDiagnostic {
        resolved_path: path.to_string_lossy().into_owned(),
        audio_codec: audio
            .first()
            .and_then(|s| s.get("codec_name"))
            .and_then(|v| v.as_str())
            .map(str::to_string),
        duration: parsed
            .pointer("/format/duration")
            .and_then(|v| v.as_str())
            .and_then(|v| v.parse::<f64>().ok())
            .filter(|v| v.is_finite()),
        audio_streams: audio.len(),
        video_streams,
    })
}

#[tauri::command]
pub async fn diagnose_audio_with_ffprobe(file_path: String) -> Result<FfAudioDiagnostic, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let resolved = resolve_audio_file_path(&file_path).ok_or("Audio file not found")?;
        regular_file_snapshot(&resolved)?;
        ffprobe_audio(&resolved)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Debug, Serialize)]
pub struct AudioRepairResult {
    #[serde(rename = "sourcePath")]
    pub source_path: String,
    #[serde(rename = "outputPath")]
    pub output_path: String,
    pub warnings: Vec<String>,
}

pub fn repair_audio_with_ffmpeg_sync(file_path: String) -> Result<AudioRepairResult, String> {
    let source = resolve_audio_file_path(&file_path).ok_or("Audio file not found")?;
    let before = regular_file_snapshot(&source)?;
    let probe = ffprobe_audio(&source)?;
    if probe.audio_streams == 0 {
        return Err("The file contains no audio stream".into());
    }
    let parent = source.parent().ok_or("Audio file has no parent directory")?;
    let stem = source
        .file_stem()
        .and_then(|v| v.to_str())
        .ok_or("Invalid audio filename")?;
    let (temporary, placeholder) =
        create_unique_file(parent, &format!(".bajaate-repair-{}.flac", std::process::id()))?;
    drop(placeholder);
    let cleanup = StagedFile(temporary.clone());
    let mut command = std::process::Command::new("ffmpeg");
    command
        .args(["-nostdin", "-v", "error", "-y", "-i"])
        .arg(&source)
        .args([
            "-map",
            "0:a:0",
            "-map_metadata",
            "0",
            "-vn",
            "-c:a",
            "flac",
            "-f",
            "flac",
        ])
        .arg(&temporary);
    let (status, _, stderr) =
        run_media_process(&mut command, std::time::Duration::from_secs(120))?;
    if !status.success() {
        return Err(format!(
            "FFmpeg conversion failed: {}",
            String::from_utf8_lossy(&stderr)
                .chars()
                .take(2000)
                .collect::<String>()
        ));
    }
    if !same_file_snapshot(&before, &regular_file_snapshot(&source)?) {
        return Err("Source changed while converting; no repaired copy was saved".into());
    }
    let mut warnings = vec!["Original file and sidecar files were left unchanged.".to_string()];
    let original_meta = read_audio_meta(&source).unwrap_or_default();
    let cover = original_meta
        .cover_art
        .or_else(|| find_sidecar_artwork(&source));
    let lyrics = find_sidecar_lyrics(&source).or(original_meta.lrc_lyrics);
    let mut artwork_copied = false;
    if cover.is_some() || lyrics.is_some() {
        let preserve_tags = (|| -> Result<(), String> {
            let mut tag = metaflac::Tag::read_from_path(&temporary).map_err(|e| e.to_string())?;
            if let Some(lyrics) = lyrics {
                tag.vorbis_comments_mut().set("LYRICS", vec![lyrics]);
            }
            if let Some(cover_path) = cover {
                let bytes = read_bounded_file(Path::new(&cover_path), 20 * 1024 * 1024)?;
                let mime = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
                    "image/png"
                } else if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
                    "image/jpeg"
                } else {
                    return Err(
                        "Artwork is not JPEG or PNG; it remains available with the original file"
                            .into(),
                    );
                };
                tag.add_picture(
                    mime.to_string(),
                    metaflac::block::PictureType::CoverFront,
                    bytes,
                );
                artwork_copied = true;
            }
            tag.save().map_err(|e| e.to_string())
        })();
        if let Err(error) = preserve_tags {
            artwork_copied = false;
            warnings.push(format!("Could not copy artwork/lyrics: {error}"));
        }
    }
    let repaired_probe = ffprobe_audio(&temporary)?;
    if repaired_probe.audio_streams == 0 || repaired_probe.audio_codec.as_deref() != Some("flac") {
        return Err("The converted file did not contain the expected FLAC audio".into());
    }
    let repair_file = File::open(&temporary).map_err(|e| e.to_string())?;
    repair_file
        .sync_all()
        .map_err(|e| format!("Cannot sync repaired audio: {e}"))?;

    let mut index = 0u64;
    let final_path = loop {
        let name = if index == 0 {
            format!("{stem} (repaired).flac")
        } else {
            format!("{stem} (repaired {index}).flac")
        };
        let target = parent.join(name);
        match std::fs::hard_link(&temporary, &target) {
            Ok(()) => break target,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => index += 1,
            Err(e) => return Err(format!("Cannot safely create repaired copy: {e}")),
        }
    };
    if let Err(e) = sync_directory(parent) {
        let _ = std::fs::remove_file(&final_path);
        return Err(e);
    }
    drop(cleanup);
    if probe.video_streams > 0 && !artwork_copied {
        warnings.push(
            "Embedded cover art or video was not copied; it remains in the original file."
                .to_string(),
        );
    }
    if probe.audio_streams > 1 {
        warnings.push("Only the first audio stream was copied.".to_string());
    }
    Ok(AudioRepairResult {
        source_path: source.to_string_lossy().into_owned(),
        output_path: final_path.to_string_lossy().into_owned(),
        warnings,
    })
}

#[tauri::command]
pub async fn repair_audio_with_ffmpeg(file_path: String) -> Result<AudioRepairResult, String> {
    tauri::async_runtime::spawn_blocking(move || repair_audio_with_ffmpeg_sync(file_path))
        .await
        .map_err(|e| e.to_string())?
}

fn read_playlist_text(path: &Path) -> Result<String, String> {
    use std::io::Read;
    const LIMIT: usize = 2 * 1024 * 1024;
    let file = File::open(path).map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    file.take((LIMIT + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > LIMIT {
        return Err("Playlist exceeds the 2 MiB limit".into());
    }
    if bytes.starts_with(&[0xff, 0xfe]) || bytes.starts_with(&[0xfe, 0xff]) {
        if bytes.len() % 2 != 0 {
            return Err("Truncated UTF-16 playlist".into());
        }
        let little = bytes[0] == 0xff;
        let (chunks, _) = bytes[2..].as_chunks::<2>();
        let units: Vec<u16> = chunks
            .iter()
            .map(|pair| {
                if little {
                    u16::from_le_bytes([pair[0], pair[1]])
                } else {
                    u16::from_be_bytes([pair[0], pair[1]])
                }
            })
            .collect();
        return String::from_utf16(&units).map_err(|e| e.to_string());
    }
    String::from_utf8(bytes)
        .map_err(|_| "Unsupported text encoding; export as UTF-8 M3U8 or BOM-marked UTF-16".into())
}

pub fn scan_local_folder_sync(folder_path: String) -> Result<ScanResult, String> {
    scan_folder_with_progress(folder_path, |_, _| {})
}

pub fn scan_folder_with_progress(
    folder_path: String,
    mut report: impl FnMut(usize, &str),
) -> Result<ScanResult, String> {
    let resolved = resolve_audio_folder_path(&folder_path).unwrap_or_else(|| PathBuf::from(&folder_path));
    #[cfg(unix)]
    let resolved = std::fs::canonicalize(&resolved)
        .map_err(|e| format!("Cannot access library folder: {e}"))?;
    let root = resolved.as_path();
    if !root.exists() || !root.is_dir() {
        return Err(format!(
            "Directory does not exist or is not accessible on disk: {}",
            folder_path
        ));
    }

    let mut tracks = Vec::new();
    let mut playlists = Vec::new();
    let mut warnings = Vec::new();
    let mut sidecars_by_dir = std::collections::HashMap::new();
    let mut last_progress = std::time::Instant::now();

    for entry in WalkDir::new(root).sort_by_file_name().into_iter().filter_entry(|entry| {
        entry.depth() == 0
            || !entry.file_type().is_dir()
            || !["duplicates", ".duplicates_backup"]
                .contains(&entry.file_name().to_string_lossy().to_lowercase().as_str())
    }) {
        let entry = entry.map_err(|e| format!("Folder scan incomplete: {e}"))?;
        let path = entry.path();
        if !entry.file_type().is_file()
            || entry.file_name().to_string_lossy().starts_with(".bajaate-")
        {
            continue;
        }
        let Some(ext) = path.extension().and_then(|s| s.to_str()) else {
            continue;
        };
        let ext_lower = ext.to_lowercase();
        if SUPPORTED_PLAYLIST_EXTENSIONS.contains(&ext_lower.as_str()) {
            match read_playlist_text(path) {
                Ok(content) => playlists.push(ScannedPlaylist {
                    file_path: path.to_string_lossy().into_owned(),
                    relative_path: path
                        .strip_prefix(root)
                        .unwrap_or(path)
                        .to_string_lossy()
                        .into_owned(),
                    content,
                }),
                Err(error) => warnings.push(format!("Playlist {}: {error}", path.display())),
            }
        }
        if !SUPPORTED_AUDIO_EXTENSIONS.contains(&ext_lower.as_str()) {
            continue;
        }

        let file_size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("track")
            .to_string();
        let relative_path = path
            .strip_prefix(root)
            .unwrap_or(path)
            .to_string_lossy()
            .to_string();

        let meta = read_audio_meta(path).unwrap_or_else(|e| {
            warnings.push(format!("Metadata unavailable for {}: {e}", path.display()));
            ProbedMeta::default()
        });

        let parent = path.parent().unwrap_or(root);
        let sidecars = sidecars_by_dir
            .entry(parent.to_path_buf())
            .or_insert_with(|| sidecars::Sidecars::load(parent));
        let lrc_lyrics = sidecars.lyrics(path).or(meta.lrc_lyrics);
        let cover_art = meta.cover_art.or_else(|| sidecars.artwork(path));
        if tracks.is_empty() || last_progress.elapsed() >= std::time::Duration::from_millis(200) {
            report(tracks.len() + 1, &file_name);
            last_progress = std::time::Instant::now();
        }

        tracks.push(ScannedNativeTrack {
            file_path: path.to_string_lossy().to_string(),
            file_name,
            relative_path,
            title: meta.title,
            artist: meta.artist,
            album_artist: meta.album_artist,
            album: meta.album,
            year: meta.year,
            genre: meta.genre,
            bpm: meta.bpm,
            track_number: meta.track_number,
            musical_key: meta.musical_key,
            comment: meta.comment,
            duration: meta.duration,
            file_size,
            format: ext_lower,
            cover_art,
            lrc_lyrics,
        });
    }

    let total = tracks.len();
    if let Some(last) = tracks.last() {
        report(total, &last.file_name);
    }
    Ok(ScanResult {
        tracks,
        playlists,
        folder_path: root.to_string_lossy().into_owned(),
        warnings,
        total_scanned: total,
    })
}

#[tauri::command]
pub async fn scan_local_folder(folder_path: String) -> Result<ScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || scan_local_folder_sync(folder_path))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Clone, Serialize)]
pub struct ScanProgress {
    pub count: usize,
    pub name: String,
}

#[tauri::command]
pub async fn scan_local_folder_progress(
    folder_path: String,
    on_progress: tauri::ipc::Channel<ScanProgress>,
) -> Result<ScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        scan_folder_with_progress(folder_path, |count, name| {
            let _ = on_progress.send(ScanProgress {
                count,
                name: name.to_owned(),
            });
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn reveal_file(file_path: String) -> Result<(), String> {
    let path = Path::new(&file_path);
    if !path.exists() {
        return Err("File not found on disk".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg("/select,")
            .arg(path)
            .spawn()
            .map_err(|e| format!("Could not open explorer: {}", e))?;
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("-R")
            .arg(path)
            .spawn()
            .map_err(|e| format!("Could not open Finder: {}", e))?;
    }

    #[cfg(target_os = "linux")]
    {
        if let Some(parent) = path.parent() {
            std::process::Command::new("xdg-open")
                .arg(parent)
                .spawn()
                .map_err(|e| format!("Could not open file manager: {}", e))?;
        }
    }

    Ok(())
}

#[tauri::command]
pub fn resolve_audio_path(file_path: String) -> Result<String, String> {
    if let Some(resolved) = resolve_audio_file_path(&file_path) {
        Ok(resolved.to_string_lossy().to_string())
    } else {
        Err(format!("Could not resolve path: {}", file_path))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};
    static TEST_ID: AtomicU64 = AtomicU64::new(0);

    struct TestDir(PathBuf);
    impl TestDir {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!(
                "bajaate-scan-{}-{}",
                std::process::id(),
                TEST_ID.fetch_add(1, Ordering::Relaxed)
            ));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn discovers_playlists_and_sidecars_but_skips_backup_directories() {
        let dir = TestDir::new();
        std::fs::create_dir_all(dir.0.join("nested")).unwrap();
        std::fs::create_dir_all(dir.0.join("duplicates")).unwrap();
        std::fs::write(dir.0.join("nested/song.mp3"), b"not a real mp3").unwrap();
        std::fs::write(dir.0.join("nested/SONG.LRC"), "[00:01.00]Hello").unwrap();
        std::fs::write(dir.0.join("nested/set.m3u8"), "song.mp3\n").unwrap();
        std::fs::write(dir.0.join("duplicates/old.mp3"), b"old").unwrap();
        let result = scan_local_folder_sync(dir.0.to_string_lossy().into_owned()).unwrap();
        assert_eq!(result.tracks.len(), 1);
        assert_eq!(result.tracks[0].lrc_lyrics.as_deref(), Some("[00:01.00]Hello"));
        assert_eq!(result.playlists.len(), 1);
        assert_eq!(result.playlists[0].content, "song.mp3\n");
        let archived =
            scan_local_folder_sync(dir.0.join("duplicates").to_string_lossy().into_owned()).unwrap();
        assert_eq!(archived.tracks.len(), 1);
    }

    #[test]
    fn background_progress_finishes_at_actual_count_and_ignores_staged_files() {
        let dir = TestDir::new();
        for name in ["one.mp3", "two.m4b", ".bajaate-repair-42.flac"] {
            std::fs::write(dir.0.join(name), b"sample").unwrap();
        }
        std::fs::write(dir.0.join("ONE.txt"), "Plain lyric sheet").unwrap();
        let mut events = Vec::new();
        let result = scan_folder_with_progress(dir.0.to_string_lossy().into_owned(), |count, name| {
            events.push((count, name.to_owned()))
        })
        .unwrap();
        assert_eq!(result.total_scanned, 2);
        assert_eq!(events.last().unwrap().0, 2);
        assert_eq!(result.tracks[0].lrc_lyrics.as_deref(), Some("Plain lyric sheet"));
    }

    #[test]
    fn playlist_encodings_and_failures_are_reported() {
        let dir = TestDir::new();
        let content = "#EXTM3U\nसंगीत.mp3\n";
        let bytes: Vec<u8> = [0xff, 0xfe]
            .into_iter()
            .chain(content.encode_utf16().flat_map(u16::to_le_bytes))
            .collect();
        std::fs::write(dir.0.join("utf16.m3u"), bytes).unwrap();
        std::fs::write(dir.0.join("broken.m3u"), [0xff, 0xfe, 0x31]).unwrap();
        let result = scan_local_folder_sync(dir.0.to_string_lossy().into_owned()).unwrap();
        assert_eq!(result.playlists.len(), 1);
        assert_eq!(result.playlists[0].content, content);
        assert_eq!(result.warnings.len(), 1);
        assert!(result.warnings[0].contains("Truncated UTF-16"));
    }

    #[test]
    fn inspect_real_m4a_when_requested() {
        let Ok(input) = std::env::var("BAJAATE_TEST_M4A") else { return };
        let probe = probe_audio_file_sync(&input);
        assert!(probe.native_decodable, "{:?}", probe.decode_error);
        assert!(probe.duration.unwrap_or(0) > 0);
        assert!(
            probe.cover_art.as_ref().is_some_and(|p| Path::new(p).is_file()),
            "Embedded artwork missing"
        );
    }

    #[test]
    fn repair_real_audio_temp_copies_when_requested() {
        for variable in ["BAJAATE_TEST_M4A", "BAJAATE_TEST_OPUS"] {
            let Ok(input) = std::env::var(variable) else { continue };
            let dir = TestDir::new();
            let path = dir.0.join(Path::new(&input).file_name().unwrap());
            std::fs::copy(&input, &path).unwrap();
            let original_hash = crate::duplicate_archiver::duplicate_hash(&path).unwrap();
            let result = repair_audio_with_ffmpeg_sync(path.to_string_lossy().into_owned()).unwrap();
            assert_eq!(crate::duplicate_archiver::duplicate_hash(&path).unwrap(), original_hash);
            let output = Path::new(&result.output_path);
            assert!(output.is_file());
            let probe = probe_audio_file_sync(&result.output_path);
            assert!(probe.native_decodable, "{:?}", probe.decode_error);
            if variable == "BAJAATE_TEST_M4A" {
                assert!(probe.cover_art.is_some(), "Conversion lost embedded art");
            }
            assert_eq!(ffprobe_audio(output).unwrap().audio_codec.as_deref(), Some("flac"));
            assert_ne!(result.source_path, result.output_path);
        }
    }

    #[cfg(unix)]
    #[test]
    fn media_process_drains_output_and_times_out() {
        let mut cmd = std::process::Command::new("sh");
        cmd.args(["-c", "while :; do printf 12345678901234567890; done"]);
        assert!(run_media_process(&mut cmd, std::time::Duration::from_millis(250))
            .unwrap_err()
            .contains("timed out"));
    }

    #[test]
    fn reported_metadata_only_file_when_requested() {
        let Ok(path) = std::env::var("BAJAATE_TEST_TAGS_ONLY_MP3") else { return };
        let probe = probe_audio_file_sync(&path);
        assert_eq!(probe.payload_status, Some(audio_payload::PayloadStatus::TagsOnly));
        assert!(!probe.native_decodable);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn legacy_windows_lookup_requires_unique_mounted_file() {
        let dir = TestDir::new();
        let first = dir.0.join("a");
        let second = dir.0.join("b");
        for mount in [&first, &second] {
            std::fs::create_dir_all(mount.join("Music")).unwrap();
        }
        std::fs::write(first.join("Music/song.mp3"), b"one").unwrap();
        let mounts = [first.clone(), second.clone()];
        assert_eq!(
            local_paths::unique_match(&mounts, "music/song.mp3", Path::is_file),
            Some(first.join("Music/song.mp3"))
        );
        std::fs::write(second.join("Music/song.mp3"), b"two").unwrap();
        assert!(local_paths::unique_match(&mounts, "music/song.mp3", Path::is_file).is_none());
    }
}
