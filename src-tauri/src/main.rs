// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::Engine;
use id3::TagLike;
use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::fs::File;
use std::hash::{Hash, Hasher};
use std::io::BufReader;
use std::path::Path;
use std::sync::{Arc, Mutex};
use tauri::Emitter;
use walkdir::WalkDir;

use rodio::{Decoder, OutputStream, OutputStreamHandle, Sink};

#[cfg(target_os = "windows")]
use windows::Win32::System::ProcessStatus::EmptyWorkingSet;
#[cfg(target_os = "windows")]
use windows::Win32::System::Threading::GetCurrentProcess;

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
    pub tracks: Vec<ScannedNativeTrack>,
    #[serde(rename = "folderPath")]
    pub folder_path: String,
    #[serde(rename = "totalScanned")]
    pub total_scanned: usize,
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
    #[serde(rename = "positionSecs")]
    pub position_secs: f64,
    #[serde(rename = "currentFile")]
    pub current_file: Option<String>,
    pub volume: f32,
}

fn find_sidecar_lyrics(audio_path: &Path) -> Option<String> {
    let lrc_path = audio_path.with_extension("lrc");
    if lrc_path.is_file() {
        if let Ok(content) = std::fs::read_to_string(&lrc_path) {
            let trimmed = content.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    None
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

/// Helper to cache sidecar image files persistently
fn cache_sidecar_file(src_path: &Path) -> Option<String> {
    let mut hasher = DefaultHasher::new();
    src_path.hash(&mut hasher);
    let hash = hasher.finish();
    let ext = src_path.extension().and_then(|s| s.to_str()).unwrap_or("jpg");
    let cache_dir = get_covers_cache_dir();
    let target = cache_dir.join(format!("{:016x}.{}", hash, ext));
    if !target.exists() {
        if std::fs::copy(src_path, &target).is_err() {
            return None;
        }
    }
    Some(target.to_string_lossy().to_string())
}

/// Zero-Memory Sidecar Artwork Discovery
/// Returns a persistent disk-referenced file path so the browser can stream it via asset:// without Base64 overhead.
fn find_sidecar_artwork(audio_path: &Path) -> Option<String> {
    let extensions = ["jpg", "jpeg", "png", "webp"];
    // 1. Same stem: e.g. Song.jpg next to Song.mp3
    for ext in &extensions {
        let cand = audio_path.with_extension(ext);
        if cand.is_file() {
            return cache_sidecar_file(&cand).or_else(|| Some(cand.to_string_lossy().to_string()));
        }
    }
    // 2. Folder-level artwork (cover.jpg, folder.jpg, album.jpg, etc.)
    if let Some(parent) = audio_path.parent() {
        let folder_names = ["cover", "folder", "album", "front"];
        for name in &folder_names {
            for ext in &extensions {
                let cand = parent.join(format!("{}.{}", name, ext));
                if cand.is_file() {
                    return cache_sidecar_file(&cand).or_else(|| Some(cand.to_string_lossy().to_string()));
                }
            }
        }
    }
    None
}

/// Zero-Memory Embedded Artwork Caching
/// Writes extracted ID3/FLAC picture bytes directly to disk in the persistent cache directory,
/// returning the file path so no heavy Base64 strings are serialized over IPC.
fn cache_embedded_artwork(track_path: &Path, mime_type: &str, data: &[u8]) -> Option<String> {
    if data.len() < 100 {
        return None;
    }
    let mut hasher = DefaultHasher::new();
    track_path.hash(&mut hasher);
    let hash = hasher.finish();
    let ext = if mime_type.to_lowercase().contains("png") { "png" } else { "jpg" };
    let cache_dir = get_covers_cache_dir();
    let target_file = cache_dir.join(format!("{:016x}.{}", hash, ext));
    if !target_file.exists() {
        if std::fs::write(&target_file, data).is_err() {
            return None;
        }
    }
    Some(target_file.to_string_lossy().to_string())
}

#[tauri::command]
fn scan_local_folder(folder_path: String) -> Result<ScanResult, String> {
    let root = Path::new(&folder_path);
    if !root.exists() || !root.is_dir() {
        return Err("Directory does not exist or is not accessible".to_string());
    }

    let mut tracks = Vec::new();
    let supported_extensions = ["mp3", "flac", "wav", "m4a", "ogg", "aac", "opus", "wma", "aiff"];

    for entry in WalkDir::new(root).into_iter().filter_map(|e| e.ok()) {
        let path = entry.path();
        if path.is_file() {
            if let Some(ext) = path.extension().and_then(|s| s.to_str()) {
                let ext_lower = ext.to_lowercase();
                if supported_extensions.contains(&ext_lower.as_str()) {
                    let file_size = entry.metadata().map(|m| m.len()).unwrap_or(0);
                    let file_name = path.file_name().and_then(|n| n.to_str()).unwrap_or("track").to_string();
                    let relative_path = path.strip_prefix(root).unwrap_or(path).to_string_lossy().to_string();

                    let mut title = None;
                    let mut artist = None;
                    let mut album = None;
                    let mut year = None;
                    let mut genre = None;
                    let mut duration = None;
                    let mut cover_art = None;
                    let mut lrc_lyrics = None;

                    // Read ID3 tag if mp3
                    if ext_lower == "mp3" {
                        if let Ok(tag) = id3::Tag::read_from_path(path) {
                            title = tag.title().map(|s| s.to_string());
                            artist = tag.artist().map(|s| s.to_string());
                            album = tag.album().map(|s| s.to_string());
                            year = tag.year().map(|y| y as i32);
                            genre = tag.genre().map(|s| s.to_string());
                            duration = tag.duration().map(|d| d as i32);

                            // Extract embedded lyrics
                            if let Some(lyric) = tag.lyrics().next() {
                                let trimmed = lyric.text.trim();
                                if !trimmed.is_empty() {
                                    lrc_lyrics = Some(trimmed.to_string());
                                }
                            }

                            // Extract embedded cover art via zero-memory disk cache
                            if let Some(pic) = tag.pictures().next() {
                                cover_art = cache_embedded_artwork(path, &pic.mime_type, &pic.data);
                            }
                        }
                    } else if ext_lower == "flac" {
                        if let Ok(flac) = metaflac::Tag::read_from_path(path) {
                            if let Some(comments) = flac.vorbis_comments() {
                                title = comments.title().and_then(|v| v.first().cloned());
                                artist = comments.artist().and_then(|v| v.first().cloned());
                                album = comments.album().and_then(|v| v.first().cloned());
                                genre = comments.genre().and_then(|v| v.first().cloned());
                                if let Some(date_val) = comments.get("DATE").and_then(|v| v.first()) {
                                    year = date_val.chars().take(4).collect::<String>().parse::<i32>().ok();
                                }
                                if let Some(lrc_val) = comments.get("LYRICS").or_else(|| comments.get("UNSYNCEDLYRICS")).and_then(|v| v.first()) {
                                    let trimmed = lrc_val.trim();
                                    if !trimmed.is_empty() {
                                        lrc_lyrics = Some(trimmed.to_string());
                                    }
                                }
                            }
                            if let Some(streaminfo) = flac.get_streaminfo() {
                                if streaminfo.sample_rate > 0 {
                                    duration = Some((streaminfo.total_samples / streaminfo.sample_rate as u64) as i32);
                                }
                            }
                            if let Some(pic) = flac.pictures().next() {
                                cover_art = cache_embedded_artwork(path, &pic.mime_type, &pic.data);
                            }
                        }
                    }

                    // Fallbacks for any audio format
                    if lrc_lyrics.is_none() {
                        lrc_lyrics = find_sidecar_lyrics(path);
                    }
                    if cover_art.is_none() {
                        cover_art = find_sidecar_artwork(path);
                    }

                    if duration.is_none() && file_size > 0 {
                        // Native fast estimation: ~192 kbps (24,000 bytes/sec)
                        duration = Some(((file_size as f64) / 24000.0).max(30.0).round() as i32);
                    }

                    tracks.push(ScannedNativeTrack {
                        file_path: path.to_string_lossy().to_string(),
                        file_name,
                        relative_path,
                        title,
                        artist,
                        album,
                        year,
                        genre,
                        duration,
                        file_size,
                        format: ext_lower,
                        cover_art,
                        lrc_lyrics,
                    });
                }
            }
        }
    }

    let total = tracks.len();
    Ok(ScanResult {
        tracks,
        folder_path,
        total_scanned: total,
    })
}

#[tauri::command]
fn write_audio_tags(file_path: String, metadata: TagPayload) -> Result<(), String> {
    let path = Path::new(&file_path);
    if !path.exists() {
        return Err("Target audio file does not exist on disk".to_string());
    }

    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();

    // Decode cover art bytes once if present
    let cover_art_bytes = if let Some(ref b64) = metadata.cover_art_base64 {
        base64::engine::general_purpose::STANDARD.decode(b64.trim()).ok()
    } else {
        None
    };

    // 1. Format-specific tag writing
    if ext == "mp3" {
        let mut tag = id3::Tag::read_from_path(path).unwrap_or_else(|_| id3::Tag::new());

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

        tag.write_to_path(path, id3::Version::Id3v23)
            .map_err(|e| format!("Failed to write ID3 tags to file: {}", e))?;
    } else if ext == "flac" {
        if let Ok(mut flac) = metaflac::Tag::read_from_path(path) {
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
                if let Some(ref lrc) = metadata.lrc_lyrics {
                    comments.set("LYRICS", vec![lrc.clone()]);
                }
            }
            if let Some(ref bytes) = cover_art_bytes {
                let mime = metadata.cover_art_mime.clone().unwrap_or_else(|| "image/jpeg".to_string());
                flac.remove_picture_type(metaflac::block::PictureType::CoverFront);
                flac.add_picture(mime, metaflac::block::PictureType::CoverFront, bytes.clone());
            }
            let _ = flac.save();
        }
    }

    // 2. Universal Disk Sidecar Updates for all formats
    if let Some(ref lrc) = metadata.lrc_lyrics {
        let lrc_path = path.with_extension("lrc");
        let _ = std::fs::write(&lrc_path, lrc);
    }

    if let Some(ref bytes) = cover_art_bytes {
        let is_png = metadata.cover_art_mime.as_deref().map(|m| m.contains("png")).unwrap_or(false);
        let img_ext = if is_png { "png" } else { "jpg" };
        let sidecar_img = path.with_extension(img_ext);
        let _ = std::fs::write(&sidecar_img, bytes);

        if let Some(parent) = path.parent() {
            let folder_cover = parent.join(format!("cover.{}", img_ext));
            if !folder_cover.exists() {
                let _ = std::fs::write(&folder_cover, bytes);
            }
        }
    }

    Ok(())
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

#[tauri::command]
fn trim_memory() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    unsafe {
        let _ = EmptyWorkingSet(GetCurrentProcess());
    }
    Ok(())
}

// =========================================================================
// DECOUPLED NATIVE RUST AUDIO CORE (WASAPI / Symphonia via Rodio)
// Delivers Windows Media Player performance (~1.2% RAM, <0.1% CPU)
// =========================================================================

pub struct NativeAudioPlayer {
    _stream: Option<OutputStream>,
    stream_handle: Option<OutputStreamHandle>,
    sink: Option<Sink>,
    current_file: Option<String>,
    current_volume: f32,
}

impl NativeAudioPlayer {
    pub fn new() -> Self {
        let (stream, stream_handle) = match OutputStream::try_default() {
            Ok((s, h)) => (Some(s), Some(h)),
            Err(e) => {
                eprintln!("[NativeAudio] Failed to open default audio output stream: {}", e);
                (None, None)
            }
        };

        Self {
            _stream: stream,
            stream_handle,
            sink: None,
            current_file: None,
            current_volume: 1.0,
        }
    }

    pub fn play(&mut self, file_path: &str, start_pos_secs: f64, volume: f32) -> Result<(), String> {
        let path = Path::new(file_path);
        if !path.is_file() {
            return Err("Audio file not found on disk".to_string());
        }

        if self.stream_handle.is_none() {
            if let Ok((s, h)) = OutputStream::try_default() {
                self._stream = Some(s);
                self.stream_handle = Some(h);
            } else {
                return Err("Failed to acquire OS audio output device".to_string());
            }
        }

        let handle = self.stream_handle.as_ref().ok_or("No audio output handle available")?;

        if let Some(ref sink) = self.sink {
            sink.stop();
        }

        let file = File::open(path).map_err(|e| format!("Failed to open file: {}", e))?;
        let reader = BufReader::new(file);
        let source = Decoder::new(reader).map_err(|e| format!("Failed to decode audio file: {}", e))?;

        let sink = Sink::try_new(handle).map_err(|e| format!("Failed to create audio sink: {}", e))?;
        
        self.current_volume = volume.clamp(0.0, 1.0);
        sink.set_volume(self.current_volume);

        if start_pos_secs > 0.05 {
            let _ = sink.try_seek(std::time::Duration::from_secs_f64(start_pos_secs));
        }

        sink.append(source);
        sink.play();

        self.sink = Some(sink);
        self.current_file = Some(file_path.to_string());

        Ok(())
    }

    pub fn pause(&self) -> Result<(), String> {
        if let Some(ref sink) = self.sink {
            sink.pause();
            Ok(())
        } else {
            Err("No active audio playback to pause".to_string())
        }
    }

    pub fn resume(&self) -> Result<(), String> {
        if let Some(ref sink) = self.sink {
            sink.play();
            Ok(())
        } else {
            Err("No active audio playback to resume".to_string())
        }
    }

    pub fn seek(&self, pos_secs: f64) -> Result<(), String> {
        if let Some(ref sink) = self.sink {
            sink.try_seek(std::time::Duration::from_secs_f64(pos_secs))
                .map_err(|e| format!("Failed to seek: {}", e))?;
            Ok(())
        } else {
            Err("No active sink to seek".to_string())
        }
    }

    pub fn set_volume(&mut self, volume: f32) -> Result<(), String> {
        self.current_volume = volume.clamp(0.0, 1.0);
        if let Some(ref sink) = self.sink {
            sink.set_volume(self.current_volume);
        }
        Ok(())
    }

    pub fn stop(&mut self) -> Result<(), String> {
        if let Some(sink) = self.sink.take() {
            sink.stop();
        }
        self.current_file = None;
        Ok(())
    }

    pub fn get_status(&self) -> NativeAudioStatus {
        let (is_playing, is_paused, pos_secs) = if let Some(ref sink) = self.sink {
            let paused = sink.is_paused();
            let empty = sink.empty();
            let playing = !paused && !empty;
            let pos = sink.get_pos().as_secs_f64();
            (playing, paused, pos)
        } else {
            (false, false, 0.0)
        };

        NativeAudioStatus {
            is_active: self.sink.is_some(),
            is_playing,
            is_paused,
            position_secs: pos_secs,
            current_file: self.current_file.clone(),
            volume: self.current_volume,
        }
    }
}

#[tauri::command]
fn native_audio_play(
    state: tauri::State<Arc<Mutex<NativeAudioPlayer>>>,
    file_path: String,
    start_secs: Option<f64>,
    volume: Option<f32>,
) -> Result<(), String> {
    let mut player = state.lock().map_err(|_| "Failed to acquire audio lock")?;
    player.play(&file_path, start_secs.unwrap_or(0.0), volume.unwrap_or(1.0))
}

#[tauri::command]
fn native_audio_pause(state: tauri::State<Arc<Mutex<NativeAudioPlayer>>>) -> Result<(), String> {
    let player = state.lock().map_err(|_| "Failed to acquire audio lock")?;
    player.pause()
}

#[tauri::command]
fn native_audio_resume(state: tauri::State<Arc<Mutex<NativeAudioPlayer>>>) -> Result<(), String> {
    let player = state.lock().map_err(|_| "Failed to acquire audio lock")?;
    player.resume()
}

#[tauri::command]
fn native_audio_seek(
    state: tauri::State<Arc<Mutex<NativeAudioPlayer>>>,
    position_secs: f64,
) -> Result<(), String> {
    let player = state.lock().map_err(|_| "Failed to acquire audio lock")?;
    player.seek(position_secs)
}

#[tauri::command]
fn native_audio_set_volume(
    state: tauri::State<Arc<Mutex<NativeAudioPlayer>>>,
    volume: f32,
) -> Result<(), String> {
    let mut player = state.lock().map_err(|_| "Failed to acquire audio lock")?;
    player.set_volume(volume)
}

#[tauri::command]
fn native_audio_stop(state: tauri::State<Arc<Mutex<NativeAudioPlayer>>>) -> Result<(), String> {
    let mut player = state.lock().map_err(|_| "Failed to acquire audio lock")?;
    player.stop()
}

#[tauri::command]
fn native_audio_get_status(
    state: tauri::State<Arc<Mutex<NativeAudioPlayer>>>,
) -> Result<NativeAudioStatus, String> {
    let player = state.lock().map_err(|_| "Failed to acquire audio lock")?;
    Ok(player.get_status())
}

fn main() {
    #[cfg(target_os = "windows")]
    {
        if std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_err() {
            std::env::set_var(
                "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
                "--disable-background-networking --disable-features=TranslateUI --enable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling --renderer-process-limit=1 --enable-zero-copy",
            );
        }
    }

    let audio_player = Arc::new(Mutex::new(NativeAudioPlayer::new()));

    tauri::Builder::default()
        .manage(audio_player)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .on_window_event(|window, event| {
            match event {
                tauri::WindowEvent::Focused(focused) => {
                    let is_min = window.is_minimized().unwrap_or(false);
                    let _ = window.emit("desktop-window-state", serde_json::json!({
                        "isMinimized": is_min,
                        "isFocused": *focused
                    }));
                    #[cfg(target_os = "windows")]
                    if is_min {
                        unsafe {
                            let _ = EmptyWorkingSet(GetCurrentProcess());
                        }
                    }
                }
                tauri::WindowEvent::Resized(_) => {
                    let is_min = window.is_minimized().unwrap_or(false);
                    let _ = window.emit("desktop-window-state", serde_json::json!({
                        "isMinimized": is_min,
                        "isFocused": true
                    }));
                    #[cfg(target_os = "windows")]
                    if is_min {
                        unsafe {
                            let _ = EmptyWorkingSet(GetCurrentProcess());
                        }
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            scan_local_folder,
            write_audio_tags,
            reveal_file,
            trim_memory,
            native_audio_play,
            native_audio_pause,
            native_audio_resume,
            native_audio_seek,
            native_audio_set_volume,
            native_audio_stop,
            native_audio_get_status
        ])
        .run(tauri::generate_context!())
        .expect("error while running Bajaate Raho desktop application");
}
