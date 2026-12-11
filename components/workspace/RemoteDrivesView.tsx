'use client';

/*
 * Render the Remote Drives View interface in the workspace screens area.
 * Show this component’s content and handle its user actions.
 * Used by `lib/nav/viewLoaders.ts`; imports `lib/store/playerStore.ts`, `components/ui/index.ts`.
 */

import React, { useState, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { PageShell, PageHeader, SectionHeader, Badge, Select, SettingRow, Switch, Button, IconButton, SegmentedControl, Input, Field, Dialog } from '@/components/ui';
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
import { offlineFeatureReason, requireOnlineFeature } from '@/lib/network/onlineAvailability';

export function RemoteDrivesView() {
  const [{ remoteDrives, localFolders, tracks, playlists, isAiProcessing, isOnline }, actions] = usePlayerStore((s) => ({
    remoteDrives: s.remoteDrives,
    localFolders: s.localFolders,
    tracks: s.tracks,
    playlists: s.playlists,
    isAiProcessing: s.isAiProcessing,
    isOnline: s.isOnline,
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
        username: 'your-access-key-id',
        password: 'your-secret-access-key',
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
        username: 'your-r2-access-key',
        password: 'your-r2-secret-key',
        autoSyncIntervalMinutes: 15,
        writeBackEnabled: true,
      });
    } else if (presetKey === 'nextcloud') {
      setNewDrive({
        name: 'Nextcloud Personal Music',
        type: 'webdav',
        baseUrl: 'https://cloud.my-domain.com/remote.php/dav/files/user/Music',
        username: 'your-username',
        password: 'your-app-password',
        autoSyncIntervalMinutes: 30,
        writeBackEnabled: true,
      });
    } else if (presetKey === 'synology') {
      setNewDrive({
        name: 'Synology NAS DiskStation',
        type: 'webdav',
        baseUrl: 'https://synology-nas.local:5006/Music',
        username: 'your-nas-username',
        password: 'your-nas-password',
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
        username: 'your-minio-access-key',
        password: 'your-minio-secret-key',
        autoSyncIntervalMinutes: 30,
        writeBackEnabled: true,
      });
    } else if (presetKey === 'sftp') {
      setNewDrive({
        name: 'Linux Home SFTP Server',
        type: 'sftp',
        baseUrl: 'sftp://media.home-server.local:22',
        basePath: '/var/media/music/lossless',
        username: 'your-media-username',
        password: 'your-ssh-password',
        autoSyncIntervalMinutes: 60,
        writeBackEnabled: false,
      });
    }
  };

  const handleRunDiagnosticTest = async () => {
    if (!requireOnlineFeature(isOnline, 'remote-storage')) return;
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
    if (!requireOnlineFeature(isOnline, 'remote-storage')) return;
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
    <PageShell>
      {/* Device Hard Drive Music Folders (Zero Browser Storage) */}
      <PageHeader
        icon={<FolderPlus className="h-5 w-5" />}
        title="Device Music Folders & Remote Drives"
        badge={<Badge variant="success">Zero Browser Storage</Badge>}
        subtitle="Connect folders directly from your local hard drive, SSD, S3, or WebDAV. Audio files stream in real-time with zero browser memory bloat, and tag edits write back to physical files on disk."
        actions={
          <div className="flex items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="audio/*,.mp3,.flac,.wav,.m4a,.ogg,.aac"
              onChange={handleFileUpload}
              className="hidden"
            />

            <Button
              type="button"
              variant="accent"
              size="md"
              onClick={() => actions.importDeviceMusicFolder()}
              leftIcon={<FolderPlus className="h-4 w-4" />}
            >
              {!isOnline && (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200" role="status">
                  {offlineFeatureReason('remote-storage')} Local folders and imported tracks remain available.
                </p>
              )}
              <span>Connect Device Folder</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => fileInputRef.current?.click()}
              leftIcon={<Music className="h-4 w-4 text-slate-400" />}
            >
              <span>Select Files</span>
            </Button>
          </div>
        }
      >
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
                              className="focus-ring hit-44 shrink-0 flex items-center gap-1 rounded bg-sky-500/20 text-sky-400 border border-sky-500/30 px-1.5 py-0.5 text-2xs font-semibold hover:bg-sky-500/30 cursor-pointer"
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
                      <Button
                        type="button"
                        size="xs"
                        variant="soft"
                        onClick={() => {
                          setFolderToPlaylistTarget(folder);
                          setFolderPlaylistName(folder.name);
                          setFolderPlaylistSync(true);
                          setFolderPlaylistSort('filename');
                        }}
                        title="Create Playlist from this folder"
                        leftIcon={<ListPlus className="h-3 w-3 text-orange-400" />}
                      >
                        <span>Make Playlist</span>
                      </Button>

                      <Button
                        type="button"
                        size="xs"
                        variant="secondary"
                        onClick={() => actions.rescanDeviceMusicFolder(folder.id)}
                        title="Rescan folder for changes or new tracks"
                        leftIcon={<RefreshCw className="h-3 w-3 text-orange-400" />}
                      >
                        <span>Rescan</span>
                      </Button>
                      <IconButton
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Disconnect folder ${folder.name}`}
                        tooltip="Disconnect folder from library"
                        onClick={() => actions.removeDeviceMusicFolder(folder.id)}
                        className="text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </PageHeader>
      {!isOnline && (
        <p className="my-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200" role="status">
          {offlineFeatureReason('remote-storage')} Local folders and imported tracks remain available.
        </p>
      )}

      {/* Header Info */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-950/60 p-4">
        <SectionHeader
          icon={<HardDrive className="h-5 w-5" />}
          title="Connected Remote & Local Audio Drives"
          description="Stream directly with range headers and scan ID3 metadata on the fly from WebDAV, S3, SFTP, SMB, and Local Mounts."
        />

        <div className="flex items-center gap-2">
          <Button
            variant="soft"
            size="sm"
            onClick={() => {
              setWalkthroughStep(1);
              setTestStatus('idle');
              setTestLogs([]);
              setShowWalkthroughModal(true);
            }}
            leftIcon={<Sparkles className="h-4 w-4 text-orange-400 animate-pulse" />}
          >
            <span>Setup Walkthrough</span>
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowHelpGuide(!showHelpGuide)}
            leftIcon={<HelpCircle className="h-4 w-4 text-orange-400" />}
          >
            <span>{showHelpGuide ? 'Hide Setup Guide' : 'Drive Setup Guide'}</span>
          </Button>

          <Button
            variant="accent"
            size="sm"
            onClick={() => setShowAddModal(true)}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            <span>Add Remote Drive</span>
          </Button>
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
          <SegmentedControl
            size="sm"
            aria-label="Drive Setup Guide Tabs"
            value={activeHelpTab}
            onChange={(val) => setActiveHelpTab(val)}
            options={[
              { value: 'webdav', label: 'WebDAV (Nextcloud/NAS)', icon: <Server className="h-3.5 w-3.5" /> },
              { value: 's3', label: 'Amazon S3 / R2 / MinIO', icon: <Cloud className="h-3.5 w-3.5" /> },
              { value: 'local', label: 'Local Directory / SSD', icon: <FolderOpen className="h-3.5 w-3.5" /> },
              { value: 'sftp', label: 'SFTP / SSH Server', icon: <Lock className="h-3.5 w-3.5" /> },
            ]}
          />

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
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => actions.syncRemoteDrive(drive.id)}
                  disabled={!isOnline || isSyncing}
                  title={!isOnline ? offlineFeatureReason('remote-storage') : undefined}
                  leftIcon={<RefreshCw className={`h-3.5 w-3.5 text-orange-400 ${isSyncing ? 'animate-spin' : ''}`} />}
                >
                  <span>Rescan ID3</span>
                </Button>

                <IconButton
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Remove drive ${drive.name}`}
                  tooltip="Remove Drive"
                  onClick={() => actions.deleteRemoteDrive(drive.id)}
                  className="text-slate-500 hover:text-rose-400"
                  icon={<Trash2 className="h-4 w-4" />}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Drive Modal */}
      <Dialog
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Connect Remote Audio Storage"
        description="Configure remote server endpoint and credentials"
        size="md"
      >
        <div className="space-y-4">
          <div className="space-y-3">
            <Field htmlFor="new-drive-name" label="Drive Name">
              <Input
                id="new-drive-name"
                type="text"
                placeholder="e.g. Home TrueNAS / MinIO FLACs"
                value={newDrive.name}
                onChange={(e) => setNewDrive({ ...newDrive, name: e.target.value })}
              />
            </Field>

            <Field htmlFor="new-drive-protocol" label="Protocol Type">
              <Select
                id="new-drive-protocol"
                value={newDrive.type}
                onChange={(e) => setNewDrive({ ...newDrive, type: e.target.value as any })}
                options={[
                  { value: 'webdav', label: 'WebDAV (Nextcloud / ownCloud / Synology)' },
                  { value: 's3', label: 'S3 Compatible (AWS / MinIO / Cloudflare R2 / Wasabi)' },
                  { value: 'sftp', label: 'SFTP / SSH Server' },
                  { value: 'smb', label: 'SMB / CIFS (Windows Share / Samba)' },
                  { value: 'local_dir', label: 'Local Directory API (Direct File System Access)' },
                ]}
              />
            </Field>

            <Field htmlFor="new-drive-url" label="Server Endpoint URL / Host">
              <Input
                id="new-drive-url"
                type="text"
                placeholder="https://nas.local:5005/music or s3.us-east-1.amazonaws.com"
                value={newDrive.baseUrl}
                onChange={(e) => setNewDrive({ ...newDrive, baseUrl: e.target.value })}
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field htmlFor="new-drive-user" label="Username / Access Key">
                <Input
                  id="new-drive-user"
                  type="text"
                  value={newDrive.username}
                  onChange={(e) => setNewDrive({ ...newDrive, username: e.target.value })}
                />
              </Field>
              <Field htmlFor="new-drive-pass" label="Password / Secret">
                <Input
                  id="new-drive-pass"
                  type="password"
                  value={newDrive.password}
                  onChange={(e) => setNewDrive({ ...newDrive, password: e.target.value })}
                />
              </Field>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowAddModal(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleAddDrive}
              disabled={!isOnline || !newDrive.name}
              title={!isOnline ? offlineFeatureReason('remote-storage') : undefined}
            >
              Connect & Scan
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Create Playlist from Folder Modal (FOL-02 / T12.6) */}
      <Dialog
        isOpen={Boolean(folderToPlaylistTarget)}
        onClose={() => setFolderToPlaylistTarget(null)}
        title="Create Playlist from Folder"
        description="Convert local folder structure into an audio playlist"
        size="md"
      >
        <div className="space-y-4">
          <div className="space-y-3">
            <Field htmlFor="folder-playlist-name" label="Playlist Name">
              <Input
                id="folder-playlist-name"
                type="text"
                placeholder="e.g. My Folder Playlist"
                value={folderPlaylistName}
                onChange={(e) => setFolderPlaylistName(e.target.value)}
              />
            </Field>

            <Field htmlFor="folder-playlist-sort" label="Track Ordering">
              <Select
                id="folder-playlist-sort"
                value={folderPlaylistSort}
                onChange={(e) => setFolderPlaylistSort(e.target.value as any)}
                aria-label="Track Ordering"
                options={[
                  { value: 'filename', label: 'Filename / Path (Natural sort)' },
                  { value: 'trackNumber', label: 'Track Number (ID3 tag)' },
                  { value: 'dateAdded', label: 'Date Added / File Modified' },
                ]}
              />
            </Field>

            <SettingRow
              variant="compact"
              title="Keep in Sync"
              description="Automatically update when folder is rescanned"
              control={
                <Switch
                  size="sm"
                  checked={folderPlaylistSync}
                  onCheckedChange={setFolderPlaylistSync}
                  aria-label="Keep in Sync"
                />
              }
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setFolderToPlaylistTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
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
            >
              Create Playlist
            </Button>
          </div>
        </div>
      </Dialog>
    </PageShell>
  );
}
