import { AudioEngineSettings, CustomizationSettings } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { audioEngine, DEFAULT_EQ_PRESETS } from '@/lib/audio/audioEngine';
import { youtubePlayer } from '@/lib/audio/youtubePlayer';
import { getFixedThemeColors, extractArtworkColors, applyThemeVariablesToDocument } from '@/lib/audio/colorExtractor';
import { globalState, updateState, silentCatch, getGlobalAudioElement } from '../core';

export const settingsActions = {
  setEqualizerPreset(presetId: string) {
    const preset = DEFAULT_EQ_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    audioEngine.setEqGains(preset.gains);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      equalizerPreset: presetId,
      equalizerGains: [...preset.gains],
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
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
  },

  toggleEqualizer(enabled: boolean) {
    audioEngine.setEqEnabled(enabled);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      equalizerEnabled: enabled,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
  },

  toggleVolumeNormalization(enabled: boolean) {
    audioEngine.setVolumeNormalization(enabled, globalState.audioSettings.targetLUFS);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      volumeNormalization: enabled,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
  },

  toggleKaraoke(enabled: boolean) {
    audioEngine.setKaraokeEnabled(enabled);
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      karaokeVocalSuppressor: enabled,
    };
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
  },

  setAudioSettings(partial: Partial<AudioEngineSettings>) {
    const nextSettings: AudioEngineSettings = {
      ...globalState.audioSettings,
      ...partial,
    };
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
    updateState({ audioSettings: nextSettings });
    audioStorage.saveAudioSettings(nextSettings).catch(silentCatch);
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
  },

  setCustomization(partial: Partial<CustomizationSettings>) {
    const nextCustomization: CustomizationSettings = {
      ...globalState.customization,
      ...partial,
    };
    updateState({ customization: nextCustomization });
    audioStorage.saveCustomizationSettings(nextCustomization).catch(silentCatch);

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

    // Synchronize fixed theme palette vs adaptive atmosphere colors
    if (partial.theme !== undefined) {
      if (partial.theme === 'adaptive_atmosphere') {
        const cover = globalState.currentTrack?.coverArt;
        if (cover) {
          extractArtworkColors(cover)
            .then((dynColors) => {
              updateState({ dynamicColors: dynColors });
              applyThemeVariablesToDocument(dynColors);
            })
            .catch(silentCatch);
        }
      } else {
        const fixedPalette = getFixedThemeColors(partial.theme);
        updateState({ dynamicColors: fixedPalette });
        applyThemeVariablesToDocument(fixedPalette);
      }
    }
  },
};
