/*
 * Provide backup service logic for local data storage.
 * Keep this local data storage behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/storage/indexedDb.ts`.
 */

import JSZip from 'jszip';
import { Track, Playlist, RemoteDriveConfig, ApiKeyConfig, AudioEngineSettings, CustomizationSettings, LocalFolderConfig } from '@/types/audio';
import { audioStorage, CoverStoreEntry } from './indexedDb';
import { objectUrlRegistry } from './objectUrlRegistry';
import { notify } from '@/lib/toast';

export interface BackupExportOptions {
  includeAudioFiles: boolean;       // Binary blobs for offline and locally uploaded tracks
  includePlaylists: boolean;        // .m3u8 files and playlists.json manifest
  includeMetadata: boolean;         // Catalog tracks, lyrics, ratings, play counts
  includeCovers: boolean;           // High-res & optimized cached cover art blobs
  includeSettings: boolean;         // Audio EQ, DSP, themes, UI preferences, drives
  includeSmartCaches: boolean;      // Fingerprints and Smart Identification cache
  includeApiKeys: boolean;          // Optional user API keys (off by default)
}

export const DEFAULT_BACKUP_OPTIONS: BackupExportOptions = {
  includeAudioFiles: true,
  includePlaylists: true,
  includeMetadata: true,
  includeCovers: true,
  includeSettings: true,
  includeSmartCaches: true,
  includeApiKeys: false,
};

export interface BackupManifest {
  app: string;
  schemaVersion: number;
  exportTimestamp: number;
  exportDate: string;
  options: BackupExportOptions;
  summary: {
    tracksCount: number;
    playlistsCount: number;
    audioFilesCount: number;
    coversCount: number;
    totalAudioBytesEstimate: number;
  };
  audioFileMap: Record<string, string>; // trackId -> zip path (e.g. 'audio/track-123.mp3')
  coverFileMap: Record<string, string>; // coverKey -> zip path (e.g. 'covers/key.jpg')
}

export interface BackupInspectionResult {
  isValid: boolean;
  isPlaylistOnly: boolean;
  schemaVersion?: number;
  exportDate?: string;
  summary: {
    tracksCount: number;
    playlistsCount: number;
    audioFilesCount: number;
    coversCount: number;
    hasSettings: boolean;
    hasAudioFiles: boolean;
    hasPlaylists: boolean;
    hasMetadata: boolean;
    hasCovers: boolean;
    hasSmartCaches: boolean;
  };
  playlistsPreview: Array<{ id: string; name: string; trackCount: number }>;
  tracksPreview: Array<{ title: string; artist: string; album?: string; format?: string }>;
  error?: string;
}

export interface BackupImportResult {
  success: boolean;
  mode: 'overwrite' | 'merge';
  tracksImported: number;
  tracksMerged: number;
  playlistsImported: number;
  audioBlobsImported: number;
  coversImported: number;
  settingsRestored: boolean;
  error?: string;
}

// Helper to determine clean file extension from track format or mime
function getAudioExtension(track?: Track, mimeType?: string): string {
  if (track?.format) {
    const fmt = track.format.toLowerCase();
    if (['mp3', 'flac', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'webm'].includes(fmt)) return fmt;
  }
  if (mimeType) {
    if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'mp3';
    if (mimeType.includes('flac')) return 'flac';
    if (mimeType.includes('wav')) return 'wav';
    if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a';
    if (mimeType.includes('ogg')) return 'ogg';
    if (mimeType.includes('webm')) return 'webm';
  }
  if (track?.filePath) {
    const ext = track.filePath.split('.').pop()?.toLowerCase();
    if (ext && ext.length <= 4) return ext;
  }
  return 'mp3';
}

