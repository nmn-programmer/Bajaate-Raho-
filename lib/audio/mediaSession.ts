/*
 * Provide media session logic for audio playback and processing.
 * Keep this audio playback and processing behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/debug/mediaTrace.ts`.
 */

import { Track } from '@/types/audio';
import { logMediaTrace } from '@/lib/debug/mediaTrace';
import { isTauri } from '@/lib/native/desktopBridge';
import { nativeAudioBridge } from '@/lib/native/nativeAudioBridge';

export interface MediaSessionCallbacks {
  onPlay: () => void;
  onPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeekTo: (time: number) => void;
  onSeekBackward?: (offset?: number) => void;
  onSeekForward?: (offset?: number) => void;
  onStop?: () => void;
  onPlayPause?: () => void;
}

class MediaSessionManager {
  private isSupported = typeof window !== 'undefined' && 'mediaSession' in navigator;
  private currentTrackId: string | null = null;
  private currentTrack: Track | null = null;
  private lastIsPlaying: boolean = false;
  private lastNativePosSyncAt: number = 0;

  private resolveSafeCoverUrl(track: Track | null): string {
    if (!track) return '';
    let resolvedCover = '';
    if (track.coverArt) {
      if (
        track.coverArt.startsWith('http://') ||
        track.coverArt.startsWith('https://') ||
        track.coverArt.startsWith('data:image/') ||
        track.coverArt.startsWith('blob:') ||
        track.coverArt.startsWith('asset://')
      ) {
        resolvedCover = track.coverArt;
      } else if (track.coverArt.startsWith('/') && typeof window !== 'undefined') {
        resolvedCover = `${window.location.origin}${track.coverArt}`;
      }
    }
    if (!resolvedCover && typeof window !== 'undefined') {
      resolvedCover = `${window.location.origin}/app-icon.png`;
    }
    return resolvedCover;
  }

  private resolveNativeOsCoverUrl(track: Track | null): string | null {
    if (!track?.coverArt) return null;
    if (
      track.coverArt.startsWith('http://') ||
      track.coverArt.startsWith('https://') ||
      track.coverArt.startsWith('file://')
    ) {
      return track.coverArt;
    }
    return null;
  }

