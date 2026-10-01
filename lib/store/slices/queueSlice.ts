import { Track } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { globalState, updateState, silentCatch, triggerHaptic, playerStoreActions } from '../core';

export const queueActions = {
  playNext(track: Track) {
    triggerHaptic(25);
    const { queue, currentTrack } = globalState;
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
    audioStorage.saveQueueState({
      queue: nextQueue,
      currentTrackId: globalState.currentTrack?.id || null,
      currentTime: globalState.currentTime,
    }).catch(silentCatch);
  },

  removeFromQueue(trackId: string) {
    triggerHaptic(20);
    updateState((prev) => {
      const nextQueue = prev.queue.filter((t) => t.id !== trackId);
      audioStorage.saveQueueState({
        queue: nextQueue,
        currentTrackId: prev.currentTrack?.id || null,
        currentTime: prev.currentTime,
      }).catch(silentCatch);
      return { queue: nextQueue };
    });
  },

  reorderQueue(newQueue: Track[]) {
    triggerHaptic(30);
    updateState({ queue: newQueue });
    audioStorage.saveQueueState({
      queue: newQueue,
      currentTrackId: globalState.currentTrack?.id || null,
      currentTime: globalState.currentTime,
    }).catch(silentCatch);
  },

  clearQueue() {
    triggerHaptic(35);
    const nextQueue = globalState.currentTrack ? [globalState.currentTrack] : [];
    updateState({ queue: nextQueue });
    audioStorage.saveQueueState({
      queue: nextQueue,
      currentTrackId: globalState.currentTrack?.id || null,
      currentTime: globalState.currentTime,
    }).catch(silentCatch);
  },

  addToQueue(track: Track | Track[]) {
    triggerHaptic(25);
    updateState((prev) => {
      const tracksToAdd = Array.isArray(track) ? track : [track];
      const existingIds = new Set(prev.queue.map((t) => t.id));
      const newTracks = tracksToAdd.filter((t) => !existingIds.has(t.id));
      if (newTracks.length === 0) return {};
      const nextQueue = [...prev.queue, ...newTracks];
      audioStorage.saveQueueState({
        queue: nextQueue,
        currentTrackId: prev.currentTrack?.id || null,
        currentTime: prev.currentTime,
      }).catch(silentCatch);
      return { queue: nextQueue };
    });
  },

  replaceQueue(tracks: Track | Track[]) {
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
