import { Track, TrackMetadata, RemoteDriveConfig, LocalFolderConfig } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { objectUrlRegistry } from '@/lib/storage/objectUrlRegistry';
import { notify } from '@/lib/toast';
import { desktopBridge } from '@/lib/native/desktopBridge';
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
import { globalState, updateState, silentCatch, triggerHaptic, ensureSystemFavoritesPlaylist } from '../core';
import { playbackActions } from './playbackSlice';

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
        candidates.push(`/api/youtube/stream?v=${ytId}`);
      } else {
        if (track.url && !track.url.startsWith('blob:')) {
          candidates.push(track.url);
        }
        candidates.push(`/api/stream?trackId=${trackId}`);
      }

      for (const candidateUrl of candidates) {
        try {
          const res = await fetch(candidateUrl, { signal: AbortSignal.timeout(30000) });
          if (res.ok) {
            const candidateBlob = await res.blob();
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
        cachedOfflineTrackIds: cachedIds,
      }));
    }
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
      await audioStorage.saveTracks(newTracks);
      const cachedIds = await audioStorage.getCachedTrackIds();
      updateState((prev) => ({
        tracks: [...newTracks, ...prev.tracks],
        queue: [...newTracks, ...prev.queue],
        cachedOfflineTrackIds: cachedIds,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
    } else {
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

  async saveTrackMetadataLocally(trackId: string, metadata?: Partial<TrackMetadata>) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;
    const updated: Track = {
      ...track,
      ...(metadata || {}),
      tagsDirty: false,
    };

    // If local device track, write directly to the physical file on disk
    if (track.source === 'local_dir' || track.filePath) {
      try {
        const diskRes = await desktopBridge.writeTagsToDisk(track, {
          ...(metadata || {}),
          coverArt: updated.coverArt,
        });
        if (diskRes.success) {
          notify.success('Physical File Updated', `ID3 tags written directly into local file`);
        }
      } catch (diskErr) {
        console.warn('Direct disk tag write notice:', diskErr);
      }
    } else if (track.isOfflineCached) {
      try {
        const cachedEntry = await audioStorage.getCachedTrackAudioEntry(trackId);
        if (cachedEntry && cachedEntry.blob.size > 1000) {
          const buf = await cachedEntry.blob.arrayBuffer();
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
        }
      } catch (embErr) {
        console.warn('ID3 tag embedding notice:', embErr);
      }
    }

    await audioStorage.updateTrack(updated);
    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
    }));
    notify.success('Tags Saved Locally', updated.title);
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
      for (const track of dirtyTracks) {
        const cleanTrack: Track = { ...track, tagsDirty: false };
        if (track.source === 'local_dir' || track.isOfflineCached) {
          try {
            const cachedEntry = await audioStorage.getCachedTrackAudioEntry(track.id);
            if (cachedEntry && cachedEntry.blob.size > 1000) {
              const buf = await cachedEntry.blob.arrayBuffer();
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
          } catch (e) {}
        }
        await audioStorage.updateTrack(cleanTrack);
        updatedList.push(cleanTrack);
      }

      const updatedMap = new Map(updatedList.map((t) => [t.id, t]));
      updateState((prev) => ({
        tracks: prev.tracks.map((t) => updatedMap.get(t.id) || t),
        currentTrack: prev.currentTrack && updatedMap.has(prev.currentTrack.id) ? updatedMap.get(prev.currentTrack.id)! : prev.currentTrack,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
      notify.success('All Tags Saved', `Persisted changes for ${dirtyTracks.length} tracks.`);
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

    if (!drive && (track.source === 'local_dir' || track.filePath || track.isOfflineCached)) {
      updateState({ isAiProcessing: true, aiStatusMessage: `Writing updated ID3 tags to local audio file for "${track.title}"...` });
      
      let writtenToDisk = false;
      if (track.source === 'local_dir' || track.filePath) {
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
        }
      }

      if (!writtenToDisk) {
        try {
          const cachedEntry = await audioStorage.getCachedTrackAudioEntry(trackId);
          if (cachedEntry && cachedEntry.blob.size > 1000) {
            const buf = await cachedEntry.blob.arrayBuffer();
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
          console.warn('Local ID3 tag embedding notice:', embErr);
        }
      }

      const cleanTrack = { ...track, tagsDirty: false };
      await audioStorage.updateTrack(cleanTrack);

      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? cleanTrack : t)),
        currentTrack: prev.currentTrack?.id === trackId ? cleanTrack : prev.currentTrack,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
      return;
    }

    updateState({ isAiProcessing: true, aiStatusMessage: `Writing updated ID3 tags back to ${drive ? drive.name : 'storage'}...` });

    try {
      const rawPath = track.remotePath || `${drive?.basePath || '/music'}/${track.artist} - ${track.title}.${track.format || 'mp3'}`;
      const targetPath = rawPath.replace(/\\/g, '/');

      const res = await fetch('/api/remote/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
        }),
      });

      const json = await res.json();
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
    const drive = globalState.remoteDrives.find((d) => d.id === driveId);
    if (!drive) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Scanning ${drive.name}...` });

    try {
      const res = await fetch('/api/remote/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'scan_drive',
          driveConfig: drive,
        }),
      });

      const json = await res.json();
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

  async testDriveConnection(driveConfig: Partial<RemoteDriveConfig>) {
    try {
      const res = await fetch('/api/remote/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test_connection',
          driveConfig,
        }),
      });
      return await res.json();
    } catch (err: any) {
      return { success: false, error: err.message || 'Connection test failed' };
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
    const nextSelected = globalState.selectedTaggingTrackIds.filter((id) => !idsSet.has(id));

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
      playlists: nextPlaylists,
      selectedTaggingTrackIds: nextSelected,
      currentTrack: isCurrentDeleted ? (nextQueue[0] || null) : globalState.currentTrack,
    });
  },

  // --- Device & Native Local Music Folders (Zero-Browser-Storage) ---
  async importDeviceMusicFolder() {
    updateState({ isAiProcessing: true, aiStatusMessage: 'Selecting music folder on device...' });
    try {
      const result = await desktopBridge.pickAndScanMusicFolder((count, currentName) => {
        updateState({ aiStatusMessage: `Scanning device folder (${count} tracks found): ${currentName}` });
      });

      if (!result || result.tracks.length === 0) {
        updateState({ isAiProcessing: false, aiStatusMessage: '' });
        if (result && result.tracks.length === 0) {
          notify.info('No Audio Files', 'No supported audio files (.mp3, .flac, .wav, .m4a, .ogg) found in this folder.');
        }
        return null;
      }

      const { tracks: newTracks, folder: newFolder, playlists: newPlaylists = [] } = result;

      // Deduplicate with existing tracks by ID / filePath
      const existingIds = new Set(globalState.tracks.map((t) => t.id));
      const existingPaths = new Set(globalState.tracks.map((t) => t.filePath).filter(Boolean));
      const filteredNewTracks = newTracks.filter((t) => !existingIds.has(t.id) && (!t.filePath || !existingPaths.has(t.filePath)));

      const combinedTracks = [...globalState.tracks, ...filteredNewTracks];
      const nextFolders = [...(globalState.localFolders || []).filter((f) => f.id !== newFolder.id), newFolder];

      // Cleanly merge imported playlists
      const combinedPlaylists = [...globalState.playlists];
      for (const pl of newPlaylists) {
        if (!combinedPlaylists.some(p => p.name.toLowerCase() === pl.name.toLowerCase())) {
          combinedPlaylists.push(pl);
        }
      }

      // Save metadata to IndexedDB (Audio files are streamed directly from disk, NOT duplicated in DB!)
      await audioStorage.saveTracks(combinedTracks);
      await audioStorage.saveLocalFolders(nextFolders);
      await audioStorage.savePlaylists(combinedPlaylists);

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
        `Imported ${filteredNewTracks.length} tracks from "${newFolder.name}" without browser memory duplication!`
      );

      return newFolder;
    } catch (err: any) {
      console.error('Import device folder error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Folder Import Failed', err?.message || 'Could not import local folder');
      return null;
    }
  },

  async scanAndAddLocalFolder(folderPath?: string) {
    return libraryActions.importDeviceMusicFolder();
  },

  async rescanDeviceMusicFolder(folderId: string) {
    const folder = (globalState.localFolders || []).find((f) => f.id === folderId);
    if (!folder) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Rescanning "${folder.name}"...` });
    try {
      const scannedTracks = await desktopBridge.rescanFolder(folder);
      if (scannedTracks.length > 0) {
        const existingMap = new Map(globalState.tracks.map((t) => [t.id, t]));
        for (const st of scannedTracks) {
          existingMap.set(st.id, { ...existingMap.get(st.id), ...st, localFolderId: folderId });
        }
        const updatedTracks = Array.from(existingMap.values());
        const updatedFolder = {
          ...folder,
          trackCount: scannedTracks.length,
          lastScannedAt: new Date().toISOString(),
        };
        const updatedFolders = (globalState.localFolders || []).map((f) => (f.id === folderId ? updatedFolder : f));

        // Sync folder-backed playlists (FOL-02 / T12.6)
        const folderTracks = updatedTracks.filter(
          (t) => t.localFolderId === folderId || (!t.localFolderId && t.localFolderName === folder.name)
        );
        const syncedPlaylists = globalState.playlists.map((pl) => {
          if (pl.sourceFolderId === folderId && pl.sourceFolderSync !== false) {
            return syncFolderPlaylist(pl, folderTracks);
          }
          return pl;
        });

        await audioStorage.saveTracks(updatedTracks);
        await audioStorage.saveLocalFolders(updatedFolders);
        await audioStorage.savePlaylists(syncedPlaylists);

        // FOL-03: Rescan must NOT modify queue
        updateState({
          tracks: updatedTracks,
          localFolders: updatedFolders,
          playlists: syncedPlaylists,
          isAiProcessing: false,
          aiStatusMessage: '',
        });
        notify.success('Folder Rescanned', `Synchronized ${scannedTracks.length} tracks from "${folder.name}"`);
      } else {
        updateState({ isAiProcessing: false, aiStatusMessage: '' });
        notify.info('Rescan Finished', `No new audio files discovered in "${folder.name}"`);
      }
    } catch (e: any) {
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Rescan Failed', e?.message || 'Folder rescan failed');
    }
  },

  async removeDeviceMusicFolder(folderId: string) {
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

    // Unlink any playlists synced to this folder
    const unlinkedPlaylists = globalState.playlists.map((pl) => {
      if (pl.sourceFolderId === folderId) {
        return {
          ...pl,
          sourceFolderId: undefined,
          sourceFolderSync: false,
          updatedAt: new Date().toISOString(),
        };
      }
      return pl;
    });

    await audioStorage.saveLocalFolders(nextFolders);
    await audioStorage.savePlaylists(unlinkedPlaylists);
    updateState({ localFolders: nextFolders, playlists: unlinkedPlaylists });

    notify.info('Folder Removed', `Disconnected "${folderName}" and removed ${trackIdsToRemove.length} associated tracks`);
  },

  async revealTrackInFileManager(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (track) {
      await desktopBridge.revealInFileManager(track);
    }
  },
};

