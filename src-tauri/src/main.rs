// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use id3::TagLike;
use serde::{Deserialize, Serialize};
use std::path::Path;
use walkdir::WalkDir;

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

                    // Read ID3 tag if mp3
                    if ext_lower == "mp3" {
                        if let Ok(tag) = id3::Tag::read_from_path(path) {
                            title = tag.title().map(|s| s.to_string());
                            artist = tag.artist().map(|s| s.to_string());
                            album = tag.album().map(|s| s.to_string());
                            year = tag.year().map(|y| y as i32);
                            genre = tag.genre().map(|s| s.to_string());
                        }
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
                        duration: None,
                        file_size,
                        format: ext_lower,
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
        tag.add_frame(id3::frame::Lyrics {
            lang: "eng".to_string(),
            description: "".to_string(),
            text: lrc.to_string(),
        });
    }

    tag.write_to_path(path, id3::Version::Id3v24)
        .map_err(|e| format!("Failed to write ID3 tags to file: {}", e))?;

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

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            scan_local_folder,
            write_audio_tags,
            reveal_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running Bajaate Raho desktop application");
}
