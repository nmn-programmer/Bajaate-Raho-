/*
 * Handle POST requests for `/api/ai/enrich`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { executeWithFailover, parseJsonFromAiResponse } from '@/lib/ai/geminiFailover';
import { ApiKeyConfig } from '@/types/audio';

interface InputTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
}

interface EnrichedTrack {
  id: string;
  title?: string;
  artist?: string;
  album?: string;
  year?: number | null;
  genre?: string | null;
  bpm?: number | null;
  energy?: number | null;
  musicalKey?: string | null;
  mood?: string[];
  lrcLyrics?: string | null;
  themeGradient?: string | null;
}

const CHUNK_SIZE = 12; // Maximum items per Gemini prompt to avoid token blowout and ID drift (Finding 8)

/**
 * Validates that the AI returned metadata is aligned with the original song title/artist.
 * Rejects hallucinations or mismatched songs where the AI swapped tracks.
 */
function isItemAligned(original: InputTrack, enriched: EnrichedTrack): boolean {
  if (!enriched || !enriched.id) return false;
  if (original.id !== enriched.id) return false;

  // Clean and check word overlap
  const origWords = `${original.title} ${original.artist}`
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const enrichedWords = `${enriched.title || ''} ${enriched.artist || ''}`
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  if (origWords.length === 0 || enrichedWords.length === 0) return true;

  // Check if there is at least one significant shared word between original and enriched
  const hasOverlap = origWords.some((w) => enrichedWords.includes(w));
  return hasOverlap;
}

