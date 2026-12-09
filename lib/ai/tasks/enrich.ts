/*
 * Provide enrich logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `lib/ai/gemini/runtime.ts`, `lib/ai/json.ts`.
 */

import { runGemini } from '@/lib/ai/gemini/runtime';
import { parseJsonFromAiResponse } from '@/lib/ai/json';

export interface InputTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  bpm?: number;
  energy?: number;
}

export interface EnrichedTrack {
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

export interface EnrichTaskResult {
  success: boolean;
  enrichedTracks: EnrichedTrack[];
  totalRequested: number;
  totalEnriched: number;
  droppedMisalignedCount: number;
  keyUsed: string;
  modelUsed: string;
  failoverLogs: any[];
}

const CHUNK_SIZE = 12;

function isItemAligned(original: InputTrack, enriched: EnrichedTrack): boolean {
  if (!enriched || !enriched.id) return false;
  if (original.id !== enriched.id) return false;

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
  return origWords.some((w) => enrichedWords.includes(w));
}

function sanitizeEnrichedItem(original: InputTrack, item: any): EnrichedTrack {
  let validYear: number | null = null;
  if (typeof item.year === 'number' && item.year >= 1900 && item.year <= 2030) {
    validYear = Math.round(item.year);
  } else if (typeof item.year === 'string') {
    const parsed = parseInt(item.year.slice(0, 4), 10);
    if (!isNaN(parsed) && parsed >= 1900 && parsed <= 2030) {
      validYear = parsed;
    }
  }

  let validBpm: number | null = null;
  if (typeof item.bpm === 'number' && item.bpm >= 40 && item.bpm <= 250) {
    validBpm = Math.round(item.bpm);
  }

  let validEnergy: number | null = null;
  if (typeof item.energy === 'number') {
    validEnergy = Math.max(0, Math.min(100, Math.round(item.energy)));
  }

  let validMood: string[] = [];
  if (Array.isArray(item.mood)) {
    validMood = item.mood
      .filter((m: any) => typeof m === 'string' && m.trim().length > 0)
      .slice(0, 5);
  }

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

/**
 * Client-side Gemini metadata enrichment task with search grounding.
 */
export async function runEnrichTask(tracks: InputTrack[], signal?: AbortSignal): Promise<EnrichTaskResult> {
  if (!tracks || tracks.length === 0) {
    return {
      success: true,
      enrichedTracks: [],
      totalRequested: 0,
      totalEnriched: 0,
      droppedMisalignedCount: 0,
      keyUsed: 'None',
      modelUsed: 'gemini-3.8-flash',
      failoverLogs: [],
    };
  }

  const aggregatedEnriched: EnrichedTrack[] = [];
  let lastKeyUsed = 'Primary';
  let lastModelUsed = 'gemini-3.8-flash';
  let droppedMisalignedCount = 0;

  for (let i = 0; i < tracks.length; i += CHUNK_SIZE) {
    if (signal?.aborted) break;

    const chunk = tracks.slice(i, i + CHUNK_SIZE);
    const chunkMap = new Map<string, InputTrack>(chunk.map((t) => [t.id, t]));

    try {
      const prompt = `You are an elite Musicologist, Audio Tagging, Discography Archivist, and Metadata Classification AI.
Search Google to verify official discography records, authentic release years, official genres, exact artists, and verified track attributes for the following music tracks:

Input Tracks (Batch of ${chunk.length}):
${JSON.stringify(chunk, null, 2)}

Instructions:
1. For EACH track in the input list, return enriched metadata.
2. CRITICAL: You MUST preserve the exact "id" from the input for each track. Do not drop, swap, or invent IDs.
3. Search and verify official release year (e.g. 2018), album name, canonical artist name, primary genre, estimated BPM (40-240), energy level (0-100), musical key (e.g. "C# Major"), and 2-4 mood tags.
4. Output strictly a JSON array of enriched track objects. Each item must contain: id, title, artist, album, year, genre, bpm, energy, musicalKey, mood, themeGradient.`;

      const result = await runGemini({
        feature: 'enrich',
        request: () => ({
          prompt,
          googleSearch: true,
          responseMimeType: 'application/json',
        }),
        parse: (r) => parseJsonFromAiResponse<any[]>(r.text),
        signal,
      });

      lastKeyUsed = result.keyLabel;
      lastModelUsed = result.model;

      const returnedItems = Array.isArray(result.data) ? result.data : [];

      for (const item of returnedItems) {
        if (!item || !item.id) continue;
        const original = chunkMap.get(item.id);
        if (!original) continue;

        if (!isItemAligned(original, item)) {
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

  return {
    success: true,
    enrichedTracks: aggregatedEnriched,
    totalRequested: tracks.length,
    totalEnriched: aggregatedEnriched.length,
    droppedMisalignedCount,
    keyUsed: lastKeyUsed,
    modelUsed: lastModelUsed,
    failoverLogs: [],
  };
}
