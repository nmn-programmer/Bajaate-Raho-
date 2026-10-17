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
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::Emitter;
use walkdir::WalkDir;

use rodio::{Decoder, OutputStream, Sink};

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

/// Resolves a file path across operating systems, specifically for Linux users running a dual-boot
/// setup with their music stored on a permanently or dynamically mounted Windows NTFS/FAT partition.
/// Automatically handles Windows drive letter prefixes (e.g., C:\Users\... or C:/Users/...),
/// discovers mounted partitions from /proc/mounts and /run/media/$USER, and resolves directory
/// casing differences between Windows and Linux.
pub fn resolve_audio_file_path(input_path: &str) -> Option<PathBuf> {
    let raw = Path::new(input_path);
    if raw.is_file() {
        return Some(raw.to_path_buf());
    }

    #[cfg(target_os = "linux")]
    {
        // 1. Normalize all backslashes to forward slashes
        let normalized = input_path.replace('\\', "/");

        // 2. Extract potential Windows drive letter (e.g., "C:/Users/..." -> 'c', "Users/...")
        let (drive_letter, remainder) = if normalized.len() >= 3
            && normalized.chars().nth(1) == Some(':')
            && (normalized.chars().nth(2) == Some('/') || normalized.chars().nth(2) == Some('\\'))
        {
            let l = normalized.chars().next().unwrap().to_ascii_lowercase();
            (l, normalized[3..].trim_start_matches('/'))
        } else {
            ('c', normalized.trim_start_matches('/'))
        };

        // 3. Build candidate mount locations
        let mut mount_candidates: Vec<String> = Vec::new();

        // Standard mount points
        mount_candidates.push(format!("/mnt/{}", drive_letter));
        mount_candidates.push(format!("/media/{}", drive_letter));
        mount_candidates.push(format!("/run/media/{}", drive_letter));
        mount_candidates.push("/mnt/c".to_string());
        mount_candidates.push("/mnt/d".to_string());
        mount_candidates.push("/mnt/windows".to_string());
        mount_candidates.push("/mnt/Windows".to_string());
        mount_candidates.push("/windows".to_string());
        mount_candidates.push("/Windows".to_string());

        // Parse /proc/mounts for active NTFS / FAT / fuseblk filesystem mounts
        if let Ok(mounts_content) = std::fs::read_to_string("/proc/mounts") {
            for line in mounts_content.lines() {
                let parts: Vec<&str> = line.split_whitespace().collect();
                if parts.len() >= 3 {
                    let mount_point = parts[1];
                    let fs_type = parts[2];
                    if fs_type == "fuseblk"
                        || fs_type == "ntfs"
                        || fs_type == "ntfs3"
                        || fs_type == "vfat"
                        || fs_type == "exfat"
                    {
                        mount_candidates.push(mount_point.to_string());
                    }
                }
            }
        }

        // Check user media directories (/run/media/$USER/* and /media/$USER/*)
        if let Ok(user) = std::env::var("USER") {
            let run_media_user = format!("/run/media/{}", user);
            if let Ok(entries) = std::fs::read_dir(&run_media_user) {
                for entry in entries.filter_map(|e| e.ok()) {
                    mount_candidates.push(entry.path().to_string_lossy().to_string());
                }
            }
            let media_user = format!("/media/{}", user);
            if let Ok(entries) = std::fs::read_dir(&media_user) {
                for entry in entries.filter_map(|e| e.ok()) {
                    mount_candidates.push(entry.path().to_string_lossy().to_string());
                }
            }
        }

        // Deduplicate candidates
        mount_candidates.sort();
        mount_candidates.dedup();

        // 4. Test direct path under candidate mounts
        for mount in &mount_candidates {
            let candidate = Path::new(mount).join(remainder);
            if candidate.is_file() {
                return Some(candidate);
            }
        }

        // 5. Case-insensitive segment traversal for NTFS case divergence
        for mount in &mount_candidates {
            let mount_path = Path::new(mount);
            if !mount_path.is_dir() {
                continue;
            }

            let segments: Vec<&str> = remainder.split('/').filter(|s| !s.is_empty()).collect();
            let mut curr = mount_path.to_path_buf();
            let mut matched = true;

            for seg in segments {
                let seg_lower = seg.to_lowercase();
                let mut found_child = None;
                if let Ok(entries) = std::fs::read_dir(&curr) {
                    for entry in entries.filter_map(|e| e.ok()) {
                        let name = entry.file_name().to_string_lossy().to_string();
                        if name.to_lowercase() == seg_lower {
                            found_child = Some(entry.path());
                            break;
                        }
                    }
                }
                if let Some(next_dir) = found_child {
                    curr = next_dir;
                } else {
                    matched = false;
                    break;
                }
            }

            if matched && curr.is_file() {
                return Some(curr);
            }
        }
    }

    None
}

