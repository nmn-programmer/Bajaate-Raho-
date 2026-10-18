/**
 * Unified Desktop & Device Audio File System Bridge
 * 
 * Supports:
 * 1. Tauri Native Desktop (Windows/macOS/Linux via @tauri-apps/api & WebView2)
 * 2. Chromium / Desktop Browser File System Access API (showDirectoryPicker)
 * 
 * Key Architecture:
 * - Zero-Copy: Does NOT store heavy audio file Blobs in browser storage.
 * - Direct Device Access: Streams audio directly from disk / file handle.
 * - Bidirectional Sync: Writes ID3/Vorbis tags directly back into the physical audio file
 *   when using Tag Editor or Smart Identification.
 */

import { Track, TrackMetadata, LocalFolderConfig, Playlist } from '@/types/audio';
import { extractId3Metadata, writeId3v2TagsToAudio, generateProceduralCoverArt, parseLrcLyrics } from '@/lib/audio/tagParser';
import { audioStorage } from '@/lib/storage/indexedDb';
import { notify } from '@/lib/toast';
import { coverKeyFor, ensureCover } from '@/lib/audio/covers';

// Runtime detection
export function isTauri(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    (window as any).__TAURI_INTERNALS__ ||
    (window as any).__TAURI__ ||
    Boolean((window as any).isTauri)
  );
}

export function supportsFileSystemAccess(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as any).showDirectoryPicker === 'function';
}

export function isDesktopCapable(): boolean {
  return isTauri() || supportsFileSystemAccess();
}

// In-memory handle cache for the active session
class FileHandleRegistry {
  private fileHandles = new Map<string, FileSystemFileHandle>();
  private dirHandles = new Map<string, FileSystemDirectoryHandle>();
  private activeBlobUrls = new Map<string, string>();

  setFileHandle(trackId: string, handle: FileSystemFileHandle) {
    this.fileHandles.set(trackId, handle);
  }

  getFileHandle(trackId: string): FileSystemFileHandle | undefined {
    return this.fileHandles.get(trackId);
  }

  setDirHandle(folderId: string, handle: FileSystemDirectoryHandle) {
    this.dirHandles.set(folderId, handle);
  }

  getDirHandle(folderId: string): FileSystemDirectoryHandle | undefined {
    return this.dirHandles.get(folderId);
  }

  registerBlobUrl(trackId: string, url: string) {
    const existing = this.activeBlobUrls.get(trackId);
    if (existing && existing !== url) {
      try { URL.revokeObjectURL(existing); } catch {}
    }
    this.activeBlobUrls.set(trackId, url);
  }

  revokeBlobUrl(trackId: string) {
    const existing = this.activeBlobUrls.get(trackId);
    if (existing) {
      try { URL.revokeObjectURL(existing); } catch {}
      this.activeBlobUrls.delete(trackId);
    }
  }

  revokeAll() {
    this.activeBlobUrls.forEach((url) => {
      try { URL.revokeObjectURL(url); } catch {}
    });
    this.activeBlobUrls.clear();
  }
}

export const fileRegistry = new FileHandleRegistry();

// IndexedDB storage for Directory Handles (so permissions can be re-prompted without re-selecting)
const HANDLE_DB_NAME = 'bajaate_raho_handles_v1';
const HANDLE_STORE = 'directory_handles';

