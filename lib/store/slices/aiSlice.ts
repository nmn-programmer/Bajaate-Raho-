import { Track, AiTaskInfo } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { notify } from '@/lib/toast';
import { audioEngine } from '@/lib/audio/audioEngine';
import { parseLrcLyrics } from '@/lib/audio/tagParser';
import { extractArtworkColors, applyThemeVariablesToDocument } from '@/lib/audio/colorExtractor';
import { globalState, updateState, safeFetchJson } from '../core';

export const aiActions = {
  // --- AI Operations ---
  async identifyTrackWithAI(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Checking local acoustic cache & fingerprinting "${track.title}"...` });

    try {
      // 1. Instant IndexedDB Fingerprint Cache Lookup
      if (track.fingerprint) {
        const cached = await audioStorage.findCachedIdentification(track.fingerprint, track.duration || 180);
        if (cached) {
          notify.success('Instant Cache Hit (0ms)', `Restored canonical tags for "${cached.title}" from local vault`);
          const updatedTrack: Track = {
            ...track,
            title: cached.title || track.title,
            artist: cached.artist || track.artist,
            album: cached.album || track.album,
            year: cached.year || track.year,
            genre: cached.genre || track.genre,
            bpm: cached.bpm || track.bpm,
            energy: cached.energy || track.energy,
            musicalKey: cached.musicalKey || track.musicalKey,
            lrcLyrics: cached.lrcLyrics || track.lrcLyrics,
            parsedLyrics: cached.lrcLyrics ? parseLrcLyrics(cached.lrcLyrics) : track.parsedLyrics,
            coverArt: cached.coverArtUrl || track.coverArt,
            aiConfidence: cached.confidence || 98,
            aiIdentified: true,
            tagsDirty: true,
          };

          await audioStorage.updateTrack(updatedTrack);
          updateState((prev) => ({
            tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
            currentTrack: prev.currentTrack?.id === trackId ? updatedTrack : prev.currentTrack,
            isAiProcessing: false,
            aiStatusMessage: '',
          }));
          return updatedTrack;
        }
      }

      // 2. Extract acoustic profile with DSP filters, HPSS separation, and Chromaprint
      updateState({ aiStatusMessage: `Extracting HPSS harmonic vocal stems & Chromaprint fingerprint for "${track.title}"...` });

      let acousticProfile: {
        snippets: Array<{ label: string; timestampSec: number; base64Audio: string; energyRms: number }>;
        vocalOnsetEstimateSec: number;
        detectedBpm: number;
        durationSec: number;
        fingerprint?: string;
        fingerprintHash?: string;
        acoustIdMatch?: { matched: boolean; title?: string; artist?: string; album?: string; score?: number };
        hpssMetrics?: { hprRatio: number; transientDensity: number };
      } = {
        snippets: [],
        vocalOnsetEstimateSec: 3.5,
        detectedBpm: 120,
        durationSec: track.duration || 180,
      };

      try {
        acousticProfile = await audioEngine.extractMultiPointAcousticProfile(track.url, 4);
      } catch (e) {
        console.warn('Acoustic profile extraction failed:', e);
      }

      // Re-check cache if a new fingerprint was just computed
      if (acousticProfile.fingerprint) {
        const cached = await audioStorage.findCachedIdentification(
          acousticProfile.fingerprint,
          track.duration || acousticProfile.durationSec
        );
        if (cached) {
          notify.success('Instant Fingerprint Cache Hit (0ms)', `Restored canonical tags for "${cached.title}" from local vault`);
          const updatedTrack: Track = {
            ...track,
            title: cached.title || track.title,
            artist: cached.artist || track.artist,
            album: cached.album || track.album,
            year: cached.year || track.year,
            genre: cached.genre || track.genre,
            bpm: cached.bpm || track.bpm,
            energy: cached.energy || track.energy,
            musicalKey: cached.musicalKey || track.musicalKey,
            lrcLyrics: cached.lrcLyrics || track.lrcLyrics,
            parsedLyrics: cached.lrcLyrics ? parseLrcLyrics(cached.lrcLyrics) : track.parsedLyrics,
            coverArt: cached.coverArtUrl || track.coverArt,
            aiConfidence: cached.confidence || 98,
            aiIdentified: true,
            tagsDirty: true,
            fingerprint: acousticProfile.fingerprint,
          };

          await audioStorage.updateTrack(updatedTrack);
          updateState((prev) => ({
            tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
            currentTrack: prev.currentTrack?.id === trackId ? updatedTrack : prev.currentTrack,
            isAiProcessing: false,
            aiStatusMessage: '',
          }));
          return updatedTrack;
        }
      }

      // 3. Two-Step Hybrid AI Pipeline
      updateState({
        aiStatusMessage: acousticProfile.acoustIdMatch?.matched
          ? `AcoustID match found! Verifying canonical release details for "${acousticProfile.acoustIdMatch.title}"...`
          : `Analyzing harmonic vocals with Gemini AI & cross-referencing discography...`,
      });

      const json = await safeFetchJson('/api/ai/identify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          multiPointSnippets: acousticProfile.snippets,
          vocalOnsetSec: acousticProfile.vocalOnsetEstimateSec,
          detectedBpm: acousticProfile.detectedBpm,
          fingerprint: acousticProfile.fingerprint,
          fingerprintHash: acousticProfile.fingerprintHash,
          acoustIdMatch: acousticProfile.acoustIdMatch,
          hpssMetrics: acousticProfile.hpssMetrics,
          fileName: track.remotePath || track.title,
          rawTitle: track.title,
          rawArtist: track.artist,
          duration: track.duration || acousticProfile.durationSec,
          keyConfig: globalState.apiKeyConfig,
        }),
      });

      if (!json.success) throw new Error(json.error || 'Identification failed');

      const data = json.data;
      const pipelineMetrics = json.pipelineMetrics;

      const updatedTrack: Track = {
        ...track,
        title: data.title || track.title,
        artist: data.artist || track.artist,
        album: data.album || track.album,
        year: data.year || track.year,
        genre: data.genre || track.genre,
        bpm: data.bpm || acousticProfile.detectedBpm || track.bpm,
        energy: data.energy || track.energy,
        mood: data.mood || track.mood,
        musicalKey: data.musicalKey || track.musicalKey,
        lrcLyrics: data.lrcLyrics || track.lrcLyrics,
        parsedLyrics: data.lrcLyrics ? parseLrcLyrics(data.lrcLyrics) : track.parsedLyrics,
        coverArt: data.coverArtUrl || track.coverArt,
        fingerprint: acousticProfile.fingerprint || track.fingerprint,
        aiConfidence: data.confidence || 90,
        aiIdentified: true,
        tagsDirty: true,
      };

      await audioStorage.updateTrack(updatedTrack);

      if (acousticProfile.fingerprint) {
        await audioStorage.cacheSongIdentification({
          fingerprintHash: acousticProfile.fingerprintHash || acousticProfile.fingerprint.slice(0, 32),
          fingerprint: acousticProfile.fingerprint,
          durationSec: track.duration || acousticProfile.durationSec,
          title: updatedTrack.title,
          artist: updatedTrack.artist,
          album: updatedTrack.album,
          year: updatedTrack.year,
          genre: updatedTrack.genre,
          bpm: updatedTrack.bpm,
          energy: updatedTrack.energy,
          musicalKey: updatedTrack.musicalKey,
          lrcLyrics: updatedTrack.lrcLyrics,
          coverArtUrl: updatedTrack.coverArt,
          verifiedSource: pipelineMetrics?.verifiedBy || 'Two-Step Hybrid AI Pipeline',
          confidence: updatedTrack.aiConfidence || 92,
          timestamp: Date.now(),
          hpssMetrics: acousticProfile.hpssMetrics,
        });
      }

      if (json.failoverLogs) {
        for (const log of json.failoverLogs) {
          await audioStorage.addFailoverLog(log);
        }
      }

      const newLogs = await audioStorage.getFailoverLogs();

      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
        currentTrack: prev.currentTrack?.id === trackId ? updatedTrack : prev.currentTrack,
        failoverLogs: newLogs.slice(0, 50),
        isAiProcessing: false,
        aiStatusMessage: '',
      }));

      notify.success(
        'Track Identified & Verified',
        `"${updatedTrack.title}" by ${updatedTrack.artist} (${pipelineMetrics?.verifiedBy || 'Verified'})`
      );

      return updatedTrack;
    } catch (err: any) {
      console.error('AI identify failed:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      throw err;
    }
  },

  async runAiFingerprint(track: Track) {
    return aiActions.identifyTrackWithAI(track.id);
  },

  async enrichBatchTracksWithAI(trackIds: string[]) {
    const tracksToEnrich = globalState.tracks.filter((t) => trackIds.includes(t.id));
    if (tracksToEnrich.length === 0) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Enriching ${tracksToEnrich.length} tracks with Google-Grounded AI metadata...` });

    try {
      const json = await safeFetchJson('/api/ai/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tracks: tracksToEnrich.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            album: t.album,
            genre: t.genre,
          })),
          keyConfig: globalState.apiKeyConfig,
        }),
      });

      if (!json.success) throw new Error(json.error || 'Enrichment failed');

      const enrichedMap = new Map<string, any>();
      for (const item of json.enrichedTracks) {
        enrichedMap.set(item.id, item);
      }

      const nextTracks = globalState.tracks.map((t) => {
        if (enrichedMap.has(t.id)) {
          const enrich = enrichedMap.get(t.id);
          return {
            ...t,
            title: enrich.title || t.title,
            artist: enrich.artist || t.artist,
            album: enrich.album || t.album,
            year: enrich.year || t.year,
            genre: enrich.genre || t.genre,
            bpm: enrich.bpm || t.bpm,
            energy: enrich.energy || t.energy,
            mood: enrich.mood || t.mood,
            musicalKey: enrich.musicalKey || t.musicalKey,
            lrcLyrics: enrich.lrcLyrics || t.lrcLyrics,
            parsedLyrics: enrich.lrcLyrics ? parseLrcLyrics(enrich.lrcLyrics) : t.parsedLyrics,
            tagsDirty: true,
          };
        }
        return t;
      });

      await audioStorage.saveTracks(nextTracks);

      if (json.failoverLogs) {
        for (const log of json.failoverLogs) {
          await audioStorage.addFailoverLog(log);
        }
      }
      const newLogs = await audioStorage.getFailoverLogs();

      updateState((prev) => ({
        tracks: nextTracks,
        currentTrack: prev.currentTrack ? nextTracks.find((t) => t.id === prev.currentTrack!.id) || prev.currentTrack : null,
        failoverLogs: newLogs.slice(0, 50),
        isAiProcessing: false,
        aiStatusMessage: '',
      }));

      const updatedCount = enrichedMap.size;
      const misaligned = json.droppedMisalignedCount || 0;
      if (misaligned > 0) {
        notify.success('Batch Enrichment Completed', `Updated ${updatedCount} tracks. (${misaligned} misaligned items preserved safely)`);
      } else {
        notify.success('Batch Enrichment Completed', `Updated ${updatedCount} tracks with verified metadata`);
      }
    } catch (err: any) {
      console.error('Batch enrich error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      throw err;
    }
  },

  async fetchSyncedLyricsWithAI(trackId: string) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Analyzing onset & searching official lyrics for "${track.title}"...` });

    try {
      let vocalOnsetSec = 3.5;
      let detectedBpm = track.bpm || 120;
      try {
        const acoustic = await audioEngine.extractMultiPointAcousticProfile(track.url, 2);
        vocalOnsetSec = acoustic.vocalOnsetEstimateSec;
        if (acoustic.detectedBpm) detectedBpm = acoustic.detectedBpm;
      } catch (e) {
        console.warn('Onset analysis for lyrics fallback:', e);
      }

      const json = await safeFetchJson('/api/ai/lyrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: track.title,
          artist: track.artist,
          album: track.album,
          duration: track.duration,
          vocalOnsetSec,
          detectedBpm,
          keyConfig: globalState.apiKeyConfig,
        }),
      });

      if (!json.success) throw new Error(json.error || 'Lyrics sync failed');

      const lrc = json.data.lrcLyrics;
      const parsed = parseLrcLyrics(lrc);

      const updatedTrack: Track = {
        ...track,
        lrcLyrics: lrc,
        parsedLyrics: parsed,
      };

      await audioStorage.updateTrack(updatedTrack);

      if (json.failoverLogs) {
        for (const log of json.failoverLogs) {
          await audioStorage.addFailoverLog(log);
        }
      }

      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
        currentTrack: prev.currentTrack?.id === trackId ? updatedTrack : prev.currentTrack,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
    } catch (err: any) {
      console.error('Fetch lyrics error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      throw err;
    }
  },

  openAiTaskModal() {
    updateState({ isAiTaskModalOpen: true });
  },

  closeAiTaskModal() {
    updateState({ isAiTaskModalOpen: false });
  },

  setAiTask(task: Partial<AiTaskInfo> | null) {
    if (!task) {
      updateState({ aiTask: null });
      return;
    }
    const current = globalState.aiTask;
    const updated: AiTaskInfo = {
      id: task.id || current?.id || `task-${Date.now()}`,
      name: task.name || current?.name || 'AI Task',
      status: task.status || current?.status || 'running',
      progress: task.progress !== undefined ? task.progress : current?.progress || 0,
      associatedTrackTitle: task.associatedTrackTitle !== undefined ? task.associatedTrackTitle : current?.associatedTrackTitle,
      confidence: task.confidence !== undefined ? task.confidence : current?.confidence,
      isKeyExhaustion: task.isKeyExhaustion !== undefined ? task.isKeyExhaustion : current?.isKeyExhaustion,
      errorMessage: task.errorMessage !== undefined ? task.errorMessage : current?.errorMessage,
      details: task.details !== undefined ? task.details : current?.details,
      startedAt: task.startedAt || current?.startedAt || Date.now(),
      completedAt: task.completedAt || (task.status === 'completed' || task.status === 'failed' ? Date.now() : current?.completedAt),
    };

    updateState((prev) => {
      let nextHistory = prev.aiTaskHistory || [];
      if (updated.status === 'completed' || updated.status === 'failed') {
        const existingIdx = nextHistory.findIndex((h) => h.id === updated.id);
        if (existingIdx >= 0) {
          nextHistory = nextHistory.map((h, i) => (i === existingIdx ? updated : h));
        } else {
          nextHistory = [updated, ...nextHistory.slice(0, 19)];
        }
      }
      return {
        aiTask: updated,
        aiTaskHistory: nextHistory,
        isAiProcessing: updated.status === 'running',
        aiStatusMessage: updated.status === 'running' ? updated.name : '',
      };
    });
  },

  updateAiProgress(progress: number, confidence?: number) {
    updateState((prev) => {
      if (!prev.aiTask) return {};
      return {
        aiTask: {
          ...prev.aiTask,
          progress: Math.min(100, Math.max(0, progress)),
          confidence: confidence !== undefined ? confidence : prev.aiTask.confidence,
        },
      };
    });
  },

  clearAiTaskHistory() {
    updateState({ aiTaskHistory: [] });
  },

  openSongAssistant(track: Track) {
    updateState({
      isSongAssistantModalOpen: true,
      songAssistantTargetTrack: track,
    });
  },

  openSmartIdentifier(track: Track) {
    aiActions.openSongAssistant(track);
  },

  closeSongAssistant() {
    updateState({
      isSongAssistantModalOpen: false,
      songAssistantTargetTrack: null,
    });
  },

  closeSmartIdentifier() {
    aiActions.closeSongAssistant();
  },

  async applySongAssistantUpdates(trackId: string, updates: Partial<Track>) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    let nextParsedLyrics = track.parsedLyrics;
    if (updates.lrcLyrics !== undefined) {
      nextParsedLyrics = parseLrcLyrics(updates.lrcLyrics);
    } else if (updates.parsedLyrics !== undefined) {
      nextParsedLyrics = updates.parsedLyrics;
    }

    const updated: Track = {
      ...track,
      ...updates,
      parsedLyrics: nextParsedLyrics,
      tagsDirty: true,
      aiIdentified: true,
      aiConfidence: updates.aiConfidence ?? track.aiConfidence ?? 96,
    };

    await audioStorage.updateTrack(updated);

    let nextColors = globalState.dynamicColors;
    if (updates.coverArt && updates.coverArt !== track.coverArt && globalState.currentTrack?.id === trackId && globalState.customization.theme === 'adaptive_atmosphere') {
      try {
        nextColors = await extractArtworkColors(updates.coverArt);
        applyThemeVariablesToDocument(nextColors);
      } catch (e) {
        console.warn('Theme color extraction warning:', e);
      }
    }

    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      queue: prev.queue.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
      dynamicColors: nextColors,
      isSongAssistantModalOpen: false,
      songAssistantTargetTrack: null,
    }));

    notify.success('Track Enriched', 'Updated metadata and synchronized lyrics saved.');
  },

  async nudgeTrackLyricsSync(trackId: string, shiftMs: number, reset: boolean = false) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    const currentOffset = track.lyricsSyncOffsetMs || 0;
    const newOffset = reset ? shiftMs : currentOffset + shiftMs;

    const updated: Track = {
      ...track,
      lyricsSyncOffsetMs: newOffset,
    };

    await audioStorage.updateTrack(updated);

    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      queue: prev.queue.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
    }));
  },

  async alignLyricLineToPlayhead(trackId: string, lineIndex: number) {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track || !track.parsedLyrics || !track.parsedLyrics[lineIndex]) return;

    const lineTimeMs = track.parsedLyrics[lineIndex].timeMs;
    const currentAudioMs = globalState.currentTime * 1000;
    const requiredOffsetMs = currentAudioMs - lineTimeMs;

    const updated: Track = {
      ...track,
      lyricsSyncOffsetMs: Math.round(requiredOffsetMs),
    };

    await audioStorage.updateTrack(updated);

    updateState((prev) => ({
      tracks: prev.tracks.map((t) => (t.id === trackId ? updated : t)),
      queue: prev.queue.map((t) => (t.id === trackId ? updated : t)),
      currentTrack: prev.currentTrack?.id === trackId ? updated : prev.currentTrack,
    }));
  },
};
