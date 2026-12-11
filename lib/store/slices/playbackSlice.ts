/*
 * Update shared state for playback actions.
 * Keep feature state changes in the central store instead of screen-local copies.
 * Connects to `lib/store/core.ts` and `lib/store/playerStore.ts`.
 */

import { backgroundFolderScanner } from '@/lib/library/backgroundFolderScan';
import { libraryActions } from './librarySlice';
import { Track, PlayEvent } from '@/types/audio';
import { objectUrlRegistry } from '@/lib/storage/objectUrlRegistry';
import {
  INITIAL_TRACKS,
  INITIAL_PLAYLISTS,
} from '@/lib/data/initialCatalog';
import { audioStorage } from '@/lib/storage/indexedDb';
import { audioEngine } from '@/lib/audio/audioEngine';
import { youtubePlayer } from '@/lib/audio/youtubePlayer';
import { extractArtworkColors, applyThemeVariablesToDocument } from '@/lib/audio/colorExtractor';
import { getTrackEnergyPercent } from '@/lib/audio/energy';
import { coverLruManager } from '@/lib/audio/covers';
import { mediaSessionManager } from '@/lib/audio/mediaSession';
import { dispatchExternalMediaAction } from '@/lib/audio/mediaControlActions';
import { notify } from '@/lib/toast';
import { applyColorModePreference } from '@/lib/theme/colorMode';
import { desktopBridge, isTauri } from '@/lib/native/desktopBridge';
import { nativeAudioBridge } from '@/lib/native/nativeAudioBridge';
import { resolveYouTubeAudioStreamUrl } from '@/lib/remote/youtubeClient';
import {
  globalState,
  updateState,
  setCurrentTimeSilently,
  getGlobalAudioElement,
  cancelPendingPlayAttempts,
  safePlayAudio,
  preCacheUpcomingTracks,
  cancelPrecache,
  triggerHaptic,
  silentCatch,
  ensureSystemFavoritesPlaylist,
  computeActiveLyricIndex,
  playerStoreActions,
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_CUSTOMIZATION,
  DEFAULT_AI_MODEL_CONFIG,
  activeBlobUrlRef,
  setActiveBlobUrlRef,
  sleepTimerTimeoutId,
  setSleepTimerTimeoutId,
  setIsRehydratingStorage,
  setConsecutiveErrorCount,
  handlePlaybackCircuitBreaker,
  cancelAutoSkip,
} from '../core';
import { isUiSuspended, subscribeBackgroundGovernor, waitWhileUiSuspended } from '@/lib/power/backgroundGovernor';
import { parseModelId } from '@/lib/ai/gemini/modelId';
import { migrateTrackFolderIds } from '@/lib/store/folderMigration';

const VOLUME_STATE_KEY = 'bajaate_volume_state_v1';
const AUDIO_TRANSPARENT_MIGRATION_KEY = 'audio_defaults_transparent_v1';

function readPersistedVolumeState(): { volume: number; isMuted: boolean } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(VOLUME_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const volume =
      typeof parsed?.volume === 'number' && Number.isFinite(parsed.volume)
        ? Math.max(0, Math.min(1, parsed.volume))
        : 1.0;
    return {
      volume,
      isMuted: Boolean(parsed?.isMuted),
    };
  } catch {
    return null;
  }
}

function writePersistedVolumeState(volume: number, isMuted: boolean) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(VOLUME_STATE_KEY, JSON.stringify({ volume, isMuted }));
  } catch {}
}

let nativeAudioPollTimer: NodeJS.Timeout | null = null;
let nativeAudioGovernorUnsub: (() => void) | null = null;
let tauriPlaybackListenersAttached = false;
let lastNativeEndedHandledAt = 0;
let currentPlaySessionId = 0;
// Older status polls must not overwrite the position from a newer seek request.
let nativeSeekRevision = 0;
let nativePendingSeekCount = 0;
let lastRecordedPlay = { trackId: '', timestamp: 0 };
let onlineListenersAttached = false;

function attachOnlineStatusListeners() {
  if (onlineListenersAttached || typeof window === 'undefined' || typeof navigator === 'undefined') return;
  onlineListenersAttached = true;
  updateState({ isOnline: navigator.onLine });
  window.addEventListener('online', () => updateState({ isOnline: true }));
  window.addEventListener('offline', () => updateState({ isOnline: false }));
}

function ensureTauriPlaybackListeners() {
  if (tauriPlaybackListenersAttached || typeof window === 'undefined' || !isTauri()) return;
  tauriPlaybackListenersAttached = true;

  import('@tauri-apps/api/event')
    .then(async ({ listen }) => {
      await Promise.all([
        listen('native-audio-ended', () => {
          const now = Date.now();
          if (now - lastNativeEndedHandledAt < 400) return;
          if (globalState.activePlaybackEngine !== 'native-rust' || !globalState.isPlaying) return;
          lastNativeEndedHandledAt = now;
          stopNativeAudioSync();
          playerStoreActions.nextTrack?.(true);
        }),

        listen('native-media-action', (event: any) => {
          const payload = event?.payload as { action?: unknown; positionSecs?: unknown; deltaSecs?: unknown } | undefined;
          const action = payload?.action;
          if (action === 'seek-to') {
            const position = Number(payload?.positionSecs);
            if (Number.isFinite(position)) playerStoreActions.seekTo?.(position);
            return;
          }
          if (action === 'seek-by') {
            const delta = Number(payload?.deltaSecs);
            if (Number.isFinite(delta)) {
              const target = Math.max(0, Math.min(globalState.duration || 0, globalState.currentTime + delta));
              playerStoreActions.seekTo?.(target);
            }
            return;
          }

          // These shared store actions also call the native engine, so the UI and
          // actual audio stay in sync when a headset or Windows media key is used.
          dispatchExternalMediaAction(action, {
            play: () => playerStoreActions.resumeIfPaused?.(),
            pause: () => playerStoreActions.pauseIfPlaying?.(),
            toggle: () => playerStoreActions.togglePlayPause?.(),
            next: () => playerStoreActions.nextTrack?.(),
            prev: () => playerStoreActions.prevTrack?.(),
          });
        }),

        listen('native-tray-action', (event: any) => {
          const action = event?.payload as string | undefined;

          if (action === 'play-pause') {
            playerStoreActions.togglePlayPause?.();
          } else if (action === 'next') {
            playerStoreActions.nextTrack?.();
          } else if (action === 'prev' || action === 'previous') {
            playerStoreActions.prevTrack?.();
          } else if (action === 'mute-toggle') {
            playerStoreActions.toggleMute?.();
          }
        }),

        listen('native-audio-device-disconnected', () => {
          if (globalState.audioSettings.pauseOnOutputDisconnect === false) return;
          const curTrack = globalState.currentTrack;
          if (globalState.isPlaying) {
            if (globalState.activePlaybackEngine === 'native-rust') {
              stopNativeAudioSync();
              updateState({ isPlaying: false });
              if (curTrack) {
                mediaSessionManager.updateMetadata(curTrack, false, globalState.duration, globalState.currentTime);
              }
            } else {
              playerStoreActions.pauseIfPlaying?.();
            }
          }
          notify.info(
            'Audio Output Disconnected',
            'Playback paused automatically after headphones or speaker disconnected.'
          );
        }),

        listen('native-audio-device-changed', (event: any) => {
          const payload = event?.payload;
          const deviceName = payload?.deviceName;
          // Manual device changes are confirmed by the output picker. Only announce
          // automatic reconnects here so startup/config sync cannot create extra toasts.
          if (payload?.reconnected && deviceName) {
            notify.info('Audio Output Switched', `Now playing through ${deviceName}`);
          }
        }),
      ]);
    })
    .catch(() => {
      tauriPlaybackListenersAttached = false;
    });
}

