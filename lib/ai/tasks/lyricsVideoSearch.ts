/*
 * Provide lyrics video search logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `lib/ai/gemini/runtime.ts`, `lib/ai/json.ts`.
 */

import { runGemini } from '@/lib/ai/gemini/runtime';
import { parseJsonFromAiResponse } from '@/lib/ai/json';
import { verifyTrackWithItunes } from '@/lib/audio/catalogVerification';

export interface LyricsVideoSearchResult {
  success: boolean;
  queryLyrics: string;
  data: {
    title: string;
    artist?: string;
    album?: string;
    youtubeVideoId?: string;
    youtubeTitle?: string;
    coverArtUrl?: string;
    durationSec?: number;
    confidenceScore?: number;
    reasoning?: string;
  };
  keyUsed: string;
  modelUsed: string;
}

export async function runLyricsVideoSearchTask(
  lyricsSnippet: string,
  durationSec?: number,
  currentTitle?: string,
  signal?: AbortSignal
): Promise<LyricsVideoSearchResult> {
  const cleanLyrics = lyricsSnippet.trim();

  const prompt = `You are an expert music search engine. Find the exact YouTube official video, official audio, or topic video that matches these opening song lyrics:

OPENING LYRICS SNIPPET:
"${cleanLyrics}"

${durationSec ? `- Track Audio Duration: ~${Math.round(durationSec)} seconds` : ''}
${currentTitle ? `- Current File Title Clue: "${currentTitle}"` : ''}

TASK:
1. Search Google/YouTube specifically using the exact phrase of the lyrics: "${cleanLyrics}"
2. Identify the canonical Song Title, Primary Artist, Official Album, and YouTube Video ID (11-character ID like "dQw4w9WgXcQ").
3. Estimate confidence score (0-100) based on exact lyric match.

Return strictly a valid JSON object matching this schema:
{
  "matchedTitle": "Canonical Song Title",
  "matchedArtist": "Official Artist Name",
  "album": "Official Album Name",
  "youtubeVideoId": "11_CHAR_ID",
  "youtubeTitle": "Official Video Title on YouTube",
  "durationSec": 210,
  "confidenceScore": 95,
  "reasoning": "Matched verbatim opening lyric line on YouTube official audio"
}`;

  const result = await runGemini({
    feature: 'lyricsVideoSearch',
    request: () => ({
      prompt,
      googleSearch: true,
      responseMimeType: 'application/json',
    }),
    parse: (r) => parseJsonFromAiResponse<any>(r.text),
    signal,
  });

  const matchData = result.data || {};
  let verifiedCoverArt: string | undefined;

  if (matchData.matchedTitle && matchData.matchedArtist) {
    try {
      const itunesMatch = await verifyTrackWithItunes(
        matchData.matchedTitle,
        matchData.matchedArtist,
        durationSec
      );
      if (itunesMatch) {
        if (itunesMatch.coverArtUrl) verifiedCoverArt = itunesMatch.coverArtUrl;
        if (itunesMatch.album && !matchData.album) matchData.album = itunesMatch.album;
      }
    } catch (iErr) {
      console.warn('iTunes verification note in lyric video search:', iErr);
    }
  }

  return {
    success: true,
    queryLyrics: cleanLyrics,
    data: {
      title: matchData.matchedTitle || currentTitle || 'Unknown Title',
      artist: matchData.matchedArtist,
      album: matchData.album,
      youtubeVideoId: matchData.youtubeVideoId,
      youtubeTitle: matchData.youtubeTitle,
      coverArtUrl:
        verifiedCoverArt ||
        (matchData.youtubeVideoId ? `https://i.ytimg.com/vi/${matchData.youtubeVideoId}/hqdefault.jpg` : undefined),
      durationSec: matchData.durationSec || durationSec,
      confidenceScore: matchData.confidenceScore || 80,
      reasoning: matchData.reasoning,
    },
    keyUsed: result.keyLabel,
    modelUsed: result.model,
  };
}
