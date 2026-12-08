/**
 * Decoupled Native Rust Audio Core Bridge
 *
 * Communicates with the native Rust Rodio / Symphonia / WASAPI audio engine
 * in the Tauri desktop app, delivering native Windows Media Player resource efficiency
 * (~1.2% RAM, <0.1% CPU) plus OS audio device routing and tray lifecycle config.
 */

import { isTauri } from '@/lib/native/desktopBridge';

export interface NativeAudioStatus {
  isActive: boolean;
  isPlaying: boolean;
  isPaused: boolean;
  positionSecs: number;
  durationSecs?: number | null;
  isEnded?: boolean;
  currentFile: string | null;
  volume: number;
  decodeStalledPrematurely?: boolean;
  lastDecodeError?: string | null;
  activeDeviceName?: string | null;
  sampleRate?: number | null;
}

export interface AudioOutputDeviceInfo {
  id: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  sampleRate?: number | null;
}

export interface NativeAudioEndedPayload {
  filePath?: string | null;
  positionSecs: number;
  durationSecs?: number | null;
  decodeStalledPrematurely: boolean;
  lastDecodeError?: string | null;
  wasPremature: boolean;
}

export interface NativeDeviceChangedPayload {
  deviceId: string;
  deviceName?: string | null;
  sampleRate?: number | null;
  reconnected?: boolean;
}

export interface OsMediaStatePayload {
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  coverUrl?: string | null;
  durationSecs?: number | null;
  positionSecs?: number | null;
  playbackState: 'playing' | 'paused' | 'none';
}

export const nativeAudioBridge = {
  isAvailable(): boolean {
    return isTauri();
  },

  async play(filePath: string, startSecs: number = 0, volume: number = 1.0): Promise<boolean> {
    if (!isTauri()) return false;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      let targetPath = filePath;
      try {
        const resolved = await invoke<string>('resolve_audio_path', { filePath });
        if (resolved) targetPath = resolved;
      } catch {}

      await invoke('native_audio_play', {
        filePath: targetPath,
        startSecs,
        volume,
      });
      return true;
    } catch (err) {
      console.warn('[NativeAudio] play error:', err);
      return false;
    }
  },

  async pause(): Promise<boolean> {
    if (!isTauri()) return false;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('native_audio_pause');
      return true;
    } catch (err) {
      console.warn('[NativeAudio] pause error:', err);
      return false;
    }
  },

  async resume(): Promise<boolean> {
    if (!isTauri()) return false;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('native_audio_resume');
      return true;
    } catch (err) {
      console.warn('[NativeAudio] resume error:', err);
      return false;
    }
  },

  async seek(positionSecs: number): Promise<boolean> {
    if (!isTauri()) return false;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('native_audio_seek', { positionSecs });
      return true;
    } catch (err) {
      console.warn('[NativeAudio] seek error:', err);
      return false;
    }
  },

  async setVolume(volume: number): Promise<boolean> {
    if (!isTauri()) return false;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('native_audio_set_volume', { volume: Math.max(0, Math.min(1, volume)) });
      return true;
    } catch (err) {
      console.warn('[NativeAudio] setVolume error:', err);
      return false;
    }
  },

  async stop(): Promise<boolean> {
    if (!isTauri()) return false;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('native_audio_stop');
      return true;
    } catch (err) {
      console.warn('[NativeAudio] stop error:', err);
      return false;
    }
  },

  async getStatus(): Promise<NativeAudioStatus | null> {
    if (!isTauri()) return null;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const status = await invoke<NativeAudioStatus>('native_audio_get_status');
      return status;
    } catch {
      return null;
    }
  },

  async listOutputDevices(): Promise<AudioOutputDeviceInfo[]> {
    if (!isTauri()) return [];
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const devices = await invoke<AudioOutputDeviceInfo[]>('list_audio_output_devices');
      return Array.isArray(devices) ? devices : [];
    } catch (err) {
      console.warn('[NativeAudio] listOutputDevices error:', err);
      return [];
    }
  },

  async setOutputDevice(deviceId: string): Promise<boolean> {
    if (!isTauri()) return false;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('set_audio_output_device', { deviceId: deviceId || 'system-default' });
      return true;
    } catch (err) {
      console.warn('[NativeAudio] setOutputDevice error:', err);
      return false;
    }
  },

  async syncPlaybackBehaviorConfig(config: {
    closeToTray?: boolean;
    pauseOnOutputDisconnect?: boolean;
    audioOutputDeviceId?: string;
  }): Promise<void> {
    if (!isTauri()) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('set_playback_behavior_config', { config });
    } catch (err) {
      console.warn('[NativeAudio] syncPlaybackBehaviorConfig error:', err);
    }
  },

  async updateOsMediaState(payload: OsMediaStatePayload): Promise<void> {
    if (!isTauri()) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('native_media_update_state', { payload });
    } catch {
      // Non-fatal if OS media session daemon is unavailable
    }
  },

  async trimMemory(): Promise<void> {
    if (!isTauri()) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('trim_memory');
    } catch {
      // Non-fatal working set trim
    }
  },

  async resolveAudioPath(filePath: string): Promise<string> {
    if (!isTauri()) return filePath;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const resolved = await invoke<string>('resolve_audio_path', { filePath });
      return resolved || filePath;
    } catch {
      return filePath;
    }
  },
};
