// Playback & Stream Diagnostics Logger for Bajaate Raho!
// Records granular playback life-cycle events, demuxer errors, browser MEDIA_ERR codes,
// MIME type mismatches, and network failures with instant 1-click repair actions.

import { Track } from '@/types/audio';

export interface PlaybackLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'success';
  category: 'playback' | 'stream' | 'transcode' | 'cache' | 'network';
  trackTitle: string;
  trackArtist: string;
  trackId: string;
  trackFormat?: string;
  trackUrl?: string;
  browserErrorCode?: number;
  browserErrorName?: string;
  browserErrorMessage?: string;
  detectedCodec?: string;
  detectedContainer?: string;
  detectedMimeType?: string;
  fileSizeBytes?: number;
  message: string;
  technicalDetails?: string;
  recommendedAction?: string;
  canAutoFix?: boolean;
}

const STORAGE_KEY = 'bajaate_playback_diagnostic_logs_v1';
const MAX_LOGS = 100;

class PlaybackDiagnosticsManager {
  private logs: PlaybackLogEntry[] = [];
  private listeners: Set<(logs: PlaybackLogEntry[]) => void> = new Set();

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage() {
    if (typeof window === 'undefined') return;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        this.logs = JSON.parse(stored);
      }
    } catch {
      this.logs = [];
    }
  }

  private saveToStorage() {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.logs.slice(0, MAX_LOGS)));
    } catch {
      // Storage full or unavailable
    }
  }

  private notify() {
    const copy = [...this.logs];
    this.listeners.forEach((listener) => {
      try {
        listener(copy);
      } catch (e) {
        console.error('Diagnostics listener error:', e);
      }
    });
  }

  public subscribe(listener: (logs: PlaybackLogEntry[]) => void): () => void {
    this.listeners.add(listener);
    listener([...this.logs]);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getLogs(): PlaybackLogEntry[] {
    return [...this.logs];
  }

  public clearLogs() {
    this.logs = [];
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {}
    }
    this.notify();
  }

  /**
   * Translates HTMLMediaElement.error.code to descriptive browser error names.
   */
  public getMediaErrorDescription(code?: number): { name: string; explanation: string } {
    switch (code) {
      case 1: // MEDIA_ERR_ABORTED
        return {
          name: 'MEDIA_ERR_ABORTED',
          explanation: 'The audio fetching process was aborted by the user or navigation.',
        };
      case 2: // MEDIA_ERR_NETWORK
        return {
          name: 'MEDIA_ERR_NETWORK',
          explanation: 'A network error occurred while fetching the audio stream (CORS failure, connection lost, or DNS resolution failed).',
        };
      case 3: // MEDIA_ERR_DECODE
        return {
          name: 'MEDIA_ERR_DECODE',
          explanation: 'Browser audio demuxer failed to decode the audio stream. The stream may be corrupted, truncated, or formatted with non-standard sample parameters.',
        };
      case 4: // MEDIA_ERR_SRC_NOT_SUPPORTED
        return {
          name: 'MEDIA_ERR_SRC_NOT_SUPPORTED',
          explanation: 'The audio format, codec, or container is not supported by this browser (e.g. Apple ALAC in .m4a, AIFF, or WMA in Chromium).',
        };
      default:
        return {
          name: 'UNKNOWN_MEDIA_ERROR',
          explanation: 'An unrecognized playback error was triggered by the HTML5 audio element.',
        };
    }
  }

  /**
   * Log an event with full contextual metadata and auto-diagnosis
   */
  public log(entry: Omit<PlaybackLogEntry, 'id' | 'timestamp'>) {
    const fullEntry: PlaybackLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };

    this.logs = [fullEntry, ...this.logs.slice(0, MAX_LOGS - 1)];
    this.saveToStorage();
    this.notify();

    // Also output to console in formatted structure
    const prefix = `[AudioDiagnostics:${fullEntry.level.toUpperCase()}]`;
    if (fullEntry.level === 'error') {
      console.error(prefix, fullEntry.trackTitle, fullEntry.message, fullEntry);
    } else if (fullEntry.level === 'warn') {
      console.warn(prefix, fullEntry.trackTitle, fullEntry.message, fullEntry);
    } else {
      console.info(prefix, fullEntry.trackTitle, fullEntry.message);
    }
  }

  /**
   * Specialized helper to record an HTMLMediaElement playback error with root cause deduction.
   */
  public logAudioElementError(
    audioEl: HTMLAudioElement,
    track?: Track | null,
    extraContext?: string
  ) {
    const mediaError = audioEl.error;
    const errorCode = mediaError?.code;
    const errorMsg = mediaError?.message || '';
    const errMeta = this.getMediaErrorDescription(errorCode);

    const title = track?.title || 'Unknown Track';
    const artist = track?.artist || 'Unknown Artist';
    const trackId = track?.id || 'unknown';
    const currentSrc = audioEl.src || track?.url || '';

    let diagnosis = errMeta.explanation;
    let recommendation = 'Check the source file and playback engine. Try Audio Repair where available; recovery is not guaranteed.';
    const canAutoFix = Boolean(track && track.source !== 'youtube');
    const fmt = (track?.format as string)?.toLowerCase() || '';
    if (fmt === 'm4a' || /\.m4a(?:[?#]|$)/i.test(currentSrc)) {
      diagnosis += ' M4A is a container and can hold AAC, ALAC, or other audio. The extension alone does not identify the codec.';
    } else if (fmt === 'alac' || fmt === 'aiff' || fmt === 'aif' || fmt === 'wma') {
      diagnosis += ' Browser support for this format varies; native desktop playback uses different codecs.';
    }
    if (currentSrc.startsWith('http://') && typeof window !== 'undefined' && window.location.protocol === 'https:') {
      diagnosis += ' An insecure HTTP source on an HTTPS page may be blocked as mixed content.';
      recommendation = 'Use an HTTPS audio source or check the source connection.';
    } else if (errorCode === 2) {
      recommendation = 'Check the connection, source URL, permissions, and server response. This error alone does not identify a CORS failure.';
    } else if (errorCode === 1) {
      recommendation = 'Retry playback if the interruption was unexpected.';
    }
    if (track?.filePath) {
      recommendation += ' For a linked desktop file, Convert to FLAC creates a separate file, keeps the original, and uses additional disk space.';
    }

    this.log({
      level: 'error',
      category: 'playback',
      trackTitle: title,
      trackArtist: artist,
      trackId: trackId,
      trackFormat: track?.format,
      trackUrl: currentSrc,
      browserErrorCode: errorCode,
      browserErrorName: errMeta.name,
      browserErrorMessage: errorMsg || errMeta.explanation,
      message: `Playback failed for "${title}": ${errMeta.name}`,
      technicalDetails: `Diagnosis: ${diagnosis}\nCode: ${errorCode || 'N/A'} (${errMeta.name})\nSource URL: ${currentSrc}\nBrowser Message: ${errorMsg || 'None provided'}\n${extraContext ? `Context: ${extraContext}` : ''}`,
      recommendedAction: recommendation,
      canAutoFix,
    });
  }

  /**
   * Export all diagnostics as a downloadable JSON report
   */
  public exportReport(): string {
    const report = {
      app: 'Bajaate Raho! Audio Engine',
      generatedAt: new Date().toISOString(),
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Server',
      screenResolution: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'N/A',
      audioContextSupported: typeof window !== 'undefined' && Boolean(window.AudioContext || (window as any).webkitAudioContext),
      totalLogs: this.logs.length,
      logs: this.logs,
    };
    return JSON.stringify(report, null, 2);
  }
}

export const playbackDiagnostics = new PlaybackDiagnosticsManager();
