/**
 * Digital Signal Processing (DSP) & Acoustic Enhancement Engine
 * Implements:
 * 1. Harmonic-Percussive Source Separation (HPSS) using STFT median filtering
 * 2. 80Hz Highpass + 10,000Hz Lowpass + Vocal Presence Peaking EQ
 * 3. Studio Dynamics Compression & RMS / Peak Normalization
 * 4. High-Precision Percussive Transient BPM Detection
 */

export interface HpssResult {
  harmonicSamples: Float32Array;
  percussiveSamples: Float32Array;
  hprRatio: number; // Ratio of harmonic to percussive energy (>1 = vocal/instrumental heavy)
  transientDensity: number; // transients per second
}

/**
 * Harmonic-Percussive Source Separation (HPSS) algorithm.
 * Uses Short-Time Fourier Transform (STFT) with 2D median filtering.
 * Horizontal lines in spectrogram = Harmonic tones (vocals, synths, strings).
 * Vertical lines in spectrogram = Percussive transients (drums, claps, beat onsets).
 */
export function separateHarmonicPercussive(
  samples: Float32Array,
  sampleRate: number
): HpssResult {
  const N = 512; // FFT window size
  const hopSize = 256; // 50% overlap
  const numFrames = Math.floor((samples.length - N) / hopSize);

  if (numFrames < 4) {
    return {
      harmonicSamples: new Float32Array(samples),
      percussiveSamples: new Float32Array(samples.length),
      hprRatio: 1.0,
      transientDensity: 0,
    };
  }

  // Pre-calculate Hann window
  const window = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
  }

  const numBins = N / 2 + 1;
  const specMag: Float32Array[] = [];
  const specReal: Float32Array[] = [];
  const specImag: Float32Array[] = [];

  // 1. Compute STFT magnitude & phase
  for (let f = 0; f < numFrames; f++) {
    const frameStart = f * hopSize;
    const real = new Float32Array(numBins);
    const imag = new Float32Array(numBins);
    const mag = new Float32Array(numBins);

    // Simple Real-FFT approximation for STFT bins
    for (let k = 0; k < numBins; k++) {
      let r = 0;
      let im = 0;
      const omega = (2 * Math.PI * k) / N;
      // Stride calculation for fast DSP execution
      const step = k > 32 ? 2 : 1;
      for (let n = 0; n < N; n += step) {
        const s = (samples[frameStart + n] || 0) * window[n] * step;
        r += s * Math.cos(omega * n);
        im -= s * Math.sin(omega * n);
      }
      real[k] = r;
      imag[k] = im;
      mag[k] = Math.sqrt(r * r + im * im);
    }
    specReal.push(real);
    specImag.push(imag);
    specMag.push(mag);
  }

  // 2. 2D Median filtering:
  // Harmonic filter: median across time frames (e.g. 5 frames wide)
  // Percussive filter: median across frequency bins (e.g. 5 bins wide)
  const timeKernel = 5;
  const freqKernel = 5;
  const halfTime = Math.floor(timeKernel / 2);
  const halfFreq = Math.floor(freqKernel / 2);

  const harmMag: Float32Array[] = [];
  const percMag: Float32Array[] = [];

  let totalHarmEnergy = 0;
  let totalPercEnergy = 0;

  for (let f = 0; f < numFrames; f++) {
    const hFrame = new Float32Array(numBins);
    const pFrame = new Float32Array(numBins);

    for (let k = 0; k < numBins; k++) {
      // Median over time (horizontal)
      const timeVals: number[] = [];
      for (let dt = -halfTime; dt <= halfTime; dt++) {
        const tf = Math.max(0, Math.min(numFrames - 1, f + dt));
        timeVals.push(specMag[tf][k]);
      }
      timeVals.sort((a, b) => a - b);
      const medTime = timeVals[Math.floor(timeVals.length / 2)] || 0;

      // Median over frequency (vertical)
      const freqVals: number[] = [];
      for (let df = -halfFreq; df <= halfFreq; df++) {
        const kf = Math.max(0, Math.min(numBins - 1, k + df));
        freqVals.push(specMag[f][kf]);
      }
      freqVals.sort((a, b) => a - b);
      const medFreq = freqVals[Math.floor(freqVals.length / 2)] || 0;

      // Soft Wiener-style masking
      const hVal = medTime * medTime;
      const pVal = medFreq * medFreq;
      const denom = hVal + pVal + 1e-7;

      const harmMask = hVal / denom;
      const percMask = pVal / denom;

      hFrame[k] = harmMask;
      pFrame[k] = percMask;

      totalHarmEnergy += (specMag[f][k] * harmMask) ** 2;
      totalPercEnergy += (specMag[f][k] * percMask) ** 2;
    }

    harmMag.push(hFrame);
    percMag.push(pFrame);
  }

  // 3. Inverse STFT with Overlap-Add to synthesize time-domain signals
  const harmonicSamples = new Float32Array(samples.length);
  const percussiveSamples = new Float32Array(samples.length);

  for (let f = 0; f < numFrames; f++) {
    const frameStart = f * hopSize;
    const hMask = harmMag[f];
    const pMask = percMag[f];
    const real = specReal[f];
    const imag = specImag[f];

    for (let n = 0; n < N; n++) {
      let hVal = 0;
      let pVal = 0;
      // Inverse discrete sum
      for (let k = 0; k < numBins; k += 2) {
        const omega = (2 * Math.PI * k * n) / N;
        const cos = Math.cos(omega) * 2;
        const sin = Math.sin(omega) * 2;

        const hr = real[k] * hMask[k];
        const hi = imag[k] * hMask[k];
        hVal += hr * cos - hi * sin;

        const pr = real[k] * pMask[k];
        const pi = imag[k] * pMask[k];
        pVal += pr * cos - pi * sin;
      }

      const w = window[n] / N;
      if (frameStart + n < samples.length) {
        harmonicSamples[frameStart + n] += hVal * w;
        percussiveSamples[frameStart + n] += pVal * w;
      }
    }
  }

  // Transient counting for rhythm density
  let transientCount = 0;
  const transientThreshold = 0.15;
  for (let i = 1; i < percussiveSamples.length - 1; i++) {
    if (
      percussiveSamples[i] > transientThreshold &&
      percussiveSamples[i] > percussiveSamples[i - 1] &&
      percussiveSamples[i] > percussiveSamples[i + 1]
    ) {
      transientCount++;
    }
  }

  const durationSec = samples.length / sampleRate;
  const transientDensity = Math.round((transientCount / Math.max(1, durationSec)) * 10) / 10;
  const hprRatio = Math.round((totalHarmEnergy / Math.max(1, totalPercEnergy)) * 100) / 100;

  return {
    harmonicSamples,
    percussiveSamples,
    hprRatio,
    transientDensity,
  };
}