async function recordTrackPlayback(track: Track, allowImmediateRepeat: boolean = false) {
  const now = Date.now();
  if (!allowImmediateRepeat && lastRecordedPlay.trackId === track.id && now - lastRecordedPlay.timestamp < 1500) {
    return;
  }
  lastRecordedPlay = { trackId: track.id, timestamp: now };

  const existingTrack = globalState.tracks.find((t) => t.id === track.id) || track;
  const updatedTrack: Track = {
    ...existingTrack,
    lastPlayedAt: now,
    playCount: (existingTrack.playCount || 0) + 1,
  };

  const event: PlayEvent = {
    trackId: track.id,
    artist: existingTrack.artist || 'Unknown Artist',
    playedAt: now,
  };

  await audioStorage.updateTrack(updatedTrack).catch(silentCatch);

  let nextHistoryIds: string[] = [];
  let nextPlayEvents: PlayEvent[] = [];

  updateState((prev) => {
    const nextHistory = [updatedTrack, ...prev.history.filter((h) => h.id !== track.id)].slice(0, 50);
    nextHistoryIds = nextHistory.map((h) => h.id);
    const cutoff = now - 365 * 24 * 60 * 60 * 1000;
    nextPlayEvents = [...prev.playEvents.filter((e) => e.playedAt >= cutoff), event].slice(-5000);
    return {
      tracks: prev.tracks.map((t) => (t.id === track.id ? updatedTrack : t)),
      queue: prev.queue.map((t) => (t.id === track.id ? updatedTrack : t)),
      currentTrack: prev.currentTrack?.id === track.id ? updatedTrack : prev.currentTrack,
      history: nextHistory,
      playEvents: nextPlayEvents,
    };
  });

  audioStorage.saveListeningHistoryIds(nextHistoryIds).catch(silentCatch);
  audioStorage.savePlayEvents(nextPlayEvents).catch(silentCatch);
}

function stopNativeAudioSync() {
  if (nativeAudioPollTimer) {
    clearInterval(nativeAudioPollTimer);
    nativeAudioPollTimer = null;
  }
  if (nativeAudioGovernorUnsub) {
    nativeAudioGovernorUnsub();
    nativeAudioGovernorUnsub = null;
  }
}

function startNativeAudioSync(track: Track) {
  stopNativeAudioSync();
  ensureTauriPlaybackListeners();

  const expectedSessionId = currentPlaySessionId;
  let inactivePollCount = 0;
  let hasSelfHealedDuration = false;
  let hasSyncedOsMediaOnce = false;
  let isPollInFlight = false;

  const pollStatusOnce = async () => {
    if (isPollInFlight) return;
    if (
      globalState.activePlaybackEngine !== 'native-rust' ||
      currentPlaySessionId !== expectedSessionId
    ) {
      stopNativeAudioSync();
      return;
    }

    isPollInFlight = true;
    const seekRevisionAtStart = nativeSeekRevision;
    const pollStartedDuringSeek = nativePendingSeekCount > 0;
    try {
      const status = await nativeAudioBridge.getStatus();
      if (
        !status ||
        currentPlaySessionId !== expectedSessionId ||
        seekRevisionAtStart !== nativeSeekRevision ||
        pollStartedDuringSeek ||
        nativePendingSeekCount > 0
      ) return;

      if (status.isActive) {
        inactivePollCount = 0;
        const engineDur =
          status.durationSecs && isFinite(status.durationSecs) && status.durationSecs > 0
            ? status.durationSecs
            : 0;
        const effectiveDur = engineDur > 0 ? engineDur : track.duration || 0;

        // Self-heal track duration if missing or inaccurate
        if (engineDur > 0.5 && !hasSelfHealedDuration) {
          const realSec = Math.round(engineDur);
          if (track.duration <= 0 || Math.abs(track.duration - realSec) > 2) {
            hasSelfHealedDuration = true;
            const updatedTrack = { ...track, duration: realSec };
            audioStorage.updateTrack(updatedTrack).catch(silentCatch);
            updateState((prev) => ({
              duration: realSec,
              currentTrack: updatedTrack,
              tracks: prev.tracks.map((t) => (t.id === track.id ? updatedTrack : t)),
              queue: prev.queue.map((t) => (t.id === track.id ? updatedTrack : t)),
            }));
          }
        }

        const latestTrack = globalState.currentTrack?.id === track.id ? globalState.currentTrack : track;
        const nextLyricIndex = computeActiveLyricIndex(latestTrack, status.positionSecs);

        setCurrentTimeSilently(status.positionSecs);
        const durChanged = Math.abs(effectiveDur - globalState.duration) > 0.5;
        const playingChanged = status.isPlaying !== globalState.isPlaying;
        const bufferingChanged = globalState.isBuffering !== false;
        const lyricChanged = nextLyricIndex !== globalState.activeLyricIndex;
        if (durChanged || playingChanged || bufferingChanged || lyricChanged) {
          updateState({
            duration: effectiveDur,
            isPlaying: status.isPlaying,
            isBuffering: false,
            activeLyricIndex: nextLyricIndex,
          });
        }
        if (!hasSyncedOsMediaOnce || playingChanged || durChanged) {
          hasSyncedOsMediaOnce = true;
          mediaSessionManager.updateMetadata(latestTrack, status.isPlaying, effectiveDur, status.positionSecs);
        }
        if (effectiveDur > 0) {
          mediaSessionManager.updatePosition(status.positionSecs, effectiveDur, 1.0);
        }

        // Detect song end using engine-reported duration or status.isEnded
        const isAtEnd =
          Boolean(status.isEnded) ||
          (effectiveDur > 0 ? status.positionSecs >= effectiveDur - 1.5 : false);
        if (!status.isPlaying && !status.isPaused && status.positionSecs > 1 && isAtEnd) {
          const now = Date.now();
          if (now - lastNativeEndedHandledAt >= 400) {
            lastNativeEndedHandledAt = now;
            stopNativeAudioSync();
            playerStoreActions.nextTrack?.(true);
          }
        } else if (!status.isPlaying && status.isPaused && !globalState.isPlaying) {
          // Stop periodic IPC status polling once native playback settles into pause;
          // togglePlayPause / resumeIfPaused restarts sync when playback resumes.
          stopNativeAudioSync();
        }
      } else {
        // If native player engine didn't become active within 3 polls (~750ms), fallback to HTML5 WebKit
        inactivePollCount++;
        if (inactivePollCount >= 4) {
          stopNativeAudioSync();
          console.warn(
            `[Player] Native audio playback did not activate for "${track.title}". Seamlessly falling back to HTML5 WebKit.`
          );
          updateState({ activePlaybackEngine: 'html5' });
          desktopBridge
            .resolveTrackAudioUrl(track)
            .then((resolvedUrl) => {
              const audioEl = getGlobalAudioElement();
              if (audioEl) {
                const finalSrc = resolvedUrl || track.url;
                if (finalSrc) {
                  audioEl.src = finalSrc;
                  audioEl.volume = globalState.isMuted ? 0 : globalState.volume;
                  audioEl.playbackRate = globalState.audioSettings.playbackSpeed || 1.0;
                  safePlayAudio(audioEl).catch(silentCatch);
                }
              }
            })
            .catch(silentCatch);
        }
      }
    } finally {
      isPollInFlight = false;
    }
  };

  let wasSuspended = isUiSuspended();

  const syncPollTimer = () => {
    const suspended = isUiSuspended();
    if (suspended) {
      if (nativeAudioPollTimer) {
        clearInterval(nativeAudioPollTimer);
        nativeAudioPollTimer = null;
      }
    } else {
      if (wasSuspended) {
        void pollStatusOnce();
      }
      if (!nativeAudioPollTimer) {
        nativeAudioPollTimer = setInterval(() => {
          if (!isUiSuspended()) {
            void pollStatusOnce();
          }
        }, 250);
      }
    }
    wasSuspended = suspended;
  };

  nativeAudioGovernorUnsub = subscribeBackgroundGovernor(syncPollTimer);
  syncPollTimer();
}

