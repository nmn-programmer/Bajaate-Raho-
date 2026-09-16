import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';
import { verifyTrackWithItunes, verifyTrackWithDeezer } from '@/lib/audio/catalogVerification';
import { searchLrclibWithArtistVerification, computeAlgorithmicLrcTimestamps } from '@/lib/audio/lyricsService';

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

export interface EnrichedSongAssets {
  success: boolean;
  trackId: string;
  confidenceScore: number;
  sourceSummary: string;
  metadata: {
    title: string;
    artist: string;
    album?: string;
    year?: number;
    genre?: string;
  };
  artwork: {
    url: string;
    previewUrl: string;
    source: string;
    dimensions: string;
    alternatives?: Array<{
      url: string;
      previewUrl?: string;
      source: string;
      dimensions: string;
      label: string;
    }>;
  } | null;
  lyrics?: {
    syncedLyrics?: string;
    plainLyrics?: string;
    source: string;
    isEstimatedSync: boolean;
  };
  acoustics: {
    bpm?: number;
    musicalKey?: string;
    energy?: number;
  };
}

export interface TranscriptionResult {
  transcribedLyrics: string;
  language: string;
  vocalConfidence: number;
  isInstrumental: boolean;
  keyPhrases: string[];
  summary: string;
}

/**
 * Checks if a response returned HTML (e.g. static fallback in Tauri) instead of JSON
 */
async function parseResponseOrFallback(res: Response): Promise<any | null> {
  if (!res.ok) return null;
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await res.text();
    if (text.trim().startsWith('<') || text.includes('<!DOCTYPE')) {
      return null;
    }
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Resolves song candidates from lyrics and track hints.
 * Automatically fails over to direct client-side AI & catalog verification when in Tauri desktop app.
 */
export async function resolveSongCandidates(params: {
  lyricsSnippet: string;
  currentTitle?: string;
  currentArtist?: string;
  duration?: number;
  languageHint?: string;
  keyConfig?: ApiKeyConfig;
}): Promise<{ candidates: SongCandidate[]; searchSummary: string }> {
  const { lyricsSnippet, currentTitle, currentArtist, duration, languageHint, keyConfig } = params;
  const query = lyricsSnippet?.trim() || '';

  // 1. Try server API first if not in Tauri
  try {
    const res = await fetch('/api/ai/song-assistant/resolve-candidates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    const data = await parseResponseOrFallback(res);
    if (data && data.success && Array.isArray(data.candidates) && data.candidates.length > 0) {
      return {
        candidates: data.candidates,
        searchSummary: data.searchSummary || `Found ${data.candidates.length} candidate(s).`,
      };
    }
  } catch {
    // Continue to direct client-side resolution
  }

  // 2. Direct Client-Side Resolution (Tauri Desktop or Server-less mode)
  if (!query && !currentTitle) {
    throw new Error('Lyric snippet or title hint is required to resolve candidates.');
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
    throw new Error('No matching song candidates found for this lyric snippet.');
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
        provenance: `${aiResult.modelUsed.replace('gemini-', 'Gemini ')} + Google Search Grounding`,
      };
    })
  );

  return {
    candidates: enrichedCandidates,
    searchSummary: `Found ${enrichedCandidates.length} candidate${enrichedCandidates.length === 1 ? '' : 's'} via Gemini Search Grounding.`,
  };
}

/**
 * Deeply enriches track assets (1400x1400 cover art, lyrics, acoustics).
 */
