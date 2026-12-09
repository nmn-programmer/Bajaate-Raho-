/*
 * Update shared state for ai actions.
 * Keep feature state changes in the central store instead of screen-local copies.
 * Connects to `lib/store/core.ts` and `lib/store/playerStore.ts`.
 */

import { Track, AiTaskInfo } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { notify } from '@/lib/toast';
import { audioEngine } from '@/lib/audio/audioEngine';
import { parseLrcLyrics } from '@/lib/audio/tagParser';
import { computeAlgorithmicLrcTimestamps } from '@/lib/audio/lyricsService';
import { extractArtworkColors, applyThemeVariablesToDocument } from '@/lib/audio/colorExtractor';
import { safeEncodeURIComponent } from '@/lib/utils/safeUri';
import { smartIdManager } from '@/lib/smart-id/SmartIdentificationManager';
import { globalState, updateState, computeActiveLyricIndex } from '../core';
import { runEnrichTask } from '@/lib/ai/tasks/enrich';
import { runLyricsTask } from '@/lib/ai/tasks/lyrics';
import { desktopBridge, isTauri } from '@/lib/native/desktopBridge';

async function persistIdentifiedTagsIfLocal(
  originalTrack: Track,
  updatedTrack: Track
): Promise<{ savedToDisk: boolean; tagsDirty: boolean; diskError?: string }> {
  const isLocalTauriFile = isTauri() && Boolean(originalTrack.filePath);
  const isLocalDirTrack = originalTrack.source === 'local_dir' || Boolean(originalTrack.filePath);

  if (!isLocalDirTrack) {
    return { savedToDisk: false, tagsDirty: false };
  }

  if (isLocalTauriFile || originalTrack.localFileHandleId) {
    try {
      const diskRes = await desktopBridge.writeTagsToDisk(
        originalTrack,
        {
          title: updatedTrack.title,
          artist: updatedTrack.artist,
          albumArtist: updatedTrack.albumArtist,
          album: updatedTrack.album,
          year: updatedTrack.year,
          genre: updatedTrack.genre,
          bpm: updatedTrack.bpm,
          trackNumber: updatedTrack.trackNumber,
          musicalKey: updatedTrack.musicalKey,
          comment: updatedTrack.comment,
          lrcLyrics: updatedTrack.lrcLyrics,
          coverArt: updatedTrack.coverArt,
        },
        { backupBeforeWrite: true }
      );
      if (diskRes.success) {
        return { savedToDisk: true, tagsDirty: false };
      }
      return { savedToDisk: false, tagsDirty: true, diskError: diskRes.error };
    } catch (err: any) {
      return {
        savedToDisk: false,
        tagsDirty: true,
        diskError: err?.message || 'Could not write tags to disk.',
      };
    }
  }

  return { savedToDisk: false, tagsDirty: true };
}

