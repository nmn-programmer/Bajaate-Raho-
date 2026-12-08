// Media Health Inspector and Auto-Fixer Engine for Bajaate Raho!
// Detects unplayable formats (ALAC, CAF, missing MIME types, corrupt headers),
// transcodes unsupported audio buffers into standard WAV/PCM Blobs via Web Audio API,
// and resolves console warnings and playback failures automatically.

import { Track } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { objectUrlRegistry } from '@/lib/storage/objectUrlRegistry';
import { extractAudioMetadata, parseLrcLyrics } from '@/lib/audio/tagParser';
import { notify } from '@/lib/toast';
import { globalState, updateState } from '@/lib/store/core';
import { safeEncodeURIComponent } from '@/lib/utils/safeUri';
import { fetchBinaryThroughTauri, resolveYouTubeAudioStreamUrl } from '@/lib/remote/youtubeClient';

export interface MediaHealthDiagnostic {
  trackId: string;
  title: string;
  artist: string;
  health: 'healthy' | 'warning' | 'corrupt' | 'unsupported';
  healthScore: number; // 0 - 100
  codec: string;
  container: string;
  mimeType: string;
  fileSizeMb: number;
  durationSec: number;
  issues: string[];
  repaired: boolean;
  canAutoFix: boolean;
  canNativeTranscode?: boolean;
  probeError?: string;
  nativeStatus?: 'missing' | 'unreadable' | 'tagsOnly' | 'truncatedTag' | 'empty' | 'noAudio' | 'inspectionUnavailable' | 'unsupported' | 'decodable';
  statusLabel?: string;
  technicalDetails?: string;
}

export interface AudioRepairResult {
  success: boolean;
  message: string;
  repairedTrack?: Track;
  outcome: 'repaired' | 'metadata_updated' | 'unchanged' | 'failed';
  warnings?: string[];
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

export interface AudioRepairOptions {
  /** User-authorized conversion to a new FLAC; the original stays on disk. */
  nativeTranscode?: boolean;
  signal?: AbortSignal;
}

const errorMessage = (error: unknown) => typeof error === 'string' ? error : error instanceof Error ? error.message : String(error);

export async function persistUpdatedAudioTrack(track: Track): Promise<void> {
  await audioStorage.updateTrack(track);
  const replace = (existing: Track) => existing.id === track.id ? { ...existing, ...track } : existing;
  updateState({
    tracks: globalState.tracks.map(replace),
    queue: globalState.queue.map(replace),
    history: globalState.history.map(replace),
    currentTrack: globalState.currentTrack ? replace(globalState.currentTrack) : null,
  });
  await audioStorage.saveQueueState({
    queue: globalState.queue, currentTrackId: globalState.currentTrack?.id || null,
    currentTime: globalState.currentTime, activeTab: globalState.activeTab,
    libraryTrackIds: globalState.tracks.map((entry) => entry.id),
  });
}

/**
 * Converts an AudioBuffer (decoded PCM samples) into a standard 16-bit 44.1kHz WAV Blob.
 * Used to transcode unsupported codecs (ALAC, CAF, raw PCM WAVs, corrupt MP3s)
 * into a format guaranteed to play in 100% of browsers.
 */
export function audioBufferToWavBlob(audioBuffer: AudioBuffer): Blob {
  const numChannels = audioBuffer.numberOfChannels;
  const sampleRate = audioBuffer.sampleRate;
  const length = audioBuffer.length;
  const bytesPerSample = 2; // 16-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // Write ASCII string helper
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF Chunk
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');

  // fmt Sub-chunk
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true); // AudioFormat (1 = PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample (16)

  // data Sub-chunk
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  // Interleave audio channel data and write 16-bit signed PCM integers
  const channelData: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channelData.push(audioBuffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channelData[c][i]));
      const int16Sample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, int16Sample, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Inspect Magic Bytes of an ArrayBuffer to identify format & proper MIME type.
 */
