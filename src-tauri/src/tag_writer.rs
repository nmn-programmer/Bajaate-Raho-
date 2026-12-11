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
use std::fs::{File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::library_scanner::{
    regular_file_snapshot, resolve_audio_file_path, resolve_audio_folder_path, same_file_snapshot,
};
use crate::native_decoder::open_decoder;
use crate::remote_bridge::{build_client, validate_remote_http_url};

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

#[derive(Debug, Deserialize)]
pub struct ExportAudioPayload {
    #[serde(rename = "outputFilePath")]
    pub output_file_path: String,
    #[serde(rename = "sourceFilePath")]
    pub source_file_path: Option<String>,
    #[serde(rename = "sourceUrl")]
    pub source_url: Option<String>,
    #[serde(rename = "audioBase64")]
    pub audio_base64: Option<String>,
    pub metadata: TagPayload,
}

#[derive(Debug, Serialize)]
pub struct ExportAudioResult {
    #[serde(rename = "outputFilePath")]
    pub output_file_path: String,
    #[serde(rename = "metadataEmbedded")]
    pub metadata_embedded: bool,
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
    matches!(ext.to_ascii_lowercase().as_str(), "mp3" | "flac") || is_lofty_supported_ext(ext)
}

fn is_exportable_audio_ext(ext: &str) -> bool {
    matches!(
        ext.to_ascii_lowercase().as_str(),
        "mp3"
            | "flac"
            | "wav"
            | "m4a"
            | "aac"
            | "ogg"
            | "opus"
            | "webm"
            | "wma"
            | "aiff"
            | "aif"
            | "alac"
            | "caf"
            | "mp4"
            | "m4b"
            | "oga"
    )
}

pub fn backup_existing(path: &Path) -> Result<(), String> {
    match std::fs::symlink_metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(format!("Cannot inspect {}: {e}", path.display())),
        Ok(m) if m.file_type().is_symlink() => {
            return Err(format!(
                "Cannot safely replace symbolic link: {}",
                path.display()
            ))
        }
        Ok(_) => {}
    }
    if !path.is_file() {
        return Err(format!("Not a regular file: {}", path.display()));
    }
    let parent = path.parent().ok_or("File has no parent directory")?;
    let backups = parent.join("duplicates");
    std::fs::create_dir_all(&backups).map_err(|e| format!("Cannot create backup folder: {e}"))?;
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
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("");
    for version in 1u64.. {
        let filename = if ext.is_empty() {
            format!(".bajaate-{}-{version}.tmp", std::process::id())
        } else {
            format!(".bajaate-{}-{version}.tmp.{ext}", std::process::id())
        };
        let staged = parent.join(filename);
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&staged)
        {
            Ok(mut output) => {
                let guard = StagedFile(staged);
                let mut input = File::open(path).map_err(|e| format!("Cannot open audio: {e}"))?;
                std::io::copy(&mut input, &mut output)
                    .map_err(|e| format!("Cannot stage audio: {e}"))?;
                let permissions = input.metadata().map_err(|e| e.to_string())?.permissions();
                output
                    .set_permissions(permissions)
                    .map_err(|e| e.to_string())?;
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
        if offset.checked_add(4).is_none_or(|n| n > length) {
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
            let size = (block[1] as u64) << 16 | (block[2] as u64) << 8 | block[3] as u64;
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
    lofty::read_from_path(staged_path).map_err(|e| {
        format!("Container failed post-write verification; original preserved: {e}")
    })?;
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

    std::fs::rename(staged_path, path).map_err(|e| format!("Failed to replace audio file: {e}"))?;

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

// Turn common Windows file errors into a reason and next step the user can act on.
fn explain_archive_io_error(path: &Path, error: &std::io::Error, is_source: bool) -> String {
    match (error.kind(), is_source) {
        (std::io::ErrorKind::NotFound, true) => format!(
            "The original audio file is no longer available at '{}'. It may have been moved, renamed, deleted, or its drive may be disconnected since the library was scanned. Reconnect the drive, use Sync & Refresh, or relink/re-import the track, then try again. No replacement was written.",
            path.display()
        ),
        (std::io::ErrorKind::NotFound, false) => format!(
            "The backup folder could not be reached at '{}'. Check that the music drive is connected, then try again. The original audio file was not replaced.",
            path.display()
        ),
        (std::io::ErrorKind::PermissionDenied, true) => format!(
            "Windows blocked access to the original audio file at '{}'. Check its folder permissions and close other apps that may be locking it, then try again.",
            path.display()
        ),
        (std::io::ErrorKind::PermissionDenied, false) => format!(
            "Windows blocked access to the backup location '{}'. Check that the folder is writable and that the music drive has free space, then try again. The original audio file was not replaced.",
            path.display()
        ),
        (_, true) => format!(
            "Could not read the original audio file at '{}': {error}. Check that the drive is connected and the file is accessible, then try again.",
            path.display()
        ),
        (_, false) => format!(
            "Could not create a backup at '{}': {error}. Check folder permissions and free disk space, then try again. The original audio file was not replaced.",
            path.display()
        ),
    }
}

#[tauri::command]
pub fn rewrite_and_archive_track(
    payload: RewriteAndArchivePayload,
) -> Result<RewriteResult, String> {
    let source = resolve_audio_file_path(&payload.file_path).ok_or_else(|| {
        format!(
            "Target audio file does not exist on disk: {}",
            payload.file_path
        )
    })?;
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
        || (dest.exists()
            && std::fs::canonicalize(&dest).ok() == std::fs::canonicalize(&source).ok());
    if !same_file && dest.exists() {
        return Err(format!("Destination already exists: {}", dest.display()));
    }

    let create_backup = payload
        .backup_before_write
        .unwrap_or_else(|| BACKUP_BEFORE_TAG_WRITE.load(Ordering::Relaxed));

    let archived_path: Option<PathBuf> = if create_backup {
        let duplicates = root.join("duplicates");
        std::fs::create_dir_all(&duplicates)
            .map_err(|e| explain_archive_io_error(&duplicates, &e, false))?;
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
                    let mut input = match File::open(&source) {
                        Ok(input) => input,
                        Err(error) => {
                            let _ = std::fs::remove_file(&candidate);
                            return Err(explain_archive_io_error(&source, &error, true));
                        }
                    };
                    // Read and write separately so a drive error is reported against the source,
                    // while a full or locked backup folder is reported against the destination.
                    let mut buffer = [0u8; 64 * 1024];
                    loop {
                        let bytes_read = match input.read(&mut buffer) {
                            Ok(0) => break,
                            Ok(count) => count,
                            Err(error) => {
                                let _ = std::fs::remove_file(&candidate);
                                return Err(explain_archive_io_error(&source, &error, true));
                            }
                        };
                        if let Err(error) = output.write_all(&buffer[..bytes_read]) {
                            let _ = std::fs::remove_file(&candidate);
                            return Err(explain_archive_io_error(&duplicates, &error, false));
                        }
                    }
                    if let Err(error) = output.sync_all() {
                        let _ = std::fs::remove_file(&candidate);
                        return Err(explain_archive_io_error(&duplicates, &error, false));
                    }
                    break candidate;
                }
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => version += 1,
                Err(e) => return Err(explain_archive_io_error(&duplicates, &e, false)),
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
    let write_lyrics =
        payload.create_sidecar_lrc.unwrap_or(true) && payload.metadata.lrc_lyrics.is_some();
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
        new_lrc_path: write_lyrics
            .then(|| dest.with_extension("lrc").to_string_lossy().into_owned()),
        new_cover_path: write_cover.then(|| {
            dest.with_extension(cover_ext)
                .to_string_lossy()
                .into_owned()
        }),
        error: None,
    })
}

fn archive_existing_export(path: &Path) -> Result<Option<PathBuf>, String> {
    let metadata = match std::fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => {
            return Err(format!(
                "Could not inspect the chosen save location: {error}"
            ))
        }
    };
    if metadata.file_type().is_symlink() {
        return Err(
            "The chosen save location is a symbolic link. Choose a regular file path instead."
                .into(),
        );
    }
    if !metadata.is_file() {
        return Err(
            "The chosen save location is not a regular file. Choose a filename instead.".into(),
        );
    }

    let parent = path
        .parent()
        .ok_or("The chosen save location has no parent folder")?;
    let duplicates = parent.join("duplicates");
    std::fs::create_dir_all(&duplicates)
        .map_err(|error| explain_archive_io_error(&duplicates, &error, false))?;
    let name = path
        .file_name()
        .and_then(|part| part.to_str())
        .ok_or("Invalid download filename")?;
    let stem = path
        .file_stem()
        .and_then(|part| part.to_str())
        .unwrap_or("audio");
    let ext = path
        .extension()
        .and_then(|part| part.to_str())
        .unwrap_or("");

    for version in 0u64.. {
        let archived_name = if version == 0 {
            name.to_string()
        } else if ext.is_empty() {
            format!("{stem} ({version})")
        } else {
            format!("{stem} ({version}).{ext}")
        };
        let archived_path = duplicates.join(archived_name);
        if archived_path.exists() {
            continue;
        }
        match std::fs::rename(path, &archived_path) {
            Ok(()) => return Ok(Some(archived_path)),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!(
                "Could not preserve the existing file in '{}': {error}. Close apps using that file and check folder permissions, then retry.",
                duplicates.display()
            )),
        }
    }

    Err("Could not choose a free backup filename for the existing download".into())
}