async function getHandleDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return null;
  return new Promise((resolve) => {
    const req = indexedDB.open(HANDLE_DB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(HANDLE_STORE)) {
        db.createObjectStore(HANDLE_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

export async function persistDirectoryHandle(folderId: string, name: string, handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    const db = await getHandleDB();
    if (!db) return;
    const tx = db.transaction(HANDLE_STORE, 'readwrite');
    tx.objectStore(HANDLE_STORE).put({ id: folderId, name, handle, savedAt: Date.now() });
  } catch (err) {
    console.warn('Could not persist directory handle:', err);
  }
}

export async function getPersistedDirectoryHandles(): Promise<{ id: string; name: string; handle: FileSystemDirectoryHandle }[]> {
  try {
    const db = await getHandleDB();
    if (!db) return [];
    return new Promise((resolve) => {
      const tx = db.transaction(HANDLE_STORE, 'readonly');
      const req = tx.objectStore(HANDLE_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function removePersistedDirectoryHandle(folderId: string): Promise<void> {
  try {
    const db = await getHandleDB();
    if (!db) return;
    const tx = db.transaction(HANDLE_STORE, 'readwrite');
    tx.objectStore(HANDLE_STORE).delete(folderId);
  } catch {}
}

/**
 * Scan a FileSystemDirectoryHandle recursively for audio tracks
 * without loading or duplicating audio Blobs into browser storage.
 */
export async function scanDirectoryHandle(
  dirHandle: FileSystemDirectoryHandle,
  onProgress?: (count: number, currentName: string) => void,
  existingFolderId?: string
): Promise<{ tracks: Track[]; folder: LocalFolderConfig; playlists: Playlist[] }> {
  const tracks: Track[] = [];
  const folderId = existingFolderId || `folder-${dirHandle.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}-${Date.now()}`;
  fileRegistry.setDirHandle(folderId, dirHandle);
  await persistDirectoryHandle(folderId, dirHandle.name, dirHandle);

  const audioExtensions = new Set(['mp3', 'flac', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'wma', 'aiff', 'alac', 'm4b']);
  const playlistExtensions = new Set(['m3u', 'm3u8']);
  const scannedM3uList: { name: string; relativePath: string; text: string }[] = [];

  function resolveM3uLinePath(m3uPath: string, line: string): string {
    const m3uParts = m3uPath.split('/');
    m3uParts.pop(); // remove filename
    
    const lineParts = line.replace(/\\/g, '/').split('/');
    
    for (const part of lineParts) {
      if (part === '.') {
        continue;
      } else if (part === '..') {
        m3uParts.pop();
      } else {
        m3uParts.push(part);
      }
    }
    
    return m3uParts.join('/');
  }

  async function processDirectory(currentDir: FileSystemDirectoryHandle, relativePath: string = '') {
    for await (const entry of (currentDir as any).values()) {
      if (entry.kind === 'directory') {
        const lowerName = entry.name.toLowerCase();
        // Skip duplicate archives and backup directories
        if (lowerName === 'duplicates' || lowerName === '.duplicates_backup') {
          continue;
        }
        const subPath = relativePath ? `${relativePath}/${entry.name}` : entry.name;
        await processDirectory(entry, subPath.replace(/\\/g, '/'));
      } else if (entry.kind === 'file') {
        const ext = entry.name.split('.').pop()?.toLowerCase() || '';
        const normalizedRelative = (relativePath ? `${relativePath}/${entry.name}` : entry.name).replace(/\\/g, '/');
        if (audioExtensions.has(ext)) {
          try {
            const file = await (entry as FileSystemFileHandle).getFile();
            onProgress?.(tracks.length + 1, entry.name);

            // Dynamic Header Reading: read first 10 bytes to get exact ID3 tag size
            const header10Buf = await file.slice(0, 10).arrayBuffer();
            const header10 = new Uint8Array(header10Buf);
            let id3TagSize = 0;
            if (header10.length >= 10 && header10[0] === 0x49 && header10[1] === 0x44 && header10[2] === 0x33) {
              id3TagSize =
                ((header10[6] & 0x7f) << 21) |
                ((header10[7] & 0x7f) << 14) |
                ((header10[8] & 0x7f) << 7) |
                (header10[9] & 0x7f);
            }

            // Dynamically slice Math.max(512KB, id3TagSize + 4096) to extract full APIC art and metadata
            const sliceSize = Math.min(file.size, Math.max(512 * 1024, id3TagSize + 4096));
            const headerSlice = file.slice(0, sliceSize);
            const headerBuffer = await headerSlice.arrayBuffer();
            const extractedMeta = extractId3Metadata(headerBuffer, file.size);

            const fileStem = entry.name.replace(/\.[^/.]+$/, '');

            // Sidecar LRC Discovery: if no embedded lyrics, check for <stem>.lrc in the same folder
            let effectiveLrcLyrics = extractedMeta.lrcLyrics;
            let effectiveParsedLyrics = extractedMeta.parsedLyrics;
            if (!effectiveLrcLyrics) {
              try {
                const lrcHandle = await (currentDir as any).getFileHandle(`${fileStem}.lrc`);
                if (lrcHandle) {
                  const lrcFile = await lrcHandle.getFile();
                  const lrcText = await lrcFile.text();
                  if (lrcText && lrcText.trim()) {
                    effectiveLrcLyrics = lrcText.trim();
                    effectiveParsedLyrics = parseLrcLyrics(effectiveLrcLyrics);
                  }
                }
              } catch {}
            }

            // Sidecar Artwork Discovery: if no embedded cover, check for cover.jpg, folder.jpg, <stem>.jpg
            let rawCoverArt = extractedMeta.coverArt;
            if (!rawCoverArt) {
              const imgCandidates = ['cover.jpg', 'cover.png', 'folder.jpg', 'folder.png', `${fileStem}.jpg`, `${fileStem}.png`];
              for (const cand of imgCandidates) {
                try {
                  const imgHandle = await (currentDir as any).getFileHandle(cand);
                  if (imgHandle) {
                    const imgFile = await imgHandle.getFile();
                    if (imgFile.size > 200) {
                      const imgBuf = await imgFile.arrayBuffer();
                      let binary = '';
                      const bytes = new Uint8Array(imgBuf);
                      const chunkSize = 0x8000;
                      for (let i = 0; i < bytes.length; i += chunkSize) {
                        binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)));
                      }
                      rawCoverArt = `data:${imgFile.type || 'image/jpeg'};base64,${btoa(binary)}`;
                      break;
                    }
                  }
                } catch {}
              }
            }

            const trackId = `device-${entry.name.replace(/[^a-zA-Z0-9_-]/g, '_')}-${file.size}-${file.lastModified}`;
            fileRegistry.setFileHandle(trackId, entry);

            const pathParts = normalizedRelative.split('/');
            const folderAlbum = pathParts.length > 1 ? pathParts[pathParts.length - 2] : dirHandle.name;

            const title = extractedMeta.title || fileStem;
            const artist = extractedMeta.artist || 'Unknown Artist';
            const albumName = extractedMeta.album || folderAlbum;
            const normalizedFilePath = `${dirHandle.name}/${normalizedRelative}`.replace(/\\/g, '/');

            let coverKey: string | undefined;
            let coverArtValue = '';

            if (rawCoverArt && typeof rawCoverArt === 'string' && rawCoverArt.length > 50) {
              coverArtValue = rawCoverArt;
              if (rawCoverArt.startsWith('data:image')) {
                try {
                  coverKey = await coverKeyFor({ album: albumName, artist, title }, rawCoverArt);
                  ensureCover(rawCoverArt, coverKey).catch(() => {});
                } catch {
                  // coverArtValue already holds the raw data URL
                }
              }
            } else {
              coverArtValue = generateProceduralCoverArt(title, artist);
            }

            const track: Track = {
              id: trackId,
              title,
              artist,
              album: albumName,
              year: extractedMeta.year || new Date(file.lastModified).getFullYear(),
              genre: extractedMeta.genre || 'Local Audio',
              bpm: extractedMeta.bpm,
              duration: extractedMeta.duration || 0,
              coverArt: coverArtValue,
              coverKey,
              lrcLyrics: effectiveLrcLyrics,
              parsedLyrics: effectiveParsedLyrics,
              url: `device://${trackId}`,
              format: ext as any,
              fileSize: file.size,
              source: 'local_dir',
              remotePath: normalizedRelative,
              filePath: normalizedFilePath,
              localFolderName: dirHandle.name,
              localFolderId: folderId,
              localFileHandleId: trackId,
              lastModifiedMs: file.lastModified,
              isOfflineCached: true, // It is local on disk, so it's always available offline!
            };

            tracks.push(track);

            // Yield to UI thread every 15 files to prevent main thread starvation & keep UI responsive
            if (tracks.length % 15 === 0) {
              await new Promise((resolve) => setTimeout(resolve, 0));
            }
          } catch (fileErr) {
            console.warn('Error reading device file header:', entry.name, fileErr);
          }
        } else if (playlistExtensions.has(ext)) {
          try {
            const file = await (entry as FileSystemFileHandle).getFile();
            const text = await file.text();
            scannedM3uList.push({
              name: entry.name.replace(/\.[^/.]+$/, ''),
              relativePath: normalizedRelative,
              text,
            });
          } catch (e) {
            console.warn('Failed to parse local m3u file:', entry.name, e);
          }
        }
      }
    }
  }

  await processDirectory(dirHandle);

  const playlists: Playlist[] = [];
  for (const m3u of scannedM3uList) {
    const lines = m3u.text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#'));
    const trackIds: string[] = [];

    for (const line of lines) {
      const resolvedPath = resolveM3uLinePath(m3u.relativePath, line).toLowerCase();
      const matchedTrack = tracks.find((t) => (t.remotePath || '').replace(/\\/g, '/').toLowerCase() === resolvedPath);
      if (matchedTrack) {
        trackIds.push(matchedTrack.id);
      }
    }

    if (trackIds.length > 0) {
      const playlistId = `playlist-${m3u.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}-${Date.now()}`;
      playlists.push({
        id: playlistId,
        name: m3u.name,
        description: `Imported playlist from local folder "${dirHandle.name}"`,
        coverArt: tracks.find((t) => trackIds.includes(t.id))?.coverArt || generateProceduralCoverArt(m3u.name, 'Playlist'),
        trackIds,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
  }

  const folder: LocalFolderConfig = {
    id: folderId,
    name: dirHandle.name,
    path: dirHandle.name,
    trackCount: tracks.length,
    lastScannedAt: new Date().toISOString(),
    autoRescan: true,
  };

  return { tracks, folder, playlists };
}

/**
 * Resolves an image URL (http/https or data URI) to Base64 payload and MIME type
 * for native ID3/FLAC embedding and disk storage.
 */
export async function resolveImageBytes(url?: string): Promise<{ dataBase64: string; mimeType: string } | null> {
  if (!url) return null;
  if (url.startsWith('data:')) {
    const match = url.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      return { mimeType: match[1], dataBase64: match[2] };
    }
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)));
    }
    const dataBase64 = btoa(binary);
    return { dataBase64, mimeType: blob.type || 'image/jpeg' };
  } catch (err) {
    console.warn('Could not resolve image bytes for embedding:', err);
    return null;
  }
}

/** Result of the Rust `probe_audio_file` command (no audio is loaded into the webview). */
export interface NativeAudioProbe {
  exists: boolean;
  readable: boolean;
  resolvedPath?: string | null;
  fileSize: number;
  format: string;
  nativeDecodable: boolean;
  decodeError?: string | null;
  duration?: number | null;
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  year?: number | null;
  genre?: string | null;
  coverArt?: string | null;
  lrcLyrics?: string | null;
  bitrate?: number | null;
  sampleRate?: number | null;
  channels?: number | null;
}

/**
 * Native Desktop Bridge Interface
 */
export const desktopBridge = {
  isTauri,
  supportsFileSystemAccess,
  isDesktopCapable,

  /**
   * Tauri only: ask Rust to inspect a local file (exists / readable / decodable / true duration + tags).
   * Returns null outside Tauri or if the command fails.
   */
  async probeLocalFile(track: Track): Promise<NativeAudioProbe | null> {
    if (!isTauri() || !track.filePath) return null;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<NativeAudioProbe>('probe_audio_file', { filePath: track.filePath });
    } catch (err) {
      console.warn('[DesktopBridge] probe_audio_file failed:', err);
      return null;
    }
  },

  /**
   * Prompt user to select a folder from their device (returns folder path/name or null)
   */
  async pickFolder(): Promise<string | null> {
    const res = await this.pickAndScanMusicFolder();
    return res?.folder?.path || res?.folder?.name || null;
  },

  /**
   * Prompt user to select a music folder from their device.
   * Works in both Tauri and Chromium/Edge browsers.
   */
  async pickAndScanMusicFolder(
    onProgress?: (count: number, currentName: string) => void
  ): Promise<{ tracks: Track[]; folder: LocalFolderConfig; playlists?: Playlist[] } | null> {
    // 1. Tauri Native Desktop mode
    if (isTauri()) {
      try {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const selected = await open({
          directory: true,
          multiple: false,
          title: 'Select Music Library Folder',
        });

        if (!selected || typeof selected !== 'string') return null;

        const folderPath = selected;
        const folderName = folderPath.split(/[/\\]/).filter(Boolean).pop() || 'Music Library';

        // Call Tauri backend to scan directory
        const { invoke, convertFileSrc } = await import('@tauri-apps/api/core');
        const result: any = await invoke('scan_local_folder', { folderPath });

        const rawTracks: any[] = result?.tracks || [];
        const tracks: Track[] = [];
        const CHUNK_SIZE = 50;

        const folderId = `tauri-folder-${Date.now()}`;
        // Progressive chunking to prevent UI freezing on large libraries
        for (let i = 0; i < rawTracks.length; i += CHUNK_SIZE) {
          const chunk = rawTracks.slice(i, i + CHUNK_SIZE);
          for (let j = 0; j < chunk.length; j++) {
            const t = chunk[j];
            const idx = i + j;
            const title = t.title || t.fileName.replace(/\.[^/.]+$/, '');
            const artist = t.artist || 'Unknown Artist';

            let trackCoverArt = t.coverArt;
            if (trackCoverArt) {
              if (!trackCoverArt.startsWith('data:') && !trackCoverArt.startsWith('http')) {
                trackCoverArt = convertFileSrc(trackCoverArt);
              }
            } else {
              trackCoverArt = generateProceduralCoverArt(title, artist);
            }

            const rawLyrics = t.lrcLyrics || undefined;
            const parsedLyrics = rawLyrics ? parseLrcLyrics(rawLyrics) : undefined;
            const audioPlayUrl = convertFileSrc(t.filePath);

            tracks.push({
              id: `tauri-${t.filePath.replace(/[^a-zA-Z0-9_-]/g, '_')}-${idx}`,
              title,
              artist,
              album: t.album || folderName,
              year: t.year || new Date().getFullYear(),
              genre: t.genre || 'Local Audio',
              bpm: t.bpm,
              duration: t.duration || 180,
              coverArt: trackCoverArt,
              lrcLyrics: rawLyrics,
              parsedLyrics,
              url: audioPlayUrl,
              format: t.format || 'mp3',
              fileSize: t.fileSize,
              source: 'local_dir',
              filePath: t.filePath,
              remotePath: t.relativePath || t.fileName,
              localFolderName: folderName,
              localFolderId: folderId,
              isOfflineCached: true,
              addedAt: new Date().toISOString(),
            });
          }

          onProgress?.(tracks.length, tracks[tracks.length - 1]?.title || folderName);

          // Yield to browser UI thread
          if (i + CHUNK_SIZE < rawTracks.length) {
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }

        const folder: LocalFolderConfig = {
          id: folderId,
          name: folderName,
          path: folderPath,
          trackCount: tracks.length,
          lastScannedAt: new Date().toISOString(),
          autoRescan: true,
        };

        return { tracks, folder, playlists: [] };
      } catch (err: any) {
        console.error('Tauri folder pick failed:', err);
        notify.error('Folder Scan Failed', err?.message || 'Failed to scan directory');
        return null;
      }
    }

    // 2. Desktop Browser File System Access API mode (Chrome, Edge on Windows 10/11)
    if (supportsFileSystemAccess()) {
      try {
        const dirHandle = await (window as any).showDirectoryPicker({
          id: 'bajaate-raho-music-lib',
          mode: 'readwrite',
        });

        if (!dirHandle) return null;
        return await scanDirectoryHandle(dirHandle, onProgress);
      } catch (err: any) {
        if (err?.name === 'AbortError') return null; // User cancelled dialog
        // Handle iframe security restrictions or missing permission gracefully
        console.info('[FolderPicker] File System Access API unavailable in this context, triggering HTML5 fallback:', err?.name || err);
        return null;
      }
    }

    // Fallback: Notify user to drag & drop or use desktop app
    notify.info(
      'Browser Folder Picker Notice',
      'For direct disk synchronization, run via Tauri Desktop or use a Chromium browser (Edge/Chrome).'
    );
    return null;
  },

  /**
   * Rescan an existing tracked local folder
   */
  async rescanFolder(folder: LocalFolderConfig): Promise<Track[]> {
    if (isTauri()) {
      try {
        const { invoke, convertFileSrc } = await import('@tauri-apps/api/core');
        const result: any = await invoke('scan_local_folder', { folderPath: folder.path });
        return (result?.tracks || []).map((t: any, idx: number) => {
          const title = t.title || t.fileName.replace(/\.[^/.]+$/, '');
          const artist = t.artist || 'Unknown Artist';
          let trackCoverArt = t.coverArt;
          if (trackCoverArt) {
            if (!trackCoverArt.startsWith('data:') && !trackCoverArt.startsWith('http')) {
              trackCoverArt = convertFileSrc(trackCoverArt);
            }
          } else {
            trackCoverArt = generateProceduralCoverArt(title, artist);
          }
          const rawLyrics = t.lrcLyrics || undefined;
          const parsedLyrics = rawLyrics ? parseLrcLyrics(rawLyrics) : undefined;
          const audioPlayUrl = convertFileSrc(t.filePath);

          return {
            id: `tauri-${t.filePath.replace(/[^a-zA-Z0-9_-]/g, '_')}-${idx}`,
            title,
            artist,
            album: t.album || folder.name,
            year: t.year || new Date().getFullYear(),
            genre: t.genre || 'Local Audio',
            bpm: t.bpm,
            duration: t.duration || 180,
            coverArt: trackCoverArt,
            lrcLyrics: rawLyrics,
            parsedLyrics,
            url: audioPlayUrl,
            format: t.format || 'mp3',
            fileSize: t.fileSize,
            source: 'local_dir',
            filePath: t.filePath,
            remotePath: t.relativePath || t.fileName,
            localFolderName: folder.name,
            localFolderId: folder.id,
            isOfflineCached: true,
          };
        });
      } catch (e) {
        console.error('Rescan failed:', e);
        return [];
      }
    }

    const cachedDir = fileRegistry.getDirHandle(folder.id);
    if (cachedDir) {
      const res = await scanDirectoryHandle(cachedDir, undefined, folder.id);
      return res.tracks;
    }

    // Attempt to retrieve from persisted IndexedDB handles
    const persisted = await getPersistedDirectoryHandles();
    const match = persisted.find((p) => p.name === folder.name || p.id === folder.id);
    if (match) {
      try {
        // Query permission
        const permission = await (match.handle as any).requestPermission({ mode: 'readwrite' });
        if (permission === 'granted') {
          const res = await scanDirectoryHandle(match.handle, undefined, folder.id);
          return res.tracks;
        }
      } catch (e) {
        console.warn('Could not re-activate persisted handle:', e);
      }
    }

    return [];
  },

  /**
   * Re-hydrates in-memory directory handles from persistent storage on boot.
   */
  async rehydratePersistedHandles(): Promise<number> {
    try {
      const persisted = await getPersistedDirectoryHandles();
      for (const p of persisted) {
        fileRegistry.setDirHandle(p.id, p.handle);
      }
      return persisted.length;
    } catch {
      return 0;
    }
  },

  /**
   * Resolve a playable audio URL for a local track without loading a duplicate blob into IndexedDB.
   */
  async resolveTrackAudioUrl(track: Track): Promise<string | null> {
    // 1. Tauri Native Desktop mode: stream directly from file path
    if (isTauri() && track.filePath) {
      try {
        const { invoke, convertFileSrc } = await import('@tauri-apps/api/core');
        let targetPath = track.filePath.replace(/\\/g, '/');
        try {
          const resolved = await invoke<string>('resolve_audio_path', { filePath: targetPath });
          if (resolved) {
            targetPath = resolved.replace(/\\/g, '/');
          }
        } catch {
          // Fall back to original file path if resolution is not needed
        }
        return convertFileSrc(targetPath);
      } catch {
        return `asset://${track.filePath.replace(/\\/g, '/')}`;
      }
    }

    // 2. File System Access Handle mode
    let handle = fileRegistry.getFileHandle(track.id);

    // Automatic Handle Re-Hydration & Fallback: If in-memory handle is lost (e.g. reload), re-resolve from persisted directory
    if (!handle && (track.remotePath || track.filePath) && supportsFileSystemAccess()) {
      try {
        const persisted = await getPersistedDirectoryHandles();
        const dirMatch = persisted.find(
          (p) =>
            p.name === track.localFolderName ||
            (track.filePath && track.filePath.replace(/\\/g, '/').startsWith(p.name)) ||
            p.id === track.localFolderId
        ) || (persisted.length === 1 ? persisted[0] : undefined);

        if (dirMatch?.handle) {
          fileRegistry.setDirHandle(dirMatch.id, dirMatch.handle);
          const cleanRel = (track.remotePath || track.filePath || '').replace(/\\/g, '/');
          const parts = cleanRel.split('/').filter(Boolean);
          // If first part is folder name, shift it
          if (parts.length > 1 && parts[0] === dirMatch.name) {
            parts.shift();
          }

          let currentDir = dirMatch.handle;
          for (let i = 0; i < parts.length - 1; i++) {
            currentDir = await (currentDir as any).getDirectoryHandle(parts[i]);
          }
          if (parts.length > 0) {
            const fileName = parts[parts.length - 1];
            const rehydratedHandle = await (currentDir as any).getFileHandle(fileName);
            if (rehydratedHandle) {
              fileRegistry.setFileHandle(track.id, rehydratedHandle);
              handle = rehydratedHandle;
            }
          }
        }
      } catch (rehydrateErr) {
        console.warn('[DesktopBridge] Handle re-hydration fallback:', rehydrateErr);
      }
    }

    if (handle) {
      try {
        const file = await handle.getFile();
        const blobUrl = URL.createObjectURL(file);
        fileRegistry.registerBlobUrl(track.id, blobUrl);
        return blobUrl;
      } catch (e) {
        console.warn('Failed to get file from handle:', e);
      }
    }

    // Fallback: check IndexedDB audio vault without dropping track entry
    try {
      const cached = await audioStorage.getCachedTrackAudioEntry(track.id);
      if (cached && cached.blob && cached.blob.size > 1000) {
        const blobUrl = URL.createObjectURL(cached.blob);
        fileRegistry.registerBlobUrl(track.id, blobUrl);
        return blobUrl;
      }
    } catch {}

    // 3. Fallback: if track.url is already valid http or blob
    if (track.url && (track.url.startsWith('http') || track.url.startsWith('blob:'))) {
      return track.url;
    }

    return null;
  },

  /**
   * CRITICAL FEATURE: Write updated ID3 / Vorbis tags directly to the audio file on disk.
   * When Tag Editor or Smart Identification modifies metadata, this physically writes
   * into the file on the user's hard drive!
   * Enforces in-place overwriting without generating duplicate files.
   */
  async writeTagsToDisk(
    track: Track,
    updatedMeta: Partial<TrackMetadata> & { coverArt?: string }
  ): Promise<{ success: boolean; error?: string }> {
    const targetCoverArt = updatedMeta.coverArt || track.coverArt;
    const imgData = await resolveImageBytes(targetCoverArt);

    // 1. Tauri Native Desktop mode
    if (isTauri() && track.filePath) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('write_audio_tags', {
          filePath: track.filePath.replace(/\\/g, '/'),
          metadata: {
            title: updatedMeta.title ?? track.title,
            artist: updatedMeta.artist ?? track.artist,
            album: updatedMeta.album ?? track.album,
            year: updatedMeta.year ?? track.year,
            genre: updatedMeta.genre ?? track.genre,
            bpm: updatedMeta.bpm ?? track.bpm,
            musicalKey: updatedMeta.musicalKey ?? track.musicalKey,
            comment: updatedMeta.comment ?? track.comment,
            lrcLyrics: updatedMeta.lrcLyrics ?? track.lrcLyrics,
            coverArtBase64: imgData?.dataBase64,
            coverArtMime: imgData?.mimeType,
          },
        });
        return { success: true };
      } catch (err: any) {
        console.error('Tauri native tag write error:', err);
        return { success: false, error: err?.message || 'Native tag write failed' };
      }
    }

    // 2. File System Access API mode (Direct in-place disk file write via createWritable)
    let handle = fileRegistry.getFileHandle(track.id);
    if (!handle && (track.remotePath || track.filePath)) {
      // Re-hydrate handle before write
      await this.resolveTrackAudioUrl(track);
      handle = fileRegistry.getFileHandle(track.id);
    }

    if (handle) {
      try {
        const file = await handle.getFile();
        const buffer = await file.arrayBuffer();

        const fullMeta: TrackMetadata = {
          title: updatedMeta.title ?? track.title,
          artist: updatedMeta.artist ?? track.artist,
          album: updatedMeta.album ?? track.album,
          year: updatedMeta.year ?? track.year,
          genre: updatedMeta.genre ?? track.genre,
          bpm: updatedMeta.bpm ?? track.bpm,
          musicalKey: updatedMeta.musicalKey ?? track.musicalKey,
          comment: updatedMeta.comment ?? track.comment,
          lrcLyrics: updatedMeta.lrcLyrics ?? track.lrcLyrics,
          duration: track.duration,
          trackNumber: updatedMeta.trackNumber ?? track.trackNumber,
        };

        let coverBytes: Uint8Array | undefined;
        if (imgData?.dataBase64) {
          const binaryStr = atob(imgData.dataBase64);
          coverBytes = new Uint8Array(binaryStr.length);
          for (let i = 0; i < binaryStr.length; i++) {
            coverBytes[i] = binaryStr.charCodeAt(i);
          }
        }

        const updatedTaggedBuffer = writeId3v2TagsToAudio(buffer, fullMeta, coverBytes, imgData?.mimeType);

        // Strict in-place overwrite on the same physical file path without creating duplicates
        const writable = await (handle as any).createWritable({ keepExistingData: false });
        await writable.write(updatedTaggedBuffer);
        await writable.close();

        return { success: true };
      } catch (err: any) {
        console.error('Direct disk file write error:', err);
        return { success: false, error: err?.message || 'Disk write permission denied' };
      }
    }

    return {
      success: false,
      error: 'No direct filesystem handle available for this track (stored remotely or in browser sandbox).',
    };
  },

  /**
   * Write or save cover art to disk for native desktop track
   */
  async writeCoverArtToDisk(track: Track, coverArtUrl: string): Promise<{ success: boolean; error?: string }> {
    try {
      if (isTauri() && track.filePath) {
        const imgData = await resolveImageBytes(coverArtUrl);
        if (imgData) {
          const { invoke } = await import('@tauri-apps/api/core');
          await invoke('write_audio_tags', {
            filePath: track.filePath,
            metadata: {
              title: track.title,
              artist: track.artist,
              album: track.album,
              year: track.year,
              genre: track.genre,
              bpm: track.bpm,
              musicalKey: track.musicalKey,
              comment: track.comment,
              lrcLyrics: track.lrcLyrics,
              coverArtBase64: imgData.dataBase64,
              coverArtMime: imgData.mimeType,
            },
          });
        }
        return { success: true };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Could not write cover art to disk' };
    }
  },

  /**
   * Reveal file in Windows Explorer or macOS Finder
   */
  async revealInFileManager(track: Track): Promise<void> {
    if (isTauri() && track.filePath) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('reveal_file', { filePath: track.filePath });
        return;
      } catch (e) {
        console.warn('Could not reveal file in Tauri:', e);
      }
    }

    if (track.filePath || track.remotePath) {
      notify.info('File Location', `${track.localFolderName ? `[${track.localFolderName}] ` : ''}${track.filePath || track.remotePath}`);
    }
  },

  /**
   * Request OS memory working set trimming when minimized or entering background mode
   */
  async trimMemory(): Promise<void> {
    if (isTauri()) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('trim_memory');
      } catch {
        // Silently continue if not running on Windows or command unavailable
      }
    }
  },

  /**
   * Save tags to audio file on disk (Tauri native desktop)
   */
  async saveTagsToAudioFile(
    filePath: string,
    tags: {
      title?: string;
      artist?: string;
      album?: string;
      year?: number;
      genre?: string;
      coverArtUrl?: string;
      lyrics?: string;
      lrcLyrics?: string;
      trackNumber?: number;
    }
  ): Promise<boolean> {
    if (isTauri() && filePath) {
      try {
        const imgData = await resolveImageBytes(tags.coverArtUrl);
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('write_audio_tags', {
          filePath,
          metadata: {
            title: tags.title,
            artist: tags.artist,
            album: tags.album,
            year: tags.year,
            genre: tags.genre,
            trackNumber: tags.trackNumber,
            comment: '',
            lrcLyrics: tags.lrcLyrics || tags.lyrics,
            coverArtBase64: imgData?.dataBase64,
            coverArtMime: imgData?.mimeType,
          },
        });
        return true;
      } catch (err) {
        console.error('saveTagsToAudioFile error:', err);
        return false;
      }
    }
    return false;
  },

  async rewriteAndArchiveTrack(
    track: Track,
    updatedMeta: Partial<TrackMetadata> & { coverArt?: string },
    options: {
      lyrics?: string;
      createSidecarLrc?: boolean;
      createSidecarCover?: boolean;
      onStepProgress?: (step: 'archiving' | 'embedding' | 'writing_lrc' | 'writing_cover' | 'verifying', details: string) => void;
    } = {}
  ) {
    const { deviceSyncEngine } = await import('@/lib/audio/deviceSyncEngine');
    return deviceSyncEngine.rewriteAndArchiveTrack({
      track,
      updatedMetadata: updatedMeta,
      lyrics: options.lyrics || updatedMeta.lrcLyrics || track.lrcLyrics,
      artworkUrl: updatedMeta.coverArt || track.coverArt,
      createSidecarLrc: options.createSidecarLrc ?? true,
      createSidecarCover: options.createSidecarCover ?? true,
      onStepProgress: options.onStepProgress,
    });
  },

  /**
   * Write track tags alias for desktop bridge
   */
  async writeTrackTags(
    filePath: string,
    tags: {
      title?: string;
      artist?: string;
      album?: string;
      year?: number;
      genre?: string;
      coverArtUrl?: string;
      lyrics?: string;
      lrcLyrics?: string;
    }
  ): Promise<boolean> {
    return this.saveTagsToAudioFile(filePath, tags);
  },
};
