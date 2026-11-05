//! A missing POSIX path belongs to its original mount. Only translate explicit
//! Windows drive paths, and require a unique on-disk match across mounted drives.
use std::path::{Path, PathBuf};

pub fn resolve(input: &str, accepts: fn(&Path) -> bool) -> Option<PathBuf> {
    let path = Path::new(input);
    if accepts(path) { return Some(path.to_path_buf()); }
    #[cfg(target_os = "linux")]
    {
        let normalized = input.replace('\\', "/");
        let bytes = normalized.as_bytes();
        if bytes.len() < 3 || !bytes[0].is_ascii_alphabetic() || &bytes[1..3] != b":/" { return None; }
        let relative = &normalized[3..];
        if relative.split('/').any(|p| p == ".." || p == ".") { return None; }
        let drive = (bytes[0] as char).to_ascii_lowercase();
        let mut mounts = vec![PathBuf::from(format!("/mnt/{drive}")), PathBuf::from(format!("/media/{drive}"))];
        if drive == 'c' { mounts.extend([PathBuf::from("/mnt/windows"), PathBuf::from("/windows")]); }
        if let Ok(mount_table) = std::fs::read_to_string("/proc/mounts") {
            for line in mount_table.lines() {
                let mut fields = line.split_ascii_whitespace().skip(1);
                if let (Some(mount), Some("ntfs" | "ntfs3" | "fuseblk" | "vfat" | "exfat")) = (fields.next(), fields.next()) {
                    mounts.push(PathBuf::from(mount.replace("\\040", " ").replace("\\011", "\t").replace("\\134", "\\")));
                }
            }
        }
        if let Ok(user) = std::env::var("USER") {
            for base in ["/run/media", "/media"] {
                if let Ok(entries) = std::fs::read_dir(Path::new(base).join(&user)) { mounts.extend(entries.flatten().map(|e| e.path())); }
            }
        }
        mounts.sort(); mounts.dedup();
        return unique_match(&mounts, relative, accepts);
    }
    #[cfg(not(target_os = "linux"))]
    None
}

#[cfg(target_os = "linux")]
pub(super) fn unique_match(mounts: &[PathBuf], relative: &str, accepts: fn(&Path) -> bool) -> Option<PathBuf> {
    let mut found = None;
    for mount in mounts {
        let Ok(root) = mount.canonicalize() else { continue };
        let mut candidate = root.clone();
        for part in relative.split('/').filter(|part| !part.is_empty()) {
            let exact = candidate.join(part);
            candidate = if exact.exists() { exact } else {
                let mut matches = std::fs::read_dir(&candidate).into_iter().flatten().flatten()
                    .filter(|entry| entry.file_name().to_string_lossy().eq_ignore_ascii_case(part));
                match matches.next() {
                    Some(entry) if matches.next().is_none() => entry.path(),
                    Some(_) => return None,
                    None => { candidate = exact; break; }
                }
            };
        }
        if !accepts(&candidate) { continue; }
        let canonical = candidate.canonicalize().ok()?;
        if !canonical.starts_with(&root) { return None; }
        if found.as_ref().is_some_and(|old| old != &canonical) { return None; }
        found = Some(canonical);
    }
    found
}
