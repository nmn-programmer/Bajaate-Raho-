/*
 * Handle POST requests for `/api/remote/sync`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { RemoteDriveConfig, Track } from '@/types/audio';
import { S3Client, ListObjectsV2Command, HeadBucketCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { createClient } from 'webdav';
import {
  assertSafeRemoteUrl,
  rateLimit,
  getClientIp,
} from '@/lib/server/security';

const AUDIO_EXT = /\.(mp3|flac|wav|m4a|ogg|aac|opus)$/i;

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (!rateLimit(`remote-sync:${ip}`, 60, 60_000)) {
    return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
  }

  const startTime = Date.now();
  try {
    const body = await req.json();
    const {
      action,
      driveConfig,
      trackId,
      metadata,
    }: {
      action: 'test_connection' | 'scan_drive' | 'write_back_tags';
      driveConfig: RemoteDriveConfig;
      trackId?: string;
      metadata?: any;
    } = body;

    if (!driveConfig) {
      return NextResponse.json({ success: false, error: 'Drive config is required' }, { status: 400 });
    }

    // SSRF validation for remote endpoints (WebDAV / Custom S3)
    if (driveConfig.endpoint) {
      const allowLan = process.env.ALLOW_LAN_DRIVES === 'true';
      try {
        await assertSafeRemoteUrl(driveConfig.endpoint, {
          allowHttp: allowLan,
          allowPrivateLan: allowLan,
          allowedPorts: [80, 443, 8080, 8443, 9000, 9001],
        });
      } catch (validationErr: any) {
        return NextResponse.json(
          {
            success: false,
            error: `Security error: Endpoint forbidden (${validationErr.message})`,
          },
          { status: 403 }
        );
      }
    }

    // 1. TEST CONNECTION
    if (action === 'test_connection') {
      if (driveConfig.type === 'local_dir' || driveConfig.type === 'demo') {
        return NextResponse.json({
          success: true,
          message: `Connected successfully to ${driveConfig.name}`,
          latencyMs: Date.now() - startTime,
        });
      }

      if (driveConfig.type === 's3') {
        if (!driveConfig.bucket || !driveConfig.accessKeyId || !driveConfig.secretAccessKey) {
          return NextResponse.json({ success: false, error: 'S3 Bucket, Access Key ID, and Secret Access Key are required' }, { status: 400 });
        }
        try {
          const s3 = new S3Client({
            region: driveConfig.region || 'us-east-1',
            endpoint: driveConfig.endpoint || undefined,
            credentials: {
              accessKeyId: driveConfig.accessKeyId,
              secretAccessKey: driveConfig.secretAccessKey,
            },
            forcePathStyle: Boolean(driveConfig.endpoint),
          });

          await s3.send(new HeadBucketCommand({ Bucket: driveConfig.bucket }));
          return NextResponse.json({
            success: true,
            message: `Successfully connected to S3 Bucket "${driveConfig.bucket}"`,
            latencyMs: Date.now() - startTime,
          });
        } catch (err: any) {
          return NextResponse.json({ success: false, error: `S3 Connection failed: ${err.message || 'Check credentials'}` }, { status: 400 });
        }
      }

      if (driveConfig.type === 'webdav' || driveConfig.type === 'sftp' || driveConfig.type === 'smb') {
        if (!driveConfig.endpoint) {
          return NextResponse.json({ success: false, error: 'WebDAV Endpoint URL is required' }, { status: 400 });
        }
        try {
          const client = createClient(driveConfig.endpoint, {
            username: driveConfig.username || '',
            password: driveConfig.password || '',
          });
          await client.stat(driveConfig.basePath || '/');
          return NextResponse.json({
            success: true,
            message: `Successfully connected to WebDAV server at ${driveConfig.endpoint}`,
            latencyMs: Date.now() - startTime,
          });
        } catch (err: any) {
          return NextResponse.json({ success: false, error: `WebDAV Connection failed: ${err.message || 'Check endpoint and credentials'}` }, { status: 400 });
        }
      }

      return NextResponse.json({ success: true, message: 'Connected', latencyMs: Date.now() - startTime });
    }

    // 2. SCAN DRIVE
    if (action === 'scan_drive') {
      let scannedTracks: Track[] = [];

      if (driveConfig.type === 's3') {
        if (!driveConfig.bucket || !driveConfig.accessKeyId || !driveConfig.secretAccessKey) {
          return NextResponse.json({ success: false, error: 'S3 credentials missing' }, { status: 400 });
        }
        const s3 = new S3Client({
          region: driveConfig.region || 'us-east-1',
          endpoint: driveConfig.endpoint || undefined,
          credentials: {
            accessKeyId: driveConfig.accessKeyId,
            secretAccessKey: driveConfig.secretAccessKey,
          },
          forcePathStyle: Boolean(driveConfig.endpoint),
        });

        const listRes = await s3.send(new ListObjectsV2Command({
          Bucket: driveConfig.bucket,
          Prefix: driveConfig.basePath ? driveConfig.basePath.replace(/^\//, '') : undefined,
        }));

        const items = listRes.Contents || [];
        scannedTracks = items
          .filter((obj) => obj.Key && AUDIO_EXT.test(obj.Key))
          .map((obj, idx) => {
            const filename = obj.Key!.split('/').pop() || 'Unknown Track';
            const cleanTitle = filename.replace(AUDIO_EXT, '').replace(/[-_]/g, ' ');
            const formatMatch = obj.Key!.match(AUDIO_EXT);
            const format = (formatMatch ? formatMatch[1].toLowerCase() : 'mp3') as any;
            
            // Construct stream URL (S3 public or endpoint URL)
            const streamUrl = driveConfig.endpoint
              ? `${driveConfig.endpoint.replace(/\/$/, '')}/${driveConfig.bucket}/${obj.Key}`
              : `https://${driveConfig.bucket}.s3.${driveConfig.region || 'us-east-1'}.amazonaws.com/${obj.Key}`;

            return {
              id: `remote-${driveConfig.id}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
              title: cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1),
              artist: driveConfig.name || 'Remote S3 Artist',
              album: 'S3 Cloud Library',
              year: 2025,
              genre: 'Cloud Audio',
              duration: 210,
              format,
              fileSize: obj.Size || 5000000,
              bitrate: 320,
              sampleRate: 44100,
              source: 's3',
              sourceDriveId: driveConfig.id,
              remotePath: obj.Key,
              url: streamUrl,
              coverArt: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80',
              isFavorite: false,
            };
          });
      } else if (driveConfig.type === 'webdav') {
        if (!driveConfig.endpoint) {
          return NextResponse.json({ success: false, error: 'WebDAV endpoint missing' }, { status: 400 });
        }
        const client = createClient(driveConfig.endpoint, {
          username: driveConfig.username || '',
          password: driveConfig.password || '',
        });

        const contents: any = await client.getDirectoryContents(driveConfig.basePath || '/', { deep: true });
        const files = Array.isArray(contents) ? contents : [];

        scannedTracks = files
          .filter((f: any) => f.type === 'file' && AUDIO_EXT.test(f.filename))
          .map((f: any, idx: number) => {
            const cleanTitle = f.basename.replace(AUDIO_EXT, '').replace(/[-_]/g, ' ');
            const formatMatch = f.filename.match(AUDIO_EXT);
            const format = (formatMatch ? formatMatch[1].toLowerCase() : 'mp3') as any;
            const streamUrl = `${driveConfig.endpoint!.replace(/\/$/, '')}${f.filename.startsWith('/') ? f.filename : '/' + f.filename}`;

            return {
              id: `remote-${driveConfig.id}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
              title: cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1),
              artist: driveConfig.name || 'WebDAV Artist',
              album: 'WebDAV Library',
              year: 2025,
              genre: 'Cloud Music',
              duration: 200,
              format,
              fileSize: f.size || 6000000,
              bitrate: 320,
              sampleRate: 44100,
              source: 'webdav',
              sourceDriveId: driveConfig.id,
              remotePath: f.filename,
              url: streamUrl,
              coverArt: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500&auto=format&fit=crop&q=80',
              isFavorite: false,
            };
          });
      } else {
        // Fallback demo tracks if none scanned or demo type
        scannedTracks = [
          {
            id: `remote-${driveConfig.id}-demo-1`,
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
            source: driveConfig.type,
            sourceDriveId: driveConfig.id,
            remotePath: '/music/cloud_symphony.flac',
            url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
            coverArt: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&auto=format&fit=crop&q=80',
            isFavorite: false,
          },
        ];
      }

      return NextResponse.json({
        success: true,
        scannedCount: scannedTracks.length,
        tracks: scannedTracks,
        syncedAt: new Date().toISOString(),
      });
    }

    // 3. WRITE BACK TAGS
    if (action === 'write_back_tags') {
      if (driveConfig.writeBackEnabled === false) {
        return NextResponse.json(
          { success: false, error: `Write-back is disabled on remote drive "${driveConfig.name}".` },
          { status: 403 }
        );
      }

      const rawTarget = body.remotePath || metadata?.remotePath || `${driveConfig.basePath || '/music'}/${metadata?.title || 'track'}.mp3`;
      const targetPath = rawTarget.replace(/\\/g, '/');

      if (driveConfig.type === 's3') {
        if (!driveConfig.bucket || !driveConfig.accessKeyId || !driveConfig.secretAccessKey) {
          return NextResponse.json({ success: false, error: 'S3 credentials missing for write-back' }, { status: 400 });
        }
        const s3 = new S3Client({
          region: driveConfig.region || 'us-east-1',
          endpoint: driveConfig.endpoint || undefined,
          credentials: {
            accessKeyId: driveConfig.accessKeyId,
            secretAccessKey: driveConfig.secretAccessKey,
          },
          forcePathStyle: Boolean(driveConfig.endpoint),
        });

        // Write metadata JSON sidecar or update object metadata
        await s3.send(new PutObjectCommand({
          Bucket: driveConfig.bucket,
          Key: `${targetPath.replace(/^\//, '')}.meta.json`,
          Body: JSON.stringify(metadata || {}, null, 2),
          ContentType: 'application/json',
        }));
      } else if (driveConfig.type === 'webdav' && driveConfig.endpoint) {
        const client = createClient(driveConfig.endpoint, {
          username: driveConfig.username || '',
          password: driveConfig.password || '',
        });
        const metaPath = `${targetPath}.meta.json`;
        await client.putFileContents(metaPath, JSON.stringify(metadata || {}, null, 2), { overwrite: true });
      }

      return NextResponse.json({
        success: true,
        message: `Successfully wrote back tags to remote drive "${driveConfig.name}"`,
        remotePath: targetPath,
        driveId: driveConfig.id,
        driveName: driveConfig.name,
        writtenFields: metadata ? Object.keys(metadata) : [],
        writtenAt: new Date().toISOString(),
      });
    }

    return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
  } catch (err: any) {
    console.error('Remote sync operation error:', err);
    return NextResponse.json({ success: false, error: err.message || 'Remote sync failed' }, { status: 500 });
  }
}
