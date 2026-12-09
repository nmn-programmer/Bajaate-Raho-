/*
 * Provide reconcile duplicate archive logic for audio playback and processing.
 * Keep this audio playback and processing behavior reusable across the app.
 * Uses `types/audio.ts`.
 */

import type { LocalFolderConfig, Playlist, Track } from '@/types/audio';

export interface NativeDuplicateArchiveResult {
  rootPath?: string;
  archived: Array<{ originalPath: string; archivedPath: string; keptPath: string }>;
  movedKeepers: Array<{ originalPath: string; keptPath: string }>;
  errors?: unknown[];
  manifestPath?: string;
}

export interface DuplicateArchiveState {
  tracks: Track[];
  queue: Track[];
  history: Track[];
  currentTrack: Track | null;
  playlists?: Playlist[];
  localFolders?: LocalFolderConfig[];
  songAssistantTargetTrack?: Track | null;
  addToPlaylistTarget?: { track?: Track | null; trackIds: string[] } | null;
  currentTime?: number;
  activeTab?: string;
}

export interface DuplicateArchiveOptions {
  rootFolderPath: string;
  /** Pass Tauri convertFileSrc here. No browser/native APIs are called by this helper. */
  toPlayableUrl: (filePath: string) => string;
  caseInsensitivePaths?: boolean;
}

/**
 * Retarget successful native moves without deleting any track ID or library metadata.
 * Playlists, selection IDs, repeated queue entries, playback state and per-track edits survive.
 * The library may retain multiple IDs pointing at one kept file; callers must not delete these aliases.
 */
export function reconcileDuplicateArchive<S extends DuplicateArchiveState>(
  state: S,
  result: NativeDuplicateArchiveResult,
  options: DuplicateArchiveOptions,
) {
  const normalize = (path: string) => {
    const normalized = path.replace(/\\/g, '/');
    return normalized === '/' || /^[A-Za-z]:\/$/.test(normalized) ? normalized : normalized.replace(/\/$/, '');
  };
  const key = (path: string) => {
    const normalized = normalize(path);
    return options.caseInsensitivePaths ? normalized.toLowerCase() : normalized;
  };
  const root = normalize(options.rootFolderPath);
  if (!root || !(/^(?:\/|[A-Za-z]:\/)/.test(root))) throw new Error('An absolute library root is required.');
  const rootKey = key(root);
  const rootPrefix = rootKey.endsWith('/') ? rootKey : `${rootKey}/`;
  const archiveRoot = `${rootPrefix}duplicates/`;
  const inRoot = (path: string) => {
    const normalized = normalize(path);
    return !normalized.split('/').some((part) => part === '.' || part === '..') && key(normalized).startsWith(rootPrefix) && key(normalized) !== rootKey;
  };
  const moves = new Map<string, string>();
  const rejectedMappings: Array<{ originalPath: string; reason: string }> = [];
  const conflicts = new Set<string>();
  const addMove = (move: { originalPath: string; keptPath: string }, archivedPath?: string) => {
    const sourceKey = key(move.originalPath);
    if (!inRoot(move.originalPath) || !inRoot(move.keptPath) || sourceKey.startsWith(archiveRoot) || key(move.keptPath).startsWith(archiveRoot) ||
        (archivedPath !== undefined && (!inRoot(archivedPath) || !key(archivedPath).startsWith(archiveRoot)))) {
      rejectedMappings.push({ originalPath: move.originalPath, reason: 'Mapping is outside the selected library or points into its archive.' });
      return;
    }
    const previous = moves.get(sourceKey);
    if (previous && key(previous) !== key(move.keptPath)) {
      conflicts.add(sourceKey);
      rejectedMappings.push({ originalPath: move.originalPath, reason: 'Conflicting destinations were returned.' });
    } else if (sourceKey !== key(move.keptPath)) moves.set(sourceKey, normalize(move.keptPath));
  };
  for (const move of result.movedKeepers) addMove(move);
  for (const move of result.archived) addMove(move, move.archivedPath);
  const destination = (path: string): string | undefined => {
    let next = moves.get(key(path));
    if (!next) return undefined;
    const visited = new Set([key(path)]);
    while (next) {
      const nextKey = key(next);
      if (conflicts.has(nextKey) || conflicts.has(key(path)) || visited.has(nextKey)) return undefined;
      visited.add(nextKey);
      const chained = moves.get(nextKey);
      if (!chained) return next;
      next = chained;
    }
    return undefined;
  };
  const changedPaths = new Set<string>();
  const retarget = (track: Track): Track => {
    if (!track.filePath) return track;
    const nextPath = destination(track.filePath);
    if (!nextPath) return track;
    changedPaths.add(key(track.filePath));
    return {
      ...track,
      filePath: nextPath,
      remotePath: nextPath.slice(rootPrefix.length),
      url: options.toPlayableUrl(nextPath),
    };
  };
  const mapTracks = (tracks: Track[]) => {
    const next = tracks.map(retarget);
    return next.some((track, index) => track !== tracks[index]) ? next : tracks;
  };
  const tracks = mapTracks(state.tracks);
  const queue = mapTracks(state.queue);
  const history = mapTracks(state.history);
  const currentTrack = state.currentTrack ? retarget(state.currentTrack) : null;
  const statePatch: Partial<S> = {};
  if (tracks !== state.tracks) Object.assign(statePatch, { tracks });
  if (queue !== state.queue) Object.assign(statePatch, { queue });
  if (history !== state.history) Object.assign(statePatch, { history });
  if (currentTrack !== state.currentTrack) Object.assign(statePatch, { currentTrack });
  if (state.songAssistantTargetTrack) {
    const target = retarget(state.songAssistantTargetTrack);
    if (target !== state.songAssistantTargetTrack) Object.assign(statePatch, { songAssistantTargetTrack: target });
  }
  if (state.addToPlaylistTarget?.track) {
    const target = retarget(state.addToPlaylistTarget.track);
    if (target !== state.addToPlaylistTarget.track) Object.assign(statePatch, { addToPlaylistTarget: { ...state.addToPlaylistTarget, track: target } });
  }
  const tracksToSave = tracks.filter((track, index) => track !== state.tracks[index]);
  const aliasCounts = new Map<string, number>();
  for (const track of tracks) if (track.filePath && inRoot(track.filePath)) aliasCounts.set(key(track.filePath), (aliasCounts.get(key(track.filePath)) || 0) + 1);
  const aliases = [...aliasCounts.values()].filter((count) => count > 1);
  return {
    nextState: { ...state, ...statePatch } as S,
    statePatch,
    tracksToSave,
    queueStateToSave: queue !== state.queue || currentTrack !== state.currentTrack ? {
      queue, currentTrackId: currentTrack?.id || null,
      currentTime: state.currentTime, activeTab: state.activeTab,
      libraryTrackIds: tracks.map((track) => track.id),
    } : undefined,
    counts: {
      archivedFiles: result.archived.length,
      movedKeepers: result.movedKeepers.length,
      retargetedLibraryTracks: tracksToSave.length,
      retargetedFilePaths: changedPaths.size,
      aliasGroups: aliases.length,
      additionalAliases: aliases.reduce((sum, count) => sum + count - 1, 0),
    },
    rejectedMappings,
    nativeErrors: result.errors || [],
    manifestPath: result.manifestPath,
  };
}