function sanitizeEnrichedItem(original: InputTrack, item: any): EnrichedTrack {
  // Validate and clamp year
  let validYear: number | null = null;
  if (typeof item.year === 'number' && item.year >= 1900 && item.year <= 2030) {
    validYear = Math.round(item.year);
  } else if (typeof item.year === 'string') {
    const parsed = parseInt(item.year.slice(0, 4), 10);
    if (!isNaN(parsed) && parsed >= 1900 && parsed <= 2030) {
      validYear = parsed;
    }
  }

  // Validate and clamp BPM
  let validBpm: number | null = null;
  if (typeof item.bpm === 'number' && item.bpm >= 40 && item.bpm <= 250) {
    validBpm = Math.round(item.bpm);
  }

  // Validate and clamp energy
  let validEnergy: number | null = null;
  if (typeof item.energy === 'number') {
    validEnergy = Math.max(0, Math.min(100, Math.round(item.energy)));
  }

  // Validate mood array
  let validMood: string[] = [];
  if (Array.isArray(item.mood)) {
    validMood = item.mood
      .filter((m: any) => typeof m === 'string' && m.trim().length > 0)
      .slice(0, 5);
  }

  // Validate musical key
  let validKey: string | null = null;
  if (typeof item.musicalKey === 'string' && item.musicalKey.trim().length > 0) {
    validKey = item.musicalKey.trim().slice(0, 10);
  }

  return {
    id: original.id,
    title: typeof item.title === 'string' && item.title.trim() ? item.title.trim() : original.title,
    artist: typeof item.artist === 'string' && item.artist.trim() ? item.artist.trim() : original.artist,
    album: typeof item.album === 'string' && item.album.trim() ? item.album.trim() : original.album,
    genre: typeof item.genre === 'string' && item.genre.trim() ? item.genre.trim() : original.genre,
    year: validYear,
    bpm: validBpm,
    energy: validEnergy,
    musicalKey: validKey,
    mood: validMood,
    lrcLyrics: typeof item.lrcLyrics === 'string' && item.lrcLyrics.trim().length > 10 ? item.lrcLyrics.trim() : null,
    themeGradient: typeof item.themeGradient === 'string' && item.themeGradient.includes('gradient') ? item.themeGradient : null,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      tracks,
      keyConfig,
    }: {
      tracks: InputTrack[];
      keyConfig?: ApiKeyConfig;
    } = body;

    if (!tracks || !Array.isArray(tracks) || tracks.length === 0) {
      return NextResponse.json({ success: false, error: 'No tracks provided' }, { status: 400 });
    }

    const aggregatedEnriched: EnrichedTrack[] = [];
    const aggregatedFailoverLogs: any[] = [];
    let lastKeyUsed = 'Environment';
    let lastModelUsed = 'gemini-3.8-flash';
    let droppedMisalignedCount = 0;

    // Process in bounded chunks of CHUNK_SIZE to prevent model hallucinations & ID shifting
    for (let i = 0; i < tracks.length; i += CHUNK_SIZE) {
      const chunk = tracks.slice(i, i + CHUNK_SIZE);
      const chunkMap = new Map<string, InputTrack>(chunk.map((t) => [t.id, t]));

      try {
        const result = await executeWithFailover(
          keyConfig,
          async (ai, modelName) => {
            const prompt = `You are an elite Musicologist, Audio Tagging, Discography Archivist, and Metadata Classification AI.
Search Google to verify official discography records, authentic release years, official genres, exact artists, and verified track attributes for the following music tracks:

Input Tracks (Batch of ${chunk.length}):
${JSON.stringify(chunk, null, 2)}

Instructions:
1. For EACH track in the input list, return enriched metadata.
2. CRITICAL: You MUST preserve the exact "id" from the input for each track. Do not drop, swap, or invent IDs.
3. Search and verify official release year (e.g. 2018), album name, canonical artist name, primary genre, estimated BPM (40-240), energy level (0-100), musical key (e.g. "C# Major"), and 2-4 mood tags.
4. Output strictly a JSON array of enriched track objects. Each item must contain: id, title, artist, album, year, genre, bpm, energy, musicalKey, mood, themeGradient.`;

            const response = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: {
                tools: [{ googleSearch: {} }],
              },
            });

            return parseJsonFromAiResponse<any[]>(response.text);
          },
          'gemini-3.8-flash',
          'gemini-3.8-flash'
        );

        lastKeyUsed = result.keyUsed;
        lastModelUsed = result.modelUsed;
        if (result.failoverLogs) {
          aggregatedFailoverLogs.push(...result.failoverLogs);
        }

        const returnedItems = Array.isArray(result.data) ? result.data : [];

        // Finding 8: Per-item validation & alignment check
        for (const item of returnedItems) {
          if (!item || !item.id) continue;
          const original = chunkMap.get(item.id);
          if (!original) {
            // ID returned by model does not exist in this chunk
            continue;
          }

          if (!isItemAligned(original, item)) {
            // Misaligned item - preserve original title & artist, do not overwrite with wrong song's tags
            droppedMisalignedCount++;
            aggregatedEnriched.push({
              id: original.id,
              title: original.title,
              artist: original.artist,
              album: original.album,
              genre: original.genre,
              year: null,
              bpm: null,
              energy: null,
              musicalKey: null,
              mood: [],
              lrcLyrics: null,
              themeGradient: null,
            });
            continue;
          }

          const sanitized = sanitizeEnrichedItem(original, item);
          aggregatedEnriched.push(sanitized);
        }
      } catch (chunkErr) {
        console.warn(`Enrich chunk [${i}..${i + CHUNK_SIZE}] error:`, chunkErr);
        // If a chunk fails, fallback to keeping original tracks rather than crashing the batch
        for (const track of chunk) {
          aggregatedEnriched.push({
            id: track.id,
            title: track.title,
            artist: track.artist,
            album: track.album,
            genre: track.genre,
          });
        }
      }
    }

    return NextResponse.json({
      success: true,
      enrichedTracks: aggregatedEnriched,
      totalRequested: tracks.length,
      totalEnriched: aggregatedEnriched.length,
      droppedMisalignedCount,
      keyUsed: lastKeyUsed,
      modelUsed: lastModelUsed,
      failoverLogs: aggregatedFailoverLogs,
    });
  } catch (err: any) {
    console.error('AI enrich error:', err);
    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Failed to enrich metadata',
      },
      { status: 500 }
    );
  }
}
