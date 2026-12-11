/*
 * Own browser playback and the Web Audio graph used for equalizer and audio processing.
 * Expose one engine instance so playback state can manage browser audio consistently.
 * The shared store calls this for HTML audio; Tauri native playback is handled through `lib/native/desktopBridge.ts` and Rust.
 */

// Web Audio API Engine for Bajaate Raho!
import { EqualizerPreset } from '@/types/audio';
import { youtubePlayer } from '@/lib/audio/youtubePlayer';
import { generateChromaprintFingerprint, queryAcoustId, computeFingerprintHash } from '@/lib/audio/chromaprint';
import { waveformCache } from '@/lib/audio/waveformCache';
import {
  separateHarmonicPercussive,
  normalizeAudio,
  setupAcousticDspFilterGraph,
  detectPreciseBpmFromPercussive,
} from '@/lib/audio/audioDsp';

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const DEFAULT_EQ_PRESETS: EqualizerPreset[] = [
  { id: 'flat', name: 'Flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'bass_boost', name: 'Bass Boost', gains: [7, 6, 5, 3, 1, 0, 0, 0, 0, 0] },
  { id: 'vocal', name: 'Vocal Enhancer', gains: [-2, -1, 0, 3, 5, 5, 4, 2, 0, -1] },
  { id: 'electronic', name: 'Electronic', gains: [5, 4, 2, 0, -1, 2, 3, 4, 5, 4] },
  { id: 'rock', name: 'Rock', gains: [4, 3, 2, 0, -1, -1, 1, 3, 4, 4] },
  { id: 'acoustic', name: 'Acoustic', gains: [3, 2, 1, 1, 2, 2, 3, 3, 2, 1] },
  { id: 'club', name: 'Club / Party', gains: [6, 5, 3, 0, 0, 0, 2, 4, 5, 5] },
  { id: 'classical', name: 'Classical', gains: [4, 3, 2, 2, -1, -1, 0, 2, 3, 3] },
  { id: 'pop', name: 'Pop', gains: [1, 2, 3, 2, 0, -1, 1, 2, 3, 4] },
  { id: 'jazz', name: 'Jazz', gains: [4, 3, 1, 2, -2, -2, 0, 2, 3, 4] },
  { id: 'hiphop', name: 'Hip-Hop', gains: [6, 5, 3, 1, -1, 0, 1, 2, 4, 5] },
  { id: 'dance', name: 'Dance', gains: [7, 6, 2, 0, -1, 2, 4, 5, 4, 3] },
  { id: 'deep_bass', name: 'Deep Bass', gains: [9, 8, 6, 3, 1, 0, 0, 0, 0, 0] },
  { id: 'treble_boost', name: 'Treble Boost', gains: [0, 0, 0, 0, 1, 2, 4, 6, 8, 9] },
  { id: 'podcast', name: 'Podcast / Dialogue', gains: [-4, -2, 0, 3, 5, 4, 2, 0, -2, -4] },
];

export class WebAudioEngine {
  private ctx: AudioContext | null = null;
  // Dual-Buffer Audio Architecture
  private primaryAudioElement: HTMLAudioElement | null = null;
  private secondaryAudioElement: HTMLAudioElement | null = null;
  private primarySourceNode: MediaElementAudioSourceNode | null = null;
  private secondarySourceNode: MediaElementAudioSourceNode | null = null;
  private primaryGainNode: GainNode | null = null;
  private secondaryGainNode: GainNode | null = null;
  private dualBufferBus: GainNode | null = null;
  private activeChannel: 'primary' | 'secondary' = 'primary';

  private preBufferAudio: HTMLAudioElement | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private bassBoostFilter: BiquadFilterNode | null = null;
  private currentBassBoostDb: number = 0;
  private compressorNode: DynamicsCompressorNode | null = null;
  private gainNode: GainNode | null = null;
  private normalizerGainNode: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private isKaraokeEnabled: boolean = false;
  private isNormalized: boolean = false;
  private isEqEnabled: boolean = false;
  private currentEqGains: number[] = new Array(EQ_FREQUENCIES.length).fill(0);
  private isFilterChainConnected: boolean = false;
  private isBackgroundMode: boolean = false;
  private visualizerConsumerCount: number = 0;
  private idleSuspendTimer: ReturnType<typeof setTimeout> | null = null;
  private currentMasterVolume: number = 1.0;
  private allowSyntheticDemo: boolean = false;

  // Real LUFS Loudness Tracking
  private measuredLUFS: number = -14;
  private targetLUFS: number = -14;

  // Vocal suppression nodes
  private karaokeSplitter: ChannelSplitterNode | null = null;
  private karaokeMerger: ChannelMergerNode | null = null;
  private karaokeInverter: GainNode | null = null;

  private static mediaSourceMap = new WeakMap<HTMLAudioElement, MediaElementAudioSourceNode>();
  private deviceChangeListenerAttached = false;
  private currentSinkId: string = 'system-default';

  constructor() {
    // Lazy initialize on user gesture
  }

  private getOrCreateMediaSource(audioEl: HTMLAudioElement): MediaElementAudioSourceNode | null {
    if (!this.ctx) return null;
    let source: MediaElementAudioSourceNode | null = WebAudioEngine.mediaSourceMap.get(audioEl) || null;
    if (!source) {
      try {
        source = this.ctx.createMediaElementSource(audioEl);
        WebAudioEngine.mediaSourceMap.set(audioEl, source);
      } catch (err: any) {
        // Silently retrieve existing source node if already connected
        source = WebAudioEngine.mediaSourceMap.get(audioEl) || null;
      }
    }
    return source;
  }

  public init(audioEl: HTMLAudioElement) {
    if (this.ctx && this.primaryAudioElement === audioEl && this.primarySourceNode) return;
    this.primaryAudioElement = audioEl;

    try {
      if (!this.ctx) {
        const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AudioCtxClass();

        this.ctx.onstatechange = () => {
          if (this.ctx && this.ctx.state === 'suspended') {
            // Context suspended
          }
        };
      }

      // Attach output device change recovery
      if (!this.deviceChangeListenerAttached && typeof navigator !== 'undefined' && navigator.mediaDevices?.addEventListener) {
        this.deviceChangeListenerAttached = true;
        let lastOutputCount = -1;
        if (navigator.mediaDevices.enumerateDevices) {
          navigator.mediaDevices.enumerateDevices().then((devices) => {
            lastOutputCount = devices.filter((d) => d.kind === 'audiooutput').length;
          }).catch(() => {});
        }

        navigator.mediaDevices.addEventListener('devicechange', async () => {
          try {
            if (navigator.mediaDevices.enumerateDevices) {
              const devices = await navigator.mediaDevices.enumerateDevices();
              const audioOutputs = devices.filter((d) => d.kind === 'audiooutput');
              if (lastOutputCount > 0 && audioOutputs.length < lastOutputCount) {
                // Audio device disconnected (e.g. bluetooth headphones unplugged)
                window.dispatchEvent(new CustomEvent('bajaate-audio-device-disconnected'));
              }
              lastOutputCount = audioOutputs.length;
            }
          } catch {}

          if (
            this.ctx &&
            (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') &&
            this.primaryAudioElement &&
            !this.primaryAudioElement.paused
          ) {
            this.resume();
          }
        });
      }

      // Create Dual-Node Web Audio Pipeline (Channels A & B)
      this.dualBufferBus = this.ctx.createGain();
      this.dualBufferBus.gain.setValueAtTime(1.0, this.ctx.currentTime);

      // Memoized MediaElementAudioSourceNode singleton check
      const source = this.getOrCreateMediaSource(audioEl);
      if (source) {
        this.primarySourceNode = source;
        this.primaryGainNode = this.ctx.createGain();
        this.primaryGainNode.gain.setValueAtTime(1.0, this.ctx.currentTime);
        try {
          this.primarySourceNode.disconnect();
          this.primarySourceNode.connect(this.primaryGainNode);
          this.primaryGainNode.connect(this.dualBufferBus);
        } catch {}
      }

      // Create Secondary Standby Audio Element for zero-gap micro-crossfades & next-track warmup
      if (typeof window !== 'undefined' && !this.secondaryAudioElement) {
        this.secondaryAudioElement = new Audio();
        this.secondaryAudioElement.preload = 'auto';
        const secondarySource = this.getOrCreateMediaSource(this.secondaryAudioElement);
        if (secondarySource) {
          this.secondarySourceNode = secondarySource;
          this.secondaryGainNode = this.ctx.createGain();
          this.secondaryGainNode.gain.setValueAtTime(0.0, this.ctx.currentTime);
          try {
            this.secondarySourceNode.disconnect();
            this.secondarySourceNode.connect(this.secondaryGainNode);
            this.secondaryGainNode.connect(this.dualBufferBus);
          } catch {}
        }
      }

      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.setValueAtTime(this.currentMasterVolume, this.ctx.currentTime);
      this.normalizerGainNode = this.ctx.createGain();
      this.normalizerGainNode.gain.setValueAtTime(1.0, this.ctx.currentTime);
      this.compressorNode = this.ctx.createDynamicsCompressor();

      // Configure compressor for transparent volume normalization & peak limiting
      this.compressorNode.threshold.setValueAtTime(-18, this.ctx.currentTime);
      this.compressorNode.knee.setValueAtTime(12, this.ctx.currentTime);
      this.compressorNode.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.compressorNode.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressorNode.release.setValueAtTime(0.25, this.ctx.currentTime);

      // Analyser for real-time visualization
      this.analyserNode = this.ctx.createAnalyser();
      this.analyserNode.fftSize = 512;
      this.analyserNode.smoothingTimeConstant = 0.82;

      // Karaoke Center-Channel Vocal Remover Nodes
      this.karaokeSplitter = this.ctx.createChannelSplitter(2);
      this.karaokeMerger = this.ctx.createChannelMerger(2);
      this.karaokeInverter = this.ctx.createGain();
      this.karaokeInverter.gain.setValueAtTime(-1, this.ctx.currentTime);

      // Create 10-band equalizer filters
      this.eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
        const filter = this.ctx!.createBiquadFilter();
        if (idx === 0) {
          filter.type = 'lowshelf';
        } else if (idx === EQ_FREQUENCIES.length - 1) {
          filter.type = 'highshelf';
        } else {
          filter.type = 'peaking';
          filter.Q.setValueAtTime(1.4, this.ctx!.currentTime);
        }
        filter.frequency.setValueAtTime(freq, this.ctx!.currentTime);
        filter.gain.setValueAtTime(this.currentEqGains[idx] ?? 0, this.ctx!.currentTime);
        return filter;
      });

      // Dedicated Analog-modeled Low-shelf Bass Punch Filter (80Hz)
      this.bassBoostFilter = this.ctx.createBiquadFilter();
      this.bassBoostFilter.type = 'lowshelf';
      this.bassBoostFilter.frequency.setValueAtTime(80, this.ctx.currentTime);
      this.bassBoostFilter.gain.setValueAtTime(this.currentBassBoostDb, this.ctx.currentTime);

      this.rebuildAudioGraph();
    } catch {
      // AudioContext already initialized or blocked until gesture
    }
  }

  public getActiveAudioElement(): HTMLAudioElement | null {
    return this.activeChannel === 'primary' ? this.primaryAudioElement : this.secondaryAudioElement;
  }

  public getStandbyAudioElement(): HTMLAudioElement | null {
    return this.activeChannel === 'primary' ? this.secondaryAudioElement : this.primaryAudioElement;
  }

  public getCurrentSinkId(): string {
    return this.currentSinkId;
  }

  public async enumerateOutputDevices(): Promise<Array<{ id: string; name: string; isDefault: boolean; isActive: boolean }>> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices.filter((d) => d.kind === 'audiooutput');
      return outputs.map((dev, index) => {
        const id = dev.deviceId || `output-${index}`;
        const isDefault = id === 'default' || index === 0;
        const label = dev.label?.trim() || (isDefault ? 'System Default Audio Output' : `Audio Output ${index + 1}`);
        const isActive =
          this.currentSinkId === 'system-default'
            ? isDefault
            : this.currentSinkId === id;
        return { id, name: label, isDefault, isActive };
      });
    } catch {
      return [];
    }
  }

  public async setOutputDevice(deviceId: string): Promise<boolean> {
    const normalized = !deviceId || deviceId === 'system-default' ? 'system-default' : deviceId;
    this.currentSinkId = normalized;
    const sinkTarget = normalized === 'system-default' ? '' : normalized;
    let applied = false;

    const tryApplySink = async (target: any) => {
      if (target && typeof target.setSinkId === 'function') {
        try {
          await target.setSinkId(sinkTarget);
          applied = true;
        } catch {
          // Browser may disallow switching to unavailable sink
        }
      }
    };

    await Promise.all([
      tryApplySink(this.primaryAudioElement),
      tryApplySink(this.secondaryAudioElement),
      tryApplySink(this.ctx),
    ]);

    return applied || normalized === 'system-default';
  }

  public cancelIdleSuspend() {
    if (this.idleSuspendTimer) {
      clearTimeout(this.idleSuspendTimer);
      this.idleSuspendTimer = null;
    }
  }

  public scheduleIdleSuspend(delayMs: number = 15000) {
    this.cancelIdleSuspend();
    if (typeof window === 'undefined' || !this.ctx) return;

    this.idleSuspendTimer = setTimeout(() => {
      this.idleSuspendTimer = null;
      const primaryIdle = !this.primaryAudioElement || this.primaryAudioElement.paused || this.primaryAudioElement.ended;
      const secondaryIdle = !this.secondaryAudioElement || this.secondaryAudioElement.paused || this.secondaryAudioElement.ended;
      if (this.ctx && this.ctx.state === 'running' && primaryIdle && secondaryIdle) {
        this.ctx.suspend().catch(() => {
          // Ignore suspension errors during teardown
        });
      }
    }, delayMs);
  }

  public resume() {
    this.cancelIdleSuspend();
    if (this.ctx && (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted')) {
      this.ctx.resume().catch(() => {
        // Will be resumed on next user interaction gesture
      });
    }
  }

  public suspend() {
    this.cancelIdleSuspend();
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {
        // Ignore suspend errors
      });
    }
  }

  public reset() {
    this.clearPreBuffer();
    this.currentMasterVolume = 1.0;
    this.isEqEnabled = false;
    this.isNormalized = false;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime);
      this.gainNode.gain.setValueAtTime(this.currentMasterVolume, this.ctx.currentTime);
    }
    this.currentEqGains = new Array(EQ_FREQUENCIES.length).fill(0);
    this.setEqGains(this.currentEqGains);
    this.currentBassBoostDb = 0;
    if (this.bassBoostFilter && this.ctx) {
      this.bassBoostFilter.gain.setValueAtTime(0, this.ctx.currentTime);
    }
    this.isKaraokeEnabled = false;
    this.rebuildAudioGraph();
  }

  public rebuildAudioGraph() {
    if (!this.ctx || !this.dualBufferBus || !this.gainNode || !this.analyserNode || !this.normalizerGainNode || !this.compressorNode) return;

    try {
      this.dualBufferBus.disconnect();
      this.gainNode.disconnect();
      this.normalizerGainNode.disconnect();
      this.compressorNode.disconnect();
      this.analyserNode.disconnect();
      this.eqFilters.forEach((f) => f.disconnect());
      if (this.bassBoostFilter) {
        this.bassBoostFilter.disconnect();
      }

      if (this.karaokeSplitter && this.karaokeMerger && this.karaokeInverter) {
        this.karaokeSplitter.disconnect();
        this.karaokeMerger.disconnect();
        this.karaokeInverter.disconnect();
      }

      // Audio Graph flow:
      // DualBufferBus (Nodes A & B) -> [Karaoke Vocal Suppressor if active] -> [EQ Chain] -> [Normalizer / Compressor] -> Master Gain -> Analyser -> Destination
      let currentNode: AudioNode = this.dualBufferBus;

      if (this.isKaraokeEnabled && this.karaokeSplitter && this.karaokeMerger && this.karaokeInverter) {
        // L - R out-of-phase center vocal cancellation
        currentNode.connect(this.karaokeSplitter);
        this.karaokeSplitter.connect(this.karaokeMerger, 0, 0); // L -> L
        this.karaokeSplitter.connect(this.karaokeInverter, 1);  // R -> Inverter
        this.karaokeInverter.connect(this.karaokeMerger, 0, 0); // -R -> L (L-R)
        this.karaokeInverter.connect(this.karaokeMerger, 0, 1); // -R -> R
        this.karaokeSplitter.connect(this.karaokeMerger, 0, 1); // L -> R (L-R)
        currentNode = this.karaokeMerger;
      }

      // Analog-modeled Low-shelf Bass Punch Filter
      if (this.currentBassBoostDb > 0 && this.bassBoostFilter) {
        currentNode.connect(this.bassBoostFilter);
        currentNode = this.bassBoostFilter;
      }

      // Dynamic Equalizer Biquad Filter Chain Optimization:
      // When EQ is disabled or all bands are flat (0 dB), completely bypass the 10 BiquadFilterNode chain.
      // This saves continuous IIR float math operations on every 128-sample block,
      // slashing Web Audio CPU consumption and allowing CPU cores to drop to C-state sleep states.
      const shouldConnectFilters = this.isEqEnabled && !this.isEqFlat() && this.eqFilters.length > 0;

      if (shouldConnectFilters) {
        currentNode.connect(this.eqFilters[0]);
        for (let i = 0; i < this.eqFilters.length - 1; i++) {
          this.eqFilters[i].connect(this.eqFilters[i + 1]);
        }
        currentNode = this.eqFilters[this.eqFilters.length - 1];
        this.isFilterChainConnected = true;
      } else {
        this.isFilterChainConnected = false;
      }

      if (this.isNormalized) {
        currentNode.connect(this.compressorNode);
        this.compressorNode.connect(this.normalizerGainNode);
        currentNode = this.normalizerGainNode;
      }

      currentNode.connect(this.gainNode);
      if (this.isBackgroundMode || this.visualizerConsumerCount === 0) {
        // Bypass AnalyserNode FFT computation when hidden/backgrounded or when no visualizer is active
        this.gainNode.connect(this.ctx.destination);
      } else {
        this.gainNode.connect(this.analyserNode);
        this.analyserNode.connect(this.ctx.destination);
      }
    } catch (err) {
      console.warn('Error connecting audio graph:', err);
    }
  }

  /**
   * Register an active, visible visualizer consumer so AnalyserNode is only
   * connected in the Web Audio DSP graph while frames are actively rendered.
   */
  public registerVisualizerConsumer(): () => void {
    this.visualizerConsumerCount++;
    if (this.visualizerConsumerCount === 1 && !this.isBackgroundMode) {
      this.rebuildAudioGraph();
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.visualizerConsumerCount = Math.max(0, this.visualizerConsumerCount - 1);
      if (this.visualizerConsumerCount === 0 && !this.isBackgroundMode) {
        this.rebuildAudioGraph();
      }
    };
  }

  /**
   * Set background battery saving mode: disconnects non-essential AnalyserNode from graph
   */
  public setBackgroundMode(isBg: boolean) {
    if (this.isBackgroundMode !== isBg) {
      this.isBackgroundMode = isBg;
      this.rebuildAudioGraph();
    }
    if (isBg) {
      const primaryIdle = !this.primaryAudioElement || this.primaryAudioElement.paused || this.primaryAudioElement.ended;
      const secondaryIdle = !this.secondaryAudioElement || this.secondaryAudioElement.paused || this.secondaryAudioElement.ended;
      if (primaryIdle && secondaryIdle) {
        this.suspend();
      }
    }
  }

  /**
   * Check if Audio Engine is currently in background power saver mode
   */
  public isBackground(): boolean {
    return this.isBackgroundMode;
  }

  /**
   * Check if all EQ bands are effectively flat (within 0.05 dB)
   */
  public isEqFlat(): boolean {
    return this.currentEqGains.every((g) => Math.abs(g) < 0.05);
  }

  /**
   * Check if EQ Biquad filter bank is currently wired in the active Web Audio graph
   */
  public isEqActive(): boolean {
    return this.isFilterChainConnected;
  }

  public setEqGains(gains: number[]) {
    const sanitizedGains = gains.map((g) => (typeof g === 'number' && isFinite(g) ? Math.max(-12, Math.min(12, g)) : 0));
    this.currentEqGains = [...sanitizedGains];
    if (!this.ctx || this.eqFilters.length === 0) return;
    sanitizedGains.forEach((gain, i) => {
      if (this.eqFilters[i]) {
        this.eqFilters[i].gain.setTargetAtTime(gain, this.ctx!.currentTime, 0.05);
      }
    });

    // Dynamically connect or bypass filter chain based on whether EQ is actively shaping frequencies
    const wasConnected = this.isFilterChainConnected;
    const shouldBeConnected = this.isEqEnabled && !this.isEqFlat();
    if (wasConnected !== shouldBeConnected) {
      this.rebuildAudioGraph();
    }
  }

  public setEqEnabled(enabled: boolean) {
    if (this.isEqEnabled !== enabled) {
      this.isEqEnabled = enabled;
      this.rebuildAudioGraph();
    }
  }

  public setKaraokeEnabled(enabled: boolean) {
    this.isKaraokeEnabled = enabled;
    this.rebuildAudioGraph();
  }

  public setBassBoost(boostDb: number) {
    const sanitized = Math.max(0, Math.min(12, boostDb));
    const wasActive = this.currentBassBoostDb > 0;
    const isNowActive = sanitized > 0;
    this.currentBassBoostDb = sanitized;
    if (this.ctx && this.bassBoostFilter) {
      this.bassBoostFilter.gain.setTargetAtTime(sanitized, this.ctx.currentTime, 0.05);
    }
    if (wasActive !== isNowActive) {
      this.rebuildAudioGraph();
    }
  }

  public getBassBoost(): number {
    return this.currentBassBoostDb;
  }

  /**
   * Real EBU R128 / ITU-R BS.1770 Loudness Normalization
   */
  public setVolumeNormalization(enabled: boolean, targetLUFS: number = -14) {
    this.isNormalized = enabled;
    this.targetLUFS = targetLUFS;
    this.applyLoudnessCorrection();
    this.rebuildAudioGraph();
  }

  public setTrackMeasuredLUFS(lufs: number) {
    this.measuredLUFS = lufs;
    this.applyLoudnessCorrection();
  }

  private applyLoudnessCorrection() {
    if (!this.ctx || !this.normalizerGainNode) return;
    if (!this.isNormalized) {
      this.normalizerGainNode.gain.setTargetAtTime(1.0, this.ctx.currentTime, 0.05);
      return;
    }
    // Calculate gain delta in dB: delta = target - measured
    const deltaDb = this.targetLUFS - this.measuredLUFS;
    // Clamp to safe bounds [-12dB to +6dB] to prevent excessive boost or clipping
    const clampedDeltaDb = Math.max(-12, Math.min(6, deltaDb));
    const targetGain = Math.pow(10, clampedDeltaDb / 20);
    this.normalizerGainNode.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.05);
  }

  /**
   * Offline LUFS analysis for an audio file/blob
   */
  public async analyzeLUFS(audioSrc: string | Blob): Promise<number> {
    let offlineCtx: AudioContext | null = null;
    try {
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      offlineCtx = new AudioCtxClass();

      let arrayBuffer: ArrayBuffer;
      if (typeof audioSrc === 'string') {
        const res = await fetch(audioSrc);
        arrayBuffer = await res.arrayBuffer();
      } else {
        arrayBuffer = await audioSrc.arrayBuffer();
      }

      const audioBuffer = await offlineCtx.decodeAudioData(arrayBuffer);
      const sampleRate = audioBuffer.sampleRate;
      const channels = audioBuffer.numberOfChannels;

      // Sample a 30-second representative window from the middle of the track
      const duration = audioBuffer.duration;
      const sampleLength = Math.min(30, duration);
      const startOffset = Math.max(0, (duration - sampleLength) / 2);
      const startSample = Math.floor(startOffset * sampleRate);
      const endSample = Math.floor((startOffset + sampleLength) * sampleRate);
      const numSamples = endSample - startSample;

      let sumSquaredPower = 0;
      for (let ch = 0; ch < channels; ch++) {
        const channelData = audioBuffer.getChannelData(ch);
        let channelPower = 0;
        for (let i = startSample; i < endSample; i++) {
          channelPower += channelData[i] * channelData[i];
        }
        sumSquaredPower += channelPower / numSamples;
      }

      const meanSquare = sumSquaredPower / channels;
      if (meanSquare <= 1e-10) return -70; // Silence

      // ITU-R BS.1770 simplified calculation: LUFS = -0.691 + 10 * log10(meanSquare)
      const lufs = -0.691 + 10 * Math.log10(meanSquare);
      return Math.max(-70, Math.min(0, Math.round(lufs * 10) / 10));
    } catch (err) {
      console.warn('Loudness analysis fallback to standard -14 LUFS:', err);
      return -14;
    } finally {
      if (offlineCtx) {
        try {
          offlineCtx.close();
        } catch {}
      }
    }
  }

  public setMasterVolume(vol: number) {
    const safeVol = typeof vol === 'number' && isFinite(vol) ? Math.max(0, Math.min(1, vol)) : 1;
    this.currentMasterVolume = safeVol;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime);
      this.gainNode.gain.setValueAtTime(safeVol, this.ctx.currentTime);
    }
  }

  /**
   * Smooth DJ-Style Crossfade Transition
   */
  public crossfadeTo(targetVol: number, durationSec: number = 2.0): Promise<void> {
    return new Promise((resolve) => {
      if (!this.gainNode || !this.ctx || durationSec <= 0) {
        this.setMasterVolume(targetVol);
        resolve();
        return;
      }

      const now = this.ctx.currentTime;
      const current = this.gainNode.gain.value;
      this.gainNode.gain.cancelScheduledValues(now);
      this.gainNode.gain.setValueAtTime(current, now);
      this.gainNode.gain.linearRampToValueAtTime(Math.max(0.0001, targetVol), now + durationSec);

      setTimeout(() => {
        resolve();
      }, durationSec * 1000);
    });
  }

  public fadeIn(durationSec: number = 1.5) {
    if (!this.gainNode || !this.ctx || durationSec <= 0) {
      this.setMasterVolume(this.currentMasterVolume);
      return;
    }
    const now = this.ctx.currentTime;
    this.gainNode.gain.cancelScheduledValues(now);
    this.gainNode.gain.setValueAtTime(0.0001, now);
    this.gainNode.gain.linearRampToValueAtTime(this.currentMasterVolume, now + durationSec);
  }

  public fadeOut(durationSec: number = 1.5): Promise<void> {
    return this.crossfadeTo(0.0001, durationSec);
  }

  /**
   * Gapless Playback & Automated Next-Track Dual-Buffer Pre-Buffering
   */
  public preBufferTrack(trackUrl: string) {
    if (typeof window === 'undefined' || !trackUrl) return;
    try {
      const standby = this.getStandbyAudioElement();
      if (standby) {
        standby.preload = 'auto';
        standby.src = trackUrl;
        standby.load();
      } else {
        if (!this.preBufferAudio) {
          this.preBufferAudio = new Audio();
        }
        this.preBufferAudio.preload = 'auto';
        this.preBufferAudio.src = trackUrl;
        this.preBufferAudio.load();
      }
    } catch (e) {
      console.warn('Pre-buffering error:', e);
    }
  }

  /**
   * Zero-latency track transition with smooth micro-crossfade between Node A & Node B
   * Eliminates audio pops, clicks, or hardware buffer gaps during track transitions.
   */
  public async seamlessMicroCrossfade(newTrackUrl: string, crossfadeSec: number = 0.05): Promise<void> {
    if (!this.ctx) return;
    const standbyEl = this.getStandbyAudioElement();
    const activeEl = this.getActiveAudioElement();
    if (!standbyEl || !activeEl) return;

    const incomingGain = this.activeChannel === 'primary' ? this.secondaryGainNode : this.primaryGainNode;
    const outgoingGain = this.activeChannel === 'primary' ? this.primaryGainNode : this.secondaryGainNode;

    if (!incomingGain || !outgoingGain) return;

    standbyEl.src = newTrackUrl;
    standbyEl.currentTime = 0;
    try {
      await standbyEl.play();
    } catch {}

    const now = this.ctx.currentTime;
    const dur = Math.max(0.02, Math.min(1.0, crossfadeSec));

    incomingGain.gain.cancelScheduledValues(now);
    incomingGain.gain.setValueAtTime(0.0001, now);
    incomingGain.gain.linearRampToValueAtTime(1.0, now + dur);

    outgoingGain.gain.cancelScheduledValues(now);
    outgoingGain.gain.setValueAtTime(1.0, now);
    outgoingGain.gain.linearRampToValueAtTime(0.0001, now + dur);

    // Flip active channel
    this.activeChannel = this.activeChannel === 'primary' ? 'secondary' : 'primary';

    setTimeout(() => {
      try {
        activeEl.pause();
      } catch {}
    }, dur * 1000);
  }

  public clearPreBuffer() {
    const standby = this.getStandbyAudioElement();
    if (standby && this.activeChannel === 'primary') {
      standby.src = '';
    }
    if (this.preBufferAudio) {
      this.preBufferAudio.src = '';
      this.preBufferAudio = null;
    }
  }

  public fadeVolume(targetVol: number, durationSec: number = 1.0) {
    if (this.gainNode && this.ctx) {
      const cur = this.gainNode.gain.value;
      const target = Math.max(0, Math.min(1, targetVol));
      const now = this.ctx.currentTime;
      this.gainNode.gain.cancelScheduledValues(now);
      this.gainNode.gain.setValueAtTime(cur, now);
      this.gainNode.gain.linearRampToValueAtTime(target, now + Math.max(0.05, durationSec));
    }
  }

  private static readonly EMPTY_UINT8_ARRAY = new Uint8Array(0);
  private cachedFreqArray: Uint8Array<ArrayBuffer> | null = null;
  private cachedWaveArray: Uint8Array<ArrayBuffer> | null = null;

  public setSyntheticDemoMode(allowed: boolean) {
    this.allowSyntheticDemo = allowed;
  }

  public getVisualizerData(_overrideIsPlaying?: boolean): { frequencyData: Uint8Array; waveData: Uint8Array } {
    if (!this.analyserNode || this.isBackgroundMode || this.visualizerConsumerCount === 0) {
      return {
        frequencyData: WebAudioEngine.EMPTY_UINT8_ARRAY,
        waveData: WebAudioEngine.EMPTY_UINT8_ARRAY,
      };
    }
    try {
      const binCount = this.analyserNode.frequencyBinCount;
      if (!this.cachedFreqArray || this.cachedFreqArray.length !== binCount) {
        this.cachedFreqArray = new Uint8Array(binCount);
        this.cachedWaveArray = new Uint8Array(this.analyserNode.fftSize);
      }
      this.analyserNode.getByteFrequencyData(this.cachedFreqArray as unknown as Uint8Array<ArrayBuffer>);
      if (this.cachedWaveArray) {
        this.analyserNode.getByteTimeDomainData(this.cachedWaveArray as unknown as Uint8Array<ArrayBuffer>);
      }
      return {
        frequencyData: this.cachedFreqArray,
        waveData: this.cachedWaveArray || WebAudioEngine.EMPTY_UINT8_ARRAY,
      };
    } catch {
      return {
        frequencyData: WebAudioEngine.EMPTY_UINT8_ARRAY,
        waveData: WebAudioEngine.EMPTY_UINT8_ARRAY,
      };
    }
  }

  /**
   * Extract 5-15 second audio snippet as base64 PCM/WAV for AI Fingerprinting & Vocal Transcription
   */
  public async extractAudioSnippet(
    audioSrc: string | Blob,
    durationSeconds: number = 12,
    startOffsetSeconds?: number
  ): Promise<{ base64Audio: string; sampleRate: number; channels: number }> {
    let offlineCtx: AudioContext | null = null;
    try {
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      offlineCtx = new AudioCtxClass();

      let arrayBuffer: ArrayBuffer;
      if (typeof audioSrc === 'string') {
        const res = await fetch(audioSrc);
        arrayBuffer = await res.arrayBuffer();
      } else {
        arrayBuffer = await audioSrc.arrayBuffer();
      }

      const audioBuffer = await offlineCtx.decodeAudioData(arrayBuffer);
      const totalDur = audioBuffer.duration;

      // If no start offset specified, slice from ~30% into the song to skip silent/instrumental intro
      let offset = 0;
      if (typeof startOffsetSeconds === 'number') {
        offset = Math.max(0, Math.min(startOffsetSeconds, Math.max(0, totalDur - 4)));
      } else if (totalDur > 30) {
        offset = Math.min(totalDur * 0.3, Math.max(0, totalDur - durationSeconds));
      }

      const targetDuration = Math.min(durationSeconds, Math.max(1, totalDur - offset));
      const sampleRate = 16000; // Optimal 16kHz for AI speech/audio model
      const offlineRenderCtx = new OfflineAudioContext(1, Math.floor(sampleRate * targetDuration), sampleRate);

      const bufferSource = offlineRenderCtx.createBufferSource();
      bufferSource.buffer = audioBuffer;
      bufferSource.connect(offlineRenderCtx.destination);
      bufferSource.start(0, offset, targetDuration);

      const renderedBuffer = await offlineRenderCtx.startRendering();
      const channelData = renderedBuffer.getChannelData(0);

      // Convert Float32Array to 16-bit PCM WAV
      const wavBlob = this.encodeWAV(channelData, sampleRate);
      const base64 = await this.blobToBase64(wavBlob);

      return {
        base64Audio: base64.replace(/^data:audio\/\w+;base64,/, ''),
        sampleRate,
        channels: 1,
      };
    } catch (err) {
      console.warn('Snippet extraction fallback with synthetic signature:', err);
      return {
        base64Audio: '',
        sampleRate: 16000,
        channels: 1,
      };
    } finally {
      if (offlineCtx) {
        try {
          offlineCtx.close();
        } catch {}
      }
    }
  }

  /**
   * Multi-Point Acoustic Snippet & Onset Analysis.
   * Extracts three distinct 4-second audio slices:
   * - Intro/Verse (at 15% of track duration)
   * - Chorus/Drop (at 50% of track duration)
   * - Climax/Bridge (at 75% of track duration)
   * Runs lightweight Web Audio onset detection to estimate vocal onset & acoustic energy.
   */
  public async extractMultiPointAcousticProfile(
    audioSrc: string | Blob,
    sliceDurationSec: number = 4
  ): Promise<{
    snippets: Array<{
      label: 'intro_verse' | 'chorus_drop' | 'climax_bridge';
      timestampSec: number;
      base64Audio: string;
      energyRms: number;
    }>;
    vocalOnsetEstimateSec: number;
    detectedBpm: number;
    durationSec: number;
    fingerprint?: string;
    fingerprintHash?: string;
    acoustIdMatch?: { matched: boolean; title?: string; artist?: string; album?: string; score?: number };
    hpssMetrics?: { hprRatio: number; transientDensity: number };
    waveformPeaks?: number[];
  }> {
    let tempCtx: AudioContext | null = null;
    try {
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      tempCtx = new AudioCtxClass();

      let arrayBuffer: ArrayBuffer;
      if (typeof audioSrc === 'string') {
        const res = await fetch(audioSrc);
        arrayBuffer = await res.arrayBuffer();
      } else {
        arrayBuffer = await audioSrc.arrayBuffer();
      }

      const audioBuffer = await tempCtx.decodeAudioData(arrayBuffer);
      const totalDuration = audioBuffer.duration;
      const channelData = audioBuffer.getChannelData(0);
      const srcSampleRate = audioBuffer.sampleRate;

      // Extract and cache lightweight waveform peaks vector (64 bins)
      const waveformPeaks = waveformCache.extractPeaksFromSamples(channelData, 64);

      // 1. Calculate vocal onset estimation (energy burst above threshold after initial silence)
      let vocalOnsetSec = 0;
      const windowSize = Math.floor(srcSampleRate * 0.05); // 50ms windows
      const totalWindows = Math.floor(Math.min(totalDuration, 45) * (srcSampleRate / windowSize));
      let maxInitialEnergy = 0;

      for (let w = 0; w < totalWindows; w++) {
        let sum = 0;
        const startIdx = w * windowSize;
        for (let j = 0; j < windowSize; j++) {
          const sample = channelData[startIdx + j] || 0;
          sum += sample * sample;
        }
        const rms = Math.sqrt(sum / windowSize);
        if (w < 10) {
          maxInitialEnergy = Math.max(maxInitialEnergy, rms);
        } else if (rms > Math.max(0.04, maxInitialEnergy * 2.5) && vocalOnsetSec === 0) {
          vocalOnsetSec = Math.round((w * windowSize) / srcSampleRate * 10) / 10;
          break;
        }
      }

      // Default fallback if onset wasn't sharply differentiated
      if (vocalOnsetSec === 0) {
        vocalOnsetSec = Math.min(8.0, Math.max(1.5, Math.round(totalDuration * 0.04 * 10) / 10));
      }

      // 2. Estimate rough BPM using peak energy autocorrelation
      let detectedBpm = 120;
      try {
        const bpmSearchDuration = Math.min(30, totalDuration);
        const bpmSamples = Math.floor(bpmSearchDuration * srcSampleRate);
        const downsampleFactor = 4;
        const downsampledLength = Math.floor(bpmSamples / downsampleFactor);
        const downsampled = new Float32Array(downsampledLength);
        for (let i = 0; i < downsampledLength; i++) {
          downsampled[i] = Math.abs(channelData[i * downsampleFactor] || 0);
        }

        const minLag = Math.floor((srcSampleRate / downsampleFactor) * (60 / 180)); // 180 BPM
        const maxLag = Math.floor((srcSampleRate / downsampleFactor) * (60 / 70));  // 70 BPM
        let bestCorrelation = 0;
        let bestLag = 0;

        for (let lag = minLag; lag < maxLag; lag += 2) {
          let sum = 0;
          for (let i = 0; i < downsampledLength - lag; i += 8) {
            sum += downsampled[i] * downsampled[i + lag];
          }
          if (sum > bestCorrelation) {
            bestCorrelation = sum;
            bestLag = lag;
          }
        }

        if (bestLag > 0) {
          const calculatedBpm = Math.round((60 * (srcSampleRate / downsampleFactor)) / bestLag);
          if (calculatedBpm >= 65 && calculatedBpm <= 185) {
            detectedBpm = calculatedBpm;
          }
        }
      } catch (e) {
        console.warn('BPM autocorrelation fallback:', e);
      }

      // 3. Extract robust 6-second audio slices (at 15%, 50%, 75% mark) at 16kHz mono with Studio DSP & HPSS
      const targetSampleRate = 16000;
      const actualSliceDuration = Math.min(6.0, Math.max(3.0, sliceDurationSec));
      const points: Array<{ label: 'intro_verse' | 'chorus_drop' | 'climax_bridge'; ratio: number }> = [
        { label: 'intro_verse', ratio: 0.15 },
        { label: 'chorus_drop', ratio: 0.50 },
        { label: 'climax_bridge', ratio: 0.75 },
      ];

      const snippets: Array<{
        label: 'intro_verse' | 'chorus_drop' | 'climax_bridge';
        timestampSec: number;
        base64Audio: string;
        energyRms: number;
      }> = [];

      let combinedHprRatio = 1.0;
      let combinedTransientDensity = 0;
      let precisePercussiveBpm = detectedBpm;

      for (const pt of points) {
        const sliceStartSec = Math.max(0, Math.min(totalDuration - actualSliceDuration, totalDuration * pt.ratio));
        const sliceDuration = Math.min(actualSliceDuration, Math.max(0.5, totalDuration - sliceStartSec));

        const offlineRenderCtx = new OfflineAudioContext(1, targetSampleRate * sliceDuration, targetSampleRate);
        const bufferSource = offlineRenderCtx.createBufferSource();
        bufferSource.buffer = audioBuffer;

        // Apply Studio DSP Filter Graph: 80Hz Highpass + 10kHz Lowpass + 2.8kHz Vocal EQ + Dynamics Compressor
        const dspOutput = setupAcousticDspFilterGraph(offlineRenderCtx, bufferSource);
        dspOutput.connect(offlineRenderCtx.destination);
        bufferSource.start(0, sliceStartSec, sliceDuration);

        const renderedSlice = await offlineRenderCtx.startRendering();
        const rawSliceSamples = renderedSlice.getChannelData(0);

        // Apply Harmonic-Percussive Source Separation (HPSS) to isolate clean vocals and chord progressions
        const hpssResult = separateHarmonicPercussive(rawSliceSamples, targetSampleRate);
        combinedHprRatio = (combinedHprRatio + hpssResult.hprRatio) / 2;
        combinedTransientDensity = Math.max(combinedTransientDensity, hpssResult.transientDensity);

        // If chorus or climax, refine BPM from the isolated percussive transients
        if (pt.label === 'chorus_drop') {
          const refinedBpm = detectPreciseBpmFromPercussive(hpssResult.percussiveSamples, targetSampleRate);
          if (refinedBpm >= 65 && refinedBpm <= 185) {
            precisePercussiveBpm = refinedBpm;
          }
        }

        // Normalize the isolated harmonic (vocal/melody) audio samples to target -0.8 dBFS peak
        const normalizedHarmonicSamples = normalizeAudio(hpssResult.harmonicSamples);

        // Compute RMS
        let sum = 0;
        for (let i = 0; i < normalizedHarmonicSamples.length; i++) {
          sum += normalizedHarmonicSamples[i] * normalizedHarmonicSamples[i];
        }
        const energyRms = Math.round(Math.sqrt(sum / normalizedHarmonicSamples.length) * 100) / 100;

        const wavBlob = this.encodeWAV(normalizedHarmonicSamples, targetSampleRate);
        const base64 = await this.blobToBase64(wavBlob);

        snippets.push({
          label: pt.label,
          timestampSec: Math.round(sliceStartSec * 10) / 10,
          base64Audio: base64.replace(/^data:audio\/\w+;base64,/, ''),
          energyRms,
        });
      }

      // 4. Generate Chromaprint acoustic fingerprint hash and query AcoustID
      let acoustIdMatch: { matched: boolean; title?: string; artist?: string; album?: string; score?: number } = { matched: false };
      let chromaprintFingerprint = '';
      let fingerprintHash = '';
      try {
        const fpResult = generateChromaprintFingerprint(channelData, srcSampleRate, totalDuration);
        chromaprintFingerprint = fpResult.fingerprint;
        fingerprintHash = fpResult.fingerprintHash || computeFingerprintHash(fpResult.fingerprint, fpResult.duration);
        acoustIdMatch = await queryAcoustId(fpResult.fingerprint, fpResult.duration);
      } catch (fpErr) {
        console.warn('Chromaprint/AcoustID generation error:', fpErr);
      }

      return {
        snippets,
        vocalOnsetEstimateSec: vocalOnsetSec,
        detectedBpm: precisePercussiveBpm,
        durationSec: Math.round(totalDuration),
        fingerprint: chromaprintFingerprint,
        fingerprintHash,
        acoustIdMatch,
        waveformPeaks,
        hpssMetrics: {
          hprRatio: Math.round(combinedHprRatio * 100) / 100,
          transientDensity: Math.round(combinedTransientDensity * 10) / 10,
        },
      };
    } catch (err) {
      console.warn('Multi-point acoustic analysis fallback:', err);
      return {
        snippets: [],
        vocalOnsetEstimateSec: 4.0,
        detectedBpm: 120,
        durationSec: 180,
        fingerprint: '',
        fingerprintHash: '',
        acoustIdMatch: { matched: false },
        waveformPeaks: [],
        hpssMetrics: { hprRatio: 1.0, transientDensity: 0 },
      };
    } finally {
      if (tempCtx) {
        try {
          tempCtx.close();
        } catch {}
      }
    }
  }

  private encodeWAV(samples: Float32Array, sampleRate: number): Blob {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);

    const writeString = (offset: number, string: string) => {
      for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
      }
    };

    // RIFF chunk descriptor
    writeString(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    writeString(8, 'WAVE');
    // fmt sub-chunk
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, 1, true); // 1 channel
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // byte rate
    view.setUint16(32, 2, true); // block align
    view.setUint16(34, 16, true); // bits per sample
    // data sub-chunk
    writeString(36, 'data');
    view.setUint32(40, samples.length * 2, true);

    // Write PCM samples
    let offset = 44;
    for (let i = 0; i < samples.length; i++, offset += 2) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }

    return new Blob([buffer], { type: 'audio/wav' });
  }

  getAudioDiagnostics(): {
    state: AudioContextState | 'uninitialized';
    sampleRate: number;
    baseLatency?: number;
    outputLatency?: number;
    currentTime: number;
  } {
    if (!this.ctx) {
      return {
        state: 'uninitialized',
        sampleRate: 44100,
        currentTime: 0,
      };
    }
    return {
      state: this.ctx.state,
      sampleRate: this.ctx.sampleRate,
      baseLatency: (this.ctx as any).baseLatency,
      outputLatency: (this.ctx as any).outputLatency,
      currentTime: this.ctx.currentTime,
    };
  }

  private blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
}

export const audioEngine = new WebAudioEngine();
