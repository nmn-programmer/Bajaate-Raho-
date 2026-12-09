/*
 * Implement duplicate archiver behavior in the native desktop layer.
 * Handle work that needs Rust, operating-system APIs, or native audio.
 * Commands are registered by Tauri and called through `lib/native/`.
 */

use serde::Serialize;
use std::collections::BTreeMap;
use std::fs::File;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

use crate::library_scanner::{
    create_unique_file, regular_file_snapshot, resolve_audio_folder_path, same_file_snapshot,
    scan_local_folder_sync, sync_directory, ScannedNativeTrack,
};

#[derive(Debug, Serialize)]
pub struct DuplicateMapping {
    #[serde(rename = "originalPath")]
    pub original_path: String,
    #[serde(rename = "archivedPath")]
    pub archived_path: String,
    #[serde(rename = "keptPath")]
    pub kept_path: String,
}

#[derive(Debug, Serialize)]
pub struct KeeperMapping {
    #[serde(rename = "originalPath")]
    pub original_path: String,
    #[serde(rename = "keptPath")]
    pub kept_path: String,
}

#[derive(Debug, Serialize)]
pub struct DuplicateError {
    #[serde(rename = "filePath")]
    pub file_path: String,
    pub message: String,
}

#[derive(Debug, Default, Serialize)]
pub struct DuplicateArchiveResult {
    #[serde(rename = "rootPath")]
    pub root_path: String,
    pub archived: Vec<DuplicateMapping>,
    #[serde(rename = "movedKeepers")]
    pub moved_keepers: Vec<KeeperMapping>,
    pub errors: Vec<DuplicateError>,
    #[serde(rename = "manifestPath")]
    pub manifest_path: Option<String>,
}

fn contents_equal(a: &Path, b: &Path) -> Result<bool, String> {
    use std::io::Read;
    let before_a = regular_file_snapshot(a)?;
    let before_b = regular_file_snapshot(b)?;
    if before_a.len() != before_b.len() {
        return Ok(false);
    }
    let mut a_file = File::open(a).map_err(|e| e.to_string())?;
    let mut b_file = File::open(b).map_err(|e| e.to_string())?;
    if !same_file_snapshot(&before_a, &a_file.metadata().map_err(|e| e.to_string())?)
        || !same_file_snapshot(&before_b, &b_file.metadata().map_err(|e| e.to_string())?)
    {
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
        if a_buf[..n] != b_buf[..n] {
            equal = false;
            break;
        }
        left -= n as u64;
    }
    if !same_file_snapshot(&before_a, &regular_file_snapshot(a)?)
        || !same_file_snapshot(&before_b, &regular_file_snapshot(b)?)
    {
        return Err("File changed during comparison".into());
    }
    Ok(equal)
}

pub fn duplicate_hash(path: &Path) -> Result<(u64, u64), String> {
    use std::io::Read;
    let before = regular_file_snapshot(path)?;
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    if !same_file_snapshot(&before, &file.metadata().map_err(|e| e.to_string())?) {
        return Err("File changed while opening".into());
    }
    let mut hash = 0xcbf29ce484222325u64;
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let count = file.read(&mut buffer).map_err(|e| e.to_string())?;
        if count == 0 {
            break;
        }
        for byte in &buffer[..count] {
            hash = (hash ^ u64::from(*byte)).wrapping_mul(0x100000001b3);
        }
    }
    if !same_file_snapshot(&before, &regular_file_snapshot(path)?) {
        return Err("File changed while hashing".into());
    }
    Ok((before.len(), hash))
}

fn copy_verified(source: &Path, dir: &Path) -> Result<PathBuf, String> {
    let before = regular_file_snapshot(source)?;
    let name = source
        .file_name()
        .and_then(|v| v.to_str())
        .ok_or("Invalid filename")?;
    let (dest, mut output) = create_unique_file(dir, name)?;
    let result = (|| {
        let mut input = File::open(source).map_err(|e| e.to_string())?;
        if !same_file_snapshot(&before, &input.metadata().map_err(|e| e.to_string())?) {
            return Err("Source changed while opening".into());
        }
        std::io::copy(&mut input, &mut output).map_err(|e| e.to_string())?;
        output
            .set_permissions(before.permissions())
            .map_err(|e| e.to_string())?;
        output.sync_all().map_err(|e| e.to_string())?;
        sync_directory(dir)?;
        if !same_file_snapshot(&before, &regular_file_snapshot(source)?)
            || !contents_equal(source, &dest)?
        {
            return Err("Source changed or copied bytes did not match".into());
        }
        Ok(())
    })();
    if let Err(error) = result {
        let _ = std::fs::remove_file(&dest);
        return Err(error);
    }
    Ok(dest)
}

