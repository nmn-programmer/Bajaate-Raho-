// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::Engine;
use id3::TagLike;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::picture::PictureType as LoftyPictureType;
use lofty::tag::{Accessor, ItemKey};
use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::fs::File;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager};
use walkdir::WalkDir;

use rodio::cpal::traits::{DeviceTrait, HostTrait};
use rodio::{OutputStream, OutputStreamBuilder, Sink, Source};

mod audio_payload;
mod native_decoder;
mod local_paths;
mod sidecars;
use native_decoder::{open_decoder, open_instrumented_decoder, DecoderTelemetry};

#[cfg(target_os = "windows")]
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
};
#[cfg(target_os = "windows")]
use windows::core::Interface;
#[cfg(target_os = "windows")]
use windows::Win32::Foundation::{CloseHandle, BOOL};
#[cfg(target_os = "windows")]
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
#[cfg(target_os = "windows")]
use windows::Win32::System::ProcessStatus::EmptyWorkingSet;
#[cfg(target_os = "windows")]
use windows::Win32::System::Threading::{
    GetCurrentProcess, GetCurrentProcessId, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    PROCESS_SET_QUOTA,
};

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
    pub album: Option<String>,
    pub year: Option<i32>,
    pub genre: Option<String>,
    pub bpm: Option<i32>,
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
    /// Recoverable per-file failures, surfaced instead of silently hiding data.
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

#[derive(Debug, Serialize, Deserialize)]
pub struct TagPayload {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub year: Option<i32>,
    pub genre: Option<String>,
    pub bpm: Option<i32>,
    #[serde(rename = "musicalKey")]
    pub musical_key: Option<String>,
    pub comment: Option<String>,
    #[serde(rename = "lrcLyrics")]
    pub lrc_lyrics: Option<String>,
    #[serde(rename = "coverArtBase64")]
    pub cover_art_base64: Option<String>,
    #[serde(rename = "coverArtMime")]
    pub cover_art_mime: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct NativeAudioStatus {
    #[serde(rename = "isActive")]
    pub is_active: bool,
    #[serde(rename = "isPlaying")]
    pub is_playing: bool,
    #[serde(rename = "isPaused")]
    pub is_paused: bool,
    #[serde(rename = "isEnded")]
    pub is_ended: bool,
    #[serde(rename = "positionSecs")]
    pub position_secs: f64,
    #[serde(rename = "durationSecs")]
    pub duration_secs: Option<f64>,
    #[serde(rename = "currentFile")]
    pub current_file: Option<String>,
    pub volume: f32,
    #[serde(rename = "decodeStalledPrematurely")]
    pub decode_stalled_prematurely: bool,
    #[serde(rename = "lastDecodeError")]
    pub last_decode_error: Option<String>,
    #[serde(rename = "activeDeviceName")]
    pub active_device_name: Option<String>,
    #[serde(rename = "sampleRate")]
    pub sample_rate: Option<u32>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AudioOutputDeviceInfo {
    pub id: String,
    pub name: String,
    #[serde(rename = "isDefault")]
    pub is_default: bool,
    #[serde(rename = "isActive")]
    pub is_active: bool,
    #[serde(rename = "sampleRate")]
    pub sample_rate: Option<u32>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct NativeAudioEndedPayload {
    #[serde(rename = "filePath")]
    pub file_path: Option<String>,
    #[serde(rename = "positionSecs")]
    pub position_secs: f64,
    #[serde(rename = "durationSecs")]
    pub duration_secs: Option<f64>,
    #[serde(rename = "decodeStalledPrematurely")]
    pub decode_stalled_prematurely: bool,
    #[serde(rename = "lastDecodeError")]
    pub last_decode_error: Option<String>,
    #[serde(rename = "wasPremature")]
    pub was_premature: bool,
}

#[derive(Debug, Deserialize)]
pub struct PlaybackBehaviorConfig {
    #[serde(rename = "closeToTray")]
    pub close_to_tray: Option<bool>,
    #[serde(rename = "pauseOnOutputDisconnect")]
    pub pause_on_output_disconnect: Option<bool>,
    #[serde(rename = "audioOutputDeviceId")]
    pub audio_output_device_id: Option<String>,
}

fn find_sidecar_lyrics(path: &Path) -> Option<String> {
    sidecars::Sidecars::load(path.parent()?).lyrics(path)
}

/// Returns the persistent covers cache directory in %LOCALAPPDATA% or system cache.
/// Prevents external drive / USB disconnects from resulting in broken cover art.
fn get_covers_cache_dir() -> std::path::PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(app_data) = std::env::var("LOCALAPPDATA") {
            let p = Path::new(&app_data).join("BajaateRaho").join("covers_cache");
            let _ = std::fs::create_dir_all(&p);
            return p;
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            let p = Path::new(&home).join("Library").join("Caches").join("BajaateRaho").join("covers");
            let _ = std::fs::create_dir_all(&p);
            return p;
        }
    }
    #[cfg(target_os = "linux")]
    {
        if let Ok(cache) = std::env::var("XDG_CACHE_HOME") {
            let p = Path::new(&cache).join("bajaateraho").join("covers");
            let _ = std::fs::create_dir_all(&p);
            return p;
        } else if let Ok(home) = std::env::var("HOME") {
            let p = Path::new(&home).join(".cache").join("bajaateraho").join("covers");
            let _ = std::fs::create_dir_all(&p);
            return p;
        }
    }
    let p = std::env::temp_dir().join("bajaate_raho_covers");
    let _ = std::fs::create_dir_all(&p);
    p
}

pub fn resolve_audio_file_path(input_path: &str) -> Option<PathBuf> {
    local_paths::resolve(input_path, Path::is_file)
}

pub fn resolve_audio_folder_path(input_path: &str) -> Option<PathBuf> {
    local_paths::resolve(input_path, Path::is_dir)
}

/// Helper to cache sidecar image files persistently
fn read_bounded_file(path: &Path, limit: usize) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let file = File::open(path).map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    file.take((limit + 1) as u64).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() > limit { return Err(format!("File exceeds {limit} byte read limit")); }
    Ok(bytes)
}

fn cache_sidecar_file(src_path: &Path) -> Option<String> {
    let data = read_bounded_file(src_path, 20 * 1024 * 1024).ok()?;
    let mut hasher = DefaultHasher::new();
    src_path.hash(&mut hasher);
    data.hash(&mut hasher);
    let ext = src_path.extension().and_then(|s| s.to_str()).unwrap_or("jpg");
    let target = get_covers_cache_dir().join(format!("{:016x}.{}", hasher.finish(), ext));
    if !target.exists() && std::fs::write(&target, data).is_err() { return None; }
    Some(target.to_string_lossy().to_string())
}

/// Sidecar artwork discovery
/// Returns a persistent disk-referenced file path so the browser can stream it via asset:// without Base64 overhead.
fn find_sidecar_artwork(path: &Path) -> Option<String> {
    sidecars::Sidecars::load(path.parent()?).artwork(path)
}

/// Embedded artwork caching
/// Writes extracted ID3/FLAC picture bytes directly to disk in the persistent cache directory,
/// returning the file path so no heavy Base64 strings are serialized over IPC.
fn cache_embedded_artwork(track_path: &Path, mime_type: &str, data: &[u8]) -> Option<String> {
    if data.len() < 100 {
        return None;
    }
    let mut hasher = DefaultHasher::new();
    track_path.hash(&mut hasher);
    data.hash(&mut hasher);
    let hash = hasher.finish();
    let mime = mime_type.to_ascii_lowercase();
    let ext = if mime.contains("png") { "png" } else if mime.contains("webp") { "webp" } else if mime.contains("gif") { "gif" } else if mime.contains("bmp") { "bmp" } else { "jpg" };
    let cache_dir = get_covers_cache_dir();
    let target_file = cache_dir.join(format!("{:016x}.{}", hash, ext));
    if !target_file.exists() {
        if std::fs::write(&target_file, data).is_err() {
            return None;
        }
    }
    Some(target_file.to_string_lossy().to_string())
}

/// Metadata read through `lofty` (MP3, FLAC, M4A/ALAC, OGG, Opus, WAV, AIFF, WMA, APE...).
/// Duration comes from the real stream header (Xing/VBRI/frame scan, mvhd, STREAMINFO),
/// never from a bytes-per-second guess.
#[derive(Default)]
struct ProbedMeta {
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    year: Option<i32>,
    genre: Option<String>,
    bpm: Option<i32>,
    musical_key: Option<String>,
    comment: Option<String>,
    duration: Option<i32>,
    cover_art: Option<String>,
    lrc_lyrics: Option<String>,
    bitrate: Option<u32>,
    sample_rate: Option<u32>,
    channels: Option<u8>,
}

fn read_audio_meta(path: &Path) -> Result<ProbedMeta, String> {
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
        meta.album = clean(tag.album());
        meta.genre = clean(tag.genre());
        meta.year = tag.year().map(|y| y as i32);
        meta.bpm = tag.get_string(&ItemKey::Bpm).or_else(|| tag.get_string(&ItemKey::IntegerBpm)).and_then(|v| v.parse::<f64>().ok())
            .filter(|v| v.is_finite() && *v > 0.0 && *v <= i32::MAX as f64).map(|v| v.round() as i32);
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
    // Some files contain several tag families; use secondary tags only to fill
    // missing values from the preferred tag.
    for tag in tagged.tags() {
        let clean = |v: Option<std::borrow::Cow<str>>| v.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
        if meta.title.is_none() { meta.title = clean(tag.title()); }
        if meta.artist.is_none() { meta.artist = clean(tag.artist()); }
        if meta.album.is_none() { meta.album = clean(tag.album()); }
        if meta.genre.is_none() { meta.genre = clean(tag.genre()); }
        if meta.year.is_none() { meta.year = tag.year().map(|y| y as i32); }
        if meta.bpm.is_none() {
            meta.bpm = tag.get_string(&ItemKey::Bpm).or_else(|| tag.get_string(&ItemKey::IntegerBpm))
                .and_then(|v| v.parse::<f64>().ok()).filter(|v| v.is_finite() && *v > 0.0 && *v <= i32::MAX as f64).map(|v| v.round() as i32);
        }
        if meta.musical_key.is_none() { meta.musical_key = tag.get_string(&ItemKey::InitialKey).map(str::to_string); }
        if meta.comment.is_none() { meta.comment = tag.get_string(&ItemKey::Comment).map(str::to_string); }
        if meta.lrc_lyrics.is_none() { meta.lrc_lyrics = tag.get_string(&ItemKey::Lyrics).map(str::trim).filter(|v| !v.is_empty()).map(str::to_string); }
        if meta.cover_art.is_none() {
            let pics = tag.pictures();
            if let Some(pic) = pics.iter().find(|p| p.pic_type() == LoftyPictureType::CoverFront).or_else(|| pics.first()) {
                meta.cover_art = cache_embedded_artwork(path, pic.mime_type().map(|m| m.as_str()).unwrap_or("image/jpeg"), pic.data());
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
    /// true = the Rust (rodio/symphonia) engine can open and decode this file
    #[serde(rename = "nativeDecodable")]
    pub native_decodable: bool,
    #[serde(rename = "decodeError")]
    pub decode_error: Option<String>,
    pub duration: Option<i32>,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub year: Option<i32>,
    pub genre: Option<String>,
    #[serde(rename = "coverArt")]
    pub cover_art: Option<String>,
    #[serde(rename = "lrcLyrics")]
    pub lrc_lyrics: Option<String>,
    pub bitrate: Option<u32>,
    #[serde(rename = "sampleRate")]
    pub sample_rate: Option<u32>,
    pub channels: Option<u8>,
}

fn probe_audio_file_sync(file_path: &str) -> AudioProbe {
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
        album: None,
        year: None,
        genre: None,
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
                probe.payload_status = audio_payload::inspect(&mut file, metadata.len()).ok().flatten();
            }
            if probe.payload_status.is_some() { return probe; }
            match open_decoder(file) {
                Ok(_) => probe.native_decodable = true,
                Err(e) => probe.decode_error = Some(e.to_string()),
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
        probe.album = m.album;
        probe.year = m.year;
        probe.genre = m.genre;
        probe.cover_art = m.cover_art;
        probe.lrc_lyrics = m.lrc_lyrics;
        probe.bitrate = m.bitrate;
        probe.sample_rate = m.sample_rate;
        probe.channels = m.channels;
    }
    if probe.cover_art.is_none() { probe.cover_art = find_sidecar_artwork(&resolved); }
    if probe.lrc_lyrics.is_none() { probe.lrc_lyrics = find_sidecar_lyrics(&resolved); }
    probe
}

/// Lightweight per-file health probe: existence, readability, native decodability, true duration + tags.
/// Never loads the audio into memory and never touches the webview.
#[tauri::command]
async fn probe_audio_file(file_path: String) -> Result<AudioProbe, String> {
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

// Drain both pipes concurrently, retaining a bounded prefix while discarding excess.
fn run_media_process(command: &mut std::process::Command, timeout: std::time::Duration) -> Result<(std::process::ExitStatus, Vec<u8>, Vec<u8>), String> {
    use std::io::Read;
    use std::process::Stdio;
    fn drain<R: Read>(mut reader: R, limit: usize) -> Vec<u8> {
        let mut captured = Vec::new();
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => { let keep = n.min(limit.saturating_sub(captured.len())); captured.extend_from_slice(&buf[..keep]); }
            }
        }
        captured
    }
    let mut child = command.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn()
        .map_err(|e| format!("Could not start media tool (install FFmpeg and make it available on PATH): {e}"))?;
    let stdout = child.stdout.take().ok_or("Could not capture tool output")?;
    let stderr = child.stderr.take().ok_or("Could not capture tool errors")?;
    let out_thread = std::thread::spawn(move || drain(stdout, 1024 * 1024));
    let err_thread = std::thread::spawn(move || drain(stderr, 8192));
    let started = std::time::Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Ok(status),
            Ok(None) if started.elapsed() < timeout => std::thread::sleep(std::time::Duration::from_millis(50)),
            Ok(None) => { let _ = child.kill(); let _ = child.wait(); break Err(format!("Media tool timed out after {} seconds", timeout.as_secs())); }
            Err(e) => { let _ = child.kill(); let _ = child.wait(); break Err(format!("Cannot wait for media tool: {e}")); }
        }
    };
    let out = out_thread.join().unwrap_or_default();
    let err = err_thread.join().unwrap_or_default();
    Ok((status?, out, err))
}
fn ffprobe_audio(path: &Path) -> Result<FfAudioDiagnostic, String> {
    let mut command = std::process::Command::new("ffprobe");
    command.args(["-v", "error", "-show_entries", "stream=codec_type,codec_name:format=duration", "-of", "json"]).arg(path);
    let (status, stdout, stderr) = run_media_process(&mut command, std::time::Duration::from_secs(15))?;
    if !status.success() {
        return Err(format!("ffprobe could not read the file: {}", String::from_utf8_lossy(&stderr).chars().take(2000).collect::<String>()));
    }
    let parsed: serde_json::Value = serde_json::from_slice(&stdout).map_err(|e| format!("Invalid or oversized ffprobe output: {e}"))?;
    let streams = parsed.get("streams").and_then(|v| v.as_array()).ok_or("ffprobe returned no stream information")?;
    let audio: Vec<_> = streams.iter().filter(|v| v.get("codec_type").and_then(|x| x.as_str()) == Some("audio")).collect();
    let video_streams = streams.iter().filter(|v| v.get("codec_type").and_then(|x| x.as_str()) == Some("video")).count();
    Ok(FfAudioDiagnostic {
        resolved_path: path.to_string_lossy().into_owned(),
        audio_codec: audio.first().and_then(|s| s.get("codec_name")).and_then(|v| v.as_str()).map(str::to_string),
        duration: parsed.pointer("/format/duration").and_then(|v| v.as_str()).and_then(|v| v.parse::<f64>().ok()).filter(|v| v.is_finite()),
        audio_streams: audio.len(),
        video_streams,
    })
}
#[tauri::command]
async fn diagnose_audio_with_ffprobe(file_path: String) -> Result<FfAudioDiagnostic, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let resolved = resolve_audio_file_path(&file_path).ok_or("Audio file not found")?;
        regular_file_snapshot(&resolved)?;
        ffprobe_audio(&resolved)
    }).await.map_err(|e| e.to_string())?
}