/**
 * Normalizes PCM audio to target peak (-0.8 dBFS = ~0.912) and boosts quiet audio.
 */
export function normalizeAudio(samples: Float32Array, targetPeak: number = 0.912): Float32Array {
  let maxAbs = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > maxAbs) maxAbs = abs;
  }

  if (maxAbs < 0.001) {
    return samples; // Silence
  }

  const gain = Math.min(6.0, targetPeak / maxAbs); // Max 6x boost to prevent background noise explosion
  const normalized = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i] * gain;
    normalized[i] = Math.max(-1, Math.min(1, s));
  }

  return normalized;
}

/**
 * Sets up a studio DSP filter graph for OfflineAudioContext:
 * - Highpass at 80Hz (cuts rumble, DC, mic thump)
 * - Lowpass at 10,000Hz (cuts digital harshness & hiss)
 * - Peaking EQ at 2,800Hz (+3.5dB vocal presence boost)
 * - Dynamics Compressor (-24dB threshold, 4:1 ratio)
 */
export function setupAcousticDspFilterGraph(
  ctx: OfflineAudioContext,
  source: AudioNode
): AudioNode {
  // 1. High-pass filter at 80Hz (Q = 0.707 Butterworth)
  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 80;
  highpass.Q.value = 0.707;

  // 2. Low-pass filter at 10,000Hz (Q = 0.707)
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 10000;
  lowpass.Q.value = 0.707;

  // 3. Vocal presence peak filter at 2,800Hz (+3.5dB gain)
  const vocalPresence = ctx.createBiquadFilter();
  vocalPresence.type = 'peaking';
  vocalPresence.frequency.value = 2800;
  vocalPresence.gain.value = 3.5;
  vocalPresence.Q.value = 1.0;

  // 4. Studio Dynamics Compressor
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -24;
  compressor.knee.value = 12;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.25;

  source.connect(highpass);
  highpass.connect(lowpass);
  lowpass.connect(vocalPresence);
  vocalPresence.connect(compressor);

  return compressor;
}

/**
 * Estimates precise BPM from isolated percussive transient stem using autocorrelation.
 */
export function detectPreciseBpmFromPercussive(
  percussiveSamples: Float32Array,
  sampleRate: number
): number {
  try {
    const downsampleFactor = 4;
    const downSampledLen = Math.floor(percussiveSamples.length / downsampleFactor);
    const envelope = new Float32Array(downSampledLen);

    for (let i = 0; i < downSampledLen; i++) {
      envelope[i] = Math.abs(percussiveSamples[i * downsampleFactor] || 0);
    }

    const effSampleRate = sampleRate / downsampleFactor;
    const minBpm = 65;
    const maxBpm = 185;
    const minLag = Math.floor((effSampleRate * 60) / maxBpm);
    const maxLag = Math.floor((effSampleRate * 60) / minBpm);

    let maxCorrelation = 0;
    let bestLag = 0;

    for (let lag = minLag; lag < maxLag; lag += 2) {
      let sum = 0;
      for (let i = 0; i < downSampledLen - lag; i += 4) {
        sum += envelope[i] * envelope[i + lag];
      }
      if (sum > maxCorrelation) {
        maxCorrelation = sum;
        bestLag = lag;
      }
    }

    if (bestLag > 0) {
      const bpm = Math.round((effSampleRate * 60) / bestLag);
      if (bpm >= minBpm && bpm <= maxBpm) {
        return bpm;
      }
    }
  } catch (err) {
    console.warn('Precise percussive BPM error:', err);
  }
  return 120;
}