fn append_manifest(
    manifest: &mut File,
    kind: &str,
    source: &Path,
    target: &Path,
    keeper: &Path,
) -> Result<(), String> {
    use std::io::Write;
    let record = serde_json::json!({
        "action": kind,
        "originalPath": source.to_string_lossy(),
        "newPath": target.to_string_lossy(),
        "keptPath": keeper.to_string_lossy()
    });
    serde_json::to_writer(&mut *manifest, &record).map_err(|e| e.to_string())?;
    manifest
        .write_all(b"\n")
        .and_then(|_| manifest.sync_all())
        .map_err(|e| e.to_string())
}

fn has_related_sidecars(audio: &Path) -> bool {
    let Some(parent) = audio.parent() else {
        return true;
    };
    let Some(stem) = audio.file_stem().and_then(|s| s.to_str()) else {
        return true;
    };
    let Ok(entries) = std::fs::read_dir(parent) else {
        return true;
    };
    let names = ["lrc", "txt", "jpg", "jpeg", "png", "webp", "gif", "bmp"];
    for entry in entries {
        let Ok(entry) = entry else { return true };
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if names
            .iter()
            .any(|ext| name.eq_ignore_ascii_case(&format!("{stem}.{ext}")))
            || ["cover", "folder", "album", "front"].iter().any(|base| {
                ["jpg", "jpeg", "png", "webp", "gif", "bmp"]
                    .iter()
                    .any(|ext| name.eq_ignore_ascii_case(&format!("{base}.{ext}")))
            })
        {
            return true;
        }
    }
    false
}

fn record_duplicate_error(result: &mut DuplicateArchiveResult, path: &Path, error: impl ToString) {
    result.errors.push(DuplicateError {
        file_path: path.to_string_lossy().into_owned(),
        message: error.to_string(),
    });
}

