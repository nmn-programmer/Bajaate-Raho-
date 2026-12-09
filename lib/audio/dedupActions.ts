/*
 * Provide dedup actions logic for audio playback and processing.
 * Keep this audio playback and processing behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/audio/dedup.ts`.
 */

import { Track, Playlist } from '@/types/audio';
import { DuplicateCluster } from './dedup';
import { audioStorage } from '@/lib/storage/indexedDb';
import { objectUrlRegistry } from '@/lib/storage/objectUrlRegistry';
import { notify } from '@/lib/toast';

export interface CleanupGroupPlan {
  clusterId: string;
  clusterName: string;
  keeperId: string;
  keeperTrack: Track | null;
  removeIds: string[];
  removedTracks: Track[];
  reclaimBytes: number;
}

export interface CleanupPlan {
  removeIds: string[];
  keepIds: string[];
  reclaimBytes: number;
  playlistsAffected: number;
  affectedPlaylists: Array<{ playlistId: string; playlistName: string; count: number }>;
  hasOfflineCopiesRemoved: boolean;
  groupPlans: CleanupGroupPlan[];
  mergedKeepers: Track[];
  updatedPlaylists: Playlist[];
}

export interface CleanupUndoSnapshot {
  removedTracks: Track[];
  previousKeepers: Track[];
  previousPlaylists: Playlist[];
  timestamp: number;
}

// In-memory undo snapshot holder
let lastUndoSnapshot: CleanupUndoSnapshot | null = null;
let undoTimeoutHandle: ReturnType<typeof setTimeout> | null = null;

/**
 * Computes a stable unique key for a duplicate cluster based on sorted track IDs
 */
export function getClusterId(cluster: DuplicateCluster): string {
  const sorted = [...cluster.trackIds].sort();
  return sorted.join('_');
}

/**
 * Pure function to calculate the duplicate cleanup plan, including keeper overrides,
 * stats merging (playCount sum, lastPlayedAt max, isFavorite OR), playlist deduplication & in-place preservation,
 * and byte reclamation.
 */
