import { Playlist, Track } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { notify } from '@/lib/toast';
import {
  globalState,
  updateState,
  silentCatch,
  safeFetchJson,
  ensureSystemFavoritesPlaylist,
  SYSTEM_FAVORITES_PLAYLIST_ID,
} from '../core';
import { libraryActions } from './librarySlice';

export const playlistsActions = {
  // Playlist management
  async createPlaylist(name: string, description?: string, trackIds: string[] = [], options?: Partial<Playlist>) {
    const newPl: Playlist = {
      id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || 'New Playlist',
      description: description || 'Custom Playlist',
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

    const updated: Playlist = {
      ...pl,
      trackIds: pl.trackIds.filter((id) => !removeSet.has(id)),
      updatedAt: new Date().toISOString(),
    };
    const next = globalState.playlists.map((p) => (p.id === playlistId ? updated : p));
    await audioStorage.savePlaylists(next);
    updateState({ playlists: next });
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

      const lightweightCatalog = candidateCatalog.map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album,
        genre: t.genre,
        year: t.year,
        bpm: t.bpm,
        energy: t.energy,
        duration: t.duration,
        mood: t.mood,
        isFavorite: t.isFavorite,
      }));

      const json = await safeFetchJson('/api/ai/smart-playlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          catalog: lightweightCatalog,
          sourcePlaylistIds,
          keyConfig: globalState.apiKeyConfig,
        }),
      });

      if (!json.success) throw new Error(json.error || 'Failed to generate smart playlist');

      const data = json.data;
      const matchedIds = data.matchedTrackIds || [];

      const newPl = await playlistsActions.createPlaylist(
        data.playlistTitle || 'AI Curated Playlist',
        data.description || prompt,
        matchedIds,
        {
          isSmart: true,
          smartPrompt: prompt,
          smartRules: data.smartRules || [],
          ruleMatchMode: data.ruleMatchMode || 'all',
          sourcePlaylistIds: sourcePlaylistIds || [],
        }
      );

      if (json.failoverLogs) {
        for (const log of json.failoverLogs) {
          await audioStorage.addFailoverLog(log);
        }
      }

      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.success('AI Playlist Created', `${newPl.name} (${matchedIds.length} tracks)`);
      return newPl;
    } catch (err: any) {
      console.error('Smart playlist error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('AI Generation Error', err.message || 'Could not generate playlist');
      throw err;
    }
  },

  async generateSimilarVibePlaylist(seedTrack: Track) {
    updateState({ isAiProcessing: true, aiStatusMessage: `Matching acoustic vibes with "${seedTrack.title}"...` });
    try {
      const prompt = `Create a playlist matching the vibe, tempo, and mood of seed track "${seedTrack.title}" by ${seedTrack.artist} (Genre: ${seedTrack.genre || 'Unknown'}, BPM: ${seedTrack.bpm || 'Unknown'}, Moods: ${(seedTrack.mood || []).join(', ')})`;
      try {
        const pl = await playlistsActions.generateAiSmartPlaylist(prompt);
        return pl;
      } catch (aiErr) {
        console.warn('AI smart playlist failed, falling back to local acoustic distance heuristic:', aiErr);
        // Fallback: local acoustic similarity
        const seedBpm = seedTrack.bpm || 120;
        const seedEnergy = seedTrack.energy ?? 0.6;
        const seedGenre = (seedTrack.genre || '').toLowerCase();
        const seedMoods = new Set((seedTrack.mood || []).map((m) => m.toLowerCase()));

        const candidates = globalState.tracks
          .filter((t) => t.id !== seedTrack.id)
          .map((t) => {
            let score = 0;
            if (t.artist.toLowerCase() === seedTrack.artist.toLowerCase()) score += 25;
            if (seedGenre && (t.genre || '').toLowerCase() === seedGenre) score += 30;
            if (t.mood && t.mood.some((m) => seedMoods.has(m.toLowerCase()))) score += 20;
            if (t.bpm) {
              const diff = Math.abs(t.bpm - seedBpm);
              if (diff <= 10) score += 20;
              else if (diff <= 25) score += 10;
            }
            if (t.energy !== undefined) {
              const diff = Math.abs(t.energy - seedEnergy);
              if (diff <= 0.15) score += 15;
              else if (diff <= 0.3) score += 8;
            }
            return { track: t, score };
          })
          .sort((a, b) => b.score - a.score)
          .slice(0, 24)
          .map((item) => item.track);

        const trackIds = [seedTrack.id, ...candidates.map((t) => t.id)];
        const newPl = await playlistsActions.createPlaylist(
          `Vibe: ${seedTrack.title}`,
          `Acoustically matched to "${seedTrack.title}" by ${seedTrack.artist}`,
          trackIds,
          {
            isSmart: true,
            smartPrompt: prompt,
            sourcePlaylistIds: [],
          }
        );
        updateState({ isAiProcessing: false, aiStatusMessage: '' });
        notify.success('Vibe Playlist Generated', `Curated ${trackIds.length} acoustically matched tracks`);
        return newPl;
      }
    } catch (err) {
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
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
        if (t.energy !== undefined) { avgEnergy += t.energy; energyCount++; }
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
          if (avgEnergy > 0 && t.energy !== undefined) {
            const diff = Math.abs(t.energy - avgEnergy);
            if (diff <= 0.2) score += 15;
            else if (diff <= 0.35) score += 8;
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
      const res = await fetch('/api/remote/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
        }),
      });

      const json = await res.json();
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
    const fileExt = fileName.split('.').pop()?.toLowerCase() || 'm3u';
    const plName = fileName.replace(/\.[^/.]+$/, '');
    const matchedTrackIds: string[] = [];
    const lowerFileName = fileName.toLowerCase();

    let isFavoritesImport =
      lowerFileName.includes('favorite') ||
      lowerFileName.includes('liked') ||
      plName.toLowerCase().includes('favorite') ||
      plName.toLowerCase().includes('liked');

    const existingTracksMap = new Map<string, Track>();
    globalState.tracks.forEach((t) => {
      existingTracksMap.set(t.id, t);
      existingTracksMap.set(t.title.toLowerCase().trim(), t);
      if (t.remotePath) existingTracksMap.set(t.remotePath.toLowerCase().trim(), t);
    });

    if (fileExt === 'json') {
      try {
        const parsed = JSON.parse(fileContent);
        if (parsed.isFavorites || parsed.isSystem || (parsed.name && (parsed.name.toLowerCase().includes('favorite') || parsed.name.toLowerCase().includes('liked')))) {
          isFavoritesImport = true;
        }

        if (Array.isArray(parsed.tracks)) {
          parsed.tracks.forEach((item: any) => {
            const matched =
              (item.id && existingTracksMap.get(item.id)) ||
              (item.title && existingTracksMap.get(item.title.toLowerCase().trim())) ||
              (item.url && existingTracksMap.get(item.url.toLowerCase().trim()));
            if (matched && !matchedTrackIds.includes(matched.id)) {
              matchedTrackIds.push(matched.id);
            }
          });
        } else if (Array.isArray(parsed.trackIds)) {
          parsed.trackIds.forEach((id: string) => {
            const matched = existingTracksMap.get(id);
            if (matched && !matchedTrackIds.includes(matched.id)) {
              matchedTrackIds.push(matched.id);
            }
          });
        }

        if (isFavoritesImport) {
          const nextTracks = globalState.tracks.map((t) => {
            if (matchedTrackIds.includes(t.id)) {
              const updated = { ...t, isFavorite: true };
              audioStorage.updateTrack(updated).catch(silentCatch);
              return updated;
            }
            return t;
          });
          const synced = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
          await audioStorage.savePlaylists(synced);
          updateState({ tracks: nextTracks, playlists: synced });
          notify.success('Favorites Imported', `Merged ${matchedTrackIds.length} tracks into Favorites`);
          return;
        }

        const name = parsed.name || plName;
        const desc = parsed.description || 'Imported JSON Playlist';
        const ids = matchedTrackIds.length > 0 ? matchedTrackIds : Array.isArray(parsed.trackIds) ? parsed.trackIds : [];
        await playlistsActions.createPlaylist(name, desc, ids, {
          isSmart: parsed.isSmart,
          smartPrompt: parsed.smartPrompt,
          smartRules: parsed.smartRules,
        });
        notify.success('Imported JSON Playlist', name);
        return;
      } catch (e) {
        console.warn('JSON playlist parse failed:', e);
      }
    }

    // M3U / M3U8 / PLS line parsing
    const lines = fileContent.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      let trackRef = trimmed;
      if (trimmed.includes('File') && trimmed.includes('=')) {
        trackRef = trimmed.split('=')[1].trim();
      }

      const lowerRef = trackRef.toLowerCase();
      let matched = existingTracksMap.get(lowerRef);

      if (!matched) {
        for (const tr of globalState.tracks) {
          if (
            lowerRef.includes(tr.title.toLowerCase()) ||
            tr.title.toLowerCase().includes(lowerRef.replace(/^.*[\\/]/, '').replace(/\.[^/.]+$/, ''))
          ) {
            matched = tr;
            break;
          }
        }
      }

      if (matched && !matchedTrackIds.includes(matched.id)) {
        matchedTrackIds.push(matched.id);
      }
    }

    if (isFavoritesImport) {
      const nextTracks = globalState.tracks.map((t) => {
        if (matchedTrackIds.includes(t.id)) {
          const updated = { ...t, isFavorite: true };
          audioStorage.updateTrack(updated).catch(silentCatch);
          return updated;
        }
        return t;
      });
      const synced = ensureSystemFavoritesPlaylist(globalState.playlists, nextTracks);
      await audioStorage.savePlaylists(synced);
      updateState({ tracks: nextTracks, playlists: synced });
      notify.success('Favorites Imported', `Merged ${matchedTrackIds.length} tracks into Favorites`);
      return;
    }

    const fallbackIds = matchedTrackIds.length > 0 ? matchedTrackIds : globalState.tracks.slice(0, 5).map((t) => t.id);
    const newPl = await playlistsActions.createPlaylist(
      plName,
      `Imported from ${fileName} (${matchedTrackIds.length} matched tracks)`,
      fallbackIds
    );

    notify.success('Imported Playlist', `${newPl.name} (${matchedTrackIds.length} tracks matched)`);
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
};