pub fn archive_identical_duplicates_sync(folder_path: String) -> Result<DuplicateArchiveResult, String> {
    let root =
        resolve_audio_folder_path(&folder_path).unwrap_or_else(|| PathBuf::from(&folder_path));
    let metadata =
        std::fs::symlink_metadata(&root).map_err(|e| format!("Cannot inspect library folder: {e}"))?;
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err("Library root must be a real directory, not a symbolic link".into());
    }
    let mut result = DuplicateArchiveResult {
        root_path: root.to_string_lossy().into_owned(),
        ..Default::default()
    };
    let mut paths = Vec::new();
    let extensions = [
        "mp3", "flac", "wav", "m4a", "ogg", "oga", "aac", "opus", "wma", "aiff", "aif", "alac",
    ];
    for entry in WalkDir::new(&root).follow_links(false).into_iter().filter_entry(|entry| {
        entry.depth() == 0
            || !entry.file_type().is_dir()
            || !["duplicates", ".duplicates_backup"]
                .contains(&entry.file_name().to_string_lossy().to_lowercase().as_str())
    }) {
        match entry {
            Ok(entry) if entry.file_type().is_file() => {
                let path = entry.into_path();
                if path
                    .extension()
                    .and_then(|x| x.to_str())
                    .map(|x| extensions.contains(&x.to_lowercase().as_str()))
                    .unwrap_or(false)
                {
                    paths.push(path);
                }
            }
            Ok(_) => {}
            Err(e) => record_duplicate_error(&mut result, e.path().unwrap_or(&root), e.to_string()),
        }
    }
    paths.sort();

    let mut sizes: BTreeMap<u64, Vec<PathBuf>> = BTreeMap::new();
    for path in paths {
        match regular_file_snapshot(&path) {
            Ok(meta) => sizes.entry(meta.len()).or_default().push(path),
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
                    Ok(true) => {
                        group.push(path.clone());
                        found = true;
                        break;
                    }
                    Ok(false) => {}
                    Err(e) => {
                        record_duplicate_error(&mut result, &path, e);
                        found = true;
                        break;
                    }
                }
            }
            if !found {
                exact_groups.push(vec![path]);
            }
        }
        groups.extend(exact_groups.into_iter().filter(|g| g.len() > 1));
    }
    if groups.is_empty() {
        return Ok(result);
    }
    let archive_dir = root.join("duplicates");
    if archive_dir.exists() {
        let m = std::fs::symlink_metadata(&archive_dir).map_err(|e| e.to_string())?;
        if m.file_type().is_symlink() || !m.is_dir() {
            return Err("The duplicates path is not a real directory".into());
        }
    } else {
        std::fs::create_dir(&archive_dir)
            .map_err(|e| format!("Cannot create duplicates folder: {e}"))?;
    }
    let (manifest_path, mut manifest) =
        create_unique_file(&archive_dir, ".bajaate-duplicate-manifest.jsonl")?;
    sync_directory(&archive_dir)?;
    result.manifest_path = Some(manifest_path.to_string_lossy().into_owned());

    for mut group in groups {
        if group.iter().any(|path| has_related_sidecars(path)) {
            for path in &group {
                record_duplicate_error(
                    &mut result,
                    path,
                    "Skipped duplicate group because associated lyrics or artwork need to remain with their audio",
                );
            }
            continue;
        }
        group.sort_by_key(|path| (path.parent() != Some(root.as_path()), path.clone()));
        let mut keeper = group[0].clone();
        if keeper.parent() != Some(root.as_path()) {
            let old = keeper.clone();
            let moved = match copy_verified(&old, &root) {
                Ok(path) => path,
                Err(e) => {
                    record_duplicate_error(&mut result, &old, e);
                    continue;
                }
            };
            if let Err(e) = append_manifest(&mut manifest, "move_keeper", &old, &moved, &moved) {
                let _ = std::fs::remove_file(&moved);
                record_duplicate_error(&mut result, &old, e);
                continue;
            }
            match contents_equal(&old, &moved) {
                Ok(true) => {}
                Ok(false) => {
                    record_duplicate_error(&mut result, &old, "Keeper changed after copy");
                    continue;
                }
                Err(e) => {
                    record_duplicate_error(&mut result, &old, e);
                    continue;
                }
            }
            if let Err(e) = std::fs::remove_file(&old) {
                record_duplicate_error(&mut result, &old, e);
                continue;
            }
            keeper = moved;
            result.moved_keepers.push(KeeperMapping {
                original_path: old.to_string_lossy().into_owned(),
                kept_path: keeper.to_string_lossy().into_owned(),
            });
        }
        for source in group.iter().skip(1) {
            match contents_equal(&keeper, source) {
                Ok(true) => {}
                Ok(false) => {
                    record_duplicate_error(
                        &mut result,
                        source,
                        "File no longer matches the kept copy",
                    );
                    continue;
                }
                Err(e) => {
                    record_duplicate_error(&mut result, source, e);
                    continue;
                }
            }
            let archived = match copy_verified(source, &archive_dir) {
                Ok(path) => path,
                Err(e) => {
                    record_duplicate_error(&mut result, source, e);
                    continue;
                }
            };
            if let Err(e) =
                append_manifest(&mut manifest, "archive_duplicate", source, &archived, &keeper)
            {
                let _ = std::fs::remove_file(&archived);
                record_duplicate_error(&mut result, source, e);
                continue;
            }
            match contents_equal(source, &archived).and_then(|same| {
                if same {
                    contents_equal(source, &keeper)
                } else {
                    Ok(false)
                }
            }) {
                Ok(true) => {}
                Ok(false) => {
                    record_duplicate_error(&mut result, source, "File changed before removal");
                    continue;
                }
                Err(e) => {
                    record_duplicate_error(&mut result, source, e);
                    continue;
                }
            }
            if let Err(e) = std::fs::remove_file(source) {
                record_duplicate_error(&mut result, source, e);
                continue;
            }
            result.archived.push(DuplicateMapping {
                original_path: source.to_string_lossy().into_owned(),
                archived_path: archived.to_string_lossy().into_owned(),
                kept_path: keeper.to_string_lossy().into_owned(),
            });
        }
    }
    Ok(result)
}

