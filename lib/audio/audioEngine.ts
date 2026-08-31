// Web Audio API Engine for Bajaate Raho!
import { EqualizerPreset } from '@/types/audio';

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
];

export class WebAudioEngine {
  private ctx: AudioContext | null = null;
  private audioElement: HTMLAudioElement | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private compressorNode: DynamicsCompressorNode | null = null;
  private gainNode: GainNode | null = null;
  private normalizerGainNode: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private isKaraokeEnabled: boolean = false;
  private isNormalized: boolean = true;
  private isEqEnabled: boolean = true;

  // Vocal suppression nodes
  private karaokeSplitter: ChannelSplitterNode | null = null;
  private karaokeMerger: ChannelMergerNode | null = null;
  private karaokeInverter: GainNode | null = null;

  constructor() {
    // Lazy initialize on user gesture
  }

  public init(audioEl: HTMLAudioElement) {
    if (this.ctx && this.audioElement === audioEl) return;
    this.audioElement = audioEl;

    try {
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtxClass();

      // Create nodes
      this.sourceNode = this.ctx.createMediaElementSource(audioEl);
      this.gainNode = this.ctx.createGain();
      this.normalizerGainNode = this.ctx.createGain();
      this.compressorNode = this.ctx.createDynamicsCompressor();

      // Configure compressor for transparent volume normalization
      this.compressorNode.threshold.setValueAtTime(-18, this.ctx.currentTime);
      this.compressorNode.knee.setValueAtTime(12, this.ctx.currentTime);
      this.compressorNode.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.compressorNode.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressorNode.release.setValueAtTime(0.25, this.ctx.currentTime);

      // Analyser for real-time visualization
      this.analyserNode = this.ctx.createAnalyser();
      this.analyserNode.fftSize = 256;
      this.analyserNode.smoothingTimeConstant = 0.8;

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
        filter.gain.setValueAtTime(0, this.ctx!.currentTime);
        return filter;
      });

      this.rebuildAudioGraph();
    } catch (err) {
      console.warn('AudioContext initialization failed or already initialized', err);
    }
  }

  public resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch((e) => console.warn('Could not resume audio context:', e));
    }
  }

  public rebuildAudioGraph() {
    if (!this.ctx || !this.sourceNode || !this.gainNode || !this.analyserNode || !this.normalizerGainNode || !this.compressorNode) return;

    try {
      this.sourceNode.disconnect();
      this.gainNode.disconnect();
      this.normalizerGainNode.disconnect();
      this.compressorNode.disconnect();
      this.analyserNode.disconnect();
      this.eqFilters.forEach((f) => f.disconnect());

      // Audio Graph flow:
      // Source -> [EQ Chain] -> [Normalizer / Compressor] -> Master Gain -> Analyser -> Destination
      let currentNode: AudioNode = this.sourceNode;

      if (this.isEqEnabled && this.eqFilters.length > 0) {
        currentNode.connect(this.eqFilters[0]);
        for (let i = 0; i < this.eqFilters.length - 1; i++) {
          this.eqFilters[i].connect(this.eqFilters[i + 1]);
        }
        currentNode = this.eqFilters[this.eqFilters.length - 1];
      }

      if (this.isNormalized) {
        currentNode.connect(this.compressorNode);
        this.compressorNode.connect(this.normalizerGainNode);
        currentNode = this.normalizerGainNode;
      }

      currentNode.connect(this.gainNode);
      this.gainNode.connect(this.analyserNode);
      this.analyserNode.connect(this.ctx.destination);
    } catch (err) {
      console.warn('Error connecting audio graph:', err);
    }
  }

  public setEqGains(gains: number[]) {
    if (!this.ctx || this.eqFilters.length === 0) return;
    gains.forEach((gain, i) => {
      if (this.eqFilters[i]) {
        this.eqFilters[i].gain.setValueAtTime(gain, this.ctx!.currentTime);
      }
    });
  }

  public setEqEnabled(enabled: boolean) {
    this.isEqEnabled = enabled;
    this.rebuildAudioGraph();
  }

  public setVolumeNormalization(enabled: boolean, targetLUFS: number = -14) {
    this.isNormalized = enabled;
    if (this.ctx && this.normalizerGainNode) {
      // Approximate gain adjustment for LUFS target
      const lufsDelta = targetLUFS - (-14);
      const gainFactor = Math.pow(10, lufsDelta / 20);
      this.normalizerGainNode.gain.setValueAtTime(enabled ? gainFactor : 1.0, this.ctx.currentTime);
    }
    this.rebuildAudioGraph();
  }

  public setMasterVolume(vol: number) {
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime);
      this.gainNode.gain.setValueAtTime(Math.max(0, Math.min(1, vol)), this.ctx.currentTime);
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

  public getVisualizerData(): { frequencyData: Uint8Array; waveData: Uint8Array } {
    if (!this.analyserNode) {
      return {
        frequencyData: new Uint8Array(64).fill(0),
        waveData: new Uint8Array(64).fill(128),
      };
    }
    const freq = new Uint8Array(this.analyserNode.frequencyBinCount);
    const wave = new Uint8Array(this.analyserNode.frequencyBinCount);
    this.analyserNode.getByteFrequencyData(freq);
    this.analyserNode.getByteTimeDomainData(wave);
    return { frequencyData: freq, waveData: wave };
  }

  /**
   * Extract 5-10 second audio snippet as base64 PCM/WAV for AI Fingerprinting
   */
  public async extractAudioSnippet(audioSrc: string | Blob, durationSeconds: number = 8): Promise<{ base64Audio: string; sampleRate: number; channels: number }> {
    try {
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const offlineCtx = new AudioCtxClass();

      let arrayBuffer: ArrayBuffer;
      if (typeof audioSrc === 'string') {
        const res = await fetch(audioSrc);
        arrayBuffer = await res.arrayBuffer();
      } else {
        arrayBuffer = await audioSrc.arrayBuffer();
      }

      const audioBuffer = await offlineCtx.decodeAudioData(arrayBuffer);
      const targetDuration = Math.min(durationSeconds, audioBuffer.duration);
      const sampleRate = 16000; // Optimal 16kHz for AI speech/audio model
      const offlineRenderCtx = new OfflineAudioContext(1, sampleRate * targetDuration, sampleRate);

      const bufferSource = offlineRenderCtx.createBufferSource();
      bufferSource.buffer = audioBuffer;
      bufferSource.connect(offlineRenderCtx.destination);
      bufferSource.start(0, 0, targetDuration);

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
