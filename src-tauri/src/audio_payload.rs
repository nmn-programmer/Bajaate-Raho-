//! Only classify what a file boundary proves. An unrecognized header or a short
//! valid recording is not evidence that the audio is missing.
use serde::Serialize;
use std::io::{Read, Seek, SeekFrom};

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PayloadStatus {
    Empty,
    TagsOnly,
    TruncatedTag,
}

pub fn inspect<R: Read + Seek>(reader: &mut R, len: u64) -> std::io::Result<Option<PayloadStatus>> {
    if len == 0 { return Ok(Some(PayloadStatus::Empty)); }
    if len < 10 { return Ok(None); }
    let mut header = [0; 10];
    reader.read_exact(&mut header)?;
    reader.seek(SeekFrom::Start(0))?;
    if &header[..3] != b"ID3" || !(2..=4).contains(&header[3]) || header[6..].iter().any(|b| b & 0x80 != 0) {
        return Ok(None);
    }
    let size = header[6..].iter().fold(0u64, |value, byte| (value << 7) | u64::from(*byte));
    let footer = if header[3] == 4 && header[5] & 0x10 != 0 { 10 } else { 0 };
    let end = 10 + size + footer;
    Ok(match end.cmp(&len) {
        std::cmp::Ordering::Greater => Some(PayloadStatus::TruncatedTag),
        std::cmp::Ordering::Equal => Some(PayloadStatus::TagsOnly),
        std::cmp::Ordering::Less => None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;
    #[test]
    fn distinguishes_exhausted_tags_from_audio_after_tag() {
        for (data, expected) in [
            (&b""[..], Some(PayloadStatus::Empty)),
            (&b"ID3\x03\0\0\0\0\0\x01a"[..], Some(PayloadStatus::TagsOnly)),
            (&b"ID3\x03\0\0\0\0\0\x02a"[..], Some(PayloadStatus::TruncatedTag)),
            (&b"ID3\x03\0\0\0\0\0\x01ab"[..], None),
            (&b"ID3\x04\0\x10\0\0\0\0abcdefghij"[..], Some(PayloadStatus::TagsOnly)),
        ] {
            let mut reader = Cursor::new(data);
            assert_eq!(inspect(&mut reader, data.len() as u64).unwrap(), expected);
            assert_eq!(reader.position(), 0);
        }
    }
}