#[tauri::command]
pub async fn archive_identical_duplicates(
    folder_path: String,
) -> Result<DuplicateArchiveResult, String> {
    tauri::async_runtime::spawn_blocking(move || archive_identical_duplicates_sync(folder_path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn list_archived_duplicates(folder_path: String) -> Result<Vec<ScannedNativeTrack>, String> {
    let resolved =
        resolve_audio_folder_path(&folder_path).unwrap_or_else(|| PathBuf::from(&folder_path));
    let dup_dir = resolved.join("duplicates");
    if !dup_dir.is_dir() {
        return Ok(Vec::new());
    }
    let res = scan_local_folder_sync(dup_dir.to_string_lossy().to_string())?;
    Ok(res.tracks)
}

#[tauri::command]
pub fn restore_archived_duplicate(
    duplicate_file_path: String,
    target_folder_path: String,
) -> Result<String, String> {
    let dup_path = Path::new(&duplicate_file_path);
    if !dup_path.is_file() {
        return Err("Archived duplicate file does not exist".to_string());
    }
    let target_dir = resolve_audio_folder_path(&target_folder_path)
        .unwrap_or_else(|| PathBuf::from(&target_folder_path));
    let file_name = dup_path.file_name().ok_or("Invalid duplicate file name")?;
    let dest_path = target_dir.join(file_name);
    let mut output = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&dest_path)
        .map_err(|e| format!("Cannot create restore destination {}: {e}", dest_path.display()))?;
    let copy = File::open(dup_path)
        .and_then(|mut input| std::io::copy(&mut input, &mut output))
        .and_then(|_| output.sync_all());
    if let Err(e) = copy {
        let _ = std::fs::remove_file(&dest_path);
        return Err(format!("Failed to restore file: {e}"));
    }
    std::fs::remove_file(dup_path).map_err(|e| {
        format!(
            "File restored to {}, but archive could not be removed: {e}",
            dest_path.display()
        )
    })?;
    Ok(dest_path.to_string_lossy().to_string())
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
                "bajaate-dup-{}-{}",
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
    fn explicit_duplicate_archive_preserves_a_root_keeper_and_manifest() {
        let dir = TestDir::new();
        let a = dir.0.join("a");
        let b = dir.0.join("b");
        std::fs::create_dir_all(&a).unwrap();
        std::fs::create_dir_all(&b).unwrap();
        std::fs::write(a.join("song.mp3"), b"same bytes").unwrap();
        std::fs::write(b.join("song.mp3"), b"same bytes").unwrap();
        std::fs::write(dir.0.join("song.mp3"), b"different!").unwrap();
        let result =
            archive_identical_duplicates_sync(dir.0.to_string_lossy().into_owned()).unwrap();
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
        let a = dir.0.join("a");
        let b = dir.0.join("b");
        std::fs::create_dir_all(&a).unwrap();
        std::fs::create_dir_all(&b).unwrap();
        std::fs::write(a.join("song.mp3"), b"same").unwrap();
        std::fs::write(b.join("song.mp3"), b"same").unwrap();
        std::fs::write(a.join("SONG.LRC"), b"unique lyrics").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(a.join("song.mp3"), dir.0.join("link.mp3")).unwrap();
        let result =
            archive_identical_duplicates_sync(dir.0.to_string_lossy().into_owned()).unwrap();
        assert!(result.archived.is_empty() && result.moved_keepers.is_empty());
        assert!(!result.errors.is_empty());
        assert!(a.join("song.mp3").exists() && b.join("song.mp3").exists() && a.join("SONG.LRC").exists());
    }

    #[test]
    fn duplicate_archive_version_names_preserve_stem_and_avoid_existing_candidates() {
        let dir = TestDir::new();
        std::fs::write(dir.0.join("song.mp3"), b"first").unwrap();
        std::fs::write(dir.0.join("song (1).mp3"), b"second").unwrap();

        let (candidate, file) = create_unique_file(&dir.0, "song.mp3").unwrap();
        drop(file);

        assert_eq!(candidate.file_name().unwrap(), "song (2).mp3");
        assert_eq!(std::fs::read(candidate).unwrap(), b"");
    }
}
