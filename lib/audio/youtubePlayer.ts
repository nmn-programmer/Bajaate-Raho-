/*
 * Provide youtube player logic for audio playback and processing.
 * Keep this audio playback and processing behavior reusable across the app.
 * Uses `lib/utils/visibleInterval.ts`.
 */

// YouTube IFrame Player Engine for Bajaate Raho!
// Provides seamless synchronization between YouTube media stream and the application audio controller.

import { setVisibleInterval } from '@/lib/utils/visibleInterval';

type YTPlayerState = {
  isReady: boolean;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  videoId: string | null;
};

type StateListener = (state: YTPlayerState) => void;

class YouTubePlayerManager {
  private player: any = null;
  private isApiLoaded = false;
  private isPlayerReady = false;
  private currentVideoId: string | null = null;
  private pendingVideoId: string | null = null;
  private pendingStartTime: number = 0;
  private pendingAutoPlay: boolean = false;
  private syncInterval: any = null;
  private listeners = new Set<StateListener>();
  private onTrackEndedCallback: (() => void) | null = null;
  private onTrackPlayCallback: (() => void) | null = null;
  private onTrackPauseCallback: (() => void) | null = null;
  private onBufferingCallback: ((buffering: boolean) => void) | null = null;
  private onTimeUpdateCallback: ((time: number, duration: number) => void) | null = null;
  private isBackgroundMode: boolean = false;
  private onErrorCallback: ((error: any) => void) | null = null;

  constructor() {
    // API script will load when initialize is called in client browser
  }

  public init(_containerId: string = 'youtube-player-element') {
    // YouTube player integration completely disabled to ensure zero external script or iframe execution
    return;
  }

  private createPlayerInstance(_containerId: string) {
    return;
  }

  private handleStateChange(stateCode: number) {
    // YT.PlayerState: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
    if (stateCode === 1) { // PLAYING
      this.startSyncTimer();
      if (this.onBufferingCallback) this.onBufferingCallback(false);
      if (this.onTrackPlayCallback) this.onTrackPlayCallback();
    } else if (stateCode === 2) { // PAUSED
      this.stopSyncTimer();
      if (this.onTrackPauseCallback) this.onTrackPauseCallback();
    } else if (stateCode === 3) { // BUFFERING
      if (this.onBufferingCallback) this.onBufferingCallback(true);
    } else if (stateCode === 0) { // ENDED
      this.stopSyncTimer();
      if (this.onTrackEndedCallback) this.onTrackEndedCallback();
    }
  }

  private startSyncTimer() {
    this.stopSyncTimer();
    const intervalMs = this.isBackgroundMode ? 1000 : 150;
    this.syncInterval = setVisibleInterval(() => {
      if (!this.player || !this.isPlayerReady) return;
      try {
        const curTime = this.player.getCurrentTime() || 0;
        const duration = this.player.getDuration() || 0;
        if (this.onTimeUpdateCallback && (curTime > 0 || duration > 0)) {
          this.onTimeUpdateCallback(curTime, duration);
        }
      } catch {
        // Player might be switching tracks
      }
    }, intervalMs);
  }

  private stopSyncTimer() {
    if (this.syncInterval) {
      if (typeof this.syncInterval === 'function') {
        this.syncInterval();
      } else {
        clearInterval(this.syncInterval);
      }
      this.syncInterval = null;
    }
  }

  public setBackgroundMode(isBg: boolean) {
    if (this.isBackgroundMode === isBg) return;
    this.isBackgroundMode = isBg;
    if (this.syncInterval) {
      this.startSyncTimer();
    }
  }

  public loadAndPlayVideo(videoId: string, startSeconds: number = 0, autoPlay: boolean = true) {
    this.currentVideoId = videoId;

    if (!this.player || !this.isPlayerReady) {
      this.pendingVideoId = videoId;
      this.pendingStartTime = startSeconds;
      this.pendingAutoPlay = autoPlay;
      return;
    }

    try {
      if (autoPlay) {
        this.player.loadVideoById({
          videoId: videoId,
          startSeconds: startSeconds,
        });
      } else {
        this.player.cueVideoById({
          videoId: videoId,
          startSeconds: startSeconds,
        });
      }
    } catch {
      // Ignored: Player state transitioning
    }
  }

  public play() {
    if (this.player && this.isPlayerReady) {
      try {
        this.player.playVideo();
      } catch {
        // Ignored: Player state transitioning
      }
    }
  }

  public pause() {
    if (this.player && this.isPlayerReady) {
      try {
        this.player.pauseVideo();
        this.stopSyncTimer();
      } catch {
        // Ignored: Player state transitioning
      }
    }
  }

  public stop() {
    if (this.player && this.isPlayerReady) {
      try {
        this.player.stopVideo();
        this.stopSyncTimer();
      } catch {
        // Ignored: Player state transitioning
      }
    }
  }

  public seekTo(seconds: number) {
    if (this.player && this.isPlayerReady) {
      try {
        this.player.seekTo(seconds, true);
      } catch {
        // Ignored: Player state transitioning
      }
    }
  }

  public setVolume(volume0to1: number) {
    if (this.player && this.isPlayerReady) {
      try {
        const ytVol = Math.max(0, Math.min(100, Math.round(volume0to1 * 100)));
        this.player.setVolume(ytVol);
      } catch {
        // Ignored: Player state transitioning
      }
    }
  }

  public mute() {
    if (this.player && this.isPlayerReady) {
      try {
        this.player.mute();
      } catch {
        // Ignored: Player state transitioning
      }
    }
  }

  public unMute() {
    if (this.player && this.isPlayerReady) {
      try {
        this.player.unMute();
      } catch {
        // Ignored: Player state transitioning
      }
    }
  }

  public setPlaybackRate(rate: number) {
    if (this.player && this.isPlayerReady) {
      try {
        this.player.setPlaybackRate(rate);
      } catch {
        // Ignored: Player state transitioning
      }
    }
  }

  public getCurrentTime(): number {
    if (this.player && this.isPlayerReady) {
      try {
        return this.player.getCurrentTime() || 0;
      } catch {
        return 0;
      }
    }
    return 0;
  }

  public getDuration(): number {
    if (this.player && this.isPlayerReady) {
      try {
        return this.player.getDuration() || 0;
      } catch {
        return 0;
      }
    }
    return 0;
  }

  public getLoadedVideoId(): string | null {
    return this.currentVideoId;
  }

  public isPlayingVideo(): boolean {
    if (this.player && this.isPlayerReady) {
      try {
        return this.player.getPlayerState() === 1;
      } catch {
        return false;
      }
    }
    return false;
  }

  public setCallbacks(callbacks: {
    onPlay?: () => void;
    onPause?: () => void;
    onEnded?: () => void;
    onBuffering?: (buffering: boolean) => void;
    onTimeUpdate?: (time: number, duration: number) => void;
    onError?: (error: any) => void;
  }) {
    if (callbacks.onPlay) this.onTrackPlayCallback = callbacks.onPlay;
    if (callbacks.onPause) this.onTrackPauseCallback = callbacks.onPause;
    if (callbacks.onEnded) this.onTrackEndedCallback = callbacks.onEnded;
    if (callbacks.onBuffering) this.onBufferingCallback = callbacks.onBuffering;
    if (callbacks.onTimeUpdate) this.onTimeUpdateCallback = callbacks.onTimeUpdate;
    if (callbacks.onError) this.onErrorCallback = callbacks.onError;
  }
}

export const youtubePlayer = new YouTubePlayerManager();
