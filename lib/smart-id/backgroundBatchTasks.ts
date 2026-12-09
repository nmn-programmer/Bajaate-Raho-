/*
 * Keep long Smart Identification and tag-save batches alive across tab changes.
 * The global status panel subscribes here, while batch workers update the shared player store.
 */

import type { Track } from '@/types/audio';
import type { IdentificationInput } from '@/lib/smart-id/types';

export type BackgroundTagTaskKind = 'identify' | 'save';
export type BackgroundTagTaskPhase = 'idle' | 'running' | 'stopping' | 'completed' | 'cancelled' | 'failed';

export interface BackgroundTagTaskSnapshot {
  id: number;
  kind: BackgroundTagTaskKind | null;
  phase: BackgroundTagTaskPhase;
  completed: number;
  total: number;
  succeeded: number;
  failed: number;
  currentTrackTitle: string;
  currentStep: string;
  message: string;
}

const EMPTY_SNAPSHOT: BackgroundTagTaskSnapshot = {
  id: 0,
  kind: null,
  phase: 'idle',
  completed: 0,
  total: 0,
  succeeded: 0,
  failed: 0,
  currentTrackTitle: '',
  currentStep: '',
  message: '',
};

const EDITABLE_TAG_FIELDS: Array<keyof Track> = [
  'title', 'artist', 'albumArtist', 'album', 'year', 'genre', 'bpm', 'musicalKey',
  'comment', 'trackNumber', 'lyrics', 'lrcLyrics', 'coverArt',
];

const subscribers = new Set<() => void>();
let snapshot = EMPTY_SNAPSHOT;
let nextTaskId = 1;
let activeController: AbortController | null = null;

function publish(next: BackgroundTagTaskSnapshot) {
  snapshot = next;
  subscribers.forEach((subscriber) => subscriber());
}

function updateTask(taskId: number, patch: Partial<BackgroundTagTaskSnapshot>) {
  if (snapshot.id !== taskId) return;
  publish({ ...snapshot, ...patch });
}

function beginTask(kind: BackgroundTagTaskKind, total: number) {
  if (snapshot.phase === 'running' || snapshot.phase === 'stopping' || total < 1) return null;

  const controller = new AbortController();
  const id = nextTaskId++;
  activeController = controller;
  publish({
    id,
    kind,
    phase: 'running',
    completed: 0,
    total,
    succeeded: 0,
    failed: 0,
    currentTrackTitle: '',
    currentStep: kind === 'identify' ? 'Preparing identification…' : 'Preparing safe file save…',
    message: '',
  });
  return { id, controller };
}

function finishTask(
  id: number,
  controller: AbortController,
  phase: Exclude<BackgroundTagTaskPhase, 'idle' | 'running' | 'stopping'>,
  patch: Partial<BackgroundTagTaskSnapshot> = {}
) {
  updateTask(id, { ...patch, phase, currentStep: phase === 'cancelled' ? 'Stopped safely' : patch.currentStep || 'Finished' });
  if (activeController === controller) activeController = null;
}

function describeError(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}

function getInputDisplayTitle(input: IdentificationInput) {
  return input.title?.trim() || input.filename?.trim() || input.rawQuery?.trim() || 'Selected track';
}

// Compare only fields written into audio tags; this avoids marking newer edits clean.
function hasSameEditableTags(left: Track, right: Track) {
  return EDITABLE_TAG_FIELDS.every((field) => Object.is(left[field], right[field]));
}

function getCurrentTrack(trackId: string, fallback: Track, playerStore: typeof import('@/lib/store/playerStore')) {
  return playerStore.usePlayerStore.getState().tracks.find((track) => track.id === trackId) || fallback;
}

/** Start a batch that remains active when the Tag workspace unmounts. */
function startIdentification(tracks: Track[]) {
  const context = beginTask('identify', tracks.length);
  if (!context) return false;
  void runIdentification(tracks, context.id, context.controller);
  return true;
}

