/*
 * Update shared state for playlists actions.
 * Keep feature state changes in the central store instead of screen-local copies.
 * Connects to `lib/store/core.ts` and `lib/store/playerStore.ts`.
 */

import { Playlist, Track, LocalFolderConfig } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { notify } from '@/lib/toast';
import {
  sortFolderTracks,
  generateUniquePlaylistName,
  syncFolderPlaylist,
  FolderPlaylistSortOption,
} from '@/lib/audio/folderPlaylist';
import {
  globalState,
  updateState,
  silentCatch,
  safeFetchJson,
  ensureSystemFavoritesPlaylist,
  SYSTEM_FAVORITES_PLAYLIST_ID,
} from '../core';
import { libraryActions } from './librarySlice';
import { generatePlaylist } from '@/lib/ai/playlist/engine';
import { basicKeywordMatch } from '@/lib/ai/playlist/basic';
import { parsePlaylistImport } from '@/lib/playlists/importResolver';
import { getTrackEnergyPercent } from '@/lib/audio/energy';
import { remoteDriveSyncClient } from '@/lib/remote/remoteDriveClient';

export const playlistsActions = {
  // Playlist navigation & selection
  openPlaylist(playlistId: string) {
    updateState({
      selectedPlaylistId: playlistId,
      activeTab: 'playlists',
    });
  },

  setSelectedPlaylistId(playlistId: string | null) {
    updateState({ selectedPlaylistId: playlistId });
  },

  // Playlist management
  async createPlaylist(name: string, description?: string, trackIds: string[] = [], options?: Partial<Playlist>) {
    const newPl: Playlist = {
      id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || 'New Playlist',
      description: description ?? '',
      importSourceLabel: options?.importSourceLabel,
      coverArt: options?.coverArt,
      coverArtMode: options?.coverArtMode || (options?.coverArt ? 'custom' : 'collated'),
      trackIds,
      isSmart: options?.isSmart || false,
      smartPrompt: options?.smartPrompt,
      smartRules: options?.smartRules || [],
      ruleMatchMode: options?.ruleMatchMode || 'all',
      sourcePlaylistIds: options?.sourcePlaylistIds || [],
      isOfflineAvailable: options?.isOfflineAvailable || false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const synced = ensureSystemFavoritesPlaylist([newPl, ...globalState.playlists], globalState.tracks);
    await audioStorage.savePlaylists(synced);
    updateState({ playlists: synced });
    return newPl;
  },

  async updatePlaylistDetails(playlistId: string, updates: Partial<Playlist>) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const isSys = pl.isSystem || pl.isFavorites || pl.id === SYSTEM_FAVORITES_PLAYLIST_ID;
    const updated: Playlist = {
      ...pl,
      ...updates,
      ...(isSys ? { name: 'Favorites', isSystem: true, isFavorites: true } : {}),
      updatedAt: new Date().toISOString(),
    };
    const synced = ensureSystemFavoritesPlaylist(
      globalState.playlists.map((p) => (p.id === playlistId ? updated : p)),
      globalState.tracks
    );
    await audioStorage.savePlaylists(synced);
    updateState({ playlists: synced });
  },

  async duplicatePlaylist(playlistId: string) {
    const original = globalState.playlists.find((p) => p.id === playlistId);
    if (!original) return;
    const isSys = original.isSystem || original.isFavorites || original.id === SYSTEM_FAVORITES_PLAYLIST_ID;
    const copyName = isSys ? 'Favorites (Copy)' : `${original.name} (Copy)`;
    const newPl: Playlist = {
      ...original,
      id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: copyName,
      isSystem: false,
      isFavorites: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const synced = ensureSystemFavoritesPlaylist([newPl, ...globalState.playlists], globalState.tracks);
    await audioStorage.savePlaylists(synced);
    updateState({ playlists: synced });
    notify.success('Duplicated Playlist', copyName);
    return newPl;
  },

  async deletePlaylist(id: string) {
    const pl = globalState.playlists.find((p) => p.id === id);
    if (pl?.isSystem || pl?.isFavorites || id === SYSTEM_FAVORITES_PLAYLIST_ID) {
      notify.warning('Protected Playlist', 'The Favorites playlist is system-protected and cannot be deleted.');
      return;
    }
    await audioStorage.deletePlaylist(id);
    updateState((prev) => ({
      playlists: ensureSystemFavoritesPlaylist(prev.playlists.filter((p) => p.id !== id), prev.tracks),
    }));
  },

  async togglePinPlaylist(playlistId: string) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const isNowPinned = !pl.isPinned;
    const updated: Playlist = {
      ...pl,
      isPinned: isNowPinned,
      pinnedAt: isNowPinned ? Date.now() : undefined,
      updatedAt: new Date().toISOString(),
    };
    const synced = ensureSystemFavoritesPlaylist(
      globalState.playlists.map((p) => (p.id === playlistId ? updated : p)),
      globalState.tracks
    );
    await audioStorage.savePlaylists(synced);
    updateState({ playlists: synced });
    notify.success(isNowPinned ? 'Pinned to Home' : 'Unpinned from Home', pl.name);
  },

  async addTrackToPlaylist(playlistId: string, trackId: string | string[]) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const idsToAdd = Array.isArray(trackId) ? trackId : [trackId];
    const existing = new Set(pl.trackIds);
    const newTrackIds = idsToAdd.filter((id) => !existing.has(id));
    if (newTrackIds.length === 0) return;
    const isSys = pl.isSystem || pl.isFavorites || pl.id === SYSTEM_FAVORITES_PLAYLIST_ID;
    if (isSys) {
      const nextTracks = globalState.tracks.map((t) => {
        if (newTrackIds.includes(t.id)) {
          const updated = { ...t, isFavorite: true };
          audioStorage.updateTrack(updated).catch(silentCatch);
          return updated;
        }
        return t;
      });
      const synced = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
      await audioStorage.savePlaylists(synced);
      updateState({ tracks: nextTracks, playlists: synced });
      notify.success('Added to Favorites', `${newTrackIds.length} tracks added to Favorites`);
      return;
    }

    const updated: Playlist = {
      ...pl,
      trackIds: [...pl.trackIds, ...newTrackIds],
      updatedAt: new Date().toISOString(),
    };
    const next = globalState.playlists.map((p) => (p.id === playlistId ? updated : p));
    await audioStorage.savePlaylists(next);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('bajaate_recent_playlist', JSON.stringify({ id: playlistId, timestamp: Date.now() }));
      }
    } catch {
      // ignore
    }
    updateState({ playlists: next });
  },

  async updatePlaylistTracks(playlistId: string, trackIds: string[]) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const isSys = pl.isSystem || pl.isFavorites || pl.id === SYSTEM_FAVORITES_PLAYLIST_ID;
    if (isSys) {
      const favSet = new Set(trackIds);
      const nextTracks = globalState.tracks.map((t) => {
        const isFav = favSet.has(t.id);
        if (t.isFavorite !== isFav) {
          const updated = { ...t, isFavorite: isFav };
          audioStorage.updateTrack(updated).catch(silentCatch);
          return updated;
        }
        return t;
      });
      const synced = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
      await audioStorage.savePlaylists(synced);
      updateState({ tracks: nextTracks, playlists: synced });
      return;
    }

    const updated: Playlist = {
      ...pl,
      trackIds,
      updatedAt: new Date().toISOString(),
    };
    const next = globalState.playlists.map((p) => (p.id === playlistId ? updated : p));
    await audioStorage.savePlaylists(next);
    updateState({ playlists: next });
  },

  async reorderPlaylistTracks(playlistId: string, newTrackIds: string[]) {
    return this.updatePlaylistTracks(playlistId, newTrackIds);
  },

  async commitPlaylistSortOrder(playlistId: string, orderedTrackIds: string[]) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl || pl.isSmart) return;
    await this.updatePlaylistTracks(playlistId, orderedTrackIds);
    const nextSorts = {
      ...globalState.playlistViewSorts,
      [playlistId]: { sortBy: 'custom' as const, sortDirection: 'asc' as const },
    };
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('bajaate_playlist_view_sorts_v1', JSON.stringify(nextSorts));
      } catch {}
    }
    updateState({ playlistViewSorts: nextSorts });
    notify.success('Playlist Order Saved', `Saved custom track order for "${pl.name}".`);
  },

  async removeTrackFromPlaylist(playlistId: string, trackId: string | string[]) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const removeSet = new Set(Array.isArray(trackId) ? trackId : [trackId]);
    const isSys = pl.isSystem || pl.isFavorites || pl.id === SYSTEM_FAVORITES_PLAYLIST_ID;

    if (isSys) {
      const nextTracks = globalState.tracks.map((t) => {
        if (removeSet.has(t.id)) {
          const updated = { ...t, isFavorite: false };
          audioStorage.updateTrack(updated).catch(silentCatch);
          return updated;
        }
        return t;
      });
      const synced = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
      await audioStorage.savePlaylists(synced);
      updateState({ tracks: nextTracks, playlists: synced });
      notify.info('Removed from Favorites', 'Tracks un-favorited successfully');
      return;
    }

    const isFolderSynced = Boolean(pl.sourceFolderId);
    const updatedExcluded = isFolderSynced
      ? Array.from(new Set([...(pl.excludedTrackIds || []), ...Array.from(removeSet)]))
      : pl.excludedTrackIds;

    const updated: Playlist = {
      ...pl,
      trackIds: pl.trackIds.filter((id) => !removeSet.has(id)),
      excludedTrackIds: updatedExcluded,
      updatedAt: new Date().toISOString(),
    };
    const next = globalState.playlists.map((p) => (p.id === playlistId ? updated : p));
    await audioStorage.savePlaylists(next);
    updateState({ playlists: next });
  },

  async removeTracksFromPlaylists(playlistIds: string[], trackIds: string[]) {
    if (!playlistIds.length || !trackIds.length) return;
    const plSet = new Set(playlistIds);
    const removeSet = new Set(trackIds);

    let nextTracks = globalState.tracks;
    let favoritesRemoved = false;

    const includesFavorites = globalState.playlists.some(
      (pl) => plSet.has(pl.id) && (pl.isSystem || pl.isFavorites || pl.id === SYSTEM_FAVORITES_PLAYLIST_ID)
    );

    if (includesFavorites) {
      favoritesRemoved = true;
      nextTracks = globalState.tracks.map((t) => {
        if (removeSet.has(t.id) && t.isFavorite) {
          const updated = { ...t, isFavorite: false };
          audioStorage.updateTrack(updated).catch(silentCatch);
          return updated;
        }
        return t;
      });
    }

    const updatedPlaylists = globalState.playlists.map((pl) => {
      if (!plSet.has(pl.id)) return pl;
      const isSys = pl.isSystem || pl.isFavorites || pl.id === SYSTEM_FAVORITES_PLAYLIST_ID;
      if (isSys) return pl;
      const isFolderSynced = Boolean(pl.sourceFolderId);
      const updatedExcluded = isFolderSynced
        ? Array.from(new Set([...(pl.excludedTrackIds || []), ...Array.from(removeSet)]))
        : pl.excludedTrackIds;
      return {
        ...pl,
        trackIds: pl.trackIds.filter((id) => !removeSet.has(id)),
        excludedTrackIds: updatedExcluded,
        updatedAt: new Date().toISOString(),
      };
    });

    const synced = ensureSystemFavoritesPlaylist(updatedPlaylists, nextTracks);
    await audioStorage.savePlaylists(synced);

    updateState((prev) => ({
      tracks: favoritesRemoved ? nextTracks : prev.tracks,
      currentTrack: favoritesRemoved && prev.currentTrack && removeSet.has(prev.currentTrack.id)
        ? { ...prev.currentTrack, isFavorite: false }
        : prev.currentTrack,
      playlists: synced,
    }));
  },

  // Folder as Playlist Actions (FOL-02 / T12.6)
  async createPlaylistFromFolder(
    folder: LocalFolderConfig,
    options?: {
      name?: string;
      keepInSync?: boolean;
      sortBy?: FolderPlaylistSortOption;
    }
  ) {
    const folderTracks = globalState.tracks.filter(
      (t) => t.localFolderId === folder.id || (!t.localFolderId && t.localFolderName === folder.name)
    );

    const sortBy = options?.sortBy || 'filename';
    const keepInSync = options?.keepInSync !== false;
    const sortedTracks = sortFolderTracks(folderTracks, sortBy);

    const baseName = options?.name?.trim() || folder.name || 'Folder Playlist';
    const uniqueName = generateUniquePlaylistName(baseName, globalState.playlists);

    const newPl: Playlist = {
      id: `pl-folder-${folder.id}-${Date.now()}`,
      name: uniqueName,
      description: '',
      importSourceLabel: `Synced with local device folder "${folder.name}"`,
      trackIds: sortedTracks.map((t) => t.id),
      sourceFolderId: folder.id,
      sourceFolderSync: keepInSync,
      excludedTrackIds: [],
      coverArt: sortedTracks[0]?.coverArt,
      coverArtMode: 'collated',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const synced = ensureSystemFavoritesPlaylist([newPl, ...globalState.playlists], globalState.tracks);
    await audioStorage.savePlaylists(synced);
    updateState({ playlists: synced, selectedPlaylistId: newPl.id, activeTab: 'playlists' });
    notify.success('Playlist Created', `Created "${uniqueName}" (${sortedTracks.length} tracks) from folder`);
    return newPl;
  },

  async toggleFolderPlaylistSync(playlistId: string) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl || !pl.sourceFolderId) return;

    const nextSync = !pl.sourceFolderSync;
    const updated: Playlist = {
      ...pl,
      sourceFolderSync: nextSync,
      updatedAt: new Date().toISOString(),
    };

    const synced = ensureSystemFavoritesPlaylist(
      globalState.playlists.map((p) => (p.id === playlistId ? updated : p)),
      globalState.tracks
    );
    await audioStorage.savePlaylists(synced);
    updateState({ playlists: synced });
    notify.info(nextSync ? 'Sync Enabled' : 'Sync Paused', `Folder synchronization is now ${nextSync ? 'active' : 'paused'} for "${pl.name}".`);
  },

  async syncFolderPlaylistNow(playlistId: string) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl || !pl.sourceFolderId) return;

    const folder = (globalState.localFolders || []).find((f) => f.id === pl.sourceFolderId);
    const folderTracks = globalState.tracks.filter(
      (t) => t.localFolderId === pl.sourceFolderId || (!t.localFolderId && folder && t.localFolderName === folder.name)
    );

    const synced = syncFolderPlaylist(pl, folderTracks);
    const nextPlaylists = globalState.playlists.map((p) => (p.id === playlistId ? synced : p));
    await audioStorage.savePlaylists(nextPlaylists);
    updateState({ playlists: nextPlaylists });
    notify.success('Playlist Synchronized', `"${pl.name}" updated with current folder contents (${synced.trackIds.length} tracks).`);
  },

  // AI & Smart Playlist Generators
  async generateAiSmartPlaylist(prompt: string, sourcePlaylistIds?: string[]) {
    updateState({ isAiProcessing: true, aiStatusMessage: `Gemini AI is parsing request & curating tracks...` });
    try {
      let candidateCatalog = globalState.tracks;
      if (sourcePlaylistIds && sourcePlaylistIds.length > 0) {
        const scopedTrackIds = new Set<string>();
        for (const plId of sourcePlaylistIds) {
          const pl = globalState.playlists.find((p) => p.id === plId);
          if (pl) pl.trackIds.forEach((id) => scopedTrackIds.add(id));
        }
        candidateCatalog = globalState.tracks.filter((t) => scopedTrackIds.has(t.id));
      }

      const result = await generatePlaylist({
        prompt,
        tracks: candidateCatalog,
        targetCount: 'auto',
        strictness: 'balanced',
        order: 'flow',
        wantSmartRules: true,
      });

      const matchedIds = result.items.map((i) => i.trackId);

      const newPl = await playlistsActions.createPlaylist(
        result.title || 'AI Curated Playlist',
        result.description || prompt,
        matchedIds,
        {
          isSmart: true,
          smartPrompt: prompt,
          smartRules: result.smartRules || [],
          ruleMatchMode: result.ruleMatchMode || 'all',
          sourcePlaylistIds: sourcePlaylistIds || [],
        }
      );

      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.success('AI Playlist Created', `${newPl.name} (${matchedIds.length} tracks)`);
      return newPl;
    } catch (err: any) {
      console.error('Smart playlist error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('AI Generation Error', err.userMessage || err.message || 'Could not generate playlist');
      throw err;
    }
  },

  async generateSimilarVibePlaylist(seedTrack: Track) {
    updateState({ isAiProcessing: true, aiStatusMessage: `Matching acoustic vibes with "${seedTrack.title}"...` });
    try {
      const prompt = `Create a cohesive playlist matching the vibe, tempo, and mood of "${seedTrack.title}" by ${seedTrack.artist}`;
      try {
        const result = await generatePlaylist({
          prompt,
          tracks: globalState.tracks,
          targetCount: 25,
          strictness: 'balanced',
          order: 'flow',
          pinnedTrackIds: [seedTrack.id],
        });

        const matchedIds = result.items.map((i) => i.trackId);
        const newPl = await playlistsActions.createPlaylist(
          result.title || `Vibe: ${seedTrack.title}`,
          result.description || `Tracks matching the vibe of ${seedTrack.title}`,
          matchedIds
        );
        updateState({ isAiProcessing: false, aiStatusMessage: '' });
        notify.success('Vibe Playlist Created', `${newPl.name} (${matchedIds.length} tracks)`);
        return newPl;
      } catch (aiErr) {
        console.warn('AI playlist failed, using deterministic basic matcher:', aiErr);
        const basicResult = basicKeywordMatch(
          `${seedTrack.title} ${seedTrack.artist} ${seedTrack.genre || ''}`,
          globalState.tracks
        );
        const matchedIds = [seedTrack.id, ...basicResult.items.filter((i) => i.trackId !== seedTrack.id).map((i) => i.trackId)];
        const newPl = await playlistsActions.createPlaylist(
          `Vibe: ${seedTrack.title} (Basic)`,
          `Basic keyword match for ${seedTrack.title}. AI was unavailable.`,
          matchedIds
        );
        updateState({ isAiProcessing: false, aiStatusMessage: '' });
        notify.info('Created with Basic Match', `${newPl.name} (${matchedIds.length} tracks)`);
        return newPl;
      }
    } catch (err: any) {
      console.error('Similar vibe playlist error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Playlist Error', err.message || 'Could not generate similar vibe playlist');
      throw err;
    }
  },

  async generateArtistRadio(artistName: string) {
    updateState({ isAiProcessing: true, aiStatusMessage: `Creating Artist Radio for ${artistName}...` });
    try {
      const normalizedArtist = artistName.trim().toLowerCase();
      const artistTracks = globalState.tracks.filter(
        (t) => (t.artist || '').toLowerCase() === normalizedArtist ||
               (t.albumArtist || '').toLowerCase() === normalizedArtist
      );

      const genres = new Set<string>();
      const moods = new Set<string>();
      let avgBpm = 0;
      let bpmCount = 0;
      let avgEnergy = 0;
      let energyCount = 0;

      for (const t of artistTracks) {
        if (t.genre) genres.add(t.genre.toLowerCase());
        if (t.mood) t.mood.forEach((m) => moods.add(m.toLowerCase()));
        if (t.bpm) { avgBpm += t.bpm; bpmCount++; }
        const normalizedEnergy = getTrackEnergyPercent(t);
        if (normalizedEnergy !== null) { avgEnergy += normalizedEnergy; energyCount++; }
      }
      if (bpmCount > 0) avgBpm /= bpmCount;
      if (energyCount > 0) avgEnergy /= energyCount;

      const scoredOtherTracks = globalState.tracks
        .filter((t) => (t.artist || '').toLowerCase() !== normalizedArtist)
        .map((t) => {
          let score = 0;
          if (t.genre && genres.has(t.genre.toLowerCase())) score += 35;
          if (t.mood && t.mood.some((m) => moods.has(m.toLowerCase()))) score += 20;
          if (avgBpm > 0 && t.bpm) {
            const diff = Math.abs(t.bpm - avgBpm);
            if (diff <= 15) score += 20;
            else if (diff <= 30) score += 10;
          }
          const candEnergy = getTrackEnergyPercent(t);
          if (avgEnergy > 0 && candEnergy !== null) {
            const diff = Math.abs(candEnergy - avgEnergy);
            if (diff <= 20) score += 15;
            else if (diff <= 35) score += 8;
          }
          return { track: t, score };
        })
        .filter((item) => item.score > 15)
        .sort((a, b) => b.score - a.score)
        .map((item) => item.track);

      const radioTracks: Track[] = [];
      const primaryPool = [...artistTracks].sort(() => Math.random() - 0.5);
      const secondaryPool = scoredOtherTracks.slice(0, 30);

      while (primaryPool.length > 0 || secondaryPool.length > 0) {
        if (primaryPool.length > 0) radioTracks.push(primaryPool.shift()!);
        if (secondaryPool.length > 0) radioTracks.push(secondaryPool.shift()!);
      }

      const radioTrackIds = radioTracks.map((t) => t.id).slice(0, 40);
      const title = `${artistName} Radio`;
      const description = `Dynamic radio mix featuring ${artistName} and acoustically matched tracks from your library.`;

      const newPl = await playlistsActions.createPlaylist(
        title,
        description,
        radioTrackIds,
        {
          isSmart: true,
          smartPrompt: `Radio for ${artistName}`,
          sourcePlaylistIds: [],
        }
      );

      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.success('Artist Radio Created', `Station ready with ${radioTrackIds.length} tracks`);
      return newPl;
    } catch (err: any) {
      console.error('Artist radio creation error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Radio Creation Failed', err.message || 'Could not create artist radio');
      throw err;
    }
  },

  // Offline Playlist Caching
  async togglePlaylistOffline(playlistId: string) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;

    const nextState = !pl.isOfflineAvailable;
    updateState({
      isAiProcessing: true,
      aiStatusMessage: nextState
        ? `Downloading ${pl.trackIds.length} tracks in "${pl.name}" for offline playback...`
        : `Updating offline state for "${pl.name}"...`,
    });

    try {
      if (nextState) {
        const plTracks = globalState.tracks.filter((t) => pl.trackIds.includes(t.id));
        for (let i = 0; i < plTracks.length; i++) {
          const tr = plTracks[i];
          updateState({
            aiStatusMessage: `Downloading offline track ${i + 1} of ${plTracks.length}: ${tr.title}...`,
          });
          if (!globalState.cachedOfflineTrackIds.includes(tr.id)) {
            await libraryActions.cacheTrackOffline(tr.id);
          }
        }
      }

      await playlistsActions.updatePlaylistDetails(playlistId, { isOfflineAvailable: nextState });
      updateState({ isAiProcessing: false, aiStatusMessage: '' });

      if (nextState) {
        notify.success('Offline Vault Updated', `"${pl.name}" is now ready for offline playback`);
      } else {
        notify.info('Offline Vault Updated', `Disabled offline availability for "${pl.name}"`);
      }
    } catch (err: any) {
      console.error('Offline playlist caching error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Offline Sync Error', err.message || 'Failed to download playlist tracks');
    }
  },

  // Sync Playlist metadata to remote storage
  async syncPlaylistToRemote(playlistId: string, driveId?: string) {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;

    const drive = driveId
      ? globalState.remoteDrives.find((d) => d.id === driveId)
      : globalState.remoteDrives[0];

    updateState({ isAiProcessing: true, aiStatusMessage: `Syncing playlist "${pl.name}" to remote drive...` });

    try {
      const plTracks = globalState.tracks.filter((t) => pl.trackIds.includes(t.id));
      const json = await remoteDriveSyncClient({
        action: 'write_back_tags',
        driveConfig: drive || globalState.remoteDrives[0],
        metadata: {
          type: 'playlist_definition',
          playlist: {
            ...pl,
            tracks: plTracks.map((t) => ({
              id: t.id,
              title: t.title,
              artist: t.artist,
              album: t.album,
              remotePath: t.remotePath,
              duration: t.duration,
            })),
          },
        },
      });
      if (!json.success) throw new Error(json.error || 'Remote sync failed');

      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.success('Remote Sync Complete', `Synced "${pl.name}" JSON metadata to ${drive ? drive.name : 'cloud storage'}`);
    } catch (err: any) {
      console.error('Remote playlist sync failed:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Sync Error', err.message || 'Failed to sync playlist to remote storage');
    }
  },

  // Playlist Import (.m3u, .m3u8, .pls, .json)
  async importPlaylistFromContent(fileName: string, fileContent: string) {
    let imported: ReturnType<typeof parsePlaylistImport>;
    try {
      imported = parsePlaylistImport(fileName, fileContent, globalState.tracks);
    } catch (error) {
      notify.error('Playlist Import Failed', error instanceof Error ? error.message : 'Could not read this playlist.');
      return;
    }
    const matchedTrackIds = imported.trackIds;
    if (imported.isFavorites) {
      const ids = new Set(matchedTrackIds);
      const nextTracks = globalState.tracks.map((track) => ids.has(track.id) ? { ...track, isFavorite: true } : track);
      await audioStorage.saveTracks(nextTracks.filter((track) => ids.has(track.id)));
      const synced = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
      await audioStorage.savePlaylists(synced);
      updateState({ tracks: nextTracks, playlists: synced });
      notify.success('Favorites Imported', `Merged ${ids.size} tracks into Favorites`);
      return;
    }
    const newPl = await playlistsActions.createPlaylist(
      imported.name,
      imported.description || '',
      matchedTrackIds,
      {
        isSmart: imported.isSmart,
        smartPrompt: imported.smartPrompt,
        smartRules: imported.smartRules as Playlist['smartRules'],
        importSourceLabel: `Imported from ${fileName} (${matchedTrackIds.length} matched tracks)`,
      }
    );
    if (!matchedTrackIds.length) {
      notify.info('Playlist Imported', `${newPl.name}: no library tracks matched the file references.`);
    } else {
      notify.success('Imported Playlist', `${newPl.name} (${matchedTrackIds.length} tracks matched)`);
    }
  },

  // Playlist Export (.m3u, .m3u8, .pls, .json)
  exportPlaylistFile(playlistId: string, format: 'm3u' | 'm3u8' | 'pls' | 'json' = 'm3u') {
    const pl = globalState.playlists.find((p) => p.id === playlistId);
    if (!pl) return;

    const trackMap = new Map(globalState.tracks.map((t) => [t.id, t]));
    const plTracks = pl.trackIds.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t));

    let content = '';
    let mimeType = 'text/plain';
    let fileExt = format;

    if (format === 'json') {
      mimeType = 'application/json';
      content = JSON.stringify(
        {
          name: pl.name,
          description: pl.description,
          isSystem: pl.isSystem,
          isFavorites: pl.isFavorites,
          isSmart: pl.isSmart,
          smartPrompt: pl.smartPrompt,
          smartRules: pl.smartRules,
          createdAt: pl.createdAt,
          tracks: plTracks.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            album: t.album,
            duration: t.duration,
            isFavorite: t.isFavorite,
            url: t.remotePath || t.url,
          })),
        },
        null,
        2
      );
    } else if (format === 'pls') {
      mimeType = 'audio/x-scpls';
      content = `[playlist]\nNumberOfEntries=${plTracks.length}\n\n`;
      plTracks.forEach((t, idx) => {
        const num = idx + 1;
        content += `File${num}=${t.remotePath || t.url}\nTitle${num}=${t.artist} - ${t.title}\nLength${num}=${Math.round(t.duration)}\n\n`;
      });
      content += `Version=2\n`;
    } else {
      mimeType = 'audio/x-mpegurl';
      fileExt = format === 'm3u8' ? 'm3u8' : 'm3u';
      content = `#EXTM3U\n#PLAYLIST:${pl.name}\n\n`;
      plTracks.forEach((t) => {
        content += `#EXTINF:${Math.round(t.duration)},${t.artist} - ${t.title}\n`;
        content += `${t.remotePath || t.url}\n\n`;
      });
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pl.name.toLowerCase().replace(/\s+/g, '-')}.${fileExt}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify.success(`Exported ${format.toUpperCase()} file`, pl.name);
  },

  getFrequentlyAddedPlaylist(): Playlist | null {
    if (typeof window === 'undefined') return null;
    try {
      const stored = localStorage.getItem('bajaate_recent_playlist');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Date.now() - parsed.timestamp < 5 * 60 * 1000) {
          const pl = globalState.playlists.find((p) => p.id === parsed.id);
          if (pl) return pl;
        }
      }
    } catch {
      // ignore
    }
    return null;
  },

  openAddToPlaylistModal(target: Track | string[] | { track?: Track | null; trackIds?: string[] }) {
    if (Array.isArray(target)) {
      updateState({
        isAddToPlaylistModalOpen: true,
        addToPlaylistTarget: { track: null, trackIds: target },
      });
    } else if (target && 'title' in target) {
      const trk = target as Track;
      updateState({
        isAddToPlaylistModalOpen: true,
        addToPlaylistTarget: { track: trk, trackIds: [trk.id] },
      });
    } else if (target && typeof target === 'object') {
      const obj = target as { track?: Track | null; trackIds?: string[] };
      const ids = obj.trackIds || (obj.track ? [obj.track.id] : []);
      updateState({
        isAddToPlaylistModalOpen: true,
        addToPlaylistTarget: { track: obj.track || null, trackIds: ids },
      });
    }
  },

  closeAddToPlaylistModal() {
    updateState({
      isAddToPlaylistModalOpen: false,
      addToPlaylistTarget: null,
    });
  },

  openRemoveFromPlaylistsModal(target: Track | string[] | { track?: Track | null; trackIds?: string[] }) {
    if (Array.isArray(target)) {
      updateState({
        isRemoveFromPlaylistsModalOpen: true,
        removeFromPlaylistsTarget: { track: null, trackIds: target },
      });
    } else if (target && 'title' in target) {
      const trk = target as Track;
      updateState({
        isRemoveFromPlaylistsModalOpen: true,
        removeFromPlaylistsTarget: { track: trk, trackIds: [trk.id] },
      });
    } else if (target && typeof target === 'object') {
      const obj = target as { track?: Track | null; trackIds?: string[] };
      const ids = obj.trackIds || (obj.track ? [obj.track.id] : []);
      updateState({
        isRemoveFromPlaylistsModalOpen: true,
        removeFromPlaylistsTarget: { track: obj.track || null, trackIds: ids },
      });
    }
  },

  closeRemoveFromPlaylistsModal() {
    updateState({
      isRemoveFromPlaylistsModalOpen: false,
      removeFromPlaylistsTarget: null,
    });
  },
};