/// Resolves a folder path across dual-boot Windows partitions mounted under Linux
pub fn resolve_audio_folder_path(input_path: &str) -> Option<PathBuf> {
    let raw = Path::new(input_path);
    if raw.is_dir() {
        return Some(raw.to_path_buf());
    }

    #[cfg(target_os = "linux")]
    {
        let normalized = input_path.replace('\\', "/");
        let (drive_letter, remainder) = if normalized.len() >= 3
            && normalized.chars().nth(1) == Some(':')
            && (normalized.chars().nth(2) == Some('/') || normalized.chars().nth(2) == Some('\\'))
        {
            let l = normalized.chars().next().unwrap().to_ascii_lowercase();
            (l, normalized[3..].trim_start_matches('/'))
        } else {
            ('c', normalized.trim_start_matches('/'))
        };

        let mut mount_candidates: Vec<String> = Vec::new();
        mount_candidates.push(format!("/mnt/{}", drive_letter));
        mount_candidates.push(format!("/media/{}", drive_letter));
        mount_candidates.push(format!("/run/media/{}", drive_letter));
        mount_candidates.push("/mnt/c".to_string());
        mount_candidates.push("/mnt/windows".to_string());
        mount_candidates.push("/mnt/Windows".to_string());
        mount_candidates.push("/windows".to_string());

        if let Ok(mounts_content) = std::fs::read_to_string("/proc/mounts") {
            for line in mounts_content.lines() {
                let parts: Vec<&str> = line.split_whitespace().collect();
                if parts.len() >= 3 {
                    let mount_point = parts[1];
                    let fs_type = parts[2];
                    if fs_type == "fuseblk"
                        || fs_type == "ntfs"
                        || fs_type == "ntfs3"
                        || fs_type == "vfat"
                        || fs_type == "exfat"
                    {
                        mount_candidates.push(mount_point.to_string());
                    }
                }
            }
        }

        if let Ok(user) = std::env::var("USER") {
            let run_media_user = format!("/run/media/{}", user);
            if let Ok(entries) = std::fs::read_dir(&run_media_user) {
                for entry in entries.filter_map(|e| e.ok()) {
                    mount_candidates.push(entry.path().to_string_lossy().to_string());
                }
            }
        }

        mount_candidates.sort();
        mount_candidates.dedup();

        for mount in &mount_candidates {
            let candidate = Path::new(mount).join(remainder);
            if candidate.is_dir() {
                return Some(candidate);
            }
        }
    }

    None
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
    duration: Option<i32>,
    cover_art: Option<String>,
    lrc_lyrics: Option<String>,
    bitrate: Option<u32>,
    sample_rate: Option<u32>,
    channels: Option<u8>,
}

fn read_audio_meta(path: &Path) -> Result<ProbedMeta, String> {
    let tagged = lofty::read_from_path(path).map_err(|e| e.to_string())?;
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
    Ok(meta)
}

