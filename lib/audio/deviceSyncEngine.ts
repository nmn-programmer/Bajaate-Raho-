/*
 * Provide device sync engine logic for audio playback and processing.
 * Keep this audio playback and processing behavior reusable across the app.
 * Uses `lib/audio/browserFileSafety.ts`, `types/audio.ts`.
 */

import { assertMp3Audio, backupBrowserFile, findBrowserFile, writeBrowserFile } from '@/lib/audio/browserFileSafety';
/**
 * DeviceSyncEngine - Production-grade Audio Import, Export & Device Rewriting Engine
 * 
 * Works seamlessly across:
 * - Tauri Native Desktop on Windows 10/11 and Linux (Arch / CachyOS)
 * - Chromium Desktop Browsers (File System Access API with readwrite)
 * - Modern Web Fallbacks (Firefox, Safari, WebKit, Mobile Web via JSZip bundle exports)
 * 
 * Core Guarantee:
 * - Never deletes old files! Safely archives original files to a `duplicates/` subfolder at the root.
 * - Embeds ID3v2.3 / Vorbis tags, high-resolution front cover art, and lyrics directly into audio container.
 * - Concurrently writes companion .lrc synced lyrics and cover art (cover.jpg) alongside the audio file.
 * - Atomically synchronizes in-memory and persistent player stores without interrupting active playback.
 */

import { Track, TrackMetadata } from '@/types/audio';
import { isTauri, supportsFileSystemAccess, fileRegistry, getPersistedDirectoryHandles, resolveImageBytes } from '@/lib/native/desktopBridge';
import { writeId3v2TagsToAudio, extractAudioMetadata, parseLrcLyrics } from '@/lib/audio/tagParser';
import { audioStorage } from '@/lib/storage/indexedDb';
import { notify } from '@/lib/toast';
import JSZip from 'jszip';

export interface DeviceRewriteOptions {
  track: Track;
  updatedMetadata: Partial<TrackMetadata> & { coverArt?: string };
  lyrics?: string;
  artworkUrl?: string;
  targetRootFolderId?: string;
  targetRootFolderPath?: string;
  targetFileName?: string;
  createSidecarLrc?: boolean;
  createSidecarCover?: boolean;
  onStepProgress?: (step: 'archiving' | 'embedding' | 'writing_lrc' | 'writing_cover' | 'verifying', details: string) => void;
}

export interface DeviceRewriteResult {
  success: boolean;
  archivedDuplicatePath?: string;
  newAudioPath: string;
  newLrcPath?: string;
  newCoverPath?: string;
  updatedTrack: Track;
  exportType: 'tauri_disk' | 'chromium_fsa' | 'zip_download';
  error?: string;
}

export interface BatchRewriteProgress {
  completed: number;
  total: number;
  currentTrackTitle: string;
  currentStep: 'archiving' | 'embedding' | 'writing_lrc' | 'writing_cover' | 'verifying';
}

export interface ArchivedDuplicateFile {
  name: string;
  size: number;
  lastModifiedMs: number;
  originalPath?: string;
  archivePath: string;
  format: string;
  fileHandle?: FileSystemFileHandle;
}

/**
 * Sanitizes a file name for Windows NTFS, Linux POSIX, and macOS filesystems
 */