export function detectAudioContainerAndMime(bytes: Uint8Array): { container: string; codec: string; mimeType: string } {
  if (!bytes || bytes.length < 4) {
    return { container: 'Unknown', codec: 'Unknown', mimeType: 'audio/mpeg' };
  }

  // FLAC
  if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
    return { container: 'FLAC', codec: 'FLAC Lossless', mimeType: 'audio/flac' };
  }

  // WAV / RIFF
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    return { container: 'WAV/RIFF', codec: 'PCM Audio', mimeType: 'audio/wav' };
  }

  // OGG / Opus
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
    return { container: 'OGG Container', codec: 'Vorbis / Opus', mimeType: 'audio/ogg' };
  }

  // MP4 / M4A / AAC / ALAC (ftyp or moov box)
  if (bytes.length >= 8) {
    const ftyp = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    if (ftyp === 'ftyp' || ftyp === 'moov') {
      // Check for ALAC vs AAC atom
      let isAlac = false;
      const scanLimit = Math.min(bytes.length - 4, 1024);
      for (let i = 0; i < scanLimit; i++) {
        if (
          bytes[i] === 0x61 &&
          bytes[i + 1] === 0x6c &&
          bytes[i + 2] === 0x61 &&
          bytes[i + 3] === 0x63
        ) {
          isAlac = true;
          break;
        }
      }
      return {
        container: 'M4A MP4',
        codec: isAlac ? 'ALAC (Apple Lossless)' : 'AAC Audio',
        mimeType: 'audio/mp4',
      };
    }
  }

  // CAF (Core Audio Format - iOS)
  if (bytes[0] === 0x63 && bytes[1] === 0x61 && bytes[2] === 0x66 && bytes[3] === 0x66) {
    return { container: 'CAF', codec: 'Apple Core Audio', mimeType: 'audio/x-caf' };
  }

  // ID3 or MP3 Frame Sync (0xFF 0xFB / 0xFF 0xF3 / 0xFF 0xF2)
  if (
    (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
    (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
  ) {
    return { container: 'MP3', codec: 'MPEG Layer 3', mimeType: 'audio/mpeg' };
  }

  return { container: 'Audio Stream', codec: 'Generic Audio', mimeType: 'audio/mpeg' };
}


const MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg', flac: 'audio/flac', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac',
  ogg: 'audio/ogg', opus: 'audio/ogg', wma: 'audio/x-ms-wma', aiff: 'audio/aiff', alac: 'audio/mp4',
};

const fmtDur = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

/**
 * Tauri / desktop tracks live on disk and are streamed by Rust (or via the asset protocol).
 * There is NO permission prompt and no blob in IndexedDB for them, so health is judged by asking
 * Rust about the actual file instead of looking for a cached blob.
 */
