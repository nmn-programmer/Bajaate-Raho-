/*
 * Update shared state for library actions.
 * Keep feature state changes in the central store instead of screen-local copies.
 * Connects to `lib/store/core.ts` and `lib/store/playerStore.ts`.
 */

import { assertMp3Audio } from '@/lib/audio/browserFileSafety';
import { Track, TrackMetadata, RemoteDriveConfig, LocalFolderConfig } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { objectUrlRegistry } from '@/lib/storage/objectUrlRegistry';
import { notify } from '@/lib/toast';
import { offlineFeatureReason, requireOnlineFeature } from '@/lib/network/onlineAvailability';
import { desktopBridge, fileRegistry, isTauri, removePersistedDirectoryHandle } from '@/lib/native/desktopBridge';
import { normalizeLocalPath, reconcileLocalTracks } from '@/lib/native/localImportIdentity';
import { importFolderPlaylists } from '@/lib/playlists/folderImport';
import {
  writeId3v2TagsToAudio,
  extractId3Metadata,
  extractAudioMetadata,
  generateProceduralCoverArt,
  parseLrcLyrics,
} from '@/lib/audio/tagParser';
import { detectAudioContainerAndMime } from '@/lib/audio/mediaInspector';
import { syncFolderPlaylist } from '@/lib/audio/folderPlaylist';
import { INITIAL_TRACKS } from '@/lib/data/initialCatalog';
import { extractArtworkColors, applyThemeVariablesToDocument } from '@/lib/audio/colorExtractor';
import { coverKeyFor, ensureCover } from '@/lib/audio/covers';
import { remoteDriveSyncClient } from '@/lib/remote/remoteDriveClient';
import { fetchBinaryThroughTauri, resolveYouTubeAudioStreamUrl } from '@/lib/remote/youtubeClient';
import { globalState, updateState, silentCatch, triggerHaptic, ensureSystemFavoritesPlaylist, computeActiveLyricIndex, subscribe } from '../core';
import { playbackActions } from './playbackSlice';
import { importProgress } from '@/lib/library/importProgress';

function restoreScannedHandleAliases(tracks: Track[]) {
  for (const track of tracks) {
    if (!track.localFileHandleId || track.localFileHandleId === track.id) continue;
    const handle = fileRegistry.getFileHandle(track.localFileHandleId);
    if (handle) fileRegistry.setFileHandle(track.id, handle, fileRegistry.getFileParent(track.localFileHandleId));
  }
}

type FolderScanStatus = 'synced' | 'disconnected' | 'busy';
export interface FolderScanDelta {
  addedCount: number;
  updatedCount: number;
  removedCount: number;
  playlistUpdated: boolean;
}
let lastFolderScanDelta: FolderScanDelta = { addedCount: 0, updatedCount: 0, removedCount: 0, playlistUpdated: false };
let activeFolderScan: { folderId: string; cancel: AbortController } | null = null;

function releaseRemovedTrackHandles(removedTracks: Track[], retainedTracks: Track[]) {
  const retainedHandleIds = new Set<string>();
  for (const track of retainedTracks) {
    retainedHandleIds.add(track.id);
    if (track.localFileHandleId) retainedHandleIds.add(track.localFileHandleId);
  }

  for (const track of removedTracks) {
    if (!retainedHandleIds.has(track.id)) fileRegistry.releaseTrack(track.id);
    if (track.localFileHandleId && !retainedHandleIds.has(track.localFileHandleId)) {
      fileRegistry.releaseTrack(track.localFileHandleId);
    }
  }
}

async function runFolderRescan(folderId: string, background: boolean, onProgress?: (count: number, name: string) => void): Promise<FolderScanStatus> {
  if (activeFolderScan) return 'busy';
  const folder = globalState.localFolders.find((entry) => entry.id === folderId);
  if (!folder) return 'disconnected';
  const cancel = new AbortController();
  activeFolderScan = { folderId, cancel };
  const initialTracks = globalState.tracks;
  const initialPlaylists = globalState.playlists;
  const initialFolders = globalState.localFolders;
  const isCurrent = () => !cancel.signal.aborted && globalState.tracks === initialTracks &&
    globalState.playlists === initialPlaylists && globalState.localFolders === initialFolders &&
    globalState.localFolders.some((entry) => entry.id === folderId && entry.path === folder.path);
  try {
    let scanned: Awaited<ReturnType<typeof desktopBridge.rescanFolder>>;
    try { scanned = await desktopBridge.rescanFolder(folder, { background, onProgress }); }
    catch (error) {
      if (!background) throw error;
      return 'disconnected';
    }
    if (!isCurrent()) return cancel.signal.aborted || !globalState.localFolders.some((entry) => entry.id === folderId) ? 'disconnected' : 'busy';
    const { tracks: updatedTracks, folderTracks: scannedFolderTracks, addedCount, updatedCount, removedCount } = reconcileLocalTracks(initialTracks, scanned.tracks, folderId);
    const scannedTrackIds = new Set(scannedFolderTracks.map((track) => track.id));
    const removedTracks = initialTracks.filter(
      (track) =>
        (track.localFolderId === folderId || (!track.localFolderId && track.localFolderName === folder.name)) &&
        !scannedTrackIds.has(track.id)
    );
    restoreScannedHandleAliases(scannedFolderTracks);
    const updatedFolders = initialFolders.map((entry) => entry.id === folderId
      ? { ...entry, trackCount: scanned.tracks.length, lastScannedAt: new Date().toISOString() } : entry);
    const folderTracks = updatedTracks.filter((track) => track.localFolderId === folderId || (!track.localFolderId && track.localFolderName === folder.name));
    const syncedPlaylists = initialPlaylists.map((playlist) => playlist.sourceFolderId === folderId && playlist.sourceFolderSync !== false
      ? syncFolderPlaylist(playlist, folderTracks) : playlist);
    const imported = importFolderPlaylists(scanned.playlists, folderTracks, syncedPlaylists, folder.path, folder.id);
    const importedIds = new Set(imported.map((playlist) => playlist.id));
    const mergedPlaylists = [...syncedPlaylists.filter((playlist) => !importedIds.has(playlist.id)), ...imported];
    const guard = {
      isCurrent,
      subscribe: (listener: () => void) => {
        const unsubscribe = subscribe(listener);
        cancel.signal.addEventListener('abort', listener);
        return () => { unsubscribe(); cancel.signal.removeEventListener('abort', listener); };
      },
    };
    // Only the scanned folder and the playlists it actually changed need writes.
    const changedPlaylists = mergedPlaylists.filter((playlist) => !initialPlaylists.includes(playlist));
    if (!background) {
      importProgress.update({
        phase: 'saving',
        folderName: folder.name,
        fileName: 'Saving library & playlist changes...',
        addedCount,
        updatedCount,
        removedCount,
      });
    }
    try { await audioStorage.saveLocalFolderImport(scannedFolderTracks, updatedFolders, changedPlaylists, guard); }
    catch (error) { if (!isCurrent()) return cancel.signal.aborted ? 'disconnected' : 'busy'; throw error; }
    if (!isCurrent()) return cancel.signal.aborted ? 'disconnected' : 'busy';
    lastFolderScanDelta = {
      addedCount,
      updatedCount,
      removedCount,
      playlistUpdated: changedPlaylists.length > 0,
    };
    updateState({ tracks: updatedTracks, localFolders: updatedFolders, playlists: mergedPlaylists });
    releaseRemovedTrackHandles(removedTracks, updatedTracks);
    if (!background) notify.success('Folder Rescanned', `Synchronized ${scanned.tracks.length} tracks and imported ${imported.length} playlists from "${folder.name}"`);
    return 'synced';
  } finally { if (activeFolderScan?.cancel === cancel) activeFolderScan = null; }
}