#[derive(Debug, Serialize)]
pub struct AudioRepairResult {
    #[serde(rename = "sourcePath")]
    pub source_path: String,
    #[serde(rename = "outputPath")]
    pub output_path: String,
    pub warnings: Vec<String>,
}
fn repair_audio_with_ffmpeg_sync(file_path: String) -> Result<AudioRepairResult, String> {
    let source = resolve_audio_file_path(&file_path).ok_or("Audio file not found")?;
    let before = regular_file_snapshot(&source)?;
    let probe = ffprobe_audio(&source)?;
    if probe.audio_streams == 0 { return Err("The file contains no audio stream".into()); }
    let parent = source.parent().ok_or("Audio file has no parent directory")?;
    let stem = source.file_stem().and_then(|v| v.to_str()).ok_or("Invalid audio filename")?;
    // An exclusive temporary output is created in the destination directory.
    let (temporary, placeholder) = create_unique_file(parent, &format!(".bajaate-repair-{}.flac", std::process::id()))?;
    drop(placeholder);
    let cleanup = StagedFile(temporary.clone());
    let mut command = std::process::Command::new("ffmpeg");
    command.args(["-nostdin", "-v", "error", "-y", "-i"]).arg(&source)
        .args(["-map", "0:a:0", "-map_metadata", "0", "-vn", "-c:a", "flac", "-f", "flac"]).arg(&temporary);
    let (status, _, stderr) = run_media_process(&mut command, std::time::Duration::from_secs(120))?;
    if !status.success() {
        return Err(format!("FFmpeg conversion failed: {}", String::from_utf8_lossy(&stderr).chars().take(2000).collect::<String>()));
    }
    if !same_file_snapshot(&before, &regular_file_snapshot(&source)?) { return Err("Source changed while converting; no repaired copy was saved".into()); }
    let mut warnings = vec!["Original file and sidecar files were left unchanged.".to_string()];
    let original_meta = read_audio_meta(&source).unwrap_or_default();
    let cover = original_meta.cover_art.or_else(|| find_sidecar_artwork(&source));
    let lyrics = find_sidecar_lyrics(&source).or(original_meta.lrc_lyrics);
    let mut artwork_copied = false;
    if cover.is_some() || lyrics.is_some() {
        let preserve_tags = (|| -> Result<(), String> {
            let mut tag = metaflac::Tag::read_from_path(&temporary).map_err(|e| e.to_string())?;
            if let Some(lyrics) = lyrics { tag.vorbis_comments_mut().set("LYRICS", vec![lyrics]); }
            if let Some(cover_path) = cover {
                let bytes = read_bounded_file(Path::new(&cover_path), 20 * 1024 * 1024)?;
                let mime = if bytes.starts_with(b"\x89PNG\r\n\x1a\n") { "image/png" }
                    else if bytes.starts_with(&[0xff, 0xd8, 0xff]) { "image/jpeg" }
                    else { return Err("Artwork is not JPEG or PNG; it remains available with the original file".into()); };
                tag.add_picture(mime.to_string(), metaflac::block::PictureType::CoverFront, bytes);
                artwork_copied = true;
            }
            tag.save().map_err(|e| e.to_string())
        })();
        if let Err(error) = preserve_tags { artwork_copied = false; warnings.push(format!("Could not copy artwork/lyrics: {error}")); }
    }
    let repaired_probe = ffprobe_audio(&temporary)?;
    if repaired_probe.audio_streams == 0 || repaired_probe.audio_codec.as_deref() != Some("flac") { return Err("The converted file did not contain the expected FLAC audio".into()); }
    let repair_file = File::open(&temporary).map_err(|e| e.to_string())?;
    repair_file.sync_all().map_err(|e| format!("Cannot sync repaired audio: {e}"))?;
    // Link rather than rename: hard_link fails if a destination already exists.
    let mut index = 0u64;
    let final_path = loop {
        let name = if index == 0 { format!("{stem} (repaired).flac") } else { format!("{stem} (repaired {index}).flac") };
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
    if probe.video_streams > 0 && !artwork_copied { warnings.push("Embedded cover art or video was not copied; it remains in the original file.".to_string()); }
    if probe.audio_streams > 1 { warnings.push("Only the first audio stream was copied.".to_string()); }
    Ok(AudioRepairResult { source_path: source.to_string_lossy().into_owned(), output_path: final_path.to_string_lossy().into_owned(), warnings })
}
#[tauri::command]
async fn repair_audio_with_ffmpeg(file_path: String) -> Result<AudioRepairResult, String> {
    tauri::async_runtime::spawn_blocking(move || repair_audio_with_ffmpeg_sync(file_path))
        .await.map_err(|e| e.to_string())?
}

fn read_playlist_text(path: &Path) -> Result<String, String> {
    use std::io::Read;
    const LIMIT: usize = 2 * 1024 * 1024;
    let file = File::open(path).map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    file.take((LIMIT + 1) as u64).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() > LIMIT { return Err("Playlist exceeds the 2 MiB limit".into()); }
    // Windows players commonly export BOM-marked UTF-16 playlists.
    if bytes.starts_with(&[0xff, 0xfe]) || bytes.starts_with(&[0xfe, 0xff]) {
        if bytes.len() % 2 != 0 { return Err("Truncated UTF-16 playlist".into()); }
        let little = bytes[0] == 0xff;
        let units: Vec<u16> = bytes[2..].chunks_exact(2).map(|pair| {
            if little { u16::from_le_bytes([pair[0], pair[1]]) }
            else { u16::from_be_bytes([pair[0], pair[1]]) }
        }).collect();
        return String::from_utf16(&units).map_err(|e| e.to_string());
    }
    String::from_utf8(bytes).map_err(|_| "Unsupported text encoding; export as UTF-8 M3U8 or BOM-marked UTF-16".into())
}

fn scan_local_folder_sync(folder_path: String) -> Result<ScanResult, String> {
    scan_folder_with_progress(folder_path, |_, _| {})
}

fn scan_folder_with_progress(folder_path: String, mut report: impl FnMut(usize, &str)) -> Result<ScanResult, String> {
    let resolved = resolve_audio_folder_path(&folder_path).unwrap_or_else(|| PathBuf::from(&folder_path));
    #[cfg(unix)]
    let resolved = std::fs::canonicalize(&resolved)
        .map_err(|e| format!("Cannot access library folder: {e}"))?;
    let root = resolved.as_path();
    if !root.exists() || !root.is_dir() {
        return Err(format!("Directory does not exist or is not accessible on disk: {}", folder_path));
    }

    let mut tracks = Vec::new();
    let mut playlists = Vec::new();
    let mut warnings = Vec::new();
    let mut sidecars_by_dir = std::collections::HashMap::new();
    let mut last_progress = std::time::Instant::now();
    let supported_extensions = ["webm", "caf", "m4b", "mp3", "flac", "wav", "m4a", "ogg", "oga", "aac", "opus", "wma", "aiff", "aif", "alac"];

    for entry in WalkDir::new(root).sort_by_file_name().into_iter().filter_entry(|entry| {
        entry.depth() == 0 || !entry.file_type().is_dir() || !["duplicates", ".duplicates_backup"].contains(&entry.file_name().to_string_lossy().to_lowercase().as_str())
    }) {
        // An incomplete traversal is not a successful rescan. Retain the saved
        // library rather than treating unreadable subdirectories as empty.
        let entry = entry.map_err(|e| format!("Folder scan incomplete: {e}"))?;
        let path = entry.path();
        if !entry.file_type().is_file() || entry.file_name().to_string_lossy().starts_with(".bajaate-") {
            continue;
        }
        let Some(ext) = path.extension().and_then(|s| s.to_str()) else { continue };
        let ext_lower = ext.to_lowercase();
        if ["m3u", "m3u8", "pls"].contains(&ext_lower.as_str()) {
            match read_playlist_text(path) {
                Ok(content) => playlists.push(ScannedPlaylist {
                    file_path: path.to_string_lossy().into_owned(),
                    relative_path: path.strip_prefix(root).unwrap_or(path).to_string_lossy().into_owned(),
                    content,
                }),
                Err(error) => warnings.push(format!("Playlist {}: {error}", path.display())),
            }
        }
        if !supported_extensions.contains(&ext_lower.as_str()) {
            continue;
        }

        let file_size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        let file_name = path.file_name().and_then(|n| n.to_str()).unwrap_or("track").to_string();
        let relative_path = path.strip_prefix(root).unwrap_or(path).to_string_lossy().to_string();

        // Universal tag + true-duration read (all formats). A parse failure on one file never aborts the scan.
        let meta = read_audio_meta(path).unwrap_or_else(|e| {
            warnings.push(format!("Metadata unavailable for {}: {e}", path.display()));
            ProbedMeta::default()
        });

        let parent = path.parent().unwrap_or(root);
        let sidecars = sidecars_by_dir.entry(parent.to_path_buf()).or_insert_with(|| sidecars::Sidecars::load(parent));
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
            album: meta.album,
            year: meta.year,
            genre: meta.genre,
            bpm: meta.bpm,
            musical_key: meta.musical_key,
            comment: meta.comment,
            // None (unknown) instead of a bitrate guess; the UI/auto-fix re-probes unknown durations.
            duration: meta.duration,
            file_size,
            format: ext_lower,
            cover_art,
            lrc_lyrics,
        });
    }

    let total = tracks.len();
    if let Some(last) = tracks.last() { report(total, &last.file_name); }
    Ok(ScanResult {
        tracks,
        playlists,
        folder_path: root.to_string_lossy().into_owned(),
        warnings,
        total_scanned: total,
    })
}

/// Runs on a blocking worker so scanning a big library never freezes the window.
#[tauri::command]
async fn scan_local_folder(folder_path: String) -> Result<ScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || scan_local_folder_sync(folder_path))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Clone, Serialize)]
struct ScanProgress { count: usize, name: String }

#[tauri::command]
async fn scan_local_folder_progress(folder_path: String, on_progress: tauri::ipc::Channel<ScanProgress>) -> Result<ScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || scan_folder_with_progress(folder_path, |count, name| {
        let _ = on_progress.send(ScanProgress { count, name: name.to_owned() });
    })).await.map_err(|error| error.to_string())?
}

// Keep every previous version; create_new prevents collisions and accidental replacement.
fn backup_existing(path: &Path) -> Result<(), String> {
    match std::fs::symlink_metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(format!("Cannot inspect {}: {e}", path.display())),
        Ok(m) if m.file_type().is_symlink() => return Err(format!("Cannot safely replace symbolic link: {}", path.display())),
        Ok(_) => {}
    }
    if !path.is_file() { return Err(format!("Not a regular file: {}", path.display())); }
    let parent = path.parent().ok_or("File has no parent directory")?;
    let backups = parent.join("duplicates");
    std::fs::create_dir_all(&backups).map_err(|e| format!("Cannot create backup folder: {e}"))?;
    let name = path.file_name().ok_or("File has no name")?.to_string_lossy();
    for version in 1u64.. {
        let destination = backups.join(format!("{name}.{version}.bak"));
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&destination) {
            Ok(mut output) => {
                let result = File::open(path).and_then(|mut input| std::io::copy(&mut input, &mut output)).and_then(|_| output.sync_all());
                if let Err(error) = result {
                    let _ = std::fs::remove_file(&destination);
                    return Err(format!("Cannot back up {}: {error}", path.display()));
                }
                return Ok(());
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("Cannot create backup for {}: {e}", path.display())),
        }
    }
    Err("Could not allocate a backup filename".into())
}

// Stage tag edits in the source directory so replacement stays on the same filesystem.
struct StagedFile(std::path::PathBuf);
impl Drop for StagedFile {
    fn drop(&mut self) { let _ = std::fs::remove_file(&self.0); }
}
fn stage_audio(path: &Path) -> Result<StagedFile, String> {
    let parent = path.parent().ok_or("File has no parent directory")?;
    for version in 1u64.. {
        let staged = parent.join(format!(".bajaate-{}-{version}.tmp", std::process::id()));
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&staged) {
            Ok(mut output) => {
                let guard = StagedFile(staged);
                let mut input = File::open(path).map_err(|e| format!("Cannot open audio: {e}"))?;
                std::io::copy(&mut input, &mut output).map_err(|e| format!("Cannot stage audio: {e}"))?;
                let permissions = input.metadata().map_err(|e| e.to_string())?.permissions();
                output.set_permissions(permissions).map_err(|e| e.to_string())?;
                output.sync_all().map_err(|e| e.to_string())?;
                return Ok(guard);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("Cannot stage audio: {e}")),
        }
    }
    Err("Could not allocate a temporary filename".into())
}