async function diagnoseNativeLocalTrack(track: Track): Promise<MediaHealthDiagnostic> {
  const { desktopBridge } = await import('@/lib/native/desktopBridge');
  let probe: Awaited<ReturnType<typeof desktopBridge.probeLocalFile>> = null;
  let probeError: string | undefined;
  try { probe = await desktopBridge.probeLocalFile(track, { throwOnError: true }); }
  catch (error) { probeError = errorMessage(error); }
  let ffprobe: Awaited<ReturnType<typeof desktopBridge.diagnoseLocalFileWithFfprobe>> | undefined;
  // Rodio's decoder does not cover every M4A codec. FFprobe is an independent read-only fallback.
  if (!probe || (probe.exists && probe.readable && !probe.nativeDecodable && !(probe as { payloadStatus?: string }).payloadStatus && probe.fileSize !== 0)) {
    try { ffprobe = await desktopBridge.diagnoseLocalFileWithFfprobe(track); }
    catch (error) { probeError = [probeError, `FFprobe: ${errorMessage(error)}`].filter(Boolean).join(' '); }
  }

  const ext = (probe?.format || track.format || '').toLowerCase();
  const payload = probe?.payloadStatus;
  const audioConfirmed = Boolean(ffprobe && ffprobe.audioStreams > 0);
  let nativeStatus: NonNullable<MediaHealthDiagnostic['nativeStatus']>;
  let issue: string;
  let health: MediaHealthDiagnostic['health'] = 'corrupt';
  let healthScore = 0;
  let statusLabel: string;
  if (probe && !probe.exists) {
    nativeStatus = 'missing'; statusLabel = 'File missing';
    issue = 'The linked file is missing. Reconnect the drive or choose its current location.';
  } else if (probe && !probe.readable) {
    nativeStatus = 'unreadable'; statusLabel = 'Cannot read file';
    issue = 'The file cannot be read. Check drive access and file permissions, then scan again.';
  } else if (payload || probe?.fileSize === 0) {
    nativeStatus = payload || 'empty';
    statusLabel = nativeStatus === 'tagsOnly' ? 'Tags only' : nativeStatus === 'truncatedTag' ? 'Incomplete file' : 'Empty file';
    issue = nativeStatus === 'tagsOnly' ? 'This file contains tags but no audio payload. Choose a complete audio file.'
      : nativeStatus === 'truncatedTag' ? 'The metadata tag is cut off. Choose a complete copy of the audio file.'
      : 'This file is empty. Choose a complete audio file.';
  } else if (probe?.nativeDecodable) {
    nativeStatus = 'decodable'; statusLabel = 'No issues detected'; health = 'healthy'; healthScore = 100;
    issue = '';
  } else if (probe && audioConfirmed) {
    nativeStatus = 'unsupported'; statusLabel = 'Decoder unsupported'; health = 'unsupported'; healthScore = 75;
    issue = 'Audio was detected, but the native decoder could not open it. Conversion creates a separate FLAC, keeps the original, and uses additional disk space. Playback should be checked afterward.';
  } else if (ffprobe && ffprobe.audioStreams === 0) {
    nativeStatus = 'noAudio'; statusLabel = 'No audio stream';
    issue = 'Inspection found no audio stream. Choose a complete audio file; conversion cannot recreate missing audio.';
  } else {
    nativeStatus = 'inspectionUnavailable'; statusLabel = 'Inspection incomplete'; health = 'warning'; healthScore = 50;
    issue = 'Audio could not be verified. Check the inspection tools and try scanning again.';
  }
  const issues = issue ? [issue] : [];
  const measuredDuration = probe?.duration || ffprobe?.duration;
  const canAutoFix = nativeStatus === 'decodable' && Boolean(measuredDuration && (!track.duration || Math.abs(measuredDuration - track.duration) > 2));
  if (canAutoFix) {
    issues.push('Stored duration differs from the file. Refresh metadata to update it.');
    health = 'warning'; healthScore = 85; statusLabel = 'Metadata outdated';
  }
  return {
    trackId: track.id, title: track.title, artist: track.artist, health, healthScore,
    codec: ffprobe?.audioCodec || (probe?.nativeDecodable ? ext.toUpperCase() : 'Unverified'),
    container: ext ? ext.toUpperCase() : 'Unknown', mimeType: MIME_BY_EXT[ext] || 'Unknown',
    fileSizeMb: probe ? Math.round(probe.fileSize / (1024 * 1024) * 10) / 10 : 0,
    durationSec: measuredDuration || track.duration || 0, issues, repaired: false, canAutoFix,
    canNativeTranscode: nativeStatus === 'unsupported' && audioConfirmed,
    nativeStatus, statusLabel, probeError,
    technicalDetails: [`Path: ${probe?.resolvedPath || track.filePath}`, `Native decoder: ${probe?.nativeDecodable ?? 'unavailable'}`,
      probe?.decodeError, probeError, ffprobe ? `FFprobe audio streams: ${ffprobe.audioStreams}; codec: ${ffprobe.audioCodec}` : 'FFprobe did not confirm an audio stream.'].filter(Boolean).join('\n'),
  };
}

/**
 * Repair for Tauri / desktop tracks: re-reads the real duration, tags, artwork and lyrics from the file on disk
 * and updates the library entry. Never copies the audio into memory/IndexedDB and never transcodes.
 */