export const libraryActions = {
  // --- Offline Caching & PWA ---
  async cacheTrackOffline(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    // Direct local disk tracks are already physical files and never require HTTP re-fetching
    const isLocalDiskTrack =
      track.source === 'local_dir' ||
      Boolean(track.filePath) ||
      track.url?.startsWith('device://') ||
      track.url?.startsWith('asset://') ||
      track.url?.startsWith('local://');

    if (isLocalDiskTrack) {
      const updatedTrack = { ...track, isOfflineCached: true };
      await audioStorage.updateTrack(updatedTrack).catch(silentCatch);
      const cachedIds = Array.from(new Set([...globalState.cachedOfflineTrackIds, trackId]));
      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
        cachedOfflineTrackIds: cachedIds,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
      notify.success('Offline Ready', `"${track.title}" is stored locally on disk`);
      return;
    }

    try {
      updateState({ isAiProcessing: true, aiStatusMessage: `Caching "${track.title}" to offline vault...` });

      const existingEntry = await audioStorage.getCachedTrackAudioEntry(trackId);
      if (existingEntry && existingEntry.verified && existingEntry.blob.size > 500 && !existingEntry.blob.type.includes('html') && !existingEntry.blob.type.includes('json')) {
        const updatedTrack = { ...track, isOfflineCached: true };
        await audioStorage.updateTrack(updatedTrack);
        const cachedIds = await audioStorage.getCachedTrackIds();
        updateState((prev) => ({
          tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
          cachedOfflineTrackIds: cachedIds,
          isAiProcessing: false,
          aiStatusMessage: '',
        }));
        notify.success('Offline Ready', `"${track.title}" is safely stored in local vault`);
        return;
      }

      let blob: Blob | null = null;
      let matchedSourceUrl: string | null = null;
      const candidates: string[] = [];

      const ytId = track.youtubeId || (track.source === 'youtube' || track.id.startsWith('yt_') ? track.id.replace('yt_', '') : '');
      const isYoutubeTrack = Boolean(ytId);

      if (isYoutubeTrack) {
        candidates.push(isTauri() ? await resolveYouTubeAudioStreamUrl(ytId) : `/api/youtube/stream?v=${ytId}`);
      } else {
        if (track.url && /^https?:\/\//i.test(track.url)) {
          candidates.push(track.url);
        }
        if (!isTauri()) candidates.push(`/api/stream?trackId=${trackId}`);
      }

      for (const candidateUrl of candidates) {
        if (!candidateUrl) continue;
        try {
          const candidateBlob = isTauri()
            ? await fetchBinaryThroughTauri(candidateUrl, { timeoutMs: 30_000 })
            : await fetch(candidateUrl, { signal: AbortSignal.timeout(30000) }).then(async (res) =>
                res.ok ? res.blob() : null
              );
          if (candidateBlob) {
            if (
              candidateBlob &&
              candidateBlob.size > 20000 &&
              !candidateBlob.type.includes('html') &&
              !candidateBlob.type.includes('json')
            ) {
              blob = candidateBlob;
              matchedSourceUrl = candidateUrl;
              break;
            }
          }
        } catch {
          // try next candidate
        }
      }

      if (!blob || blob.size < 20000) {
        throw new Error(
          isYoutubeTrack
            ? 'Could not extract audio from YouTube for this track.'
            : 'Unable to extract full audio stream for offline caching.'
        );
      }

      await audioStorage.cacheTrackAudio(trackId, blob, matchedSourceUrl || undefined, true);

      const updatedTrack = { ...track, isOfflineCached: true };
      await audioStorage.updateTrack(updatedTrack);

      const cachedIds = await audioStorage.getCachedTrackIds();
      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
        cachedOfflineTrackIds: cachedIds,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
      notify.success('Offline Ready', `"${track.title}" stored forever on your device`);
    } catch (err: any) {
      console.error('Offline caching failed:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Offline Cache Notice', `Could not extract audio for "${track.title}"`);
    }
  },

  async removeTrackOffline(trackId: string) {
    await audioStorage.removeCachedTrackAudio(trackId);
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (track) {
      const updatedTrack = { ...track, isOfflineCached: false };
      await audioStorage.updateTrack(updatedTrack);
      const cachedIds = await audioStorage.getCachedTrackIds();
      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
        currentTrack: prev.currentTrack?.id === trackId ? updatedTrack : prev.currentTrack,
        cachedOfflineTrackIds: cachedIds,
      }));
    }
  },

  async removeBatchTracksOffline(trackIds: string[]) {
    if (!trackIds || trackIds.length === 0) return;
    const targetSet = new Set(trackIds);
    const cachedTargets = globalState.tracks.filter(
      (t) => targetSet.has(t.id) && (t.isOfflineCached || globalState.cachedOfflineTrackIds.includes(t.id))
    );
    if (cachedTargets.length === 0) {
      notify.info('Nothing to Remove', 'None of the selected tracks are stored in offline cache.');
      return;
    }

    const updatedTracks: Track[] = [];
    for (const tr of cachedTargets) {
      await audioStorage.removeCachedTrackAudio(tr.id).catch(silentCatch);
      updatedTracks.push({ ...tr, isOfflineCached: false });
    }
    if (updatedTracks.length > 0) {
      await audioStorage.saveTracks(updatedTracks).catch(silentCatch);
    }
    const cachedIds = await audioStorage.getCachedTrackIds().catch(() =>
      globalState.cachedOfflineTrackIds.filter((id) => !targetSet.has(id))
    );
    const updatedMap = new Map(updatedTracks.map((t) => [t.id, t]));
    updateState((prev) => ({
      tracks: prev.tracks.map((t) => updatedMap.get(t.id) || t),
      queue: prev.queue.map((t) => updatedMap.get(t.id) || t),
      currentTrack: prev.currentTrack && updatedMap.has(prev.currentTrack.id)
        ? updatedMap.get(prev.currentTrack.id)!
        : prev.currentTrack,
      cachedOfflineTrackIds: cachedIds,
    }));
    notify.info(
      'Removed from Offline Cache',
      `Cleared cached audio for ${updatedTracks.length} track${updatedTracks.length > 1 ? 's' : ''} (kept in library)`
    );
  },

  async toggleTrackOffline(track: Track) {
    if (globalState.cachedOfflineTrackIds.includes(track.id)) {
      await libraryActions.removeTrackOffline(track.id);
    } else {
      await libraryActions.cacheTrackOffline(track.id);
    }
  },

  async addUploadedLocalFiles(filesList: FileList | File[]) {
    const rawFiles = Array.from(filesList);
    const validFiles = rawFiles.filter(
      (f) => f.type.startsWith('audio/') || f.name.match(/\.(mp3|flac|wav|m4a|ogg|aac|wma|opus|aiff|alac)$/i)
    );

    if (validFiles.length === 0) return;

    importProgress.start({
      source: 'manual-files',
      folderName: 'Local Audio Files',
      total: validFiles.length,
    });

    updateState({
      isAiProcessing: true,
      aiStatusMessage: `Scanning folder... Found ${validFiles.length} audio tracks. Importing...`,
    });

    const newTracks: Track[] = [];
    let processedCount = 0;
    const batchSize = 5;

    for (let i = 0; i < validFiles.length; i += batchSize) {
      const batch = validFiles.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (file, batchIdx) => {
          const globalIdx = i + batchIdx;
          try {
            const buffer = await file.arrayBuffer();
            const extractedMeta = extractAudioMetadata(buffer);
            const objectUrl = URL.createObjectURL(file);

            let trackDuration = extractedMeta.duration || 0;
            if (!trackDuration || trackDuration <= 1) {
              try {
                const tempAudio = new Audio(objectUrl);
                await new Promise<void>((r) => {
                  let settled = false;
                  const onDone = () => {
                    if (!settled) {
                      settled = true;
                      tempAudio.removeEventListener('loadedmetadata', onDone);
                      tempAudio.removeEventListener('durationchange', onDone);
                      tempAudio.removeEventListener('canplay', onDone);
                      tempAudio.removeEventListener('error', onDone);
                      r();
                    }
                  };
                  tempAudio.addEventListener('loadedmetadata', onDone, { once: true });
                  tempAudio.addEventListener('durationchange', onDone, { once: true });
                  tempAudio.addEventListener('canplay', onDone, { once: true });
                  tempAudio.addEventListener('error', onDone, { once: true });
                  setTimeout(onDone, 1500);
                });
                if (tempAudio.duration && isFinite(tempAudio.duration) && tempAudio.duration > 0.5) {
                  trackDuration = Math.round(tempAudio.duration);
                }
              } catch {
                // fallback
              } finally {
                try {
                  URL.revokeObjectURL(objectUrl);
                } catch {}
              }
            } else {
              try {
                URL.revokeObjectURL(objectUrl);
              } catch {}
            }

            if (!trackDuration || trackDuration <= 0) {
              trackDuration = 180;
            }

            const fileExt = (file.name.split('.').pop()?.toLowerCase() || 'mp3') as any;
            const relPath = (file as any).webkitRelativePath || file.name;
            const pathParts = relPath.split('/');
            const folderAlbum = pathParts.length > 1 ? pathParts[pathParts.length - 2] : 'Local Imports';

            const trackTitle = extractedMeta.title || file.name.replace(/\.[^/.]+$/, '');
            const trackArtist = extractedMeta.artist || 'Unknown Artist';
            const trackId = `local-file-${Date.now()}-${globalIdx}-${Math.random().toString(36).slice(2, 6)}`;

            const bytes = new Uint8Array(buffer.slice(0, 512));
            const detectedInfo = detectAudioContainerAndMime(bytes);
            const verifiedMimeBlob = file.type && file.type.startsWith('audio/')
              ? file
              : new Blob([buffer], { type: detectedInfo.mimeType });

            const finalAlbum = extractedMeta.album || folderAlbum;
            let coverKey: string | undefined;
            let coverArtValue = '';

            if (extractedMeta.coverArt && typeof extractedMeta.coverArt === 'string') {
              coverArtValue = extractedMeta.coverArt;
              if (extractedMeta.coverArt.startsWith('data:image')) {
                try {
                  coverKey = await coverKeyFor(
                    { album: finalAlbum, artist: trackArtist, title: trackTitle },
                    extractedMeta.coverArt
                  );
                  ensureCover(extractedMeta.coverArt, coverKey).catch(() => {});
                } catch {
                  // coverArtValue already contains the extracted artwork data URL
                }
              }
            } else {
              coverArtValue = generateProceduralCoverArt(trackTitle, trackArtist);
            }

            const track: Track = {
              id: trackId,
              title: trackTitle,
              artist: trackArtist,
              album: finalAlbum,
              year: extractedMeta.year || new Date().getFullYear(),
              genre: extractedMeta.genre || 'Local Audio',
              bpm: extractedMeta.bpm,
              duration: trackDuration,
              coverArt: coverArtValue,
              coverKey,
              lrcLyrics: extractedMeta.lrcLyrics,
              parsedLyrics: extractedMeta.parsedLyrics,
              url: `local://${trackId}`,
              format: fileExt,
              fileSize: file.size,
              source: 'local_dir',
              remotePath: relPath,
              isOfflineCached: true,
            };

            await audioStorage.cacheTrackAudio(track.id, verifiedMimeBlob, undefined, true, true);
            newTracks.push(track);
          } catch (err) {
            console.warn('Error processing file:', file.name, err);
          } finally {
            processedCount++;
            importProgress.update({
              processed: processedCount,
              fileName: file.name,
              addedCount: newTracks.length,
            });
            updateState({
              aiStatusMessage: `Imported ${processedCount} of ${validFiles.length} songs from folder...`,
            });
          }
        })
      );

      // Yield execution cycle to prevent main thread starvation during large folder imports
      await new Promise((r) => setTimeout(r, 10));
    }

    if (newTracks.length > 0) {
      importProgress.update({
        phase: 'saving',
        fileName: 'Saving imported songs to local vault...',
        addedCount: newTracks.length,
      });
      await audioStorage.saveTracks(newTracks);
      const cachedIds = await audioStorage.getCachedTrackIds();
      updateState((prev) => ({
        tracks: [...newTracks, ...prev.tracks],
        queue: [...newTracks, ...prev.queue],
        cachedOfflineTrackIds: cachedIds,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
      void importProgress.finishAndReload({
        isManual: true,
        hasChanges: true,
        summary: {
          addedCount: newTracks.length,
        },
      });
    } else {
      importProgress.dismiss();
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
    }
  },

  async importLocalAudioFiles(files: FileList | File[]) {
    return libraryActions.addUploadedLocalFiles(files);
  },

  async importLocalFiles(files: FileList | File[]) {
    return libraryActions.addUploadedLocalFiles(files);
  },

  toggleFavorite(trackId: string) {
    triggerHaptic(25);
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const isFav = !track.isFavorite;
    const updatedTrack = { ...track, isFavorite: isFav };
    audioStorage.updateTrack(updatedTrack).catch(silentCatch);

    const nextTracks = globalState.tracks.map((t) => (t.id === trackId ? updatedTrack : t));
    const syncedPlaylists = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
    audioStorage.savePlaylists(syncedPlaylists).catch(silentCatch);

    updateState({
      tracks: nextTracks,
      currentTrack: globalState.currentTrack?.id === trackId ? updatedTrack : globalState.currentTrack,
      playlists: syncedPlaylists,
    });

    if (isFav) {
      notify.success('Added to Favorites', `"${track.title}" added to your Favorites playlist`);
    } else {
      notify.info('Removed from Favorites', `"${track.title}" removed from your Favorites playlist`);
    }
  },

  async batchToggleFavorites(trackIds: string[], forceFavorite?: boolean) {
    if (!trackIds || trackIds.length === 0) return;
    triggerHaptic(25);
    const targetSet = new Set(trackIds);
    const sampleTrack = globalState.tracks.find((t) => targetSet.has(t.id));
    const nextFavoriteState = forceFavorite !== undefined
      ? forceFavorite
      : !(sampleTrack?.isFavorite ?? false);

    const updatedTracks: Track[] = [];
    const nextTracks = globalState.tracks.map((t) => {
      if (targetSet.has(t.id)) {
        const updated = { ...t, isFavorite: nextFavoriteState };
        updatedTracks.push(updated);
        return updated;
      }
      return t;
    });

    await audioStorage.saveTracks(updatedTracks).catch(silentCatch);
    const syncedPlaylists = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
    await audioStorage.savePlaylists(syncedPlaylists).catch(silentCatch);

    updateState({
      tracks: nextTracks,
      currentTrack: globalState.currentTrack && targetSet.has(globalState.currentTrack.id)
        ? { ...globalState.currentTrack, isFavorite: nextFavoriteState }
        : globalState.currentTrack,
      playlists: syncedPlaylists,
    });

    if (nextFavoriteState) {
      notify.success('Added to Favorites', `Saved ${updatedTracks.length} tracks to Favorites`);
    } else {
      notify.info('Removed from Favorites', `Removed ${updatedTracks.length} tracks from Favorites`);
    }
  },

  updateTrackMetadataLocally(trackId: string, metadata: Partial<TrackMetadata>, markClean: boolean = false) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const updated: Track = {
      ...track,
      ...metadata,
      tagsDirty: !markClean,
    };
    audioStorage.updateTrack(updated);
    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
    }));
  },

  updateTrack(trackId: string, updatedTrack: Partial<Track> | Track) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    let parsedLyrics = updatedTrack.parsedLyrics;
    if (!parsedLyrics && (updatedTrack.lrcLyrics || track.lrcLyrics)) {
      parsedLyrics = parseLrcLyrics(updatedTrack.lrcLyrics || track.lrcLyrics || '');
    }

    const nextTrack: Track = {
      ...track,
      ...updatedTrack,
      parsedLyrics: parsedLyrics || track.parsedLyrics,
      id: trackId,
    };
    audioStorage.updateTrack(nextTrack).catch(silentCatch);

    if (
      (nextTrack.coverArt && nextTrack.coverArt !== track.coverArt) ||
      (nextTrack.coverKey && nextTrack.coverKey !== track.coverKey)
    ) {
      if (globalState.currentTrack?.id === trackId) {
        extractArtworkColors(nextTrack.coverArt || '', nextTrack.coverKey)
          .then((dynColors) => {
            updateState({ dynamicColors: dynColors });
            applyThemeVariablesToDocument(dynColors);
          })
          .catch(silentCatch);
      }
    }

    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? nextTrack : t)),
      queue: prev.queue.map((t) => (t.id === trackId ? nextTrack : t)),
      currentTrack: prev.currentTrack?.id === trackId ? nextTrack : prev.currentTrack,
      ...(prev.currentTrack?.id === trackId
        ? { activeLyricIndex: computeActiveLyricIndex(nextTrack, prev.currentTime) }
        : {}),
    }));
  },

  markTrackTagsSaved(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const nextTrack: Track = {
      ...track,
      tagsDirty: false,
    };
    audioStorage.updateTrack(nextTrack).catch(silentCatch);
    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? nextTrack : t)),
      queue: prev.queue.map((t) => (t.id === trackId ? nextTrack : t)),
      currentTrack: prev.currentTrack?.id === trackId ? nextTrack : prev.currentTrack,
    }));
  },

  async saveTrackMetadataLocally(
    trackId: string,
    metadata?: Partial<TrackMetadata> & { coverArt?: string }
  ) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    const nextLrc = metadata?.lrcLyrics !== undefined ? metadata.lrcLyrics : track.lrcLyrics;
    const nextParsedLyrics =
      metadata?.lrcLyrics !== undefined
        ? nextLrc
          ? parseLrcLyrics(nextLrc)
          : undefined
        : track.parsedLyrics;

    const updated: Track = {
      ...track,
      ...(metadata || {}),
      lrcLyrics: nextLrc,
      parsedLyrics: nextParsedLyrics,
      lastModifiedMs: Date.now(),
      tagsDirty: Boolean(track.source === 'local_dir' || track.filePath),
    };

    let diskError: string | undefined;

    // If local device track, write directly to the physical file on disk
    if (track.source === 'local_dir' || track.filePath) {
      try {
        const diskRes = await desktopBridge.writeTagsToDisk(
          track,
          {
            ...(metadata || {}),
            coverArt: updated.coverArt,
          },
          { backupBeforeWrite: true }
        );
        if (diskRes.success) {
          updated.tagsDirty = false;
        } else {
          diskError = diskRes.error || 'Disk changes remain unsaved.';
        }
      } catch (diskErr: any) {
        console.warn('Direct disk tag write notice:', diskErr);
        diskError = diskErr?.message || 'Disk changes remain unsaved.';
      }
    } else if (track.isOfflineCached) {
      try {
        const cachedEntry = await audioStorage.getCachedTrackAudioEntry(trackId);
        if (!cachedEntry || cachedEntry.blob.size <= 1000) throw new Error('Cached audio is missing or incomplete.');
        if (cachedEntry && cachedEntry.blob.size > 1000) {
          const buf = await cachedEntry.blob.arrayBuffer();
          assertMp3Audio(buf, track.format);
          const taggedBuf = writeId3v2TagsToAudio(buf, {
            title: updated.title,
            artist: updated.artist,
            album: updated.album,
            year: updated.year,
            genre: updated.genre,
            bpm: updated.bpm,
            musicalKey: updated.musicalKey,
          });
          const newBlob = new Blob([taggedBuf], { type: cachedEntry.blob.type || 'audio/mpeg' });
          await audioStorage.cacheTrackAudio(trackId, newBlob, cachedEntry.sourceUrl || undefined, cachedEntry.verified);
          updated.tagsDirty = false;
        }
      } catch (embErr) {
        diskError = embErr instanceof Error ? embErr.message : String(embErr);
        updated.tagsDirty = true;
      }
    } else {
      updated.tagsDirty = false;
    }

    if (updated.coverArt && updated.coverArt !== track.coverArt && globalState.currentTrack?.id === trackId) {
      extractArtworkColors(updated.coverArt, updated.coverKey)
        .then((dynColors) => {
          updateState({ dynamicColors: dynColors });
          applyThemeVariablesToDocument(dynColors);
        })
        .catch(silentCatch);
    }

    await audioStorage.updateTrack(updated);
    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      queue: prev.queue.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
      ...(prev.currentTrack?.id === trackId
        ? { activeLyricIndex: computeActiveLyricIndex(updated, prev.currentTime) }
        : {}),
    }));
    if (diskError) {
      notify.error('Library saved; disk write failed', diskError);
    } else {
      notify.success(
        track.filePath && isTauri() ? 'Metadata Saved to File' : 'Tags Saved Locally',
        updated.title
      );
    }
  },

  async saveAllDirtyTracks() {
    const dirtyTracks = globalState.tracks.filter((t) => t.tagsDirty);
    if (dirtyTracks.length === 0) {
      notify.info('Nothing to Save', 'All track tags are already up-to-date.');
      return;
    }

    updateState({ isAiProcessing: true, aiStatusMessage: `Saving ${dirtyTracks.length} tracks to storage...` });
    try {
      const updatedList: Track[] = [];
      let failedWrites = 0;
      for (const track of dirtyTracks) {
        const cleanTrack: Track = { ...track, tagsDirty: false };
        if (track.source === 'local_dir' || track.filePath) {
          try {
            const diskResult = await desktopBridge.writeTagsToDisk(track, { coverArt: track.coverArt });
            if (!diskResult.success) {
              cleanTrack.tagsDirty = true;
              failedWrites++;
            }
          } catch (error) {
            console.warn('Disk tag write failed:', error);
            cleanTrack.tagsDirty = true;
            failedWrites++;
          }
        } else if (track.isOfflineCached) {
          try {
            const cachedEntry = await audioStorage.getCachedTrackAudioEntry(track.id);
            if (!cachedEntry || cachedEntry.blob.size <= 1000) throw new Error('Cached audio is missing or incomplete.');
            if (cachedEntry && cachedEntry.blob.size > 1000) {
              const buf = await cachedEntry.blob.arrayBuffer();
              assertMp3Audio(buf, track.format);
              const taggedBuf = writeId3v2TagsToAudio(buf, {
                title: track.title,
                artist: track.artist,
                album: track.album,
                year: track.year,
                genre: track.genre,
                bpm: track.bpm,
                musicalKey: track.musicalKey,
              });
              const newBlob = new Blob([taggedBuf], { type: cachedEntry.blob.type || 'audio/mpeg' });
              await audioStorage.cacheTrackAudio(track.id, newBlob, cachedEntry.sourceUrl || undefined, cachedEntry.verified);
            }
          } catch (e) {
            console.warn('Cached tag write failed:', e);
            cleanTrack.tagsDirty = true;
            failedWrites++;
          }
        }
        await audioStorage.updateTrack(cleanTrack);
        updatedList.push(cleanTrack);
      }

      const updatedMap = new Map(updatedList.map((t) => [t.id, t]));
      updateState((prev) => ({
        tracks: prev.tracks.map((t) => updatedMap.get(t.id) || t),
        queue: prev.queue.map((t) => updatedMap.get(t.id) || t),
        currentTrack: prev.currentTrack && updatedMap.has(prev.currentTrack.id) ? updatedMap.get(prev.currentTrack.id)! : prev.currentTrack,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
      if (failedWrites) {
        notify.error('Some files could not be saved', `${failedWrites} tracks still have unsaved file changes. Library edits were preserved.`);
      } else {
        notify.success('All Tags Saved', `Persisted changes for ${dirtyTracks.length} tracks.`);
      }
    } catch (err: any) {
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Save Failed', err?.message || 'Could not save all tracks');
    }
  },

  async batchUpdateTrackTags(trackIds: string[], metadata: Partial<TrackMetadata>, markClean: boolean = false) {
    if (!trackIds.length) return;
    const cleanUpdates = Object.fromEntries(
      Object.entries(metadata).filter(([_, v]) => v !== undefined && v !== '')
    );

    const updatedTracks: Track[] = [];
    for (const id of trackIds) {
      const t = globalState.tracks.find((x) => x.id === id);
      if (t) {
        const updated: Track = {
          ...t,
          ...cleanUpdates,
          tagsDirty: !markClean,
        };
        await audioStorage.updateTrack(updated);
        updatedTracks.push(updated);
      }
    }

    const updatedMap = new Map(updatedTracks.map((t) => [t.id, t]));
    updateState((prev) => ({
      tracks: prev.tracks.map((t) => updatedMap.get(t.id) || t),
      currentTrack: prev.currentTrack && updatedMap.has(prev.currentTrack.id) ? updatedMap.get(prev.currentTrack.id)! : prev.currentTrack,
    }));
    notify.success('Batch Tags Applied', `Updated ${trackIds.length} tracks.`);
  },

  setSelectedTaggingTracks(ids: string[]) {
    updateState({ selectedTaggingTrackIds: ids });
  },

  async addRemoteDrive(driveConfig: RemoteDriveConfig | Omit<RemoteDriveConfig, 'id'>) {
    if (!requireOnlineFeature(globalState.isOnline, 'remote-storage')) return;
    const newDrive: RemoteDriveConfig = {
      ...driveConfig,
      id: 'id' in driveConfig ? driveConfig.id : `drive-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      isConnected: driveConfig.isConnected ?? true,
      trackCount: driveConfig.trackCount ?? 0,
    };
    const next = [...globalState.remoteDrives.filter((d) => d.id !== newDrive.id), newDrive];
    await audioStorage.saveRemoteDrives(next);
    updateState({ remoteDrives: next });
    notify.success('Remote Drive Added', `Configured "${newDrive.name}" (${newDrive.type.toUpperCase()})`);
    return newDrive;
  },

  async writeBackTagsToRemote(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    const drive = globalState.remoteDrives.find((d) => d.id === track.sourceDriveId);
    if (drive && !requireOnlineFeature(globalState.isOnline, 'remote-storage')) return;

    if (!drive && (track.source === 'local_dir' || track.filePath || track.isOfflineCached)) {
      updateState({ isAiProcessing: true, aiStatusMessage: `Writing updated ID3 tags to local audio file for "${track.title}"...` });
      
      let writtenToDisk = false;
      let diskError: string | undefined;
      if (track.source === 'local_dir' || track.filePath) {
        try {
        const diskRes = await desktopBridge.writeTagsToDisk(track, {
          title: track.title,
          artist: track.artist,
          album: track.album,
          year: track.year,
          genre: track.genre,
          bpm: track.bpm,
          musicalKey: track.musicalKey,
          comment: track.comment,
          lrcLyrics: track.lrcLyrics,
          coverArt: track.coverArt,
        });
        if (diskRes.success) {
          writtenToDisk = true;
          notify.success('Updated Local Disk File', `Tags saved directly in "${track.filePath || track.title}"`);
        } else {
          diskError = diskRes.error || 'Disk changes remain unsaved.';
        }
        } catch (error: any) {
          diskError = error?.message || 'Disk changes remain unsaved.';
        }
      }

      if (!writtenToDisk && !diskError) {
        try {
          const cachedEntry = await audioStorage.getCachedTrackAudioEntry(trackId);
          if (track.isOfflineCached && (!cachedEntry || cachedEntry.blob.size <= 1000)) throw new Error('Cached audio is missing or incomplete.');
          if (cachedEntry && cachedEntry.blob.size > 1000) {
            const buf = await cachedEntry.blob.arrayBuffer();
            assertMp3Audio(buf, track.format);
            const taggedBuf = writeId3v2TagsToAudio(buf, {
              title: track.title,
              artist: track.artist,
              album: track.album,
              year: track.year,
              genre: track.genre,
              bpm: track.bpm,
              musicalKey: track.musicalKey,
            });
            const newBlob = new Blob([taggedBuf], { type: cachedEntry.blob.type || 'audio/mpeg' });
            await audioStorage.cacheTrackAudio(trackId, newBlob, cachedEntry.sourceUrl || undefined, cachedEntry.verified);
          }
        } catch (embErr) {
          diskError = embErr instanceof Error ? embErr.message : String(embErr);
        }
      }

      const cleanTrack = { ...track, tagsDirty: Boolean(diskError) };
      await audioStorage.updateTrack(cleanTrack);

      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? cleanTrack : t)),
        queue: prev.queue.map((t) => (t.id === trackId ? cleanTrack : t)),
        currentTrack: prev.currentTrack?.id === trackId ? cleanTrack : prev.currentTrack,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
      if (diskError) notify.error('Could not write tags to disk', diskError);
      return;
    }

    updateState({ isAiProcessing: true, aiStatusMessage: `Writing updated ID3 tags back to ${drive ? drive.name : 'storage'}...` });

    try {
      const rawPath = track.remotePath || `${drive?.basePath || '/music'}/${track.artist} - ${track.title}.${track.format || 'mp3'}`;
      const targetPath = rawPath.replace(/\\/g, '/');

      const json = await remoteDriveSyncClient({
        action: 'write_back_tags',
        driveConfig: drive || globalState.remoteDrives[0],
        trackId: track.id,
        remotePath: targetPath,
        metadata: {
          title: track.title,
          artist: track.artist,
          album: track.album,
          year: track.year,
          genre: track.genre,
          bpm: track.bpm,
          remotePath: targetPath,
        },
      });
      if (!json.success) throw new Error(json.error || 'Write-back failed');

      const cleanTrack = { ...track, remotePath: targetPath, tagsDirty: false };
      await audioStorage.updateTrack(cleanTrack);

      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? cleanTrack : t)),
        currentTrack: prev.currentTrack?.id === trackId ? cleanTrack : prev.currentTrack,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
    } catch (err: any) {
      console.error('Write back error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      throw err;
    }
  },

  async syncRemoteDrive(driveId: string) {
    if (!requireOnlineFeature(globalState.isOnline, 'remote-storage')) return;
    const drive = globalState.remoteDrives.find((d) => d.id === driveId);
    if (!drive) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Scanning ${drive.name}...` });

    try {
      const json = await remoteDriveSyncClient({
        action: 'scan_drive',
        driveConfig: drive,
      });
      if (!json.success) throw new Error(json.error || 'Drive sync failed');

      const scannedTracks: Track[] = (json.tracks || []).map((t: any) => ({
        ...t,
        url: t.url || INITIAL_TRACKS[Math.floor(Math.random() * INITIAL_TRACKS.length)].url,
        parsedLyrics: parseLrcLyrics(t.lrcLyrics || ''),
      }));

      const existingIds = new Set(globalState.tracks.map((t) => t.id));
      const newTracksToAdd = scannedTracks.filter((t) => !existingIds.has(t.id));
      const combinedTracks = [...globalState.tracks, ...newTracksToAdd];

      await audioStorage.saveTracks(combinedTracks);

      const updatedDrive: RemoteDriveConfig = {
        ...drive,
        isConnected: true,
        lastSyncedAt: json.syncedAt,
        trackCount: (drive.trackCount || 0) + scannedTracks.length,
      };

      await audioStorage.saveRemoteDrives(
        globalState.remoteDrives.map((d) => (d.id === driveId ? updatedDrive : d))
      );

      updateState((prev) => ({
        tracks: combinedTracks,
        remoteDrives: prev.remoteDrives.map((d) => (d.id === driveId ? updatedDrive : d)),
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
    } catch (err: any) {
      console.error('Remote sync error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      throw err;
    }
  },

  async deleteRemoteDrive(driveId: string) {
    const drive = globalState.remoteDrives.find((d) => d.id === driveId);
    const nextDrives = globalState.remoteDrives.filter((d) => d.id !== driveId);
    await audioStorage.saveRemoteDrives(nextDrives);
    updateState({ remoteDrives: nextDrives });
    if (drive) {
      notify.info('Remote Drive Removed', `"${drive.name}" was removed from connected storage`);
    }
  },

  async testDriveConnection(driveConfig: Partial<RemoteDriveConfig>): Promise<import('@/lib/remote/remoteDriveClient').RemoteSyncClientResponse> {
    if (!globalState.isOnline) {
      const message = offlineFeatureReason('remote-storage');
      notify.info('Internet Connection Required', message);
      return { success: false, error: message, message };
    }
    try {
      return await remoteDriveSyncClient({
        action: 'test_connection',
        driveConfig,
      });
    } catch (err: any) {
      const message = err.message || 'Connection test failed';
      return { success: false, error: message, message };
    }
  },

  async addImportedYouTubeTrack(track: Track, autoPlay: boolean = true) {
    let finalTrack = track;
    if (track.coverArt && track.coverArt.startsWith('data:image')) {
      try {
        const coverKey = await coverKeyFor(track, track.coverArt);
        await ensureCover(track.coverArt, coverKey);
        finalTrack = {
          ...track,
          coverKey,
          coverArt: '',
        };
      } catch {}
    }

    await audioStorage.saveTracks([finalTrack]);
    const nextTracks = [finalTrack, ...globalState.tracks.filter((t) => t.id !== finalTrack.id)];
    const nextQueue = [finalTrack, ...globalState.queue.filter((t) => t.id !== finalTrack.id)];

    updateState({
      tracks: nextTracks,
      queue: nextQueue,
    });

    notify.success('YouTube Track Added', `"${finalTrack.title}" added to your catalog`);

    if (autoPlay) {
      await playbackActions.playTrack(finalTrack, nextQueue);
    }
  },

  async deleteTrack(trackId: string) {
    await libraryActions.deleteBatchTracks([trackId]);
  },

  async deleteBatchTracks(trackIds: string[]) {
    if (!trackIds.length) return;
    const idsSet = new Set(trackIds);
    const removedTracks = globalState.tracks.filter((track) => idsSet.has(track.id));

    for (const id of trackIds) {
      objectUrlRegistry.revokeTrackUrls(id);
      const track = globalState.tracks.find((t) => t.id === id);
      if (track?.url?.startsWith('blob:')) {
        objectUrlRegistry.revoke(track.url);
      }
      if (track?.coverArt?.startsWith('blob:')) {
        objectUrlRegistry.revoke(track.coverArt);
      }
      await audioStorage.removeCachedTrackAudio(id).catch(silentCatch);
      await audioStorage.deleteTrack(id).catch(silentCatch);
    }

    const nextTracks = globalState.tracks.filter((t) => !idsSet.has(t.id));
    const nextQueue = globalState.queue.filter((t) => !idsSet.has(t.id));
    const nextHistory = globalState.history.filter((t) => !idsSet.has(t.id));
    const nextPlayEvents = globalState.playEvents.filter((e) => !idsSet.has(e.trackId));
    const nextSelected = globalState.selectedTaggingTrackIds.filter((id) => !idsSet.has(id));

    await audioStorage.saveListeningHistoryIds(nextHistory.map((t) => t.id)).catch(silentCatch);
    await audioStorage.savePlayEvents(nextPlayEvents).catch(silentCatch);

    // Remove from all playlists
    const nextPlaylists = globalState.playlists.map((pl) => ({
      ...pl,
      trackIds: pl.trackIds.filter((id) => !idsSet.has(id)),
      updatedAt: new Date().toISOString(),
    }));
    await audioStorage.savePlaylists(nextPlaylists).catch(silentCatch);

    const isCurrentDeleted = globalState.currentTrack ? idsSet.has(globalState.currentTrack.id) : false;

    updateState({
      tracks: nextTracks,
      queue: nextQueue,
      history: nextHistory,
      playEvents: nextPlayEvents,
      playlists: nextPlaylists,
      selectedTaggingTrackIds: nextSelected,
      currentTrack: isCurrentDeleted ? (nextQueue[0] || null) : globalState.currentTrack,
    });
    releaseRemovedTrackHandles(removedTracks, nextTracks);
  },

  consumeLastFolderScanDelta(): FolderScanDelta {
    const snapshot = { ...lastFolderScanDelta };
    lastFolderScanDelta = { addedCount: 0, updatedCount: 0, removedCount: 0, playlistUpdated: false };
    return snapshot;
  },

  // --- Device & Native Local Music Folders (Zero-Browser-Storage) ---
  async importDeviceMusicFolder() {
    importProgress.start({
      source: 'manual-folder',
      folderName: 'Selecting music folder...',
    });
    updateState({ isAiProcessing: true, aiStatusMessage: 'Selecting music folder on device...' });
    try {
      const result = await desktopBridge.pickAndScanMusicFolder((count, currentName) => {
        importProgress.update({
          processed: count,
          fileName: currentName,
        });
        updateState({ aiStatusMessage: `Scanning device folder (${count} tracks found): ${currentName}` });
      });

      if (!result || (result.tracks.length === 0 && result.playlists.length === 0)) {
        importProgress.dismiss();
        updateState({ isAiProcessing: false, aiStatusMessage: '' });
        if (result && result.tracks.length === 0) {
          notify.info('No Audio Files', 'No supported audio files (.mp3, .flac, .wav, .m4a, .ogg) found in this folder.');
        }
        return null;
      }

      const { tracks: newTracks, folder: scannedFolder, playlists: newPlaylists = [] } = result;
      // Reuse a legacy folder record so existing playlists and disconnect controls stay linked.
      const previousFolder = (globalState.localFolders || []).find((folder) => folder.id === scannedFolder.id || (
        desktopBridge.isTauri() && normalizeLocalPath(folder.path) === normalizeLocalPath(scannedFolder.path)
      ));
      const newFolder = { ...previousFolder, ...scannedFolder, id: previousFolder?.id || scannedFolder.id };
      const { tracks: combinedTracks, folderTracks, addedCount, updatedCount, removedCount } = reconcileLocalTracks(globalState.tracks, newTracks, newFolder.id);
      restoreScannedHandleAliases(folderTracks);
      const nextFolders = [...(globalState.localFolders || []).filter((f) => f.id !== newFolder.id), newFolder];
      const importedPlaylists = importFolderPlaylists(newPlaylists, folderTracks, globalState.playlists, newFolder.path, newFolder.id);
      const importedIds = new Set(importedPlaylists.map((playlist) => playlist.id));
      const combinedPlaylists = [...globalState.playlists.filter((playlist) => !importedIds.has(playlist.id)), ...importedPlaylists];

      importProgress.update({
        phase: 'saving',
        folderName: newFolder.name,
        fileName: 'Saving tracks & playlists to local database...',
        addedCount,
        updatedCount,
        removedCount,
      });

      // Save metadata to IndexedDB (Audio files are streamed directly from disk, NOT duplicated in DB!)
      await audioStorage.saveLocalFolderImport(combinedTracks, nextFolders, combinedPlaylists);

      // FOL-03: Connecting a folder must NOT silently append all tracks to the active play queue!
      updateState({
        tracks: combinedTracks,
        queue: globalState.queue,
        playlists: combinedPlaylists,
        localFolders: nextFolders,
        isAiProcessing: false,
        aiStatusMessage: '',
      });

      notify.success(
        'Folder Connected',
        `Imported ${addedCount} tracks and ${importedPlaylists.length} playlists from "${newFolder.name}"`
      );

      void importProgress.finishAndReload({
        isManual: true,
        hasChanges: addedCount > 0 || updatedCount > 0 || removedCount > 0 || importedPlaylists.length > 0,
        summary: {
          folderName: newFolder.name,
          addedCount,
          updatedCount,
          removedCount,
          synced: [newFolder.name],
        },
      });

      return newFolder;
    } catch (err: any) {
      console.error('Import device folder error:', err);
      importProgress.dismiss();
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Folder Import Failed', err?.message || 'Could not import local folder');
      return null;
    }
  },

  async scanAndAddLocalFolder(folderPath?: string) {
    return libraryActions.importDeviceMusicFolder();
  },

  async backgroundRescanDeviceFolder(folderId: string, onProgress: (count: number, name: string) => void): Promise<FolderScanStatus> {
    return runFolderRescan(folderId, true, onProgress);
  },

  async rescanDeviceMusicFolder(folderId: string) {
    const folder = globalState.localFolders.find((entry) => entry.id === folderId);
    if (!folder) return;
    importProgress.start({
      source: 'rescan',
      folderName: folder.name,
      totalSteps: 1,
    });
    updateState({ isAiProcessing: true, aiStatusMessage: `Rescanning "${folder.name}"...` });
    try {
      const status = await runFolderRescan(folderId, false, (count, name) => {
        importProgress.update({ processed: count, fileName: name });
      });
      if (status === 'busy') {
        importProgress.dismiss();
        notify.info('Rescan deferred', 'The library changed or another folder scan is running. Try again.');
      } else if (status === 'disconnected') {
        importProgress.dismiss();
        notify.info('Folder disconnected', 'Reconnect the folder to scan it.');
      } else {
        const delta = libraryActions.consumeLastFolderScanDelta();
        void importProgress.finishAndReload({
          isManual: true,
          hasChanges: delta.addedCount > 0 || delta.updatedCount > 0 || delta.removedCount > 0 || delta.playlistUpdated,
          summary: {
            folderName: folder.name,
            addedCount: delta.addedCount,
            updatedCount: delta.updatedCount,
            removedCount: delta.removedCount,
            synced: [folder.name],
          },
        });
      }
    } catch (error: any) {
      importProgress.dismiss();
      notify.error('Rescan Failed', error?.message || 'Folder rescan failed');
    } finally { updateState({ isAiProcessing: false, aiStatusMessage: '' }); }
  },

  async removeDeviceMusicFolder(folderId: string) {
    if (activeFolderScan?.folderId === folderId) activeFolderScan.cancel.abort();
    const folder = (globalState.localFolders || []).find((f) => f.id === folderId);
    const nextFolders = (globalState.localFolders || []).filter((f) => f.id !== folderId);
    const folderName = folder ? folder.name : '';

    // FOL-01: Remove tracks that belong to this local folder by stable ID, falling back to name only if ID is absent
    const tracksToRemove = globalState.tracks.filter(
      (t) => t.localFolderId === folderId || (!t.localFolderId && t.localFolderName === folderName)
    );
    const trackIdsToRemove = tracksToRemove.map((t) => t.id);

    if (trackIdsToRemove.length > 0) {
      await libraryActions.deleteBatchTracks(trackIdsToRemove);
    }
    fileRegistry.releaseDirectory(folderId);
    await removePersistedDirectoryHandle(folderId);

    // Remove playlists imported from or linked to this folder; unrelated user playlists remain.
    const folderPath = (folder?.path || '').replace(/\\/g, '/').replace(/\/$/, '');
    const belongsToFolder = (pl: (typeof globalState.playlists)[number]) => {
      if (pl.sourceFolderId === folderId) return true;
      if (pl.importFolderId) return pl.importFolderId === folderId;
      const source = pl.importSourcePath?.replace(/\\/g, '/');
      return Boolean(folderPath && source?.startsWith(`${folderPath}/`));
    };
    const removedPlaylists = globalState.playlists.filter(belongsToFolder);
    const remainingPlaylists = globalState.playlists.filter((pl) => !belongsToFolder(pl));
    await Promise.all(removedPlaylists.map((pl) => audioStorage.deletePlaylist(pl.id)));
    await audioStorage.saveLocalFolders(nextFolders);
    updateState({ localFolders: nextFolders, playlists: remainingPlaylists });

    notify.info('Folder Removed', `Disconnected "${folderName}" and removed ${trackIdsToRemove.length} tracks and ${removedPlaylists.length} linked playlists`);
  },

  async revealTrackInFileManager(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (track) {
      await desktopBridge.revealInFileManager(track);
    }
  },
};

