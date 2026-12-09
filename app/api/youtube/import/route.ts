/*
 * Handle POST requests for `/api/youtube/import`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { Track } from '@/types/audio';

// Extract YouTube Video ID from any valid YouTube URL or raw ID
function extractYouTubeVideoId(urlOrId: string): string | null {
  if (!urlOrId || typeof urlOrId !== 'string') return null;
  const trimmed = urlOrId.trim();

  // If it's already a clean 11-character video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  // Regex covering youtube.com/watch?v=, youtu.be/, music.youtube.com/watch?v=, youtube.com/embed/, youtube.com/shorts/
  const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/|music\.youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/;
  const match = trimmed.match(regex);
  return match ? match[1] : null;
}

// Clean title noise commonly found in YouTube music video titles
function cleanYouTubeTitleAndArtist(rawTitle: string, channelName: string): { title: string; artist: string } {
  let cleaned = rawTitle
    .replace(/[\(\[\{]?(?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|hd|4k|mv|visualizer|stream)|music\s*video|audio|lyrics?|remaster(?:ed)?|4k|hd|hq|live\s*(?:at\s*[^)\]]+)?|video\s*clip)[\)\]\}]?/gi, '')
    .replace(/\s*\|\s*.*$/g, '') // remove trailing brand separators like " | Sony Music India"
    .replace(/\s+/g, ' ')
    .trim();

  let artist = channelName
    .replace(/ - Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/Official Channel$/i, '')
    .replace(/Records$/i, '')
    .trim() || 'YouTube Artist';

  // Check if title has "Artist - Song Title" pattern
  if (cleaned.includes(' - ')) {
    const parts = cleaned.split(' - ');
    if (parts.length >= 2) {
      const parsedArtist = parts[0].trim();
      const parsedTitle = parts.slice(1).join(' - ').trim();
      if (parsedArtist && parsedTitle) {
        artist = parsedArtist;
        cleaned = parsedTitle;
      }
    }
  } else if (cleaned.includes(' : ')) {
    const parts = cleaned.split(' : ');
    if (parts.length >= 2) {
      const parsedArtist = parts[0].trim();
      const parsedTitle = parts.slice(1).join(' : ').trim();
      if (parsedArtist && parsedTitle) {
        artist = parsedArtist;
        cleaned = parsedTitle;
      }
    }
  }

  // Final trim of quotes
  cleaned = cleaned.replace(/^["'“”]+|["'“”]+$/g, '').trim();

  return {
    title: cleaned || rawTitle,
    artist: artist || 'YouTube Artist',
  };
}

function parseIsoDuration(iso: string): number {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseInt(match[3] || '0', 10);
  return hours * 3600 + minutes * 60 + seconds;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { url } = body;

    if (!url) {
      return NextResponse.json(
        { error: 'Please provide a YouTube video URL or ID' },
        { status: 400 }
      );
    }

    const videoId = extractYouTubeVideoId(url);
    if (!videoId) {
      return NextResponse.json(
        { error: 'Invalid YouTube link. Please paste a valid YouTube or YouTube Music video URL (e.g., https://youtu.be/... or https://youtube.com/watch?v=...)' },
        { status: 400 }
      );
    }

    let rawTitle = 'YouTube Audio Track';
    let authorName = 'YouTube';
    let durationSec = 210;
    let coverArt = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    let year = new Date().getFullYear();

    // 1. Fetch metadata from official YouTube oEmbed API
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
      const oembedRes = await fetch(oembedUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 BajaateRaho/2.0' },
        next: { revalidate: 3600 },
      });

      if (oembedRes.ok) {
        const data = await oembedRes.json();
        if (data.title) rawTitle = data.title;
        if (data.author_name) authorName = data.author_name;
        if (data.thumbnail_url) coverArt = data.thumbnail_url;
      }
    } catch (e) {
      console.warn('oEmbed fetch failed:', e);
    }

    // 2. Fetch watch page to extract exact duration & high-def attributes
    try {
      const pageRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        next: { revalidate: 3600 },
      });

      if (pageRes.ok) {
        const html = await pageRes.text();
        
        // Match duration in ISO format: itemprop="duration" content="PT3M33S"
        const isoMatch = html.match(/itemprop="duration"\s+content="([^"]+)"/i);
        if (isoMatch && isoMatch[1]) {
          const parsed = parseIsoDuration(isoMatch[1]);
          if (parsed > 0) durationSec = parsed;
        }

        // Match approxDurationMs: "approxDurationMs":"213000"
        if (durationSec === 210) {
          const msMatch = html.match(/"approxDurationMs"\s*:\s*"(\d+)"/);
          if (msMatch && msMatch[1]) {
            const parsed = Math.round(parseInt(msMatch[1], 10) / 1000);
            if (parsed > 0) durationSec = parsed;
          }
        }

        // Match lengthSeconds: "lengthSeconds":"213"
        if (durationSec === 210) {
          const lenMatch = html.match(/"lengthSeconds"\s*:\s*"(\d+)"/);
          if (lenMatch && lenMatch[1]) {
            const parsed = parseInt(lenMatch[1], 10);
            if (parsed > 0) durationSec = parsed;
          }
        }
      }
    } catch (e) {
      console.warn('Watch page scrape failed:', e);
    }

    // 3. High-res thumbnail preference: maxresdefault is 1280x720
    const maxResUrl = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
    try {
      const imgCheck = await fetch(maxResUrl, { method: 'HEAD' });
      if (imgCheck.ok && imgCheck.status === 200) {
        coverArt = maxResUrl;
      }
    } catch {
      // Keep oembed / hqdefault
    }

    // 4. Clean up the title & artist
    const { title, artist } = cleanYouTubeTitleAndArtist(rawTitle, authorName);

    // 5. Generate structured Track object matching application schema (treated identically to regular songs)
    const trackId = `yt_${videoId}`;
    const formattedTrack: Track = {
      id: trackId,
      youtubeId: videoId,
      sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
      youtubeChannel: authorName,
      title: title,
      artist: artist,
      album: authorName || 'Various Artists',
      duration: durationSec,
      coverArt: coverArt,
      url: `/api/youtube/stream?v=${videoId}`,
      format: 'mp3',
      source: 'youtube',
      year: year,
      genre: 'Pop / Melodic',
      bpm: 120,
      energy: 0.8,
      mood: ['Melodic', 'Vibrant'],
      addedAt: new Date().toISOString(),
      isFavorite: false,
      lrcLyrics: `[00:00.00] ${title} - ${artist}\n[00:06.00] ${title}\n[00:15.00] Enjoying seamless audio playback!`,
    };

    return NextResponse.json({
      success: true,
      track: formattedTrack,
    });
  } catch (error: any) {
    console.error('YouTube import error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to process YouTube link. Please check the URL and try again.' },
      { status: 500 }
    );
  }
}
