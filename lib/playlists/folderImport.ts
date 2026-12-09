/*
 * Provide folder import logic for playlist behavior.
 * Keep this playlist behavior behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/playlists/importResolver.ts`.
 */

import type { Playlist, Track } from '@/types/audio';
import { createPlaylistResolver, playlistEntries } from './importResolver';

export interface ScannedPlaylist {
  filePath: string;
  relativePath: string;
  content: string;
}

// Normalize path separators and dot segments without changing path case: POSIX paths are case sensitive.
function normalizePath(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const prefix = normalized.startsWith('/') ? '/' : '';
  const parts: string[] = [];
  for (const part of normalized.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..' && parts.length && parts[parts.length - 1] !== '..') parts.pop();
    else if (part === '..' && !prefix) parts.push(part);
    else if (part !== '..') parts.push(part);
  }
  return prefix + parts.join('/');
}

/** Import each discovered file once, retaining user edits on later scans. */
export function importFolderPlaylists(files: ScannedPlaylist[], tracks: Track[], existing: Playlist[], folderPath: string, folderId?: string): Playlist[] {
  const result: Playlist[] = [];
  const resolve = createPlaylistResolver(tracks);
  for (const file of files) {
    const source = `${normalizePath(folderPath)}/${normalizePath(file.relativePath)}`;
    const previous = existing.find((p) => p.importSourcePath === source && (!p.importFolderId || p.importFolderId === folderId));
    if (result.some((p) => p.importSourcePath === source)) continue;
    const base = normalizePath(file.relativePath).split('/').slice(0, -1).join('/');
    const fileBase = normalizePath(file.filePath).split('/').slice(0, -1).join('/');
    const trackIds: string[] = [];
    for (const ref of playlistEntries(file.relativePath, file.content)) {
      const match = resolve(ref, [base, fileBase]);
      if (match) trackIds.push(match.id);
    }
    const now = new Date().toISOString();
    const name = file.relativePath.split(/[\\/]/).pop()?.replace(/\.[^/.]+$/, '') || 'Imported Playlist';
    const provenanceLabel = `Imported from ${file.relativePath} (${trackIds.length} tracks matched)`;
    if (previous) {
      const same = (a: string[], b: string[]) => a.length === b.length && a.every((id, index) => id === b[index]);
      // Old clients did not store a baseline. Adopt one only when membership
      // agrees (or recover an empty legacy import); never overwrite unknown edits.
      const baseline = previous.lastImportedTrackIds;
      if (baseline && !same(previous.trackIds, baseline)) continue;
      if (!baseline && previous.trackIds.length && !same(previous.trackIds, trackIds)) continue;
      if (baseline && same(previous.trackIds, trackIds) && previous.importFolderId === folderId) continue;
      result.push({
        ...previous,
        trackIds,
        importFolderId: folderId,
        importSourceLabel: provenanceLabel,
        lastImportedTrackIds: [...trackIds],
        updatedAt: now,
      });
    } else {
      result.push({
        id: `imported-${crypto.randomUUID()}`,
        name,
        description: '',
        importSourceLabel: provenanceLabel,
        trackIds,
        lastImportedTrackIds: [...trackIds],
        importFolderId: folderId,
        importSourcePath: source,
        createdAt: now,
        updatedAt: now,
      });
    }
  }
  return result;
}