fn stage_bytes(path: &Path, bytes: &[u8]) -> Result<StagedFile, String> {
    let parent = path.parent().ok_or("File has no parent directory")?;
    for version in 1u64.. {
        let staged = parent.join(format!(".bajaate-{}-{version}.tmp", std::process::id()));
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&staged) {
            Ok(mut output) => {
                use std::io::Write;
                let guard = StagedFile(staged);
                output.write_all(bytes).map_err(|e| format!("Cannot stage sidecar: {e}"))?;
                if let Ok(metadata) = std::fs::metadata(path) {
                    output.set_permissions(metadata.permissions()).map_err(|e| e.to_string())?;
                }
                output.sync_all().map_err(|e| e.to_string())?;
                return Ok(guard);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("Cannot stage sidecar: {e}")),
        }
    }
    Err("Could not allocate a temporary filename".into())
}

static TAG_WRITE_LOCK: Mutex<()> = Mutex::new(());
#[tauri::command]
fn write_audio_tags(file_path: String, metadata: TagPayload) -> Result<(), String> {
    write_audio_tags_impl(file_path, metadata, true, true)
}

// Locate and compare the encoded audio payload before committing a tag edit.
// A corrupt ID3 size must never turn a file into metadata-only output.
fn audio_payload_offset(path: &Path, ext: &str) -> Result<u64, String> {
    use std::io::{Read, Seek, SeekFrom};
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    let length = file.metadata().map_err(|e| e.to_string())?.len();
    let mut header = [0u8; 10];
    if ext == "mp3" {
        let count = file.read(&mut header).map_err(|e| e.to_string())?;
        let offset = if count >= 3 && &header[..3] == b"ID3" {
            if count < 10 || !(2..=4).contains(&header[3]) || header[6..10].iter().any(|b| *b > 0x7f) { return Err("Invalid ID3 header; original preserved".into()); }
            10u64 + ((header[6] as u64) << 21 | (header[7] as u64) << 14 | (header[8] as u64) << 7 | header[9] as u64)
                + if header[3] == 4 && header[5] & 0x10 != 0 { 10 } else { 0 }
        } else { 0 };
        if offset.checked_add(4).map_or(true, |n| n > length) { return Err("ID3 tag leaves no audio payload; original preserved".into()); }
        file.seek(SeekFrom::Start(offset)).map_err(|e| e.to_string())?;
        let mut frame = [0u8; 4]; file.read_exact(&mut frame).map_err(|e| e.to_string())?;
        if frame[0] != 0xff || frame[1] & 0xe0 != 0xe0 || frame[1] & 0x18 == 0x08 || frame[1] & 0x06 != 0x02 || frame[2] & 0xf0 == 0xf0 || frame[2] & 0x0c == 0x0c {
            return Err("File has no supported MP3 frame after its tag; original preserved".into());
        }
        Ok(offset)
    } else {
        let mut signature = [0u8; 4]; file.seek(SeekFrom::Start(0)).map_err(|e| e.to_string())?;
        file.read_exact(&mut signature).map_err(|e| format!("Invalid FLAC: {e}"))?;
        if &signature != b"fLaC" { return Err("File is not a FLAC stream; original preserved".into()); }
        let mut offset = 4u64;
        loop {
            let mut block = [0u8; 4]; file.read_exact(&mut block).map_err(|e| format!("Invalid FLAC metadata: {e}"))?;
            let size = (block[1] as u64) << 16 | (block[2] as u64) << 8 | block[3] as u64;
            offset = offset.checked_add(4 + size).ok_or("Invalid FLAC block size")?;
            if offset >= length { return Err("FLAC metadata leaves no audio payload; original preserved".into()); }
            file.seek(SeekFrom::Start(offset)).map_err(|e| e.to_string())?;
            if block[0] & 0x80 != 0 { break; }
        }
        Ok(offset)
    }
}
fn verify_audio_payload(original: &Path, staged: &Path, ext: &str) -> Result<(), String> {
    use std::io::{Read, Seek, SeekFrom};
    let original_offset = audio_payload_offset(original, ext)?;
    let staged_offset = audio_payload_offset(staged, ext)?;
    let mut a = File::open(original).map_err(|e| e.to_string())?;
    let mut b = File::open(staged).map_err(|e| e.to_string())?;
    let len_a = a.metadata().map_err(|e| e.to_string())?.len() - original_offset;
    let len_b = b.metadata().map_err(|e| e.to_string())?.len() - staged_offset;
    if len_a != len_b { return Err("Tag write changed audio payload length; original preserved".into()); }
    a.seek(SeekFrom::Start(original_offset)).map_err(|e| e.to_string())?;
    b.seek(SeekFrom::Start(staged_offset)).map_err(|e| e.to_string())?;
    let mut x = [0u8; 65536]; let mut y = [0u8; 65536]; let mut left = len_a;
    while left > 0 {
        let n = left.min(x.len() as u64) as usize;
        a.read_exact(&mut x[..n]).map_err(|e| e.to_string())?;
        b.read_exact(&mut y[..n]).map_err(|e| e.to_string())?;
        if x[..n] != y[..n] { return Err("Tag write changed audio payload; original preserved".into()); }
        left -= n as u64;
    }
    Ok(())
}

