/*
 * Implement sidecars behavior in the native desktop layer.
 * Handle work that needs Rust, operating-system APIs, or native audio.
 * Commands are registered by Tauri and called through `lib/native/`.
 */

use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// Index sidecars once per directory during a scan. On case-sensitive disks,
/// prefer the exact spelling and never guess between conflicting variants.
#[derive(Default)]
pub struct Sidecars {
    names: HashMap<String, Vec<PathBuf>>,
    cached_art: HashMap<PathBuf, Option<String>>,
}

impl Sidecars {
    pub fn load(parent: &Path) -> Self {
        let mut index = Self::default();
        for entry in std::fs::read_dir(parent).into_iter().flatten().flatten() {
            if !entry.file_type().is_ok_and(|ty| ty.is_file()) { continue; }
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            if name.rsplit_once('.').is_some_and(|(_, ext)| matches!(ext, "lrc" | "txt" | "jpg" | "jpeg" | "png" | "webp")) {
                index.names.entry(name).or_default().push(entry.path());
            }
        }
        index
    }

    fn find(&self, name: &str) -> Option<&PathBuf> {
        let matches = self.names.get(&name.to_ascii_lowercase())?;
        if matches.len() == 1 { return matches.first(); }
        matches.iter().find(|path| path.file_name().is_some_and(|s| s == name))
    }

    pub fn lyrics(&self, path: &Path) -> Option<String> {
        let stem = path.file_stem()?.to_str()?;
        ["lrc", "txt"].iter().find_map(|ext| {
            let file = self.find(&format!("{stem}.{ext}"))?;
            let text = String::from_utf8(crate::library_scanner::read_bounded_file(file, 2 * 1024 * 1024).ok()?).ok()?;
            let lyrics = text.trim().trim_start_matches('\u{feff}').trim();
            (!lyrics.is_empty()).then(|| lyrics.to_owned())
        })
    }

    pub fn artwork(&mut self, path: &Path) -> Option<String> {
        let stem = path.file_stem()?.to_str()?;
        for name in [stem, "cover", "folder", "album", "front"] {
            for ext in ["jpg", "jpeg", "png", "webp"] {
                if let Some(file) = self.find(&format!("{name}.{ext}")).cloned() {
                    let art = self.cached_art.entry(file.clone()).or_insert_with(|| crate::library_scanner::cache_sidecar_file(&file));
                    if art.is_some() { return art.clone(); }
                }
            }
        }
        None
    }
}
