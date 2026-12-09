/*
 * Update shared state for queue actions.
 * Keep feature state changes in the central store instead of screen-local copies.
 * Connects to `lib/store/core.ts` and `lib/store/playerStore.ts`.
 */

import { Track, Playlist } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { globalState, updateState, silentCatch, triggerHaptic, playerStoreActions } from '../core';
import { playlistsActions } from './playlistsSlice';
import { notify } from '@/lib/toast';
import { fisherYatesShuffle } from '@/lib/utils/shuffle';

let queuePersistTimeout: ReturnType<typeof setTimeout> | null = null;
let pendingQueueStateToPersist: {
  queue: Track[];
  currentTrackId: string | null;
  currentTime: number;
} | null = null;

export function flushPersistQueue() {
  if (queuePersistTimeout) {
    clearTimeout(queuePersistTimeout);
    queuePersistTimeout = null;
  }
  if (pendingQueueStateToPersist) {
    const toSave = {
      ...pendingQueueStateToPersist,
      libraryTrackIds: new Set(globalState.tracks.map((t) => t.id)),
    };
    pendingQueueStateToPersist = null;
    audioStorage.saveQueueState(toSave).catch(silentCatch);
  }
}

export function persistQueueDebounced() {
  pendingQueueStateToPersist = {
    queue: globalState.queue,
    currentTrackId: globalState.currentTrack?.id || null,
    currentTime: globalState.currentTime,
  };
  if (queuePersistTimeout) {
    clearTimeout(queuePersistTimeout);
  }
  queuePersistTimeout = setTimeout(() => {
    queuePersistTimeout = null;
    flushPersistQueue();
  }, 400);
}

// Lifecycle listeners: flush immediately on visibilitychange, pagehide, and beforeunload
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushPersistQueue();
    }
  });
  window.addEventListener('pagehide', () => flushPersistQueue());
  window.addEventListener('beforeunload', () => flushPersistQueue());
}

export const queueActions = {
  moveQueueItem(from: number, to: number) {
    const { queue } = globalState;
    if (from === to) return;
    if (from < 0 || from >= queue.length || to < 0 || to >= queue.length) return;
    triggerHaptic(20);
    const nextQueue = [...queue];
    const [moved] = nextQueue.splice(from, 1);
    nextQueue.splice(to, 0, moved);
    updateState({ queue: nextQueue });
    persistQueueDebounced();
  },

  playNext(track: Track) {
    const { queue, currentTrack } = globalState;
    if (track.id === currentTrack?.id) {
      notify.info('Already playing', `"${track.title}" is currently playing`);
      return;
    }
    triggerHaptic(25);
    // Remove if already in queue to avoid duplicates
    const filteredQueue = queue.filter((t) => t.id !== track.id);
    const currentIndex = currentTrack ? filteredQueue.findIndex((t) => t.id === currentTrack.id) : -1;
    let nextQueue: Track[];
    if (currentIndex >= 0) {
      nextQueue = [
        ...filteredQueue.slice(0, currentIndex + 1),
        track,
        ...filteredQueue.slice(currentIndex + 1),
      ];
    } else {
      nextQueue = [track, ...filteredQueue];
    }
    updateState({ queue: nextQueue });
    persistQueueDebounced();
  },

  removeFromQueue(trackId: string) {
    triggerHaptic(20);
    updateState((prev) => {
      const nextQueue = prev.queue.filter((t) => t.id !== trackId);
      return { queue: nextQueue };
    });
    persistQueueDebounced();
  },

  reorderQueue(newQueue: Track[]) {
    triggerHaptic(30);
    updateState({ queue: newQueue });
    persistQueueDebounced();
  },

  clearQueue() {
    triggerHaptic(35);
    const nextQueue = globalState.currentTrack ? [globalState.currentTrack] : [];
    updateState({ queue: nextQueue });
    persistQueueDebounced();
  },

  clearUpcoming() {
    triggerHaptic(25);
    const { queue, currentTrack } = globalState;
    if (!currentTrack) {
      updateState({ queue: [] });
    } else {
      const curIdx = queue.findIndex((t) => t.id === currentTrack.id);
      const nextQueue = curIdx >= 0 ? queue.slice(0, curIdx + 1) : [currentTrack];
      updateState({ queue: nextQueue });
    }
    persistQueueDebounced();
  },

  shuffleUpcoming() {
    triggerHaptic(25);
    const { queue, currentTrack } = globalState;
    if (queue.length <= 1) return;
    const curIdx = currentTrack ? queue.findIndex((t) => t.id === currentTrack.id) : -1;
    if (curIdx >= 0) {
      const before = queue.slice(0, curIdx + 1);
      const upcoming = queue.slice(curIdx + 1);
      if (upcoming.length <= 1) return;
      const shuffledUpcoming = fisherYatesShuffle(upcoming);
      const nextQueue = [...before, ...shuffledUpcoming];
      updateState({ queue: nextQueue });
      persistQueueDebounced();
      notify.success('Shuffled Upcoming', `${upcoming.length} tracks randomized`);
    } else {
      const nextQueue = fisherYatesShuffle(queue);
      updateState({ queue: nextQueue });
      persistQueueDebounced();
      notify.success('Shuffled Queue', `${queue.length} tracks randomized`);
    }
  },

  async saveQueueAsPlaylist(name?: string): Promise<Playlist | null> {
    const { queue } = globalState;
    if (queue.length === 0) {
      notify.warning('Queue Empty', 'Cannot save an empty queue as a playlist');
      return null;
    }
    const dateStr = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    const playlistName = name?.trim() || `Queue — ${dateStr}`;
    const trackIds = queue.map((t) => t.id);
    const pl = await playlistsActions.createPlaylist(
      playlistName,
      `Saved from playback queue (${trackIds.length} tracks)`,
      trackIds
    );
    notify.success('Saved as Playlist', playlistName);
    return pl;
  },

  addToQueue(track: Track | Track[]) {
    triggerHaptic(25);
    let changed = false;
    updateState((prev) => {
      const tracksToAdd = Array.isArray(track) ? track : [track];
      const existingIds = new Set(prev.queue.map((t) => t.id));
      const newTracks = tracksToAdd.filter((t) => !existingIds.has(t.id));
      if (newTracks.length === 0) return {};
      changed = true;
      const nextQueue = [...prev.queue, ...newTracks];
      return { queue: nextQueue };
    });
    if (changed) {
      persistQueueDebounced();
    }
  },

  enqueueTrack(track: Track | Track[]) {
    queueActions.addToQueue(track);
  },

  enqueueNext(track: Track) {
    queueActions.playNext(track);
  },

  replaceQueue(tracks: Track | Track[]) {
    flushPersistQueue();
    triggerHaptic(30);
    const targetTracks = Array.isArray(tracks) ? tracks : [tracks];
    if (targetTracks.length === 0) return;
    updateState({
      queue: targetTracks,
      isEndlessRadioEnabled: false,
    });
    audioStorage.saveQueueState({
      queue: targetTracks,
      currentTrackId: targetTracks[0]?.id || null,
      currentTime: 0,
    }).catch(silentCatch);
    if (playerStoreActions.playTrack && targetTracks[0]) {
      playerStoreActions.playTrack(targetTracks[0], targetTracks, 0);
    }
  },

  toggleEndlessRadio(enabled?: boolean) {
    updateState((prev) => ({
      isEndlessRadioEnabled: enabled !== undefined ? enabled : !prev.isEndlessRadioEnabled,
    }));
  },
};
