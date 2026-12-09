'use client';

/*
 * Render the Diagnostics Logs Section interface in the settings area.
 * Show this component’s content and handle its user actions.
 * Used by `components/modals/MediaHealthModal.tsx`; imports `lib/audio/playbackDiagnostics.ts`, `lib/audio/relinkLocalAudio.ts`.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Wrench,
  Download,
  Trash2,
  Copy,
  RefreshCw,
  Search,
  ExternalLink,
  ShieldAlert,
  Terminal,
  FileAudio,
  Check,
  Zap,
  Radio,
  Sliders,
  Play,
  FolderPlus,
} from 'lucide-react';
import {
  playbackDiagnostics,
  PlaybackLogEntry,
} from '@/lib/audio/playbackDiagnostics';
import { chooseReplacementAudio } from '@/lib/audio/relinkLocalAudio';
import { autoFixTrackAudio, diagnoseTrackHealth, MediaHealthDiagnostic } from '@/lib/audio/mediaInspector';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Spinner, Input, Field, Button, SegmentedControl } from '@/components/ui';
import { notify } from '@/lib/toast';
import { Track } from '@/types/audio';
import { isTauri } from '@/lib/native/desktopBridge';
import { generateLibraryMemoryReport, LibraryMemoryReport } from '@/lib/debug/libraryReport';
import { migrateCovers, subscribeCoverMigration, CoverMigrationProgress } from '@/lib/audio/covers';

export function DiagnosticsLogsSection() {
  const [{ tracks }, actions] = usePlayerStore((s) => ({ tracks: s.tracks || [] }));
  const [logs, setLogs] = useState<PlaybackLogEntry[]>([]);
  const [filter, setFilter] = useState<'all' | 'error' | 'warn' | 'success'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [fixingLogId, setFixingLogId] = useState<string | null>(null);
  const repairBusyRef = useRef(false);
  const [nativeChecks, setNativeChecks] = useState<Record<string, MediaHealthDiagnostic>>({});
  const [repairResults, setRepairResults] = useState<Record<string, string>>({});

  // Live URL & File Probe Tool
  const [probeUrl, setProbeUrl] = useState('');
  const [isProbing, setIsProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    success: boolean;
    statusText: string;
    details: string;
  } | null>(null);

  // Library Memory Report (T14a.1)
  const [memoryReport, setMemoryReport] = useState<LibraryMemoryReport | null>(null);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [reportCopied, setReportCopied] = useState(false);
  const [showReportBreakdown, setShowReportBreakdown] = useState(false);

  // Cover Migration (T14a.3)
  const [migrationProgress, setMigrationProgress] = useState<CoverMigrationProgress>({
    current: 0,
    total: 0,
    isRunning: false,
    isDone: false,
    convertedCount: 0,
  });

  useEffect(() => {
    const unsub = subscribeCoverMigration((p) => {
      setMigrationProgress(p);
    });
    return () => unsub();
  }, []);

  const handleRunMemoryReport = async () => {
    setIsGeneratingReport(true);
    try {
      const report = await generateLibraryMemoryReport(tracks);
      setMemoryReport(report);
      setShowReportBreakdown(true);
      notify.success('Library Memory Report Generated', `Catalog analysis complete (${report.trackCount} songs inspected).`);
    } catch (err: any) {
      notify.error('Report Failed', err?.message || 'Could not analyze library memory.');
    } finally {
      setIsGeneratingReport(false);
    }
  };

  const handleCopyMemoryReport = () => {
    if (!memoryReport) return;
    navigator.clipboard.writeText(memoryReport.markdownSummary).then(() => {
      setReportCopied(true);
      notify.success('Report Copied', 'Library memory report copied to clipboard.');
      setTimeout(() => setReportCopied(false), 2000);
    });
  };

  const handleRunCoverMigration = async () => {
    notify.info('Cover Migration Started', 'Optimizing and migrating cover artwork into IndexedDB WebP store...');
    try {
      const res = await migrateCovers();
      notify.success('Cover Migration Completed', `Successfully optimized ${res.migrated} album artworks.`);
      // Refresh memory report if open
      const updated = await generateLibraryMemoryReport();
      setMemoryReport(updated);
    } catch (err: any) {
      notify.error('Migration Failed', err?.message || 'Could not complete cover migration.');
    }
  };

  useEffect(() => {
    const unsub = playbackDiagnostics.subscribe((newLogs) => {
      setLogs(newLogs);
    });
    return () => unsub();
  }, []);

  // Browser Codec Capabilities Check
  const browserCodecs = useMemo(() => {
    if (typeof window === 'undefined') return [];
    const audio = document.createElement('audio');
    const testSupport = (mime: string) => {
      const can = audio.canPlayType(mime);
      return can === 'probably' ? 'Supported' : can === 'maybe' ? 'Partial' : 'Unsupported';
    };

    return [
      { name: 'MP3 (MPEG Layer 3)', mime: 'audio/mpeg', status: testSupport('audio/mpeg') },
      { name: 'AAC (MPEG-4 Audio)', mime: 'audio/mp4; codecs="mp4a.40.2"', status: testSupport('audio/mp4; codecs="mp4a.40.2"') },
      { name: 'FLAC Lossless', mime: 'audio/flac', status: testSupport('audio/flac') },
      { name: 'WAV (PCM 16-bit)', mime: 'audio/wav; codecs="1"', status: testSupport('audio/wav; codecs="1"') },
      { name: 'OGG / Opus', mime: 'audio/ogg; codecs="opus"', status: testSupport('audio/ogg; codecs="opus"') },
      { name: 'Apple ALAC Lossless', mime: 'audio/mp4; codecs="alac"', status: testSupport('audio/mp4; codecs="alac"') },
      { name: 'Windows Media (WMA)', mime: 'audio/x-ms-wma', status: testSupport('audio/x-ms-wma') },
      { name: 'AIFF Audio', mime: 'audio/aiff', status: testSupport('audio/aiff') },
    ];
  }, []);

  // Filtered log entries
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (filter !== 'all' && log.level !== filter) return false;
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        log.trackTitle.toLowerCase().includes(q) ||
        log.message.toLowerCase().includes(q) ||
        (log.browserErrorName || '').toLowerCase().includes(q) ||
        (log.technicalDetails || '').toLowerCase().includes(q)
      );
    });
  }, [logs, filter, searchQuery]);

  const summary = useMemo(() => {
    const total = logs.length;
    const errors = logs.filter((l) => l.level === 'error').length;
    const warnings = logs.filter((l) => l.level === 'warn').length;
    const successes = logs.filter((l) => l.level === 'success').length;
    return { total, errors, warnings, successes };
  }, [logs]);

  const handleCopyLogs = () => {
    const text = playbackDiagnostics.exportReport();
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      notify.success('Diagnostics Copied', 'All playback logs copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleDownloadReport = () => {
    const reportJson = playbackDiagnostics.exportReport();
    const blob = new Blob([reportJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bajaate-raho-playback-diagnostics-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify.success('Report Exported', 'Diagnostic report saved as JSON file.');
  };

  const handleClearLogs = () => {
    playbackDiagnostics.clearLogs();
    notify.info('Logs Cleared', 'All playback error history has been cleared.');
  };

  const handleAutoFixFromLog = async (log: PlaybackLogEntry) => {
    if (repairBusyRef.current) return;
    const track = tracks.find((t) => t.id === log.trackId);
    if (!track) {
      notify.error('Track unavailable', 'This track is no longer in the library. Import it again before attempting repair.');
      return;
    }
    const nativeTranscode = isTauri() && Boolean(track.filePath);
    repairBusyRef.current = true;
    setFixingLogId(log.id);
    setRepairResults((prev) => ({ ...prev, [log.id]: nativeTranscode
      ? 'Checking the source file before conversion…'
      : 'Attempting audio repair. The result depends on the available file and codecs.' }));

    try {
      if (nativeTranscode) {
        const diagnostic = await diagnoseTrackHealth(track);
        setNativeChecks((prev) => ({ ...prev, [log.id]: diagnostic }));
        if (!diagnostic.canNativeTranscode) {
          setRepairResults((prev) => ({ ...prev, [log.id]: diagnostic.issues[0] || 'No conversion is needed. Try playback or scan media health.' }));
          return;
        }
      }
      const res = await autoFixTrackAudio(track, nativeTranscode ? { nativeTranscode: true } : undefined);
      setRepairResults((prev) => ({ ...prev, [log.id]: res.message }));
      if (res.success) {
        if (res.outcome === 'repaired') {
          notify.success('Audio conversion complete', res.message);
        } else {
          notify.info('Metadata updated', res.message);
        }
      } else if (res.outcome === 'unchanged') {
        notify.info('No changes made', res.message);
      } else {
        notify.error('Repair failed', res.message);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to repair track';
      setRepairResults((prev) => ({ ...prev, [log.id]: message }));
      notify.error('Repair failed', message);
    } finally {
      repairBusyRef.current = false;
      setFixingLogId(null);
    }
  };

  const handleChooseReplacement = async (log: PlaybackLogEntry) => {
    const track = tracks.find((item) => item.id === log.trackId);
    if (!track || !isTauri() || !track.filePath || repairBusyRef.current) return;
    repairBusyRef.current = true;
    setFixingLogId(log.id);
    try {
      const replacement = await chooseReplacementAudio(track);
      if (replacement) {
        const diagnostic = await diagnoseTrackHealth(replacement);
        setNativeChecks((prev) => ({ ...prev, [log.id]: diagnostic }));
        setRepairResults((prev) => ({ ...prev, [log.id]: diagnostic.issues[0] || 'Replacement linked. No issues detected.' }));
      }
    } catch (error) {
      notify.error('Could not replace file', error instanceof Error ? error.message : String(error));
    } finally {
      repairBusyRef.current = false;
      setFixingLogId(null);
    }
  };

  const handleReimportForLog = async (log: PlaybackLogEntry, file: File) => {
    if (repairBusyRef.current) return;
    const existingTrack = tracks.find((t) => t.id === log.trackId);
    if (!existingTrack) {
      notify.error('Track unavailable', 'Import this file into the library before attempting repair.');
      return;
    }
    repairBusyRef.current = true;
    setFixingLogId(log.id);
    notify.info('Restoring Track', `Reading audio payload for "${log.trackTitle}"...`);
    try {
      const buffer = await file.arrayBuffer();
      const { detectAudioContainerAndMime } = await import('@/lib/audio/mediaInspector');
      const bytes = new Uint8Array(buffer.slice(0, 512));
      const info = detectAudioContainerAndMime(bytes);
      const verifiedBlob = file.type && file.type.startsWith('audio/')
        ? file
        : new Blob([buffer], { type: info.mimeType });

      const { audioStorage } = await import('@/lib/storage/indexedDb');
      const { objectUrlRegistry } = await import('@/lib/storage/objectUrlRegistry');

      // Store permanently in IndexedDB under the exact trackId
      await audioStorage.cacheTrackAudio(log.trackId, verifiedBlob, undefined, true, true);

      const objectUrl = objectUrlRegistry.create(verifiedBlob, log.trackId);
      const updatedTrack: Track = { ...existingTrack, url: objectUrl, isOfflineCached: true };

      await audioStorage.updateTrack(updatedTrack);
      actions.updateState((prev) => ({
        tracks: prev.tracks.map((t) => (t.id === log.trackId ? updatedTrack : t)),
        cachedOfflineTrackIds: Array.from(new Set([...prev.cachedOfflineTrackIds, log.trackId])),
      }));

      notify.success('Track Restored & Playing', `"${log.trackTitle}" audio restored permanently.`);
      actions.playTrack(updatedTrack);
    } catch (err: any) {
      notify.error('Restore Failed', err?.message || 'Could not restore file');
    } finally {
      repairBusyRef.current = false;
      setFixingLogId(null);
    }
  };

  const runUrlProbe = async () => {
    if (!probeUrl.trim()) return;
    setIsProbing(true);
    setProbeResult(null);

    try {
      const res = await fetch(probeUrl.trim(), { method: 'HEAD' });
      const contentType = res.headers.get('content-type') || 'unknown';
      const contentLength = res.headers.get('content-length') || 'unknown';
      const acceptRanges = res.headers.get('accept-ranges') || 'none';

      // Test audio element canplay
      const testAudio = new Audio();
      testAudio.src = probeUrl.trim();

      const canPlay = await new Promise<boolean>((resolve) => {
        const onCanPlay = () => finish(true);
        const onError = () => finish(false);
        const timeout = setTimeout(() => finish(false), 2000);
        const finish = (value: boolean) => {
          clearTimeout(timeout);
          testAudio.removeEventListener('canplay', onCanPlay);
          testAudio.removeEventListener('error', onError);
          testAudio.pause();
          testAudio.removeAttribute('src');
          testAudio.load();
          resolve(value);
        };
        testAudio.addEventListener('canplay', onCanPlay, { once: true });
        testAudio.addEventListener('error', onError, { once: true });
      });

      if (canPlay) {
        setProbeResult({
          success: true,
          statusText: 'Directly Playable by Browser',
          details: `HTTP ${res.status} • MIME: ${contentType} • Size: ${contentLength} bytes • Range Support: ${acceptRanges}`,
        });
      } else {
        setProbeResult({
          success: false,
          statusText: 'Browser playback could not be confirmed',
          details: `HTTP ${res.status} • MIME: ${contentType} • Range: ${acceptRanges}. The playback check timed out or failed; this does not identify the codec or prove the file is corrupt.`,
        });
      }
    } catch (err: any) {
      setProbeResult({
        success: false,
        statusText: 'Connection check failed',
        details: `Fetch failed: ${err?.message || 'Network error'}. Possible causes include network failure, CORS restrictions, or an invalid URL.`,
      });
    } finally {
      setIsProbing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-slate-900/60 border border-slate-800">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                Playback & Stream Diagnostics Logs
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold border border-slate-700">
                  Live Telemetry
                </span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspect failed songs, HTML5 media errors, unsupported codecs, and transcode failing files on the spot.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={handleCopyLogs}
            leftIcon={copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          >
            {copied ? 'Copied!' : 'Copy Logs'}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={handleDownloadReport}
            leftIcon={<Download className="w-3.5 h-3.5" />}
          >
            Export Report
          </Button>

          <Button
            type="button"
            size="sm"
            variant="danger"
            onClick={handleClearLogs}
            leftIcon={<Trash2 className="w-3.5 h-3.5" />}
          >
            Clear
          </Button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800/80">
          <div className="text-xs font-medium text-slate-400">Total Events</div>
          <div className="text-2xl font-black text-white mt-1">{summary.total}</div>
        </div>
        <div className="p-4 rounded-xl bg-rose-950/20 border border-rose-500/30">
          <div className="text-xs font-medium text-rose-300">Errors Encountered</div>
          <div className="text-2xl font-black text-rose-400 mt-1">{summary.errors}</div>
        </div>
        <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/30">
          <div className="text-xs font-medium text-amber-300">Format Warnings</div>
          <div className="text-2xl font-black text-amber-400 mt-1">{summary.warnings}</div>
        </div>
        <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-500/30">
          <div className="text-xs font-medium text-emerald-300">Successful Events</div>
          <div className="text-2xl font-black text-emerald-400 mt-1">{summary.successes}</div>
        </div>
      </div>

      {/* Browser Codec Compatibility Matrix */}
      <div className="p-4 rounded-2xl bg-slate-900/40 border border-slate-800">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-orange-400" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Browser Engine Codec Capabilities Matrix
            </h4>
          </div>
          <span className="text-[11px] text-slate-400">
            Browser estimates only. Desktop playback uses native codecs; conversion is an explicit action.
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {browserCodecs.map((codec) => (
            <div
              key={codec.name}
              className={`p-2.5 rounded-xl border flex items-center justify-between text-xs ${
                codec.status === 'Supported'
                  ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300'
                  : codec.status === 'Partial'
                  ? 'bg-amber-950/20 border-amber-500/30 text-amber-300'
                  : 'bg-rose-950/20 border-rose-500/30 text-rose-300'
              }`}
            >
              <div className="truncate font-semibold">{codec.name}</div>
              <div className="shrink-0 flex items-center gap-1 font-bold text-2xs">
                {codec.status === 'Supported' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-rose-400" />
                )}
                <span>{codec.status}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive URL Probe Sandbox */}
      <div className="p-4 rounded-2xl bg-slate-900/40 border border-slate-800 space-y-3">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-orange-400" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Live Stream Probe & Network Tester
          </h4>
        </div>
        <p className="text-xs text-slate-400">
          Paste any remote music stream URL, cloud drive link, or audio file to run an instant live diagnostic test.
        </p>

        <div className="flex items-center gap-2">
          <Field htmlFor="probe-stream-url" label="Stream URL to probe" hideLabel className="flex-1">
            <Input
              id="probe-stream-url"
              type="text"
              value={probeUrl}
              onChange={(e) => setProbeUrl(e.target.value)}
              placeholder="https://example.com/audio/song.m4a or http://drive-stream..."
            />
          </Field>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={runUrlProbe}
            disabled={isProbing || !probeUrl.trim()}
            isLoading={isProbing}
            leftIcon={<Play className="w-3.5 h-3.5" />}
          >
            Probe Stream
          </Button>
        </div>

        {probeResult && (
          <div
            className={`p-3 rounded-xl border text-xs space-y-1 ${
              probeResult.success
                ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-950/20 border-rose-500/30 text-rose-300'
            }`}
          >
            <div className="font-bold flex items-center gap-2">
              {probeResult.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              <span>{probeResult.statusText}</span>
            </div>
            <p className="text-slate-400">{probeResult.details}</p>
          </div>
        )}
      </div>

      {/* Log Feed Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <SegmentedControl
          size="sm"
          aria-label="Filter diagnostic logs"
          value={filter}
          onChange={(val) => setFilter(val)}
          options={[
            { value: 'all', label: `All Logs (${summary.total})` },
            { value: 'error', label: `Errors Only (${summary.errors})` },
            { value: 'warn', label: `Warnings (${summary.warnings})` },
            { value: 'success', label: `Success (${summary.successes})` },
          ]}
        />

        <div className="relative w-full sm:w-64">
          <Field htmlFor="search-diagnostics" label="Search diagnostics" hideLabel>
            <Input
              id="search-diagnostics"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search diagnostics..."
              leftIcon={<Search className="w-3.5 h-3.5" />}
            />
          </Field>
        </div>
      </div>

      {/* Log Feed List */}
      <div className="space-y-3">
        {filteredLogs.length === 0 ? (
          <div className="p-12 text-center rounded-2xl bg-slate-900/30 border border-slate-800/60 text-slate-400">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
            <div className="text-sm font-bold text-white">No Diagnostic Events Recorded</div>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {searchQuery
                ? 'No log entries match your current search query.'
                : 'Playback is healthy! When a song fails or is repaired, the detailed demuxer logs and diagnostic breakdown will appear here.'}
            </p>
          </div>
        ) : (
          filteredLogs.map((log) => {
            const isFixing = fixingLogId === log.id;

            return (
              <div
                key={log.id}
                className={`p-4 rounded-xl border transition-all ${
                  log.level === 'error'
                    ? 'bg-rose-950/20 border-rose-500/30'
                    : log.level === 'warn'
                    ? 'bg-amber-950/20 border-amber-500/30'
                    : log.level === 'success'
                    ? 'bg-emerald-950/20 border-emerald-500/30'
                    : 'bg-slate-900/60 border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 flex-1 min-w-[260px]">
                    <div
                      className={`p-2.5 rounded-xl border mt-0.5 shrink-0 ${
                        log.level === 'error'
                          ? 'bg-rose-500/10 border-rose-500/20 text-rose-400'
                          : log.level === 'warn'
                          ? 'bg-amber-500/10 border-amber-500/20 text-amber-400'
                          : log.level === 'success'
                          ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                          : 'bg-blue-500/10 border-blue-500/20 text-blue-400'
                      }`}
                    >
                      {log.level === 'error' ? (
                        <XCircle className="w-4 h-4" />
                      ) : log.level === 'warn' ? (
                        <AlertTriangle className="w-4 h-4" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                    </div>

                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white truncate">{log.trackTitle}</span>
                        {log.browserErrorName && (
                          <span className="text-2xs px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-mono font-bold border border-rose-500/30">
                            {log.browserErrorName}
                          </span>
                        )}
                        <span className="text-2xs text-slate-500 font-mono">
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </span>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed font-medium">
                        {log.message}
                      </p>

                      {repairResults[log.id] && (
                        <p className="text-xs text-slate-300 pt-1" role="status">{repairResults[log.id]}</p>
                      )}
                      {nativeChecks[log.id]?.technicalDetails && (
                        <details className="text-xs text-slate-400 pt-1">
                          <summary className="cursor-pointer">Source inspection details</summary>
                          <pre className="mt-1 whitespace-pre-wrap break-all">{nativeChecks[log.id].technicalDetails}</pre>
                        </details>
                      )}
                      {!tracks.some((track) => track.id === log.trackId) && (
                        <p className="text-xs text-amber-300 pt-1">Track no longer in the library. Import it again to repair it.</p>
                      )}
                      {log.recommendedAction && (
                        <div className="text-xs text-amber-400/90 font-medium pt-1">
                          💡 <strong>Recommendation:</strong> {/100%|320kbps|built-in.*FFmpeg|Transcode API|server-side FFmpeg/i.test(log.recommendedAction)
                            ? 'Check the source file and playback engine. Conversion is an explicit action and recovery is not guaranteed.'
                            : log.recommendedAction}
                        </div>
                      )}

                      {log.technicalDetails && (
                        <details className="mt-2 text-[11px] text-slate-400 cursor-pointer">
                          <summary className="hover:text-slate-200 select-none font-mono">
                            Technical Demuxer Details
                          </summary>
                          <pre className="mt-1 p-2 rounded-lg bg-slate-950/80 border border-slate-800 text-2xs font-mono text-slate-300 whitespace-pre-wrap overflow-x-auto">
                            {log.technicalDetails}
                          </pre>
                        </details>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {['missing', 'tagsOnly', 'truncatedTag', 'empty', 'noAudio'].includes(nativeChecks[log.id]?.nativeStatus || '') ? (
                      <Button size="sm" variant="primary" onClick={() => handleChooseReplacement(log)} disabled={Boolean(fixingLogId)}>Choose file</Button>
                    ) : log.canAutoFix ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        title="Checks the source first. Conversion creates a new FLAC and preserves the original."
                        onClick={() => handleAutoFixFromLog(log)}
                        disabled={Boolean(fixingLogId) || !tracks.some((track) => track.id === log.trackId)}
                        isLoading={isFixing}
                        leftIcon={<Wrench className="w-3.5 h-3.5" />}
                      >
                        {tracks.some((track) => track.id === log.trackId && isTauri() && track.filePath)
                          ? 'Check / Convert to FLAC' : 'Try Audio Repair'}
                      </Button>
                    ) : (
                      <label className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-md shadow-orange-500/20 cursor-pointer">
                        <FolderPlus className="w-3.5 h-3.5" />
                        <span>{isFixing ? 'Restoring...' : 'Restore / Select File'}</span>
                        <input
                          type="file"
                          disabled={Boolean(fixingLogId) || !tracks.some((track) => track.id === log.trackId)}
                          accept="audio/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleReimportForLog(log, file);
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
