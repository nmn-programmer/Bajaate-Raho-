/*
 * Provide import resolver logic for playlist behavior.
 * Keep this playlist behavior behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/native/localImportIdentity.ts`.
 */

import type { Track } from '@/types/audio';
import { normalizeLocalPath } from '../native/localImportIdentity';

export function playlistEntries(fileName: string, content: string): string[] {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (/\.pls$/i.test(fileName)) {
    return lines.flatMap((line) => {
      const match = line.trim().match(/^File(\d+)\s*=\s*(.*)$/i);
      return match?.[2] ? [{ index: Number(match[1]), value: match[2].trim() }] : [];
    }).sort((a, b) => a.index - b.index).map((entry) => entry.value);
  }
  return lines.map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
}

function localReference(ref: string): string | null {
  if (/^file:\/\//i.test(ref)) {
    try {
      const url = new URL(ref);
      const path = decodeURIComponent(url.pathname);
      return url.hostname && url.hostname !== 'localhost' ? `//${url.hostname}${path}` : path.replace(/^\/([a-z]:\/)/i, '$1');
    } catch { return null; }
  }
  return /^[a-z][a-z\d+.-]*:\/\//i.test(ref) ? null : ref;
}

/** Exact paths/URLs first; a filename is usable only when it identifies one track. */
export function createPlaylistResolver(tracks: Track[]) {
  const paths = new Map<string, Map<string, Track>>();
  const names = new Map<string, Map<string, Track>>();
  const urls = new Map<string, Map<string, Track>>();
  const add = (index: Map<string, Map<string, Track>>, key: string, track: Track) => {
    const matches = index.get(key) || new Map<string, Track>();
    matches.set(track.id, track);
    index.set(key, matches);
  };
  const one = (matches?: Map<string, Track>) => matches?.size === 1 ? matches.values().next().value as Track : undefined;
  for (const track of tracks) {
    for (const ref of [track.filePath, track.remotePath]) {
      if (!ref) continue;
      const path = normalizeLocalPath(ref);
      add(paths, path, track);
      const name = path.split('/').pop();
      if (name) add(names, name.toLowerCase(), track);
    }
    if (track.url) add(urls, track.url, track);
  }
  return (reference: string, bases: string[] = []): Track | undefined => {
    const exactUrl = urls.get(reference);
    if (exactUrl) return one(exactUrl);
    const ref = localReference(reference);
    if (ref === null) return undefined;
    const absolute = /^(?:[a-z]:[\\/]|[\\/])/i.test(ref);
    const candidates = absolute ? [ref] : bases.length ? bases.map((base) => base ? `${base}/${ref}` : ref) : [ref];
    for (const path of candidates) {
      const matches = paths.get(normalizeLocalPath(path));
      if (matches) return one(matches);
    }
    return one(names.get(normalizeLocalPath(ref).split('/').pop()?.toLowerCase() || ''));
  };
}

export interface ParsedPlaylistImport {
  name: string;
  description?: string;
  trackIds: string[];
  isFavorites: boolean;
  isSmart?: boolean;
  smartPrompt?: string;
  smartRules?: unknown[];
}

export function parsePlaylistImport(fileName: string, content: string, tracks: Track[]): ParsedPlaylistImport {
  const baseName = fileName.split(/[\\/]/).pop()?.replace(/\.[^/.]+$/, '') || 'Imported Playlist';
  const favoritesName = (name: string) => /^(?:favorites?|liked(?: songs)?)$/i.test(name.trim());
  const resolve = createPlaylistResolver(tracks);
  const byId = new Map(tracks.map((track) => [track.id, track]));
  const byTitle = new Map<string, Track[]>();
  for (const track of tracks) {
    const title = track.title.trim().toLowerCase();
    byTitle.set(title, [...(byTitle.get(title) || []), track]);
  }
  if (/\.json$/i.test(fileName)) {
    const parsed = JSON.parse(content.replace(/^\uFEFF/, ''));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || (!Array.isArray(parsed.tracks) && !Array.isArray(parsed.trackIds))) {
      throw new Error('JSON playlists must contain a tracks or trackIds array.');
    }
    const trackIds: string[] = [];
    if (Array.isArray(parsed.tracks)) {
      for (const item of parsed.tracks) {
        if (!item || typeof item !== 'object') continue;
        let match = typeof item.id === 'string' ? byId.get(item.id) : undefined;
        if (!match && typeof item.url === 'string') match = resolve(item.url);
        if (!match && typeof item.filePath === 'string') match = resolve(item.filePath);
        if (!match && typeof item.remotePath === 'string') match = resolve(item.remotePath);
        if (!match && typeof item.title === 'string') {
          const candidates = (byTitle.get(item.title.trim().toLowerCase()) || []).filter((track) => (
            typeof item.artist !== 'string' || track.artist.trim().toLowerCase() === item.artist.trim().toLowerCase()
          ));
          if (candidates.length === 1) match = candidates[0];
        }
        if (match) trackIds.push(match.id);
      }
    } else {
      for (const id of parsed.trackIds) if (typeof id === 'string' && byId.has(id)) trackIds.push(id);
    }
    const name = typeof parsed.name === 'string' ? parsed.name : baseName;
    return {
      name,
      description: typeof parsed.description === 'string' ? parsed.description : 'Imported JSON Playlist',
      trackIds,
      isFavorites: parsed.isFavorites === true || favoritesName(name),
      isSmart: parsed.isSmart === true,
      smartPrompt: typeof parsed.smartPrompt === 'string' ? parsed.smartPrompt : undefined,
      smartRules: Array.isArray(parsed.smartRules) ? parsed.smartRules : undefined,
    };
  }
  return {
    name: baseName,
    trackIds: playlistEntries(fileName, content).flatMap((reference) => {
      const match = resolve(reference);
      return match ? [match.id] : [];
    }),
    isFavorites: favoritesName(baseName),
  };
}