async function repairNativeLocalTrack(track: Track): Promise<AudioRepairResult> {
  const { desktopBridge } = await import('@/lib/native/desktopBridge');
  const probe = await desktopBridge.probeLocalFile(track, { throwOnError: true });

  if (!probe) {
    return { success: false, outcome: 'failed', message: `Could not inspect "${track.title}" — native file probe is unavailable.` };
  }
  if (!probe.exists) {
    return { success: false, outcome: 'failed', message: `"${track.title}" was not found on disk (${track.filePath}). Is the drive mounted? Re-scan the folder after fixing the path.` };
  }
  if (!probe.readable) {
    return { success: false, outcome: 'failed', message: `"${track.title}" exists but cannot be opened. Check file permissions (e.g. ls -l, chown/chmod) or the mount options of the drive.` };
  }

  const next: Track = { ...track };
  const changes: string[] = [];
  const stem = (track.remotePath || track.filePath || '').split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, '') || '';

  if (probe.duration && Math.abs(probe.duration - (track.duration || 0)) > 1) {
    changes.push(`duration ${track.duration ? fmtDur(track.duration) : 'unknown'} → ${fmtDur(probe.duration)}`);
    next.duration = probe.duration;
  }
  // Only fill values that are still import-time placeholders; never overwrite tags the user edited.
  if (probe.title && (!track.title || track.title === stem)) { next.title = probe.title; changes.push('title'); }
  if (probe.artist && (!track.artist || track.artist === 'Unknown Artist')) { next.artist = probe.artist; changes.push('artist'); }
  if (probe.album && (!track.album || track.album === track.localFolderName)) { next.album = probe.album; changes.push('album'); }
  if (probe.genre && (!track.genre || track.genre === 'Local Audio')) { next.genre = probe.genre; changes.push('genre'); }
  if (probe.year && (!track.year || track.year === new Date().getFullYear())) { next.year = probe.year; changes.push('year'); }
  if (probe.coverArt && (!track.coverArt || track.coverArt.startsWith('data:image/svg+xml'))) {
    try {
      const { convertFileSrc } = await import('@tauri-apps/api/core');
      next.coverArt = probe.coverArt.startsWith('data:') || probe.coverArt.startsWith('http') ? probe.coverArt : convertFileSrc(probe.coverArt);
      changes.push('cover art');
    } catch { /* keep existing cover */ }
  }
  if (probe.lrcLyrics && !track.lrcLyrics) {
    next.lrcLyrics = probe.lrcLyrics;
    try { next.parsedLyrics = parseLrcLyrics(probe.lrcLyrics); } catch { /* plain lyrics only */ }
    changes.push('lyrics');
  }

  if (changes.length === 0) {
    const decodeNote = probe.nativeDecodable
      ? 'The decoder can open this file; no metadata updates were needed. This does not verify the complete audio stream.'
      : `The native engine cannot decode it${probe.decodeError ? ` (${probe.decodeError})` : ''}; WebKit/GStreamer playback may still work if the required codec is installed.`;
    return { success: false, outcome: 'unchanged', message: `"${track.title}": ${decodeNote}` };
  }

  await persistUpdatedAudioTrack(next);
  return { success: true, outcome: 'metadata_updated', message: `Updated library metadata for "${next.title}": ${changes.join(', ')}. Audio bytes were not repaired or converted.`, repairedTrack: next };
}

