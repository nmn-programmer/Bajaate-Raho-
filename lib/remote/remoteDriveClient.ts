'use client';

/*
 * Provide remote drive client logic for remote.
 * Keep this remote behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/native/desktopBridge.ts`.
 */

import { RemoteDriveConfig, Track } from '@/types/audio';
import { isTauri } from '@/lib/native/desktopBridge';

export type RemoteSyncAction = 'test_connection' | 'scan_drive' | 'write_back_tags';

export interface RemoteSyncPayload {
  action: RemoteSyncAction;
  driveConfig: Partial<RemoteDriveConfig>;
  trackId?: string;
  remotePath?: string;
  metadata?: any;
}

export interface RemoteSyncClientResponse {
  success: boolean;
  tracks?: Track[];
  scannedCount?: number;
  syncedAt?: string;
  message?: string;
  latencyMs?: number;
  remotePath?: string;
  driveId?: string;
  driveName?: string;
  writtenFields?: string[];
  writtenAt?: string;
  error?: string;
}

function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)));
  }
  return btoa(binary);
}

/**
 * Unified Remote Drive client (WebDAV / S3).
 * Uses native Tauri IPC (`remote_drive_sync`) in desktop builds where `/api/remote/sync`
 * is stripped from static exports, and falls back to `/api/remote/sync` on web.
 */
