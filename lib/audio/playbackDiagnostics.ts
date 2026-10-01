// Playback & Stream Diagnostics Logger for Bajaate Raho!
// Records granular playback life-cycle events, demuxer errors, browser MEDIA_ERR codes,
// MIME type mismatches, and network failures with instant 1-click repair actions.

import { Track } from '@/types/audio';
import { detectAudioContainerAndMime } from './mediaInspector';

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
    let recommendation = 'Click "Auto-Fix (Transcode)" in Settings or Media Inspector to convert to 100% playable 320kbps MP3.';
    let canAutoFix = true;

    // Deep analysis based on track format and src
    const fmt = (track?.format as string)?.toLowerCase() || '';
    if (fmt === 'm4a' || fmt === 'alac' || currentSrc.includes('.m4a')) {
      diagnosis = 'Apple ALAC (Apple Lossless) or non-AAC M4A container detected. Chromium and WebKit do not support ALAC natively in <audio> elements.';
      recommendation = 'Transcode ALAC to standard 320kbps MP3 using the built-in FFmpeg transcode engine.';
    } else if (fmt === 'aiff' || fmt === 'aif') {
      diagnosis = 'AIFF audio format is unsupported by Chromium browsers without transcoding.';
      recommendation = 'Transcode AIFF to PCM WAV or MP3 via built-in Transcode API.';
    } else if (fmt === 'wma') {
      diagnosis = 'Windows Media Audio (WMA) proprietary codec is unsupported in web browsers.';
      recommendation = 'Convert to MP3 via server-side FFmpeg transcoder.';
    } else if (currentSrc.startsWith('http://') && typeof window !== 'undefined' && window.location.protocol === 'https:') {
      diagnosis = 'Mixed Content Blocked: Browser refused to load insecure HTTP audio on HTTPS origin.';
      recommendation = 'Stream audio through the server-side stream proxy (/api/stream?url=...).';
    } else if (errorCode === 2) {
      diagnosis = 'Network / CORS Error: The remote server refused connection or did not send CORS headers.';
      recommendation = 'Use Server Stream Proxy (/api/stream?url=...) to bypass CORS restrictions.';
    } else if (errorCode === 3) {
      diagnosis = 'Decoder Error: The audio bitstream has corrupted frame headers or a non-standard bit depth (e.g. 32-bit float WAV).';
      recommendation = 'Re-encode headers and PCM samples into standardized 16-bit 44.1kHz audio.';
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
      technicalDetails: `Code: ${errorCode || 'N/A'} (${errMeta.name})\nSource URL: ${currentSrc}\nBrowser Message: ${errorMsg || 'None provided'}\n${extraContext ? `Context: ${extraContext}` : ''}`,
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