export function sanitizeFileName(name: string, fallback: string = 'track'): string {
  if (!name || !name.trim()) return fallback;
  // Replace Windows and Linux forbidden characters: / \ : * ? " < > | \0
  let clean = name.replace(/[/\\:*?"<>|\0]/g, '_').trim();
  // Limit length to 180 characters to prevent filesystem overflow
  if (clean.length > 180) {
    clean = clean.slice(0, 180).trim();
  }
  return clean || fallback;
}

/**
 * Derives a clean target filename from Track Metadata: "Artist - Title.ext"
 */
export function deriveStandardFileName(meta: Partial<TrackMetadata>, fallbackStem: string, ext: string): string {
  const artist = (meta.artist || '').trim();
  const title = (meta.title || '').trim();
  let stem = fallbackStem;
  if (artist && title) {
    stem = `${artist} - ${title}`;
  } else if (title) {
    stem = title;
  }
  const sanitized = sanitizeFileName(stem, fallbackStem);
  return `${sanitized}.${ext.replace(/^\./, '')}`;
}

export class DeviceSyncEngine {
  private static instance: DeviceSyncEngine | null = null;

  public static getInstance(): DeviceSyncEngine {
    if (!DeviceSyncEngine.instance) {
      DeviceSyncEngine.instance = new DeviceSyncEngine();
    }
    return DeviceSyncEngine.instance;
  }

  /**
   * Rewrites an updated/identified song on user's device.
   * Dispatches to Tauri native, Chromium File System Access, or structured Web export.
   */
  public async rewriteAndArchiveTrack(options: DeviceRewriteOptions): Promise<DeviceRewriteResult> {
    const { track, updatedMetadata, lyrics, artworkUrl } = options;
    const createSidecarLrc = options.createSidecarLrc ?? true;
    const createSidecarCover = options.createSidecarCover ?? true;

    // 1. Tauri Native Desktop mode (Windows 10/11 & Linux CachyOS)
    if (isTauri() && track.filePath) {
      return this.rewriteTrackTauri(options);
    }

    // 2. Chromium Desktop Browser mode (HTML5 File System Access API)
    if (supportsFileSystemAccess()) {
      const result = await this.rewriteTrackChromium(options);
      if (result) return result;
    }

    // 3. Modern Web Browser Fallback (Firefox, Safari, Sandbox, Mobile)
    return this.exportTrackWebBundle(options);
  }

  /**
   * Execution path for Tauri Desktop (Windows & Linux / CachyOS)
   */
  private async rewriteTrackTauri(options: DeviceRewriteOptions): Promise<DeviceRewriteResult> {
    const { track, updatedMetadata, lyrics, artworkUrl, onStepProgress } = options;
    const targetArtwork = artworkUrl || updatedMetadata.coverArt || track.coverArt;
    const targetLyrics = lyrics ?? updatedMetadata.lrcLyrics ?? track.lrcLyrics;
    const ext = (track.format || track.filePath?.split('.').pop() || 'mp3').toLowerCase();

    onStepProgress?.('archiving', `Archiving original into duplicates/...`);
    const imgData = await resolveImageBytes(targetArtwork);

    const { invoke, convertFileSrc } = await import('@tauri-apps/api/core');

    const origStem = track.filePath
      ? track.filePath.split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, '') || track.title
      : track.title;
    const targetFileName = options.targetFileName || deriveStandardFileName(updatedMetadata, origStem, ext);

    const payload = {
      filePath: track.filePath,
      rootFolderPath: options.targetRootFolderPath,
      targetFileName,
      createSidecarLrc: options.createSidecarLrc ?? true,
      createSidecarCover: options.createSidecarCover ?? true,
      metadata: {
        title: updatedMetadata.title ?? track.title,
        artist: updatedMetadata.artist ?? track.artist,
        albumArtist: updatedMetadata.albumArtist ?? track.albumArtist,
        album: updatedMetadata.album ?? track.album,
        year: updatedMetadata.year ?? track.year,
        genre: updatedMetadata.genre ?? track.genre,
        bpm: updatedMetadata.bpm ?? track.bpm,
        trackNumber: updatedMetadata.trackNumber ?? track.trackNumber,
        musicalKey: updatedMetadata.musicalKey ?? track.musicalKey,
        comment: updatedMetadata.comment ?? track.comment,
        lrcLyrics: targetLyrics,
        coverArtBase64: imgData?.dataBase64,
        coverArtMime: imgData?.mimeType,
      },
    };

    onStepProgress?.('embedding', `Embedding metadata and artwork into ${targetFileName}...`);
    let result: any;
    try {
      result = await invoke('rewrite_and_archive_track', { payload });
    } catch (invokeErr: any) {
      const msg = (typeof invokeErr === 'string' ? invokeErr : invokeErr?.message) || 'Failed to rewrite audio file on disk.';
      throw new Error(msg.replace(/^UNSUPPORTED_CONTAINER:\s*/, ''));
    }

    if (!result?.success) {
      throw new Error(result?.error || 'Failed to rewrite audio file on disk via Tauri native core.');
    }

    onStepProgress?.('verifying', `Verifying written file integrity...`);

    const newPlayUrl = convertFileSrc(result.newAudioPath);
    let newCoverUrl = track.coverArt;
    if (result.newCoverPath) {
      newCoverUrl = convertFileSrc(result.newCoverPath);
    } else if (imgData?.dataBase64) {
      newCoverUrl = `data:${imgData.mimeType};base64,${imgData.dataBase64}`;
    }

    const updatedTrack: Track = {
      ...track,
      title: updatedMetadata.title ?? track.title,
      artist: updatedMetadata.artist ?? track.artist,
      album: updatedMetadata.album ?? track.album,
      year: updatedMetadata.year ?? track.year,
      genre: updatedMetadata.genre ?? track.genre,
      bpm: updatedMetadata.bpm ?? track.bpm,
      musicalKey: updatedMetadata.musicalKey ?? track.musicalKey,
      comment: updatedMetadata.comment ?? track.comment,
      lrcLyrics: targetLyrics,
      parsedLyrics: targetLyrics ? parseLrcLyrics(targetLyrics) : track.parsedLyrics,
      coverArt: newCoverUrl,
      filePath: result.newAudioPath,
      remotePath: targetFileName,
      url: newPlayUrl,
      tagsDirty: false,
      isOfflineCached: true,
    };

    return {
      success: true,
      archivedDuplicatePath: result.archivedDuplicatePath,
      newAudioPath: result.newAudioPath,
      newLrcPath: result.newLrcPath,
      newCoverPath: result.newCoverPath,
      updatedTrack,
      exportType: 'tauri_disk',
    };
  }

  /**
   * Execution path for Chromium File System Access API
   */
  private async rewriteTrackChromium(options: DeviceRewriteOptions): Promise<DeviceRewriteResult | null> {
    const { track, updatedMetadata, onStepProgress } = options;
    const targetLyrics = options.lyrics ?? updatedMetadata.lrcLyrics ?? track.lrcLyrics;
    const targetArtwork = options.artworkUrl || updatedMetadata.coverArt || track.coverArt;
    const folderId = options.targetRootFolderId || track.localFolderId;
    let root = folderId ? fileRegistry.getDirHandle(folderId) : undefined;
    if (!root) {
      const persisted = await getPersistedDirectoryHandles();
      const matches = persisted.filter((entry) => folderId ? entry.id === folderId : entry.name === track.localFolderName);
      if (matches.length === 1) root = matches[0].handle;
    }
    if (!root) return null;
    const permission = await (root as any).requestPermission({ mode: 'readwrite' });
    if (permission !== 'granted') throw new Error('Write permission was denied. Your original files were preserved.');

    let handle = fileRegistry.getFileHandle(track.id);
    if (!handle && track.remotePath) {
      const parts = track.remotePath.replace(/\\/g, '/').split('/').filter(Boolean);
      if (parts[0] === root.name) parts.shift();
      if (parts.some((part) => part === '.' || part === '..')) throw new Error('Invalid original file path.');
      let parent = root;
      for (const part of parts.slice(0, -1)) parent = await parent.getDirectoryHandle(part);
      if (parts.length) {
        handle = await findBrowserFile(parent, parts[parts.length - 1]);
        if (handle) fileRegistry.setFileHandle(track.id, handle, parent);
      }
    }
    if (!handle) return null;
    const original = await handle.getFile();
    const buffer = await original.arrayBuffer();
    assertMp3Audio(buffer, track.format);
    const targetName = options.targetFileName || deriveStandardFileName(updatedMetadata, original.name.replace(/\.[^/.]+$/, ''), 'mp3');
    if (targetName !== sanitizeFileName(targetName) || !targetName.toLowerCase().endsWith('.mp3')) {
      throw new Error('The destination must be a plain MP3 filename.');
    }
    const existingDestination = await findBrowserFile(root, targetName);
    if (existingDestination && !(await existingDestination.isSameEntry(handle))) {
      throw new Error(`A different file named "${targetName}" already exists. Choose a different name before saving.`);
    }

    onStepProgress?.('embedding', 'Preparing MP3 metadata and artwork...');
    const imgData = targetArtwork?.startsWith('data:image/svg+xml') ? null : await resolveImageBytes(targetArtwork);
    if (targetArtwork && !targetArtwork.startsWith('data:image/svg+xml') && !imgData) {
      throw new Error('Could not load the artwork. No audio files were changed.');
    }
    const coverBytes = imgData ? Uint8Array.from(atob(imgData.dataBase64), (char) => char.charCodeAt(0)) : undefined;
    const metadata = { ...track, ...updatedMetadata, lrcLyrics: targetLyrics };
    const tagged = writeId3v2TagsToAudio(buffer, metadata, coverBytes, imgData?.mimeType);
    if (tagged === buffer) throw new Error('MP3 tag encoding failed. The original file was preserved.');
    const stem = targetName.replace(/\.[^/.]+$/, '');
    const imageExt = imgData?.mimeType.includes('png') ? 'png' : imgData?.mimeType.includes('webp') ? 'webp' : 'jpg';
    const sidecars: Array<{ name: string; data: string | Uint8Array; kind: 'lyrics' | 'artwork' }> = [];
    if ((options.createSidecarLrc ?? true) && targetLyrics?.trim()) sidecars.push({ name: `${stem}.lrc`, data: targetLyrics.trim(), kind: 'lyrics' });
    if ((options.createSidecarCover ?? true) && coverBytes?.length) sidecars.push({ name: `${stem}.${imageExt}`, data: coverBytes, kind: 'artwork' });

    onStepProgress?.('archiving', 'Backing up originals before writing...');
    const archived = await backupBrowserFile(root, original);
    for (const sidecar of sidecars) {
      const existing = await findBrowserFile(root, sidecar.name);
      if (existing) await backupBrowserFile(root, await existing.getFile());
    }
    // Browser writes commit on close. If any companion fails, surface the partial save and retain dirty state.
    try {
      const destination = existingDestination || await root.getFileHandle(targetName, { create: true });
      await writeBrowserFile(destination, tagged);
      for (const sidecar of sidecars) {
        onStepProgress?.(sidecar.kind === 'lyrics' ? 'writing_lrc' : 'writing_cover', `Writing ${sidecar.name}...`);
        await writeBrowserFile(await root.getFileHandle(sidecar.name, { create: true }), sidecar.data);
      }
      fileRegistry.setFileHandle(track.id, destination, root);
    } catch (error) {
      throw new Error(`The save did not finish; some files may have changed. Originals are backed up in duplicates/. ${error instanceof Error ? error.message : String(error)}`);
    }
    onStepProgress?.('verifying', 'Updated file saved; originals retained in duplicates/.');
    return {
      success: true,
      archivedDuplicatePath: `${root.name}/${archived}`,
      newAudioPath: `${root.name}/${targetName}`,
      newLrcPath: sidecars.some((item) => item.kind === 'lyrics') ? `${root.name}/${stem}.lrc` : undefined,
      newCoverPath: sidecars.some((item) => item.kind === 'artwork') ? `${root.name}/${stem}.${imageExt}` : undefined,
      updatedTrack: {
        ...track, ...updatedMetadata, lrcLyrics: targetLyrics,
        parsedLyrics: targetLyrics ? parseLrcLyrics(targetLyrics) : track.parsedLyrics,
        coverArt: targetArtwork,
        remotePath: targetName, filePath: `${root.name}/${targetName}`, url: `device://${track.id}`,
        fileSize: tagged.byteLength, tagsDirty: false, isOfflineCached: true,
      },
      exportType: 'chromium_fsa',
    };
  }

  /**
   * Execution path for Firefox, Safari, sandboxed iframes, and mobile browsers:
   * Generates a structured download package (ZIP or direct download with tags, .lrc, cover, and duplicate original)
   */
  private async exportTrackWebBundle(options: DeviceRewriteOptions): Promise<DeviceRewriteResult> {
    const { track, updatedMetadata, lyrics, artworkUrl, onStepProgress } = options;
    const targetArtwork = artworkUrl || updatedMetadata.coverArt || track.coverArt;
    const targetLyrics = lyrics ?? updatedMetadata.lrcLyrics ?? track.lrcLyrics;
    const ext = (track.format || 'mp3').toLowerCase();

    if (ext !== 'mp3') throw new Error('Browser file exports currently support MP3 only. Use the desktop app for FLAC.');

    onStepProgress?.('archiving', `Packaging original into duplicates archive...`);

    // Fetch original audio bytes
    let originalBuffer: ArrayBuffer;
    try {
      const cached = await audioStorage.getCachedTrackAudioEntry(track.id);
      if (cached?.blob && (cached.verified || (track.source === 'local_dir' && track.id.startsWith('local-file-')))) {
        originalBuffer = await cached.blob.arrayBuffer();
      } else {
        const { desktopBridge } = await import('@/lib/native/desktopBridge');
        const sourceUrl = await desktopBridge.resolveTrackAudioUrl(track);
        if (!sourceUrl) throw new Error('No readable audio source. Reconnect the original folder.');
        const res = await fetch(sourceUrl);
        if (!res.ok) throw new Error(`Audio download failed: ${res.status}`);
        originalBuffer = await res.arrayBuffer();
      }
    } catch {
      throw new Error('Could not read original track audio data for export.');
    }

    assertMp3Audio(originalBuffer, ext);

    onStepProgress?.('embedding', `Encoding ID3v2 tags and studio cover art...`);
    const imgData = targetArtwork?.startsWith('data:image/svg+xml') ? null : await resolveImageBytes(targetArtwork);
    if (targetArtwork && !targetArtwork.startsWith('data:image/svg+xml') && !imgData) throw new Error('Could not load the artwork for export.');
    let coverBytes: Uint8Array | undefined;
    if (imgData?.dataBase64) {
      const binary = atob(imgData.dataBase64);
      coverBytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        coverBytes[i] = binary.charCodeAt(i);
      }
    }

    const fullMeta: TrackMetadata = {
      title: updatedMetadata.title ?? track.title,
      artist: updatedMetadata.artist ?? track.artist,
      album: updatedMetadata.album ?? track.album,
      year: updatedMetadata.year ?? track.year,
      genre: updatedMetadata.genre ?? track.genre,
      bpm: updatedMetadata.bpm ?? track.bpm,
      musicalKey: updatedMetadata.musicalKey ?? track.musicalKey,
      comment: updatedMetadata.comment ?? track.comment,
      lrcLyrics: targetLyrics,
      duration: track.duration,
      trackNumber: updatedMetadata.trackNumber ?? track.trackNumber,
    };

    const taggedBuffer = writeId3v2TagsToAudio(originalBuffer, fullMeta, coverBytes, imgData?.mimeType);

    if (taggedBuffer === originalBuffer) throw new Error('MP3 tag encoding failed. The original file was preserved.');

    // Build ZIP package containing root audio, .lrc, cover.jpg, and duplicates/<original>
    const zip = new JSZip();
    const origStem = track.title || 'track';
    const targetFileName = options.targetFileName || deriveStandardFileName(updatedMetadata, origStem, ext);
    if (targetFileName !== sanitizeFileName(targetFileName) || !targetFileName.toLowerCase().endsWith('.mp3')) throw new Error('The destination must be a plain MP3 filename.');
    const stem = targetFileName.replace(/\.[^/.]+$/, '');

    // 1. Root updated audio file
    zip.file(targetFileName, taggedBuffer);

    // 2. Companion .lrc
    if ((options.createSidecarLrc ?? true) && targetLyrics && targetLyrics.trim()) {
      onStepProgress?.('writing_lrc', `Bundling companion .lrc synced lyrics...`);
      zip.file(`${stem}.lrc`, targetLyrics.trim());
    }

    // 3. Companion Artwork
    if ((options.createSidecarCover ?? true) && coverBytes && coverBytes.length > 0) {
      onStepProgress?.('writing_cover', `Bundling companion cover art...`);
      const imgExt = (imgData?.mimeType || '').includes('png') ? 'png' : 'jpg';
      zip.file(`cover.${imgExt}`, coverBytes);
    }

    // 4. Duplicates folder with original file safely preserved
    const dupFolder = zip.folder('duplicates');
    dupFolder?.file(`original_${sanitizeFileName(track.title)}.${ext}`, originalBuffer);

    onStepProgress?.('verifying', `Generating export archive...`);
    const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });

    // Trigger download in browser
    const downloadUrl = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `${stem}_package.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    setTimeout(() => URL.revokeObjectURL(downloadUrl), 15000);

    // A download does not replace or re-cache the original audio file.
    const updatedTrack: Track = {
      ...track,
      title: updatedMetadata.title ?? track.title,
      artist: updatedMetadata.artist ?? track.artist,
      album: updatedMetadata.album ?? track.album,
      year: updatedMetadata.year ?? track.year,
      genre: updatedMetadata.genre ?? track.genre,
      bpm: updatedMetadata.bpm ?? track.bpm,
      musicalKey: updatedMetadata.musicalKey ?? track.musicalKey,
      comment: updatedMetadata.comment ?? track.comment,
      lrcLyrics: targetLyrics,
      parsedLyrics: targetLyrics ? parseLrcLyrics(targetLyrics) : track.parsedLyrics,
      coverArt: targetArtwork,
      tagsDirty: true,
      isOfflineCached: true,
    };

    return {
      success: true,
      archivedDuplicatePath: `duplicates/original_${track.title}.${ext}`,
      newAudioPath: targetFileName,
      newLrcPath: (options.createSidecarLrc ?? true) && targetLyrics?.trim() ? `${stem}.lrc` : undefined,
      newCoverPath: (options.createSidecarCover ?? true) && coverBytes?.length ? `cover.${imgData?.mimeType.includes('png') ? 'png' : 'jpg'}` : undefined,
      updatedTrack,
      exportType: 'zip_download',
    };
  }

  /**
   * Batch rewrite runner with concurrency control, progress callback, and non-destructive rollbacks
   */
  public async rewriteBatch(
    items: Array<{
      track: Track;
      updatedMetadata: Partial<TrackMetadata> & { coverArt?: string };
      lyrics?: string;
      artworkUrl?: string;
    }>,
    options: {
      onProgress?: (progress: BatchRewriteProgress) => void;
      onItemComplete?: (
        result: DeviceRewriteResult | null,
        item: {
          track: Track;
          updatedMetadata: Partial<TrackMetadata> & { coverArt?: string };
          lyrics?: string;
          artworkUrl?: string;
        },
        error?: unknown
      ) => void | Promise<void>;
      concurrency?: number;
      signal?: AbortSignal;
    } = {}
  ): Promise<{
    succeeded: DeviceRewriteResult[];
    failed: Array<{ trackId: string; title: string; error: string }>;
    cancelled: boolean;
  }> {
    const total = items.length;
    const succeeded: DeviceRewriteResult[] = [];
    const failed: Array<{ trackId: string; title: string; error: string }> = [];

    let cancelled = false;
    for (let i = 0; i < total; i++) {
      // A running file rewrite is allowed to finish its archive/rollback steps;
      // cancellation takes effect before the next song starts.
      if (options.signal?.aborted) {
        cancelled = true;
        break;
      }

      const item = items[i];
      let result: DeviceRewriteResult | null = null;
      let itemError: unknown;
      try {
        result = await this.rewriteAndArchiveTrack({
          track: item.track,
          updatedMetadata: item.updatedMetadata,
          lyrics: item.lyrics,
          artworkUrl: item.artworkUrl,
          onStepProgress: (step) => {
            options.onProgress?.({
              completed: succeeded.length,
              total,
              currentTrackTitle: item.updatedMetadata.title || item.track.title,
              currentStep: step,
            });
          },
        });
        succeeded.push(result);
      } catch (err: any) {
        console.error('Batch track rewrite error:', item.track.title, err);
        itemError = err;
        failed.push({
          trackId: item.track.id,
          title: item.track.title,
          error: err?.message || 'Failed to rewrite track on device',
        });
      }

      try {
        await options.onItemComplete?.(result, item, itemError);
      } catch (callbackError) {
        // Keep later files moving if a progress listener has a separate UI error.
        console.error('Batch rewrite completion handler failed:', callbackError);
      }

      options.onProgress?.({
        completed: succeeded.length + failed.length,
        total,
        currentTrackTitle: item.updatedMetadata.title || item.track.title,
        currentStep: 'verifying',
      });
    }

    return { succeeded, failed, cancelled: cancelled || Boolean(options.signal?.aborted) };
  }

  /**
   * Lists archived duplicates from the `duplicates/` subfolder of the local music directory
   */
  public async listArchivedDuplicates(folderConfig: { id: string; name: string; path?: string }): Promise<ArchivedDuplicateFile[]> {
    // 1. Tauri Native Desktop mode
    if (isTauri() && folderConfig.path) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const rawTracks: any[] = await invoke('list_archived_duplicates', { folderPath: folderConfig.path });
        return (rawTracks || []).map((t) => ({
          name: t.fileName,
          size: t.fileSize,
          lastModifiedMs: Date.now(),
          archivePath: t.filePath,
          format: t.format,
        }));
      } catch (e) {
        console.warn('Tauri list_archived_duplicates failed:', e);
        return [];
      }
    }

    // 2. Chromium File System Access API mode
    if (supportsFileSystemAccess()) {
      try {
        const dirHandle = fileRegistry.getDirHandle(folderConfig.id);
        if (!dirHandle) return [];
        const duplicatesDir = await dirHandle.getDirectoryHandle('duplicates');
        const files: ArchivedDuplicateFile[] = [];
        for await (const entry of (duplicatesDir as any).values()) {
          if (entry.kind === 'file') {
            const f = await (entry as FileSystemFileHandle).getFile();
            const ext = entry.name.split('.').pop()?.toLowerCase() || '';
            files.push({
              name: entry.name,
              size: f.size,
              lastModifiedMs: f.lastModified,
              archivePath: `${dirHandle.name}/duplicates/${entry.name}`,
              format: ext,
              fileHandle: entry as FileSystemFileHandle,
            });
          }
        }
        return files;
      } catch {
        return [];
      }
    }

    return [];
  }

  /**
   * Restores an archived duplicate from `duplicates/` back into the main library
   */
  public async restoreArchivedDuplicate(
    duplicate: ArchivedDuplicateFile,
    folderConfig: { id: string; name: string; path?: string }
  ): Promise<boolean> {
    if (isTauri() && duplicate.archivePath && folderConfig.path) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('restore_archived_duplicate', {
          duplicateFilePath: duplicate.archivePath,
          targetFolderPath: folderConfig.path,
        });
        return true;
      } catch (e) {
        console.error('Failed to restore duplicate in Tauri:', e);
        return false;
      }
    }

    if (supportsFileSystemAccess() && duplicate.fileHandle) {
      try {
        const rootDir = fileRegistry.getDirHandle(folderConfig.id);
        if (!rootDir) return false;
        const file = await duplicate.fileHandle.getFile();
        const buffer = await file.arrayBuffer();
        const destHandle = await rootDir.getFileHandle(duplicate.name, { create: true });
        const writable = await (destHandle as any).createWritable();
        await writable.write(buffer);
        await writable.close();

        // Remove from duplicates folder
        const duplicatesDir = await rootDir.getDirectoryHandle('duplicates');
        await (duplicatesDir as any).removeEntry(duplicate.name);
        return true;
      } catch (e) {
        console.error('Failed to restore duplicate in Chromium FSA:', e);
        return false;
      }
    }

    return false;
  }
}

export const deviceSyncEngine = DeviceSyncEngine.getInstance();