export async function remoteDriveSyncClient(
  payload: RemoteSyncPayload
): Promise<RemoteSyncClientResponse> {
  if (!isTauri()) {
    const res = await fetch('/api/remote/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.json();
  }

  const start = Date.now();
  const drive = payload.driveConfig;
  if (!drive) {
    return { success: false, error: 'Drive config is required' };
  }

  if (drive.type === 'local_dir' || drive.type === 'demo') {
    if (payload.action === 'scan_drive') {
      return {
        success: true,
        scannedCount: 1,
        syncedAt: new Date().toISOString(),
        tracks: [
          {
            id: `remote-${drive.id || 'demo'}-demo-1`,
            title: 'Cloud Symphony No. 9',
            artist: 'Bajaate Raho Ensemble',
            album: 'Remote Vaults Vol. 1',
            year: 2025,
            genre: 'Classical / Ambient',
            duration: 240,
            format: 'flac',
            fileSize: 32000000,
            bitrate: 1411,
            sampleRate: 44100,
            source: (drive.type as any) || 'demo',
            sourceDriveId: drive.id,
            remotePath: '/music/cloud_symphony.flac',
            url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
            coverArt:
              'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&auto=format&fit=crop&q=80',
            isFavorite: false,
          },
        ],
      };
    }
    return {
      success: true,
      message: `Connected successfully to ${drive.name || 'Remote Drive'}`,
      latencyMs: Date.now() - start,
    };
  }

  if (payload.action === 'write_back_tags' && drive.writeBackEnabled === false) {
    return {
      success: false,
      error: `Write-back is disabled on remote drive "${drive.name || 'drive'}".`,
    };
  }

  const rustAction =
    payload.action === 'test_connection'
      ? 'test'
      : payload.action === 'write_back_tags'
      ? 'upload'
      : 'scan';

  const rawTarget =
    payload.remotePath ||
    payload.metadata?.remotePath ||
    `${drive.basePath || '/music'}/${payload.metadata?.title || payload.metadata?.playlist?.name || 'track'}.mp3`;
  const normalizedTarget = rawTarget.replace(/\\/g, '/');
  const sidecarName =
    payload.metadata?.type === 'playlist_definition'
      ? `${(payload.metadata?.playlist?.name || 'playlist').replace(/[^\w\- ]+/g, '_')}.playlist.json`
      : `${normalizedTarget.replace(/^\//, '')}.meta.json`;

  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const resp = await invoke<{
      connected: boolean;
      files: Array<{
        name: string;
        path: string;
        url: string;
        size: number;
        lastModified: string;
        mime: string;
        format: string;
      }>;
      message?: string | null;
      uploaded?: boolean | null;
      key?: string | null;
      error?: string | null;
    }>('remote_drive_sync', {
      request: {
        action: rustAction,
        type: drive.type || 'webdav',
        endpoint: drive.endpoint || '',
        bucket: drive.bucket || null,
        region: drive.region || 'us-east-1',
        username: drive.username || null,
        password: drive.password || null,
        accessKeyId: drive.accessKeyId || null,
        secretAccessKey: drive.secretAccessKey || null,
        basePath: drive.basePath || null,
        fileName: rustAction === 'upload' ? sidecarName : null,
        content:
          rustAction === 'upload'
            ? toBase64Utf8(JSON.stringify(payload.metadata || {}, null, 2))
            : null,
        contentType: 'application/json',
      },
    });

    if (!resp.connected || resp.error) {
      return {
        success: false,
        error: resp.error || resp.message || 'Remote sync failed',
      };
    }

    if (payload.action === 'test_connection') {
      return {
        success: true,
        message:
          resp.message ||
          `Successfully connected to ${(drive.type || 'remote').toUpperCase()} "${drive.name || drive.bucket || drive.endpoint}"`,
        latencyMs: Date.now() - start,
      };
    }

    if (payload.action === 'write_back_tags') {
      return {
        success: true,
        message: `Successfully wrote back tags to remote drive "${drive.name || 'remote'}"`,
        remotePath: normalizedTarget,
        driveId: drive.id,
        driveName: drive.name,
        writtenFields: payload.metadata ? Object.keys(payload.metadata) : [],
        writtenAt: new Date().toISOString(),
      };
    }

    const defaultCover =
      drive.type === 's3'
        ? 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80'
        : 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500&auto=format&fit=crop&q=80';

    const tracks: Track[] = (resp.files || []).map((f, idx) => {
      const cleanTitle = f.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ').trim();
      return {
        id: `remote-${drive.id || 'drive'}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
        title: cleanTitle ? cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1) : f.name,
        artist: drive.name || (drive.type === 's3' ? 'Remote S3 Artist' : 'WebDAV Artist'),
        album: drive.type === 's3' ? 'S3 Cloud Library' : 'WebDAV Library',
        year: new Date().getFullYear(),
        genre: 'Cloud Audio',
        duration: 210,
        format: (f.format || 'mp3') as any,
        fileSize: f.size || 5000000,
        bitrate: 320,
        sampleRate: 44100,
        source: (drive.type as any) || 'webdav',
        sourceDriveId: drive.id,
        remotePath: f.path,
        url: f.url,
        coverArt: defaultCover,
        isFavorite: false,
      };
    });

    return {
      success: true,
      scannedCount: tracks.length,
      tracks,
      syncedAt: new Date().toISOString(),
    };
  } catch (err: any) {
    return {
      success: false,
      error: typeof err === 'string' ? err : err?.message || 'Remote sync failed',
    };
  }
}

/**
 * In Tauri, downloads an authenticated WebDAV or S3 audio track into local app cache
 * and returns its local filesystem path for native Rust rodio playback.
 */
export async function fetchRemoteDriveAudioPath(
  drive: RemoteDriveConfig | undefined,
  audioUrl: string,
  remotePath?: string
): Promise<string | null> {
  if (!isTauri() || !drive) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<string>('fetch_remote_drive_audio', {
      payload: {
        url: audioUrl,
        driveType: drive.type,
        username: drive.username || null,
        password: drive.password || null,
        endpoint: drive.endpoint || null,
        bucket: drive.bucket || null,
        region: drive.region || null,
        accessKeyId: drive.accessKeyId || null,
        secretAccessKey: drive.secretAccessKey || null,
        objectKey: remotePath || null,
      },
    });
  } catch (err) {
    console.warn('[RemoteDrive] Authenticated native fetch failed:', err);
    return null;
  }
}
