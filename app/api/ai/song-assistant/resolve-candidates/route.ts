import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { verifyTrackWithItunes } from '@/lib/audio/catalogVerification';

interface ResolveCandidatesRequest {
  lyricsSnippet: string;
  currentTitle?: string;
  currentArtist?: string;
  duration?: number;
  languageHint?: string;
  keyConfig?: ApiKeyConfig;
}

export interface SongCandidate {
  id: string;
  title: string;
  artist: string;
  album?: string;
  year?: number;
  genre?: string;
  confidenceScore: number;
  matchedLyricsSnippet?: string;
  youtubeVideoId?: string;
  coverArtUrl?: string;
  previewAudioUrl?: string;
  whyMatched?: string;
  provenance: string;
}

// In-memory LRU cache to prevent rate-limit exhaustion on Gemini Free Tier
const candidateCache = new Map<string, { candidates: SongCandidate[]; timestamp: number }>();
const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes

export async function POST(req: NextRequest) {
  try {
    const body: ResolveCandidatesRequest = await req.json();
    const { lyricsSnippet, currentTitle, currentArtist, duration, languageHint, keyConfig } = body;

    const query = lyricsSnippet?.trim() || '';
    if (!query && !currentTitle) {
      return NextResponse.json(
        { success: false, error: 'Lyric snippet or title hint is required to resolve candidates.' },
        { status: 400 }
      );
    }

    const cacheKey = `${query.toLowerCase().replace(/[^\w\s]/g, '').slice(0, 80)}_${currentTitle || ''}_${currentArtist || ''}`;
    const cachedEntry = candidateCache.get(cacheKey);
    if (cachedEntry && Date.now() - cachedEntry.timestamp < CACHE_TTL_MS) {
      return NextResponse.json({
        success: true,
        candidates: cachedEntry.candidates,
        isCached: true,
        searchSummary: '⚡ Retrieved from instant memory cache (0ms).',
      });
    }

    const aiResult = await executeWithFailover(
      keyConfig,
      async (ai, modelName) => {
        const prompt = `You are a World-Class Discography Matcher and Music Archivist.
The user is trying to identify a song from these remembered or transcribed lyrics:

Lyrics Snippet:
"""
${query}
"""
${currentTitle ? `Raw Track Title Hint: "${currentTitle}"` : ''}
${currentArtist ? `Raw Track Artist Hint: "${currentArtist}"` : ''}
${duration ? `Track Approximate Duration: ${Math.round(duration)} seconds` : ''}
${languageHint ? `Detected Language: ${languageHint}` : ''}

Instructions:
1. Search Google across music databases (Genius, YouTube Official Audio, Spotify, Apple Music, Discogs) to identify the true canonical song(s) that feature these lyrics.
2. Return between 2 and 4 ranked candidate matches.
   - Candidate 1 MUST be the highest probability canonical original track.
   - Candidate 2/3 can be alternative well-known versions (e.g. Cover version, Acoustic, Remix, or a closely sounding different track).
3. Assign an honest confidence score (0 to 100) based on how strictly the lyrics match the verified song.
4. Quote the exact matched line from the song's official lyrics.

Return ONLY a valid JSON array of objects (no markdown fences, no preface):
[
  {
    "title": "Canonical Song Title",
    "artist": "Primary Artist / Band",
    "album": "Album or Single Name",
    "year": 2021,
    "genre": "Pop / Indie Rock / Bollywood / etc.",
    "confidenceScore": 95,
    "matchedLyricsSnippet": "Exact matched phrase from chorus or verse",
    "youtubeVideoId": "11_CHAR_ID",
    "whyMatched": "Exact match for chorus lyrics on Genius & official YouTube upload."
  }
]`;

        const response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });

        return parseJsonFromAiResponse<Array<{
          title: string;
          artist: string;
          album?: string;
          year?: number;
          genre?: string;
          confidenceScore?: number;
          matchedLyricsSnippet?: string;
          youtubeVideoId?: string;
          whyMatched?: string;
        }>>(response.text);
      },
      'gemini-3.5-flash',
      'gemini-3.5-flash'
    );

    const rawCandidates = Array.isArray(aiResult.data) ? aiResult.data : [];
    if (rawCandidates.length === 0) {
      return NextResponse.json({
        success: false,
        error: 'No matching song candidates found for this lyric snippet.',
      });
    }

    // Parallel catalog enrichment (Apple Music 30s preview + 1400x1400 artwork)
    const enrichedCandidates: SongCandidate[] = await Promise.all(
      rawCandidates.slice(0, 4).map(async (cand, index) => {
        let previewAudioUrl: string | undefined;
        let coverArtUrl: string | undefined;

        try {
          const itunesMatch = await verifyTrackWithItunes(cand.title, cand.artist, duration);
          if (itunesMatch) {
            if (itunesMatch.previewUrl) previewAudioUrl = itunesMatch.previewUrl;
            if (itunesMatch.coverArtUrl) coverArtUrl = itunesMatch.coverArtUrl;
          }
        } catch {
          // Ignore iTunes search error
        }

        // Fallback thumbnail from YouTube if available
        if (!coverArtUrl && cand.youtubeVideoId) {
          coverArtUrl = `https://i.ytimg.com/vi/${cand.youtubeVideoId}/hqdefault.jpg`;
        }

        return {
          id: `cand_${index}_${Date.now()}`,
          title: cand.title,
          artist: cand.artist,
          album: cand.album,
          year: typeof cand.year === 'number' ? cand.year : undefined,
          genre: cand.genre,
          confidenceScore: Math.min(99, Math.max(30, cand.confidenceScore ?? (index === 0 ? 92 : 75 - index * 10))),
          matchedLyricsSnippet: cand.matchedLyricsSnippet || query.slice(0, 80),
          youtubeVideoId: cand.youtubeVideoId,
          coverArtUrl: coverArtUrl || `https://picsum.photos/seed/${encodeURIComponent(cand.title)}/400/400`,
          previewAudioUrl,
          whyMatched: cand.whyMatched || 'Matched lyrics via Google Search Grounding.',
          provenance: `${aiResult.modelUsed.replace('gemini-', 'Gemini ')} + Google Search`,
        };
      })
    );

    // Store in LRU cache
    candidateCache.set(cacheKey, {
      candidates: enrichedCandidates,
      timestamp: Date.now(),
    });

    return NextResponse.json({
      success: true,
      candidates: enrichedCandidates,
      isCached: false,
      searchSummary: `Found ${enrichedCandidates.length} candidate${enrichedCandidates.length === 1 ? '' : 's'} via Gemini Search Grounding.`,
      modelUsed: aiResult.modelUsed,
      keyLabel: aiResult.keyLabel,
    });
  } catch (error: any) {
    console.error('Resolve candidates API error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || 'Failed to resolve song candidates from lyrics.',
      },
      { status: 500 }
    );
  }
}
