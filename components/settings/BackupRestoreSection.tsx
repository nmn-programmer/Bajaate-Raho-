'use client';

/*
 * Render the Backup Restore Section interface in the settings area.
 * Show this component’s content and handle its user actions.
 * Used by `components/settings/DataStorageSection.tsx`, `components/settings/LocalDataTab.tsx`; imports `lib/store/playerStore.ts`, `lib/storage/indexedDb.ts`.
 */

import React, { useState, useRef, useEffect } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { audioStorage } from '@/lib/storage/indexedDb';
import {
  BackupExportOptions,
  DEFAULT_BACKUP_OPTIONS,
  BackupInspectionResult,
  exportSiteDataAsZip,
  downloadBackupZip,
  inspectBackupZip,
  importSiteDataFromZip,
} from '@/lib/storage/backupService';
import { notify } from '@/lib/toast';
import {
  Button,
  IconButton,
  Dialog,
  Checkbox,
  Badge,
  Spinner,
} from '@/components/ui';
import {
  Archive,
  Download,
  Upload,
  HardDrive,
  FileArchive,
  ListMusic,
  Music,
  Settings2,
  Sparkles,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  FolderArchive,
  Layers,
  FileCheck,
  HelpCircle,
  FileText,
  KeyRound,
  Image as ImageIcon,
  ArrowRight,
  Database,
  Radio,
} from 'lucide-react';

interface BackupRestoreSectionProps {
  onRefreshStorage?: () => void;
}

