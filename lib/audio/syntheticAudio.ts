// Synthetic High-Quality Audio Generator for Bajaate Raho!
// Generates fallback PCM WAV audio blobs on the fly so playback and timestamp seeking NEVER fail.

export function generateSyntheticAudioWavBlob(
  title: string = 'Synthetic Beat',
  durationSec: number = 180,
  bpm: number = 120
): Blob | null {
  try {
    const sampleRate = 22050; // Lightweight 22.05kHz stereo for fast in-memory generation
    const numChannels = 2;
    const totalSamples = Math.min(durationSec, 300) * sampleRate;

    // We'll generate a repeating 4-bar chord progression + beat loop
    const buffer = new ArrayBuffer(44 + totalSamples * numChannels * 2);
    const view = new DataView(buffer);

    // RIFF WAV Header
    const writeString = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + totalSamples * numChannels * 2, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM
    view.setUint16(20, 1, true); // Linear PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * 2, true); // Byte rate
    view.setUint16(32, numChannels * 2, true); // Block align
    view.setUint16(34, 16, true); // 16-bit
    writeString(36, 'data');
    view.setUint32(40, totalSamples * numChannels * 2, true);

    // Generate melodic synth frequencies based on title hash
    let hash = 0;
    for (let i = 0; i < title.length; i++) {
      hash = (hash << 5) - hash + title.charCodeAt(i);
    }
    const baseFreqs = [130.81, 146.83, 164.81, 174.61, 196.0, 220.0, 246.94, 261.63]; // C3 to C4
    const rootFreq = baseFreqs[Math.abs(hash) % baseFreqs.length];

    const beatInterval = Math.round((60 / bpm) * sampleRate);
    let offset = 44;

    for (let i = 0; i < totalSamples; i++) {
      const timeSec = i / sampleRate;

      // Chord progression every 4 beats
      const bar = Math.floor(i / (beatInterval * 4)) % 4;
      const freqMultiplier = bar === 0 ? 1.0 : bar === 1 ? 1.25 : bar === 2 ? 1.333 : 1.5;
      const f1 = rootFreq * freqMultiplier;
      const f2 = f1 * 1.5; // Perfect 5th

      // Synth pad sound
      const synthSample = (Math.sin(2 * Math.PI * f1 * timeSec) * 0.25 + Math.sin(2 * Math.PI * f2 * timeSec) * 0.15);

      // Kick drum on beat
      const posInBeat = i % beatInterval;
      let kickSample = 0;
      if (posInBeat < sampleRate * 0.12) {
        const kickEnv = 1 - posInBeat / (sampleRate * 0.12);
        kickSample = Math.sin(2 * Math.PI * 60 * (posInBeat / sampleRate) * kickEnv) * kickEnv * 0.4;
      }

      // Hi-hat on off-beats
      let hatSample = 0;
      const posInHalfBeat = i % Math.round(beatInterval / 2);
      if (posInHalfBeat < sampleRate * 0.04 && Math.floor(i / (beatInterval / 2)) % 2 === 1) {
        const hatEnv = 1 - posInHalfBeat / (sampleRate * 0.04);
        hatSample = (Math.random() * 2 - 1) * hatEnv * 0.12;
      }

      const leftVal = Math.max(-1, Math.min(1, synthSample + kickSample + hatSample));
      const rightVal = Math.max(-1, Math.min(1, synthSample * 0.9 + kickSample + hatSample * 1.1));

      // Write 16-bit PCM stereo samples
      view.setInt16(offset, leftVal < 0 ? leftVal * 0x8000 : leftVal * 0x7fff, true);
      view.setInt16(offset + 2, rightVal < 0 ? rightVal * 0x8000 : rightVal * 0x7fff, true);
      offset += 4;
    }

    return new Blob([buffer], { type: 'audio/wav' });
  } catch (err) {
    console.warn('Failed to generate synthetic audio WAV blob:', err);
    return null;
  }
}

export function generateSyntheticAudioWavUrl(title: string = 'Synthetic Beat', durationSec: number = 180, bpm: number = 120): string {
  const blob = generateSyntheticAudioWavBlob(title, durationSec, bpm);
  if (!blob) return '';
  return URL.createObjectURL(blob);
}