async function transcodeNativeLocalTrack(track: Track): Promise<AudioRepairResult> {
  const { desktopBridge } = await import('@/lib/native/desktopBridge');
  const converted = await desktopBridge.repairLocalFileWithFfmpeg(track);
  if (!converted.outputPath || converted.outputPath === converted.sourcePath) throw new Error('The converter did not return a separate output file.');
  const { convertFileSrc } = await import('@tauri-apps/api/core');
  // Read current metadata after conversion so edits made during the operation survive.
  const current = globalState.tracks.find((entry) => entry.id === track.id) || track;
  const root = current.localFolderId ? globalState.localFolders.find((folder) => folder.id === current.localFolderId)?.path?.replace(/\\/g, '/').replace(/\/$/, '') : undefined;
  const outputPath = converted.outputPath.replace(/\\/g, '/');
  const warnings = [...(converted.warnings || [])];
  let probe: Awaited<ReturnType<typeof desktopBridge.probeLocalFile>> = null;
  try { probe = await desktopBridge.probeLocalFile({ ...current, filePath: outputPath }, { throwOnError: true }); }
  catch (error) { warnings.push(`Converted file could not be re-inspected: ${errorMessage(error)}`); }
  const next: Track = {
    ...current, filePath: outputPath, url: convertFileSrc(outputPath), format: 'flac',
    remotePath: root && outputPath.startsWith(`${root}/`) ? outputPath.slice(root.length + 1) : outputPath.split('/').pop(),
    duration: probe?.duration && probe.duration > 0 ? probe.duration : current.duration,
    fileSize: probe?.fileSize || undefined,
    isOfflineCached: true,
    // The original contains the authoritative tags; preserve pending user metadata for later save.
    tagsDirty: true,
  };
  try { await persistUpdatedAudioTrack(next); }
  catch (error) {
    return { success: false, outcome: 'failed', repairedTrack: next, warnings,
      message: `A new FLAC was created at ${outputPath}; the original remains at ${converted.sourcePath}. The library could not be saved: ${errorMessage(error)}` };
  }
  return { success: true, outcome: 'repaired', repairedTrack: next, warnings,
    message: `Converted "${current.title}" to a new FLAC. Original retained at ${converted.sourcePath}.${warnings.length ? ` ${warnings.join(' ')}` : ''} Playback should be checked; conversion does not guarantee recovery of damaged audio.` };
}

/**
 * Diagnose a track's media health and returns detailed issue insights.
 */
export async function diagnoseTrackHealth(track: Track): Promise<MediaHealthDiagnostic> {
  if (!track || !track.id) {
    return {
      trackId: 'unknown',
      title: 'Unknown Track',
      artist: 'Unknown Artist',
      health: 'corrupt',
      healthScore: 0,
      codec: 'UNKNOWN',
      container: 'Unknown',
      mimeType: 'audio/mpeg',
      fileSizeMb: 0,
      durationSec: 0,
      issues: ['Invalid track data'],
      repaired: false,
      canAutoFix: false,
    };
  }

  // Desktop (Tauri) files are read from disk by Rust: no permission prompt, no cached blob.
  try {
    const { isTauri } = await import('@/lib/native/desktopBridge');
    if (isTauri() && track.filePath) {
      return await diagnoseNativeLocalTrack(track);
    }
  } catch (err) {
    console.warn('Native diagnose failed, using generic diagnose:', err);
  }

  const issues: string[] = [];
  let health: 'healthy' | 'warning' | 'corrupt' | 'unsupported' = 'healthy';
  let healthScore = 100;

  let codec = (track.format || 'mp3').toUpperCase();
  let container = 'Standard Container';
  let mimeType = 'audio/mpeg';
  let fileSizeMb = track.fileSize ? Math.round((track.fileSize / (1024 * 1024)) * 10) / 10 : 0;
  let canAutoFix = true;

  if (!track.duration || track.duration <= 1) {
    issues.push('Missing or invalid track duration (<= 1s)');
    healthScore -= 20;
    if (health === 'healthy') health = 'warning';
  }

  // Check stored audio blob
  try {
    const cachedEntry = await audioStorage.getCachedTrackAudioEntry(track.id).catch(() => null);
    if (cachedEntry && cachedEntry.blob) {
      const blob = cachedEntry.blob;
      fileSizeMb = Math.round((blob.size / (1024 * 1024)) * 10) / 10;

      if (blob.size < 1000) {
        issues.push('Corrupted/empty audio payload (< 1KB)');
        health = 'corrupt';
        healthScore = 10;
      }

      // Check header bytes
      const headerBuffer = await blob.slice(0, 512).arrayBuffer();
      const bytes = new Uint8Array(headerBuffer);
      const info = detectAudioContainerAndMime(bytes);

      container = info.container;
      codec = info.codec;
      mimeType = info.mimeType;

      if (!blob.type || blob.type === '' || blob.type === 'application/octet-stream') {
        issues.push(`Missing Blob MIME type header (detected as ${info.mimeType})`);
        healthScore -= 15;
        if (health === 'healthy') health = 'warning';
      }

      if (codec.includes('ALAC') || container === 'CAF') {
        issues.push(`Apple ALAC / CAF format detected — requires Web Audio PCM auto-transcoding for WebKit/Blink compatibility`);
        healthScore -= 30;
        if (health === 'healthy') health = 'warning';
      }
    } else if (track.source === 'local_dir' || track.filePath) {
      // Browser File System Access handle: audio is read on demand, so there is nothing cached to inspect.
      // Not an error — only worth surfacing if the handle itself cannot be re-resolved at play time.
      container = 'Local file (read on demand)';
    } else if (track.url?.startsWith('http') || track.url?.startsWith('/') || track.url?.startsWith('blob:')) {
      // Remote stream or proxy route or active blob
      container = track.url.startsWith('/') ? 'App Stream Proxy' : track.url.startsWith('blob:') ? 'Active Blob Stream' : 'Remote Stream';
      codec = (track.format || 'mp3').toUpperCase();
    } else {
      issues.push('File pending local cache or storage synchronization');
      if (health === 'healthy') health = 'warning';
      healthScore = Math.max(healthScore - 20, 50);
    }
  } catch (err) {
    issues.push(`Diagnostic read error: ${String(err)}`);
    health = 'corrupt';
    healthScore = 0;
  }

  if (healthScore <= 30) health = 'corrupt';

  return {
    trackId: track.id,
    title: track.title,
    artist: track.artist,
    health,
    healthScore,
    codec,
    container,
    mimeType,
    fileSizeMb,
    durationSec: track.duration || 180,
    issues,
    repaired: false,
    canAutoFix,
  };
}