  public setupHandlers(callbacks: MediaSessionCallbacks) {
    if (!this.isSupported) return;

    try {
      navigator.mediaSession.setActionHandler('play', () => {
        logMediaTrace('MediaSession:play', { timestamp: Date.now() });
        callbacks.onPlay();
      });

      navigator.mediaSession.setActionHandler('pause', () => {
        logMediaTrace('MediaSession:pause', { timestamp: Date.now() });
        callbacks.onPause();
      });

      navigator.mediaSession.setActionHandler('previoustrack', () => {
        logMediaTrace('MediaSession:previoustrack', { timestamp: Date.now() });
        callbacks.onPrev();
      });

      navigator.mediaSession.setActionHandler('nexttrack', () => {
        logMediaTrace('MediaSession:nexttrack', { timestamp: Date.now() });
        callbacks.onNext();
      });

      navigator.mediaSession.setActionHandler('seekto', (details) => {
        logMediaTrace('MediaSession:seekto', { seekTime: details.seekTime });
        if (details.seekTime !== undefined && details.seekTime !== null) {
          callbacks.onSeekTo(details.seekTime);
        }
      });

      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const offset = details.seekOffset || 10;
        logMediaTrace('MediaSession:seekbackward', { offset });
        if (callbacks.onSeekBackward) {
          callbacks.onSeekBackward(offset);
        }
      });

      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const offset = details.seekOffset || 10;
        logMediaTrace('MediaSession:seekforward', { offset });
        if (callbacks.onSeekForward) {
          callbacks.onSeekForward(offset);
        }
      });

      navigator.mediaSession.setActionHandler('stop', () => {
        logMediaTrace('MediaSession:stop', { timestamp: Date.now() });
        if (callbacks.onStop) {
          callbacks.onStop();
        } else {
          callbacks.onPause();
        }
      });

      try {
        navigator.mediaSession.setActionHandler('playpause' as any, () => {
          logMediaTrace('MediaSession:playpause (toggle action)', { timestamp: Date.now() });
          if (callbacks.onPlayPause) {
            callbacks.onPlayPause();
          } else {
            callbacks.onPlay();
          }
        });
      } catch {
        // playpause action not supported on all browsers
      }
    } catch {
      // Ignored if browser mediaSession does not support certain actions
    }
  }

  public updateMetadata(
    track: Track | null,
    isPlaying: boolean,
    durationSecs?: number,
    positionSecs?: number
  ) {
    this.currentTrack = track;
    this.lastIsPlaying = isPlaying;
    void nativeAudioBridge.updateTrayState({ isPlaying });

    if (!track) {
      if (this.isSupported) {
        try {
          navigator.mediaSession.metadata = null;
          navigator.mediaSession.playbackState = 'none';
        } catch {}
      }
      this.currentTrackId = null;
      void nativeAudioBridge.updateTrayState({ isPlaying: false });
      if (isTauri()) {
        nativeAudioBridge.updateOsMediaState({ playbackState: 'none' }).catch(() => {});
      }
      return;
    }

    const effectiveDur =
      typeof durationSecs === 'number' && isFinite(durationSecs) && durationSecs > 0
        ? durationSecs
        : track.duration || undefined;

    if (isTauri()) {
      this.lastNativePosSyncAt = Date.now();
      nativeAudioBridge
        .updateOsMediaState({
          title: track.title || 'Untitled',
          artist: track.artist || 'Unknown Artist',
          album: track.album || 'Bajaate Raho',
          coverUrl: this.resolveNativeOsCoverUrl(track),
          durationSecs: effectiveDur,
          positionSecs: typeof positionSecs === 'number' && isFinite(positionSecs) ? Math.max(0, positionSecs) : 0,
          playbackState: isPlaying ? 'playing' : 'paused',
        })
        .catch(() => {});
    }

    if (!this.isSupported) return;

    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

      const isNewTrack = this.currentTrackId !== track.id;
      const metadataChanged =
        isNewTrack ||
        !navigator.mediaSession.metadata ||
        navigator.mediaSession.metadata.title !== (track.title || 'Untitled') ||
        navigator.mediaSession.metadata.artist !== (track.artist || 'Unknown Artist');

      if (metadataChanged) {
        this.currentTrackId = track.id;
        const artworkSizes = ['96x96', '128x128', '192x192', '256x256', '384x384', '512x512'];
        const resolvedCover = this.resolveSafeCoverUrl(track);

        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title || 'Untitled',
          artist: track.artist || 'Unknown Artist',
          album: track.album || 'Bajaate Raho',
          artwork: resolvedCover
            ? artworkSizes.map((sizes) => ({
                src: resolvedCover,
                sizes,
                type: resolvedCover.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
              }))
            : [],
        });

        // Trigger native desktop notification (OSD) on track switch
        if (isNewTrack && isPlaying && !isTauri()) {
          this.notifyTrackChange(track);
        }
      }
    } catch {
      // MediaSession metadata update ignored if not supported by browser
    }
  }

  /**
   * Dispatches a native desktop notification (OSD) on track changes
   */
  public notifyTrackChange(track: Track) {
    if (typeof window === 'undefined' || !('Notification' in window)) return;

    const dispatch = () => {
      try {
        const cover =
          track.coverArt && (track.coverArt.startsWith('http') || track.coverArt.startsWith('/'))
            ? track.coverArt.startsWith('/')
              ? `${window.location.origin}${track.coverArt}`
              : track.coverArt
            : undefined;

        const n = new Notification(track.title, {
          body: `${track.artist}${track.album ? ` • ${track.album}` : ''}`,
          icon: cover,
          tag: 'bajaate-raho-track-osd', // Replaces previous notification without stacking
          silent: true,
        });
        setTimeout(() => n.close(), 3500);
      } catch {
        // Ignored if notifications are not permitted in current context
      }
    };

    if (Notification.permission === 'granted') {
      dispatch();
    } else if (Notification.permission === 'default') {
      Notification.requestPermission()
        .then((perm) => {
          if (perm === 'granted') dispatch();
        })
        .catch(() => {});
    }
  }

  public updatePosition(
    currentTime: number,
    duration: number,
    playbackRate: number = 1.0,
    forceNativeSync: boolean = false
  ) {
    if (
      isFinite(duration) &&
      isFinite(currentTime) &&
      duration > 0.5 &&
      currentTime >= 0
    ) {
      const safeDuration = Math.round(duration * 1000) / 1000;
      const safePosition = Math.min(Math.max(0, Math.round(currentTime * 1000) / 1000), safeDuration);
      const safeRate =
        isFinite(playbackRate) && playbackRate > 0 ? Math.max(0.25, Math.min(4.0, playbackRate)) : 1.0;

      if (this.isSupported && typeof navigator.mediaSession.setPositionState === 'function') {
        try {
          navigator.mediaSession.setPositionState({
            duration: safeDuration,
            playbackRate: safeRate,
            position: safePosition,
          });
        } catch {
          // Browsers throw if position > duration or non-finite float
        }
      }

      if (isTauri() && this.currentTrack) {
        const now = Date.now();
        if (forceNativeSync || now - this.lastNativePosSyncAt >= 1000) {
          this.lastNativePosSyncAt = now;
          nativeAudioBridge
            .updateOsMediaState({
              title: this.currentTrack.title || 'Untitled',
              artist: this.currentTrack.artist || 'Unknown Artist',
              album: this.currentTrack.album || 'Bajaate Raho',
              coverUrl: this.resolveNativeOsCoverUrl(this.currentTrack),
              durationSecs: safeDuration,
              positionSecs: safePosition,
              playbackState: this.lastIsPlaying ? 'playing' : 'paused',
            })
            .catch(() => {});
        }
      }
    }
  }
}

export const mediaSessionManager = new MediaSessionManager();
