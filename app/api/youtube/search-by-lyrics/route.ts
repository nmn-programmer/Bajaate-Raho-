/*
 * Handle POST requests for `/api/youtube/search-by-lyrics`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { verifyTrackWithItunes } from '@/lib/audio/catalogVerification';

interface SearchByLyricsRequest {
  lyricsSnippet: string;
  durationSec?: number;
  currentTitle?: string;
  keyConfig?: ApiKeyConfig;
}

export async function POST(req: NextRequest) {
  try {
    const body: SearchByLyricsRequest = await req.json();
    const { lyricsSnippet, durationSec, currentTitle, keyConfig } = body;

    if (!lyricsSnippet || lyricsSnippet.trim().length < 3) {
      return NextResponse.json(
        { success: false, error: 'Please provide at least a few words of lyrics.' },
        { status: 400 }
      );
    }

    const cleanLyrics = lyricsSnippet.trim();

    // Use Gemini with Google Search Grounding to find the YouTube Video ID and canonical song details
    const result = await executeWithFailover(
      keyConfig,
      async (ai, modelName) => {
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

        const response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });

        const parsed = parseJsonFromAiResponse<any>(response.text);
        return parsed;
      },
      'gemini-3.8-flash',
      'gemini-3.8-flash'
    );

    const matchData = result.data || {};
    let verifiedCoverArt: string | undefined;

    // Verify metadata & artwork against Apple Music store CDN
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
        console.warn('iTunes verification note in lyric search:', iErr);
      }
    }

    return NextResponse.json({
      success: true,
      queryLyrics: cleanLyrics,
      data: {
        title: matchData.matchedTitle || currentTitle,
        artist: matchData.matchedArtist,
        album: matchData.album,
        youtubeVideoId: matchData.youtubeVideoId,
        youtubeTitle: matchData.youtubeTitle,
        coverArtUrl: verifiedCoverArt || (matchData.youtubeVideoId ? `https://i.ytimg.com/vi/${matchData.youtubeVideoId}/hqdefault.jpg` : undefined),
        confidenceScore: matchData.confidenceScore || 88,
        reasoning: matchData.reasoning || `Matched via opening lyrics "${cleanLyrics}"`,
      },
      modelUsed: result.modelUsed,
    });
  } catch (err: any) {
    console.error('Lyric-first search error:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to search YouTube by lyrics.' },
      { status: 500 }
    );
  }
}
