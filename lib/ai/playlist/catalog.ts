/*
 * Provide catalog logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `types/audio.ts`.
 */

import { Track } from '@/types/audio';

export interface CatalogEntry {
  idx: number;
  trackId: string;
  line: string;
}

export interface CompactCatalog {
  entries: CatalogEntry[];
  text: string;
  estTokens: number;
  coverage: {
    bpm: number;
    energy: number;
    mood: number;
    lyrics: number;
  };
}

/**
 * Normalizes energy values from various legacy representations into a standard 0-100 integer.
 * Handles 0-1 floats (e.g. 0.7 -> 70), already-scaled 0-100 ints, and 0 (valid zero energy).
 */
export function normalizeEnergy(t: Pick<Track, 'energy'>): number | null {
  if (t.energy === undefined || t.energy === null) return null;
  const val = Number(t.energy);
  if (isNaN(val)) return null;
  if (val <= 1 && val > 0 && !Number.isInteger(val)) {
    return Math.round(val * 100);
  }
  return Math.max(0, Math.min(100, Math.round(val)));
}

/**
 * Extracts a concise 1-line lyrical hook (up to 60 characters) from full or LRC lyrics.
 */
export function extractLyricHook(lrcOrPlain?: string): string {
  if (!lrcOrPlain || typeof lrcOrPlain !== 'string') return '';
  const lines = lrcOrPlain
    .split(/\r?\n/)
    .map((l) => l.replace(/\[\d{2}:\d{2}(?:\.\d{2,3})?\]/g, '').trim())
    .filter((l) => l.length > 5 && !l.toLowerCase().includes('verse') && !l.toLowerCase().includes('intro'));

  if (lines.length === 0) return '';
  const hookLine = lines[0].replace(/[|\r\n]/g, ' ').trim();
  return hookLine.slice(0, 60);
}

function cleanField(val?: string | null, maxLen = 80): string {
  if (!val || typeof val !== 'string') return '';
  const cleaned = val.replace(/[|\r\n]+/g, ' / ').trim();
  return cleaned.slice(0, maxLen);
}

/**
 * Builds an ultra-compact numbered pipe-delimited catalog table of user tracks.
 * Format: idx|title|artist|album|genre|year|bpm|energy|mood|hook|sec
 */
export function buildCatalog(tracks: Track[], opts?: { withDuration?: boolean }): CompactCatalog {
  const withDuration = opts?.withDuration ?? true;
  const entries: CatalogEntry[] = [];
  const lines: string[] = [];

  const header = 'idx|title|artist|album|genre|year|bpm|energy|mood|hook|sec';
  lines.push(header);

  let countBpm = 0;
  let countEnergy = 0;
  let countMood = 0;
  let countLyrics = 0;

  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const idx = i + 1;

    const title = cleanField(t.title, 80);
    const artist = cleanField(t.artist, 60);
    const album = cleanField(t.album, 50);
    const genre = cleanField(t.genre, 30);
    const year = typeof t.year === 'number' && t.year >= 1900 && t.year <= 2030 ? String(t.year) : '';

    let bpmStr = '';
    if (typeof t.bpm === 'number' && t.bpm >= 40 && t.bpm <= 250) {
      bpmStr = String(Math.round(t.bpm));
      countBpm++;
    }

    let energyStr = '';
    const nEnergy = normalizeEnergy(t);
    if (nEnergy !== null) {
      energyStr = String(nEnergy);
      countEnergy++;
    }

    let moodStr = '';
    if (Array.isArray(t.mood) && t.mood.length > 0) {
      const cleanMoods = t.mood
        .filter((m) => typeof m === 'string' && m.trim().length > 0)
        .slice(0, 3)
        .map((m) => m.replace(/[|,\r\n]/g, '').trim())
        .filter(Boolean);

      if (cleanMoods.length > 0) {
        moodStr = cleanMoods.join(',');
        countMood++;
      }
    }

    const hook = cleanField(extractLyricHook(t.lrcLyrics), 60);
    if (t.lrcLyrics && t.lrcLyrics.trim().length > 10) {
      countLyrics++;
    }

    let secStr = '';
    if (withDuration && typeof t.duration === 'number' && t.duration > 0) {
      secStr = String(Math.round(t.duration));
    }

    const row = `${idx}|${title}|${artist}|${album}|${genre}|${year}|${bpmStr}|${energyStr}|${moodStr}|${hook}|${secStr}`;
    entries.push({ idx, trackId: t.id, line: row });
    lines.push(row);
  }

  const text = lines.join('\n');
  const estTokens = Math.ceil(text.length / 3.2);

  const total = Math.max(1, tracks.length);
  const coverage = {
    bpm: Math.round((countBpm / total) * 100),
    energy: Math.round((countEnergy / total) * 100),
    mood: Math.round((countMood / total) * 100),
    lyrics: Math.round((countLyrics / total) * 100),
  };

  return {
    entries,
    text,
    estTokens,
    coverage,
  };
}
