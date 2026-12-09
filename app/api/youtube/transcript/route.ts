/*
 * Handle GET requests for `/api/youtube/transcript`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';

interface SubtitleSegment {
  start: number;
  dur: number;
  text: string;
}

/**
 * Parses XML timedtext output from YouTube closed captions into SubtitleSegment array
 */
function parseTimedTextXml(xmlText: string): SubtitleSegment[] {
  const segments: SubtitleSegment[] = [];
  const textRegex = /<text\s+start="([\d\.]+)"\s+dur="([\d\.]+)"[^>]*>([\s\S]*?)<\/text>/gi;
  let match;

  while ((match = textRegex.exec(xmlText)) !== null) {
    const start = parseFloat(match[1]);
    const dur = parseFloat(match[2]);
    let rawContent = match[3] || '';

    // Decode HTML entities
    const decodedText = rawContent
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/<[^>]+>/g, '') // Strip inline tags like <span> or <font>
      .replace(/\n/g, ' ')
      .trim();

    if (decodedText.length > 0) {
      segments.push({ start, dur, text: decodedText });
    }
  }

  return segments;
}

/**
 * Formats subtitle segments into standard LRC synchronized lyrics [mm:ss.xx]
 */
function convertSegmentsToLrc(segments: SubtitleSegment[]): string {
  if (!segments || segments.length === 0) return '';

  const lrcLines: string[] = [];
  for (const seg of segments) {
    const minutes = Math.floor(seg.start / 60)
      .toString()
      .padStart(2, '0');
    const seconds = Math.floor(seg.start % 60)
      .toString()
      .padStart(2, '0');
    const hundredths = Math.floor((seg.start % 1) * 100)
      .toString()
      .padStart(2, '0');

    lrcLines.push(`[${minutes}:${seconds}.${hundredths}] ${seg.text}`);
  }

  return lrcLines.join('\n');
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const videoId = searchParams.get('v');

    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return NextResponse.json(
        { success: false, error: 'Valid 11-character YouTube video ID parameter "v" is required.' },
        { status: 400 }
      );
    }

    // 1. Fetch YouTube video page to extract captionTracks metadata
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const pageRes = await fetch(watchUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(6000),
    });

    if (!pageRes.ok) {
      return NextResponse.json(
        { success: false, error: 'Failed to access YouTube video page for subtitles.' },
        { status: 502 }
      );
    }

    const html = await pageRes.text();

    // Extract captionTracks JSON from ytInitialPlayerResponse
    const playerResponseMatch = html.match(/ytInitialPlayerResponse\s*=\s*({.+?});/);
    let captionTracks: Array<{ baseUrl: string; languageCode: string; name?: { simpleText?: string } }> = [];

    if (playerResponseMatch && playerResponseMatch[1]) {
      try {
        const playerResponse = JSON.parse(playerResponseMatch[1]);
        captionTracks =
          playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
      } catch (pErr) {
        console.warn('Failed to parse ytInitialPlayerResponse:', pErr);
      }
    }

    // Fallback regex search for captionTracks if JSON match failed
    if (captionTracks.length === 0) {
      const captionTracksMatch = html.match(/"captionTracks"\s*:\s*(\[.+?\])/);
      if (captionTracksMatch && captionTracksMatch[1]) {
        try {
          captionTracks = JSON.parse(captionTracksMatch[1]);
        } catch (cErr) {
          console.warn('Failed to parse captionTracks fallback regex:', cErr);
        }
      }
    }

    if (captionTracks.length === 0) {
      return NextResponse.json({
        success: true,
        hasCaptions: false,
        source: 'YouTube Closed Captions unavailable for this video',
        lrcLyrics: '',
      });
    }

    // Prefer English captions first, otherwise pick first available track
    const selectedTrack =
      captionTracks.find((t) => t.languageCode?.startsWith('en')) || captionTracks[0];

    if (!selectedTrack?.baseUrl) {
      return NextResponse.json({
        success: true,
        hasCaptions: false,
        source: 'No valid subtitle URL found',
        lrcLyrics: '',
      });
    }

    // 2. Fetch the XML timedtext track
    const xmlRes = await fetch(selectedTrack.baseUrl, {
      signal: AbortSignal.timeout(5000),
    });

    if (!xmlRes.ok) {
      return NextResponse.json({
        success: true,
        hasCaptions: false,
        source: 'Failed to download caption XML from YouTube',
        lrcLyrics: '',
      });
    }

    const xmlText = await xmlRes.text();
    const segments = parseTimedTextXml(xmlText);
    const lrcLyrics = convertSegmentsToLrc(segments);

    return NextResponse.json({
      success: true,
      hasCaptions: segments.length > 0,
      language: selectedTrack.languageCode || 'en',
      segmentCount: segments.length,
      source: `YouTube Timed-Text CC (${selectedTrack.languageCode || 'Auto'})`,
      lrcLyrics,
      plainLyrics: segments.map((s) => s.text).join('\n'),
    });
  } catch (err: any) {
    console.error('YouTube transcript extraction error:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to extract YouTube transcript' },
      { status: 500 }
    );
  }
}