async function runIdentification(tracks: Track[], id: number, controller: AbortController) {
  let completed = 0;
  let succeeded = 0;
  let failed = 0;
  const activeLookups = new Map<string, string>();

  try {
    const [{ smartIdManager }, { desktopBridge, isTauri }, playerStore] = await Promise.all([
      import('@/lib/smart-id/SmartIdentificationManager'),
      import('@/lib/native/desktopBridge'),
      import('@/lib/store/playerStore'),
    ]);

    const inputs = tracks.map((track) => ({
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: track.duration,
      existingCoverArt: track.coverArt,
      filename: track.filePath ? track.filePath.split(/[/\\]/).pop() : undefined,
    }));

    await smartIdManager.identifyBatch(inputs, {
      concurrency: 3,
      signal: controller.signal,
      onItemStart: (input) => {
        const lookupKey = input.trackId || input.title || input.filename || input.rawQuery || 'unknown-track';
        activeLookups.set(lookupKey, getInputDisplayTitle(input));
        const activeNames = Array.from(activeLookups.values()).slice(0, 2).join(' · ');
        updateTask(id, {
          currentTrackTitle: activeNames,
          currentStep: `Finding matches for ${activeLookups.size} ${activeLookups.size === 1 ? 'track' : 'tracks'}…`,
        });
      },
      onProgress: async ({ input, result, error }) => {
        const inputTitle = getInputDisplayTitle(input);
        const lookupKey = input.trackId || input.title || input.filename || input.rawQuery || 'unknown-track';
        activeLookups.delete(lookupKey);
        const original = input.trackId
          ? tracks.find((track) => track.id === input.trackId)
          : undefined;
        let itemFailed = false;
        let failureMessage = '';

        if (!result || !original) {
          itemFailed = true;
          failureMessage = describeError(error, 'No match could be resolved for this song.');
        } else {
          const latestTrack = getCurrentTrack(original.id, original, playerStore);
          const updatedTrack = smartIdManager.applyResultToTrack(latestTrack, result);
          playerStore.playerStoreActions.updateTrack(updatedTrack.id, updatedTrack);

          const hasWritableLocalFile = Boolean(
            (isTauri() && latestTrack.filePath) || latestTrack.localFileHandleId
          );
          if (hasWritableLocalFile) {
            updateTask(id, {
              currentTrackTitle: latestTrack.title,
              currentStep: 'Saving identified tags to the audio file…',
            });
            try {
              const writeResult = await desktopBridge.writeTagsToDisk(
                latestTrack,
                {
                  title: updatedTrack.title,
                  artist: updatedTrack.artist,
                  albumArtist: updatedTrack.albumArtist,
                  album: updatedTrack.album,
                  year: updatedTrack.year,
                  genre: updatedTrack.genre,
                  bpm: updatedTrack.bpm,
                  musicalKey: updatedTrack.musicalKey,
                  comment: updatedTrack.comment,
                  trackNumber: updatedTrack.trackNumber,
                  coverArt: updatedTrack.coverArt,
                  lrcLyrics: updatedTrack.lrcLyrics,
                },
                { backupBeforeWrite: true }
              );
              if (!writeResult.success) throw new Error(writeResult.error || 'The audio file could not be updated.');
              const latestAfterWrite = getCurrentTrack(original.id, updatedTrack, playerStore);
              if (hasSameEditableTags(latestAfterWrite, updatedTrack)) {
                playerStore.playerStoreActions.markTrackTagsSaved(original.id);
              } else {
                itemFailed = true;
                failureMessage = 'Newer edits were kept and still need saving.';
              }
            } catch (writeError) {
              itemFailed = true;
              failureMessage = describeError(writeError, 'Identified tags could not be saved to the audio file.');
            }
          } else {
            playerStore.playerStoreActions.markTrackTagsSaved(original.id);
          }
        }

        completed++;
        if (itemFailed) failed++;
        else succeeded++;

        const remainingNames = Array.from(activeLookups.values()).slice(0, 2).join(' · ');
        const stopping = snapshot.id === id && snapshot.phase === 'stopping';
        updateTask(id, {
          completed,
          succeeded,
          failed,
          currentTrackTitle: stopping ? inputTitle : remainingNames || inputTitle,
          currentStep: stopping
            ? 'Finishing active lookups before stopping…'
            : itemFailed
              ? 'This song needs another review'
              : 'Identification complete',
          message: failureMessage ? `${inputTitle}: ${failureMessage}` : snapshot.message,
        });
      },
    });

    finishTask(id, controller, controller.signal.aborted ? 'cancelled' : 'completed', {
      completed,
      succeeded,
      failed,
      currentTrackTitle: '',
      message: snapshot.message,
    });
  } catch (error) {
    finishTask(id, controller, 'failed', {
      completed,
      succeeded,
      failed,
      currentTrackTitle: '',
      message: describeError(error, 'Batch identification could not start.'),
    });
  }
}

/** Save only selected unsaved tracks, archiving originals through the shared safe rewrite engine. */
function startSavingUnsavedTracks(selectedTracks: Track[]) {
  const tracks = selectedTracks.filter((track) => track.tagsDirty);
  const context = beginTask('save', tracks.length);
  if (!context) return false;
  void runSave(tracks, context.id, context.controller);
  return true;
}

