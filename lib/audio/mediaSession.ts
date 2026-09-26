import { Track } from '@/types/audio';

export interface MediaSessionCallbacks {
  onPlay: () => void;
  onPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeekTo: (time: number) => void;
  onSeekBackward?: (offset?: number) => void;
  onSeekForward?: (offset?: number) => void;
}

class MediaSessionManager {
  private isSupported = typeof window !== 'undefined' && 'mediaSession' in navigator;
  private currentTrackId: string | null = null;

  public setupHandlers(callbacks: MediaSessionCallbacks) {
    if (!this.isSupported) return;

    try {
      navigator.mediaSession.setActionHandler('play', () => {
        callbacks.onPlay();
      });

      navigator.mediaSession.setActionHandler('pause', () => {
        callbacks.onPause();
      });

      navigator.mediaSession.setActionHandler('previoustrack', () => {
        callbacks.onPrev();
      });

      navigator.mediaSession.setActionHandler('nexttrack', () => {
        callbacks.onNext();
      });

      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (details.seekTime !== undefined && details.seekTime !== null) {
          callbacks.onSeekTo(details.seekTime);
        }
      });

      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        const offset = details.seekOffset || 10;
        if (callbacks.onSeekBackward) {
          callbacks.onSeekBackward(offset);
        }
      });

      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        const offset = details.seekOffset || 10;
        if (callbacks.onSeekForward) {
          callbacks.onSeekForward(offset);
        }
      });

      navigator.mediaSession.setActionHandler('stop', () => {
        callbacks.onPause();
      });
    } catch {
      // Ignored if browser mediaSession does not support certain actions
    }
  }

  public updateMetadata(track: Track | null, isPlaying: boolean) {
    if (!this.isSupported) return;

    if (!track) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      this.currentTrackId = null;
      return;
    }

    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

      const isNewTrack = this.currentTrackId !== track.id;
      if (isNewTrack || !navigator.mediaSession.metadata) {
        this.currentTrackId = track.id;
        const artworkSizes = ['96x96', '128x128', '192x192', '256x256', '384x384', '512x512'];
        const isDataUri = track.coverArt && track.coverArt.startsWith('data:');
        const validCoverArt = isDataUri || !track.coverArt ? `https://picsum.photos/seed/${encodeURIComponent(track.title || 'music')}/512/512` : track.coverArt;

        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title,
          artist: track.artist,
          album: track.album || 'Bajaate Raho Collection',
          artwork: artworkSizes.map((sizes) => ({
            src: validCoverArt,
            sizes,
            type: 'image/jpeg',
          })),
        });

        // Trigger native desktop notification (OSD) on track switch
        if (isPlaying) {
          this.notifyTrackChange(track);
        }
      }
    } catch {
      // MediaSession metadata update ignored if not supported by browser
    }
  }

  /**
   * Dispatches a native Linux/Wayland desktop notification (OSD) on track changes
   * Displayed via Mako / Dunst / Swaync / Noctalia notification center
   */
  public notifyTrackChange(track: Track) {
    if (typeof window === 'undefined' || !('Notification' in window)) return;

    const dispatch = () => {
      try {
        const cover = track.coverArt && !track.coverArt.startsWith('data:') ? track.coverArt : undefined;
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
      Notification.requestPermission().then((perm) => {
        if (perm === 'granted') dispatch();
      }).catch(() => {});
    }
  }

  public updatePosition(currentTime: number, duration: number, playbackRate: number = 1.0) {
    if (!this.isSupported || !navigator.mediaSession.setPositionState) return;
    try {
      if (duration > 0 && !isNaN(currentTime) && !isNaN(duration)) {
        navigator.mediaSession.setPositionState({
          duration: Math.max(0, duration),
          playbackRate: Math.max(0.5, Math.min(2.0, playbackRate)),
          position: Math.max(0, Math.min(currentTime, duration)),
        });
      }
    } catch (err) {
      // Browsers throw if position > duration or invalid float
    }
  }
}

export const mediaSessionManager = new MediaSessionManager();