function sanitizeFileName(name: string): string {
  return name.replace(/[/\\?%*:|"<>]/g, '_').trim().slice(0, 100) || 'track';
}

/**
 * Generate standard Extended M3U8 string for a playlist
 */
export function generateM3u8Content(playlist: Playlist, tracks: Track[], audioFileMap: Record<string, string>): string {
  const trackMap = new Map(tracks.map((t) => [t.id, t]));
  const lines: string[] = [
    '#EXTM3U',
    '#EXTENC:UTF-8',
    `#PLAYLIST:${playlist.name}`,
    `#COMMENT:${playlist.description || 'Exported from Bajaate Raho'}`,
    '',
  ];

  for (const trackId of playlist.trackIds) {
    const track = trackMap.get(trackId);
    if (!track) continue;

    const dur = track.duration && isFinite(track.duration) && track.duration > 0 ? Math.round(track.duration) : -1;
    lines.push(`#EXTINF:${dur},${track.artist || 'Unknown Artist'} - ${track.title || 'Untitled'}`);

    // If audio blob was exported into zip, use the relative zip audio path; otherwise use sourceUrl or url
    const zipPath = audioFileMap[track.id];
    if (zipPath) {
      lines.push(zipPath);
    } else if (track.sourceUrl && !track.sourceUrl.startsWith('blob:')) {
      lines.push(track.sourceUrl);
    } else if (track.url && !track.url.startsWith('blob:')) {
      lines.push(track.url);
    } else {
      lines.push(`audio/${track.id}.mp3`);
    }
  }

  return lines.join('\n');
}

/**
 * Parse an M3U / M3U8 string into playlist title and track descriptors
 */
export function parseM3u8Content(content: string, fallbackName: string = 'Imported Playlist'): { name: string; tracks: Partial<Track>[] } {
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let playlistName = fallbackName;
  const parsedTracks: Partial<Track>[] = [];

  let currentTitle = '';
  let currentArtist = '';
  let currentDuration = 0;

  for (const line of lines) {
    if (line.startsWith('#PLAYLIST:')) {
      playlistName = line.slice(10).trim() || fallbackName;
    } else if (line.startsWith('#EXTINF:')) {
      // Format: #EXTINF:<dur>,<artist> - <title> or #EXTINF:<dur>,<title>
      const info = line.slice(8);
      const commaIdx = info.indexOf(',');
      if (commaIdx !== -1) {
        const durStr = info.slice(0, commaIdx).trim();
        const dur = parseFloat(durStr);
        if (!isNaN(dur) && dur > 0) currentDuration = dur;

        const namePart = info.slice(commaIdx + 1).trim();
        const dashIdx = namePart.indexOf(' - ');
        if (dashIdx !== -1) {
          currentArtist = namePart.slice(0, dashIdx).trim();
          currentTitle = namePart.slice(dashIdx + 3).trim();
        } else {
          currentTitle = namePart;
          currentArtist = 'Unknown Artist';
        }
      }
    } else if (!line.startsWith('#')) {
      // Audio path or URL line
      const trackId = `m3u-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      parsedTracks.push({
        id: trackId,
        title: currentTitle || line.split('/').pop()?.replace(/\.[^/.]+$/, '') || 'Untitled',
        artist: currentArtist || 'Unknown Artist',
        duration: currentDuration,
        url: line,
        source: line.includes('youtube') || line.includes('youtu.be') ? 'youtube' : 'local',
      });
      currentTitle = '';
      currentArtist = '';
      currentDuration = 0;
    }
  }

  return { name: playlistName, tracks: parsedTracks };
}

/**
 * EXPORT: Gathers site data and compiles a clean, compressed ZIP bundle
 */
export async function exportSiteDataAsZip(
  options: BackupExportOptions,
  currentAppState: {
    tracks: Track[];
    playlists: Playlist[];
    remoteDrives?: RemoteDriveConfig[];
    audioSettings?: AudioEngineSettings;
    customization?: CustomizationSettings;
    apiKeyConfig?: ApiKeyConfig;
    localFolders?: LocalFolderConfig[];
  },
  onProgress?: (step: string, percent: number) => void
): Promise<Blob> {
  onProgress?.('Preparing backup workspace...', 5);
  const zip = new JSZip();

  const tracks = currentAppState.tracks || [];
  const playlists = currentAppState.playlists || [];
  const audioFileMap: Record<string, string> = {};
  const coverFileMap: Record<string, string> = {};
  let totalAudioBytesEstimate = 0;

  // 1. Audio Media Blobs (Binary Blobs for offline cache and imported tracks)
  let audioBlobsList: Array<{ trackId: string; blob: Blob; cachedAt?: number; sourceUrl?: string | null; verified?: boolean; isPermanent?: boolean }> = [];
  if (options.includeAudioFiles) {
    onProgress?.('Querying local offline audio buffers...', 10);
    audioBlobsList = await audioStorage.getAllAudioBlobEntries();
    const trackMap = new Map(tracks.map((t) => [t.id, t]));

    const audioFolder = zip.folder('audio');
    const totalBlobs = audioBlobsList.length;

    for (let i = 0; i < totalBlobs; i++) {
      const entry = audioBlobsList[i];
      if (!entry.blob || !entry.trackId) continue;

      const track = trackMap.get(entry.trackId);
      const ext = getAudioExtension(track, entry.blob.type);
      const cleanArtist = sanitizeFileName(track?.artist || 'Unknown');
      const cleanTitle = sanitizeFileName(track?.title || entry.trackId);
      const fileName = `${cleanArtist} - ${cleanTitle} [${entry.trackId}].${ext}`;
      const relativePath = `audio/${fileName}`;

      audioFolder?.file(fileName, entry.blob);
      audioFileMap[entry.trackId] = relativePath;
      totalAudioBytesEstimate += entry.blob.size || 0;

      if (i % 5 === 0 || i === totalBlobs - 1) {
        const pct = 10 + Math.round((i / (totalBlobs || 1)) * 30);
        onProgress?.(`Archiving audio track ${i + 1}/${totalBlobs}...`, pct);
        await new Promise((r) => setTimeout(r, 0)); // Allow UI tick
      }
    }
  }

  // 2. Cover Art Blobs
  if (options.includeCovers) {
    onProgress?.('Gathering cached album artwork...', 42);
    const coversList = await audioStorage.getAllCoverEntries();
    const coversFolder = zip.folder('covers');

    for (let i = 0; i < coversList.length; i++) {
      const cover = coversList[i];
      if (!cover.blob) continue;
      const cleanKey = cover.key.replace(/[:/\\]/g, '_');
      const ext = cover.mime?.includes('png') ? 'png' : cover.mime?.includes('webp') ? 'webp' : 'jpg';
      const fileName = `${cleanKey}.${ext}`;
      coversFolder?.file(fileName, cover.blob);
      coverFileMap[cover.key] = `covers/${fileName}`;
    }
  }

  // 3. Playlists (Standard .m3u8 files and playlists.json)
  if (options.includePlaylists) {
    onProgress?.('Exporting playlist files (.m3u8)...', 48);
    const playlistsFolder = zip.folder('playlists');

    for (const pl of playlists) {
      const safeName = sanitizeFileName(pl.name);
      const m3u8Content = generateM3u8Content(pl, tracks, audioFileMap);
      playlistsFolder?.file(`${safeName}.m3u8`, m3u8Content);
    }
  }

  // 4. Metadata JSON files
  onProgress?.('Serializing metadata, lyrics, and configurations...', 55);
  const metadataFolder = zip.folder('metadata');

  if (options.includeMetadata) {
    metadataFolder?.file('tracks.json', JSON.stringify(tracks, null, 2));
  }

  if (options.includePlaylists) {
    metadataFolder?.file('playlists.json', JSON.stringify(playlists, null, 2));
  }

  if (options.includeSettings) {
    const appConfigEntries = await audioStorage.getAllAppConfigs();
    metadataFolder?.file('appConfig.json', JSON.stringify(appConfigEntries, null, 2));

    if (currentAppState.remoteDrives) {
      metadataFolder?.file('remoteDrives.json', JSON.stringify(currentAppState.remoteDrives, null, 2));
    }
    if (currentAppState.localFolders) {
      metadataFolder?.file('localFolders.json', JSON.stringify(currentAppState.localFolders, null, 2));
    }
    if (currentAppState.audioSettings) {
      metadataFolder?.file('audioSettings.json', JSON.stringify(currentAppState.audioSettings, null, 2));
    }
    if (currentAppState.customization) {
      metadataFolder?.file('customization.json', JSON.stringify(currentAppState.customization, null, 2));
    }
  }

  if (options.includeApiKeys && currentAppState.apiKeyConfig) {
    metadataFolder?.file('apiKeyConfig.json', JSON.stringify(currentAppState.apiKeyConfig, null, 2));
  }

  if (options.includeSmartCaches) {
    const fps = await audioStorage.getAllFingerprints();
    const smartIds = await audioStorage.getAllSmartIdEntries();
    metadataFolder?.file('fingerprints.json', JSON.stringify(fps, null, 2));
    metadataFolder?.file('smartIdCache.json', JSON.stringify(smartIds, null, 2));
  }

  // 5. Construct Master Manifest
  const manifest: BackupManifest = {
    app: 'bajaate-raho',
    schemaVersion: 1,
    exportTimestamp: Date.now(),
    exportDate: new Date().toISOString(),
    options,
    summary: {
      tracksCount: tracks.length,
      playlistsCount: playlists.length,
      audioFilesCount: Object.keys(audioFileMap).length,
      coversCount: Object.keys(coverFileMap).length,
      totalAudioBytesEstimate,
    },
    audioFileMap,
    coverFileMap,
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  // 6. Compress and build Blob with streaming progress
  onProgress?.('Compressing backup archive into ZIP file...', 65);

  const zipBlob = await zip.generateAsync(
    {
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    },
    (metadata) => {
      const progress = 65 + Math.round((metadata.percent / 100) * 33);
      onProgress?.(`Compressing: ${metadata.percent.toFixed(0)}%`, Math.min(99, progress));
    }
  );

  onProgress?.('Archive creation complete!', 100);
  return zipBlob;
}

/**
 * Triggers native browser download for a generated backup zip blob
 */
export function downloadBackupZip(blob: Blob, customName?: string) {
  const dateStr = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const filename = customName || `bajaate-raho-backup-${dateStr}.zip`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();

  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
}

/**
 * INSPECT: Unpacks and inspects an uploaded backup zip file before restoration
 */
export async function inspectBackupZip(file: File): Promise<BackupInspectionResult> {
  try {
    const zip = await JSZip.loadAsync(file);

    // Case 1: Standard Bajaate Raho Backup with manifest.json
    const manifestFile = zip.file('manifest.json');
    if (manifestFile) {
      const manifestText = await manifestFile.async('string');
      const manifest: BackupManifest = JSON.parse(manifestText);

      let tracksPreview: Array<{ title: string; artist: string; album?: string; format?: string }> = [];
      const tracksFile = zip.file('metadata/tracks.json');
      if (tracksFile) {
        try {
          const tText = await tracksFile.async('string');
          const tList: Track[] = JSON.parse(tText);
          tracksPreview = tList.slice(0, 15).map((t) => ({
            title: t.title,
            artist: t.artist,
            album: t.album,
            format: t.format,
          }));
        } catch {}
      }

      let playlistsPreview: Array<{ id: string; name: string; trackCount: number }> = [];
      const plFile = zip.file('metadata/playlists.json');
      if (plFile) {
        try {
          const plText = await plFile.async('string');
          const plList: Playlist[] = JSON.parse(plText);
          playlistsPreview = plList.map((p) => ({
            id: p.id,
            name: p.name,
            trackCount: p.trackIds?.length || 0,
          }));
        } catch {}
      }

      // Check if it's playlist-only
      const isPlaylistOnly =
        manifest.summary.playlistsCount > 0 &&
        manifest.summary.audioFilesCount === 0 &&
        (!manifest.options.includeMetadata || manifest.summary.tracksCount === 0);

      return {
        isValid: true,
        isPlaylistOnly,
        schemaVersion: manifest.schemaVersion,
        exportDate: manifest.exportDate,
        summary: {
          tracksCount: manifest.summary.tracksCount || tracksPreview.length,
          playlistsCount: manifest.summary.playlistsCount || playlistsPreview.length,
          audioFilesCount: manifest.summary.audioFilesCount,
          coversCount: manifest.summary.coversCount,
          hasSettings: Boolean(zip.file('metadata/appConfig.json')),
          hasAudioFiles: manifest.summary.audioFilesCount > 0,
          hasPlaylists: manifest.summary.playlistsCount > 0,
          hasMetadata: Boolean(tracksFile),
          hasCovers: manifest.summary.coversCount > 0,
          hasSmartCaches: Boolean(zip.file('metadata/fingerprints.json')),
        },
        playlistsPreview,
        tracksPreview,
      };
    }

    // Case 2: Loose .m3u / .m3u8 Playlist Zip Archive
    const m3uFiles = Object.keys(zip.files).filter((name) => name.toLowerCase().endsWith('.m3u8') || name.toLowerCase().endsWith('.m3u'));
    if (m3uFiles.length > 0) {
      const playlistsPreview: Array<{ id: string; name: string; trackCount: number }> = [];
      const tracksPreview: Array<{ title: string; artist: string; album?: string }> = [];

      for (const m3uPath of m3uFiles) {
        const fileObj = zip.file(m3uPath);
        if (!fileObj) continue;
        const text = await fileObj.async('string');
        const defaultName = m3uPath.split('/').pop()?.replace(/\.[^/.]+$/, '') || 'Playlist';
        const parsed = parseM3u8Content(text, defaultName);
        playlistsPreview.push({
          id: `m3u-${m3uPath}`,
          name: parsed.name,
          trackCount: parsed.tracks.length,
        });

        parsed.tracks.slice(0, 5).forEach((t) => {
          tracksPreview.push({
            title: t.title || 'Untitled',
            artist: t.artist || 'Unknown Artist',
          });
        });
      }

      return {
        isValid: true,
        isPlaylistOnly: true,
        summary: {
          tracksCount: tracksPreview.length,
          playlistsCount: m3uFiles.length,
          audioFilesCount: 0,
          coversCount: 0,
          hasSettings: false,
          hasAudioFiles: false,
          hasPlaylists: true,
          hasMetadata: true,
          hasCovers: false,
          hasSmartCaches: false,
        },
        playlistsPreview,
        tracksPreview: tracksPreview.slice(0, 15),
      };
    }

    return {
      isValid: false,
      isPlaylistOnly: false,
      summary: {
        tracksCount: 0,
        playlistsCount: 0,
        audioFilesCount: 0,
        coversCount: 0,
        hasSettings: false,
        hasAudioFiles: false,
        hasPlaylists: false,
        hasMetadata: false,
        hasCovers: false,
        hasSmartCaches: false,
      },
      playlistsPreview: [],
      tracksPreview: [],
      error: 'Unrecognized ZIP structure: missing manifest.json or .m3u8 playlists.',
    };
  } catch (err: any) {
    return {
      isValid: false,
      isPlaylistOnly: false,
      summary: {
        tracksCount: 0,
        playlistsCount: 0,
        audioFilesCount: 0,
        coversCount: 0,
        hasSettings: false,
        hasAudioFiles: false,
        hasPlaylists: false,
        hasMetadata: false,
        hasCovers: false,
        hasSmartCaches: false,
      },
      playlistsPreview: [],
      tracksPreview: [],
      error: err?.message || 'Failed to read zip archive.',
    };
  }
}

/**
 * IMPORT: Restores or merges data from an uploaded backup ZIP into the application
 */
export async function importSiteDataFromZip(
  file: File,
  mode: 'overwrite' | 'merge',
  currentAppState: {
    tracks: Track[];
    playlists: Playlist[];
    remoteDrives?: RemoteDriveConfig[];
  },
  onProgress?: (step: string, percent: number) => void
): Promise<BackupImportResult> {
  onProgress?.('Opening and reading backup package...', 5);
  const zip = await JSZip.loadAsync(file);

  const manifestFile = zip.file('manifest.json');
  let manifest: BackupManifest | null = null;
  if (manifestFile) {
    try {
      const mText = await manifestFile.async('string');
      manifest = JSON.parse(mText);
    } catch {}
  }

  // 1. Unpack Audio Blobs
  const incomingAudioBlobs: Array<{ trackId: string; blob: Blob; cachedAt?: number; sourceUrl?: string | null; verified?: boolean; isPermanent?: boolean }> = [];
  const audioFileMap = manifest?.audioFileMap || {};
  const audioKeys = Object.keys(zip.files).filter((p) => p.startsWith('audio/') && !zip.files[p].dir);

  if (audioKeys.length > 0) {
    onProgress?.(`Extracting ${audioKeys.length} audio media files...`, 15);

    // Invert audioFileMap if present (path -> trackId)
    const pathToTrackId: Record<string, string> = {};
    for (const [tId, p] of Object.entries(audioFileMap)) {
      pathToTrackId[p] = tId;
      pathToTrackId[p.replace(/^audio\//, '')] = tId;
    }

    for (let i = 0; i < audioKeys.length; i++) {
      const path = audioKeys[i];
      const fileEntry = zip.file(path);
      if (!fileEntry) continue;

      let trackId = pathToTrackId[path] || pathToTrackId[path.replace(/^audio\//, '')];
      if (!trackId) {
        // Fallback: extract trackId from filename pattern e.g. "Artist - Title [track-123].mp3"
        const match = path.match(/\[([a-zA-Z0-9_-]+)\]\.[a-zA-Z0-9]+$/);
        if (match && match[1]) {
          trackId = match[1];
        } else {
          trackId = path.split('/').pop()?.replace(/\.[^/.]+$/, '') || `audio-${i}`;
        }
      }

      const blob = await fileEntry.async('blob');
      incomingAudioBlobs.push({
        trackId,
        blob,
        cachedAt: Date.now(),
        verified: true,
        isPermanent: true,
      });

      if (i % 5 === 0 || i === audioKeys.length - 1) {
        const pct = 15 + Math.round((i / (audioKeys.length || 1)) * 30);
        onProgress?.(`Unpacking audio media ${i + 1}/${audioKeys.length}...`, pct);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  }

  // 2. Unpack Cover Blobs
  const incomingCovers: CoverStoreEntry[] = [];
  const coverKeys = Object.keys(zip.files).filter((p) => p.startsWith('covers/') && !zip.files[p].dir);

  if (coverKeys.length > 0) {
    onProgress?.(`Extracting ${coverKeys.length} album cover artworks...`, 48);
    for (const path of coverKeys) {
      const fileEntry = zip.file(path);
      if (!fileEntry) continue;
      const blob = await fileEntry.async('blob');
      const filename = path.split('/').pop() || '';
      const baseKey = filename.replace(/\.[^/.]+$/, '');
      const isLg = baseKey.endsWith('_lg');
      const size = isLg ? 'lg' : 'sm';
      const cleanCoverKey = baseKey.replace(/_(lg|sm)$/, '');

      incomingCovers.push({
        key: `${cleanCoverKey}:${size}`,
        coverKey: cleanCoverKey,
        size,
        blob,
        mime: blob.type || 'image/jpeg',
        w: isLg ? 1080 : 300,
        h: isLg ? 1080 : 300,
        createdAt: Date.now(),
      });
    }
  }

  // 3. Unpack Tracks & Playlists Metadata
  onProgress?.('Processing track catalog and playlists...', 58);
  let incomingTracks: Track[] = [];
  const tracksFile = zip.file('metadata/tracks.json');
  if (tracksFile) {
    try {
      const text = await tracksFile.async('string');
      incomingTracks = JSON.parse(text);
    } catch {}
  }

  let incomingPlaylists: Playlist[] = [];
  const plFile = zip.file('metadata/playlists.json');
  if (plFile) {
    try {
      const text = await plFile.async('string');
      incomingPlaylists = JSON.parse(text);
    } catch {}
  }

  // If loose .m3u files exist, parse them and integrate
  const m3uFiles = Object.keys(zip.files).filter((p) => (p.endsWith('.m3u8') || p.endsWith('.m3u')) && !p.startsWith('metadata/'));
  for (const m3uPath of m3uFiles) {
    const f = zip.file(m3uPath);
    if (!f) continue;
    const text = await f.async('string');
    const defaultName = m3uPath.split('/').pop()?.replace(/\.[^/.]+$/, '') || 'Playlist';
    const parsed = parseM3u8Content(text, defaultName);

    const m3uTrackIds: string[] = [];
    for (const t of parsed.tracks) {
      if (!t.title) continue;
      // Match against incoming tracks or create new
      let match = incomingTracks.find((it) => it.title.toLowerCase() === (t.title || '').toLowerCase());
      if (!match) {
        match = {
          id: t.id || `m3u-t-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: t.title || 'Untitled',
          artist: t.artist || 'Unknown Artist',
          album: parsed.name,
          duration: t.duration || 0,
          url: t.url || '',
          source: t.url?.includes('youtube') || t.url?.includes('youtu.be') ? 'youtube' : 'local',
        } as Track;
        incomingTracks.push(match);
      }
      m3uTrackIds.push(match.id);
    }

    // Add or merge playlist
    const existingPl = incomingPlaylists.find((p) => p.name.toLowerCase() === parsed.name.toLowerCase());
    if (existingPl) {
      const set = new Set([...existingPl.trackIds, ...m3uTrackIds]);
      existingPl.trackIds = Array.from(set);
    } else {
      incomingPlaylists.push({
        id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: parsed.name,
        description: `Restored from ${m3uPath}`,
        trackIds: m3uTrackIds,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
  }

  // 4. Unpack Settings, Remote Drives & Caches
  let incomingAppConfigs: Array<{ key: string; value: any }> = [];
  const appConfigFile = zip.file('metadata/appConfig.json');
  if (appConfigFile) {
    try {
      const text = await appConfigFile.async('string');
      incomingAppConfigs = JSON.parse(text);
    } catch {}
  }

  let incomingDrives: RemoteDriveConfig[] = [];
  const drivesFile = zip.file('metadata/remoteDrives.json');
  if (drivesFile) {
    try {
      const text = await drivesFile.async('string');
      incomingDrives = JSON.parse(text);
    } catch {}
  }

  let incomingFingerprints: any[] = [];
  const fpFile = zip.file('metadata/fingerprints.json');
  if (fpFile) {
    try {
      const text = await fpFile.async('string');
      incomingFingerprints = JSON.parse(text);
    } catch {}
  }

  let incomingSmartId: any[] = [];
  const smartIdFile = zip.file('metadata/smartIdCache.json');
  if (smartIdFile) {
    try {
      const text = await smartIdFile.async('string');
      incomingSmartId = JSON.parse(text);
    } catch {}
  }

  // 5. Apply to Database and Memory State according to user-selected mode
  onProgress?.('Saving data to persistent database...', 75);

  let finalTracks: Track[] = [];
  let finalPlaylists: Playlist[] = [];
  let tracksMergedCount = 0;

  if (mode === 'overwrite') {
    // Overwrite mode: replace tracks and playlists with imported data
    finalTracks = incomingTracks.length > 0 ? incomingTracks : currentAppState.tracks;
    finalPlaylists = incomingPlaylists.length > 0 ? incomingPlaylists : currentAppState.playlists;

    // Clear existing cache and write incoming
    await audioStorage.saveTracks(finalTracks);
    await audioStorage.savePlaylists(finalPlaylists);

    if (incomingAudioBlobs.length > 0) {
      await audioStorage.saveAudioBlobsBatch(incomingAudioBlobs);
    }
    if (incomingCovers.length > 0) {
      await audioStorage.saveCoverEntries(incomingCovers);
    }
    if (incomingAppConfigs.length > 0) {
      await audioStorage.saveAppConfigsBatch(incomingAppConfigs);
    }
    if (incomingDrives.length > 0) {
      await audioStorage.saveRemoteDrives(incomingDrives);
    }
    if (incomingFingerprints.length > 0) {
      await audioStorage.saveFingerprintsBatch(incomingFingerprints);
    }
    if (incomingSmartId.length > 0) {
      await audioStorage.saveSmartIdEntriesBatch(incomingSmartId);
    }
  } else {
    // Merge / Union Mode
    onProgress?.('Computing non-destructive union with current library...', 80);

    // Track matching map: ID or normalized (title + artist)
    const existingTrackMap = new Map(currentAppState.tracks.map((t) => [t.id, t]));
    const normKey = (t: Partial<Track>) => `${(t.title || '').trim().toLowerCase()}:::${(t.artist || '').trim().toLowerCase()}`;
    const existingNormMap = new Map(currentAppState.tracks.map((t) => [normKey(t), t]));

    const mergedTracks = [...currentAppState.tracks];

    for (const inTrack of incomingTracks) {
      const existing = existingTrackMap.get(inTrack.id) || existingNormMap.get(normKey(inTrack));
      if (existing) {
        // Track exists: enrich missing metadata & lyrics
        let enriched = false;
        if (!existing.lyrics && inTrack.lyrics) {
          existing.lyrics = inTrack.lyrics;
          enriched = true;
        }
        if (!existing.lrcLyrics && inTrack.lrcLyrics) {
          existing.lrcLyrics = inTrack.lrcLyrics;
          existing.parsedLyrics = inTrack.parsedLyrics;
          enriched = true;
        }
        if (!existing.coverArt && inTrack.coverArt) {
          existing.coverArt = inTrack.coverArt;
          enriched = true;
        }
        if ((!existing.duration || existing.duration <= 0) && inTrack.duration && inTrack.duration > 0) {
          existing.duration = inTrack.duration;
          enriched = true;
        }
        if (enriched) tracksMergedCount++;
      } else {
        // Brand new track: add to library
        mergedTracks.push(inTrack);
        existingTrackMap.set(inTrack.id, inTrack);
        existingNormMap.set(normKey(inTrack), inTrack);
      }
    }
    finalTracks = mergedTracks;

    // Playlists Union
    const existingPlMap = new Map(currentAppState.playlists.map((p) => [p.id, p]));
    const existingPlNameMap = new Map(currentAppState.playlists.map((p) => [p.name.trim().toLowerCase(), p]));
    const mergedPlaylists = [...currentAppState.playlists];

    for (const inPl of incomingPlaylists) {
      const existingPl = existingPlMap.get(inPl.id) || existingPlNameMap.get(inPl.name.trim().toLowerCase());
      if (existingPl) {
        // Union trackIds preserving unique set
        const combined = Array.from(new Set([...existingPl.trackIds, ...inPl.trackIds]));
        existingPl.trackIds = combined;
        existingPl.updatedAt = new Date().toISOString();
      } else {
        mergedPlaylists.push(inPl);
        existingPlMap.set(inPl.id, inPl);
        existingPlNameMap.set(inPl.name.trim().toLowerCase(), inPl);
      }
    }
    finalPlaylists = mergedPlaylists;

    // Save merged catalogs
    await audioStorage.saveTracks(finalTracks);
    await audioStorage.savePlaylists(finalPlaylists);

    // Save incoming audio blobs
    if (incomingAudioBlobs.length > 0) {
      await audioStorage.saveAudioBlobsBatch(incomingAudioBlobs);
    }
    // Save covers
    if (incomingCovers.length > 0) {
      await audioStorage.saveCoverEntries(incomingCovers);
    }
    // Remote drives merge
    if (incomingDrives.length > 0 && currentAppState.remoteDrives) {
      const driveMap = new Map(currentAppState.remoteDrives.map((d) => [d.id, d]));
      incomingDrives.forEach((d) => driveMap.set(d.id, d));
      await audioStorage.saveRemoteDrives(Array.from(driveMap.values()));
    }
    // Caches merge
    if (incomingFingerprints.length > 0) {
      await audioStorage.saveFingerprintsBatch(incomingFingerprints);
    }
    if (incomingSmartId.length > 0) {
      await audioStorage.saveSmartIdEntriesBatch(incomingSmartId);
    }
  }

  // 6. Connect audio blobs to objectUrlRegistry so tracks with source: 'local' can play immediately
  for (const blobEntry of incomingAudioBlobs) {
    if (blobEntry.blob && blobEntry.trackId) {
      const url = objectUrlRegistry.create(blobEntry.blob, blobEntry.trackId);
      const targetTrack = finalTracks.find((t) => t.id === blobEntry.trackId);
      if (targetTrack && targetTrack.source === 'local') {
        targetTrack.url = url;
      }
    }
  }

  onProgress?.('Finalizing restoration...', 98);

  return {
    success: true,
    mode,
    tracksImported: incomingTracks.length,
    tracksMerged: tracksMergedCount,
    playlistsImported: incomingPlaylists.length,
    audioBlobsImported: incomingAudioBlobs.length,
    coversImported: incomingCovers.length,
    settingsRestored: incomingAppConfigs.length > 0,
  };
}