async function runSave(tracks: Track[], id: number, controller: AbortController) {
  let completed = 0;
  let succeeded = 0;
  let failed = 0;

  try {
    const [{ deviceSyncEngine }, playerStore] = await Promise.all([
      import('@/lib/audio/deviceSyncEngine'),
      import('@/lib/store/playerStore'),
    ]);
    const items = tracks.map((track) => ({
      track,
      updatedMetadata: {
        title: track.title,
        artist: track.artist,
        albumArtist: track.albumArtist,
        album: track.album,
        year: track.year,
        genre: track.genre,
        bpm: track.bpm,
        musicalKey: track.musicalKey,
        comment: track.comment,
        trackNumber: track.trackNumber,
        lyrics: track.lyrics,
        lrcLyrics: track.lrcLyrics,
        coverArt: track.coverArt,
      },
      lyrics: track.lrcLyrics,
      artworkUrl: track.coverArt,
    }));

    const result = await deviceSyncEngine.rewriteBatch(items, {
      signal: controller.signal,
      onProgress: (progress) => {
        const stopping = snapshot.id === id && snapshot.phase === 'stopping';
        updateTask(id, {
          completed: progress.completed,
          currentTrackTitle: progress.currentTrackTitle,
          currentStep: stopping ? 'Finishing this song safely before stopping…' : progress.currentStep.replaceAll('_', ' '),
        });
      },
      onItemComplete: (rewriteResult, item, error) => {
        completed++;
        let newerEditsRemain = false;
        if (rewriteResult) {
          succeeded++;
          const latestTrack = getCurrentTrack(item.track.id, item.track, playerStore);
          newerEditsRemain = !hasSameEditableTags(latestTrack, item.track);
          const storedTrack = newerEditsRemain
            ? {
                ...latestTrack,
                filePath: rewriteResult.updatedTrack.filePath,
                remotePath: rewriteResult.updatedTrack.remotePath,
                url: rewriteResult.updatedTrack.url,
                isOfflineCached: rewriteResult.updatedTrack.isOfflineCached,
                tagsDirty: true,
              }
            : rewriteResult.updatedTrack;
          playerStore.playerStoreActions.updateTrack(storedTrack.id, storedTrack);
          if (rewriteResult.exportType !== 'zip_download' && !newerEditsRemain) {
            playerStore.playerStoreActions.markTrackTagsSaved(rewriteResult.updatedTrack.id);
          }
        } else {
          failed++;
        }

        const stopping = snapshot.id === id && snapshot.phase === 'stopping';
        updateTask(id, {
          completed,
          succeeded,
          failed,
          currentTrackTitle: item.track.title,
          currentStep: stopping
            ? 'Finishing this song safely before stopping…'
            : rewriteResult?.exportType === 'zip_download'
              ? 'Export ready; original file remains unchanged'
              : newerEditsRemain
                ? 'Saved earlier edits; newer edits remain unsaved'
              : rewriteResult
                ? 'Saved; original preserved in duplicates/'
                : describeError(error, 'This file could not be saved.'),
          message: error ? `${item.track.title}: ${describeError(error, 'Save failed.')}` : snapshot.message,
        });
      },
    });

    finishTask(id, controller, result.cancelled ? 'cancelled' : 'completed', {
      completed,
      succeeded,
      failed,
      currentTrackTitle: '',
      message: snapshot.message,
    });
  } catch (error) {
    finishTask(id, controller, 'failed', {
      completed,
      succeeded,
      failed,
      currentTrackTitle: '',
      message: describeError(error, 'The batch save could not start.'),
    });
  }
}

export const backgroundBatchTasks = {
  subscribe(listener: () => void) {
    subscribers.add(listener);
    return () => subscribers.delete(listener);
  },
  getSnapshot() {
    return snapshot;
  },
  getServerSnapshot() {
    return EMPTY_SNAPSHOT;
  },
  startIdentification,
  startSavingUnsavedTracks,
  cancel() {
    if (!activeController || snapshot.phase !== 'running') return;
    activeController.abort();
    updateTask(snapshot.id, {
      phase: 'stopping',
      currentStep: 'Finishing active work safely…',
    });
  },
  dismiss() {
    if (snapshot.phase === 'running' || snapshot.phase === 'stopping') return;
    activeController = null;
    publish(EMPTY_SNAPSHOT);
  },
};