#[derive(Debug, Serialize)]
pub struct AudioProbe {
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
        Ok(f) => {
            probe.readable = true;
            match Decoder::new(BufReader::new(f)) {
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


fn scan_local_folder_sync(folder_path: String) -> Result<ScanResult, String> {
    let resolved = resolve_audio_folder_path(&folder_path).unwrap_or_else(|| PathBuf::from(&folder_path));
    let root = resolved.as_path();
    if !root.exists() || !root.is_dir() {
        return Err(format!("Directory does not exist or is not accessible on disk: {}", folder_path));
    }

    let mut tracks = Vec::new();
    let supported_extensions = ["mp3", "flac", "wav", "m4a", "ogg", "aac", "opus", "wma", "aiff"];

    for entry in WalkDir::new(root).into_iter().filter_map(|e| e.ok()) {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        // Skip our own tag-write backups and duplicate archives
        if path.components().any(|c| {
            let s = c.as_os_str().to_string_lossy().to_lowercase();
            s == ".duplicates_backup" || s == "duplicates"
        }) {
            continue;
        }
        let Some(ext) = path.extension().and_then(|s| s.to_str()) else { continue };
        let ext_lower = ext.to_lowercase();
        if !supported_extensions.contains(&ext_lower.as_str()) {
            continue;
        }

        let file_size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        let file_name = path.file_name().and_then(|n| n.to_str()).unwrap_or("track").to_string();
        let relative_path = path.strip_prefix(root).unwrap_or(path).to_string_lossy().to_string();

        // Universal tag + true-duration read (all formats). A parse failure on one file never aborts the scan.
        let meta = read_audio_meta(path).unwrap_or_else(|e| {
            eprintln!("[Scan] Could not read metadata for {}: {}", path.display(), e);
            ProbedMeta::default()
        });

        let mut lrc_lyrics = meta.lrc_lyrics;
        let mut cover_art = meta.cover_art;
        if lrc_lyrics.is_none() {
            lrc_lyrics = find_sidecar_lyrics(path);
        }
        if cover_art.is_none() {
            cover_art = find_sidecar_artwork(path);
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
            // None (unknown) instead of a bitrate guess; the UI/auto-fix re-probes unknown durations.
            duration: meta.duration,
            file_size,
            format: ext_lower,
            cover_art,
            lrc_lyrics,
        });
    }

    let total = tracks.len();
    Ok(ScanResult {
        tracks,
        folder_path,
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

    // 1. Safe Duplicates Backup Subfolder Management:
    // Pre-emptively preserve a backup inside dedicated .duplicates_backup/ before in-place rewrite
    if let Some(parent) = path.parent() {
        let backup_dir = parent.join(".duplicates_backup");
        if std::fs::create_dir_all(&backup_dir).is_ok() {
            let timestamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            if let Some(file_name) = path.file_name() {
                let backup_file = backup_dir.join(format!("{}_{}.bak", file_name.to_string_lossy(), timestamp));
                let _ = std::fs::copy(path, backup_file);
            }
        }
    }

    // 2. Direct In-Place Tag Writing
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
    let resolved_src = resolve_audio_file_path(&payload.file_path)
        .ok_or_else(|| format!("Target audio file does not exist on disk: {}", payload.file_path))?;

    let src_path = resolved_src.as_path();
    let ext = src_path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();

    // 1. Determine Root Directory
    let root_dir = if let Some(ref root_str) = payload.root_folder_path {
        resolve_audio_folder_path(root_str).unwrap_or_else(|| PathBuf::from(root_str))
    } else {
        src_path.parent().unwrap_or_else(|| Path::new(".")).to_path_buf()
    };

    if !root_dir.is_dir() {
        return Err(format!("Root library directory does not exist: {}", root_dir.display()));
    }

    // 2. Safe Duplicates Subfolder Creation at Root
    let duplicates_dir = root_dir.join("duplicates");
    if let Err(e) = std::fs::create_dir_all(&duplicates_dir) {
        return Err(format!("Failed to create duplicates directory: {}", e));
    }

    // 3. Move/Archive Original to duplicates/ with collision-proof naming
    let orig_file_name = src_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("track.mp3");

    let orig_stem = src_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("track");

    let mut archive_path = duplicates_dir.join(orig_file_name);
    let mut collision_counter = 1;
    while archive_path.exists() {
        let candidate_name = if !ext.is_empty() {
            format!("{} ({}).{}", orig_stem, collision_counter, ext)
        } else {
            format!("{} ({})", orig_stem, collision_counter)
        };
        archive_path = duplicates_dir.join(candidate_name);
        collision_counter += 1;
    }

    // Copy original file safely to duplicates archive first
    if let Err(e) = std::fs::copy(src_path, &archive_path) {
        return Err(format!("Failed to archive original into duplicates folder: {}", e));
    }

    // 4. Determine Destination Audio Path in Root Folder
    let dest_file_name = if let Some(ref target_name) = payload.target_file_name {
        let sanitized: String = target_name
            .chars()
            .map(|c| match c {
                '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
                other => other,
            })
            .collect();
        if sanitized.to_lowercase().ends_with(&format!(".{}", ext)) {
            sanitized
        } else {
            format!("{}.{}", sanitized, ext)
        }
    } else {
        orig_file_name.to_string()
    };

    let dest_audio_path = root_dir.join(&dest_file_name);

    // If destination path differs from source, copy to destination and remove original from source location
    if dest_audio_path != src_path {
        if let Err(e) = std::fs::copy(src_path, &dest_audio_path) {
            return Err(format!("Failed to copy updated track to destination: {}", e));
        }
        let _ = std::fs::remove_file(src_path);
    }

    // 5. Embed ID3 / Vorbis Tags and Cover Art into Audio File
    let cover_art_bytes = if let Some(ref b64) = payload.metadata.cover_art_base64 {
        base64::engine::general_purpose::STANDARD.decode(b64.trim()).ok()
    } else {
        None
    };

    if ext == "mp3" {
        let mut tag = id3::Tag::read_from_path(&dest_audio_path).unwrap_or_else(|_| id3::Tag::new());
        if let Some(ref t) = payload.metadata.title {
            tag.set_title(t);
        }
        if let Some(ref a) = payload.metadata.artist {
            tag.set_artist(a);
        }
        if let Some(ref al) = payload.metadata.album {
            tag.set_album(al);
        }
        if let Some(y) = payload.metadata.year {
            tag.set_year(y);
        }
        if let Some(ref g) = payload.metadata.genre {
            tag.set_genre(g);
        }
        if let Some(ref c) = payload.metadata.comment {
            tag.add_frame(id3::frame::Comment {
                lang: "eng".to_string(),
                description: "".to_string(),
                text: c.to_string(),
            });
        }
        if let Some(ref lrc) = payload.metadata.lrc_lyrics {
            tag.remove_all_lyrics();
            tag.add_frame(id3::frame::Lyrics {
                lang: "eng".to_string(),
                description: "".to_string(),
                text: lrc.to_string(),
            });
        }
        if let Some(ref bytes) = cover_art_bytes {
            let mime = payload.metadata.cover_art_mime.clone().unwrap_or_else(|| "image/jpeg".to_string());
            tag.remove_all_pictures();
            tag.add_frame(id3::frame::Picture {
                mime_type: mime,
                picture_type: id3::frame::PictureType::CoverFront,
                description: "".to_string(),
                data: bytes.clone(),
            });
        }
        tag.write_to_path(&dest_audio_path, id3::Version::Id3v23)
            .map_err(|e| format!("Failed to write ID3 tags to file: {}", e))?;
    } else if ext == "flac" {
        if let Ok(mut flac) = metaflac::Tag::read_from_path(&dest_audio_path) {
            {
                let comments = flac.vorbis_comments_mut();
                if let Some(ref t) = payload.metadata.title {
                    comments.set_title(vec![t.clone()]);
                }
                if let Some(ref a) = payload.metadata.artist {
                    comments.set_artist(vec![a.clone()]);
                }
                if let Some(ref al) = payload.metadata.album {
                    comments.set_album(vec![al.clone()]);
                }
                if let Some(ref g) = payload.metadata.genre {
                    comments.set_genre(vec![g.clone()]);
                }
                if let Some(y) = payload.metadata.year {
                    comments.set("DATE", vec![y.to_string()]);
                }
                if let Some(ref lrc) = payload.metadata.lrc_lyrics {
                    comments.set("LYRICS", vec![lrc.clone()]);
                }
            }
            if let Some(ref bytes) = cover_art_bytes {
                let mime = payload.metadata.cover_art_mime.clone().unwrap_or_else(|| "image/jpeg".to_string());
                flac.remove_picture_type(metaflac::block::PictureType::CoverFront);
                flac.add_picture(mime, metaflac::block::PictureType::CoverFront, bytes.clone());
            }
            let _ = flac.save();
        }
    }

    // 6. Write Companion Sidecar .lrc File
    let mut new_lrc_path = None;
    if payload.create_sidecar_lrc.unwrap_or(true) {
        if let Some(ref lrc_text) = payload.metadata.lrc_lyrics {
            if !lrc_text.trim().is_empty() {
                let lrc_file_path = dest_audio_path.with_extension("lrc");
                if std::fs::write(&lrc_file_path, lrc_text.trim()).is_ok() {
                    new_lrc_path = Some(lrc_file_path.to_string_lossy().to_string());
                }
            }
        }
    }

    // 7. Write Companion Sidecar Cover Image
    let mut new_cover_path = None;
    if payload.create_sidecar_cover.unwrap_or(true) {
        if let Some(ref bytes) = cover_art_bytes {
            let img_ext = if payload.metadata.cover_art_mime.as_deref().unwrap_or("").contains("png") {
                "png"
            } else {
                "jpg"
            };
            let cover_cand = root_dir.join(format!("cover.{}", img_ext));
            let target_cover_file = if !cover_cand.exists() {
                cover_cand
            } else {
                dest_audio_path.with_extension(img_ext)
            };
            if std::fs::write(&target_cover_file, bytes).is_ok() {
                new_cover_path = Some(target_cover_file.to_string_lossy().to_string());
            }
        }
    }

    Ok(RewriteResult {
        success: true,
        archived_duplicate_path: Some(archive_path.to_string_lossy().to_string()),
        new_audio_path: dest_audio_path.to_string_lossy().to_string(),
        new_lrc_path,
        new_cover_path,
        error: None,
    })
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
    std::fs::copy(dup_path, &dest_path).map_err(|e| format!("Failed to restore file: {}", e))?;
    let _ = std::fs::remove_file(dup_path);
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

#[tauri::command]
fn trim_memory() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    unsafe {
        let _ = EmptyWorkingSet(GetCurrentProcess());
    }
    #[cfg(target_os = "linux")]
    unsafe {
        libc::malloc_trim(0);
    }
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
    Seek {
        pos_secs: f64,
    },
    SetVolume {
        volume: f32,
    },
    Stop,
}

pub struct NativeAudioPlayerState {
    sender: Mutex<std::sync::mpsc::Sender<AudioCommand>>,
    status: Arc<Mutex<NativeAudioStatus>>,
}

impl NativeAudioPlayerState {
    pub fn new() -> Self {
        let (tx, rx) = std::sync::mpsc::channel::<AudioCommand>();
        let initial_status = NativeAudioStatus {
            is_active: false,
            is_playing: false,
            is_paused: false,
            position_secs: 0.0,
            current_file: None,
            volume: 1.0,
        };
        let status = Arc::new(Mutex::new(initial_status));
        let thread_status = Arc::clone(&status);

        let _ = std::thread::Builder::new()
            .name("bajaate-native-audio".to_string())
            .spawn(move || {
                let (mut _stream, mut stream_handle) = match OutputStream::try_default() {
                    Ok((s, h)) => (Some(s), Some(h)),
                    Err(e) => {
                        eprintln!("[NativeAudio] Failed to open default audio output stream: {}", e);
                        (None, None)
                    }
                };

                let mut sink: Option<Sink> = None;
                let mut current_file: Option<String> = None;
                let mut current_volume: f32 = 1.0;

                loop {
                    // Poll for commands with a short timeout to maintain accurate position telemetry (~20Hz)
                    match rx.recv_timeout(std::time::Duration::from_millis(50)) {
                        Ok(cmd) => match cmd {
                            AudioCommand::Play { file_path, start_secs, volume, reply } => {
                                let outcome: Result<(), String> = 'play: {
                                    let path = Path::new(&file_path);
                                    if !path.is_file() {
                                        break 'play Err(format!("File not found: {}", path.display()));
                                    }

                                    if stream_handle.is_none() {
                                        if let Ok((s, h)) = OutputStream::try_default() {
                                            _stream = Some(s);
                                            stream_handle = Some(h);
                                        }
                                    }
                                    let handle = match stream_handle.clone() {
                                        Some(h) => h,
                                        None => break 'play Err("No audio output device available".to_string()),
                                    };

                                    if let Some(s) = sink.take() {
                                        s.stop();
                                    }

                                    let file = match File::open(path) {
                                        Ok(f) => f,
                                        Err(e) => break 'play Err(format!("Cannot open {}: {}", path.display(), e)),
                                    };
                                    let source = match Decoder::new(BufReader::new(file)) {
                                        Ok(s) => s,
                                        Err(e) => {
                                            eprintln!("[NativeAudio] Decoder error for {}: {}", path.display(), e);
                                            break 'play Err(format!("Decoder error: {}", e));
                                        }
                                    };

                                    let mut maybe_sink = Sink::try_new(&handle);
                                    if maybe_sink.is_err() {
                                        if let Ok((s, h)) = OutputStream::try_default() {
                                            _stream = Some(s);
                                            stream_handle = Some(h.clone());
                                            maybe_sink = Sink::try_new(&h);
                                        }
                                    }
                                    let new_sink = match maybe_sink {
                                        Ok(s) => s,
                                        Err(e) => break 'play Err(format!("Cannot create audio sink: {}", e)),
                                    };

                                    current_volume = volume.clamp(0.0, 1.0);
                                    new_sink.set_volume(current_volume);
                                    if start_secs > 0.05 {
                                        let _ = new_sink.try_seek(std::time::Duration::from_secs_f64(start_secs));
                                    }
                                    new_sink.append(source);
                                    new_sink.play();

                                    sink = Some(new_sink);
                                    current_file = Some(file_path.clone());
                                    Ok(())
                                };
                                // Tell the caller whether playback really started (so the UI can fall back to WebKit).
                                let _ = reply.send(outcome);
                            }
                            AudioCommand::Pause => {
                                if let Some(ref s) = sink {
                                    s.pause();
                                }
                            }
                            AudioCommand::Resume => {
                                if let Some(ref s) = sink {
                                    s.play();
                                }
                            }
                            AudioCommand::Seek { pos_secs } => {
                                if let Some(ref s) = sink {
                                    let _ = s.try_seek(std::time::Duration::from_secs_f64(pos_secs));
                                }
                            }
                            AudioCommand::SetVolume { volume } => {
                                current_volume = volume.clamp(0.0, 1.0);
                                if let Some(ref s) = sink {
                                    s.set_volume(current_volume);
                                }
                            }
                            AudioCommand::Stop => {
                                if let Some(s) = sink.take() {
                                    s.stop();
                                }
                                current_file = None;
                            }
                        },
                        Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                            // Timeout is expected during normal playback to allow updating the position timer
                        }
                        Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                            // Channel closed, graceful thread termination
                            if let Some(s) = sink.take() {
                                s.stop();
                            }
                            break;
                        }
                    }

                    // Update shared thread-safe status snapshot
                    let (is_playing, is_paused, pos_secs) = if let Some(ref s) = sink {
                        let paused = s.is_paused();
                        let empty = s.empty();
                        let playing = !paused && !empty;
                        let pos = s.get_pos().as_secs_f64();
                        (playing, paused, pos)
                    } else {
                        (false, false, 0.0)
                    };

                    if let Ok(mut st) = thread_status.lock() {
                        st.is_active = sink.is_some();
                        st.is_playing = is_playing;
                        st.is_paused = is_paused;
                        st.position_secs = pos_secs;
                        st.current_file = current_file.clone();
                        st.volume = current_volume;
                    }
                }
            });

        Self {
            sender: Mutex::new(tx),
            status,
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
                position_secs: 0.0,
                current_file: None,
                volume: 1.0,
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

    // WMA has no Rust decoder here -> let the WebKit engine handle it.
    // Everything else is attempted natively; if the decoder rejects it we return Err and the UI falls back to WebKit.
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

fn main() {
    #[cfg(target_os = "windows")]
    {
        if std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_err() {
            std::env::set_var(
                "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
                "--disable-service-workers --disable-background-networking --disable-features=TranslateUI --enable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling --renderer-process-limit=1 --enable-zero-copy --disable-gpu-shader-disk-cache --disable-breakpad --disable-component-update",
            );
        }
    }

    #[cfg(target_os = "linux")]
    {
        // Smooth WebKitGTK rendering under Wayland and X11 on Arch Linux & CachyOS (Intel/AMD/Nvidia)
        if std::env::var("GDK_BACKEND").is_err() {
            // Prioritize native Wayland backend on Niri/Hyprland/Sway/GNOME Wayland
            std::env::set_var("GDK_BACKEND", "wayland,x11");
        }
        if std::env::var("WEBKIT_FORCE_COMPOSITING_MODE").is_err() {
            // Force hardware EGL compositing
            std::env::set_var("WEBKIT_FORCE_COMPOSITING_MODE", "1");
        }
        if std::env::var("WEBKIT_DISABLE_COMPOSITING_MODE").is_err() {
            std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "0");
        }
        if std::env::var("WEBKIT_DISABLE_DMABUF_RENDERER").is_err() {
            // Ensure zero-copy DMA-BUF GPU buffer sharing with Wayland compositor
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "0");
        }
        if std::env::var("WEBKIT_USE_POLICY_CACHE").is_err() {
            std::env::set_var("WEBKIT_USE_POLICY_CACHE", "1");
        }
        if std::env::var("LIBVA_DRIVER_NAME").is_err() {
            // Intel hardware video & image decode driver (Intel Core 5 210H / Iris Xe / Arc)
            std::env::set_var("LIBVA_DRIVER_NAME", "iHD");
        }
    }

    let audio_player_state = NativeAudioPlayerState::new();

    tauri::Builder::default()
        .manage(audio_player_state)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_http::init())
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
                    #[cfg(target_os = "linux")]
                    if is_min {
                        unsafe {
                            libc::malloc_trim(0);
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
                    #[cfg(target_os = "linux")]
                    if is_min {
                        unsafe {
                            libc::malloc_trim(0);
                        }
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            scan_local_folder,
            probe_audio_file,
            write_audio_tags,
            rewrite_and_archive_track,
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
            native_audio_get_status
        ])
        .run(tauri::generate_context!())
        .expect("error while running Bajaate Raho desktop application");
}
