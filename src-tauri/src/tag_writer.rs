/*
 * Implement tag writer behavior in the native desktop layer.
 * Handle work that needs Rust, operating-system APIs, or native audio.
 * Commands are registered by Tauri and called through `lib/native/`.
 */

use base64::Engine;
use id3::TagLike;
use lofty::config::WriteOptions;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::picture::{MimeType, Picture, PictureType as LoftyPictureType};
use lofty::tag::{Accessor, ItemKey, Tag};
use serde::{Deserialize, Serialize};
use std::fs::File;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use crate::library_scanner::{
    regular_file_snapshot, resolve_audio_file_path, resolve_audio_folder_path, same_file_snapshot,
};
use crate::native_decoder::open_decoder;

static TAG_WRITE_LOCK: Mutex<()> = Mutex::new(());
static BACKUP_BEFORE_TAG_WRITE: AtomicBool = AtomicBool::new(true);

pub fn set_global_backup_before_write(enabled: bool) {
    BACKUP_BEFORE_TAG_WRITE.store(enabled, Ordering::Relaxed);
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TagPayload {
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
    #[serde(rename = "lrcLyrics")]
    pub lrc_lyrics: Option<String>,
    #[serde(rename = "coverArtBase64")]
    pub cover_art_base64: Option<String>,
    #[serde(rename = "coverArtMime")]
    pub cover_art_mime: Option<String>,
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
    #[serde(rename = "backupBeforeWrite")]
    pub backup_before_write: Option<bool>,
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

pub fn is_lofty_supported_ext(ext: &str) -> bool {
    matches!(
        ext.to_ascii_lowercase().as_str(),
        "m4a" | "mp4" | "m4b" | "alac" | "ogg" | "oga" | "opus" | "wav" | "aiff" | "aif"
    )
}

pub fn is_writable_container_ext(ext: &str) -> bool {
    matches!(ext.to_ascii_lowercase().as_str(), "mp3" | "flac")
        || is_lofty_supported_ext(ext)
}

pub fn backup_existing(path: &Path) -> Result<(), String> {
    match std::fs::symlink_metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(format!("Cannot inspect {}: {e}", path.display())),
        Ok(m) if m.file_type().is_symlink() => {
            return Err(format!("Cannot safely replace symbolic link: {}", path.display()))
        }
        Ok(_) => {}
    }
    if !path.is_file() {
        return Err(format!("Not a regular file: {}", path.display()));
    }
    let parent = path.parent().ok_or("File has no parent directory")?;
    let backups = parent.join("duplicates");
    std::fs::create_dir_all(&backups)
        .map_err(|e| format!("Cannot create backup folder: {e}"))?;
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("audio");
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("");
    for version in 1u64.. {
        let filename = if version == 1 {
            if ext.is_empty() {
                stem.to_string()
            } else {
                format!("{stem}.{ext}")
            }
        } else if ext.is_empty() {
            format!("{stem} ({version})")
        } else {
            format!("{stem} ({version}).{ext}")
        };
        let destination = backups.join(filename);
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&destination)
        {
            Ok(mut output) => {
                let result = File::open(path)
                    .and_then(|mut input| std::io::copy(&mut input, &mut output))
                    .and_then(|_| output.sync_all());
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

struct StagedFile(PathBuf);
impl Drop for StagedFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn stage_audio(path: &Path) -> Result<StagedFile, String> {
    let parent = path.parent().ok_or("File has no parent directory")?;
    for version in 1u64.. {
        let staged = parent.join(format!(".bajaate-{}-{version}.tmp", std::process::id()));
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&staged)
        {
            Ok(mut output) => {
                let guard = StagedFile(staged);
                let mut input =
                    File::open(path).map_err(|e| format!("Cannot open audio: {e}"))?;
                std::io::copy(&mut input, &mut output)
                    .map_err(|e| format!("Cannot stage audio: {e}"))?;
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
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&staged)
        {
            Ok(mut output) => {
                use std::io::Write;
                let guard = StagedFile(staged);
                output
                    .write_all(bytes)
                    .map_err(|e| format!("Cannot stage sidecar: {e}"))?;
                if let Ok(metadata) = std::fs::metadata(path) {
                    output
                        .set_permissions(metadata.permissions())
                        .map_err(|e| e.to_string())?;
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

fn audio_payload_offset(path: &Path, ext: &str) -> Result<u64, String> {
    use std::io::{Read, Seek, SeekFrom};
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    let length = file.metadata().map_err(|e| e.to_string())?.len();
    let mut header = [0u8; 10];
    if ext == "mp3" {
        let count = file.read(&mut header).map_err(|e| e.to_string())?;
        let offset = if count >= 3 && &header[..3] == b"ID3" {
            if count < 10
                || !(2..=4).contains(&header[3])
                || header[6..10].iter().any(|b| *b > 0x7f)
            {
                return Err("Invalid ID3 header; original preserved".into());
            }
            10u64
                + ((header[6] as u64) << 21
                    | (header[7] as u64) << 14
                    | (header[8] as u64) << 7
                    | header[9] as u64)
                + if header[3] == 4 && header[5] & 0x10 != 0 {
                    10
                } else {
                    0
                }
        } else {
            0
        };
        if offset.checked_add(4).map_or(true, |n| n > length) {
            return Err("ID3 tag leaves no audio payload; original preserved".into());
        }
        file.seek(SeekFrom::Start(offset))
            .map_err(|e| e.to_string())?;
        let mut frame = [0u8; 4];
        file.read_exact(&mut frame).map_err(|e| e.to_string())?;
        if frame[0] != 0xff
            || frame[1] & 0xe0 != 0xe0
            || frame[1] & 0x18 == 0x08
            || frame[1] & 0x06 != 0x02
            || frame[2] & 0xf0 == 0xf0
            || frame[2] & 0x0c == 0x0c
        {
            return Err("File has no supported MP3 frame after its tag; original preserved".into());
        }
        Ok(offset)
    } else {
        let mut signature = [0u8; 4];
        file.seek(SeekFrom::Start(0)).map_err(|e| e.to_string())?;
        file.read_exact(&mut signature)
            .map_err(|e| format!("Invalid FLAC: {e}"))?;
        if &signature != b"fLaC" {
            return Err("File is not a FLAC stream; original preserved".into());
        }
        let mut offset = 4u64;
        loop {
            let mut block = [0u8; 4];
            file.read_exact(&mut block)
                .map_err(|e| format!("Invalid FLAC metadata: {e}"))?;
            let size =
                (block[1] as u64) << 16 | (block[2] as u64) << 8 | block[3] as u64;
            offset = offset
                .checked_add(4 + size)
                .ok_or("Invalid FLAC block size")?;
            if offset >= length {
                return Err("FLAC metadata leaves no audio payload; original preserved".into());
            }
            file.seek(SeekFrom::Start(offset))
                .map_err(|e| e.to_string())?;
            if block[0] & 0x80 != 0 {
                break;
            }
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
    if len_a != len_b {
        return Err("Tag write changed audio payload length; original preserved".into());
    }
    a.seek(SeekFrom::Start(original_offset))
        .map_err(|e| e.to_string())?;
    b.seek(SeekFrom::Start(staged_offset))
        .map_err(|e| e.to_string())?;
    let mut x = [0u8; 65536];
    let mut y = [0u8; 65536];
    let mut left = len_a;
    while left > 0 {
        let n = left.min(x.len() as u64) as usize;
        a.read_exact(&mut x[..n]).map_err(|e| e.to_string())?;
        b.read_exact(&mut y[..n]).map_err(|e| e.to_string())?;
        if x[..n] != y[..n] {
            return Err("Tag write changed audio payload; original preserved".into());
        }
        left -= n as u64;
    }
    Ok(())
}

fn write_lofty_tags(
    original_path: &Path,
    staged_path: &Path,
    metadata: &TagPayload,
    cover_art_bytes: Option<&Vec<u8>>,
) -> Result<(), String> {
    let was_decodable = File::open(original_path)
        .ok()
        .is_some_and(|f| open_decoder(f).is_ok());

    let mut tagged = std::panic::catch_unwind(|| lofty::read_from_path(staged_path))
        .map_err(|_| "Metadata parser failed while reading file".to_string())?
        .map_err(|e| format!("Failed to parse container tags: {e}"))?;

    let primary_type = tagged.primary_tag_type();
    if tagged.primary_tag().is_none() {
        tagged.insert_tag(Tag::new(primary_type));
    }
    let tag = tagged
        .primary_tag_mut()
        .ok_or("Container does not support a writable metadata tag")?;

    if let Some(ref t) = metadata.title {
        tag.set_title(t.clone());
    }
    if let Some(ref a) = metadata.artist {
        tag.set_artist(a.clone());
    }
    if let Some(ref aa) = metadata.album_artist {
        if !aa.trim().is_empty() {
            tag.insert_text(ItemKey::AlbumArtist, aa.trim().to_string());
        }
    }
    if let Some(ref al) = metadata.album {
        tag.set_album(al.clone());
    }
    if let Some(y) = metadata.year {
        if y > 0 {
            tag.set_year(y as u32);
        }
    }
    if let Some(ref g) = metadata.genre {
        tag.set_genre(g.clone());
    }
    if let Some(track_num) = metadata.track_number {
        if track_num > 0 {
            tag.set_track(track_num);
        }
    }
    if let Some(bpm) = metadata.bpm {
        if bpm > 0 {
            tag.insert_text(ItemKey::Bpm, bpm.to_string());
        }
    }
    if let Some(ref key) = metadata.musical_key {
        if !key.trim().is_empty() {
            tag.insert_text(ItemKey::InitialKey, key.trim().to_string());
        }
    }
    if let Some(ref comment) = metadata.comment {
        tag.insert_text(ItemKey::Comment, comment.clone());
    }
    if let Some(ref lrc) = metadata.lrc_lyrics {
        tag.insert_text(ItemKey::Lyrics, lrc.clone());
    }

    if let Some(bytes) = cover_art_bytes {
        let mime_lower = metadata
            .cover_art_mime
            .as_deref()
            .unwrap_or("image/jpeg")
            .to_ascii_lowercase();
        let mime = MimeType::from_str(&mime_lower);
        tag.remove_picture_type(LoftyPictureType::CoverFront);
        tag.push_picture(Picture::new_unchecked(
            LoftyPictureType::CoverFront,
            Some(mime),
            None,
            bytes.clone(),
        ));
    }

    tagged
        .save_to_path(staged_path, WriteOptions::default())
        .map_err(|e| format!("Failed to save container tags: {e}"))?;

    // Verify file remains readable by lofty and decodable by rodio if original was decodable
    lofty::read_from_path(staged_path)
        .map_err(|e| format!("Container failed post-write verification; original preserved: {e}"))?;
    if was_decodable {
        let f = File::open(staged_path).map_err(|e| e.to_string())?;
        open_decoder(f).map_err(|e| {
            format!("Audio decoder failed post-write verification; original preserved: {e}")
        })?;
    }
    Ok(())
}

pub fn write_audio_tags_impl(
    file_path: String,
    metadata: TagPayload,
    write_lyrics: bool,
    write_artwork: bool,
    create_backup: bool,
) -> Result<(), String> {
    let _lock = TAG_WRITE_LOCK
        .lock()
        .map_err(|_| "Tag writer lock failed")?;
    let resolved =
        resolve_audio_file_path(&file_path).ok_or("Target audio file does not exist on disk")?;
    let path = resolved.as_path();
    let before_snap = regular_file_snapshot(path)?;

    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();

    let cover_art_bytes = if let Some(ref b64) = metadata.cover_art_base64 {
        Some(
            base64::engine::general_purpose::STANDARD
                .decode(b64.trim())
                .map_err(|e| format!("Invalid cover art: {e}"))?,
        )
    } else {
        None
    };

    if !is_writable_container_ext(&ext) {
        return Err(format!(
            "UNSUPPORTED_CONTAINER: Writing audio tags is not supported for .{ext} containers. Convert to FLAC in Media Health to embed tags on disk."
        ));
    }

    if ext == "mp3" || ext == "flac" {
        audio_payload_offset(path, &ext)?;
    }

    if create_backup {
        backup_existing(path)?;
        if write_lyrics && metadata.lrc_lyrics.is_some() {
            backup_existing(&path.with_extension("lrc"))?;
        }
        if write_artwork && cover_art_bytes.is_some() {
            let is_png = metadata
                .cover_art_mime
                .as_deref()
                .map(|m| m.contains("png"))
                .unwrap_or(false);
            backup_existing(&path.with_extension(if is_png { "png" } else { "jpg" }))?;
        }
    }

    let staged = stage_audio(path)?;
    let staged_path = staged.0.as_path();
    let lyrics_path = path.with_extension("lrc");
    let staged_lyrics = metadata
        .lrc_lyrics
        .as_ref()
        .filter(|_| write_lyrics)
        .map(|lrc| stage_bytes(&lyrics_path, lrc.as_bytes()))
        .transpose()?;
    let is_png = metadata
        .cover_art_mime
        .as_deref()
        .map(|m| m.contains("png"))
        .unwrap_or(false);
    let artwork_path = path.with_extension(if is_png { "png" } else { "jpg" });
    let staged_artwork = cover_art_bytes
        .as_ref()
        .filter(|_| write_artwork)
        .map(|bytes| stage_bytes(&artwork_path, bytes))
        .transpose()?;

    if ext == "mp3" {
        let mut tag = id3::Tag::read_from_path(staged_path).unwrap_or_else(|_| id3::Tag::new());

        if let Some(ref t) = metadata.title {
            tag.set_title(t);
        }
        if let Some(ref a) = metadata.artist {
            tag.set_artist(a);
        }
        if let Some(ref aa) = metadata.album_artist {
            if !aa.trim().is_empty() {
                tag.set_album_artist(aa.trim());
            }
        }
        if let Some(ref al) = metadata.album {
            tag.set_album(al);
        }
        if let Some(y) = metadata.year {
            tag.set_year(y);
        }
        if let Some(tr) = metadata.track_number {
            if tr > 0 {
                tag.set_track(tr);
            }
        }
        if let Some(ref g) = metadata.genre {
            tag.set_genre(g);
        }
        if let Some(bpm) = metadata.bpm {
            tag.set_text("TBPM", bpm.to_string());
        }
        if let Some(ref key) = metadata.musical_key {
            tag.set_text("TKEY", key);
        }
        if let Some(ref c) = metadata.comment {
            tag.remove_comment(None, None);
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
            let mime = metadata
                .cover_art_mime
                .clone()
                .unwrap_or_else(|| "image/jpeg".to_string());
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
        verify_audio_payload(path, staged_path, &ext)?;
    } else if ext == "flac" {
        {
            let mut flac = metaflac::Tag::read_from_path(staged_path)
                .map_err(|e| format!("Failed to read FLAC tags: {e}"))?;
            {
                let comments = flac.vorbis_comments_mut();
                if let Some(ref t) = metadata.title {
                    comments.set_title(vec![t.clone()]);
                }
                if let Some(ref a) = metadata.artist {
                    comments.set_artist(vec![a.clone()]);
                }
                if let Some(ref aa) = metadata.album_artist {
                    if !aa.trim().is_empty() {
                        comments.set("ALBUMARTIST", vec![aa.trim().to_string()]);
                    }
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
                if let Some(tr) = metadata.track_number {
                    if tr > 0 {
                        comments.set("TRACKNUMBER", vec![tr.to_string()]);
                    }
                }
                if let Some(bpm) = metadata.bpm {
                    comments.set("BPM", vec![bpm.to_string()]);
                }
                if let Some(ref key) = metadata.musical_key {
                    comments.set("INITIALKEY", vec![key.clone()]);
                }
                if let Some(ref comment) = metadata.comment {
                    comments.set("COMMENT", vec![comment.clone()]);
                }
                if let Some(ref lrc) = metadata.lrc_lyrics {
                    comments.set("LYRICS", vec![lrc.clone()]);
                }
            }
            if let Some(ref bytes) = cover_art_bytes {
                let mime = metadata
                    .cover_art_mime
                    .clone()
                    .unwrap_or_else(|| "image/jpeg".to_string());
                flac.remove_picture_type(metaflac::block::PictureType::CoverFront);
                flac.add_picture(
                    mime,
                    metaflac::block::PictureType::CoverFront,
                    bytes.clone(),
                );
            }
            flac.save()
                .map_err(|e| format!("Failed to write FLAC tags: {e}"))?;
        }
        verify_audio_payload(path, staged_path, &ext)?;
    } else {
        write_lofty_tags(path, staged_path, &metadata, cover_art_bytes.as_ref())?;
    }

    if !same_file_snapshot(&before_snap, &regular_file_snapshot(path)?) {
        return Err("Source file changed externally during tag write; aborted safely".into());
    }

    std::fs::rename(staged_path, path)
        .map_err(|e| format!("Failed to replace audio file: {e}"))?;

    if let Some(lyrics) = staged_lyrics {
        std::fs::rename(&lyrics.0, &lyrics_path)
            .map_err(|e| format!("Audio was updated, but lyrics could not be replaced: {e}"))?;
    }
    if let Some(artwork) = staged_artwork {
        std::fs::rename(&artwork.0, &artwork_path)
            .map_err(|e| format!("Audio was updated, but artwork could not be replaced: {e}"))?;
    }

    Ok(())
}

#[tauri::command]
pub fn write_audio_tags(
    file_path: String,
    metadata: TagPayload,
    backup_before_write: Option<bool>,
) -> Result<(), String> {
    let should_backup =
        backup_before_write.unwrap_or_else(|| BACKUP_BEFORE_TAG_WRITE.load(Ordering::Relaxed));
    write_audio_tags_impl(file_path, metadata, true, true, should_backup)
}

#[tauri::command]
pub fn rewrite_and_archive_track(payload: RewriteAndArchivePayload) -> Result<RewriteResult, String> {
    let source = resolve_audio_file_path(&payload.file_path)
        .ok_or_else(|| format!("Target audio file does not exist on disk: {}", payload.file_path))?;
    if std::fs::symlink_metadata(&source)
        .map_err(|e| e.to_string())?
        .file_type()
        .is_symlink()
    {
        return Err("Cannot safely replace a symbolic-link audio file".into());
    }
    let ext = source
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    if !is_writable_container_ext(&ext) {
        return Err(format!(
            "UNSUPPORTED_CONTAINER: Writing audio tags is not supported for .{ext} containers. Convert to FLAC in Media Health to embed tags on disk."
        ));
    }
    if let Some(ref data) = payload.metadata.cover_art_base64 {
        base64::engine::general_purpose::STANDARD
            .decode(data.trim())
            .map_err(|e| format!("Invalid cover art: {e}"))?;
    }
    let root = payload
        .root_folder_path
        .as_ref()
        .map(|s| resolve_audio_folder_path(s).unwrap_or_else(|| PathBuf::from(s)))
        .unwrap_or_else(|| {
            source
                .parent()
                .unwrap_or_else(|| Path::new("."))
                .to_path_buf()
        });
    if !root.is_dir() {
        return Err(format!(
            "Root library directory does not exist: {}",
            root.display()
        ));
    }
    let original_name = source
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or("Invalid source filename")?;
    let stem = source
        .file_stem()
        .and_then(|s| s.to_str())
        .ok_or("Invalid source filename")?;
    let name = if let Some(ref requested) = payload.target_file_name {
        let sanitized: String = requested
            .chars()
            .map(|c| match c {
                '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
                other => other,
            })
            .collect();
        if sanitized.trim().is_empty() || sanitized == "." || sanitized == ".." {
            return Err("Invalid destination filename".into());
        }
        if sanitized.to_lowercase().ends_with(&format!(".{ext}")) {
            sanitized
        } else {
            format!("{sanitized}.{ext}")
        }
    } else {
        original_name.to_string()
    };
    let dest = root.join(name);
    let same_file = dest == source
        || (dest.exists() && std::fs::canonicalize(&dest).ok() == std::fs::canonicalize(&source).ok());
    if !same_file && dest.exists() {
        return Err(format!("Destination already exists: {}", dest.display()));
    }

    let create_backup = payload
        .backup_before_write
        .unwrap_or_else(|| BACKUP_BEFORE_TAG_WRITE.load(Ordering::Relaxed));

    let archived_path: Option<PathBuf> = if create_backup {
        let duplicates = root.join("duplicates");
        std::fs::create_dir_all(&duplicates)
            .map_err(|e| format!("Cannot create duplicates folder: {e}"))?;
        let mut version = 0u64;
        let archived = loop {
            let name = if version == 0 {
                original_name.to_string()
            } else {
                format!("{stem} ({version}).{ext}")
            };
            let candidate = duplicates.join(name);
            match std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&candidate)
            {
                Ok(mut output) => {
                    let result = File::open(&source)
                        .and_then(|mut input| std::io::copy(&mut input, &mut output))
                        .and_then(|_| output.sync_all());
                    if let Err(e) = result {
                        let _ = std::fs::remove_file(&candidate);
                        return Err(format!("Cannot archive original: {e}"));
                    }
                    break candidate;
                }
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => version += 1,
                Err(e) => return Err(format!("Cannot archive original: {e}")),
            }
        };
        Some(archived)
    } else {
        None
    };

    if !same_file {
        let mut output = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&dest)
            .map_err(|e| format!("Cannot create destination: {e}"))?;
        let result = File::open(&source).and_then(|mut input| {
            std::io::copy(&mut input, &mut output)?;
            output.set_permissions(input.metadata()?.permissions())?;
            output.sync_all()
        });
        if let Err(e) = result {
            let _ = std::fs::remove_file(&dest);
            return Err(format!("Cannot copy destination: {e}"));
        }
    }
    let write_lyrics = payload.create_sidecar_lrc.unwrap_or(true) && payload.metadata.lrc_lyrics.is_some();
    let write_cover =
        payload.create_sidecar_cover.unwrap_or(true) && payload.metadata.cover_art_base64.is_some();
    let cover_ext = if payload
        .metadata
        .cover_art_mime
        .as_deref()
        .unwrap_or("")
        .contains("png")
    {
        "png"
    } else {
        "jpg"
    };
    write_audio_tags_impl(
        dest.to_string_lossy().into_owned(),
        payload.metadata,
        write_lyrics,
        write_cover,
        false, // Backup already created once above if create_backup is true
    )
    .map_err(|e| {
        format!(
            "Could not finish rewriting; original is still available at {}: {e}",
            source.display()
        )
    })?;
    if !same_file {
        std::fs::remove_file(&source).map_err(|e| {
            format!(
                "Updated copy saved at {}, but original could not be removed: {e}",
                dest.display()
            )
        })?;
    }
    Ok(RewriteResult {
        success: true,
        archived_duplicate_path: archived_path.map(|p| p.to_string_lossy().into_owned()),
        new_audio_path: dest.to_string_lossy().into_owned(),
        new_lrc_path: write_lyrics.then(|| dest.with_extension("lrc").to_string_lossy().into_owned()),
        new_cover_path: write_cover.then(|| dest.with_extension(cover_ext).to_string_lossy().into_owned()),
        error: None,
    })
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
                "bajaate-tag-{}-{}",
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

    fn empty_payload() -> TagPayload {
        TagPayload {
            title: None,
            artist: None,
            album_artist: None,
            album: None,
            year: None,
            genre: None,
            bpm: None,
            track_number: None,
            musical_key: None,
            comment: None,
            lrc_lyrics: None,
            cover_art_base64: None,
            cover_art_mime: None,
        }
    }

    #[test]
    fn backup_keeps_every_version_without_overwriting() {
        let dir = TestDir::new();
        let source = dir.0.join("song.mp3");
        std::fs::write(&source, b"first").unwrap();
        backup_existing(&source).unwrap();
        std::fs::write(&source, b"second").unwrap();
        backup_existing(&source).unwrap();
        assert_eq!(
            std::fs::read(dir.0.join("duplicates/song.mp3.1.bak")).unwrap(),
            b"first"
        );
        assert_eq!(
            std::fs::read(dir.0.join("duplicates/song.mp3.2.bak")).unwrap(),
            b"second"
        );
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
            file_path: source.to_string_lossy().into_owned(),
            root_folder_path: Some(dir.0.to_string_lossy().into_owned()),
            target_file_name: None,
            create_sidecar_lrc: None,
            create_sidecar_cover: None,
            backup_before_write: Some(true),
            metadata: empty_payload(),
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
        let mut payload = empty_payload();
        payload.title = Some("New title".into());
        payload.lrc_lyrics = Some("[00:01.00]Line".into());
        write_audio_tags(source.to_string_lossy().into_owned(), payload, Some(true)).unwrap();
        assert_eq!(
            id3::Tag::read_from_path(&source).unwrap().title(),
            Some("New title")
        );
        assert_eq!(
            std::fs::read(dir.0.join("duplicates/song.mp3.1.bak")).unwrap(),
            before
        );
        assert_eq!(
            std::fs::read_to_string(dir.0.join("song.lrc")).unwrap(),
            "[00:01.00]Line"
        );
    }

    #[test]
    fn tag_write_rejects_consumed_payload_and_wrong_container() {
        let dir = TestDir::new();
        for (name, bytes) in [
            (
                "bad.mp3",
                vec![
                    b'I', b'D', b'3', 3, 0, 0, 0, 0, 0, 8, 0xff, 0xfb, 0x90, 0, 1, 2, 3, 4,
                ],
            ),
            ("wrong.mp3", b"fLaCnot-an-mp3".to_vec()),
        ] {
            let path = dir.0.join(name);
            std::fs::write(&path, &bytes).unwrap();
            let mut metadata = empty_payload();
            metadata.title = Some("New".into());
            assert!(write_audio_tags(path.to_string_lossy().into_owned(), metadata, Some(true)).is_err());
            assert_eq!(std::fs::read(path).unwrap(), bytes);
        }
    }

    #[test]
    fn lofty_writes_and_preserves_m4a_fixture() {
        let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/aac-tail-moov.m4a");
        if !fixture.exists() {
            return;
        }
        let dir = TestDir::new();
        let target = dir.0.join("test.m4a");
        std::fs::copy(&fixture, &target).unwrap();
        let mut payload = empty_payload();
        payload.title = Some("Updated M4A Title".into());
        payload.artist = Some("Test Artist".into());
        payload.track_number = Some(4);
        write_audio_tags(target.to_string_lossy().into_owned(), payload, Some(false)).unwrap();
        assert!(!dir.0.join("duplicates").exists());
        let reread = lofty::read_from_path(&target).unwrap();
        let tag = reread.primary_tag().unwrap();
        assert_eq!(tag.title().as_deref(), Some("Updated M4A Title"));
        assert_eq!(tag.artist().as_deref(), Some("Test Artist"));
        assert_eq!(tag.track(), Some(4));
        assert!(open_decoder(File::open(&target).unwrap()).is_ok());
    }

    #[test]
    fn unsupported_containers_return_explicit_prefix() {
        let dir = TestDir::new();
        let path = dir.0.join("sample.wma");
        std::fs::write(&path, b"dummy").unwrap();
        let mut payload = empty_payload();
        payload.title = Some("Test".into());
        let err = write_audio_tags(path.to_string_lossy().into_owned(), payload, Some(false)).unwrap_err();
        assert!(err.starts_with("UNSUPPORTED_CONTAINER:"));
    }

    #[test]
    fn writable_container_check_handles_case_and_rejects_unsupported_formats() {
        assert!(is_writable_container_ext("MP3"));
        assert!(is_writable_container_ext("FlAc"));
        assert!(is_writable_container_ext("M4A"));
        assert!(!is_writable_container_ext("wma"));
        assert!(!is_writable_container_ext("txt"));
    }
}
