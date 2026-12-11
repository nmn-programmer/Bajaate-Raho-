/*
 * Implement folder watcher behavior in the native desktop layer.
 * Handle work that needs Rust, operating-system APIs, or native audio.
 * Commands are registered by Tauri and called through `lib/native/`.
 */

use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::Emitter;

use crate::library_scanner::{is_supported_audio_ext, resolve_audio_folder_path};

#[derive(Debug, Clone, Deserialize)]
pub struct WatchedFolderInput {
    pub id: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct LocalFoldersChangedPayload {
    #[serde(rename = "folderIds")]
    pub folder_ids: Vec<String>,
    #[serde(rename = "changedPaths")]
    pub changed_paths: Vec<String>,
}

enum WatcherMsg {
    SetFolders(Vec<(String, PathBuf)>),
    FsEvent(Event),
}

pub struct FolderWatcherState {
    tx: Mutex<Option<Sender<WatcherMsg>>>,
}

impl FolderWatcherState {
    pub fn empty() -> Self {
        Self {
            tx: Mutex::new(None),
        }
    }

    fn ensure_started(&self, app: tauri::AppHandle) -> Result<Sender<WatcherMsg>, String> {
        let mut guard = self
            .tx
            .lock()
            .map_err(|_| "Failed to lock folder watcher state".to_string())?;
        if let Some(ref existing) = *guard {
            return Ok(existing.clone());
        }

        let (msg_tx, msg_rx) = mpsc::channel::<WatcherMsg>();
        let event_tx = msg_tx.clone();

        let _ = std::thread::Builder::new()
            .name("bajaate-folder-watcher".to_string())
            .spawn(move || {
                let mut watcher_opt: Option<RecommendedWatcher> = RecommendedWatcher::new(
                    move |res: Result<Event, notify::Error>| {
                        if let Ok(event) = res {
                            let _ = event_tx.send(WatcherMsg::FsEvent(event));
                        }
                    },
                    Config::default(),
                )
                .ok();

                let mut watched_roots: HashMap<PathBuf, String> = HashMap::new();
                let mut dirty_folder_ids: HashSet<String> = HashSet::new();
                let mut dirty_paths: HashSet<String> = HashSet::new();
                let mut last_event_at: Option<Instant> = None;

                let debounce_window = Duration::from_millis(950);

                loop {
                    // Block on the channel with zero wakeups while idle; poll on a short timeout
                    // only while waiting for the post-event debounce window to expire.
                    let recv_res = if last_event_at.is_some() {
                        msg_rx.recv_timeout(Duration::from_millis(250))
                    } else {
                        msg_rx.recv().map_err(|_| RecvTimeoutError::Disconnected)
                    };

                    match recv_res {
                        Ok(WatcherMsg::SetFolders(next_list)) => {
                            let Some(ref mut watcher) = watcher_opt else {
                                continue;
                            };
                            let next_map: HashMap<PathBuf, String> = next_list
                                .into_iter()
                                .map(|(id, p)| (p, id))
                                .collect();

                            // Unwatch removed roots
                            let to_unwatch: Vec<PathBuf> = watched_roots
                                .keys()
                                .filter(|p| !next_map.contains_key(*p))
                                .cloned()
                                .collect();
                            for p in to_unwatch {
                                let _ = watcher.unwatch(&p);
                                watched_roots.remove(&p);
                            }

                            // Watch added roots
                            for (p, id) in next_map {
                                match watched_roots.entry(p) {
                                    std::collections::hash_map::Entry::Occupied(mut entry) => {
                                        entry.insert(id);
                                    }
                                    std::collections::hash_map::Entry::Vacant(entry) => {
                                        if entry.key().is_dir()
                                            && watcher
                                                .watch(entry.key(), RecursiveMode::Recursive)
                                                .is_ok()
                                        {
                                            entry.insert(id);
                                        }
                                    }
                                }
                            }
                        }
                        Ok(WatcherMsg::FsEvent(event)) => {
                            if !is_relevant_event_kind(&event.kind) {
                                continue;
                            }
                            for path in &event.paths {
                                if should_ignore_path(path) {
                                    continue;
                                }
                                if !is_relevant_media_or_dir(path, &event.kind) {
                                    continue;
                                }
                                for (root, folder_id) in &watched_roots {
                                    if path.starts_with(root) {
                                        dirty_folder_ids.insert(folder_id.clone());
                                        if dirty_paths.len() < 40 {
                                            dirty_paths.insert(path.to_string_lossy().into_owned());
                                        }
                                        last_event_at = Some(Instant::now());
                                    }
                                }
                            }
                        }
                        Err(RecvTimeoutError::Timeout) => {}
                        Err(RecvTimeoutError::Disconnected) => break,
                    }

                    if let Some(t) = last_event_at {
                        if t.elapsed() >= debounce_window && !dirty_folder_ids.is_empty() {
                            let payload = LocalFoldersChangedPayload {
                                folder_ids: dirty_folder_ids.drain().collect(),
                                changed_paths: dirty_paths.drain().collect(),
                            };
                            last_event_at = None;
                            let _ = app.emit("local-folders-changed", payload);
                        }
                    }
                }
            });

        *guard = Some(msg_tx.clone());
        Ok(msg_tx)
    }
}

fn is_relevant_event_kind(kind: &EventKind) -> bool {
    matches!(
        kind,
        EventKind::Create(_) | EventKind::Remove(_) | EventKind::Modify(_)
    )
}

pub fn should_ignore_path(path: &Path) -> bool {
    for comp in path.components() {
        let name = comp.as_os_str().to_string_lossy();
        let lower = name.to_ascii_lowercase();
        if lower == "duplicates"
            || lower == ".duplicates_backup"
            || lower == "node_modules"
            || lower == ".git"
        {
            return true;
        }
    }
    if let Some(fname) = path.file_name().and_then(|n| n.to_str()) {
        let lower = fname.to_ascii_lowercase();
        if lower.starts_with(".bajaate-")
            || lower.ends_with(".tmp")
            || lower.ends_with(".bak")
            || lower.ends_with(".crdownload")
            || lower.ends_with(".part")
        {
            return true;
        }
    }
    false
}

fn is_relevant_media_or_dir(path: &Path, kind: &EventKind) -> bool {
    if matches!(kind, EventKind::Remove(_)) {
        // Deletions might remove either a folder or an audio file whose disk metadata is gone.
        if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            let lower = ext.to_ascii_lowercase();
            return is_supported_audio_ext(&lower)
                || matches!(lower.as_str(), "lrc" | "txt" | "m3u" | "m3u8" | "pls");
        }
        return true;
    }
    if path.is_dir() {
        return true;
    }
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        let lower = ext.to_ascii_lowercase();
        return is_supported_audio_ext(&lower)
            || matches!(lower.as_str(), "lrc" | "txt" | "m3u" | "m3u8" | "pls");
    }
    false
}