fn write_audio_tags_impl(file_path: String, metadata: TagPayload, write_lyrics: bool, write_artwork: bool) -> Result<(), String> {
    let _lock = TAG_WRITE_LOCK.lock().map_err(|_| "Tag writer lock failed")?;
    let resolved = resolve_audio_file_path(&file_path).ok_or("Target audio file does not exist on disk")?;
    let path = resolved.as_path();
    if std::fs::symlink_metadata(path).map(|m| m.file_type().is_symlink()).unwrap_or(false) {
        return Err("Cannot safely replace a symbolic-link audio file".into());
    }
    if !path.exists() {
        return Err("Target audio file does not exist on disk".to_string());
    }

    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();

    // Decode cover art bytes once if present
    let cover_art_bytes = if let Some(ref b64) = metadata.cover_art_base64 {
        Some(base64::engine::general_purpose::STANDARD.decode(b64.trim())
            .map_err(|e| format!("Invalid cover art: {e}"))?)
    } else {
        None
    };

    if ext != "mp3" && ext != "flac" {
        return Err(format!("Writing audio tags is not supported for .{ext} files"));
    }

    audio_payload_offset(path, &ext)?;

    // Finish all backups before modifying anything. Sidecars are backed up only
    // when this operation will replace them; folder artwork is never overwritten.
    backup_existing(path)?;
    if write_lyrics && metadata.lrc_lyrics.is_some() { backup_existing(&path.with_extension("lrc"))?; }
    if write_artwork && cover_art_bytes.is_some() {
        let is_png = metadata.cover_art_mime.as_deref().map(|m| m.contains("png")).unwrap_or(false);
        backup_existing(&path.with_extension(if is_png { "png" } else { "jpg" }))?;
    }

    let staged = stage_audio(path)?;
    let staged_path = staged.0.as_path();
    let lyrics_path = path.with_extension("lrc");
    let staged_lyrics = metadata.lrc_lyrics.as_ref().filter(|_| write_lyrics).map(|lrc| stage_bytes(&lyrics_path, lrc.as_bytes())).transpose()?;
    let is_png = metadata.cover_art_mime.as_deref().map(|m| m.contains("png")).unwrap_or(false);
    let artwork_path = path.with_extension(if is_png { "png" } else { "jpg" });
    let staged_artwork = cover_art_bytes.as_ref().filter(|_| write_artwork).map(|bytes| stage_bytes(&artwork_path, bytes)).transpose()?;

    // 1. Format-specific tag writing
    if ext == "mp3" {
        let mut tag = id3::Tag::read_from_path(staged_path).unwrap_or_else(|_| id3::Tag::new());

        if let Some(ref t) = metadata.title {
            tag.set_title(t);
        }
        if let Some(ref a) = metadata.artist {
            tag.set_artist(a);
        }
        if let Some(ref al) = metadata.album {
            tag.set_album(al);
        }
        if let Some(y) = metadata.year {
            tag.set_year(y);
        }
        if let Some(ref g) = metadata.genre {
            tag.set_genre(g);
        }
        if let Some(bpm) = metadata.bpm { tag.set_text("TBPM", bpm.to_string()); }
        if let Some(ref key) = metadata.musical_key { tag.set_text("TKEY", key); }
        if let Some(ref c) = metadata.comment {
            tag.add_frame(id3::frame::Comment {
                lang: "eng".to_string(),
                description: "".to_string(),
                text: c.to_string(),
            });
        }
        if let Some(ref lrc) = metadata.lrc_lyrics {
            tag.remove_all_lyrics();
            tag.add_frame(id3::frame::Lyrics {
                lang: "eng".to_string(),
                description: "".to_string(),
                text: lrc.to_string(),
            });
        }
        if let Some(ref bytes) = cover_art_bytes {
            let mime = metadata.cover_art_mime.clone().unwrap_or_else(|| "image/jpeg".to_string());
            tag.remove_all_pictures();
            tag.add_frame(id3::frame::Picture {
                mime_type: mime,
                picture_type: id3::frame::PictureType::CoverFront,
                description: "".to_string(),
                data: bytes.clone(),
            });
        }

        tag.write_to_path(staged_path, id3::Version::Id3v23)
            .map_err(|e| format!("Failed to write ID3 tags to file: {}", e))?;
    } else if ext == "flac" {
        {
            let mut flac = metaflac::Tag::read_from_path(staged_path).map_err(|e| format!("Failed to read FLAC tags: {e}"))?;
            {
                let comments = flac.vorbis_comments_mut();
                if let Some(ref t) = metadata.title {
                    comments.set_title(vec![t.clone()]);
                }
                if let Some(ref a) = metadata.artist {
                    comments.set_artist(vec![a.clone()]);
                }
                if let Some(ref al) = metadata.album {
                    comments.set_album(vec![al.clone()]);
                }
                if let Some(ref g) = metadata.genre {
                    comments.set_genre(vec![g.clone()]);
                }
                if let Some(y) = metadata.year {
                    comments.set("DATE", vec![y.to_string()]);
                }
                if let Some(bpm) = metadata.bpm { comments.set("BPM", vec![bpm.to_string()]); }
                if let Some(ref key) = metadata.musical_key { comments.set("INITIALKEY", vec![key.clone()]); }
                if let Some(ref comment) = metadata.comment { comments.set("COMMENT", vec![comment.clone()]); }
                if let Some(ref lrc) = metadata.lrc_lyrics {
                    comments.set("LYRICS", vec![lrc.clone()]);
                }
            }
            if let Some(ref bytes) = cover_art_bytes {
                let mime = metadata.cover_art_mime.clone().unwrap_or_else(|| "image/jpeg".to_string());
                flac.remove_picture_type(metaflac::block::PictureType::CoverFront);
                flac.add_picture(mime, metaflac::block::PictureType::CoverFront, bytes.clone());
            }
            flac.save().map_err(|e| format!("Failed to write FLAC tags: {e}"))?;
        }
    }

    verify_audio_payload(path, staged_path, &ext)?;
    std::fs::rename(staged_path, path).map_err(|e| format!("Failed to replace audio file; original backup is in duplicates: {e}"))?;

    // Each replacement is atomic, but a multi-file update can still be partial.
    // The previous audio and sidecars remain in duplicates if a later rename fails.
    if let Some(lyrics) = staged_lyrics {
        std::fs::rename(&lyrics.0, &lyrics_path).map_err(|e| format!("Audio was updated, but lyrics could not be replaced; originals are in duplicates: {e}"))?;
    }
    if let Some(artwork) = staged_artwork {
        std::fs::rename(&artwork.0, &artwork_path).map_err(|e| format!("Audio was updated, but artwork could not be replaced; originals are in duplicates: {e}"))?;
    }

    Ok(())
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RewriteAndArchivePayload {
    #[serde(rename = "filePath")]
    pub file_path: String,
    #[serde(rename = "rootFolderPath")]
    pub root_folder_path: Option<String>,
    pub metadata: TagPayload,
    #[serde(rename = "targetFileName")]
    pub target_file_name: Option<String>,
    #[serde(rename = "createSidecarLrc")]
    pub create_sidecar_lrc: Option<bool>,
    #[serde(rename = "createSidecarCover")]
    pub create_sidecar_cover: Option<bool>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RewriteResult {
    pub success: bool,
    #[serde(rename = "archivedDuplicatePath")]
    pub archived_duplicate_path: Option<String>,
    #[serde(rename = "newAudioPath")]
    pub new_audio_path: String,
    #[serde(rename = "newLrcPath")]
    pub new_lrc_path: Option<String>,
    #[serde(rename = "newCoverPath")]
    pub new_cover_path: Option<String>,
    pub error: Option<String>,
}

/// Rewrites an updated/identified song into the root imported folder on the user's device,
/// safely moving the old original file into a `duplicates/` subfolder (preserving original name with collision handling),
/// embedding ID3v2/Vorbis tags & cover art into the audio container,
/// and optionally writing companion .lrc synced lyrics and cover art image files.
#[tauri::command]
fn rewrite_and_archive_track(payload: RewriteAndArchivePayload) -> Result<RewriteResult, String> {
    let source = resolve_audio_file_path(&payload.file_path)
        .ok_or_else(|| format!("Target audio file does not exist on disk: {}", payload.file_path))?;
    if std::fs::symlink_metadata(&source).map_err(|e| e.to_string())?.file_type().is_symlink() {
        return Err("Cannot safely replace a symbolic-link audio file".into());
    }
    let ext = source.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
    if ext != "mp3" && ext != "flac" {
        return Err(format!("Writing audio tags is not supported for .{ext} files"));
    }
    if let Some(ref data) = payload.metadata.cover_art_base64 {
        base64::engine::general_purpose::STANDARD.decode(data.trim()).map_err(|e| format!("Invalid cover art: {e}"))?;
    }
    let root = payload.root_folder_path.as_ref().map(|s| resolve_audio_folder_path(s).unwrap_or_else(|| PathBuf::from(s)))
        .unwrap_or_else(|| source.parent().unwrap_or_else(|| Path::new(".")).to_path_buf());
    if !root.is_dir() { return Err(format!("Root library directory does not exist: {}", root.display())); }
    let original_name = source.file_name().and_then(|s| s.to_str()).ok_or("Invalid source filename")?;
    let stem = source.file_stem().and_then(|s| s.to_str()).ok_or("Invalid source filename")?;
    let name = if let Some(ref requested) = payload.target_file_name {
        let sanitized: String = requested.chars().map(|c| match c { '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_', other => other }).collect();
        if sanitized.trim().is_empty() || sanitized == "." || sanitized == ".." { return Err("Invalid destination filename".into()); }
        if sanitized.to_lowercase().ends_with(&format!(".{ext}")) { sanitized } else { format!("{sanitized}.{ext}") }
    } else { original_name.to_string() };
    let dest = root.join(name);
    let same_file = dest == source || (dest.exists() && std::fs::canonicalize(&dest).ok() == std::fs::canonicalize(&source).ok());
    if !same_file && dest.exists() { return Err(format!("Destination already exists: {}", dest.display())); }

    let duplicates = root.join("duplicates");
    std::fs::create_dir_all(&duplicates).map_err(|e| format!("Cannot create duplicates folder: {e}"))?;
    let mut version = 0u64;
    let archived = loop {
        let name = if version == 0 { original_name.to_string() } else { format!("{stem} ({version}).{ext}") };
        let candidate = duplicates.join(name);
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&candidate) {
            Ok(mut output) => {
                let result = File::open(&source).and_then(|mut input| std::io::copy(&mut input, &mut output)).and_then(|_| output.sync_all());
                if let Err(e) = result { let _ = std::fs::remove_file(&candidate); return Err(format!("Cannot archive original: {e}")); }
                break candidate;
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => version += 1,
            Err(e) => return Err(format!("Cannot archive original: {e}")),
        }
    };
    if !same_file {
        let mut output = std::fs::OpenOptions::new().write(true).create_new(true).open(&dest)
            .map_err(|e| format!("Cannot create destination: {e}"))?;
        let result = File::open(&source).and_then(|mut input| {
            std::io::copy(&mut input, &mut output)?;
            output.set_permissions(input.metadata()?.permissions())?;
            output.sync_all()
        });
        if let Err(e) = result { let _ = std::fs::remove_file(&dest); return Err(format!("Cannot copy destination: {e}")); }
    }
    let write_lyrics = payload.create_sidecar_lrc.unwrap_or(true) && payload.metadata.lrc_lyrics.is_some();
    let write_cover = payload.create_sidecar_cover.unwrap_or(true) && payload.metadata.cover_art_base64.is_some();
    let cover_ext = if payload.metadata.cover_art_mime.as_deref().unwrap_or("").contains("png") { "png" } else { "jpg" };
    write_audio_tags_impl(dest.to_string_lossy().into_owned(), payload.metadata, write_lyrics, write_cover)
        .map_err(|e| format!("Could not finish rewriting; original is still available at {} and archive at {}: {e}", source.display(), archived.display()))?;
    if !same_file {
        std::fs::remove_file(&source).map_err(|e| format!("Updated copy saved at {}, but original could not be removed: {e}", dest.display()))?;
    }
    Ok(RewriteResult {
        success: true,
        archived_duplicate_path: Some(archived.to_string_lossy().into_owned()),
        new_audio_path: dest.to_string_lossy().into_owned(),
        new_lrc_path: write_lyrics.then(|| dest.with_extension("lrc").to_string_lossy().into_owned()),
        new_cover_path: write_cover.then(|| dest.with_extension(cover_ext).to_string_lossy().into_owned()),
        error: None,
    })
}

// The archive is explicit and separate from normal scanning: no files are moved
// merely by opening or rescanning a library.
#[derive(Debug, Serialize)]
struct DuplicateMapping {
    #[serde(rename = "originalPath")]
    original_path: String,
    #[serde(rename = "archivedPath")]
    archived_path: String,
    #[serde(rename = "keptPath")]
    kept_path: String,
}
#[derive(Debug, Serialize)]
struct KeeperMapping {
    #[serde(rename = "originalPath")]
    original_path: String,
    #[serde(rename = "keptPath")]
    kept_path: String,
}
#[derive(Debug, Serialize)]
struct DuplicateError {
    #[serde(rename = "filePath")]
    file_path: String,
    message: String,
}
#[derive(Debug, Default, Serialize)]
struct DuplicateArchiveResult {
    #[serde(rename = "rootPath")]
    root_path: String,
    archived: Vec<DuplicateMapping>,
    #[serde(rename = "movedKeepers")]
    moved_keepers: Vec<KeeperMapping>,
    errors: Vec<DuplicateError>,
    #[serde(rename = "manifestPath")]
    manifest_path: Option<String>,
}

// The metadata check detects replacement and ordinary edits while processing.
// It cannot prevent a separate process changing a file in the instant before unlink.
fn same_file_snapshot(a: &std::fs::Metadata, b: &std::fs::Metadata) -> bool {
    if !a.is_file() || !b.is_file() || a.len() != b.len() || a.modified().ok() != b.modified().ok() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if a.dev() != b.dev() || a.ino() != b.ino() { return false; }
    }
    true
}
fn regular_file_snapshot(path: &Path) -> Result<std::fs::Metadata, String> {
    let metadata = std::fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err("Not a regular file, or is a symbolic link".into());
    }
    Ok(metadata)
}
fn contents_equal(a: &Path, b: &Path) -> Result<bool, String> {
    use std::io::Read;
    let before_a = regular_file_snapshot(a)?;
    let before_b = regular_file_snapshot(b)?;
    if before_a.len() != before_b.len() { return Ok(false); }
    let mut a_file = File::open(a).map_err(|e| e.to_string())?;
    let mut b_file = File::open(b).map_err(|e| e.to_string())?;
    if !same_file_snapshot(&before_a, &a_file.metadata().map_err(|e| e.to_string())?) ||
       !same_file_snapshot(&before_b, &b_file.metadata().map_err(|e| e.to_string())?) {
        return Err("File changed while opening".into());
    }
    let mut left = before_a.len();
    let mut a_buf = [0u8; 64 * 1024];
    let mut b_buf = [0u8; 64 * 1024];
    let mut equal = true;
    while left > 0 {
        let n = left.min(a_buf.len() as u64) as usize;
        a_file.read_exact(&mut a_buf[..n]).map_err(|e| e.to_string())?;
        b_file.read_exact(&mut b_buf[..n]).map_err(|e| e.to_string())?;
        if a_buf[..n] != b_buf[..n] { equal = false; break; }
        left -= n as u64;
    }
    if !same_file_snapshot(&before_a, &regular_file_snapshot(a)?) ||
       !same_file_snapshot(&before_b, &regular_file_snapshot(b)?) {
        return Err("File changed during comparison".into());
    }
    Ok(equal)
}
fn duplicate_hash(path: &Path) -> Result<(u64, u64), String> {
    use std::io::Read;
    let before = regular_file_snapshot(path)?;
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    if !same_file_snapshot(&before, &file.metadata().map_err(|e| e.to_string())?) { return Err("File changed while opening".into()); }
    // FNV-1a is used only to group candidates; byte comparison confirms equality.
    let mut hash = 0xcbf29ce484222325u64;
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let count = file.read(&mut buffer).map_err(|e| e.to_string())?;
        if count == 0 { break; }
        for byte in &buffer[..count] { hash = (hash ^ u64::from(*byte)).wrapping_mul(0x100000001b3); }
    }
    if !same_file_snapshot(&before, &regular_file_snapshot(path)?) { return Err("File changed while hashing".into()); }
    Ok((before.len(), hash))
}
fn create_unique_file(dir: &Path, name: &str) -> Result<(PathBuf, File), String> {
    let name_path = Path::new(name);
    let stem = name_path.file_stem().and_then(|v| v.to_str()).unwrap_or("track");
    let ext = name_path.extension().and_then(|v| v.to_str());
    for index in 0u64.. {
        let candidate = if index == 0 { name.to_string() } else if let Some(ext) = ext {
            format!("{stem} ({index}).{ext}")
        } else { format!("{stem} ({index})") };
        let path = dir.join(candidate);
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => return Ok((path, file)),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("Cannot allocate destination name".into())
}
fn sync_directory(dir: &Path) -> Result<(), String> {
    #[cfg(unix)]
    { File::open(dir).and_then(|file| file.sync_all()).map_err(|e| format!("Cannot sync directory {}: {e}", dir.display()))?; }
    #[cfg(not(unix))]
    { let _ = dir; }
    Ok(())
}
fn copy_verified(source: &Path, dir: &Path) -> Result<PathBuf, String> {
    let before = regular_file_snapshot(source)?;
    let name = source.file_name().and_then(|v| v.to_str()).ok_or("Invalid filename")?;
    let (dest, mut output) = create_unique_file(dir, name)?;
    let result = (|| {
        let mut input = File::open(source).map_err(|e| e.to_string())?;
        if !same_file_snapshot(&before, &input.metadata().map_err(|e| e.to_string())?) { return Err("Source changed while opening".into()); }
        std::io::copy(&mut input, &mut output).map_err(|e| e.to_string())?;
        output.set_permissions(before.permissions()).map_err(|e| e.to_string())?;
        output.sync_all().map_err(|e| e.to_string())?;
        sync_directory(dir)?;
        if !same_file_snapshot(&before, &regular_file_snapshot(source)?) || !contents_equal(source, &dest)? {
            return Err("Source changed or copied bytes did not match".into());
        }
        Ok(())
    })();
    if let Err(error) = result { let _ = std::fs::remove_file(&dest); return Err(error); }
    Ok(dest)
}
fn append_manifest(manifest: &mut File, kind: &str, source: &Path, target: &Path, keeper: &Path) -> Result<(), String> {
    use std::io::Write;
    let record = serde_json::json!({
        "action": kind, "originalPath": source.to_string_lossy(),
        "newPath": target.to_string_lossy(), "keptPath": keeper.to_string_lossy()
    });
    serde_json::to_writer(&mut *manifest, &record).map_err(|e| e.to_string())?;
    manifest.write_all(b"\n").and_then(|_| manifest.sync_all()).map_err(|e| e.to_string())
}
fn has_related_sidecars(audio: &Path) -> bool {
    let Some(parent) = audio.parent() else { return true };
    let Some(stem) = audio.file_stem().and_then(|s| s.to_str()) else { return true };
    let Ok(entries) = std::fs::read_dir(parent) else { return true };
    let names = ["lrc", "txt", "jpg", "jpeg", "png", "webp", "gif", "bmp"];
    for entry in entries {
        let Ok(entry) = entry else { return true };
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if names.iter().any(|ext| name.eq_ignore_ascii_case(&format!("{stem}.{ext}"))) ||
            ["cover", "folder", "album", "front"].iter().any(|base|
                ["jpg", "jpeg", "png", "webp", "gif", "bmp"].iter().any(|ext|
                    name.eq_ignore_ascii_case(&format!("{base}.{ext}")))) { return true; }
    }
    false
}

fn record_duplicate_error(result: &mut DuplicateArchiveResult, path: &Path, error: impl ToString) {
    result.errors.push(DuplicateError { file_path: path.to_string_lossy().into_owned(), message: error.to_string() });
}
fn archive_identical_duplicates_sync(folder_path: String) -> Result<DuplicateArchiveResult, String> {
    use std::collections::BTreeMap;
    let root = resolve_audio_folder_path(&folder_path).unwrap_or_else(|| PathBuf::from(&folder_path));
    let metadata = std::fs::symlink_metadata(&root).map_err(|e| format!("Cannot inspect library folder: {e}"))?;
    if metadata.file_type().is_symlink() || !metadata.is_dir() { return Err("Library root must be a real directory, not a symbolic link".into()); }
    let mut result = DuplicateArchiveResult::default();
    result.root_path = root.to_string_lossy().into_owned();
    let mut paths = Vec::new();
    let extensions = ["mp3", "flac", "wav", "m4a", "ogg", "oga", "aac", "opus", "wma", "aiff", "aif", "alac"];
    for entry in WalkDir::new(&root).follow_links(false).into_iter().filter_entry(|entry| {
        entry.depth() == 0 || !entry.file_type().is_dir() || !["duplicates", ".duplicates_backup"].contains(&entry.file_name().to_string_lossy().to_lowercase().as_str())
    }) {
        match entry {
            Ok(entry) if entry.file_type().is_file() => {
                let path = entry.into_path();
                if path.extension().and_then(|x| x.to_str()).map(|x| extensions.contains(&x.to_lowercase().as_str())).unwrap_or(false) { paths.push(path); }
            }
            Ok(_) => {},
            Err(e) => record_duplicate_error(&mut result, e.path().unwrap_or(&root), e.to_string()),
        }
    }
    paths.sort();
    // Files with unique sizes cannot be byte-identical, so avoid reading their
    // contents. Re-check metadata when hashing and compare bytes before moving.
    let mut sizes: BTreeMap<u64, Vec<PathBuf>> = BTreeMap::new();
    for path in paths {
        match regular_file_snapshot(&path) {
            Ok(metadata) => sizes.entry(metadata.len()).or_default().push(path),
            Err(e) => record_duplicate_error(&mut result, &path, e),
        }
    }
    let mut hashes: BTreeMap<(u64, u64), Vec<PathBuf>> = BTreeMap::new();
    for candidates in sizes.into_values().filter(|files| files.len() > 1) {
        for path in candidates {
            match duplicate_hash(&path) {
                Ok(key) => hashes.entry(key).or_default().push(path),
                Err(e) => record_duplicate_error(&mut result, &path, e),
            }
        }
    }
    let mut groups = Vec::<Vec<PathBuf>>::new();
    for candidates in hashes.into_values().filter(|v| v.len() > 1) {
        let mut exact_groups: Vec<Vec<PathBuf>> = Vec::new();
        for path in candidates {
            let mut found = false;
            for group in &mut exact_groups {
                match contents_equal(&group[0], &path) {
                    Ok(true) => { group.push(path.clone()); found = true; break; }
                    Ok(false) => {},
                    Err(e) => { record_duplicate_error(&mut result, &path, e); found = true; break; }
                }
            }
            if !found { exact_groups.push(vec![path]); }
        }
        groups.extend(exact_groups.into_iter().filter(|g| g.len() > 1));
    }
    if groups.is_empty() { return Ok(result); }
    let archive_dir = root.join("duplicates");
    if archive_dir.exists() {
        let m = std::fs::symlink_metadata(&archive_dir).map_err(|e| e.to_string())?;
        if m.file_type().is_symlink() || !m.is_dir() { return Err("The duplicates path is not a real directory".into()); }
    } else { std::fs::create_dir(&archive_dir).map_err(|e| format!("Cannot create duplicates folder: {e}"))?; }
    let (manifest_path, mut manifest) = create_unique_file(&archive_dir, ".bajaate-duplicate-manifest.jsonl")?;
    sync_directory(&archive_dir)?;
    result.manifest_path = Some(manifest_path.to_string_lossy().into_owned());
    for mut group in groups {
        // Sidecars may contain unique metadata even when audio bytes match. Do not
        // detach them from their tracks or guess which folder artwork applies.
        if group.iter().any(|path| has_related_sidecars(path)) {
            for path in &group { record_duplicate_error(&mut result, path, "Skipped duplicate group because associated lyrics or artwork need to remain with their audio"); }
            continue;
        }
        // Prefer a copy already in the root, avoiding a needless move.
        group.sort_by_key(|path| (path.parent() != Some(root.as_path()), path.clone()));
        let mut keeper = group[0].clone();
        if keeper.parent() != Some(root.as_path()) {
            let old = keeper.clone();
            let moved = match copy_verified(&old, &root) {
                Ok(path) => path,
                Err(e) => { record_duplicate_error(&mut result, &old, e); continue; }
            };
            if let Err(e) = append_manifest(&mut manifest, "move_keeper", &old, &moved, &moved) {
                let _ = std::fs::remove_file(&moved); record_duplicate_error(&mut result, &old, e); continue;
            }
            match contents_equal(&old, &moved) {
                Ok(true) => {},
                Ok(false) => { record_duplicate_error(&mut result, &old, "Keeper changed after copy"); continue; }
                Err(e) => { record_duplicate_error(&mut result, &old, e); continue; }
            }
            if let Err(e) = std::fs::remove_file(&old) { record_duplicate_error(&mut result, &old, e); continue; }
            keeper = moved;
            result.moved_keepers.push(KeeperMapping { original_path: old.to_string_lossy().into_owned(), kept_path: keeper.to_string_lossy().into_owned() });
        }
        for source in group.iter().skip(1) {
            match contents_equal(&keeper, source) {
                Ok(true) => {},
                Ok(false) => { record_duplicate_error(&mut result, source, "File no longer matches the kept copy"); continue; }
                Err(e) => { record_duplicate_error(&mut result, source, e); continue; }
            }
            let archived = match copy_verified(source, &archive_dir) {
                Ok(path) => path,
                Err(e) => { record_duplicate_error(&mut result, source, e); continue; }
            };
            if let Err(e) = append_manifest(&mut manifest, "archive_duplicate", source, &archived, &keeper) {
                let _ = std::fs::remove_file(&archived); record_duplicate_error(&mut result, source, e); continue;
            }
            match contents_equal(source, &archived).and_then(|same| if same { contents_equal(source, &keeper) } else { Ok(false) }) {
                Ok(true) => {},
                Ok(false) => { record_duplicate_error(&mut result, source, "File changed before removal"); continue; }
                Err(e) => { record_duplicate_error(&mut result, source, e); continue; }
            }
            if let Err(e) = std::fs::remove_file(source) { record_duplicate_error(&mut result, source, e); continue; }
            result.archived.push(DuplicateMapping { original_path: source.to_string_lossy().into_owned(), archived_path: archived.to_string_lossy().into_owned(), kept_path: keeper.to_string_lossy().into_owned() });
        }
    }
    Ok(result)
}
#[tauri::command]
async fn archive_identical_duplicates(folder_path: String) -> Result<DuplicateArchiveResult, String> {
    tauri::async_runtime::spawn_blocking(move || archive_identical_duplicates_sync(folder_path))
        .await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn list_archived_duplicates(folder_path: String) -> Result<Vec<ScannedNativeTrack>, String> {
    let resolved = resolve_audio_folder_path(&folder_path).unwrap_or_else(|| PathBuf::from(&folder_path));
    let dup_dir = resolved.join("duplicates");
    if !dup_dir.is_dir() {
        return Ok(Vec::new());
    }
    let res = scan_local_folder_sync(dup_dir.to_string_lossy().to_string())?;
    Ok(res.tracks)
}

#[tauri::command]
fn restore_archived_duplicate(duplicate_file_path: String, target_folder_path: String) -> Result<String, String> {
    let dup_path = Path::new(&duplicate_file_path);
    if !dup_path.is_file() {
        return Err("Archived duplicate file does not exist".to_string());
    }
    let target_dir = resolve_audio_folder_path(&target_folder_path)
        .unwrap_or_else(|| PathBuf::from(&target_folder_path));
    let file_name = dup_path.file_name().ok_or("Invalid duplicate file name")?;
    let dest_path = target_dir.join(file_name);
    let mut output = std::fs::OpenOptions::new().write(true).create_new(true).open(&dest_path)
        .map_err(|e| format!("Cannot create restore destination {}: {e}", dest_path.display()))?;
    let copy = File::open(dup_path).and_then(|mut input| std::io::copy(&mut input, &mut output)).and_then(|_| output.sync_all());
    if let Err(e) = copy {
        let _ = std::fs::remove_file(&dest_path);
        return Err(format!("Failed to restore file: {e}"));
    }
    std::fs::remove_file(dup_path).map_err(|e| format!("File restored to {}, but archive could not be removed: {e}", dest_path.display()))?;
    Ok(dest_path.to_string_lossy().to_string())
}

#[tauri::command]
fn reveal_file(file_path: String) -> Result<(), String> {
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

fn trim_process_memory() {
    #[cfg(target_os = "windows")]
    unsafe {
        let _ = EmptyWorkingSet(GetCurrentProcess());
        let root_pid = GetCurrentProcessId();
        if let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) {
            let mut entry = PROCESSENTRY32W {
                dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            let mut edges: Vec<(u32, u32)> = Vec::new();
            if Process32FirstW(snapshot, &mut entry).is_ok() {
                loop {
                    edges.push((entry.th32ParentProcessID, entry.th32ProcessID));
                    if Process32NextW(snapshot, &mut entry).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snapshot);

            let mut queue = std::collections::VecDeque::new();
            let mut visited = std::collections::HashSet::new();
            queue.push_back(root_pid);
            visited.insert(root_pid);

            while let Some(parent_pid) = queue.pop_front() {
                for &(ppid, pid) in &edges {
                    if ppid == parent_pid && visited.insert(pid) {
                        queue.push_back(pid);
                        if pid != root_pid {
                            if let Ok(proc_handle) = OpenProcess(
                                PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA,
                                false,
                                pid,
                            ) {
                                let _ = EmptyWorkingSet(proc_handle);
                                let _ = CloseHandle(proc_handle);
                            }
                        }
                    }
                }
            }
        }
    }
    #[cfg(target_os = "linux")]
    unsafe {
        libc::malloc_trim(0);
    }
}

fn set_webview_sleep_state(window: &tauri::WebviewWindow, sleeping: bool) {
    #[cfg(target_os = "windows")]
    {
        let _ = window.with_webview(move |webview| unsafe {
            let controller = webview.controller();
            let _ = controller.SetIsVisible(BOOL::from(!sleeping));
            if let Ok(core) = controller.CoreWebView2() {
                if let Ok(webview19) = core.cast::<ICoreWebView2_19>() {
                    let level = if sleeping {
                        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                    } else {
                        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                    };
                    let _ = webview19.SetMemoryUsageTargetLevel(level);
                }
            }
        });
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, sleeping);
    }
}

#[tauri::command]
fn trim_memory() -> Result<(), String> {
    trim_process_memory();
    Ok(())
}

// =========================================================================
// OS MEDIA CONTROLS (Windows SMTC / Bluetooth Headphones / macOS / MPRIS)
// =========================================================================

pub struct OsMediaControlsState {
    controls: Mutex<Option<souvlaki::MediaControls>>,
}

impl OsMediaControlsState {
    pub fn empty() -> Self {
        Self {
            controls: Mutex::new(None),
        }
    }

    pub fn set_controls(&self, ctrl: souvlaki::MediaControls) {
        if let Ok(mut guard) = self.controls.lock() {
            *guard = Some(ctrl);
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct NativeMediaUpdatePayload {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    #[serde(rename = "coverUrl")]
    pub cover_url: Option<String>,
    #[serde(rename = "durationSecs")]
    pub duration_secs: Option<f64>,
    #[serde(rename = "positionSecs")]
    pub position_secs: Option<f64>,
    #[serde(rename = "playbackState")]
    pub playback_state: String,
}

#[tauri::command]
fn native_media_update_state(
    media_state: tauri::State<OsMediaControlsState>,
    payload: NativeMediaUpdatePayload,
) -> Result<(), String> {
    let Ok(mut guard) = media_state.controls.lock() else {
        return Ok(());
    };
    let Some(controls) = guard.as_mut() else {
        return Ok(());
    };

    if payload.playback_state == "none" {
        let _ = controls.set_playback(souvlaki::MediaPlayback::Stopped);
        return Ok(());
    }

    let safe_cover = payload.cover_url.as_deref().filter(|u| {
        u.starts_with("http://") || u.starts_with("https://") || u.starts_with("file://")
    });
    let safe_duration = payload
        .duration_secs
        .filter(|d| d.is_finite() && *d > 0.0)
        .map(std::time::Duration::from_secs_f64);

    let _ = controls.set_metadata(souvlaki::MediaMetadata {
        title: payload.title.as_deref(),
        artist: payload.artist.as_deref(),
        album: payload.album.as_deref(),
        cover_url: safe_cover,
        duration: safe_duration,
    });

    let progress = payload
        .position_secs
        .filter(|p| p.is_finite() && *p >= 0.0)
        .map(|p| souvlaki::MediaPosition(std::time::Duration::from_secs_f64(p)));

    let pb = match payload.playback_state.as_str() {
        "playing" => souvlaki::MediaPlayback::Playing { progress },
        "paused" => souvlaki::MediaPlayback::Paused { progress },
        _ => souvlaki::MediaPlayback::Stopped,
    };
    let _ = controls.set_playback(pb);
    Ok(())
}

// =========================================================================
// DECOUPLED NATIVE RUST AUDIO CORE (WASAPI / Symphonia via Rodio)
// Dedicated Audio Worker Thread to ensure Thread-Safety (Send + Sync) in Tauri
// Delivers Windows Media Player performance (~1.2% RAM, <0.1% CPU)
// =========================================================================

pub enum AudioCommand {
    Play {
        file_path: String,
        start_secs: f64,
        volume: f32,
        reply: std::sync::mpsc::Sender<Result<(), String>>,
    },
    Pause,
    Resume,
    TogglePause,
    Seek {
        pos_secs: f64,
    },
    SetVolume {
        volume: f32,
    },
    SetOutputDevice {
        device_id: String,
        reply: std::sync::mpsc::Sender<Result<(), String>>,
    },
    Stop,
}

fn default_cpal_output_name(host: &rodio::cpal::Host) -> Option<String> {
    host.default_output_device().and_then(|d| d.name().ok())
}

fn enumerate_cpal_output_devices(active_name: Option<&str>) -> Vec<AudioOutputDeviceInfo> {
    let host = rodio::cpal::default_host();
    let default_name = default_cpal_output_name(&host);
    let mut devices = Vec::new();
    if let Ok(iter) = host.output_devices() {
        for dev in iter {
            let Ok(name) = dev.name() else { continue };
            let sample_rate = dev.default_output_config().ok().map(|c| c.sample_rate().0);
            let is_default = default_name.as_deref() == Some(name.as_str());
            let is_active = active_name.map(|a| a == name.as_str()).unwrap_or(is_default);
            devices.push(AudioOutputDeviceInfo {
                id: name.clone(),
                name,
                is_default,
                is_active,
                sample_rate,
            });
        }
    }
    devices
}

fn open_output_stream_for(
    device_id: &str,
) -> Result<(OutputStream, Option<String>, Option<u32>, Option<String>), String> {
    let host = rodio::cpal::default_host();
    let default_name = default_cpal_output_name(&host);
    let target_device = if device_id.is_empty() || device_id == "system-default" {
        host.default_output_device()
    } else {
        host.output_devices()
            .ok()
            .and_then(|mut devs| devs.find(|d| d.name().ok().as_deref() == Some(device_id)))
            .or_else(|| host.default_output_device())
    };

    let Some(device) = target_device else {
        return Err("No audio output device available".to_string());
    };
    let dev_name = device.name().ok();
    let sample_rate = device.default_output_config().ok().map(|c| c.sample_rate().0);
    let builder = OutputStreamBuilder::from_device(device)
        .map_err(|e| format!("Failed to prepare audio device: {e}"))?;
    let stream = builder
        .open_stream_or_fallback()
        .map_err(|e| format!("Failed to open audio output stream: {e}"))?;
    Ok((stream, dev_name, sample_rate, default_name))
}

fn emit_device_changed(
    app_handle: &Arc<Mutex<Option<tauri::AppHandle>>>,
    device_id: &str,
    device_name: Option<&str>,
    sample_rate: Option<u32>,
    reconnected: bool,
) {
    if let Ok(guard) = app_handle.lock() {
        if let Some(ref app) = *guard {
            let _ = app.emit(
                "native-audio-device-changed",
                serde_json::json!({
                    "deviceId": device_id,
                    "deviceName": device_name,
                    "sampleRate": sample_rate,
                    "reconnected": reconnected
                }),
            );
        }
    }
}

fn emit_device_disconnected(app_handle: &Arc<Mutex<Option<tauri::AppHandle>>>) {
    if let Ok(guard) = app_handle.lock() {
        if let Some(ref app) = *guard {
            let _ = app.emit("native-audio-device-disconnected", ());
        }
    }
}

fn emit_native_ended(
    app_handle: &Arc<Mutex<Option<tauri::AppHandle>>>,
    payload: NativeAudioEndedPayload,
) {
    if let Ok(guard) = app_handle.lock() {
        if let Some(ref app) = *guard {
            let _ = app.emit("native-audio-ended", payload);
        }
    }
}

fn show_and_focus_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        set_webview_sleep_state(&window, false);
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        let _ = window.emit(
            "desktop-window-state",
            serde_json::json!({
                "isMinimized": false,
                "isFocused": true,
                "isHiddenToTray": false
            }),
        );
    }
}

pub struct NativeAudioPlayerState {
    sender: Mutex<std::sync::mpsc::Sender<AudioCommand>>,
    status: Arc<Mutex<NativeAudioStatus>>,
    app_handle: Arc<Mutex<Option<tauri::AppHandle>>>,
    close_to_tray: Arc<AtomicBool>,
    pause_on_output_disconnect: Arc<AtomicBool>,
}

impl NativeAudioPlayerState {
    pub fn attach_app_handle(&self, handle: tauri::AppHandle) {
        if let Ok(mut guard) = self.app_handle.lock() {
            *guard = Some(handle);
        }
    }

    pub fn should_close_to_tray(&self) -> bool {
        self.close_to_tray.load(Ordering::Relaxed)
    }

    pub fn set_close_to_tray(&self, enabled: bool) {
        self.close_to_tray.store(enabled, Ordering::Relaxed);
    }

    pub fn set_pause_on_output_disconnect(&self, enabled: bool) {
        self.pause_on_output_disconnect.store(enabled, Ordering::Relaxed);
    }

    pub fn new() -> Self {
        let (tx, rx) = std::sync::mpsc::channel::<AudioCommand>();
        let initial_status = NativeAudioStatus {
            is_active: false,
            is_playing: false,
            is_paused: false,
            is_ended: false,
            position_secs: 0.0,
            duration_secs: None,
            current_file: None,
            volume: 1.0,
            decode_stalled_prematurely: false,
            last_decode_error: None,
            active_device_name: None,
            sample_rate: None,
        };
        let status = Arc::new(Mutex::new(initial_status));
        let thread_status = Arc::clone(&status);
        let app_handle = Arc::new(Mutex::new(None::<tauri::AppHandle>));
        let thread_app_handle = Arc::clone(&app_handle);
        let close_to_tray = Arc::new(AtomicBool::new(true));
        let pause_on_output_disconnect = Arc::new(AtomicBool::new(true));
        let thread_pause_on_disconnect = Arc::clone(&pause_on_output_disconnect);

        let _ = std::thread::Builder::new()
            .name("bajaate-native-audio".to_string())
            .spawn(move || {
                let mut selected_device_id = "system-default".to_string();
                let mut active_device_name: Option<String> = None;
                let mut active_sample_rate: Option<u32> = None;
                let mut last_default_device_name: Option<String> = None;

                let mut stream: Option<OutputStream> = match open_output_stream_for(&selected_device_id) {
                    Ok((s, dev_name, sr, def_name)) => {
                        active_device_name = dev_name;
                        active_sample_rate = sr;
                        last_default_device_name = def_name;
                        Some(s)
                    }
                    Err(e) => {
                        eprintln!("[NativeAudio] Failed to open default audio output stream: {}", e);
                        None
                    }
                };

                let mut sink: Option<Sink> = None;
                let mut current_file: Option<String> = None;
                let mut current_volume: f32 = 1.0;
                let mut current_duration_secs: Option<f64> = None;
                let mut current_telemetry: Option<Arc<DecoderTelemetry>> = None;
                let mut was_playing = false;
                let mut decode_stalled_prematurely = false;
                let mut last_decode_error: Option<String> = None;
                let mut last_samples_seen: u64 = 0;
                let mut last_pos_seen: f64 = 0.0;
                let mut last_progress_instant = std::time::Instant::now();
                let mut last_topology_check = std::time::Instant::now();

                let hotswap_stream_and_sink = |target_id: &str,
                                               stream_ref: &mut Option<OutputStream>,
                                               sink_ref: &mut Option<Sink>,
                                               cur_file: &Option<String>,
                                               cur_vol: f32,
                                               telemetry_ref: &mut Option<Arc<DecoderTelemetry>>,
                                               dur_ref: &mut Option<f64>,
                                               dev_name_ref: &mut Option<String>,
                                               sr_ref: &mut Option<u32>,
                                               def_name_ref: &mut Option<String>,
                                               progress_instant_ref: &mut std::time::Instant|
                 -> Result<(), String> {
                    let (resume_pos, was_paused, had_sink) = if let Some(ref s) = sink_ref {
                        (s.get_pos().as_secs_f64(), s.is_paused(), !s.empty())
                    } else {
                        (0.0, true, false)
                    };

                    if let Some(s) = sink_ref.take() {
                        s.stop();
                    }
                    *stream_ref = None;

                    let (new_stream, dev_name, sr, def_name) = open_output_stream_for(target_id)?;
                    *dev_name_ref = dev_name;
                    *sr_ref = sr;
                    if def_name.is_some() {
                        *def_name_ref = def_name;
                    }

                    if had_sink {
                        if let Some(ref file_path) = cur_file {
                            let path = Path::new(file_path);
                            if let Ok(file) = File::open(path) {
                                let telemetry = Arc::new(DecoderTelemetry::new());
                                if let Ok(source) = open_instrumented_decoder(file, Arc::clone(&telemetry)) {
                                    if dur_ref.is_none() {
                                        *dur_ref = source.total_duration().map(|d| d.as_secs_f64());
                                    }
                                    let new_sink = Sink::connect_new(new_stream.mixer());
                                    new_sink.set_volume(cur_vol);
                                    new_sink.append(source);
                                    if resume_pos.is_finite() && resume_pos > 0.05 {
                                        let _ = new_sink.try_seek(std::time::Duration::from_secs_f64(resume_pos));
                                    }
                                    if was_paused {
                                        new_sink.pause();
                                    } else {
                                        new_sink.play();
                                    }
                                    *telemetry_ref = Some(telemetry);
                                    *sink_ref = Some(new_sink);
                                    *progress_instant_ref = std::time::Instant::now();
                                }
                            }
                        }
                    }

                    *stream_ref = Some(new_stream);
                    Ok(())
                };

                loop {
                    match rx.recv_timeout(std::time::Duration::from_millis(50)) {
                        Ok(cmd) => match cmd {
                            AudioCommand::Play { file_path, start_secs, volume, reply } => {
                                was_playing = false;
                                decode_stalled_prematurely = false;
                                last_decode_error = None;
                                let outcome: Result<(), String> = 'play: {
                                    let path = Path::new(&file_path);
                                    if !path.is_file() {
                                        break 'play Err(format!("File not found: {}", path.display()));
                                    }

                                    if stream.is_none() {
                                        if let Ok((new_s, dev_name, sr, def_name)) = open_output_stream_for(&selected_device_id) {
                                            active_device_name = dev_name;
                                            active_sample_rate = sr;
                                            last_default_device_name = def_name;
                                            stream = Some(new_s);
                                        }
                                    }
                                    let output = match stream.as_ref() {
                                        Some(output) => output,
                                        None => break 'play Err("No audio output device available".to_string()),
                                    };

                                    if let Some(s) = sink.take() {
                                        s.stop();
                                    }

                                    let file = match File::open(path) {
                                        Ok(f) => f,
                                        Err(e) => break 'play Err(format!("Cannot open {}: {}", path.display(), e)),
                                    };
                                    let telemetry = Arc::new(DecoderTelemetry::new());
                                    let source = match open_instrumented_decoder(file, Arc::clone(&telemetry)) {
                                        Ok(s) => s,
                                        Err(e) => {
                                            eprintln!("[NativeAudio] Decoder error for {}: {}", path.display(), e);
                                            last_decode_error = Some(e.clone());
                                            break 'play Err(format!("Decoder error: {}", e));
                                        }
                                    };

                                    let probed_dur = source
                                        .total_duration()
                                        .map(|d| d.as_secs_f64())
                                        .or_else(|| read_audio_meta(path).ok().and_then(|m| m.duration).map(|d| d as f64));
                                    current_duration_secs = probed_dur;

                                    let new_sink = Sink::connect_new(output.mixer());

                                    current_volume = volume.clamp(0.0, 1.0);
                                    new_sink.set_volume(current_volume);
                                    new_sink.append(source);
                                    if start_secs.is_finite() && start_secs > 0.05 {
                                        let _ = new_sink.try_seek(std::time::Duration::from_secs_f64(start_secs));
                                    }
                                    new_sink.play();

                                    sink = Some(new_sink);
                                    current_file = Some(file_path.clone());
                                    current_telemetry = Some(telemetry);
                                    last_samples_seen = 0;
                                    last_pos_seen = start_secs.max(0.0);
                                    last_progress_instant = std::time::Instant::now();
                                    Ok(())
                                };
                                let _ = reply.send(outcome);
                            }
                            AudioCommand::Pause => {
                                if let Some(ref s) = sink {
                                    s.pause();
                                }
                            }
                            AudioCommand::Resume => {
                                if stream.is_none() {
                                    let _ = hotswap_stream_and_sink(
                                        &selected_device_id,
                                        &mut stream,
                                        &mut sink,
                                        &current_file,
                                        current_volume,
                                        &mut current_telemetry,
                                        &mut current_duration_secs,
                                        &mut active_device_name,
                                        &mut active_sample_rate,
                                        &mut last_default_device_name,
                                        &mut last_progress_instant,
                                    );
                                }
                                if let Some(ref s) = sink {
                                    s.play();
                                    last_progress_instant = std::time::Instant::now();
                                }
                            }
                            AudioCommand::TogglePause => {
                                if let Some(ref s) = sink {
                                    if s.is_paused() {
                                        s.play();
                                        last_progress_instant = std::time::Instant::now();
                                    } else {
                                        s.pause();
                                    }
                                }
                            }
                            AudioCommand::Seek { pos_secs } => {
                                if let Some(ref s) = sink.as_ref().filter(|_| pos_secs.is_finite() && pos_secs >= 0.0) {
                                    let _ = s.try_seek(std::time::Duration::from_secs_f64(pos_secs));
                                    last_pos_seen = pos_secs;
                                    last_progress_instant = std::time::Instant::now();
                                }
                            }
                            AudioCommand::SetVolume { volume } => {
                                current_volume = volume.clamp(0.0, 1.0);
                                if let Some(ref s) = sink {
                                    s.set_volume(current_volume);
                                }
                            }
                            AudioCommand::SetOutputDevice { device_id, reply } => {
                                let normalized = if device_id.trim().is_empty() {
                                    "system-default".to_string()
                                } else {
                                    device_id
                                };
                                selected_device_id = normalized.clone();
                                let res = hotswap_stream_and_sink(
                                    &selected_device_id,
                                    &mut stream,
                                    &mut sink,
                                    &current_file,
                                    current_volume,
                                    &mut current_telemetry,
                                    &mut current_duration_secs,
                                    &mut active_device_name,
                                    &mut active_sample_rate,
                                    &mut last_default_device_name,
                                    &mut last_progress_instant,
                                );
                                if res.is_ok() {
                                    emit_device_changed(
                                        &thread_app_handle,
                                        &selected_device_id,
                                        active_device_name.as_deref(),
                                        active_sample_rate,
                                        false,
                                    );
                                }
                                let _ = reply.send(res);
                            }
                            AudioCommand::Stop => {
                                was_playing = false;
                                decode_stalled_prematurely = false;
                                last_decode_error = None;
                                if let Some(s) = sink.take() {
                                    s.stop();
                                }
                                current_file = None;
                                current_duration_secs = None;
                                current_telemetry = None;
                            }
                        },
                        Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
                        Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                            if let Some(s) = sink.take() {
                                s.stop();
                            }
                            break;
                        }
                    }

                    // Periodic OS audio topology check (~600ms) for Bluetooth / device hot-swap & disconnects
                    if last_topology_check.elapsed() >= std::time::Duration::from_millis(600) {
                        last_topology_check = std::time::Instant::now();
                        let host = rodio::cpal::default_host();
                        let new_default = default_cpal_output_name(&host);
                        let pause_on_disconnect = thread_pause_on_disconnect.load(Ordering::Relaxed);

                        if selected_device_id == "system-default" {
                            if new_default.is_none() && last_default_device_name.is_some() {
                                last_default_device_name = None;
                                if pause_on_disconnect {
                                    if let Some(ref s) = sink {
                                        s.pause();
                                    }
                                    was_playing = false;
                                }
                                emit_device_disconnected(&thread_app_handle);
                            } else if new_default.is_some() && new_default != last_default_device_name {
                                last_default_device_name = new_default.clone();
                                if hotswap_stream_and_sink(
                                    &selected_device_id,
                                    &mut stream,
                                    &mut sink,
                                    &current_file,
                                    current_volume,
                                    &mut current_telemetry,
                                    &mut current_duration_secs,
                                    &mut active_device_name,
                                    &mut active_sample_rate,
                                    &mut last_default_device_name,
                                    &mut last_progress_instant,
                                )
                                .is_ok()
                                {
                                    emit_device_changed(
                                        &thread_app_handle,
                                        "system-default",
                                        active_device_name.as_deref(),
                                        active_sample_rate,
                                        true,
                                    );
                                }
                            }
                        } else if let Some(ref active_name) = active_device_name.clone() {
                            let still_present = host
                                .output_devices()
                                .ok()
                                .map(|mut devs| devs.any(|d| d.name().ok().as_deref() == Some(active_name.as_str())))
                                .unwrap_or(true);
                            if !still_present {
                                if pause_on_disconnect {
                                    if let Some(ref s) = sink {
                                        s.pause();
                                    }
                                    stream = None;
                                    active_device_name = None;
                                    was_playing = false;
                                    emit_device_disconnected(&thread_app_handle);
                                } else {
                                    selected_device_id = "system-default".to_string();
                                    if hotswap_stream_and_sink(
                                        &selected_device_id,
                                        &mut stream,
                                        &mut sink,
                                        &current_file,
                                        current_volume,
                                        &mut current_telemetry,
                                        &mut current_duration_secs,
                                        &mut active_device_name,
                                        &mut active_sample_rate,
                                        &mut last_default_device_name,
                                        &mut last_progress_instant,
                                    )
                                    .is_ok()
                                    {
                                        emit_device_changed(
                                            &thread_app_handle,
                                            "system-default",
                                            active_device_name.as_deref(),
                                            active_sample_rate,
                                            true,
                                        );
                                    }
                                }
                            }
                        }
                    }

                    // Update shared thread-safe status snapshot + premature stop / stall watchdog
                    let (mut is_playing, is_paused, pos_secs, mut is_ended) = if let Some(ref s) = sink {
                        let paused = s.is_paused();
                        let empty = s.empty();
                        let playing = !paused && !empty;
                        let pos = s.get_pos().as_secs_f64();
                        (playing, paused, pos, !paused && empty)
                    } else {
                        (false, false, 0.0, false)
                    };

                    if is_playing {
                        was_playing = true;
                        let cur_samples = current_telemetry.as_ref().map(|t| t.samples()).unwrap_or(0);
                        if cur_samples != last_samples_seen || (pos_secs - last_pos_seen).abs() > 0.02 {
                            last_samples_seen = cur_samples;
                            last_pos_seen = pos_secs;
                            last_progress_instant = std::time::Instant::now();
                        } else if last_progress_instant.elapsed() >= std::time::Duration::from_millis(2600) {
                            decode_stalled_prematurely = true;
                            last_decode_error = Some("Native audio decoder stalled mid-stream".to_string());
                            was_playing = false;
                            is_playing = false;
                            is_ended = true;
                            if let Some(s) = sink.take() {
                                s.stop();
                            }
                            emit_native_ended(
                                &thread_app_handle,
                                NativeAudioEndedPayload {
                                    file_path: current_file.clone(),
                                    position_secs: pos_secs,
                                    duration_secs: current_duration_secs,
                                    decode_stalled_prematurely: true,
                                    last_decode_error: last_decode_error.clone(),
                                    was_premature: true,
                                },
                            );
                        }
                    } else if is_ended && was_playing {
                        was_playing = false;
                        let eof_reached = current_telemetry.as_ref().map(|t| t.is_eof()).unwrap_or(true);
                        let early_by_duration = current_duration_secs
                            .map(|d| d > 5.0 && pos_secs > 0.25 && pos_secs < d - 2.5)
                            .unwrap_or(false);
                        let was_premature = decode_stalled_prematurely || !eof_reached || early_by_duration;
                        if was_premature && last_decode_error.is_none() {
                            last_decode_error = Some("Native audio stream stopped before track end".to_string());
                        }
                        emit_native_ended(
                            &thread_app_handle,
                            NativeAudioEndedPayload {
                                file_path: current_file.clone(),
                                position_secs: pos_secs,
                                duration_secs: current_duration_secs,
                                decode_stalled_prematurely,
                                last_decode_error: last_decode_error.clone(),
                                was_premature,
                            },
                        );
                    }

                    if let Ok(mut st) = thread_status.lock() {
                        st.is_active = sink.is_some();
                        st.is_playing = is_playing;
                        st.is_paused = is_paused;
                        st.is_ended = is_ended;
                        st.position_secs = pos_secs;
                        st.duration_secs = current_duration_secs;
                        st.current_file = current_file.clone();
                        st.volume = current_volume;
                        st.decode_stalled_prematurely = decode_stalled_prematurely;
                        st.last_decode_error = last_decode_error.clone();
                        st.active_device_name = active_device_name.clone();
                        st.sample_rate = active_sample_rate;
                    }
                }
            });

        Self {
            sender: Mutex::new(tx),
            status,
            app_handle,
            close_to_tray,
            pause_on_output_disconnect,
        }
    }

    pub fn send_cmd(&self, cmd: AudioCommand) -> Result<(), String> {
        let sender = self.sender.lock().map_err(|_| "Failed to lock audio command sender".to_string())?;
        sender.send(cmd).map_err(|e| format!("Failed to send audio command: {}", e))
    }

    pub fn get_status(&self) -> NativeAudioStatus {
        if let Ok(st) = self.status.lock() {
            st.clone()
        } else {
            NativeAudioStatus {
                is_active: false,
                is_playing: false,
                is_paused: false,
                is_ended: false,
                position_secs: 0.0,
                duration_secs: None,
                current_file: None,
                volume: 1.0,
                decode_stalled_prematurely: false,
                last_decode_error: None,
                active_device_name: None,
                sample_rate: None,
            }
        }
    }
}

#[tauri::command]
async fn native_audio_play(
    state: tauri::State<'_, NativeAudioPlayerState>,
    file_path: String,
    start_secs: Option<f64>,
    volume: Option<f32>,
) -> Result<(), String> {
    let resolved = resolve_audio_file_path(&file_path)
        .ok_or_else(|| format!("Audio file not found on disk or mounted partition: {}", file_path))?;

    let resolved_str = resolved.to_string_lossy().to_string();
    let ext = resolved.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();

    if ext == "wma" {
        return Err(format!("Format .{} will be rendered via WebKit hardware engine", ext));
    }

    let (reply_tx, reply_rx) = std::sync::mpsc::channel::<Result<(), String>>();
    state.send_cmd(AudioCommand::Play {
        file_path: resolved_str,
        start_secs: start_secs.unwrap_or(0.0),
        volume: volume.unwrap_or(1.0),
        reply: reply_tx,
    })?;

    match reply_rx.recv_timeout(std::time::Duration::from_secs(8)) {
        Ok(result) => result,
        Err(_) => Err("Native audio engine did not respond in time".to_string()),
    }
}

#[tauri::command]
fn resolve_audio_path(file_path: String) -> Result<String, String> {
    if let Some(resolved) = resolve_audio_file_path(&file_path) {
        Ok(resolved.to_string_lossy().to_string())
    } else {
        Err(format!("Could not resolve path: {}", file_path))
    }
}

#[tauri::command]
fn native_audio_pause(state: tauri::State<NativeAudioPlayerState>) -> Result<(), String> {
    state.send_cmd(AudioCommand::Pause)
}

#[tauri::command]
fn native_audio_resume(state: tauri::State<NativeAudioPlayerState>) -> Result<(), String> {
    state.send_cmd(AudioCommand::Resume)
}

#[tauri::command]
fn native_audio_seek(
    state: tauri::State<NativeAudioPlayerState>,
    position_secs: f64,
) -> Result<(), String> {
    state.send_cmd(AudioCommand::Seek { pos_secs: position_secs })
}

#[tauri::command]
fn native_audio_set_volume(
    state: tauri::State<NativeAudioPlayerState>,
    volume: f32,
) -> Result<(), String> {
    state.send_cmd(AudioCommand::SetVolume { volume })
}

#[tauri::command]
fn native_audio_stop(state: tauri::State<NativeAudioPlayerState>) -> Result<(), String> {
    state.send_cmd(AudioCommand::Stop)
}

#[tauri::command]
fn native_audio_get_status(
    state: tauri::State<NativeAudioPlayerState>,
) -> Result<NativeAudioStatus, String> {
    Ok(state.get_status())
}

#[tauri::command]
fn list_audio_output_devices(
    state: tauri::State<NativeAudioPlayerState>,
) -> Result<Vec<AudioOutputDeviceInfo>, String> {
    let active_name = state.get_status().active_device_name;
    Ok(enumerate_cpal_output_devices(active_name.as_deref()))
}

#[tauri::command]
async fn set_audio_output_device(
    state: tauri::State<'_, NativeAudioPlayerState>,
    device_id: String,
) -> Result<(), String> {
    let (reply_tx, reply_rx) = std::sync::mpsc::channel::<Result<(), String>>();
    state.send_cmd(AudioCommand::SetOutputDevice {
        device_id,
        reply: reply_tx,
    })?;
    match reply_rx.recv_timeout(std::time::Duration::from_secs(6)) {
        Ok(result) => result,
        Err(_) => Err("Timed out switching audio output device".to_string()),
    }
}

#[tauri::command]
fn set_playback_behavior_config(
    state: tauri::State<NativeAudioPlayerState>,
    config: PlaybackBehaviorConfig,
) -> Result<(), String> {
    if let Some(close_to_tray) = config.close_to_tray {
        state.set_close_to_tray(close_to_tray);
    }
    if let Some(pause_on_disconnect) = config.pause_on_output_disconnect {
        state.set_pause_on_output_disconnect(pause_on_disconnect);
    }
    if let Some(device_id) = config.audio_output_device_id {
        let (reply_tx, _) = std::sync::mpsc::channel::<Result<(), String>>();
        let _ = state.send_cmd(AudioCommand::SetOutputDevice {
            device_id,
            reply: reply_tx,
        });
    }
    Ok(())
}

fn main() {
    #[cfg(target_os = "windows")]
    {
        if std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_err() {
            std::env::set_var(
                "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
                "--disable-service-workers --disable-background-networking --disable-features=TranslateUI --enable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling --renderer-process-limit=1 --disable-breakpad --disable-component-update",
            );
        }
    }

    #[cfg(target_os = "linux")]
    {
        // Smooth WebKitGTK rendering under Wayland and X11 on Arch Linux & CachyOS (Intel/AMD/Nvidia)
        if std::env::var("GDK_BACKEND").is_err() {
            std::env::set_var("GDK_BACKEND", "wayland,x11");
        }
        if std::env::var("WEBKIT_FORCE_COMPOSITING_MODE").is_err() {
            std::env::set_var("WEBKIT_FORCE_COMPOSITING_MODE", "1");
        }
        if std::env::var("WEBKIT_DISABLE_COMPOSITING_MODE").is_err() {
            std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "0");
        }
        if std::env::var("WEBKIT_DISABLE_DMABUF_RENDERER").is_err() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "0");
        }
        if std::env::var("WEBKIT_USE_POLICY_CACHE").is_err() {
            std::env::set_var("WEBKIT_USE_POLICY_CACHE", "1");
        }
        if std::env::var("LIBVA_DRIVER_NAME").is_err() {
            std::env::set_var("LIBVA_DRIVER_NAME", "iHD");
        }
    }

    let audio_player_state = NativeAudioPlayerState::new();
    let os_media_state = OsMediaControlsState::empty();
    let prev_minimized = Arc::new(AtomicBool::new(false));
    let prev_focused = Arc::new(AtomicBool::new(true));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            show_and_focus_main_window(app);
            let _ = app.emit(
                "single-instance",
                serde_json::json!({
                    "args": args,
                    "cwd": cwd
                }),
            );
        }))
        .manage(audio_player_state)
        .manage(os_media_state)
        .setup(|app| {
            app.state::<NativeAudioPlayerState>()
                .attach_app_handle(app.handle().clone());

            // Initialize OS-level media transport controls (headphone buttons, Bluetooth AVRCP, media keys, lockscreen)
            {
                let media_app_handle = app.handle().clone();
                #[cfg(target_os = "windows")]
                let hwnd: Option<*mut std::ffi::c_void> = app
                    .get_webview_window("main")
                    .and_then(|win| {
                        use raw_window_handle::{HasWindowHandle, RawWindowHandle};
                        win.window_handle().ok().and_then(|h| match h.as_raw() {
                            RawWindowHandle::Win32(w) => Some(w.hwnd.get() as *mut std::ffi::c_void),
                            _ => None,
                        })
                    });
                #[cfg(not(target_os = "windows"))]
                let hwnd: Option<*mut std::ffi::c_void> = None;

                let config = souvlaki::PlatformConfig {
                    dbus_name: "com.bajaateraho.player",
                    display_name: "Bajaate Raho",
                    hwnd,
                };
                if let Ok(mut controls) = souvlaki::MediaControls::new(config) {
                    let attach_ok = controls.attach(move |event: souvlaki::MediaControlEvent| {
                        use souvlaki::{MediaControlEvent, SeekDirection};
                        let native_state = media_app_handle.state::<NativeAudioPlayerState>();
                        let native_active = native_state.get_status().is_active;

                        match event {
                            MediaControlEvent::Play => {
                                if native_active {
                                    let _ = native_state.send_cmd(AudioCommand::Resume);
                                }
                                let _ = media_app_handle.emit(
                                    "native-media-action",
                                    serde_json::json!({ "action": "play" }),
                                );
                            }
                            MediaControlEvent::Pause => {
                                if native_active {
                                    let _ = native_state.send_cmd(AudioCommand::Pause);
                                }
                                let _ = media_app_handle.emit(
                                    "native-media-action",
                                    serde_json::json!({ "action": "pause" }),
                                );
                            }
                            MediaControlEvent::Toggle => {
                                if native_active {
                                    let _ = native_state.send_cmd(AudioCommand::TogglePause);
                                }
                                let _ = media_app_handle.emit(
                                    "native-media-action",
                                    serde_json::json!({ "action": "toggle" }),
                                );
                            }
                            MediaControlEvent::Next => {
                                let _ = media_app_handle.emit(
                                    "native-media-action",
                                    serde_json::json!({ "action": "next" }),
                                );
                            }
                            MediaControlEvent::Previous => {
                                let _ = media_app_handle.emit(
                                    "native-media-action",
                                    serde_json::json!({ "action": "prev" }),
                                );
                            }
                            MediaControlEvent::Stop => {
                                if native_active {
                                    let _ = native_state.send_cmd(AudioCommand::Pause);
                                }
                                let _ = media_app_handle.emit(
                                    "native-media-action",
                                    serde_json::json!({ "action": "stop" }),
                                );
                            }
                            MediaControlEvent::SetPosition(pos) => {
                                let secs = pos.0.as_secs_f64();
                                if native_active && secs.is_finite() {
                                    let _ = native_state.send_cmd(AudioCommand::Seek { pos_secs: secs });
                                }
                                let _ = media_app_handle.emit(
                                    "native-media-action",
                                    serde_json::json!({ "action": "seek-to", "positionSecs": secs }),
                                );
                            }
                            MediaControlEvent::Seek(dir) => {
                                let delta = match dir {
                                    SeekDirection::Forward => 10.0,
                                    SeekDirection::Backward => -10.0,
                                };
                                let _ = media_app_handle.emit(
                                    "native-media-action",
                                    serde_json::json!({ "action": "seek-by", "deltaSecs": delta }),
                                );
                            }
                            MediaControlEvent::SeekBy(dir, dur) => {
                                let secs = dur.0.as_secs_f64();
                                let delta = match dir {
                                    SeekDirection::Forward => secs,
                                    SeekDirection::Backward => -secs,
                                };
                                let _ = media_app_handle.emit(
                                    "native-media-action",
                                    serde_json::json!({ "action": "seek-by", "deltaSecs": delta }),
                                );
                            }
                            MediaControlEvent::Raise => {
                                show_and_focus_main_window(&media_app_handle);
                            }
                            MediaControlEvent::Quit => {
                                let _ = native_state.send_cmd(AudioCommand::Stop);
                                media_app_handle.exit(0);
                            }
                            _ => {}
                        }
                    });
                    if attach_ok.is_ok() {
                        app.state::<OsMediaControlsState>().set_controls(controls);
                    }
                }
            }

            let play_pause_item = MenuItemBuilder::with_id("tray-play-pause", "Play / Pause").build(app)?;
            let next_item = MenuItemBuilder::with_id("tray-next", "Next Track").build(app)?;
            let prev_item = MenuItemBuilder::with_id("tray-prev", "Previous Track").build(app)?;
            let show_item = MenuItemBuilder::with_id("tray-show", "Show Bajaate Raho").build(app)?;
            let quit_item = MenuItemBuilder::with_id("tray-quit", "Quit").build(app)?;

            let tray_menu = MenuBuilder::new(app)
                .item(&play_pause_item)
                .item(&next_item)
                .item(&prev_item)
                .separator()
                .item(&show_item)
                .item(&quit_item)
                .build()?;

            let mut tray_builder = TrayIconBuilder::with_id("bajaate-raho-tray")
                .tooltip("Bajaate Raho")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| {
                    match event.id().as_ref() {
                        "tray-play-pause" => {
                            let state = app.state::<NativeAudioPlayerState>();
                            if state.get_status().is_active {
                                let _ = state.send_cmd(AudioCommand::TogglePause);
                            }
                            let _ = app.emit("native-tray-action", "play-pause");
                        }
                        "tray-next" => {
                            let _ = app.emit("native-tray-action", "next");
                        }
                        "tray-prev" => {
                            let _ = app.emit("native-tray-action", "prev");
                        }
                        "tray-show" => {
                            show_and_focus_main_window(app);
                        }
                        "tray-quit" => {
                            let _ = app.state::<NativeAudioPlayerState>().send_cmd(AudioCommand::Stop);
                            app.exit(0);
                        }
                        _ => {}
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_and_focus_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let _tray = tray_builder.build(app)?;

            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_http::init())
        .on_window_event(move |window, event| {
            match event {
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    let close_to_tray = window
                        .state::<NativeAudioPlayerState>()
                        .should_close_to_tray();
                    if close_to_tray {
                        api.prevent_close();
                        let _ = window.hide();
                        set_webview_sleep_state(window, true);
                        prev_minimized.store(true, Ordering::Relaxed);
                        prev_focused.store(false, Ordering::Relaxed);
                        let _ = window.emit(
                            "desktop-window-state",
                            serde_json::json!({
                                "isMinimized": true,
                                "isFocused": false,
                                "isHiddenToTray": true
                            }),
                        );
                        trim_process_memory();
                    } else {
                        let _ = window
                            .state::<NativeAudioPlayerState>()
                            .send_cmd(AudioCommand::Stop);
                        window.app_handle().exit(0);
                    }
                }
                tauri::WindowEvent::Focused(focused) => {
                    let is_min = window.is_minimized().unwrap_or(false);
                    let was_min = prev_minimized.swap(is_min, Ordering::Relaxed);
                    let was_foc = prev_focused.swap(*focused, Ordering::Relaxed);
                    if was_min != is_min || was_foc != *focused {
                        let _ = window.emit("desktop-window-state", serde_json::json!({
                            "isMinimized": is_min,
                            "isFocused": *focused,
                            "isHiddenToTray": false
                        }));
                    }
                    if *focused && !is_min {
                        set_webview_sleep_state(window, false);
                    }
                    if !was_min && is_min {
                        set_webview_sleep_state(window, true);
                        trim_process_memory();
                    } else if was_min && !is_min {
                        set_webview_sleep_state(window, false);
                    }
                }
                tauri::WindowEvent::Resized(_) => {
                    let is_min = window.is_minimized().unwrap_or(false);
                    let was_min = prev_minimized.swap(is_min, Ordering::Relaxed);
                    if was_min != is_min {
                        let is_foc = prev_focused.load(Ordering::Relaxed);
                        let _ = window.emit("desktop-window-state", serde_json::json!({
                            "isMinimized": is_min,
                            "isFocused": is_foc,
                            "isHiddenToTray": false
                        }));
                        if !was_min && is_min {
                            set_webview_sleep_state(window, true);
                            trim_process_memory();
                        } else if was_min && !is_min {
                            set_webview_sleep_state(window, false);
                        }
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            scan_local_folder,
            scan_local_folder_progress,
            probe_audio_file,
            diagnose_audio_with_ffprobe,
            repair_audio_with_ffmpeg,
            write_audio_tags,
            rewrite_and_archive_track,
            archive_identical_duplicates,
            list_archived_duplicates,
            restore_archived_duplicate,
            reveal_file,
            trim_memory,
            resolve_audio_path,
            native_audio_play,
            native_audio_pause,
            native_audio_resume,
            native_audio_seek,
            native_audio_set_volume,
            native_audio_stop,
            native_audio_get_status,
            list_audio_output_devices,
            set_audio_output_device,
            set_playback_behavior_config,
            native_media_update_state
        ])
        .run(tauri::generate_context!())
        .expect("error while running Bajaate Raho desktop application");
}

#[cfg(test)]
mod scanner_tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};
    static TEST_ID: AtomicU64 = AtomicU64::new(0);

    struct TestDir(PathBuf);
    impl TestDir {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("bajaate-scan-{}-{}", std::process::id(), TEST_ID.fetch_add(1, Ordering::Relaxed)));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for TestDir { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }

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
        // The explicit archive listing scans the backup directory as its root.
        let archived = scan_local_folder_sync(dir.0.join("duplicates").to_string_lossy().into_owned()).unwrap();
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
        let result = scan_folder_with_progress(dir.0.to_string_lossy().into_owned(), |count, name| events.push((count, name.to_owned()))).unwrap();
        assert_eq!(result.total_scanned, 2);
        assert_eq!(events.last().unwrap().0, 2);
        assert_eq!(result.tracks[0].lrc_lyrics.as_deref(), Some("Plain lyric sheet"));
    }

    #[test]
    fn playlist_encodings_and_failures_are_reported() {
        let dir = TestDir::new();
        let content = "#EXTM3U\nसंगीत.mp3\n";
        let bytes: Vec<u8> = [0xff, 0xfe].into_iter().chain(content.encode_utf16().flat_map(u16::to_le_bytes)).collect();
        std::fs::write(dir.0.join("utf16.m3u"), bytes).unwrap();
        std::fs::write(dir.0.join("broken.m3u"), [0xff, 0xfe, 0x31]).unwrap();
        let result = scan_local_folder_sync(dir.0.to_string_lossy().into_owned()).unwrap();
        assert_eq!(result.playlists.len(), 1);
        assert_eq!(result.playlists[0].content, content);
        assert_eq!(result.warnings.len(), 1);
        assert!(result.warnings[0].contains("Truncated UTF-16"));
    }

    // Explicit read-only check against a user-selected real file. Never repair
    // this path: destructive/converted test cases use temporary copies below.
    #[test]
    fn inspect_real_m4a_when_requested() {
        let Ok(input) = std::env::var("BAJAATE_TEST_M4A") else { return };
        let probe = probe_audio_file_sync(&input);
        assert!(probe.native_decodable, "{:?}", probe.decode_error);
        assert!(probe.duration.unwrap_or(0) > 0);
        assert!(probe.cover_art.as_ref().is_some_and(|p| Path::new(p).is_file()), "Embedded artwork missing");
    }

    #[test]
    fn backup_keeps_every_version_without_overwriting() {
        let dir = TestDir::new();
        let source = dir.0.join("song.mp3");
        std::fs::write(&source, b"first").unwrap();
        backup_existing(&source).unwrap();
        std::fs::write(&source, b"second").unwrap();
        backup_existing(&source).unwrap();
        assert_eq!(std::fs::read(dir.0.join("duplicates/song.mp3.1.bak")).unwrap(), b"first");
        assert_eq!(std::fs::read(dir.0.join("duplicates/song.mp3.2.bak")).unwrap(), b"second");
    }

    #[test]
    fn rewrite_does_not_overwrite_existing_destination() {
        let dir = TestDir::new();
        let nested = dir.0.join("nested");
        std::fs::create_dir_all(&nested).unwrap();
        let source = nested.join("song.mp3");
        let destination = dir.0.join("song.mp3");
        std::fs::write(&source, b"source").unwrap();
        std::fs::write(&destination, b"other").unwrap();
        let payload = RewriteAndArchivePayload {
            file_path: source.to_string_lossy().into_owned(), root_folder_path: Some(dir.0.to_string_lossy().into_owned()),
            target_file_name: None, create_sidecar_lrc: None, create_sidecar_cover: None,
            metadata: TagPayload { title: None, artist: None, album: None, year: None, genre: None, bpm: None, musical_key: None, comment: None, lrc_lyrics: None, cover_art_base64: None, cover_art_mime: None },
        };
        assert!(rewrite_and_archive_track(payload).is_err());
        assert_eq!(std::fs::read(source).unwrap(), b"source");
        assert_eq!(std::fs::read(destination).unwrap(), b"other");
    }


    #[test]
    fn tag_write_preserves_original_and_updates_lyrics() {
        let dir = TestDir::new();
        let source = dir.0.join("song.mp3");
        std::fs::write(&source, [0xff, 0xfb, 0, 0]).unwrap();
        let before = std::fs::read(&source).unwrap();
        let payload = TagPayload { title: Some("New title".into()), artist: None, album: None, year: None, genre: None, bpm: None, musical_key: None, comment: None, lrc_lyrics: Some("[00:01.00]Line".into()), cover_art_base64: None, cover_art_mime: None };
        write_audio_tags(source.to_string_lossy().into_owned(), payload).unwrap();
        assert_eq!(id3::Tag::read_from_path(&source).unwrap().title(), Some("New title"));
        assert_eq!(std::fs::read(dir.0.join("duplicates/song.mp3.1.bak")).unwrap(), before);
        assert_eq!(std::fs::read_to_string(dir.0.join("song.lrc")).unwrap(), "[00:01.00]Line");
    }


    #[test]
    fn explicit_duplicate_archive_preserves_a_root_keeper_and_manifest() {
        let dir = TestDir::new();
        let a = dir.0.join("a"); let b = dir.0.join("b");
        std::fs::create_dir_all(&a).unwrap(); std::fs::create_dir_all(&b).unwrap();
        std::fs::write(a.join("song.mp3"), b"same bytes").unwrap();
        std::fs::write(b.join("song.mp3"), b"same bytes").unwrap();
        std::fs::write(dir.0.join("song.mp3"), b"different!").unwrap();
        let result = archive_identical_duplicates_sync(dir.0.to_string_lossy().into_owned()).unwrap();
        assert_eq!(result.archived.len(), 1);
        assert_eq!(result.moved_keepers.len(), 1);
        assert!(result.errors.is_empty());
        assert_eq!(std::fs::read(dir.0.join("song.mp3")).unwrap(), b"different!");
        assert_eq!(std::fs::read(&result.archived[0].kept_path).unwrap(), b"same bytes");
        assert_eq!(std::fs::read(&result.archived[0].archived_path).unwrap(), b"same bytes");
        let manifest = std::fs::read_to_string(result.manifest_path.unwrap()).unwrap();
        assert!(manifest.contains("move_keeper") && manifest.contains("archive_duplicate"));
        assert!(manifest.contains("originalPath"));
    }

    #[test]
    fn duplicate_archive_leaves_sidecar_groups_and_symlinks_alone() {
        let dir = TestDir::new();
        let a = dir.0.join("a"); let b = dir.0.join("b");
        std::fs::create_dir_all(&a).unwrap(); std::fs::create_dir_all(&b).unwrap();
        std::fs::write(a.join("song.mp3"), b"same").unwrap();
        std::fs::write(b.join("song.mp3"), b"same").unwrap();
        std::fs::write(a.join("SONG.LRC"), b"unique lyrics").unwrap();
        #[cfg(unix)] std::os::unix::fs::symlink(a.join("song.mp3"), dir.0.join("link.mp3")).unwrap();
        let result = archive_identical_duplicates_sync(dir.0.to_string_lossy().into_owned()).unwrap();
        assert!(result.archived.is_empty() && result.moved_keepers.is_empty());
        assert!(!result.errors.is_empty());
        assert!(a.join("song.mp3").exists() && b.join("song.mp3").exists() && a.join("SONG.LRC").exists());
    }


    #[test]
    fn repair_real_audio_temp_copies_when_requested() {
        for variable in ["BAJAATE_TEST_M4A", "BAJAATE_TEST_OPUS"] {
            let Ok(input) = std::env::var(variable) else { continue };
            let dir = TestDir::new();
            let path = dir.0.join(Path::new(&input).file_name().unwrap());
            std::fs::copy(&input, &path).unwrap();
            let original_hash = duplicate_hash(&path).unwrap();
            let result = repair_audio_with_ffmpeg_sync(path.to_string_lossy().into_owned()).unwrap();
            assert_eq!(duplicate_hash(&path).unwrap(), original_hash);
            let output = Path::new(&result.output_path);
            assert!(output.is_file());
            let probe = probe_audio_file_sync(&result.output_path);
            assert!(probe.native_decodable, "{:?}", probe.decode_error);
            if variable == "BAJAATE_TEST_M4A" { assert!(probe.cover_art.is_some(), "Conversion lost embedded art"); }
            assert_eq!(ffprobe_audio(output).unwrap().audio_codec.as_deref(), Some("flac"));
            assert_ne!(result.source_path, result.output_path);
        }
    }

    #[cfg(unix)]
    #[test]
    fn media_process_drains_output_and_times_out() {
        let mut cmd = std::process::Command::new("sh");
        cmd.args(["-c", "while :; do printf 12345678901234567890; done"]);
        assert!(run_media_process(&mut cmd, std::time::Duration::from_millis(250)).unwrap_err().contains("timed out"));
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
        let first = dir.0.join("a"); let second = dir.0.join("b");
        for mount in [&first, &second] { std::fs::create_dir_all(mount.join("Music")).unwrap(); }
        std::fs::write(first.join("Music/song.mp3"), b"one").unwrap();
        let mounts = [first.clone(), second.clone()];
        assert_eq!(local_paths::unique_match(&mounts, "music/song.mp3", Path::is_file), Some(first.join("Music/song.mp3")));
        std::fs::write(second.join("Music/song.mp3"), b"two").unwrap();
        assert!(local_paths::unique_match(&mounts, "music/song.mp3", Path::is_file).is_none());
    }

    #[test]
    fn tag_write_rejects_consumed_payload_and_wrong_container() {
        let dir = TestDir::new();
        for (name, bytes) in [
            ("bad.mp3", vec![b'I', b'D', b'3', 3, 0, 0, 0, 0, 0, 8, 0xff, 0xfb, 0x90, 0, 1, 2, 3, 4]),
            ("wrong.mp3", b"fLaCnot-an-mp3".to_vec()),
        ] {
            let path = dir.0.join(name);
            std::fs::write(&path, &bytes).unwrap();
            let metadata = TagPayload { title: Some("New".into()), artist: None, album: None, year: None, genre: None, bpm: None, musical_key: None, comment: None, lrc_lyrics: None, cover_art_base64: None, cover_art_mime: None };
            assert!(write_audio_tags(path.to_string_lossy().into_owned(), metadata).is_err());
            assert_eq!(std::fs::read(path).unwrap(), bytes);
        }
    }

}
