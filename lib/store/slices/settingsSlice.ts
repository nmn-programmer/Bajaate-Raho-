import { AudioEngineSettings, CustomizationSettings } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { audioEngine, DEFAULT_EQ_PRESETS } from '@/lib/audio/audioEngine';
import { nativeAudioBridge } from '@/lib/native/nativeAudioBridge';
import { youtubePlayer } from '@/lib/audio/youtubePlayer';
import { mediaSessionManager } from '@/lib/audio/mediaSession';
import { notify } from '@/lib/toast';
import { DEFAULT_THEME_COLORS } from '@/lib/audio/themeStorage';
import {
  INITIAL_TRACKS,
  INITIAL_REMOTE_DRIVES,
  INITIAL_API_KEY_CONFIG,
  INITIAL_PLAYLISTS,
} from '@/lib/data/initialCatalog';
import {
  globalState,
  updateState,
  silentCatch,
  getGlobalAudioElement,
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_CUSTOMIZATION,
  setActiveBlobUrlRef,
  sleepTimerTimeoutId,
  setSleepTimerTimeoutId,
  ensureSystemFavoritesPlaylist,
} from '../core';

export const settingsActions = {
  setEqualizerPreset(presetId: string) {
    let preset = DEFAULT_EQ_PRESETS.find((p) => p.id === presetId);
    if (!preset && globalState.audioSettings.customEqPresets) {
      preset = globalState.audioSettings.customEqPresets.find((p) => p.id === presetId);
    }
    if (!preset) return;
    audioEngine.setEqGains(preset.gains);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      equalizerPreset: presetId,
      equalizerGains: [...preset.gains],
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
    nativeAudioBridge.syncDspConfigFromSettings(nextSettings);
  },

  setEqualizerBandGain(bandIdx: number, gainDb: number) {
    const newGains = [...globalState.audioSettings.equalizerGains];
    newGains[bandIdx] = gainDb;
    audioEngine.setEqGains(newGains);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      equalizerPreset: 'custom',
      equalizerGains: newGains,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
    nativeAudioBridge.syncDspConfigFromSettings(nextSettings);
  },

  setBassBoost(boostDb: number) {
    const val = Math.max(0, Math.min(12, boostDb));
    audioEngine.setBassBoost(val);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      bassBoostDb: val,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
    nativeAudioBridge.syncDspConfigFromSettings(nextSettings);
  },

  saveCustomEqPreset(name: string, gains: number[]) {
    const id = `custom_${Date.now()}`;
    const newPreset = {
      id,
      name: name.trim() || 'My Custom EQ',
      gains: [...gains],
    };
    const existing = globalState.audioSettings.customEqPresets || [];
    const nextCustom = [...existing, newPreset];
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      equalizerPreset: id,
      equalizerGains: [...gains],
      customEqPresets: nextCustom,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
    nativeAudioBridge.syncDspConfigFromSettings(nextSettings);
    notify.success('Custom EQ Preset Saved', newPreset.name);
    return id;
  },

  deleteCustomEqPreset(presetId: string) {
    const existing = globalState.audioSettings.customEqPresets || [];
    const nextCustom = existing.filter((p) => p.id !== presetId);
    let nextPreset = globalState.audioSettings.equalizerPreset;
    let nextGains = globalState.audioSettings.equalizerGains;
    if (nextPreset === presetId) {
      nextPreset = 'flat';
      const flat = DEFAULT_EQ_PRESETS.find((p) => p.id === 'flat');
      if (flat) {
        nextGains = [...flat.gains];
        audioEngine.setEqGains(flat.gains);
      }
    }
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      equalizerPreset: nextPreset,
      equalizerGains: nextGains,
      customEqPresets: nextCustom,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
    nativeAudioBridge.syncDspConfigFromSettings(nextSettings);
    notify.info('Preset Removed');
  },

  toggleEqualizer(enabled: boolean) {
    audioEngine.setEqEnabled(enabled);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      equalizerEnabled: enabled,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
    nativeAudioBridge.syncDspConfigFromSettings(nextSettings);
  },

  toggleVolumeNormalization(enabled: boolean) {
    audioEngine.setVolumeNormalization(enabled, globalState.audioSettings.targetLUFS);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      volumeNormalization: enabled,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
    nativeAudioBridge.syncDspConfigFromSettings(nextSettings);
  },

  toggleKaraoke(enabled: boolean) {
    audioEngine.setKaraokeEnabled(enabled);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      karaokeVocalSuppressor: enabled,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
    nativeAudioBridge.syncDspConfigFromSettings(nextSettings);
  },

  setAudioSettings(partial: Partial<AudioEngineSettings>) {
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      ...partial,
    };
    if (partial.smartPreBufferEnabled !== undefined) {
      nextSettings.smartPreBufferEnabled = Boolean(partial.smartPreBufferEnabled);
    }
    if (partial.smartPreBufferSeconds !== undefined) {
      const requestedSeconds = Number(partial.smartPreBufferSeconds);
      nextSettings.smartPreBufferSeconds = Number.isFinite(requestedSeconds)
        ? Math.round(Math.max(3, Math.min(60, requestedSeconds)))
        : 10;
    }
    if (partial.volumeNormalization !== undefined || partial.targetLUFS !== undefined) {
      audioEngine.setVolumeNormalization(nextSettings.volumeNormalization, nextSettings.targetLUFS);
    }
    if (partial.karaokeVocalSuppressor !== undefined) {
      audioEngine.setKaraokeEnabled(nextSettings.karaokeVocalSuppressor);
    }
    if (partial.equalizerEnabled !== undefined) {
      audioEngine.setEqEnabled(nextSettings.equalizerEnabled);
    }
    if (partial.equalizerGains) {
      audioEngine.setEqGains(nextSettings.equalizerGains);
    }
    if (partial.bassBoostDb !== undefined) {
      audioEngine.setBassBoost(nextSettings.bassBoostDb || 0);
    }
    if (
      partial.closeToTray !== undefined ||
      partial.pauseOnOutputDisconnect !== undefined ||
      partial.audioOutputDeviceId !== undefined
    ) {
      nativeAudioBridge.syncPlaybackBehaviorConfig({
        closeToTray: nextSettings.closeToTray,
        pauseOnOutputDisconnect: nextSettings.pauseOnOutputDisconnect,
        audioOutputDeviceId: nextSettings.audioOutputDeviceId,
      }).catch(() => {});
    }
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
    if (
      partial.volumeNormalization !== undefined ||
      partial.targetLUFS !== undefined ||
      partial.karaokeVocalSuppressor !== undefined ||
      partial.equalizerEnabled !== undefined ||
      partial.equalizerGains !== undefined ||
      partial.bassBoostDb !== undefined ||
      partial.playbackSpeed !== undefined
    ) {
      nativeAudioBridge.syncDspConfigFromSettings(nextSettings);
    }
  },

  async setAudioOutputDevice(deviceId: string) {
    const normalized = !deviceId || deviceId === 'system-default' ? 'system-default' : deviceId;
    const [webApplied, nativeApplied] = await Promise.all([
      audioEngine.setOutputDevice(normalized),
      nativeAudioBridge.setOutputDevice(normalized),
    ]);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      audioOutputDeviceId: normalized,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
    nativeAudioBridge.syncPlaybackBehaviorConfig({
      closeToTray: nextSettings.closeToTray,
      pauseOnOutputDisconnect: nextSettings.pauseOnOutputDisconnect,
      audioOutputDeviceId: normalized,
    }).catch(() => {});
    return webApplied || nativeApplied || normalized === 'system-default';
  },

  setVisualizerMode(mode: 'bars' | 'wave' | 'circle' | 'spectrum') {
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      visualizerMode: mode,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
  },

  setPlaybackSpeed(speed: number) {
    const audioEl = getGlobalAudioElement();
    if (audioEl) {
      audioEl.playbackRate = speed;
    }
    youtubePlayer.setPlaybackRate(speed);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      playbackSpeed: speed,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
    nativeAudioBridge.syncDspConfigFromSettings(nextSettings);
  },

  setCustomization(partial: Partial<CustomizationSettings>) {
    const syncedPatch: Partial<CustomizationSettings> = { ...partial };
    if (typeof partial.lowPowerMode === 'boolean') {
      syncedPatch.powerSaverMode = partial.lowPowerMode;
      syncedPatch.batterySaverPreset = partial.lowPowerMode;
    } else if (typeof partial.powerSaverMode === 'boolean') {
      syncedPatch.lowPowerMode = partial.powerSaverMode;
      syncedPatch.batterySaverPreset = partial.powerSaverMode;
    }

    const nextCustomization: CustomizationSettings = {
      ...globalState.customization,
      ...syncedPatch,
    };
    updateState({ customization: nextCustomization });
    audioStorage.saveCustomizationSettings(nextCustomization).catch(silentCatch);

    if (nextCustomization.scrubberStyle && typeof window !== 'undefined') {
      try {
        localStorage.setItem('bajaate_scrubber_mode', nextCustomization.scrubberStyle);
      } catch {}
    }

    // Apply data-theme and data-color-mode immediately to DOM
    if (typeof document !== 'undefined') {
      if (nextCustomization.theme) {
        document.documentElement.setAttribute('data-theme', nextCustomization.theme);
      }
      if (nextCustomization.colorMode) {
        document.documentElement.setAttribute('data-color-mode', nextCustomization.colorMode);
        if (nextCustomization.colorMode === 'light') {
          document.documentElement.classList.remove('dark');
          document.documentElement.classList.add('light');
        } else {
          document.documentElement.classList.remove('light');
          document.documentElement.classList.add('dark');
        }
      }
    }
  },

  /**
   * Total Factory Wipe & Site Data Reset:
   * Completely purges all client-side browser storage (IndexedDB, offline audio blobs,
   * localStorage, sessionStorage, CacheStorage, API keys, custom playlists, EQ settings,
   * theme settings) without touching files on the user's hard drive. Restores app to
   * pristine out-of-the-box defaults.
   */
  async factoryResetAllSiteData(onProgress?: (step: string, percent: number) => void): Promise<void> {
    try {
      onProgress?.('Halting active playback and audio engine...', 15);

      // 1. Stop audio playback & cancel any active streams or timers
      if (sleepTimerTimeoutId) {
        clearTimeout(sleepTimerTimeoutId);
        setSleepTimerTimeoutId(null);
      }

      try {
        const audioEl = getGlobalAudioElement();
        if (audioEl) {
          audioEl.pause();
          audioEl.removeAttribute('src');
          audioEl.load();
        }
      } catch {}

      try {
        youtubePlayer.stop();
      } catch {}

      try {
        audioEngine.reset();
      } catch {}

      try {
        mediaSessionManager.updateMetadata(null, false);
      } catch {}

      setActiveBlobUrlRef(null);

      onProgress?.('Wiping IndexedDB database & offline audio vault...', 40);

      // 2. Wipe IndexedDB database completely
      await audioStorage.wipeEntireDatabase();

      onProgress?.('Clearing browser local & session storage...', 65);

      // 3. Clear LocalStorage and SessionStorage
      if (typeof window !== 'undefined') {
        try {
          localStorage.clear();
        } catch {}
        try {
          sessionStorage.clear();
        } catch {}
      }

      onProgress?.('Purging Service Worker caches & application state...', 80);

      // 4. Purge Service Worker cache storage if available
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const cacheKeys = await window.caches.keys();
          await Promise.all(cacheKeys.map((k) => window.caches.delete(k)));
        } catch {}
      }

      // 5. Reset DOM theme attributes
      if (typeof document !== 'undefined') {
        try {
          document.documentElement.setAttribute('data-theme', 'default');
          document.documentElement.setAttribute('data-color-mode', 'dark');
          document.documentElement.classList.remove('light');
          document.documentElement.classList.add('dark');
        } catch {}
      }

      onProgress?.('Restoring pristine factory catalog & settings...', 95);

      // 6. Reset in-memory state to pristine factory defaults
      const initialFavoritesPlaylist = ensureSystemFavoritesPlaylist(INITIAL_PLAYLISTS, INITIAL_TRACKS);

      updateState({
        tracks: INITIAL_TRACKS,
        queue: INITIAL_TRACKS,
        history: [],
        currentTrack: null,
        isPlaying: false,
        isBuffering: false,
        currentTime: 0,
        duration: 0,
        volume: 1.0,
        isMuted: false,
        shuffle: false,
        repeatMode: 'all',
        activeTab: 'home',
        selectedArtistName: null,
        artistViewState: {
          viewMode: 'grid',
          sortBy: 'trackCount',
          filterGenre: 'ALL',
          searchQuery: '',
        },
        isFullPlayerOpen: false,
        isCompactMode: false,
        isBackgroundMode: false,
        isLyricsOpen: false,
        isEqualizerModalOpen: false,
        isYouTubeImportModalOpen: false,
        isAddToPlaylistModalOpen: false,
        addToPlaylistTarget: null,
        isSongAssistantModalOpen: false,
        songAssistantTargetTrack: null,
        isLeftSidebarCollapsed: true,
        isRightPanelOpen: false,
        rightPanelTab: 'now_playing',
        activeLyricIndex: 0,
        dynamicColors: DEFAULT_THEME_COLORS,
        audioSettings: DEFAULT_AUDIO_SETTINGS,
        customization: DEFAULT_CUSTOMIZATION,
        apiKeyConfig: INITIAL_API_KEY_CONFIG,
        remoteDrives: INITIAL_REMOTE_DRIVES,
        localFolders: [],
        playlists: initialFavoritesPlaylist,
        failoverLogs: [],
        cachedOfflineTrackIds: [],
        searchQuery: '',
        selectedTaggingTrackIds: [],
        libraryViewState: {
          viewMode: 'list',
          sortBy: 'default',
          sortDirection: 'asc',
          activeShelf: 'all',
          scrollOffset: 0,
        },
        playlistViewSorts: {},
        aiMagicViewState: {
          magicMode: 'sharded_playlist',
          vibeQuery: '',
          vibeResults: [],
          vibeExplanation: '',
        },
        isAiProcessing: false,
        aiStatusMessage: '',
        isAiTaskModalOpen: false,
        aiTask: null,
        aiTaskHistory: [],
        isEndlessRadioEnabled: true,
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
        isStorageLoaded: true,
        activePlaybackEngine: 'html5',
        playbackError: null,
        lastLeftOffSession: null,
      });

      // 7. Seed fresh IndexedDB with initial factory defaults so subsequent reloads are immediately initialized
      try {
        await audioStorage.saveTracks(INITIAL_TRACKS);
        await audioStorage.savePlaylists(initialFavoritesPlaylist);
        await audioStorage.saveRemoteDrives(INITIAL_REMOTE_DRIVES);
        await audioStorage.saveApiKeyConfig(INITIAL_API_KEY_CONFIG);
        await audioStorage.saveAudioSettings(DEFAULT_AUDIO_SETTINGS);
        await audioStorage.saveCustomizationSettings(DEFAULT_CUSTOMIZATION);
        await audioStorage.setStorageInitialized();
      } catch (saveErr) {
        console.warn('Post-reset seeding warning (non-fatal):', saveErr);
      }

      onProgress?.('Complete! App reset to brand new state.', 100);
      notify.success('Factory Reset Complete', 'All site data erased. The app is fresh and newly installed.');
    } catch (err: any) {
      console.error('Factory reset error:', err);
      notify.error('Reset Failed', err?.message || 'Could not complete factory reset.');
      throw err;
    }
  },

  async reloadAppStateFromStorage() {
    try {
      const dbState = await audioStorage.getInitialAppState();
      updateState((prev) => ({
        tracks: dbState.tracks.length > 0 ? dbState.tracks : prev.tracks,
        playlists: dbState.playlists.length > 0 ? dbState.playlists : prev.playlists,
        remoteDrives: dbState.remoteDrives || prev.remoteDrives,
        audioSettings: dbState.audioSettings || prev.audioSettings,
        customization: dbState.customizationSettings || prev.customization,
        apiKeyConfig: dbState.apiKeyConfig || prev.apiKeyConfig,
        localFolders: dbState.localFolders || prev.localFolders,
        cachedOfflineTrackIds: dbState.cachedTrackIds || prev.cachedOfflineTrackIds,
      }));
    } catch (err) {
      console.warn('Failed to reload state from storage:', err);
    }
  },
};