fn same_existing_path(left: &Path, right: &Path) -> bool {
    let left = std::fs::canonicalize(left).unwrap_or_else(|_| left.to_path_buf());
    let right = std::fs::canonicalize(right).unwrap_or_else(|_| right.to_path_buf());
    if cfg!(target_os = "windows") {
        left.to_string_lossy()
            .eq_ignore_ascii_case(&right.to_string_lossy())
    } else {
        left == right
    }
}

fn export_audio_with_tags_impl(payload: ExportAudioPayload) -> Result<ExportAudioResult, String> {
    const MAX_AUDIO_BYTES: u64 = 512 * 1024 * 1024;
    const MAX_BASE64_BYTES: usize = 128 * 1024 * 1024;

    let source_file_path = payload
        .source_file_path
        .filter(|path| !path.trim().is_empty());
    let source_url = payload.source_url.filter(|url| !url.trim().is_empty());
    let audio_base64 = payload
        .audio_base64
        .filter(|audio| !audio.trim().is_empty());
    let source_count = usize::from(source_file_path.is_some())
        + usize::from(source_url.is_some())
        + usize::from(audio_base64.is_some());
    if source_count != 1 {
        return Err("Choose one available audio source before exporting".into());
    }

    let output = PathBuf::from(payload.output_file_path.trim());
    let output_parent = output.parent().ok_or("Choose a filename inside a folder")?;
    if !output_parent.is_dir() {
        return Err(format!(
            "The save folder is no longer available: '{}'. Choose a folder that still exists and is writable.",
            output_parent.display()
        ));
    }
    let ext = output
        .extension()
        .and_then(|part| part.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !is_exportable_audio_ext(&ext) {
        return Err(format!(
            "The .{ext} format is not supported for audio export. Choose an MP3, M4A, FLAC, OGG, Opus, WAV, AAC, WebM, or AIFF filename."
        ));
    }

    let source_file = if let Some(file_path) = source_file_path {
        let source = resolve_audio_file_path(&file_path).ok_or_else(|| {
            format!(
                "The original audio file is no longer available at '{}'. It may have been moved, renamed, deleted, or its drive may be disconnected. Reconnect the drive, use Sync & Refresh, or relink/re-import the track, then try again.",
                file_path
            )
        })?;
        if std::fs::symlink_metadata(&source)
            .map_err(|error| format!("Could not inspect the original audio file: {error}"))?
            .file_type()
            .is_symlink()
        {
            return Err(
                "The original audio file is a symbolic link and cannot be safely exported".into(),
            );
        }
        if same_existing_path(&source, &output) {
            return Err(
                "Choose a new filename so the export does not replace the original library track"
                    .into(),
            );
        }
        let source_ext = source
            .extension()
            .and_then(|part| part.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if source_ext != ext {
            return Err(format!(
                "This track is a .{source_ext} file. Keep the .{source_ext} extension; changing the extension does not convert the audio format."
            ));
        }
        Some(source)
    } else {
        None
    };

    if let Some(source_url) = source_url.as_deref() {
        let _ = validate_remote_http_url(source_url, false)?;
    }

    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let mut stage_file = None;
    let mut stage_path = None;
    for attempt in 0..100u32 {
        let candidate = output_parent.join(format!(
            ".bajaate-download-{}-{nonce}-{attempt}.part.{ext}",
            std::process::id()
        ));
        match OpenOptions::new().write(true).create_new(true).open(&candidate) {
            Ok(file) => {
                stage_file = Some(file);
                stage_path = Some(candidate);
                break;
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!(
                "Could not prepare a temporary file in '{}': {error}. Check folder permissions and free disk space.",
                output_parent.display()
            )),
        }
    }
    let stage_path = stage_path.ok_or("Could not prepare a safe temporary download file")?;
    let _stage_guard = StagedFile(stage_path.clone());
    let mut stage_file = stage_file.ok_or("Could not open the temporary download file")?;

    let bytes_written = if let Some(source) = source_file {
        let input =
            File::open(&source).map_err(|error| explain_archive_io_error(&source, &error, true))?;
        std::io::copy(&mut input.take(MAX_AUDIO_BYTES + 1), &mut stage_file)
            .map_err(|error| format!("Could not copy the original audio file: {error}"))?
    } else if let Some(source_url) = source_url {
        let parsed_url = validate_remote_http_url(&source_url, false)?;
        let client = build_client(180)?;
        let response = client
            .get(parsed_url)
            .header("User-Agent", "Mozilla/5.0 BajaateRaho/5.2 Audio Export")
            .send()
            .map_err(|error| format!("Could not connect to the audio host: {error}. Check your connection or VPN and retry."))?;
        let status = response.status();
        if !status.is_success() {
            return Err(match status.as_u16() {
                401 | 403 | 410 => format!(
                    "The audio host rejected this link (HTTP {}). The temporary stream link may have expired or the track may be restricted. Retry so the app can request a fresh link; if it continues, this track is not available from the current provider.",
                    status.as_u16()
                ),
                404 => "The audio host no longer has this track (HTTP 404). Refresh the song details and try again.".into(),
                429 => "The audio host is rate-limiting downloads (HTTP 429). Wait a few minutes, then try again.".into(),
                code => format!("The audio host returned HTTP {code}. Check your connection and retry later."),
            });
        }
        let content_type = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .unwrap_or("")
            .to_ascii_lowercase();
        if content_type.contains("text/html") || content_type.contains("application/json") {
            return Err(format!(
                "The audio host returned {content_type} instead of audio. The stream may be restricted or expired; retry to refresh it, and check your network if it continues."
            ));
        }
        let detected_extension =
            if content_type.contains("audio/mp4") || content_type.contains("video/mp4") {
                Some("m4a")
            } else if content_type.contains("audio/webm") {
                Some("webm")
            } else if content_type.contains("audio/mpeg") {
                Some("mp3")
            } else if content_type.contains("audio/flac") {
                Some("flac")
            } else if content_type.contains("audio/ogg") {
                Some("ogg")
            } else if content_type.contains("audio/wav") || content_type.contains("audio/x-wav") {
                Some("wav")
            } else {
                None
            };
        if let Some(detected_extension) = detected_extension {
            // A mismatched suffix can make a complete download appear broken to other players.
            let extension_matches = ext == detected_extension
                || (detected_extension == "m4a" && matches!(ext.as_str(), "mp4" | "m4b" | "alac"));
            if !extension_matches {
                return Err(format!(
                    "The provider returned {content_type} audio, but the chosen filename ends in .{ext}. Retry and keep the provider's audio format (.{detected_extension}); the file was not saved."
                ));
            }
        }
        if response
            .content_length()
            .is_some_and(|size| size > MAX_AUDIO_BYTES)
        {
            return Err("This audio file exceeds the 512 MiB export limit".into());
        }
        std::io::copy(&mut response.take(MAX_AUDIO_BYTES + 1), &mut stage_file)
            .map_err(|error| format!("The audio stream ended before it could be saved: {error}. Check your connection and retry."))?
    } else if let Some(audio_base64) = audio_base64 {
        if audio_base64.len() > MAX_BASE64_BYTES * 2 {
            return Err("The cached audio exceeds the safe export size limit".into());
        }
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(audio_base64.trim())
            .map_err(|error| format!("The cached audio data is invalid: {error}"))?;
        if bytes.len() > MAX_BASE64_BYTES {
            return Err("The cached audio exceeds the 128 MiB export limit".into());
        }
        let mut audio_reader = bytes.as_slice();
        std::io::copy(&mut audio_reader, &mut stage_file)
            .map_err(|error| format!("Could not write cached audio to disk: {error}"))?
    } else {
        return Err("No audio source was available for export".into());
    };

    if bytes_written < 1024 {
        return Err("The source returned too little data to be a complete audio file. The track may be unavailable; refresh it and retry.".into());
    }
    if bytes_written > MAX_AUDIO_BYTES {
        return Err("This audio file exceeds the 512 MiB export limit".into());
    }
    stage_file
        .sync_all()
        .map_err(|error| format!("Could not finish writing the temporary download: {error}"))?;
    drop(stage_file);

    // Supported containers get embedded tags. Other accepted formats are still copied byte-for-byte.
    let metadata_embedded = is_writable_container_ext(&ext);
    if metadata_embedded {
        write_audio_tags_impl(
            stage_path.to_string_lossy().into_owned(),
            payload.metadata,
            false,
            false,
            false,
        )?;
    }

    let archived_existing = archive_existing_export(&output)?;
    if let Err(error) = std::fs::rename(&stage_path, &output) {
        if let Some(archived_path) = archived_existing {
            return match std::fs::rename(&archived_path, &output) {
                Ok(()) => Err(format!(
                    "The new audio file could not be saved: {error}. The previous file was restored. Check folder permissions and free disk space, then retry."
                )),
                Err(restore_error) => Err(format!(
                    "The new audio file could not be saved: {error}. The previous file is preserved in '{}', but Windows could not restore it automatically: {restore_error}.",
                    archived_path.display()
                )),
            };
        }
        return Err(format!(
            "Could not save the new audio file to '{}': {error}. Check folder permissions and free disk space, then retry.",
            output.display()
        ));
    }

    Ok(ExportAudioResult {
        output_file_path: output.to_string_lossy().into_owned(),
        metadata_embedded,
    })
}

/// Download or copy audio into a user-chosen file and embed tags when its format supports them.
#[tauri::command]
pub async fn export_audio_with_tags(
    payload: ExportAudioPayload,
) -> Result<ExportAudioResult, String> {
    tauri::async_runtime::spawn_blocking(move || export_audio_with_tags_impl(payload))
        .await
        .map_err(|error| error.to_string())?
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
            std::fs::read(dir.0.join("duplicates/song.mp3")).unwrap(),
            b"first"
        );
        assert_eq!(
            std::fs::read(dir.0.join("duplicates/song (2).mp3")).unwrap(),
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
            std::fs::read(dir.0.join("duplicates/song.mp3")).unwrap(),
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
            assert!(
                write_audio_tags(path.to_string_lossy().into_owned(), metadata, Some(true))
                    .is_err()
            );
            assert_eq!(std::fs::read(path).unwrap(), bytes);
        }
    }

    #[test]
    fn lofty_writes_and_preserves_m4a_fixture() {
        let fixture =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/aac-tail-moov.m4a");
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
        let err = write_audio_tags(path.to_string_lossy().into_owned(), payload, Some(false))
            .unwrap_err();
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
