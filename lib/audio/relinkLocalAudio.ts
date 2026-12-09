/*
 * Provide relink local audio logic for audio playback and processing.
 * Keep this audio playback and processing behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/native/desktopBridge.ts`.
 */

import type { Track } from '@/types/audio';
import { desktopBridge, isTauri } from '@/lib/native/desktopBridge';
import { normalizeLocalPath } from '@/lib/native/localImportIdentity';
import { globalState } from '@/lib/store/core';
import { persistUpdatedAudioTrack } from './mediaInspector';

/** Relink a library ID to a file explicitly chosen by its owner. IDs are used by
 * playlists and favorites; replacing the ID would lose these references. */
export async function chooseReplacementAudio(track: Track): Promise<Track | null> {
  if (!isTauri() || !track.filePath) throw new Error('Choose a file from a linked desktop library.');
  const { open } = await import('@tauri-apps/plugin-dialog');
  const path = await open({ title: `Choose the audio file for ${track.title}`, directory: false, multiple: false,
    filters: [{ name: 'Audio files', extensions: ['mp3', 'm4a', 'm4b', 'flac', 'aac', 'wav', 'opus', 'ogg', 'oga', 'aif', 'aiff', 'alac', 'wma', 'webm', 'caf'] }] });
  if (!path || Array.isArray(path)) return null;
  const selected = { ...track, filePath: path };
  const probe = await desktopBridge.probeLocalFile(selected, { throwOnError: true });
  if (!probe?.exists || !probe.readable) throw new Error('The selected file could not be opened. Check that the drive is connected.');
  if (probe.payloadStatus) throw new Error('The selected file is empty or contains an incomplete recording. Choose a copy with audio.');
  const streams = probe.nativeDecodable ? null : await desktopBridge.diagnoseLocalFileWithFfprobe(selected);
  if (streams && streams.audioStreams < 1) throw new Error('No audio stream was found in the selected file.');
  const { convertFileSrc } = await import('@tauri-apps/api/core');
  const current = globalState.tracks.find((t) => t.id === track.id);
  if (!current || current.filePath !== track.filePath) throw new Error('The library entry changed while selecting a file. Scan again.');
  const filePath = probe.resolvedPath || path;
  const normalized = normalizeLocalPath(filePath);
  const folder = [...globalState.localFolders].filter(f => normalized.startsWith(normalizeLocalPath(f.path).replace(/\/$/, '') + '/'))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const filename = filePath.split(/[/\\]/).pop() || filePath;
  // Keep edited tags and artwork, but clear properties that refer to the old audio.
  const next: Track = {
    ...current, filePath, url: convertFileSrc(filePath), audioUrl: undefined, fingerprint: undefined, waveformPeaks: undefined,
    localFolderId: folder?.id, localFolderName: folder?.name, localFileHandleId: undefined,
    remotePath: folder ? filePath.slice(normalizeLocalPath(folder.path).replace(/\/$/, '').length + 1).replace(/\\/g, '/') : filename,
    format: probe.format as Track['format'], fileSize: probe.fileSize, duration: probe.duration || streams?.duration || 0,
    bitrate: probe.bitrate || undefined, sampleRate: probe.sampleRate || undefined, lastModifiedMs: undefined,
    offlineBlobKey: undefined, isOfflineCached: true,
  };
  await persistUpdatedAudioTrack(next);
  return next;
}