export function planCleanup(
  clusters: DuplicateCluster[],
  keepOverrides: Record<string, string> = {},
  allTracks: Track[] = [],
  allPlaylists: Playlist[] = []
): CleanupPlan {
  const trackMap = new Map<string, Track>();
  for (const t of allTracks) {
    if (t && t.id) trackMap.set(t.id, t);
  }

  const removeIdsSet = new Set<string>();
  const keepIdsSet = new Set<string>();
  // Map from removedId -> keeperId for playlist replacements
  const replacementMap = new Map<string, string>();
  const groupPlans: CleanupGroupPlan[] = [];
  const mergedKeepersMap = new Map<string, Track>();

  let totalReclaimBytes = 0;
  let hasOfflineCopiesRemoved = false;

  for (const cluster of clusters) {
    const clusterId = getClusterId(cluster);
    // Find chosen keeper: override by clusterId or cluster.groupName, or recommendedKeepId, or first track
    const preferredKeeperId =
      keepOverrides[clusterId] ||
      keepOverrides[cluster.groupName] ||
      keepOverrides[cluster.canonicalTitle] ||
      cluster.recommendedKeepId;

    const keeperId = cluster.trackIds.includes(preferredKeeperId)
      ? preferredKeeperId
      : cluster.trackIds[0];

    const keeperTrack = trackMap.get(keeperId) || null;
    const clusterRemoveIds = cluster.trackIds.filter((id) => id !== keeperId);
    const removedTracks: Track[] = [];

    let groupReclaimBytes = 0;

    // Collect all tracks in this cluster to calculate merged stats
    const allClusterTracks: Track[] = [];
    if (keeperTrack) allClusterTracks.push(keeperTrack);

    for (const rid of clusterRemoveIds) {
      removeIdsSet.add(rid);
      keepIdsSet.delete(rid);
      replacementMap.set(rid, keeperId);

      const rTrack = trackMap.get(rid);
      if (rTrack) {
        removedTracks.push(rTrack);
        allClusterTracks.push(rTrack);
        if (typeof rTrack.fileSize === 'number' && rTrack.fileSize > 0) {
          groupReclaimBytes += rTrack.fileSize;
        } else if (rTrack.duration && rTrack.duration > 0) {
          // Fallback approximate size at 192kbps (24KB/sec)
          groupReclaimBytes += Math.round(rTrack.duration * 24000);
        }
        if (rTrack.isOfflineCached || rTrack.offlineBlobKey) {
          hasOfflineCopiesRemoved = true;
        }
      }
    }

    keepIdsSet.add(keeperId);
    totalReclaimBytes += groupReclaimBytes;

    // Merge stats into keeper
    if (keeperTrack) {
      let totalPlayCount = 0;
      let maxLastPlayed = 0;
      let isFavorite = false;

      for (const ct of allClusterTracks) {
        if (typeof ct.playCount === 'number') totalPlayCount += ct.playCount;
        if (typeof ct.lastPlayedAt === 'number' && ct.lastPlayedAt > maxLastPlayed) {
          maxLastPlayed = ct.lastPlayedAt;
        }
        if (ct.isFavorite) isFavorite = true;
      }

      const mergedKeeper: Track = {
        ...keeperTrack,
        playCount: totalPlayCount > 0 ? totalPlayCount : keeperTrack.playCount,
        lastPlayedAt: maxLastPlayed > 0 ? maxLastPlayed : keeperTrack.lastPlayedAt,
        isFavorite: isFavorite || Boolean(keeperTrack.isFavorite),
      };

      mergedKeepersMap.set(keeperId, mergedKeeper);
    }

    groupPlans.push({
      clusterId,
      clusterName: cluster.groupName || cluster.canonicalTitle,
      keeperId,
      keeperTrack,
      removeIds: clusterRemoveIds,
      removedTracks,
      reclaimBytes: groupReclaimBytes,
    });
  }

  // Calculate updated playlists: replace removed track IDs with keeper IDs in place, preserving order and preventing duplicates
  const updatedPlaylists: Playlist[] = [];
  const affectedPlaylists: Array<{ playlistId: string; playlistName: string; count: number }> = [];

  for (const pl of allPlaylists) {
    let changed = false;
    let replacedCount = 0;
    const newTrackIds: string[] = [];
    const seenIds = new Set<string>();

    for (const tid of pl.trackIds) {
      const targetId = replacementMap.get(tid) || tid;
      if (removeIdsSet.has(tid)) {
        changed = true;
        replacedCount++;
      }

      if (!seenIds.has(targetId)) {
        seenIds.add(targetId);
        newTrackIds.push(targetId);
      } else {
        changed = true;
      }
    }

    if (changed || newTrackIds.length !== pl.trackIds.length) {
      affectedPlaylists.push({
        playlistId: pl.id,
        playlistName: pl.name,
        count: replacedCount,
      });
      updatedPlaylists.push({
        ...pl,
        trackIds: newTrackIds,
        updatedAt: new Date().toISOString(),
      });
    } else {
      updatedPlaylists.push(pl);
    }
  }

  return {
    removeIds: Array.from(removeIdsSet),
    keepIds: Array.from(keepIdsSet),
    reclaimBytes: totalReclaimBytes,
    playlistsAffected: affectedPlaylists.length,
    affectedPlaylists,
    hasOfflineCopiesRemoved,
    groupPlans,
    mergedKeepers: Array.from(mergedKeepersMap.values()),
    updatedPlaylists,
  };
}

/**
 * Executes a cleanup plan against the database and store state with a 12s Undo window.
 */
