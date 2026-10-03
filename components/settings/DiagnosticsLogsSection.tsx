'use client';

import React, { useState, useEffect, useMemo } from 'react';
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
import { autoFixTrackAudio } from '@/lib/audio/mediaInspector';
import { usePlayerStore } from '@/lib/store/playerStore';
import { notify } from '@/lib/toast';
import { Track } from '@/types/audio';
import { generateLibraryMemoryReport, LibraryMemoryReport } from '@/lib/debug/libraryReport';
import { migrateCovers, subscribeCoverMigration, CoverMigrationProgress } from '@/lib/audio/covers';

export function DiagnosticsLogsSection() {
  const [{ tracks }, actions] = usePlayerStore((s) => ({ tracks: s.tracks || [] }));
  const [logs, setLogs] = useState<PlaybackLogEntry[]>([]);
  const [filter, setFilter] = useState<'all' | 'error' | 'warn' | 'success'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [fixingLogId, setFixingLogId] = useState<string | null>(null);

  // Live URL & File Probe Tool
  const [probeUrl, setProbeUrl] = useState('');
  const [isProbing, setIsProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    success: boolean;
    statusText: string;
    details: string;
    canTranscode: boolean;
    testBlob?: Blob;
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
    const track = tracks.find((t) => t.id === log.trackId) || ({
      id: log.trackId,
      title: log.trackTitle,
      artist: log.trackArtist,
      album: 'Diagnostics Recovery',
      coverArt: '',
      source: 'local_dir',
      format: (log.trackFormat || 'mp3') as any,
      url: log.trackUrl,
      duration: 180,
    } as Track);

    setFixingLogId(log.id);
    notify.info('Starting Auto-Fix', `Transcoding "${log.trackTitle}" via server-side FFmpeg...`);

    try {
      const res = await autoFixTrackAudio(track);
      if (res.success && res.repairedTrack) {
        notify.success('Track Repaired', res.message);
        actions.playTrack(res.repairedTrack);
      } else {
        notify.error('Repair Failed', res.message);
      }
    } catch (err: any) {
      notify.error('Fix Error', err?.message || 'Failed to transcode track');
    } finally {
      setFixingLogId(null);
    }
  };

  const handleReimportForLog = async (log: PlaybackLogEntry, file: File) => {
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
      const existingTrack = tracks.find((t) => t.id === log.trackId);

      const updatedTrack: Track = existingTrack
        ? { ...existingTrack, url: objectUrl, isOfflineCached: true }
        : {
            id: log.trackId,
            title: log.trackTitle,
            artist: log.trackArtist,
            album: 'Restored Audio',
            coverArt: '',
            url: objectUrl,
            source: 'local_dir',
            format: (file.name.split('.').pop()?.toLowerCase() || 'mp3') as any,
            duration: 180,
            isOfflineCached: true,
          };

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
        let done = false;
        const finish = (val: boolean) => {
          if (!done) {
            done = true;
            testAudio.removeEventListener('canplay', () => finish(true));
            testAudio.removeEventListener('error', () => finish(false));
            resolve(val);
          }
        };
        testAudio.addEventListener('canplay', () => finish(true), { once: true });
        testAudio.addEventListener('error', () => finish(false), { once: true });
        setTimeout(() => finish(false), 2000);
      });

      if (canPlay) {
        setProbeResult({
          success: true,
          statusText: 'Directly Playable by Browser',
          details: `HTTP ${res.status} OK • MIME: ${contentType} • Size: ${contentLength} bytes • Range Support: ${acceptRanges}`,
          canTranscode: false,
        });
      } else {
        setProbeResult({
          success: false,
          statusText: 'Browser Audio Demuxer Rejected Stream',
          details: `HTTP ${res.status} • MIME: ${contentType} • Range: ${acceptRanges}. Browser cannot decode this container directly. Use Server-Side Stream Proxy (/api/media/transcode?url=...) to play smoothly.`,
          canTranscode: true,
        });
      }
    } catch (err: any) {
      setProbeResult({
        success: false,
        statusText: 'Connection or CORS Blocked',
        details: `Fetch failed: ${err?.message || 'Network error'}. Remote server does not allow cross-origin requests. Use the built-in server proxy to stream this song.`,
        canTranscode: true,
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
          <button
            type="button"
            onClick={handleCopyLogs}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied!' : 'Copy Logs'}
          </button>

          <button
            type="button"
            onClick={handleDownloadReport}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export Report
          </button>

          <button
            type="button"
            onClick={handleClearLogs}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-semibold transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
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
          <div className="text-xs font-medium text-emerald-300">Repaired Streams</div>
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
            Unsupported formats (ALAC, WMA, AIFF) are transcoded automatically via FFmpeg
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
          <input
            type="text"
            value={probeUrl}
            onChange={(e) => setProbeUrl(e.target.value)}
            placeholder="https://example.com/audio/song.m4a or http://drive-stream..."
            className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-orange-500/60"
          />
          <button
            type="button"
            onClick={runUrlProbe}
            disabled={isProbing || !probeUrl.trim()}
            className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            {isProbing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            Probe Stream
          </button>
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
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              filter === 'all'
                ? 'bg-orange-500 text-white shadow-md'
                : 'bg-slate-800/80 text-slate-400 hover:text-white'
            }`}
          >
            All Logs ({summary.total})
          </button>
          <button
            type="button"
            onClick={() => setFilter('error')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              filter === 'error'
                ? 'bg-rose-500 text-white shadow-md'
                : 'bg-slate-800/80 text-slate-400 hover:text-white'
            }`}
          >
            Errors Only ({summary.errors})
          </button>
          <button
            type="button"
            onClick={() => setFilter('warn')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              filter === 'warn'
                ? 'bg-amber-500 text-white shadow-md'
                : 'bg-slate-800/80 text-slate-400 hover:text-white'
            }`}
          >
            Warnings ({summary.warnings})
          </button>
          <button
            type="button"
            onClick={() => setFilter('success')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              filter === 'success'
                ? 'bg-emerald-500 text-white shadow-md'
                : 'bg-slate-800/80 text-slate-400 hover:text-white'
            }`}
          >
            Repairs ({summary.successes})
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search diagnostics..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-orange-500/60"
          />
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

                      {log.recommendedAction && (
                        <div className="text-xs text-amber-400/90 font-medium pt-1">
                          💡 <strong>Recommendation:</strong> {log.recommendedAction}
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
                    {log.canAutoFix ? (
                      <button
                        type="button"
                        onClick={() => handleAutoFixFromLog(log)}
                        disabled={isFixing}
                        className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-md shadow-orange-500/20 disabled:opacity-50"
                      >
                        {isFixing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}
                        Auto-Fix (Transcode)
                      </button>
                    ) : (
                      <label className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-md shadow-orange-500/20 cursor-pointer">
                        <FolderPlus className="w-3.5 h-3.5" />
                        <span>{isFixing ? 'Restoring...' : 'Restore / Select File'}</span>
                        <input
                          type="file"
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