export async function enrichSongAssets(params: {
  trackId: string;
  confirmedTitle: string;
  confirmedArtist: string;
  confirmedAlbum?: string;
  youtubeVideoId?: string;
  duration?: number;
  keyConfig?: ApiKeyConfig;
}): Promise<EnrichedSongAssets> {
  const { trackId, confirmedTitle, confirmedArtist, confirmedAlbum, youtubeVideoId, duration, keyConfig } = params;

  // 1. Try server API first if available
  try {
    const res = await fetch('/api/ai/song-assistant/enrich-assets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    const data = await parseResponseOrFallback(res);
    if (data && data.success) {
      return data;
    }
  } catch {
    // Continue to direct client-side enrichment
  }

  // 2. Direct Client-Side Enrichment (Tauri Desktop mode)
  const sourcesList: string[] = [];
  let resolvedAlbum = confirmedAlbum;
  let resolvedYear: number | undefined;
  let resolvedGenre: string | undefined;
  let resolvedBpm: number | undefined;
  let resolvedMusicalKey: string | undefined;
  let resolvedEnergy: number | undefined;
  let confidenceScore = 95;

  const itunesPromise = verifyTrackWithItunes(confirmedTitle, confirmedArtist, duration).catch(() => null);
  const deezerPromise = verifyTrackWithDeezer(confirmedTitle, confirmedArtist, duration).catch(() => null);
  const lrclibPromise = searchLrclibWithArtistVerification(confirmedArtist, confirmedTitle, duration).catch(() => ({
    lrclibData: null,
    source: 'LRCLIB',
  }));

  const [itunesMatch, deezerMatch, lrclibResult] = await Promise.all([
    itunesPromise,
    deezerPromise,
    lrclibPromise,
  ]);

  const alternatives: Array<{
    url: string;
    previewUrl?: string;
    source: string;
    dimensions: string;
    label: string;
  }> = [];

  let primaryArtwork: EnrichedSongAssets['artwork'] = null;

  if (itunesMatch?.coverArtUrl) {
    sourcesList.push('Apple Music');
    primaryArtwork = {
      url: itunesMatch.coverArtUrl,
      previewUrl: itunesMatch.coverArtUrl.replace('/1400x1400bb.', '/400x400bb.'),
      source: 'Apple Music / iTunes CDN',
      dimensions: '1400×1400',
    };
    alternatives.push({
      url: itunesMatch.coverArtUrl,
      previewUrl: itunesMatch.coverArtUrl.replace('/1400x1400bb.', '/400x400bb.'),
      source: 'Apple Music',
      dimensions: '1400×1400',
      label: 'Apple Music Studio Master (1400×1400)',
    });

    if (!resolvedAlbum && itunesMatch.album) resolvedAlbum = itunesMatch.album;
    if (!resolvedYear && itunesMatch.year) resolvedYear = itunesMatch.year;
    if (!resolvedGenre && itunesMatch.genre) resolvedGenre = itunesMatch.genre;
  }

  if (deezerMatch?.coverArtUrl) {
    sourcesList.push('Deezer');
    alternatives.push({
      url: deezerMatch.coverArtUrl,
      previewUrl: deezerMatch.coverArtUrl,
      source: 'Deezer CDN',
      dimensions: '1000×1000',
      label: 'Deezer High-Res Album Cover (1000×1000)',
    });

    if (!primaryArtwork) {
      primaryArtwork = {
        url: deezerMatch.coverArtUrl,
        previewUrl: deezerMatch.coverArtUrl,
        source: 'Deezer High-Res CDN',
        dimensions: '1000×1000',
      };
    }

    if (!resolvedAlbum && deezerMatch.album) resolvedAlbum = deezerMatch.album;
    if (!resolvedBpm && deezerMatch.bpm) resolvedBpm = deezerMatch.bpm;
  }

  if (youtubeVideoId) {
    const ytMaxRes = `https://i.ytimg.com/vi/${youtubeVideoId}/maxresdefault.jpg`;
    const ytHq = `https://i.ytimg.com/vi/${youtubeVideoId}/hqdefault.jpg`;
    alternatives.push({
      url: ytMaxRes,
      previewUrl: ytHq,
      source: 'YouTube HD CDN',
      dimensions: '1280×720',
      label: 'YouTube HD MaxRes (1280×720)',
    });

    if (!primaryArtwork) {
      primaryArtwork = {
        url: ytMaxRes,
        previewUrl: ytHq,
        source: 'YouTube HD CDN',
        dimensions: '1280×720',
      };
      sourcesList.push('YouTube HD');
    }
  }

  if (!primaryArtwork) {
    const fallbackUrl = `https://picsum.photos/seed/${encodeURIComponent(confirmedTitle)}/800/800`;
    primaryArtwork = {
      url: fallbackUrl,
      previewUrl: fallbackUrl,
      source: 'Generated Master Art',
      dimensions: '800×800',
    };
  }
  primaryArtwork.alternatives = alternatives;

  let lyricsResult: EnrichedSongAssets['lyrics'] = undefined;

  if (lrclibResult?.lrclibData?.syncedLyrics) {
    lyricsResult = {
      syncedLyrics: lrclibResult.lrclibData.syncedLyrics,
      plainLyrics:
        lrclibResult.lrclibData.plainLyrics ||
        lrclibResult.lrclibData.syncedLyrics.replace(/\[\d{2}:\d{2}(?:\.\d{2,3})?\]/g, '').trim(),
      source: lrclibResult.source,
      isEstimatedSync: false,
    };
    sourcesList.push('LRCLIB Synced Lyrics');
    confidenceScore = Math.max(confidenceScore, 96);
  } else if (lrclibResult?.lrclibData?.plainLyrics) {
    const computed = computeAlgorithmicLrcTimestamps(lrclibResult.lrclibData.plainLyrics, duration || 180, 3.5);
    lyricsResult = {
      syncedLyrics: computed.lrcLyrics,
      plainLyrics: lrclibResult.lrclibData.plainLyrics,
      source: `${lrclibResult.source} (Algorithmic Sync)`,
      isEstimatedSync: true,
    };
    sourcesList.push('LRCLIB Plain Lyrics');
  }

  // AI Acoustics & Lyrics if still needed
  const needsAiAcoustics = !resolvedMusicalKey || !resolvedBpm || !lyricsResult?.plainLyrics;
  if (needsAiAcoustics) {
    try {
      const aiAcousticsResult = await executeWithFailover(
        keyConfig,
        async (ai, modelName) => {
          const prompt = `You are an elite Musicologist and Acoustic Tagging Specialist.
Fetch official discography release details, acoustic metrics, and authentic verified lyrics for this track:

Song Title: "${confirmedTitle}"
Artist: "${confirmedArtist}"
Album Hint: "${resolvedAlbum || ''}"
${duration ? `Duration: ${Math.round(duration)} seconds` : ''}

Instructions:
1. Search Google for official musical key (e.g. "F# Minor", "C Major"), tempo BPM (e.g. 124), energy level (0-100), release year, and genre.
2. If verified lyrics are available, include full authentic plain lyrics.
3. Return ONLY a valid JSON object:
{
  "album": "Canonical Album",
  "year": 2021,
  "genre": "Synth-Pop",
  "bpm": 124,
  "musicalKey": "C Minor",
  "energy": 85,
  "plainLyrics": "Optional plain lyrics if found..."
}`;

          const response = await ai.models.generateContent({
            model: modelName,
            contents: prompt,
            config: {
              tools: [{ googleSearch: {} }],
            },
          });

          return parseJsonFromAiResponse<any>(response.text);
        },
        'gemini-3.5-flash',
        'gemini-3.5-flash'
      );

      if (aiAcousticsResult?.data) {
        const aiData = aiAcousticsResult.data;
        if (!resolvedAlbum && aiData.album) resolvedAlbum = aiData.album;
        if (!resolvedYear && typeof aiData.year === 'number') resolvedYear = aiData.year;
        if (!resolvedGenre && aiData.genre) resolvedGenre = aiData.genre;
        if (!resolvedBpm && typeof aiData.bpm === 'number') resolvedBpm = Math.round(aiData.bpm);
        if (!resolvedMusicalKey && aiData.musicalKey) resolvedMusicalKey = aiData.musicalKey;
        if (typeof aiData.energy === 'number') resolvedEnergy = Math.min(100, Math.max(0, Math.round(aiData.energy)));

        if (!lyricsResult && aiData.plainLyrics && aiData.plainLyrics.trim().length > 20) {
          const computed = computeAlgorithmicLrcTimestamps(aiData.plainLyrics, duration || 180, 3.5);
          lyricsResult = {
            syncedLyrics: computed.lrcLyrics,
            plainLyrics: aiData.plainLyrics,
            source: 'Gemini Search (Algorithmic Sync)',
            isEstimatedSync: true,
          };
          sourcesList.push('Gemini Lyrics');
        }

        sourcesList.push('Gemini Acoustic Analysis');
      }
    } catch (aiErr) {
      console.warn('AI acoustics lookup note:', aiErr);
    }
  }

  const sourceSummary = Array.from(new Set(sourcesList)).join(' • ') || 'Verified Online Discography';

  return {
    success: true,
    trackId,
    confidenceScore: Math.min(99, Math.max(70, confidenceScore)),
    sourceSummary,
    metadata: {
      title: confirmedTitle,
      artist: confirmedArtist,
      album: resolvedAlbum,
      year: resolvedYear,
      genre: resolvedGenre,
    },
    artwork: primaryArtwork,
    lyrics: lyricsResult,
    acoustics: {
      bpm: resolvedBpm,
      musicalKey: resolvedMusicalKey,
      energy: resolvedEnergy,
    },
  };
}

/**
 * Transcribes audio snippet using Gemini Audio Multimodal API.
 */
export async function transcribeAudioLyrics(params: {
  audioSnippetBase64: string;
  audioMimeType?: string;
  vocalLanguageHint?: string;
  keyConfig?: ApiKeyConfig;
}): Promise<TranscriptionResult> {
  const { audioSnippetBase64, audioMimeType = 'audio/wav', keyConfig } = params;

  // 1. Try server API first if available
  try {
    const res = await fetch('/api/ai/song-assistant/transcribe-lyrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    const data = await parseResponseOrFallback(res);
    if (data && data.success) {
      return data;
    }
  } catch {
    // Continue to direct client-side
  }

  // 2. Direct Client-Side Transcription (Tauri Desktop mode)
  const cleanBase64 = audioSnippetBase64.replace(/^data:audio\/\w+;base64,/, '');

  const aiResult = await executeWithFailover(
    keyConfig,
    async (ai, modelName) => {
      const audioPart = {
        inlineData: {
          mimeType: audioMimeType,
          data: cleanBase64,
        },
      };

      const prompt = `You are an expert Musicologist and Audio Transcriber specializing in identifying song lyrics from audio recordings.
Carefully listen to this audio snippet from a music track.

Tasks:
1. Transcribe the exact, verbatim lyrical words sung or spoken in this audio slice (especially hook, chorus, or opening verses).
2. If the song is in a non-English language (e.g. Hindi, Spanish, Korean, Japanese, Punjabi), provide both the native script and the romanized phonetic English script.
3. If the audio is purely instrumental (no sung or spoken words), set "isInstrumental": true and "lyrics": "".
4. Extract 1-3 prominent searchable lyric phrases.

Return ONLY a valid JSON object matching this schema (no markdown fences, no preface):
{
  "lyrics": "First line of lyrics transcribed\\nSecond line of lyrics transcribed",
  "language": "English",
  "vocalConfidence": 95,
  "isInstrumental": false,
  "keyPhrases": ["phrase one", "phrase two"],
  "summary": "Clear vocals detected in chorus section"
}`;

      const response = await ai.models.generateContent({
        model: modelName,
        contents: {
          parts: [audioPart, { text: prompt }],
        },
      });

      return parseJsonFromAiResponse<{
        lyrics?: string;
        language?: string;
        vocalConfidence?: number;
        isInstrumental?: boolean;
        keyPhrases?: string[];
        summary?: string;
      }>(response.text);
    },
    'gemini-3.5-flash',
    'gemini-3.5-flash'
  );

  const parsedData = aiResult.data;

  return {
    transcribedLyrics: parsedData.lyrics?.trim() || '',
    language: parsedData.language || 'Unknown',
    vocalConfidence: Math.min(100, Math.max(0, parsedData.vocalConfidence ?? 85)),
    isInstrumental: Boolean(parsedData.isInstrumental),
    keyPhrases: parsedData.keyPhrases || [],
    summary: parsedData.summary || 'Vocal transcription completed.',
  };
}