#[tauri::command]
pub fn watch_local_folders(
    state: tauri::State<FolderWatcherState>,
    app: tauri::AppHandle,
    folders: Vec<WatchedFolderInput>,
) -> Result<(), String> {
    let tx = state.ensure_started(app)?;
    let mut resolved_pairs = Vec::new();
    for item in folders {
        let path_opt = resolve_audio_folder_path(&item.path)
            .or_else(|| {
                let p = PathBuf::from(&item.path);
                if p.is_dir() {
                    Some(p)
                } else {
                    None
                }
            });
        if let Some(root) = path_opt {
            #[cfg(unix)]
            let canonical = std::fs::canonicalize(&root).unwrap_or(root);
            #[cfg(not(unix))]
            let canonical = root;
            resolved_pairs.push((item.id, canonical));
        }
    }
    tx.send(WatcherMsg::SetFolders(resolved_pairs))
        .map_err(|e| format!("Failed to update folder watcher: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ignores_backups_staged_and_temp_downloads() {
        assert!(should_ignore_path(Path::new("/Music/duplicates/old.mp3.1.bak")));
        assert!(should_ignore_path(Path::new("/Music/.duplicates_backup/song.flac")));
        assert!(should_ignore_path(Path::new("/Music/.bajaate-123-1.tmp")));
        assert!(should_ignore_path(Path::new("/Music/track.mp3.crdownload")));
        assert!(!should_ignore_path(Path::new("/Music/Artists/song.flac")));
    }

    #[test]
    fn recognizes_relevant_media_files() {
        use notify::event::{CreateKind, RemoveKind};
        assert!(is_relevant_media_or_dir(
            Path::new("/tmp/song.mp3"),
            &EventKind::Create(CreateKind::File)
        ));
        assert!(is_relevant_media_or_dir(
            Path::new("/tmp/lyrics.lrc"),
            &EventKind::Create(CreateKind::File)
        ));
        assert!(!is_relevant_media_or_dir(
            Path::new("/tmp/notes.pdf"),
            &EventKind::Create(CreateKind::File)
        ));
        assert!(is_relevant_media_or_dir(
            Path::new("/tmp/removed-album"),
            &EventKind::Remove(RemoveKind::Folder)
        ));
    }
}