export async function executeCleanup(
  plan: CleanupPlan,
  currentTracks: Track[],
  currentPlaylists: Playlist[],
  updateStoreState: (updates: any) => void
): Promise<{ success: boolean; removedCount: number }> {
  if (!plan.removeIds.length) {
    return { success: true, removedCount: 0 };
  }

  const removeIdsSet = new Set(plan.removeIds);
  const trackMap = new Map(currentTracks.map((t) => [t.id, t]));

  // 1. Create undo snapshot
  const removedTracks: Track[] = [];
  for (const rid of plan.removeIds) {
    const t = trackMap.get(rid);
    if (t) removedTracks.push(t);
  }

  const previousKeepers: Track[] = [];
  for (const keeper of plan.mergedKeepers) {
    const orig = trackMap.get(keeper.id);
    if (orig) previousKeepers.push(orig);
  }

  lastUndoSnapshot = {
    removedTracks,
    previousKeepers,
    previousPlaylists: JSON.parse(JSON.stringify(currentPlaylists)),
    timestamp: Date.now(),
  };

  // 2. Revoke memory object URLs for removed tracks
  for (const rid of plan.removeIds) {
    objectUrlRegistry.revokeTrackUrls(rid);
    const tr = trackMap.get(rid);
    if (tr?.url?.startsWith('blob:')) objectUrlRegistry.revoke(tr.url);
    if (tr?.coverArt?.startsWith('blob:')) objectUrlRegistry.revoke(tr.coverArt);
  }

  // 3. Batch delete from IndexedDB in a single transaction
  await audioStorage.deleteBatchTracks(plan.removeIds);

  // 4. Save merged keepers to IndexedDB
  if (plan.mergedKeepers.length > 0) {
    await audioStorage.saveTracks(plan.mergedKeepers);
  }

  // 5. Save updated playlists to IndexedDB
  await audioStorage.savePlaylists(plan.updatedPlaylists);

  // 6. Update in-memory state
  const keeperMap = new Map(plan.mergedKeepers.map((k) => [k.id, k]));
  const nextTracks = currentTracks
    .filter((t) => !removeIdsSet.has(t.id))
    .map((t) => keeperMap.get(t.id) || t);

  updateStoreState((prev: any) => {
    const nextQueue = (prev.queue || [])
      .filter((t: Track) => !removeIdsSet.has(t.id))
      .map((t: Track) => keeperMap.get(t.id) || t);

    const nextHistory = (prev.history || [])
      .filter((t: Track) => !removeIdsSet.has(t.id))
      .map((t: Track) => keeperMap.get(t.id) || t);

    const currentDeleted = prev.currentTrack ? removeIdsSet.has(prev.currentTrack.id) : false;
    let nextCurrent = prev.currentTrack;
    if (currentDeleted) {
      const keeper = keeperMap.get(plan.keepIds[0]) || nextQueue[0] || null;
      nextCurrent = keeper;
    }

    return {
      tracks: nextTracks,
      playlists: plan.updatedPlaylists,
      queue: nextQueue,
      history: nextHistory,
      currentTrack: nextCurrent,
    };
  });

  // 7. Trigger Undo notification for 12 seconds
  if (undoTimeoutHandle) clearTimeout(undoTimeoutHandle);
  undoTimeoutHandle = setTimeout(() => {
    lastUndoSnapshot = null;
  }, 12000);

  return { success: true, removedCount: plan.removeIds.length };
}

/**
 * Restores the previous tracks and playlists from the in-memory undo snapshot.
 */
export async function undoCleanup(
  updateStoreState: (updates: any) => void
): Promise<boolean> {
  if (!lastUndoSnapshot || !lastUndoSnapshot.removedTracks.length) {
    notify.info('Nothing to Undo', 'Undo window has expired or no cleanup snapshot exists.');
    return false;
  }

  const { removedTracks, previousKeepers, previousPlaylists } = lastUndoSnapshot;

  try {
    // 1. Restore tracks in IndexedDB
    const tracksToRestore = [...removedTracks, ...previousKeepers];
    await audioStorage.saveTracks(tracksToRestore);

    // 2. Restore playlists in IndexedDB
    await audioStorage.savePlaylists(previousPlaylists);

    // 3. Update store state
    updateStoreState((prev: any) => {
      const currentMap = new Map((prev.tracks || []).map((t: Track) => [t.id, t]));
      for (const t of tracksToRestore) {
        currentMap.set(t.id, t);
      }
      return {
        tracks: Array.from(currentMap.values()),
        playlists: previousPlaylists,
      };
    });

    notify.success(
      'Cleanup Undone',
      `Restored ${removedTracks.length} tracks and playlist memberships.`
    );

    lastUndoSnapshot = null;
    if (undoTimeoutHandle) clearTimeout(undoTimeoutHandle);
    return true;
  } catch (err: any) {
    notify.error('Undo Failed', err?.message || 'Could not restore removed tracks.');
    return false;
  }
}

export function hasActiveUndo(): boolean {
  return Boolean(lastUndoSnapshot && lastUndoSnapshot.removedTracks.length > 0);
}
