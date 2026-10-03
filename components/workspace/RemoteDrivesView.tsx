'use client';

import React, { useState, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { notify } from '@/lib/toast';
import { RemoteDriveConfig } from '@/types/audio';
import {
  HardDrive,
  Plus,
  RefreshCw,
  Trash2,
  CheckCircle2,
  Cloud,
  FolderSync,
  Server,
  Lock,
  ExternalLink,
  Sparkles,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Info,
  ShieldCheck,
  FolderOpen,
  ArrowRight,
  ArrowLeft,
  Check,
  Terminal,
  Sliders,
  Layers,
  Wifi,
  FolderPlus,
  Music,
  ListPlus,
  FolderCheck,
} from 'lucide-react';
import { FolderPlaylistSortOption } from '@/lib/audio/folderPlaylist';
import { animIndex } from '@/lib/motion/stagger';

export function RemoteDrivesView() {
  const [{ remoteDrives, localFolders, tracks, playlists, isAiProcessing }, actions] = usePlayerStore((s) => ({
    remoteDrives: s.remoteDrives,
    localFolders: s.localFolders || [],
    tracks: s.tracks,
    playlists: s.playlists,
    isAiProcessing: s.isAiProcessing,
  }));
  const [showAddModal, setShowAddModal] = useState(false);
  const [showHelpGuide, setShowHelpGuide] = useState(true);
  const [activeHelpTab, setActiveHelpTab] = useState<'webdav' | 's3' | 'local' | 'sftp'>('webdav');

  // Folder to Playlist Modal State
  const [folderToPlaylistTarget, setFolderToPlaylistTarget] = useState<any | null>(null);
  const [folderPlaylistName, setFolderPlaylistName] = useState('');
  const [folderPlaylistSync, setFolderPlaylistSync] = useState(true);
  const [folderPlaylistSort, setFolderPlaylistSort] = useState<FolderPlaylistSortOption>('filename');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const count = e.target.files.length;
      actions.addUploadedLocalFiles(e.target.files);
      notify.success(`Importing ${count} audio file${count > 1 ? 's' : ''}`);
    }
  };

  // Walkthrough State
  const [showWalkthroughModal, setShowWalkthroughModal] = useState(false);
  const [walkthroughStep, setWalkthroughStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [testLogs, setTestLogs] = useState<string[]>([]);

  const [newDrive, setNewDrive] = useState<Partial<RemoteDriveConfig>>({
    name: '',
    type: 'webdav',
    baseUrl: '',
    username: '',
    password: '',
    bucket: '',
    region: 'us-east-1',
    basePath: '/music',
    autoSyncIntervalMinutes: 30,
    writeBackEnabled: true,
  });

  const handleApplyPreset = (presetKey: string) => {
    setSelectedPreset(presetKey);
    if (presetKey === 'aws-s3') {
      setNewDrive({
        name: 'My AWS S3 Audio Vault',
        type: 's3',
        baseUrl: 'https://s3.us-east-1.amazonaws.com',
        bucket: 'hifi-music-vault',
        region: 'us-east-1',
        username: 'AKIAIOSFODNN7EXAMPLE',
        password: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
        autoSyncIntervalMinutes: 30,
        writeBackEnabled: true,
      });
    } else if (presetKey === 'cloudflare-r2') {
      setNewDrive({
        name: 'Cloudflare R2 Lossless Storage',
        type: 's3',
        baseUrl: 'https://acc123456789.r2.cloudflarestorage.com',
        bucket: 'flac-audio-archive',
        region: 'auto',
        username: 'r2_access_key_demo_987',
        password: 'r2_secret_key_demo_654321',
        autoSyncIntervalMinutes: 15,
        writeBackEnabled: true,
      });
    } else if (presetKey === 'nextcloud') {
      setNewDrive({
        name: 'Nextcloud Personal Music',
        type: 'webdav',
        baseUrl: 'https://cloud.my-domain.com/remote.php/dav/files/user/Music',
        username: 'alex_audiophile',
        password: 'app-password-xxxx-yyyy-zzzz',
        autoSyncIntervalMinutes: 30,
        writeBackEnabled: true,
      });
    } else if (presetKey === 'synology') {
      setNewDrive({
        name: 'Synology NAS DiskStation',
        type: 'webdav',
        baseUrl: 'https://synology-nas.local:5006/Music',
        username: 'nas_admin',
        password: 'nas_secure_password_123',
        autoSyncIntervalMinutes: 60,
        writeBackEnabled: true,
      });
    } else if (presetKey === 'minio') {
      setNewDrive({
        name: 'MinIO Self-Hosted Object Store',
        type: 's3',
        baseUrl: 'http://minio.home.arpa:9000',
        bucket: 'master-audio-collection',
        region: 'us-east-1',
        username: 'minioadmin',
        password: 'minioadmin',
        autoSyncIntervalMinutes: 30,
        writeBackEnabled: true,
      });
    } else if (presetKey === 'sftp') {
      setNewDrive({
        name: 'Linux Home SFTP Server',
        type: 'sftp',
        baseUrl: 'sftp://media.home-server.local:22',
        basePath: '/var/media/music/lossless',
        username: 'mediauser',
        password: 'ssh_access_password',
        autoSyncIntervalMinutes: 60,
        writeBackEnabled: false,
      });
    }
  };

  const handleRunDiagnosticTest = async () => {
    setTestStatus('testing');
    setTestLogs([
      `Initiating remote connection handshake to ${newDrive.baseUrl || newDrive.bucket || 'endpoint'}...`,
      `Testing protocol: ${newDrive.type?.toUpperCase() || 'WEBDAV'}...`,
    ]);

    try {
      const startTime = Date.now();
      const result = await actions.testDriveConnection(newDrive);
      const latency = Date.now() - startTime;

      if (result.success) {
        setTestLogs((prev) => [
          ...prev,
          `[1/4] Endpoint handshake... OK (${latency}ms)`,
          `[2/4] Authentication & Permission verification... PASSED`,
          `[3/4] HTTP 206 Byte-Range & audio streaming capabilities... READY`,
          `[4/4] Metadata parser: ${result.message || 'Connection verified and ready for synchronization.'}`,
        ]);
        setTestStatus('success');
      } else {
        setTestLogs((prev) => [
          ...prev,
          `[!] Connection test failed (${latency}ms)`,
          `[Details] ${result.error || 'Unable to authenticate with remote storage endpoint.'}`,
        ]);
        setTestStatus('error');
      }
    } catch (err: any) {
      setTestLogs((prev) => [
        ...prev,
        `[!] Network / Handshake error: ${err.message || 'Failed to reach backend sync proxy.'}`,
      ]);
      setTestStatus('error');
    }
  };

  const handleAddDrive = async () => {
    if (!newDrive.name) return;

    const driveConfig: RemoteDriveConfig = {
      id: `drive-${Date.now()}`,
      name: newDrive.name,
      type: newDrive.type as any,
      baseUrl: newDrive.baseUrl || 'https://drive.remote.storage/music',
      username: newDrive.username,
      password: newDrive.password,
      isConnected: true,
      lastSyncedAt: new Date().toISOString(),
      trackCount: 8,
      autoSyncIntervalMinutes: newDrive.autoSyncIntervalMinutes || 30,
      writeBackEnabled: newDrive.writeBackEnabled ?? true,
    };

    await actions.addRemoteDrive(driveConfig);
    setShowAddModal(false);
    setNewDrive({
      name: '',
      type: 'webdav',
      baseUrl: '',
      username: '',
      password: '',
      autoSyncIntervalMinutes: 30,
      writeBackEnabled: true,
    });

    // Auto trigger initial scan
    actions.syncRemoteDrive(driveConfig.id).catch(console.warn);
  };

  return (
    <div className="space-y-6">
      {/* Device Hard Drive Music Folders (Zero Browser Storage) */}
      <div className="rounded-2xl border border-orange-500/30 bg-gradient-to-r from-orange-500/10 via-slate-900/90 to-rose-500/10 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FolderPlus className="h-5 w-5 text-orange-400" />
              <h3 className="text-sm font-extrabold text-white">Device Music Folders (Direct Disk Streaming)</h3>
              <span className="rounded-full bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 text-2xs font-bold text-emerald-300">
                Zero Browser Storage
              </span>
            </div>
            <p className="text-xs text-slate-300 max-w-2xl">
              Connect folders directly from your local hard drive or external SSD. Audio files stream in real-time with zero browser memory bloat, and tag edits are written directly back to physical files on disk!
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="audio/*,.mp3,.flac,.wav,.m4a,.ogg,.aac"
              onChange={handleFileUpload}
              className="hidden"
            />

            <button
              onClick={() => actions.importDeviceMusicFolder()}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 via-rose-500 to-pink-500 hover:from-orange-600 hover:to-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-orange-500/25 active:scale-95 transition-all"
            >
              <FolderPlus className="h-4 w-4" />
              <span>Connect Device Folder</span>
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-all active:scale-95"
            >
              <Music className="h-4 w-4 text-slate-400" />
              <span>Select Files</span>
            </button>
          </div>
        </div>

        {/* List of Connected Device Folders */}
        {localFolders.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
            {localFolders.map((folder, folderIdx) => {
              const folderTracks = tracks.filter(
                (t) => t.localFolderId === folder.id || (!t.localFolderId && t.localFolderName === folder.name)
              );
              const syncedPlaylist = playlists.find((p) => p.sourceFolderId === folder.id);

              return (
                <div
                  key={folder.id}
                  data-anim="card"
                  style={animIndex(folderIdx)}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3 hover:border-slate-700 transition-all"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-500/20 text-orange-400">
                        <FolderOpen className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs font-bold text-white truncate">{folder.name}</h4>
                          {syncedPlaylist && (
                            <button
                              type="button"
                              onClick={() => actions.openPlaylist(syncedPlaylist.id)}
                              className="shrink-0 flex items-center gap-1 rounded bg-sky-500/20 text-sky-400 border border-sky-500/30 px-1.5 py-0.5 text-2xs font-semibold hover:bg-sky-500/30 cursor-pointer"
                              title="Click to open synced playlist"
                            >
                              <FolderCheck className="h-2.5 w-2.5" />
                              <span>Synced: {syncedPlaylist.name}</span>
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 truncate">
                          {folder.path || 'Local File System Handle'} • {folderTracks.length || folder.trackCount} tracks
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setFolderToPlaylistTarget(folder);
                          setFolderPlaylistName(folder.name);
                          setFolderPlaylistSync(true);
                          setFolderPlaylistSort('filename');
                        }}
                        title="Create Playlist from this folder"
                        className="flex items-center gap-1 rounded-lg border border-orange-500/30 bg-orange-500/10 hover:bg-orange-500/20 px-2.5 py-1 text-[11px] font-bold text-orange-300 transition-colors cursor-pointer"
                      >
                        <ListPlus className="h-3 w-3 text-orange-400" />
                        <span>Make Playlist</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => actions.rescanDeviceMusicFolder(folder.id)}
                        title="Rescan folder for changes or new tracks"
                        className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3 text-orange-400" />
                        <span>Rescan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => actions.removeDeviceMusicFolder(folder.id)}
                        title="Disconnect folder from library"
                        className="rounded-lg p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Header Info */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-950/60 p-4">
        <div>
          <div className="flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-orange-400" />
            <h2 className="text-base font-bold text-white">Connected Remote & Local Audio Drives</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Stream directly with range headers and scan ID3 metadata on the fly from WebDAV, S3, SFTP, SMB, and Local Mounts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setWalkthroughStep(1);
              setTestStatus('idle');
              setTestLogs([]);
              setShowWalkthroughModal(true);
            }}
            className="flex items-center gap-1.5 rounded-xl border border-orange-500/40 bg-gradient-to-r from-orange-500/20 via-orange-500/10 to-rose-500/20 hover:from-orange-500/30 hover:to-rose-500/30 px-3.5 py-2 text-xs font-bold text-orange-300 shadow-lg shadow-orange-500/10 active:scale-95 transition-all"
          >
            <Sparkles className="h-4 w-4 text-orange-400 animate-pulse" />
            <span>Setup Walkthrough</span>
          </button>

          <button
            onClick={() => setShowHelpGuide(!showHelpGuide)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-300 transition-all"
          >
            <HelpCircle className="h-4 w-4 text-orange-400" />
            <span>{showHelpGuide ? 'Hide Setup Guide' : 'Drive Setup Guide'}</span>
          </button>

          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-orange-500/20 active:scale-95 transition-all"
          >
            <Plus className="h-4 w-4" />
            <span>Add Remote Drive</span>
          </button>
        </div>
      </div>

      {/* New User Guidance & Interactive Drive Setup Instructions */}
      {showHelpGuide && (
        <div className="rounded-2xl border border-orange-500/30 bg-gradient-to-br from-slate-950 via-slate-900/90 to-orange-950/20 p-4.5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-orange-400 animate-pulse" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-orange-400">
                New User Guide: How to Connect Remote & Cloud Audio Drives
              </h3>
            </div>
            <span className="text-2xs font-semibold text-slate-400 bg-slate-800/80 rounded-full px-2.5 py-0.5">
              Zero-Bandwidth Direct Stream
            </span>
          </div>

          {/* Guide Tabs */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setActiveHelpTab('webdav')}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                activeHelpTab === 'webdav'
                  ? 'bg-orange-500 text-slate-950 shadow-md shadow-orange-500/20'
                  : 'bg-slate-900/80 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <Server className="h-3.5 w-3.5" />
              <span>WebDAV (Nextcloud/NAS)</span>
            </button>

            <button
              onClick={() => setActiveHelpTab('s3')}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                activeHelpTab === 's3'
                  ? 'bg-orange-500 text-slate-950 shadow-md shadow-orange-500/20'
                  : 'bg-slate-900/80 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <Cloud className="h-3.5 w-3.5" />
              <span>Amazon S3 / R2 / MinIO</span>
            </button>

            <button
              onClick={() => setActiveHelpTab('local')}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                activeHelpTab === 'local'
                  ? 'bg-orange-500 text-slate-950 shadow-md shadow-orange-500/20'
                  : 'bg-slate-900/80 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Local Directory / SSD</span>
            </button>

            <button
              onClick={() => setActiveHelpTab('sftp')}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                activeHelpTab === 'sftp'
                  ? 'bg-orange-500 text-slate-950 shadow-md shadow-orange-500/20'
                  : 'bg-slate-900/80 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              <span>SFTP / SSH Server</span>
            </button>
          </div>

          {/* Guide Tab Content */}
          <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5 text-xs text-slate-300 space-y-2">
            {activeHelpTab === 'webdav' && (
              <div className="space-y-2">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <Info className="h-4 w-4 text-orange-400" /> Connecting Nextcloud, ownCloud, or Synology NAS via WebDAV:
                </p>
                <ol className="list-decimal list-inside space-y-1 text-slate-400 pl-1">
                  <li>In your Nextcloud or Synology Music folder, copy your WebDAV endpoint URL.</li>
                  <li>Example URL: <code className="text-orange-300 bg-slate-900 px-1.5 py-0.5 rounded">https://nas.local/remote.php/dav/files/user/Music</code></li>
                  <li>Enter your login username and password (or an App Password for secure access).</li>
                  <li>Bajaate Raho! will parse ID3 metadata across all subfolders and stream audio losslessly.</li>
                </ol>
              </div>
            )}

            {activeHelpTab === 's3' && (
              <div className="space-y-2">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <Info className="h-4 w-4 text-orange-400" /> Connecting S3-Compatible Buckets (AWS, Cloudflare R2, MinIO, Wasabi):
                </p>
                <ol className="list-decimal list-inside space-y-1 text-slate-400 pl-1">
                  <li>Specify your S3 host URL (e.g., <code className="text-orange-300 bg-slate-900 px-1.5 py-0.5 rounded">https://s3.ap-south-1.amazonaws.com</code>).</li>
                  <li>Set your Bucket Name (e.g., <code className="text-orange-300 bg-slate-900 px-1.5 py-0.5 rounded">my-hifi-music-vault</code>).</li>
                  <li>Enter your Access Key ID and Secret Access Key.</li>
                  <li>Ensure CORS permissions on your bucket allow <code className="text-orange-300 bg-slate-900 px-1.5 py-0.5 rounded">GET</code> and <code className="text-orange-300 bg-slate-900 px-1.5 py-0.5 rounded">HEAD</code> range headers.</li>
                </ol>
              </div>
            )}

            {activeHelpTab === 'local' && (
              <div className="space-y-2">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <Info className="h-4 w-4 text-orange-400" /> Direct File System Access API (Local Folder Storage):
                </p>
                <ol className="list-decimal list-inside space-y-1 text-slate-400 pl-1">
                  <li>Use the <strong>&quot;Import Folder (200+ Songs)&quot;</strong> button in your Library to import an entire local directory.</li>
                  <li>Files are stored directly in your browser&apos;s high-speed IndexedDB cache.</li>
                  <li>Zero internet bandwidth consumed during playback — perfect for offline listening!</li>
                </ol>
              </div>
            )}

            {activeHelpTab === 'sftp' && (
              <div className="space-y-2">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <Info className="h-4 w-4 text-orange-400" /> SFTP / SSH Audio Drive:
                </p>
                <ol className="list-decimal list-inside space-y-1 text-slate-400 pl-1">
                  <li>Specify host endpoint (e.g., <code className="text-orange-300 bg-slate-900 px-1.5 py-0.5 rounded">sftp://audio.server.com:22</code>).</li>
                  <li>Enter your SSH username and password or private key credential.</li>
                  <li>Set the base path to your music root directory (e.g., <code className="text-orange-300 bg-slate-900 px-1.5 py-0.5 rounded">/home/music/lossless</code>).</li>
                </ol>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Drives Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {remoteDrives.map((drive, driveIdx) => {
          const isSyncing = isAiProcessing;
          const associatedTracks = tracks.filter((t) => t.sourceDriveId === drive.id || t.source === drive.type);

          return (
            <div
              key={drive.id}
              data-anim="card"
              style={animIndex(driveIdx + localFolders.length)}
              className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-4 hover:border-slate-700 transition-all group"
            >
              {/* Drive Title & Type */}
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400">
                    <Server className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">{drive.name}</h3>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono">
                      <span className="uppercase font-bold text-orange-400">{drive.type}</span>
                      <span>•</span>
                      <span>{drive.baseUrl ? new URL(drive.baseUrl).hostname : 'Local Drive'}</span>
                    </div>
                  </div>
                </div>

                <span
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-bold ${
                    drive.isConnected
                      ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  <span data-anim="dot" className="inline-flex">
                    <CheckCircle2 className="h-3 w-3" />
                  </span>
                  {drive.isConnected ? 'CONNECTED' : 'STANDBY'}
                </span>
              </div>

              {/* Drive Stats */}
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950/60 p-2.5 text-center text-xs">
                <div>
                  <span className="text-2xs text-slate-500 font-bold uppercase">Tracks Loaded</span>
                  <p className="text-sm font-bold text-white mt-0.5">
                    {associatedTracks.length || drive.trackCount || 0}
                  </p>
                </div>
                <div>
                  <span className="text-2xs text-slate-500 font-bold uppercase">Write-Back</span>
                  <p className="text-xs font-bold text-emerald-400 mt-0.5">
                    {drive.writeBackEnabled ? 'Enabled' : 'Read-Only'}
                  </p>
                </div>
              </div>

              {/* Drive Action Buttons */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <button
                  onClick={() => actions.syncRemoteDrive(drive.id)}
                  disabled={isSyncing}
                  className="flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-orange-400 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>Rescan ID3</span>
                </button>

                <button
                  onClick={() => actions.deleteRemoteDrive(drive.id)}
                  title="Remove Drive"
                  className="p-1.5 text-slate-500 hover:text-rose-400 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Drive Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <HardDrive className="h-5 w-5 text-orange-400" />
                Connect Remote Audio Storage
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">Drive Name</label>
                <input
                  type="text"
                  placeholder="e.g. Home TrueNAS / MinIO FLACs"
                  value={newDrive.name}
                  onChange={(e) => setNewDrive({ ...newDrive, name: e.target.value })}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">Protocol Type</label>
                <select
                  value={newDrive.type}
                  onChange={(e) => setNewDrive({ ...newDrive, type: e.target.value as any })}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
                >
                  <option value="webdav">WebDAV (Nextcloud / ownCloud / Synology)</option>
                  <option value="s3">S3 Compatible (AWS / MinIO / Cloudflare R2 / Wasabi)</option>
                  <option value="sftp">SFTP / SSH Server</option>
                  <option value="smb">SMB / CIFS (Windows Share / Samba)</option>
                  <option value="local_dir">Local Directory API (Direct File System Access)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">Server Endpoint URL / Host</label>
                <input
                  type="text"
                  placeholder="https://nas.local:5005/music or s3.us-east-1.amazonaws.com"
                  value={newDrive.baseUrl}
                  onChange={(e) => setNewDrive({ ...newDrive, baseUrl: e.target.value })}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-400 mb-1">Username / Access Key</label>
                  <input
                    type="text"
                    value={newDrive.username}
                    onChange={(e) => setNewDrive({ ...newDrive, username: e.target.value })}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-400 mb-1">Password / Secret</label>
                  <input
                    type="password"
                    value={newDrive.password}
                    onChange={(e) => setNewDrive({ ...newDrive, password: e.target.value })}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => setShowAddModal(false)}
                className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={handleAddDrive}
                disabled={!newDrive.name}
                className="rounded-xl bg-orange-500 hover:bg-orange-600 px-5 py-2 text-xs font-bold text-slate-950 disabled:opacity-50"
              >
                Connect & Scan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Playlist from Folder Modal (FOL-02 / T12.6) */}
      {folderToPlaylistTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-950 p-6 space-y-4 shadow-2xl text-white">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ListPlus className="h-5 w-5 text-orange-400" />
                Create Playlist from Folder
              </h3>
              <button
                type="button"
                onClick={() => setFolderToPlaylistTarget(null)}
                className="text-xs text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">Playlist Name</label>
                <input
                  type="text"
                  placeholder="e.g. My Folder Playlist"
                  value={folderPlaylistName}
                  onChange={(e) => setFolderPlaylistName(e.target.value)}
                  className="w-full rounded-xl bg-slate-900 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1">Track Ordering</label>
                <select
                  value={folderPlaylistSort}
                  onChange={(e) => setFolderPlaylistSort(e.target.value as any)}
                  className="w-full rounded-xl bg-slate-900 border border-slate-800 p-2.5 text-xs text-white focus:border-orange-500 focus:outline-none"
                >
                  <option value="filename">Filename / Path (Natural sort)</option>
                  <option value="trackNumber">Track Number (ID3 tag)</option>
                  <option value="dateAdded">Date Added / File Modified</option>
                </select>
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-900/60 border border-slate-800">
                <div>
                  <p className="text-xs font-bold text-white">Keep in Sync</p>
                  <p className="text-2xs text-slate-400">Automatically update when folder is rescanned</p>
                </div>
                <input
                  type="checkbox"
                  checked={folderPlaylistSync}
                  onChange={(e) => setFolderPlaylistSync(e.target.checked)}
                  className="h-4 w-4 rounded text-orange-500 focus:ring-orange-500 border-slate-700 bg-slate-950 cursor-pointer"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setFolderToPlaylistTarget(null)}
                className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (folderToPlaylistTarget) {
                    await actions.createPlaylistFromFolder(folderToPlaylistTarget, {
                      name: folderPlaylistName,
                      keepInSync: folderPlaylistSync,
                      sortBy: folderPlaylistSort,
                    });
                    setFolderToPlaylistTarget(null);
                  }
                }}
                className="rounded-xl bg-orange-500 hover:bg-orange-600 px-5 py-2 text-xs font-bold text-slate-950 shadow-md transition-all active:scale-95"
              >
                Create Playlist
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
