// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::Engine;
use id3::TagLike;
use serde::{Deserialize, Serialize};
use std::path::Path;
use walkdir::WalkDir;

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

fn find_sidecar_artwork(audio_path: &Path) -> Option<String> {
    let extensions = ["jpg", "jpeg", "png", "webp"];
    // 1. Same stem: e.g. Song.jpg next to Song.mp3
    for ext in &extensions {
        let cand = audio_path.with_extension(ext);
        if cand.is_file() {
            if let Ok(bytes) = std::fs::read(&cand) {
                if bytes.len() > 100 {
                    let mime = match *ext {
                        "png" => "image/png",
                        "webp" => "image/webp",
                        _ => "image/jpeg",
                    };
                    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
                    return Some(format!("data:{};base64,{}", mime, b64));
                }
            }
        }
    }
    // 2. Folder-level artwork
    if let Some(parent) = audio_path.parent() {
        let folder_names = ["cover", "folder", "album", "front"];
        for name in &folder_names {
            for ext in &extensions {
                let cand = parent.join(format!("{}.{}", name, ext));
                if cand.is_file() {
                    if let Ok(bytes) = std::fs::read(&cand) {
                        if bytes.len() > 100 {
                            let mime = match *ext {
                                "png" => "image/png",
                                "webp" => "image/webp",
                                _ => "image/jpeg",
                            };
                            let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
                            return Some(format!("data:{};base64,{}", mime, b64));
                        }
                    }
                }
            }
        }
    }
    None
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

                            // Extract embedded cover art
                            if let Some(pic) = tag.pictures().next() {
                                let b64 = base64::engine::general_purpose::STANDARD.encode(&pic.data);
                                cover_art = Some(format!("data:{};base64,{}", pic.mime_type, b64));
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
                                let b64 = base64::engine::general_purpose::STANDARD.encode(&pic.data);
                                cover_art = Some(format!("data:{};base64,{}", pic.mime_type, b64));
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

fn main() {
    #[cfg(target_os = "windows")]
    {
        if std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_err() {
            std::env::set_var(
                "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
                "--disable-background-networking --disable-features=CalculateNativeWinOcclusion,TranslateUI --enable-features=IntensiveWakeUpThrottling --renderer-process-limit=1 --enable-zero-copy",
            );
        }
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .on_window_event(|window, event| {
            #[cfg(target_os = "windows")]
            {
                let is_min = match event {
                    tauri::WindowEvent::Focused(false) => window.is_minimized().unwrap_or(false),
                    _ => false,
                };
                if is_min {
                    unsafe {
                        let _ = EmptyWorkingSet(GetCurrentProcess());
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            scan_local_folder,
            write_audio_tags,
            reveal_file,
            trim_memory
        ])
        .run(tauri::generate_context!())
        .expect("error while running Bajaate Raho desktop application");
}