export const playbackActions = {
  async initFromStorage() {
    if (typeof window === 'undefined') return;

    // Failsafe watchdog timer: guarantees isStorageLoaded becomes true within 2.5 seconds max
    const watchdogTimer = setTimeout(() => {
      if (!globalState.isStorageLoaded) {
        console.warn('Storage load watchdog triggered: forcing isStorageLoaded = true');
        updateState({
          isStorageLoaded: true,
          tracks: globalState.tracks || [],
          queue: globalState.queue || [],
        });
      }
    }, 2500);

    try {
      // Keep one shared connectivity state for both browser and Tauri surfaces.
      attachOnlineStatusListeners();

      // The UI watchdog can release the loading screen independently. Never
      // treat a slow or failed database read as a new, empty installation.
      const initialData = await audioStorage.getInitialAppState();

      const {
        isInitialized,
        apiKeyConfig: savedKeys,
        aiModelConfig: savedAiModelConfig,
        remoteDrives: savedDrives,
        tracks: initialSavedTracks,
        playlists: savedPlaylists,
        cachedTrackIds: cachedIds,
        audioSettings: savedAudioSettings,
        customizationSettings: savedCustomization,
        queueState: savedQueueState,
        localFolders: savedFolders,
        listeningHistoryIds: savedHistoryIds,
        playEvents: savedPlayEvents,
      } = initialData as any;

      if (savedFolders && Array.isArray(savedFolders) && savedFolders.length > 0) {
        updateState({ localFolders: savedFolders });
      }
      desktopBridge.rehydratePersistedHandles().catch(silentCatch);

      // Load API keys
      if (savedKeys) updateState({ apiKeyConfig: savedKeys });

      // Load AI Model Config (validate default model format and merge over defaults)
      if (savedAiModelConfig) {
        const parsed = parseModelId(savedAiModelConfig.defaultModel);
        const validDefault = parsed.valid && parsed.normalized ? parsed.normalized : DEFAULT_AI_MODEL_CONFIG.defaultModel;
        updateState({
          aiModelConfig: {
            ...DEFAULT_AI_MODEL_CONFIG,
            ...savedAiModelConfig,
            defaultModel: validDefault,
          },
        });
      }

      // Load Remote Drives
      if (savedDrives && savedDrives.length > 0) {
        updateState({ remoteDrives: savedDrives });
      } else if (!isInitialized) {
        // Will be initialized if needed
      } else {
        updateState({ remoteDrives: [] });
      }

      // Load Tracks
      let savedTracks = initialSavedTracks;
      
      // Auto-migrate old Pixabay or SoundHelix URLs to stable /api/stream endpoints
      let migrationPerformed = false;
      if (savedTracks && savedTracks.length > 0) {
        savedTracks = savedTracks.map((track: Track) => {
          if (track.source === 'youtube' || track.youtubeId) {
            const yId = track.youtubeId || (track.id.startsWith('yt_') ? track.id.replace('yt_', '') : '');
            if (yId && (!track.url || !track.url.startsWith('/api/youtube/stream'))) {
              migrationPerformed = true;
              return { ...track, url: `/api/youtube/stream?v=${yId}`, format: 'wav' };
            }
          }
          if (track.url && (track.url.includes('pixabay.com') || track.url.includes('pixabay.co') || track.url.includes('soundhelix.com'))) {
            const correspondingInitial = INITIAL_TRACKS.find((init) => init.id === track.id);
            if (correspondingInitial) {
              migrationPerformed = true;
              return { ...track, url: correspondingInitial.url };
            }
          }
          return track;
        });
        if (migrationPerformed) {
          await audioStorage.saveTracks(savedTracks);
        }
      }

      let rawTracks = (savedTracks && savedTracks.length > 0) ? savedTracks : (!isInitialized ? INITIAL_TRACKS : []);
      if (!savedTracks || savedTracks.length === 0) {
        if (!isInitialized) await audioStorage.saveTracks(INITIAL_TRACKS);
      }

      // One-time stable folder ID migration for imported device tracks (FOL-01)
      if (savedFolders && savedFolders.length > 0 && rawTracks.length > 0) {
        try {
          const { migratedTracks, changedCount } = await migrateTrackFolderIds(rawTracks, savedFolders);
          if (changedCount > 0) {
            rawTracks = migratedTracks;
          }
        } catch (mErr) {
          console.warn('Track folder ID migration error:', mErr);
        }
      }

      // One-time cleanup for unverified legacy cache (never purges local imported files)
      let effectiveCachedIds: string[] = cachedIds || [];
      try {
        const rawUnverifiedIds = await audioStorage.getUnverifiedCachedTrackIds();
        const unverifiedIds = rawUnverifiedIds.filter(
          (id) => !id.startsWith('local-file-') && !rawTracks.some((t: Track) => t.id === id && t.source === 'local_dir')
        );
        if (unverifiedIds.length > 0) {
          await Promise.all(unverifiedIds.map((id) => audioStorage.removeCachedTrackAudio(id)));
          const unverifiedSet = new Set(unverifiedIds);
          rawTracks = rawTracks.map((t: Track) =>
            unverifiedSet.has(t.id) ? { ...t, isOfflineCached: false } : t
          );
          await audioStorage.saveTracks(rawTracks);
          effectiveCachedIds = effectiveCachedIds.filter((id) => !unverifiedSet.has(id));
        }
      } catch (e) {
        console.warn('Unverified offline-cache cleanup skipped:', e);
      }

      // Load Playlists
      const rawPlaylists = (savedPlaylists && savedPlaylists.length > 0) ? savedPlaylists : (!isInitialized ? INITIAL_PLAYLISTS : []);
      const syncedPlaylists = ensureSystemFavoritesPlaylist(rawPlaylists, rawTracks);
      await audioStorage.savePlaylists(syncedPlaylists).catch(silentCatch);

      const isAlreadyPlaying = Boolean(globalState.isPlaying);
      const isAlreadyLoaded = Boolean(globalState.isStorageLoaded);

      // Hydrate persistent listening history & timestamped play events from IndexedDB
      const typedRawTracks: Track[] = Array.isArray(rawTracks) ? rawTracks : [];
      const trackById = new Map<string, Track>();
      for (const tr of typedRawTracks) {
        if (tr?.id) trackById.set(tr.id, tr);
      }
      let hydratedHistory: Track[] = [];
      if (Array.isArray(savedHistoryIds) && savedHistoryIds.length > 0) {
        const seenHist = new Set<string>();
        for (const id of savedHistoryIds) {
          if (typeof id !== 'string' || seenHist.has(id)) continue;
          const tr = trackById.get(id);
          if (tr) {
            seenHist.add(id);
            hydratedHistory.push(tr);
          }
        }
      }
      if (hydratedHistory.length === 0) {
        hydratedHistory = rawTracks
          .filter((t: Track) => typeof t.lastPlayedAt === 'number' && t.lastPlayedAt > 0)
          .sort((a: Track, b: Track) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0))
          .slice(0, 50);
      }

      const yearCutoff = Date.now() - 365 * 24 * 60 * 60 * 1000;
      let hydratedPlayEvents: PlayEvent[] = Array.isArray(savedPlayEvents)
        ? savedPlayEvents.filter(
            (ev: PlayEvent) =>
              ev &&
              typeof ev.trackId === 'string' &&
              typeof ev.playedAt === 'number' &&
              ev.playedAt >= yearCutoff &&
              trackById.has(ev.trackId)
          )
        : [];

      // Seamless upgrade migration: if legacy tracks already had lastPlayedAt timestamps before playEvents existed,
      // preserve their recent/all-time presence in playEvents so stats don't reset to 0 after updating.
      if (hydratedPlayEvents.length === 0) {
        hydratedPlayEvents = rawTracks
          .filter((t: Track) => typeof t.lastPlayedAt === 'number' && t.lastPlayedAt >= yearCutoff)
          .map((t: Track) => ({
            trackId: t.id,
            artist: t.artist || 'Unknown Artist',
            playedAt: t.lastPlayedAt!,
          }))
          .sort((a: PlayEvent, b: PlayEvent) => a.playedAt - b.playedAt);
      }

      updateState({
        tracks: rawTracks,
        queue: isAlreadyLoaded && globalState.queue?.length > 0 ? globalState.queue : rawTracks,
        playlists: syncedPlaylists,
        history: hydratedHistory,
        playEvents: hydratedPlayEvents,
        isPlaying: isAlreadyPlaying,
        cachedOfflineTrackIds: effectiveCachedIds,
      });

      // Start only after the real folder/playlist snapshot has been restored.
      backgroundFolderScanner.start(
        () => globalState.localFolders,
        (id, progress) => libraryActions.backgroundRescanDeviceFolder(id, progress),
        () => (isUiSuspended() ? waitWhileUiSuspended() : undefined)
      );

      if (!isInitialized) {
        await audioStorage.setStorageInitialized();
      }

      // Load Audio Settings & Customization (including one-time transparent bit-faithful migration)
      let effectiveAudioSettings = savedAudioSettings
        ? { ...DEFAULT_AUDIO_SETTINGS, ...savedAudioSettings }
        : { ...DEFAULT_AUDIO_SETTINGS };
      effectiveAudioSettings.smartPreBufferEnabled =
        effectiveAudioSettings.smartPreBufferEnabled !== false;
      const requestedPreBufferSeconds = Number(effectiveAudioSettings.smartPreBufferSeconds);
      effectiveAudioSettings.smartPreBufferSeconds = Number.isFinite(requestedPreBufferSeconds)
        ? Math.round(Math.max(3, Math.min(60, requestedPreBufferSeconds)))
        : DEFAULT_AUDIO_SETTINGS.smartPreBufferSeconds;

      if (typeof window !== 'undefined') {
        try {
          const migrated = localStorage.getItem(AUDIO_TRANSPARENT_MIGRATION_KEY);
          if (!migrated) {
            if (savedAudioSettings) {
              const isUntouchedLegacyDefaults =
                savedAudioSettings.volumeNormalization === true &&
                savedAudioSettings.equalizerEnabled === true &&
                savedAudioSettings.equalizerPreset === 'electronic' &&
                Number(savedAudioSettings.crossfadeDuration ?? 1.5) === 1.5;
              if (isUntouchedLegacyDefaults) {
                effectiveAudioSettings = {
                  ...effectiveAudioSettings,
                  volumeNormalization: false,
                  equalizerEnabled: false,
                  equalizerPreset: 'flat',
                  equalizerGains: new Array(10).fill(0),
                  crossfadeDuration: 0,
                  bassBoostDb: 0,
                  karaokeVocalSuppressor: false,
                  playbackSpeed: 1.0,
                };
                audioStorage.saveAudioSettings(effectiveAudioSettings).catch(silentCatch);
              }
            }
            localStorage.setItem(AUDIO_TRANSPARENT_MIGRATION_KEY, '1');
          }
        } catch {}
      }

      const persistedVol = readPersistedVolumeState();
      if (persistedVol) {
        updateState({
          audioSettings: effectiveAudioSettings,
          volume: persistedVol.volume,
          isMuted: persistedVol.isMuted,
        });
      } else {
        updateState({ audioSettings: effectiveAudioSettings });
      }

      if (savedCustomization) {
        // Migration at startup (T13a.6): if stored archetype is old default 'spatial_dock', set 'signature'
        const effectiveArchetype =
          savedCustomization.pageTransitionArchetype === 'spatial_dock'
            ? 'signature'
            : (savedCustomization.pageTransitionArchetype || DEFAULT_CUSTOMIZATION.pageTransitionArchetype);

        updateState({
          customization: {
            ...DEFAULT_CUSTOMIZATION,
            ...savedCustomization,
            pageTransitionArchetype: effectiveArchetype,
            restoreTabScroll: savedCustomization.restoreTabScroll !== false,
            reduceMotion: Boolean(savedCustomization.reduceMotion ?? false),
          },
        });
      }

      // Apply saved theme and color mode to documentElement
      if (typeof document !== 'undefined') {
        const theme = savedCustomization?.theme || DEFAULT_CUSTOMIZATION.theme;
        const colorMode = savedCustomization?.colorMode || DEFAULT_CUSTOMIZATION.colorMode;
        document.documentElement.setAttribute('data-theme', theme);
        applyColorModePreference(colorMode);
        applyThemeVariablesToDocument(globalState.dynamicColors);
      }

      // Restore Persisted Queue & Last Left Off State from IndexedDB (only if not already actively playing)
      setIsRehydratingStorage(true);
      if (savedQueueState && !isAlreadyPlaying && !isAlreadyLoaded) {
        const restoredTab = (savedQueueState.activeTab as any) || globalState.activeTab || 'home';
        const restoredQueue = (savedQueueState.queue && savedQueueState.queue.length > 0) ? savedQueueState.queue : rawTracks;
        const activeTrack = savedQueueState.currentTrackId
          ? restoredQueue.find((t: Track) => t.id === savedQueueState.currentTrackId) || restoredQueue[0]
          : restoredQueue[0];

        const restoredTime = savedQueueState.currentTime || 0;

        updateState({
          activeTab: restoredTab,
          queue: restoredQueue,
          currentTrack: activeTrack,
          currentTime: restoredTime,
          duration: activeTrack?.duration || globalState.duration || 0,
          isPlaying: false,
          lastLeftOffSession: activeTrack && restoredTime > 2 ? {
            track: activeTrack,
            currentTime: restoredTime,
            activeTab: restoredTab,
            savedAt: savedQueueState.savedAt || new Date().toISOString(),
            dismissed: false,
          } : null,
        });

        if (activeTrack?.coverArt) {
          extractArtworkColors(activeTrack.coverArt).then((dynColors) => {
            updateState({ dynamicColors: dynColors });
            applyThemeVariablesToDocument(dynColors);
          }).catch(silentCatch);
        }

        const audioEl = getGlobalAudioElement();
        const isNativeLocalTrack = isTauri() && Boolean(activeTrack?.filePath);
        if (audioEl && !isAlreadyPlaying && !isNativeLocalTrack) {
          audioEl.pause();
          if (activeTrack && activeTrack.url) {
            const isLocalBlob =
              activeTrack.url.startsWith('blob:') ||
              activeTrack.url.startsWith('local://') ||
              activeTrack.isOfflineCached ||
              activeTrack.source === 'local_dir';

            if (isLocalBlob) {
              audioStorage.getCachedTrackAudioEntry(activeTrack.id).then((cachedEntry) => {
                if (cachedEntry && cachedEntry.verified && cachedEntry.blob.size > 1000 && !cachedEntry.blob.type.startsWith('text/')) {
                  if (activeBlobUrlRef) {
                    try { URL.revokeObjectURL(activeBlobUrlRef); } catch {}
                  }
                  const newBlob = URL.createObjectURL(cachedEntry.blob);
                  setActiveBlobUrlRef(newBlob);
                  audioEl.src = newBlob;
                  if (restoredTime > 0) {
                    audioEl.currentTime = restoredTime;
                  }
                } else if (activeTrack.url && activeTrack.url.startsWith('http')) {
                  audioEl.src = activeTrack.url;
                  if (restoredTime > 0) {
                    const applyRestoredSeek = () => {
                      try {
                        audioEl.currentTime = restoredTime;
                      } catch {}
                    };
                    if (audioEl.readyState >= 1) {
                      applyRestoredSeek();
                    } else {
                      audioEl.addEventListener('loadedmetadata', applyRestoredSeek, { once: true });
                      audioEl.addEventListener('canplay', applyRestoredSeek, { once: true });
                    }
                  }
                }
              }).catch(silentCatch);
            } else if (activeTrack.url.startsWith('http')) {
              audioEl.src = activeTrack.url;
              const applyInitialSeek = () => {
                try {
                  if (restoredTime > 0 && Math.abs(audioEl.currentTime - restoredTime) > 0.5) {
                    audioEl.currentTime = restoredTime;
                  }
                } catch (e) {
                  // Browser might reject seek until loaded
                }
              };

              if (audioEl.readyState >= 1) {
                applyInitialSeek();
              } else {
                audioEl.addEventListener('loadedmetadata', applyInitialSeek, { once: true });
                audioEl.addEventListener('canplay', applyInitialSeek, { once: true });
              }
            }
          }
        }
      } else {
        updateState({ isPlaying: false });
        const audioEl = getGlobalAudioElement();
        if (audioEl) {
          audioEl.pause();
        }
      }
      setTimeout(() => {
        setIsRehydratingStorage(false);
      }, 500);

      // Load Failover Logs
      const logs = await audioStorage.getFailoverLogs();
      if (logs) updateState({ failoverLogs: logs.slice(0, 50) });

      // Init Audio Engine lazily: avoid spinning up Web Audio AudioContext when desktop starts on a native-rust local track
      const audioEl = getGlobalAudioElement();
      const effectiveGain = globalState.isMuted ? 0 : globalState.volume;
      const effectiveSpeed = Math.max(0.5, Math.min(2.0, globalState.audioSettings.playbackSpeed || 1.0));
      const isNativeStartupTrack = isTauri() && Boolean(globalState.currentTrack?.filePath);

      audioEngine.setMasterVolume(effectiveGain);
      if (audioEl) {
        audioEl.volume = effectiveGain;
        audioEl.playbackRate = effectiveSpeed;
        if (!isNativeStartupTrack) {
          audioEngine.init(audioEl);
        }
      }
      audioEngine.setMasterVolume(effectiveGain);
      audioEngine.setEqGains(globalState.audioSettings.equalizerGains);
      audioEngine.setEqEnabled(globalState.audioSettings.equalizerEnabled);
      audioEngine.setVolumeNormalization(
        globalState.audioSettings.volumeNormalization,
        globalState.audioSettings.targetLUFS
      );
      audioEngine.setBassBoost(globalState.audioSettings.bassBoostDb || 0);
      audioEngine.setKaraokeEnabled(Boolean(globalState.audioSettings.karaokeVocalSuppressor));
      nativeAudioBridge.syncDspConfigFromSettings(globalState.audioSettings);

      if (globalState.isMuted) {
        youtubePlayer.mute();
      } else {
        youtubePlayer.unMute();
        youtubePlayer.setVolume(globalState.volume);
      }
      youtubePlayer.setPlaybackRate(effectiveSpeed);
      nativeAudioBridge.setVolume(effectiveGain).catch(() => {});
      void nativeAudioBridge.updateTrayState({ isMuted: globalState.isMuted });
      nativeAudioBridge
        .syncPlaybackBehaviorConfig({
          closeToTray: effectiveAudioSettings.closeToTray ?? true,
          pauseOnOutputDisconnect: effectiveAudioSettings.pauseOnOutputDisconnect ?? true,
          audioOutputDeviceId: effectiveAudioSettings.audioOutputDeviceId || 'system-default',
        })
        .catch(() => {});
      ensureTauriPlaybackListeners();

      // Set up Media Session API Handlers (Issue 6, PB-05 Idempotent Handlers)
      mediaSessionManager.setupHandlers({
        onPlay: () => playerStoreActions.resumeIfPaused?.(),
        onPause: () => playerStoreActions.pauseIfPlaying?.(),
        onStop: () => playerStoreActions.pauseIfPlaying?.(),
        onPlayPause: () => playerStoreActions.togglePlayPause?.(),
        onPrev: () => playerStoreActions.prevTrack?.(),
        onNext: () => playerStoreActions.nextTrack?.(),
        onSeekTo: (time) => playerStoreActions.seekTo?.(time),
        onSeekBackward: (offset) => playerStoreActions.seekTo?.(Math.max(0, globalState.currentTime - (offset || 10))),
        onSeekForward: (offset) => playerStoreActions.seekTo?.(Math.min(globalState.duration, globalState.currentTime + (offset || 10))),
      });

      if (globalState.currentTrack) {
        mediaSessionManager.updateMetadata(
          globalState.currentTrack,
          false,
          globalState.duration || globalState.currentTrack.duration,
          globalState.currentTime || 0
        );
      }
      clearTimeout(watchdogTimer);
      updateState({ isStorageLoaded: true });
    } catch (err) {
      console.warn('Could not initialize from IndexedDB:', err);
      clearTimeout(watchdogTimer);
      updateState({ isStorageLoaded: true });
    }
  },

  async playTrack(track: Track, newQueue?: Track[], startTime?: number) {
    // User intent immediately wins: cancel any pending auto-skip and reset consecutive errors
    cancelAutoSkip();
    setConsecutiveErrorCount(0);

    const audioEl = getGlobalAudioElement();
    if (!audioEl) return;

    const playSessionId = ++currentPlaySessionId;
    cancelPendingPlayAttempts();
    const isNativeTarget = isTauri() && Boolean(track.filePath);
    if (!isNativeTarget) {
      audioEngine.init(audioEl);
      audioEngine.resume();
    }

    // Crossfade: If music currently playing and crossfade > 0, smoothly fade out
    const crossfadeSec = globalState.audioSettings.crossfadeDuration || 0;
    if (crossfadeSec > 0 && globalState.isPlaying) {
      try {
        await audioEngine.fadeOut(Math.min(1.2, crossfadeSec));
      } catch (e) {
        // Continue if interrupted
      }
    }
    if (playSessionId !== currentPlaySessionId) return;

    // Revoke previous active blob URL to prevent heap bloat
    if (activeBlobUrlRef) {
      objectUrlRegistry.revoke(activeBlobUrlRef);
      setActiveBlobUrlRef(null);
    }

    // Check if offline cached version exists or track is a local file
    let playUrl = track.url;
    let isOfflineCached = false;

    // Direct Device / Local Filesystem resolution (Zero browser storage copy)
    if (
      track.source === 'local_dir' ||
      track.filePath ||
      track.url?.startsWith('device://') ||
      track.url?.startsWith('asset://')
    ) {
      try {
        const resolvedLocalUrl = await desktopBridge.resolveTrackAudioUrl(track);
        if (playSessionId !== currentPlaySessionId) return;
        if (resolvedLocalUrl) {
          playUrl = resolvedLocalUrl;
          isOfflineCached = true;
        }
      } catch (err) {
        console.warn('Could not resolve device audio stream:', err);
      }
    }
    if (playSessionId !== currentPlaySessionId) return;

    const isLocalOrCached =
      !isOfflineCached && (
        globalState.cachedOfflineTrackIds.includes(track.id) ||
        track.isOfflineCached ||
        track.url?.startsWith('blob:') ||
        track.url?.startsWith('local://')
      );

    if (isLocalOrCached) {
      const cachedEntry = await audioStorage.getCachedTrackAudioEntry(track.id);
      if (playSessionId !== currentPlaySessionId) return;
      if (cachedEntry && cachedEntry.verified && cachedEntry.blob.size > 1000 && !cachedEntry.blob.type.startsWith('text/')) {
        playUrl = objectUrlRegistry.create(cachedEntry.blob, track.id);
        setActiveBlobUrlRef(playUrl);
        isOfflineCached = true;
      } else if (cachedEntry && !cachedEntry.verified) {
        console.warn(`[Player] Ignoring unverified cached audio for "${track.title}"; will re-fetch from source.`);
      } else if (cachedEntry && cachedEntry.blob.size <= 1000) {
        console.warn(`[Player] Evicting corrupted cached audio (${cachedEntry.blob.size} bytes) for ${track.title}`);
        await audioStorage.removeCachedTrackAudio(track.id);
        const nextCachedIds = globalState.cachedOfflineTrackIds.filter((id) => id !== track.id);
        updateState({ cachedOfflineTrackIds: nextCachedIds });
      }
    }
    if (playSessionId !== currentPlaySessionId) return;

    // YouTube tracks normally carry a relative Next API URL. Static Tauri
    // exports do not ship that route, so resolve an external stream first.
    if (
      isTauri() &&
      !isOfflineCached &&
      (track.source === 'youtube' || track.youtubeId || track.id.startsWith('yt_'))
    ) {
      const videoId = track.youtubeId || track.id.replace(/^yt_/, '');
      playUrl = await resolveYouTubeAudioStreamUrl(videoId);
      if (playSessionId !== currentPlaySessionId) return;
    }

    // Safety guard against expired ephemeral blob URLs, missing local cache, or unplayable paths
    if (
      !playUrl ||
      playUrl.startsWith('local://') ||
      (playUrl.startsWith('blob:') && !isOfflineCached)
    ) {
      console.warn(`[Player] Unplayable or missing audio stream encountered for "${track.title}".`);
      import('@/lib/audio/playbackDiagnostics').then(({ playbackDiagnostics }) => {
        playbackDiagnostics.log({
          level: 'error',
          category: 'playback',
          trackTitle: track.title,
          trackArtist: track.artist,
          trackId: track.id,
          trackFormat: track.format,
          trackUrl: track.url,
          message: `Audio data for "${track.title}" is missing from browser storage.`,
          technicalDetails: `URL: ${track.url}\nSource: ${track.source}\nLocal Path: ${track.remotePath || track.filePath || 'none'}\nThe offline IndexedDB audio blob was not found. Please re-import this track to restore audio.`,
          recommendedAction: 'Click "Re-import File" in Diagnostics or import your music folder to restore playback.',
          canAutoFix: false,
        });
      }).catch(() => {});

      updateState({
        isPlaying: false,
        isBuffering: false,
        playbackError: {
          trackId: track.id,
          trackTitle: track.title,
          message: `Audio data for "${track.title}" is missing from storage. Please re-import this track or folder from your device.`,
        },
      });

      handlePlaybackCircuitBreaker(track, `Audio stream data missing for "${track.title}"`);
      return;
    }

    const targetQueue = newQueue || globalState.queue;
    const isExplicitQueueAction = Boolean(newQueue && newQueue.length > 0);
    const initialSeekTime = typeof startTime === 'number' && startTime >= 0 ? startTime : 0;

    if (playSessionId !== currentPlaySessionId) return;

    // Pin current and upcoming track covers in LRU memory
    const curIdx = targetQueue.findIndex((t) => t.id === track.id);
    const pinnedKeys = [
      track.coverKey,
      targetQueue[curIdx + 1]?.coverKey,
      targetQueue[curIdx + 2]?.coverKey,
    ].filter(Boolean) as string[];
    if (pinnedKeys.length > 0) {
      coverLruManager.pinTracks(pinnedKeys);
    }

    // Real client-side canvas pixel sampling color extractor
    extractArtworkColors(track.coverArt || '', track.coverKey).then((dynColors) => {
      if (playSessionId !== currentPlaySessionId) return;
      updateState({ dynamicColors: dynColors });
      applyThemeVariablesToDocument(dynColors);
    }).catch(silentCatch);

    if (playSessionId !== currentPlaySessionId) return;

    updateState({
      currentTrack: track,
      queue: targetQueue,
      isPlaying: true,
      currentTime: initialSeekTime,
      duration: track.duration || 0,
      activeLyricIndex: computeActiveLyricIndex(track, initialSeekTime),
      playbackError: null,
      ...(isExplicitQueueAction ? { isEndlessRadioEnabled: false } : {}),
    });

    // Persist queue to IndexedDB
    audioStorage.saveQueueState({
      queue: targetQueue,
      currentTrackId: track.id,
      currentTime: initialSeekTime,
    }).catch(silentCatch);

    const isLocalNative = isTauri() && Boolean(track.filePath);

    // Real LUFS volume normalization
    if (globalState.audioSettings.volumeNormalization) {
      if (track.replayGainLUFS !== undefined) {
        audioEngine.setTrackMeasuredLUFS(track.replayGainLUFS);
      } else if (track.source === 'youtube' || track.youtubeId) {
        track.replayGainLUFS = -14;
        audioEngine.setTrackMeasuredLUFS(-14);
      } else if (isLocalNative && track.filePath) {
        // Scan LUFS via streaming Rust decoder instead of decoding the entire track in WebView RAM
        nativeAudioBridge.analyzeLufs(track.filePath).then(async (lufs) => {
          if (typeof lufs === 'number' && Number.isFinite(lufs)) {
            track.replayGainLUFS = lufs;
            audioEngine.setTrackMeasuredLUFS(lufs);
            await audioStorage.updateTrack(track);
          }
        }).catch(silentCatch);
      } else {
        audioEngine.analyzeLUFS(playUrl).then(async (lufs) => {
          track.replayGainLUFS = lufs;
          audioEngine.setTrackMeasuredLUFS(lufs);
          await audioStorage.updateTrack(track);
        }).catch(silentCatch);
      }
    }

    // Gapless pre-buffering for the upcoming track in queue
    if (globalState.audioSettings.gaplessPlayback) {
      const currIdx = targetQueue.findIndex((t) => t.id === track.id);
      const nextIdx = currIdx + 1 < targetQueue.length ? currIdx + 1 : 0;
      const nextTrack = targetQueue[nextIdx];
      if (nextTrack && nextTrack.id !== track.id) {
        if (isTauri() && nextTrack.filePath) {
          nativeAudioBridge
            .preloadNext(nextTrack.filePath, nextTrack.replayGainLUFS, {
              smartPreBufferEnabled: globalState.audioSettings.smartPreBufferEnabled,
              smartPreBufferSeconds: globalState.audioSettings.smartPreBufferSeconds,
            })
            .catch(silentCatch);
        } else if (
          !isLocalNative &&
          nextTrack.url &&
          !nextTrack.url.startsWith('local://') &&
          !nextTrack.url.startsWith('device://') &&
          nextTrack.source !== 'youtube' &&
          !nextTrack.youtubeId
        ) {
          audioEngine.preBufferTrack(nextTrack.url);
        }
      }
    }

    // Cancel any previous in-flight precache requests on track change (P14c)
    cancelPrecache();

    // YouTube iframe playback disabled to prevent external subframes and background processes
    const isYouTubeTrack = false;

    if (isLocalNative && track.filePath) {
      // Discard delayed events from the old HTML audio source before pausing it.
      updateState({ activePlaybackEngine: 'native-rust', isPlaying: true, isBuffering: false, playbackError: null });
      if (audioEl) {
        audioEl.pause();
      }
      youtubePlayer.pause();

      const nativeStarted = await nativeAudioBridge.play(
        track.filePath,
        initialSeekTime,
        globalState.isMuted ? 0 : globalState.volume,
        {
          smartPreBufferEnabled: globalState.audioSettings.smartPreBufferEnabled,
          smartPreBufferSeconds: globalState.audioSettings.smartPreBufferSeconds,
        }
      );

      if (playSessionId !== currentPlaySessionId) return;
      if (nativeStarted) {
        audioEngine.suspend();
        startNativeAudioSync(track);
      } else {
        // Fallback to HTML5 audio if native hardware initialization was unavailable
        console.info(`[Player] Native audio unavailable for "${track.title}", routing to HTML5 WebKit engine.`);
        updateState({ activePlaybackEngine: 'html5' });
        audioEngine.init(audioEl);
        audioEngine.resume();
        const fallbackUrl = await desktopBridge.resolveTrackAudioUrl(track);
        const resolvedSrc = fallbackUrl || playUrl;
        if (audioEl.src !== resolvedSrc) {
          audioEl.src = resolvedSrc;
        }
        audioEl.volume = globalState.isMuted ? 0 : globalState.volume;
        audioEl.playbackRate = globalState.audioSettings.playbackSpeed || 1.0;
        await safePlayAudio(audioEl);
      }
    } else if (isYouTubeTrack) {
      stopNativeAudioSync();
      nativeAudioBridge.stop().catch(() => {});
      updateState({ activePlaybackEngine: 'youtube-iframe' });
      const ytId = track.youtubeId || (track.id.startsWith('yt_') ? track.id.replace('yt_', '') : '');
      if (audioEl) {
        audioEl.pause();
      }

      youtubePlayer.setCallbacks({
        onTimeUpdate: (curTime, dur) => {
          const durationSec = dur || track.duration || 180;
          setCurrentTimeSilently(curTime);
          const resolvedDur = isNaN(durationSec) ? globalState.duration : durationSec;
          if (Math.abs(resolvedDur - globalState.duration) > 0.5) {
            updateState({ duration: resolvedDur });
          }
          mediaSessionManager.updatePosition(curTime, durationSec, globalState.audioSettings.playbackSpeed || 1.0);
        },
        onPlay: () => {
          setConsecutiveErrorCount(0);
          mediaSessionManager.updateMetadata(track, true);
          updateState({ isPlaying: true, isBuffering: false, playbackError: null });
        },
        onPause: () => {
          mediaSessionManager.updateMetadata(track, false);
          updateState({ isPlaying: false });
        },
        onEnded: () => {
          playerStoreActions.nextTrack?.(true);
        },
        onBuffering: (buffering) => {
          updateState({ isBuffering: buffering });
        },
        onError: (err) => {
          console.warn('YouTube playback error:', err);
          notify.error('YouTube Playback Notice', `Skipping "${track.title}" due to playback limits`);
          playerStoreActions.nextTrack?.(true);
        },
      });

      youtubePlayer.loadAndPlayVideo(ytId, initialSeekTime, true);
      youtubePlayer.setVolume(globalState.isMuted ? 0 : globalState.volume);
      youtubePlayer.setPlaybackRate(globalState.audioSettings.playbackSpeed || 1.0);
      if (globalState.isMuted) {
        youtubePlayer.mute();
      } else {
        youtubePlayer.unMute();
      }
    } else {
      stopNativeAudioSync();
      nativeAudioBridge.stop().catch(() => {});
      youtubePlayer.pause();

      if (playSessionId !== currentPlaySessionId) return;

      if (audioEl.src !== playUrl) {
        audioEl.src = playUrl;
      }
      audioEl.volume = globalState.isMuted ? 0 : globalState.volume;
      audioEl.playbackRate = globalState.audioSettings.playbackSpeed || 1.0;

      if (initialSeekTime > 0) {
        const applySeek = () => {
          try {
            audioEl.currentTime = initialSeekTime;
          } catch (e) {
            // Handled
          }
        };
        if (audioEl.readyState >= 1) {
          applySeek();
        } else {
          audioEl.addEventListener('loadedmetadata', applySeek, { once: true });
          audioEl.addEventListener('canplay', applySeek, { once: true });
        }
      }
      
      const playedSuccessfully = await safePlayAudio(audioEl);
      if (playSessionId !== currentPlaySessionId) return;
      if (playedSuccessfully && crossfadeSec > 0) {
        audioEngine.fadeIn(Math.min(1.2, crossfadeSec));
      }
    }

    if (playSessionId !== currentPlaySessionId) return;

    mediaSessionManager.updateMetadata(track, true, globalState.duration || track.duration, initialSeekTime);
    await recordTrackPlayback(track);
  },

  togglePlayPause() {
    // Only cancel auto-skip when user is resuming playback
    if (!globalState.isPlaying) {
      cancelAutoSkip();
    }
    const curTrack = globalState.currentTrack;

    if (globalState.activePlaybackEngine === 'native-rust') {
      if (globalState.isPlaying) {
        nativeAudioBridge.pause();
        stopNativeAudioSync();
        updateState({ isPlaying: false });
        if (curTrack) {
          mediaSessionManager.updateMetadata(curTrack, false, globalState.duration, globalState.currentTime);
        }
      } else {
        nativeAudioBridge.resume();
        updateState({ isPlaying: true });
        if (curTrack) {
          startNativeAudioSync(curTrack);
          mediaSessionManager.updateMetadata(curTrack, true, globalState.duration, globalState.currentTime);
        }
      }
      return;
    }

    audioEngine.resume();

    let isYouTubeTrack = Boolean(curTrack) && globalState.activePlaybackEngine === 'youtube-iframe';

    if (isYouTubeTrack && curTrack) {
      const expectedYtId = curTrack.youtubeId || (curTrack.id.startsWith('yt_') ? curTrack.id.replace('yt_', '') : '');
      if (!expectedYtId || youtubePlayer.getLoadedVideoId() !== expectedYtId) {
        isYouTubeTrack = false;
        updateState({ activePlaybackEngine: 'html5' });
      }
    }

    if (isYouTubeTrack && curTrack) {
      if (globalState.isPlaying) {
        youtubePlayer.pause();
        updateState({ isPlaying: false });
      } else {
        youtubePlayer.play();
        updateState({ isPlaying: true });
      }
      return;
    }

    const audioEl = getGlobalAudioElement();
    if (!audioEl) return;
    youtubePlayer.pause();

    if (globalState.isPlaying) {
      cancelPendingPlayAttempts();
      audioEl.pause();
      updateState({ isPlaying: false });
    } else {
      if (!globalState.currentTrack && globalState.tracks.length > 0) {
        playerStoreActions.playTrack(globalState.tracks[0]);
      } else if (globalState.currentTrack) {
        const curTrack = globalState.currentTrack;
        const curTime = globalState.currentTime || 0;
        const targetSrc = curTrack.url;
        if (!audioEl.src || audioEl.src === '' || audioEl.src === 'about:blank' || (!audioEl.src.endsWith(targetSrc) && audioEl.src !== targetSrc && !audioEl.src.startsWith('blob:'))) {
          playerStoreActions.playTrack(curTrack, globalState.queue, curTime);
        } else {
          // If song was at the end or ended flag is set, rewind to 0 before playing
          if (audioEl.ended || (globalState.duration > 0 && curTime >= globalState.duration - 0.5)) {
            try {
              audioEl.currentTime = 0;
              updateState({ currentTime: 0 });
            } catch {}
          } else if (curTime > 0 && Math.abs(audioEl.currentTime - curTime) > 0.5) {
            try {
              audioEl.currentTime = curTime;
            } catch (e) {
              // Ignore seek error
            }
          }
          safePlayAudio(audioEl).then((success) => {
            if (!success) {
              playerStoreActions.playTrack(curTrack, globalState.queue, curTime);
            }
          });
        }
      }
    }
  },

  // Idempotent resume: only resumes if currently paused
  resumeIfPaused() {
    if (globalState.isPlaying) return;
    playerStoreActions.togglePlayPause();
  },

  // Idempotent pause: only pauses if currently playing
  pauseIfPlaying() {
    if (!globalState.isPlaying) return;
    playerStoreActions.togglePlayPause();
  },

  seekTo(timeInSec: number) {
    const curTrack = globalState.currentTrack;
    if (!Number.isFinite(timeInSec)) return;

    // Duration can be briefly unavailable while native playback starts or recovers.
    // Keep the requested position until a reliable upper bound is available.
    const knownDuration = [globalState.duration, curTrack?.duration].find(
      (duration): duration is number =>
        typeof duration === 'number' && Number.isFinite(duration) && duration > 0
    );
    const targetTime = Math.max(
      0,
      knownDuration ? Math.min(knownDuration, timeInSec) : timeInSec
    );

    if (globalState.activePlaybackEngine === 'native-rust') {
      const requestRevision = ++nativeSeekRevision;
      nativePendingSeekCount++;
      setCurrentTimeSilently(targetTime);
      updateState({
        currentTime: targetTime,
        activeLyricIndex: computeActiveLyricIndex(curTrack, targetTime),
      });
      mediaSessionManager.updatePosition(
        targetTime,
        knownDuration || 0,
        1.0,
        true
      );

      // Native seek now reports decoder errors. If it rejects the request, restore
      // the actual engine position instead of leaving the UI at a false timestamp.
      void nativeAudioBridge
        .seek(targetTime)
        .then(async (succeeded) => {
          if (succeeded || requestRevision !== nativeSeekRevision) return;
          const status = await nativeAudioBridge.getStatus();
          if (!status || requestRevision !== nativeSeekRevision) return;

          const actualTime = Number.isFinite(status.positionSecs)
            ? Math.max(0, status.positionSecs)
            : globalState.currentTime;
          setCurrentTimeSilently(actualTime);
          updateState({
            currentTime: actualTime,
            activeLyricIndex: computeActiveLyricIndex(globalState.currentTrack, actualTime),
          });
          mediaSessionManager.updatePosition(
            actualTime,
            status.durationSecs || knownDuration || 0,
            1.0,
            true
          );
        })
        .catch(silentCatch)
        .finally(() => {
          nativePendingSeekCount = Math.max(0, nativePendingSeekCount - 1);
        });
      return;
    }

    audioEngine.resume();

    let isYouTubeTrack = Boolean(curTrack) && globalState.activePlaybackEngine === 'youtube-iframe';

    if (isYouTubeTrack && curTrack) {
      const expectedYtId = curTrack.youtubeId || (curTrack.id.startsWith('yt_') ? curTrack.id.replace('yt_', '') : '');
      if (!expectedYtId || youtubePlayer.getLoadedVideoId() !== expectedYtId) {
        isYouTubeTrack = false;
        updateState({ activePlaybackEngine: 'html5' });
      }
    }

    if (isYouTubeTrack) {
      youtubePlayer.seekTo(targetTime);
      updateState({
        currentTime: targetTime,
        activeLyricIndex: computeActiveLyricIndex(curTrack, targetTime),
      });
      return;
    }

    const audioEl = getGlobalAudioElement();
    if (!audioEl) return;
    try {
      const mediaDuration = Number.isFinite(audioEl.duration) && audioEl.duration > 0.5
        ? audioEl.duration
        : knownDuration;
      const maxDuration = mediaDuration || Number.POSITIVE_INFINITY;
      const clampedTarget = Math.max(0, Math.min(maxDuration, timeInSec));

      if (isFinite(clampedTarget)) {
        audioEl.currentTime = clampedTarget;
        updateState({
          currentTime: clampedTarget,
          activeLyricIndex: computeActiveLyricIndex(curTrack, clampedTarget),
          isBuffering: false,
        });
        if (globalState.isPlaying && audioEl.paused) {
          safePlayAudio(audioEl);
        }
      }
    } catch {
      // Seek boundary ignored
    }
  },

  nextTrack(autoTriggered = false) {
    if (!autoTriggered) {
      cancelAutoSkip();
    }
    const { queue, currentTrack, repeatMode, audioSettings } = globalState;
    if (!currentTrack || queue.length === 0) return;

    if (autoTriggered && audioSettings.sleepTimerDuration === -1) {
      updateState((prev) => ({
        isPlaying: false,
        audioSettings: {
          ...prev.audioSettings,
          sleepTimerDuration: null,
          sleepTimerEndAt: null,
        },
      }));
      const audioEl = getGlobalAudioElement();
      audioEl?.pause();
      return;
    }

    if (repeatMode === 'one' && autoTriggered) {
      if (globalState.activePlaybackEngine === 'native-rust' && currentTrack.filePath) {
        updateState({
          currentTime: 0,
          activeLyricIndex: computeActiveLyricIndex(currentTrack, 0),
          isPlaying: true,
        });
        nativeAudioBridge
          .play(currentTrack.filePath, 0, globalState.isMuted ? 0 : globalState.volume)
          .then((started) => {
            if (started) startNativeAudioSync(currentTrack);
          })
          .catch(silentCatch);
      } else {
        playerStoreActions.seekTo(0);
        const audioEl = getGlobalAudioElement();
        if (audioEl) safePlayAudio(audioEl);
      }
      recordTrackPlayback(currentTrack, true).catch(silentCatch);
      return;
    }

    triggerHaptic(20);
    const currentIndex = queue.findIndex((t) => t.id === currentTrack.id);
    let nextIndex = currentIndex + 1;

    if (nextIndex >= queue.length) {
      if (repeatMode === 'all') {
        nextIndex = 0;
      } else if (globalState.isEndlessRadioEnabled) {
        const seedTrack = currentTrack;
        const queuedIds = new Set(queue.map((t) => t.id));
        const candidateTracks = globalState.tracks.filter((t) => !queuedIds.has(t.id));

        const scored = candidateTracks.map((cand) => {
          let score = 0;
          if (seedTrack.genre && cand.genre && cand.genre.toLowerCase().includes(seedTrack.genre.toLowerCase())) {
            score += 40;
          }
          if (seedTrack.mood && cand.mood) {
            const overlap = cand.mood.filter((m) => seedTrack.mood?.includes(m)).length;
            score += overlap * 25;
          }
          const seedEnergy = getTrackEnergyPercent(seedTrack);
          const candEnergy = getTrackEnergyPercent(cand);
          if (seedEnergy !== null && candEnergy !== null) {
            const diff = Math.abs(seedEnergy - candEnergy);
            if (diff < 25) score += 20;
          }
          if (seedTrack.bpm && cand.bpm) {
            const bpmDiff = Math.abs(seedTrack.bpm - cand.bpm);
            if (bpmDiff < 20) score += 15;
          }
          return { track: cand, score };
        });

        scored.sort((a, b) => b.score - a.score);
        const bestMatches = scored.filter((s) => s.score > 0).slice(0, 4).map((s) => s.track);
        const fallbackMatches = bestMatches.length > 0 ? bestMatches : candidateTracks.slice(0, 3);

        if (fallbackMatches.length > 0) {
          const newQueue = [...queue, ...fallbackMatches];
          updateState({ queue: newQueue });
          audioStorage.saveQueueState({
            queue: newQueue,
            currentTrackId: fallbackMatches[0].id,
            currentTime: 0,
          }).catch(silentCatch);

          notify.info('Endless Radio Mode', `Added ${fallbackMatches.length} similar tracks based on "${seedTrack.title}"`);
          playerStoreActions.playTrack(fallbackMatches[0]);
          return;
        }
      }

      if (repeatMode === 'off') {
        updateState({ isPlaying: false, currentTime: 0, isBuffering: false });
        const audioEl = getGlobalAudioElement();
        if (audioEl) {
          try {
            audioEl.pause();
            audioEl.currentTime = 0;
          } catch {}
        }
        return;
      }
      nextIndex = 0;
    }

    const nextTrackItem = queue[nextIndex];
    if (nextTrackItem) {
      playerStoreActions.playTrack(nextTrackItem);
    }
  },

  prevTrack() {
    cancelAutoSkip();
    const { queue, currentTrack, currentTime } = globalState;
    if (!currentTrack || queue.length === 0) return;

    if (currentTime > 3) {
      playerStoreActions.seekTo(0);
      return;
    }

    const currentIndex = queue.findIndex((t) => t.id === currentTrack.id);
    const prevIndex = (currentIndex - 1 + queue.length) % queue.length;
    const prevTrackItem = queue[prevIndex];
    if (prevTrackItem) {
      playerStoreActions.playTrack(prevTrackItem);
    }
  },

  setVolume(vol: number) {
    const audioEl = getGlobalAudioElement();
    const clamped = Math.max(0, Math.min(1, vol));
    const nextMuted = clamped === 0;
    if (audioEl) {
      audioEl.volume = clamped;
    }
    if (nextMuted) {
      youtubePlayer.mute();
    } else {
      youtubePlayer.unMute();
      youtubePlayer.setVolume(clamped);
    }
    audioEngine.setMasterVolume(clamped);
    nativeAudioBridge.setVolume(clamped).catch(() => {});
    writePersistedVolumeState(clamped, nextMuted);
    updateState({ volume: clamped, isMuted: nextMuted });
    void nativeAudioBridge.updateTrayState({ isMuted: nextMuted });
  },

  toggleMute() {
    const audioEl = getGlobalAudioElement();
    const nextMuted = !globalState.isMuted;
    const effectiveGain = nextMuted ? 0 : globalState.volume;
    if (audioEl) {
      audioEl.volume = effectiveGain;
    }
    if (nextMuted) {
      youtubePlayer.mute();
    } else {
      youtubePlayer.unMute();
      youtubePlayer.setVolume(globalState.volume);
    }
    audioEngine.setMasterVolume(effectiveGain);
    nativeAudioBridge.setVolume(effectiveGain).catch(() => {});
    writePersistedVolumeState(globalState.volume, nextMuted);
    updateState({ isMuted: nextMuted });
    void nativeAudioBridge.updateTrayState({ isMuted: nextMuted });
  },

  toggleShuffle() {
    playbackActions.setShuffle(!globalState.shuffle);
  },

  setShuffle(val: boolean) {
    updateState((prev) => {
      const nextShuffle = val;
      if (nextShuffle && prev.currentTrack) {
        const currentIdx = prev.queue.findIndex((t) => t.id === prev.currentTrack!.id);
        const played = prev.queue.slice(0, currentIdx >= 0 ? currentIdx + 1 : 0);
        const remaining = prev.queue.slice(currentIdx >= 0 ? currentIdx + 1 : 0);
        // Fisher-Yates shuffle on remaining queue tail
        for (let i = remaining.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
        }
        const shuffledQueue = [...played, ...remaining];
        audioStorage.saveQueueState({
          queue: shuffledQueue,
          currentTrackId: prev.currentTrack.id,
          currentTime: prev.currentTime,
        }).catch(silentCatch);
        return { shuffle: true, queue: shuffledQueue };
      }
      return { shuffle: nextShuffle };
    });
  },

  cycleRepeatMode() {
    const modes: Array<'off' | 'all' | 'one'> = ['off', 'all', 'one'];
    const curIdx = modes.indexOf(globalState.repeatMode);
    const next = modes[(curIdx + 1) % modes.length];
    updateState({ repeatMode: next });
  },

  cycleRepeat() {
    playbackActions.cycleRepeatMode();
  },

  clearPlaybackError() {
    updateState({ playbackError: null });
  },

  retryPlayback() {
    const track = globalState.currentTrack;
    if (track) {
      updateState({ playbackError: null });
      playerStoreActions.playTrack(track);
    }
  },

  setSleepTimer(durationSecs: number | null) {
    if (sleepTimerTimeoutId) {
      clearTimeout(sleepTimerTimeoutId);
      setSleepTimerTimeoutId(null);
    }

    if (durationSecs === null) {
      updateState((prev) => ({
        audioSettings: {
          ...prev.audioSettings,
          sleepTimerDuration: null,
          sleepTimerEndAt: null,
        },
      }));
      return;
    }

    if (durationSecs === -1) {
      updateState((prev) => ({
        audioSettings: {
          ...prev.audioSettings,
          sleepTimerDuration: -1,
          sleepTimerEndAt: null,
        },
      }));
      return;
    }

    const endAt = Date.now() + durationSecs * 1000;
    updateState((prev) => ({
      audioSettings: {
        ...prev.audioSettings,
        sleepTimerDuration: durationSecs,
        sleepTimerEndAt: endAt,
      },
    }));

    const timeout = setTimeout(() => {
      if (globalState.activePlaybackEngine === 'native-rust') {
        nativeAudioBridge.stop().catch(() => {});
        stopNativeAudioSync();
        updateState((prev) => ({
          isPlaying: false,
          audioSettings: {
            ...prev.audioSettings,
            sleepTimerDuration: null,
            sleepTimerEndAt: null,
          },
        }));
        return;
      }

      const audioEl = getGlobalAudioElement();
      if (audioEl) {
        let currentVol = globalState.volume;
        const fadeInterval = setInterval(() => {
          currentVol = Math.max(0, currentVol - 0.1);
          audioEl.volume = currentVol;
          if (currentVol <= 0.05) {
            clearInterval(fadeInterval);
            audioEl.pause();
            audioEl.volume = globalState.volume;
            updateState((prev) => ({
              isPlaying: false,
              audioSettings: {
                ...prev.audioSettings,
                sleepTimerDuration: null,
                sleepTimerEndAt: null,
              },
            }));
          }
        }, 80);
      }
    }, durationSecs * 1000);
    setSleepTimerTimeoutId(timeout);
  },

  async resumeLastLeftOff() {
    const session = globalState.lastLeftOffSession;
    if (!session || !session.track) return;

    if (session.activeTab && session.activeTab !== globalState.activeTab) {
      playerStoreActions.setActiveTab(session.activeTab);
    }

    await playerStoreActions.playTrack(session.track, globalState.queue, session.currentTime);

    updateState((prev) => ({
      lastLeftOffSession: prev.lastLeftOffSession ? { ...prev.lastLeftOffSession, dismissed: true } : null,
    }));

    notify.success(
      'Resumed Playback',
      `Continuing "${session.track.title}" from ${Math.floor(session.currentTime / 60)}:${Math.floor(session.currentTime % 60).toString().padStart(2, '0')}`
    );
  },

  dismissLastLeftOffBanner() {
    updateState((prev) => ({
      lastLeftOffSession: prev.lastLeftOffSession ? { ...prev.lastLeftOffSession, dismissed: true } : null,
    }));
  },
};