export const aiActions = {
  // --- Smart Zero-Cost Identification Operations with Lyric Resolution ---
  async smartIdentifyTrack(trackId: string): Promise<Track | undefined> {
    const track = globalState.tracks.find((t) => t.id === trackId);
    if (!track) return;

    updateState({
      isAiProcessing: true,
      aiStatusMessage: `Identifying "${track.title}" & resolving synchronized lyrics...`,
    });

    try {
      const filename = track.filePath ? track.filePath.split(/[/\\]/).pop() : undefined;
      const res = await smartIdManager.identifyTrack(
        {
          trackId: track.id,
          title: track.title,
          artist: track.artist,
          album: track.album,
          duration: track.duration,
          existingCoverArt: track.coverArt,
          filename,
        },
        { skipCache: false }
      );

      let identifiedTrack = smartIdManager.applyResultToTrack(track, res);
      const targetArtist = identifiedTrack.artist || track.artist;
      const targetTitle = identifiedTrack.title || track.title;
      const targetDuration = identifiedTrack.duration || track.duration || 180;

      let lrcText: string | undefined = identifiedTrack.lrcLyrics || track.lrcLyrics;

      // 1. Integrated Lyric Resolution: Query LRCLIB API if lyrics not already resolved
      if (!lrcText && targetTitle) {
        try {
          const lrclibUrl = `https://lrclib.net/api/get?artist_name=${safeEncodeURIComponent(
            targetArtist || ''
          )}&track_name=${safeEncodeURIComponent(targetTitle)}${
            targetDuration > 0 ? `&duration=${Math.round(targetDuration)}` : ''
          }`;

          const lrclibRes = await fetch(lrclibUrl, {
            headers: { 'User-Agent': 'BajaateRahoAudioIdentifier/2.5' },
            signal: AbortSignal.timeout(5000),
          });

          if (lrclibRes.ok) {
            const lrclibData = await lrclibRes.json();
            if (lrclibData.syncedLyrics) {
              lrcText = lrclibData.syncedLyrics;
            } else if (lrclibData.plainLyrics) {
              const paced = computeAlgorithmicLrcTimestamps(lrclibData.plainLyrics, targetDuration);
              lrcText = paced.lrcLyrics;
            }
          }
        } catch (lrclibErr) {
          console.warn('LRCLIB lyric fetch fallback:', lrclibErr);
        }
      }

      // Fallback to Gemini AI structured lyric generation if still absent
      if (!lrcText && targetTitle && targetArtist) {
        try {
          const aiLyricsResult = await runLyricsTask({
            title: targetTitle,
            artist: targetArtist,
            album: identifiedTrack.album || track.album,
            duration: targetDuration,
            vocalOnsetSec: 3.5,
            detectedBpm: identifiedTrack.bpm || track.bpm || 120,
          });
          if (aiLyricsResult?.success && aiLyricsResult?.data?.lrcLyrics) {
            lrcText = aiLyricsResult.data.lrcLyrics;
          }
        } catch (aiLyricsErr) {
          console.warn('Gemini AI lyrics generation fallback:', aiLyricsErr);
        }
      }

      // 2. Dual-Property Assignment: Always parse LRC and populate both lrcLyrics and parsedLyrics
      const parsedLyrics = lrcText ? parseLrcLyrics(lrcText) : undefined;

      const draftTrack: Track = {
        ...identifiedTrack,
        lrcLyrics: lrcText,
        parsedLyrics,
        tagsDirty: Boolean(track.source === 'local_dir' || track.filePath),
      };

      const diskSync = await persistIdentifiedTagsIfLocal(track, draftTrack);
      const finalTrack: Track = {
        ...draftTrack,
        tagsDirty: diskSync.tagsDirty,
      };

      await audioStorage.updateTrack(finalTrack);

      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? finalTrack : t)),
        queue: prev.queue.map((t) => (t.id === trackId ? finalTrack : t)),
        currentTrack: prev.currentTrack?.id === trackId ? finalTrack : prev.currentTrack,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));

      if (diskSync.diskError && isTauri()) {
        notify.info(
          'Identified (Saved in Library)',
          `${finalTrack.artist} — ${finalTrack.title}. File tag write skipped: ${diskSync.diskError}`
        );
      } else {
        notify.success(
          res.fromCache ? 'Loaded from Local Cache' : 'Smart Identification Complete',
          `${finalTrack.artist} — ${finalTrack.title}${
            parsedLyrics && parsedLyrics.length > 0 ? ' (with Synced Lyrics)' : ''
          }${diskSync.savedToDisk ? ' • Saved to File' : ''}`
        );
      }

      return finalTrack;
    } catch (err: any) {
      console.error('Smart identification error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Identification Error', err?.message || 'Could not resolve track tags.');
      throw err;
    }
  },

  async identifyTrackWithAI(trackId: string) {
    return aiActions.smartIdentifyTrack(trackId);
  },

  async runAiFingerprint(track: Track) {
    return aiActions.identifyTrackWithAI(track.id);
  },

  async enrichBatchTracksWithAI(trackIds: string[]) {
    const tracksToEnrich = globalState.tracks.filter((t) => trackIds.includes(t.id));
    if (tracksToEnrich.length === 0) return;

    updateState({ isAiProcessing: true, aiStatusMessage: `Enriching ${tracksToEnrich.length} tracks with Google-Grounded AI metadata...` });

    try {
      const enrichResult = await runEnrichTask(
        tracksToEnrich.map((t) => ({
          id: t.id,
          title: t.title,
          artist: t.artist,
          album: t.album,
          genre: t.genre,
          bpm: t.bpm,
          energy: t.energy,
        }))
      );

      if (!enrichResult.success) throw new Error('Enrichment failed');

      const enrichedMap = new Map<string, any>();
      for (const item of enrichResult.enrichedTracks) {
        enrichedMap.set(item.id, item);
      }

      const nextTracks: Track[] = [];
      for (const t of globalState.tracks) {
        if (enrichedMap.has(t.id)) {
          const enrich = enrichedMap.get(t.id);
          const draft: Track = {
            ...t,
            title: enrich.title ?? t.title,
            artist: enrich.artist ?? t.artist,
            album: enrich.album ?? t.album,
            year: enrich.year ?? t.year,
            genre: enrich.genre ?? t.genre,
            bpm: enrich.bpm ?? t.bpm,
            energy: enrich.energy ?? t.energy,
            mood: enrich.mood ?? t.mood,
            musicalKey: enrich.musicalKey ?? t.musicalKey,
            lrcLyrics: enrich.lrcLyrics ?? t.lrcLyrics,
            parsedLyrics: enrich.lrcLyrics ? parseLrcLyrics(enrich.lrcLyrics) : t.parsedLyrics,
            tagsDirty: Boolean(t.source === 'local_dir' || t.filePath),
          };
          const diskSync = await persistIdentifiedTagsIfLocal(t, draft);
          nextTracks.push({ ...draft, tagsDirty: diskSync.tagsDirty });
        } else {
          nextTracks.push(t);
        }
      }

      await audioStorage.saveTracks(nextTracks);

      const newLogs = await audioStorage.getFailoverLogs();

      updateState((prev) => ({
        tracks: nextTracks,
        queue: prev.queue.map((qt) => nextTracks.find((nt) => nt.id === qt.id) || qt),
        currentTrack: prev.currentTrack ? nextTracks.find((t) => t.id === prev.currentTrack!.id) || prev.currentTrack : null,
        failoverLogs: newLogs.slice(0, 50),
        isAiProcessing: false,
        aiStatusMessage: '',
      }));

      const updatedCount = enrichedMap.size;
      const misaligned = enrichResult.droppedMisalignedCount || 0;
      if (misaligned > 0) {
        notify.success('Batch Enrichment Completed', `Updated ${updatedCount} tracks. (${misaligned} misaligned items preserved safely)`);
      } else {
        notify.success('Batch Enrichment Completed', `Updated ${updatedCount} tracks with verified metadata`);
      }
    } catch (err: any) {
      console.error('Batch enrich error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Enrichment Error', err?.message || 'Failed to enrich tracks.');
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

      const lyricsResult = await runLyricsTask({
        title: track.title,
        artist: track.artist,
        album: track.album,
        duration: track.duration,
        vocalOnsetSec,
        detectedBpm,
      });

      if (!lyricsResult.success || !lyricsResult.data?.lrcLyrics) {
        throw new Error('Could not retrieve lyrics for this track.');
      }

      const lrc = lyricsResult.data.lrcLyrics;
      const parsed = parseLrcLyrics(lrc);

      const updatedTrack: Track = {
        ...track,
        lrcLyrics: lrc,
        parsedLyrics: parsed,
      };

      await audioStorage.updateTrack(updatedTrack);

      updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === trackId ? updatedTrack : t)),
        currentTrack: prev.currentTrack?.id === trackId ? updatedTrack : prev.currentTrack,
        isAiProcessing: false,
        aiStatusMessage: '',
      }));
      notify.success('Synced Lyrics Loaded', `${track.artist} — ${track.title}`);
    } catch (err: any) {
      console.error('Fetch lyrics error:', err);
      updateState({ isAiProcessing: false, aiStatusMessage: '' });
      notify.error('Lyrics Fetch Error', err?.message || 'Failed to fetch synchronized lyrics.');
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

    const draftUpdated: Track = {
      ...track,
      ...updates,
      parsedLyrics: nextParsedLyrics,
      tagsDirty: Boolean(track.source === 'local_dir' || track.filePath),
      aiIdentified: true,
      aiConfidence: updates.aiConfidence ?? track.aiConfidence ?? 96,
    };

    const diskSync = await persistIdentifiedTagsIfLocal(track, draftUpdated);
    const updated: Track = {
      ...draftUpdated,
      tagsDirty: diskSync.tagsDirty,
    };

    await audioStorage.updateTrack(updated);

    let nextColors = globalState.dynamicColors;
    if (updates.coverArt && updates.coverArt !== track.coverArt && globalState.currentTrack?.id === trackId) {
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

    if (diskSync.diskError && isTauri()) {
      notify.info('Library Saved; Disk Write Skipped', diskSync.diskError);
    } else {
      notify.success(
        'Track Enriched',
        diskSync.savedToDisk
          ? 'Updated metadata and saved directly to audio file.'
          : 'Updated metadata and synchronized lyrics saved.'
      );
    }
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
      ...(prev.currentTrack?.id === trackId
        ? { activeLyricIndex: computeActiveLyricIndex(updated, prev.currentTime) }
        : {}),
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
      ...(prev.currentTrack?.id === trackId
        ? { activeLyricIndex: computeActiveLyricIndex(updated, prev.currentTime) }
        : {}),
    }));
  },
};
