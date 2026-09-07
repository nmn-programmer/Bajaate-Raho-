/**
 * Music Metadata Sanitizer for Bajaate Raho!
 * Cleans noisy YouTube video titles, file tags, and ripped audio names
 * to drastically increase search hit rates on Apple Music, Deezer, LRCLIB, and Gemini.
 */

export interface SanitizedTrackInfo {
  cleanTitle: string;
  cleanArtist: string;
  cleanAlbum: string;
  searchQuery: string;
  isCoverOrRemix: boolean;
  remixTag?: string;
}

export function cleanTrackMetadata(
  rawTitle: string = '',
  rawArtist: string = '',
  rawAlbum: string = ''
): SanitizedTrackInfo {
  let title = rawTitle.trim();
  let artist = rawArtist.trim();
  let album = rawAlbum.trim();
  let isCoverOrRemix = false;
  let remixTag: string | undefined;

  // 1. Remove common audio/video file extensions
  title = title.replace(/\.(mp3|wav|flac|m4a|aac|ogg|webm|opus|m4p)$/i, '');

  // 2. Remove video rip prefixes and IDs (e.g. y2mate.is -, yt_12345, etc.)
  title = title.replace(/^(?:yt_|y2mate(?:\.is|\.com)?\s*[-_]\s*)/i, '');

  // 3. Remove leading track sequence numbers (e.g. "01. ", "01 - ", "01_")
  title = title.replace(/^\d{1,3}[\s._-]+/, '');

  // 4. Detect cover / remix / acoustic tags before stripping
  const remixMatch = title.match(/\b(remix|acoustic|live|slowed\s*\+?\s*reverb|lofi|club mix|extended mix|vip|edit)\b/i);
  if (remixMatch) {
    isCoverOrRemix = true;
    remixTag = remixMatch[0];
  }

  // 5. If artist is empty or generic, check if title contains "Artist - Title" or "Artist : Title"
  if (!artist || artist.toLowerCase().includes('unknown') || artist === 'Local Audio') {
    const hyphenSplit = title.split(/\s+[-–—:]\s+/);
    if (hyphenSplit.length >= 2) {
      artist = hyphenSplit[0].trim();
      title = hyphenSplit.slice(1).join(' - ').trim();
    }
  }

  // 6. Strip YouTube clickbait and video metadata tags in brackets or parentheses
  title = title
    .replace(/\[(?:official\s*(?:music\s*)?video|official\s*audio|visualizer|lyric\s*video|audio|hq|hd|4k|1080p|mv|explicit|clean).*?\]/gi, '')
    .replace(/\((?:official\s*(?:music\s*)?video|official\s*audio|visualizer|lyric\s*video|audio|hq|hd|4k|1080p|mv|explicit|clean).*?\)/gi, '')
    .replace(/\b(?:official\s*video|official\s*audio|lyric\s*video|full\s*song|video\s*song)\b/gi, '');

  // 7. Strip featured artist suffixes from title (keep track clean)
  title = title
    .replace(/\s*[\(\[]\s*(?:feat\.?|ft\.?|featuring)\s+[^)\]]+[\)\]]/gi, '')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/gi, '');

  // 8. Clean artist string
  artist = artist
    .replace(/\s*-\s*Topic$/i, '') // Remove YouTube automatic "- Topic" suffix
    .replace(/\[.*?\]/g, '')
    .replace(/\s+(?:ft\.?|feat\.?)\s+.+$/i, '')
    .trim();

  // 9. Clean up extra punctuation, quotes, and multiple spaces
  title = title.replace(/^["'“”]+|["'“”]+$/g, '').replace(/\s{2,}/g, ' ').trim();
  artist = artist.replace(/^["'“”]+|["'“”]+$/g, '').replace(/\s{2,}/g, ' ').trim();

  // 10. Construct optimal search query
  const cleanTitle = title || rawTitle.trim();
  const cleanArtist = artist && !artist.toLowerCase().includes('unknown') ? artist : '';
  const searchQuery = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;

  return {
    cleanTitle,
    cleanArtist,
    cleanAlbum: album,
    searchQuery,
    isCoverOrRemix,
    remixTag,
  };
}