export function BackupRestoreSection({ onRefreshStorage }: BackupRestoreSectionProps) {
  const [
    { tracks, playlists, remoteDrives, localFolders, audioSettings, customization, apiKeyConfig },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    playlists: s.playlists,
    remoteDrives: s.remoteDrives,
    localFolders: s.localFolders,
    audioSettings: s.audioSettings,
    customization: s.customization,
    apiKeyConfig: s.apiKeyConfig,
  }));

  // Export State
  const [exportOptions, setExportOptions] = useState<BackupExportOptions>(DEFAULT_BACKUP_OPTIONS);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStepMessage, setExportStepMessage] = useState('');
  const [exportPercent, setExportPercent] = useState(0);

  // Cached audio metrics for accurate export estimation
  const [cachedAudioCount, setCachedAudioCount] = useState<number>(0);
  const [cachedCoversCount, setCachedCoversCount] = useState<number>(0);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      audioStorage.getCachedTrackIds().then((ids) => ids.length).catch(() => 0),
      audioStorage.getCoversCount().catch(() => 0),
    ]).then(([audioCount, coversCount]) => {
      if (mounted) {
        setCachedAudioCount(audioCount);
        setCachedCoversCount(coversCount);
      }
    });
    return () => {
      mounted = false;
    };
  }, [tracks]);

  // Import State
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [inspectionResult, setInspectionResult] = useState<BackupInspectionResult | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'overwrite'>('merge');
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importStepMessage, setImportStepMessage] = useState('');
  const [importPercent, setImportPercent] = useState(0);

  // Preset Handlers
  const handleSelectPreset = (preset: 'everything' | 'playlists_only' | 'metadata_only') => {
    if (preset === 'everything') {
      setExportOptions({
        includeAudioFiles: true,
        includePlaylists: true,
        includeMetadata: true,
        includeCovers: true,
        includeSettings: true,
        includeSmartCaches: true,
        includeApiKeys: false,
      });
    } else if (preset === 'playlists_only') {
      setExportOptions({
        includeAudioFiles: false,
        includePlaylists: true,
        includeMetadata: false,
        includeCovers: false,
        includeSettings: false,
        includeSmartCaches: false,
        includeApiKeys: false,
      });
    } else if (preset === 'metadata_only') {
      setExportOptions({
        includeAudioFiles: false,
        includePlaylists: true,
        includeMetadata: true,
        includeCovers: true,
        includeSettings: true,
        includeSmartCaches: true,
        includeApiKeys: false,
      });
    }
  };

  // Run Export
  const handleExecuteExport = async () => {
    // Check if at least one option is selected
    const hasAnyOption = Object.values(exportOptions).some(Boolean);
    if (!hasAnyOption) {
      notify.error('Selection Required', 'Please check at least one component to include in the backup.');
      return;
    }

    setIsExporting(true);
    setExportPercent(5);
    setExportStepMessage('Initializing backup creation...');

    try {
      const blob = await exportSiteDataAsZip(
        exportOptions,
        {
          tracks,
          playlists,
          remoteDrives,
          localFolders,
          audioSettings,
          customization,
          apiKeyConfig,
        },
        (step, percent) => {
          setExportStepMessage(step);
          setExportPercent(percent);
        }
      );

      const isPlaylistOnly =
        exportOptions.includePlaylists &&
        !exportOptions.includeAudioFiles &&
        !exportOptions.includeMetadata;

      const dateStr = new Date().toISOString().slice(0, 10);
      const filename = isPlaylistOnly
        ? `bajaate-raho-playlists-${dateStr}.zip`
        : `bajaate-raho-full-backup-${dateStr}.zip`;

      downloadBackupZip(blob, filename);

      notify.success(
        'Backup Generated Successfully',
        `Saved archive "${filename}" (${(blob.size / (1024 * 1024)).toFixed(1)} MB) to your device.`
      );
    } catch (err: any) {
      console.error('Export error:', err);
      notify.error('Export Failed', err?.message || 'Could not compile backup archive.');
    } finally {
      setIsExporting(false);
      setExportPercent(0);
      setExportStepMessage('');
    }
  };

  // Inspect Uploaded File
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedFile(file);
    setIsInspecting(true);

    try {
      const result = await inspectBackupZip(file);
      setInspectionResult(result);

      if (result.isValid) {
        setIsImportModalOpen(true);
      } else {
        notify.error('Invalid Archive', result.error || 'The uploaded file is not a valid Bajaate Raho backup or M3U archive.');
      }
    } catch (err: any) {
      notify.error('Inspection Failed', err?.message || 'Unable to read uploaded file.');
    } finally {
      setIsInspecting(false);
      // Reset input value so re-selecting same file triggers onChange
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Run Import
  const handleExecuteImport = async () => {
    if (!selectedFile) return;

    setIsImporting(true);
    setImportPercent(5);
    setImportStepMessage('Preparing workspace for restoration...');

    try {
      const result = await importSiteDataFromZip(
        selectedFile,
        importMode,
        {
          tracks,
          playlists,
          remoteDrives,
        },
        (step, percent) => {
          setImportStepMessage(step);
          setImportPercent(percent);
        }
      );

      if (result.success) {
        // Reload all state into memory store
        if (actions.reloadAppStateFromStorage) {
          await actions.reloadAppStateFromStorage();
        }

        onRefreshStorage?.();

        const summaryText =
          importMode === 'overwrite'
            ? `Restored ${result.tracksImported} tracks, ${result.playlistsImported} playlists, and ${result.audioBlobsImported} offline audio files.`
            : `Added ${result.tracksImported} tracks (${result.tracksMerged} updated), ${result.playlistsImported} playlists, and ${result.audioBlobsImported} audio files.`;

        notify.success(
          importMode === 'overwrite' ? 'Clean Restore Completed' : 'Smart Union Merge Completed',
          summaryText
        );

        setIsImportModalOpen(false);
        setSelectedFile(null);
        setInspectionResult(null);
      } else {
        notify.error('Restoration Incomplete', result.error || 'Could not complete restoration.');
      }
    } catch (err: any) {
      console.error('Import error:', err);
      notify.error('Restoration Failed', err?.message || 'Error occurred while unpacking backup.');
    } finally {
      setIsImporting(false);
      setImportPercent(0);
      setImportStepMessage('');
    }
  };

  const isPlaylistOnlyPreset =
    exportOptions.includePlaylists &&
    !exportOptions.includeAudioFiles &&
    !exportOptions.includeMetadata &&
    !exportOptions.includeCovers &&
    !exportOptions.includeSettings;

  const isEverythingPreset =
    exportOptions.includeAudioFiles &&
    exportOptions.includePlaylists &&
    exportOptions.includeMetadata &&
    exportOptions.includeCovers &&
    exportOptions.includeSettings &&
    exportOptions.includeSmartCaches;

  return (
    <div className="space-y-6">
      {/* Hidden File Input for ZIP Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip,application/zip,application/x-zip-compressed"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Upload Backup ZIP File"
      />

      {/* Main Suite Container */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT COLUMN: EXPORT ARCHIVE (7 cols on desktop) */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400 border border-orange-500/30">
                <Archive className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-white">Export Data & Media ZIP</h3>
                  <Badge variant="accent">PORTABLE ARCHIVE</Badge>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Package all stored audio files, playlists, synced lyrics, album covers, and site settings into a compressed ZIP file on your remote device.
                </p>
              </div>
            </div>
          </div>

          {/* Quick Presets Buttons */}
          <div className="space-y-2">
            <span className="text-2xs font-bold uppercase tracking-wider text-slate-400">
              Quick Export Presets
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleSelectPreset('everything')}
                className={`flex flex-col items-start p-3 rounded-xl border text-left transition-all ${
                  isEverythingPreset
                    ? 'border-orange-500/60 bg-orange-500/10 text-white shadow-sm'
                    : 'border-slate-800 bg-slate-950/60 hover:bg-slate-800/50 text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-bold">Complete Backup</span>
                  {isEverythingPreset && <span className="h-2 w-2 rounded-full bg-orange-400" />}
                </div>
                <p className="text-2xs text-slate-400 mt-1 line-clamp-2">
                  All audio media, playlists, lyrics, covers & settings.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleSelectPreset('playlists_only')}
                className={`flex flex-col items-start p-3 rounded-xl border text-left transition-all ${
                  isPlaylistOnlyPreset
                    ? 'border-cyan-500/60 bg-cyan-500/10 text-white shadow-sm'
                    : 'border-slate-800 bg-slate-950/60 hover:bg-slate-800/50 text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-bold">Playlists Only</span>
                  {isPlaylistOnlyPreset && <span className="h-2 w-2 rounded-full bg-cyan-400" />}
                </div>
                <p className="text-2xs text-slate-400 mt-1 line-clamp-2">
                  Exports only standard .m3u8 files for third-party players.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleSelectPreset('metadata_only')}
                className="flex flex-col items-start p-3 rounded-xl border border-slate-800 bg-slate-950/60 hover:bg-slate-800/50 text-left text-slate-300 transition-all"
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-bold">Catalog & Metadata</span>
                </div>
                <p className="text-2xs text-slate-400 mt-1 line-clamp-2">
                  Playlists, tracks, covers, and configs without heavy audio files.
                </p>
              </button>
            </div>
          </div>

          {/* Granular Component Selection Checklist */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-slate-300 border-b border-slate-800/80 pb-2">
              <span className="flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-orange-400" />
                Configure Archive Contents
              </span>
              <span className="text-2xs font-normal text-slate-400">
                Select items to include in output ZIP
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
              {/* Audio Files */}
              <label className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-900/50 hover:bg-slate-900/90 border border-slate-800/60 cursor-pointer transition-colors">
                <Checkbox
                  checked={exportOptions.includeAudioFiles}
                  onCheckedChange={(checked) =>
                    setExportOptions({ ...exportOptions, includeAudioFiles: Boolean(checked) })
                  }
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Music className="h-3.5 w-3.5 text-orange-400 shrink-0" />
                    <span className="font-semibold text-white">Audio Media Files</span>
                  </div>
                  <p className="text-2xs text-slate-400 mt-0.5">
                    {cachedAudioCount} offline & imported tracks stored in IndexedDB.
                  </p>
                </div>
              </label>

              {/* Playlists */}
              <label className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-900/50 hover:bg-slate-900/90 border border-slate-800/60 cursor-pointer transition-colors">
                <Checkbox
                  checked={exportOptions.includePlaylists}
                  onCheckedChange={(checked) =>
                    setExportOptions({ ...exportOptions, includePlaylists: Boolean(checked) })
                  }
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <ListMusic className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                    <span className="font-semibold text-white">Playlists (.m3u8)</span>
                  </div>
                  <p className="text-2xs text-slate-400 mt-0.5">
                    {playlists.length} playlists as Extended M3U and JSON.
                  </p>
                </div>
              </label>

              {/* Catalog & Lyrics */}
              <label className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-900/50 hover:bg-slate-900/90 border border-slate-800/60 cursor-pointer transition-colors">
                <Checkbox
                  checked={exportOptions.includeMetadata}
                  onCheckedChange={(checked) =>
                    setExportOptions({ ...exportOptions, includeMetadata: Boolean(checked) })
                  }
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span className="font-semibold text-white">Track Catalog & Lyrics</span>
                  </div>
                  <p className="text-2xs text-slate-400 mt-0.5">
                    {tracks.length} tracks with synced LRC & plain text lyrics.
                  </p>
                </div>
              </label>

              {/* Cached Cover Artwork */}
              <label className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-900/50 hover:bg-slate-900/90 border border-slate-800/60 cursor-pointer transition-colors">
                <Checkbox
                  checked={exportOptions.includeCovers}
                  onCheckedChange={(checked) =>
                    setExportOptions({ ...exportOptions, includeCovers: Boolean(checked) })
                  }
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <ImageIcon className="h-3.5 w-3.5 text-purple-400 shrink-0" />
                    <span className="font-semibold text-white">Album Cover Artworks</span>
                  </div>
                  <p className="text-2xs text-slate-400 mt-0.5">
                    {cachedCoversCount} cached artwork images in high resolution.
                  </p>
                </div>
              </label>

              {/* Settings & DSP */}
              <label className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-900/50 hover:bg-slate-900/90 border border-slate-800/60 cursor-pointer transition-colors">
                <Checkbox
                  checked={exportOptions.includeSettings}
                  onCheckedChange={(checked) =>
                    setExportOptions({ ...exportOptions, includeSettings: Boolean(checked) })
                  }
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Settings2 className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    <span className="font-semibold text-white">Settings & Audio Engine</span>
                  </div>
                  <p className="text-2xs text-slate-400 mt-0.5">
                    Equalizer presets, theme choices, and remote drives.
                  </p>
                </div>
              </label>

              {/* Smart ID Caches */}
              <label className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-900/50 hover:bg-slate-900/90 border border-slate-800/60 cursor-pointer transition-colors">
                <Checkbox
                  checked={exportOptions.includeSmartCaches}
                  onCheckedChange={(checked) =>
                    setExportOptions({ ...exportOptions, includeSmartCaches: Boolean(checked) })
                  }
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                    <span className="font-semibold text-white">Acoustic Caches</span>
                  </div>
                  <p className="text-2xs text-slate-400 mt-0.5">
                    Precomputed fingerprints & metadata resolution cache.
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Progress Bar during Export */}
          {isExporting && (
            <div className="p-3.5 rounded-xl bg-orange-950/30 border border-orange-500/30 space-y-2 animate-fadeIn">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-orange-300 flex items-center gap-2">
                  <Spinner size="sm" />
                  {exportStepMessage || 'Compiling archive...'}
                </span>
                <span className="font-mono font-bold text-orange-400">{exportPercent}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-300"
                  style={{ width: `${exportPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Export Action Button */}
          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2 text-2xs text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>Standard ZIP format compatible with all operating systems and devices.</span>
            </div>

            <Button
              type="button"
              variant="accent"
              size="md"
              onClick={handleExecuteExport}
              disabled={isExporting}
              isLoading={isExporting}
              leftIcon={<Download className="h-4 w-4" />}
            >
              <span>{isExporting ? 'Exporting Archive...' : 'Download Backup ZIP'}</span>
            </Button>
          </div>
        </div>

        {/* RIGHT COLUMN: RESTORE & IMPORT ARCHIVE (5 cols on desktop) */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
                <Upload className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-white">Restore & Import</h3>
                  <Badge variant="success">RE-USE DATA</Badge>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Re-import any previously saved backup ZIP or M3U package back into Bajaate Raho.
                </p>
              </div>
            </div>

            {/* Interactive Dropzone / Upload Area */}
            <div
              onClick={() => fileInputRef.current?.click()}
              className="group border-2 border-dashed border-slate-700/80 hover:border-cyan-500/70 rounded-2xl p-6 text-center cursor-pointer bg-slate-950/40 hover:bg-slate-950/80 transition-all flex flex-col items-center justify-center space-y-3"
            >
              <div className="h-12 w-12 rounded-2xl bg-cyan-500/10 group-hover:bg-cyan-500/20 text-cyan-400 flex items-center justify-center transition-colors border border-cyan-500/30">
                {isInspecting ? <Spinner size="md" /> : <FileArchive className="h-6 w-6" />}
              </div>

              <div className="space-y-1">
                <p className="text-sm font-bold text-white group-hover:text-cyan-300 transition-colors">
                  {isInspecting ? 'Inspecting Backup Package...' : 'Choose or Drop Backup ZIP'}
                </p>
                <p className="text-xs text-slate-400 max-w-xs">
                  Accepts complete site backups (.zip) or third-party .m3u / .m3u8 playlist archives.
                </p>
              </div>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="pointer-events-none mt-1"
                leftIcon={<Upload className="h-3.5 w-3.5" />}
              >
                <span>Browse Local Files</span>
              </Button>
            </div>

            {/* Features Highlight */}
            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3.5 space-y-2 text-xs">
              <span className="font-bold text-slate-300 flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400" />
                Two Intelligent Re-Import Modes:
              </span>
              <ul className="space-y-1.5 text-2xs text-slate-400 list-disc list-inside">
                <li>
                  <strong className="text-white">Smart Union / Merge:</strong> Combines imported media and playlists with your current collection without overwriting or losing existing tracks.
                </li>
                <li>
                  <strong className="text-white">Clean Overwrite:</strong> Completely replaces current browser stores to replicate the exact saved snapshot.
                </li>
                <li>
                  <strong className="text-white">Audio & Lyrics Preservation:</strong> Restores all associated binary audio files, synchronized lyrics, and artwork.
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-2 text-2xs text-slate-500 text-center">
            Zero cloud uploads: archive processing and decryption occur 100% locally in your browser.
          </div>
        </div>
      </div>

      {/* RESTORATION MODAL / INSPECTION DIALOG */}
      {isImportModalOpen && inspectionResult && (
        <Dialog
          isOpen={isImportModalOpen}
          onClose={() => {
            if (!isImporting) {
              setIsImportModalOpen(false);
              setSelectedFile(null);
            }
          }}
          title="Restore Backup Archive"
          size="lg"
        >
          <div className="space-y-5">
            {/* Archive Summary Card */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  <FileCheck className="h-4 w-4 text-emerald-400" />
                  <span className="text-sm font-bold text-white">Archive Inspection Passed</span>
                </div>
                {inspectionResult.exportDate && (
                  <span className="text-2xs font-mono text-slate-400">
                    Created: {new Date(inspectionResult.exportDate).toLocaleString()}
                  </span>
                )}
              </div>

              {/* Counts Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-2.5 text-center">
                  <span className="text-2xs uppercase text-slate-400 font-bold">Tracks</span>
                  <p className="text-base font-black text-white mt-0.5">
                    {inspectionResult.summary.tracksCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-2.5 text-center">
                  <span className="text-2xs uppercase text-slate-400 font-bold">Playlists</span>
                  <p className="text-base font-black text-cyan-400 mt-0.5">
                    {inspectionResult.summary.playlistsCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-2.5 text-center">
                  <span className="text-2xs uppercase text-slate-400 font-bold">Audio Files</span>
                  <p className="text-base font-black text-orange-400 mt-0.5">
                    {inspectionResult.summary.audioFilesCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-2.5 text-center">
                  <span className="text-2xs uppercase text-slate-400 font-bold">Cover Art</span>
                  <p className="text-base font-black text-purple-400 mt-0.5">
                    {inspectionResult.summary.coversCount}
                  </p>
                </div>
              </div>

              {/* Sample Content Previews */}
              {inspectionResult.playlistsPreview.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-2xs font-bold uppercase tracking-wider text-slate-400">
                    Playlists to Restore:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {inspectionResult.playlistsPreview.map((p) => (
                      <span
                        key={p.id}
                        className="rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1 text-xs text-slate-300 flex items-center gap-1.5"
                      >
                        <ListMusic className="h-3 w-3 text-cyan-400" />
                        <span className="font-semibold text-white">{p.name}</span>
                        <span className="text-2xs text-slate-500">({p.trackCount} tracks)</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* RESTORATION MODE SELECTION (Union vs Overwrite) */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 text-cyan-400" />
                Select How You Wish To Apply This Data:
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* MODE 1: Smart Union / Merge */}
                <div
                  onClick={() => !isImporting && setImportMode('merge')}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    importMode === 'merge'
                      ? 'border-cyan-500/80 bg-cyan-950/30 text-white shadow-sm ring-1 ring-cyan-500/40'
                      : 'border-slate-800 bg-slate-900/60 hover:bg-slate-800/50 text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-cyan-400" />
                      Smart Union / Merge (Safe)
                    </span>
                    <Badge variant="success">RECOMMENDED</Badge>
                  </div>
                  <p className="text-2xs text-slate-400">
                    Combines your current songs and playlists with the backup. New tracks are added, missing lyrics and covers are enriched, and no existing audio is wiped.
                  </p>
                </div>

                {/* MODE 2: Clean Overwrite */}
                <div
                  onClick={() => !isImporting && setImportMode('overwrite')}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    importMode === 'overwrite'
                      ? 'border-rose-500/80 bg-rose-950/30 text-white shadow-sm ring-1 ring-rose-500/40'
                      : 'border-slate-800 bg-slate-900/60 hover:bg-slate-800/50 text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 text-rose-400" />
                      Clean Overwrite
                    </span>
                    <span className="text-2xs uppercase font-bold text-rose-400 bg-rose-500/20 px-1.5 py-0.5 rounded">
                      RESET & RESTORE
                    </span>
                  </div>
                  <p className="text-2xs text-slate-400">
                    Completely replaces your current library, playlists, and settings with the exact state stored in the uploaded backup archive.
                  </p>
                </div>
              </div>
            </div>

            {/* Live Progress Bar during Import */}
            {isImporting && (
              <div className="p-3.5 rounded-xl bg-cyan-950/30 border border-cyan-500/30 space-y-2 animate-fadeIn">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-cyan-300 flex items-center gap-2">
                    <Spinner size="sm" />
                    {importStepMessage || 'Restoring backup data...'}
                  </span>
                  <span className="font-mono font-bold text-cyan-400">{importPercent}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-300"
                    style={{ width: `${importPercent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
              <Button
                type="button"
                variant="ghost"
                size="md"
                disabled={isImporting}
                onClick={() => {
                  setIsImportModalOpen(false);
                  setSelectedFile(null);
                }}
              >
                <span>Cancel</span>
              </Button>

              <Button
                type="button"
                variant={importMode === 'overwrite' ? 'dangerSolid' : 'accent'}
                size="md"
                onClick={handleExecuteImport}
                disabled={isImporting}
                isLoading={isImporting}
                leftIcon={<Upload className="h-4 w-4" />}
              >
                <span>
                  {isImporting
                    ? 'Restoring Data...'
                    : importMode === 'overwrite'
                    ? 'Confirm Overwrite & Restore'
                    : 'Execute Union & Merge'}
                </span>
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