/**
 * Automatically repairs an unplayable or failing audio track!
 * 1. Corrects missing MIME types in Blobs.
 * 2. Decodes ALAC, CAF, corrupt MP3, or non-standard headers via AudioContext.
 * 3. Transcodes the buffer into a pristine, universal 16-bit WAV Blob.
 * 4. Re-saves the track in IndexedDB and updates the global player store.
 */
// Shared across both inspector panels and component remounts. Concurrent repair
// requests must never create multiple converted copies of the same track.
const repairsInFlight = new Set<string>();
export async function autoFixTrackAudio(track: Track, options: AudioRepairOptions = {}): Promise<AudioRepairResult> {
  if (repairsInFlight.has(track.id)) return { success: false, outcome: 'unchanged', message: 'This track is already being processed.' };
  repairsInFlight.add(track.id);
  try { return await performTrackRepair(track, options); }
  finally { repairsInFlight.delete(track.id); }
}

async function performTrackRepair(track: Track, options: AudioRepairOptions = {}): Promise<AudioRepairResult> {
  try {
    if (options.signal?.aborted) return { success: false, outcome: 'unchanged', message: 'Repair cancelled before starting.' };
    // Native conversion is explicit; automatic playback recovery only refreshes metadata.
    const { isTauri } = await import('@/lib/native/desktopBridge');
    if (isTauri() && track.filePath) {
      const diagnostic = await diagnoseNativeLocalTrack(track);
      if (options.nativeTranscode ? !diagnostic.canNativeTranscode : !diagnostic.canAutoFix) {
        return { success: false, outcome: 'unchanged', message: diagnostic.issues[0] || 'No metadata updates are needed. Audio bytes were not changed.' };
      }
      return options.nativeTranscode ? await transcodeNativeLocalTrack(track) : await repairNativeLocalTrack(track);
    }

    const { playbackDiagnostics } = await import('@/lib/audio/playbackDiagnostics');
    let originalBlob: Blob | null = null;

    // 1. Check cached entry in IndexedDB
    const cachedEntry = await audioStorage.getCachedTrackAudioEntry(track.id).catch(() => null);
    if (cachedEntry?.blob && cachedEntry.blob.size >= 1000) {
      originalBlob = cachedEntry.blob;
    }

    // 2. If not in IndexedDB, try resolving via Desktop Bridge (file handles or Tauri)
    if (!originalBlob && (track.source === 'local_dir' || track.filePath)) {
      try {
        const { desktopBridge } = await import('@/lib/native/desktopBridge');
        const resolvedUrl = await desktopBridge.resolveTrackAudioUrl(track);
        if (resolvedUrl) {
          const res = await fetch(resolvedUrl);
          if (res.ok) {
            originalBlob = await res.blob();
          }
        }
      } catch (err) {
        console.warn('Desktop bridge audio resolve failed:', err);
      }
    }

    // 3. If remote stream URL or proxy route
    if (!originalBlob && track.url && (track.url.startsWith('http') || track.url.startsWith('/'))) {
      try {
        if (isTauri()) {
          let fetchUrl = track.url;
          if (track.youtubeId || track.source === 'youtube') {
            const videoId = track.youtubeId || track.id.replace(/^yt_/, '');
            fetchUrl = await resolveYouTubeAudioStreamUrl(videoId);
          } else if (fetchUrl.startsWith('/')) {
            const parsed = new URL(fetchUrl, 'https://static-tauri.invalid');
            const sourceUrl = parsed.searchParams.get('url');
            fetchUrl = sourceUrl && /^https?:\/\//i.test(sourceUrl) ? sourceUrl : '';
          }
          if (!fetchUrl) throw new Error('This media route has no native static-export equivalent.');
          originalBlob = await fetchBinaryThroughTauri(fetchUrl, {
            maxResponseBytes: 60 * 1024 * 1024,
            timeoutMs: 60_000,
          });
        } else {
          const fetchUrl = track.url.startsWith('/') ? track.url : `/api/stream?url=${safeEncodeURIComponent(track.url)}`;
          const res = await fetch(fetchUrl);
          if (res.ok) originalBlob = await res.blob();
        }
      } catch (err) {
        console.warn('Remote stream fetch failed:', err);
      }
    }

    if (!originalBlob || originalBlob.size < 1000) {
      const failMsg = `Unable to repair "${track.title}" — audio payload is missing, empty (0 bytes), or unreachable.`;
      playbackDiagnostics.log({
        level: 'error',
        category: 'transcode',
        trackTitle: track.title,
        trackArtist: track.artist,
        trackId: track.id,
        trackFormat: track.format,
        trackUrl: track.url,
        message: failMsg,
        technicalDetails: `Blob size: ${originalBlob?.size || 0} bytes. Source: ${track.source || 'unknown'}. URL: ${track.url || 'none'}`,
        recommendedAction: 'Re-import the audio file from your device, or check if the remote drive URL is accessible.',
        canAutoFix: false,
      });
      return {
        success: false,
        outcome: 'failed',
        message: failMsg,
      };
    }

    const arrayBuffer = await originalBlob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer.slice(0, 1024));
    const info = detectAudioContainerAndMime(bytes);

    let repairedBlob: Blob | null = null;
    let transcodeMethod = '';

    // Primary: native Tauri FFmpeg or the server FFmpeg route on web.
    if (isTauri()) {
      if (arrayBuffer.byteLength <= 60 * 1024 * 1024) {
        try {
          const { invoke } = await import('@tauri-apps/api/core');
          const convertedBase64 = await invoke<string>('tauri_transcode_audio_bytes', {
            audioBase64: bytesToBase64(new Uint8Array(arrayBuffer)),
            sourceExt: track.format || info.container,
            targetFormat: 'mp3',
          });
          const convertedBytes = base64ToBytes(convertedBase64);
          if (convertedBytes.byteLength >= 1000) {
            repairedBlob = new Blob([toArrayBuffer(convertedBytes)], { type: 'audio/mpeg' });
            transcodeMethod = 'Native FFmpeg High-Fidelity MP3';
          }
        } catch (nativeErr) {
          console.warn('Native FFmpeg transcode unavailable, falling back to Web Audio:', nativeErr);
        }
      }
    } else {
      try {
        const transcodeRes = await fetch('/api/media/transcode?format=mp3', {
          method: 'POST',
          headers: { 'Content-Type': originalBlob.type || 'application/octet-stream' },
          body: originalBlob,
        });

        if (transcodeRes.ok && (transcodeRes.headers.get('content-type') || '').startsWith('audio/')) {
          repairedBlob = await transcodeRes.blob();
          transcodeMethod = 'FFmpeg High-Fidelity 320kbps MP3';
        } else {
          const errorText = await transcodeRes.text().catch(() => '');
          console.warn('Server FFmpeg transcode returned error status, falling back to Web Audio:', errorText);
        }
      } catch (serverErr) {
        console.warn('Server FFmpeg transcode unreachable:', serverErr);
      }
    }

    // Secondary Fallback: Web Audio API PCM WAV Transcoder
    if (!repairedBlob || repairedBlob.size < 1000) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      // Decoding to PCM costs ~10x the file size in RAM; skip very large files instead of crashing the webview.
      if (AudioCtx && arrayBuffer.byteLength <= 60 * 1024 * 1024) {
        const ctx = new AudioCtx();
        try {
          const decodedBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
          repairedBlob = audioBufferToWavBlob(decodedBuffer);
          transcodeMethod = 'Web Audio 16-bit WAV PCM';
        } catch (decodeErr) {
          console.warn('Web Audio decode failed:', decodeErr);
        } finally {
          ctx.close().catch(() => {});
        }
      }
    }

    // Tertiary Fallback: Corrected MIME Wrapper
    if (!repairedBlob || repairedBlob.size < 1000) {
      return { success: false, outcome: 'failed', message: `Could not decode or transcode "${track.title}". MIME relabelling cannot repair the audio; the original was preserved.` };
    }

    if (!repairedBlob || repairedBlob.size < 1000) {
      const errDetail = `Could not transcode "${track.title}". Container: ${info.container}, Codec: ${info.codec}.`;
      playbackDiagnostics.log({
        level: 'error',
        category: 'transcode',
        trackTitle: track.title,
        trackArtist: track.artist,
        trackId: track.id,
        trackFormat: track.format,
        message: errDetail,
        technicalDetails: `Failed both Server FFmpeg and Browser Web Audio PCM decoders. Magic bytes: ${Array.from(bytes.slice(0, 16)).map((b) => b.toString(16).padStart(2, '0')).join(' ')}`,
        recommendedAction: 'The file might be protected by DRM (Apple FairPlay/M4P) or severely truncated.',
        canAutoFix: false,
      });
      return {
        success: false,
        outcome: 'failed',
        message: errDetail,
      };
    }

    // Extract updated duration if available
    const meta = extractAudioMetadata(arrayBuffer);
    const newDuration = meta.duration || track.duration || 0;
    const isMp3 = repairedBlob.type === 'audio/mpeg';

    const repairedTrack: Track = {
      ...track,
      duration: newDuration,
      format: isMp3 ? 'mp3' : 'wav',
      isOfflineCached: true,
    };

    // Store repaired blob permanently in IndexedDB
    await audioStorage.cacheTrackAudio(repairedTrack.id, repairedBlob, undefined, true);
    await audioStorage.updateTrack(repairedTrack);

    // Register active object URL
    const newObjUrl = objectUrlRegistry.create(repairedBlob, repairedTrack.id);
    const finalRepairedTrack = { ...repairedTrack, url: newObjUrl };

    // Update global store state so player and views update immediately
    await persistUpdatedAudioTrack(finalRepairedTrack);

    const successMsg = `Successfully repaired and transcoded "${track.title}" from ${info.codec} (${info.container}) via ${transcodeMethod}!`;

    playbackDiagnostics.log({
      level: 'success',
      category: 'transcode',
      trackTitle: track.title,
      trackArtist: track.artist,
      trackId: track.id,
      trackFormat: finalRepairedTrack.format,
      message: successMsg,
      technicalDetails: `Method: ${transcodeMethod}\nOutput Size: ${Math.round((repairedBlob.size / 1024 / 1024) * 10) / 10} MB\nMIME: ${repairedBlob.type}`,
      recommendedAction: 'Try playback and inspect the converted audio.',
      canAutoFix: false,
    });

    return {
      success: true,
      outcome: 'repaired',
      message: successMsg,
      repairedTrack: finalRepairedTrack,
    };
  } catch (err: any) {
    console.error('Auto-fix track audio error:', err);
    return {
      success: false,
      outcome: 'failed',
      message: `Failed to auto-fix track: ${errorMessage(err)}`,
    };
  }
}
