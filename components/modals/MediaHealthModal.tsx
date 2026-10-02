'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Wrench,
  RefreshCw,
  X,
  FileAudio,
  ShieldCheck,
  Zap,
  Info,
  Play,
  Volume2,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { usePlayerStore } from '@/lib/store/playerStore';
import {
  diagnoseTrackHealth,
  autoFixTrackAudio,
  MediaHealthDiagnostic,
} from '@/lib/audio/mediaInspector';
import { notify } from '@/lib/toast';
import { Track } from '@/types/audio';

export function MediaHealthModal() {
  const [{ isMediaInspectorOpen, tracks }, actions] = usePlayerStore((s) => ({
    isMediaInspectorOpen: Boolean(s.isMediaInspectorOpen),
    tracks: s.tracks || [],
  }));

  const tracksRef = useRef<Track[]>(tracks);
  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  const [diagnostics, setDiagnostics] = useState<MediaHealthDiagnostic[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [fixingTrackId, setFixingTrackId] = useState<string | null>(null);
  const [isFixingAll, setIsFixingAll] = useState(false);
  const [fixProgress, setFixProgress] = useState(0);
  const [filter, setFilter] = useState<'all' | 'unhealthy' | 'repaired'>('all');

  const runFullScan = useCallback(async () => {
    const currentTracks = tracksRef.current;
    if (!currentTracks || currentTracks.length === 0) {
      setDiagnostics([]);
      return;
    }
    setIsScanning(true);
    try {
      // Small batches: each diagnose may open a file / hit IndexedDB.
      const results: MediaHealthDiagnostic[] = [];
      const BATCH = 8;
      for (let i = 0; i < currentTracks.length; i += BATCH) {
        const batch = await Promise.all(
          currentTracks.slice(i, i + BATCH).map((track) => diagnoseTrackHealth(track))
        );
        results.push(...batch);
      }
      setDiagnostics(results);
    } catch (err) {
      console.warn('Media health scan error:', err);
    } finally {
      setIsScanning(false);
    }
  }, []);

  // Run scan ONLY once when modal opens
  useEffect(() => {
    if (isMediaInspectorOpen) {
      runFullScan();
    }
  }, [isMediaInspectorOpen, runFullScan]);

  // Escape key handler to always allow escaping the modal
  useEffect(() => {
    if (!isMediaInspectorOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        actions.closeMediaInspector();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMediaInspectorOpen, actions]);

  const handleFixSingleTrack = async (diag: MediaHealthDiagnostic) => {
    const track = tracksRef.current.find((t) => t.id === diag.trackId);
    if (!track) return;

    setFixingTrackId(diag.trackId);
    try {
      const result = await autoFixTrackAudio(track);
      if (result.success) {
        notify.success('Media Repaired', result.message);
        // Refresh diagnostic for this track
        const updatedDiag = await diagnoseTrackHealth(result.repairedTrack || track);
        updatedDiag.repaired = true;
        setDiagnostics((prev) =>
          prev.map((d) => (d.trackId === diag.trackId ? updatedDiag : d))
        );
      } else {
        notify.error('Repair Error', result.message);
      }
    } catch (err: any) {
      notify.error('Auto-Fix Error', err?.message || 'Could not repair media track');
    } finally {
      setFixingTrackId(null);
    }
  };

  const handleFixAllUnhealthy = async () => {
    const unhealthy = diagnostics.filter(
      (d) => d.health === 'warning' || d.health === 'corrupt' || d.health === 'unsupported'
    );

    if (unhealthy.length === 0) {
      notify.info('All Songs Healthy', 'No corrupted or unplayable media formats detected.');
      return;
    }

    setIsFixingAll(true);
    setFixProgress(0);
    let successCount = 0;

    for (let i = 0; i < unhealthy.length; i++) {
      const diag = unhealthy[i];
      const track = tracksRef.current.find((t) => t.id === diag.trackId);
      if (track) {
        try {
          const res = await autoFixTrackAudio(track);
          if (res.success) {
            successCount++;
          }
        } catch {
          // Continue to next track
        }
      }
      setFixProgress(Math.round(((i + 1) / unhealthy.length) * 100));
    }

    setIsFixingAll(false);
    notify.success(
      'Library Auto-Fix Complete',
      `Successfully repaired ${successCount} of ${unhealthy.length} unplayable audio files!`
    );
    await runFullScan();
  };

  // Metrics summary
  const summary = useMemo(() => {
    const total = diagnostics.length;
    const healthy = diagnostics.filter((d) => d.health === 'healthy' || d.repaired).length;
    const warnings = diagnostics.filter((d) => d.health === 'warning' && !d.repaired).length;
    const corrupt = diagnostics.filter((d) => (d.health === 'corrupt' || d.health === 'unsupported') && !d.repaired).length;
    const avgScore = total > 0 ? Math.round(diagnostics.reduce((acc, d) => acc + (d.repaired ? 100 : d.healthScore), 0) / total) : 100;

    return { total, healthy, warnings, corrupt, avgScore };
  }, [diagnostics]);

  const filteredDiagnostics = useMemo(() => {
    if (filter === 'unhealthy') {
      return diagnostics.filter((d) => (d.health !== 'healthy' || d.issues.length > 0) && !d.repaired);
    }
    if (filter === 'repaired') {
      return diagnostics.filter((d) => d.repaired);
    }
    return diagnostics;
  }, [diagnostics, filter]);

  if (!isMediaInspectorOpen) return null;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            actions.closeMediaInspector();
          }
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="relative w-full max-w-4xl max-h-[85vh] flex flex-col bg-slate-900/95 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden text-slate-100"
        >
          {/* Top Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900/80">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400">
                <Activity className="w-6 h-6 animate-pulse" />
              </div>
              <div>
                <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                  Media Health & Inspector Panel
                  <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 font-normal">
                    Auto-Fix Engine v2.0
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Diagnoses ALAC, CAF, corrupt headers, & missing MIME types. Converts unsupported media to clean 100% playable audio.
                </p>
              </div>
            </div>

            <button
              onClick={() => actions.closeMediaInspector()}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Health Metrics & Actions Bar */}
          <div className="p-6 border-b border-slate-800 bg-slate-950/60 grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center gap-3">
              <div className="p-3 rounded-lg bg-blue-500/10 text-blue-400">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-black text-white">{summary.avgScore}%</div>
                <div className="text-xs text-slate-400 font-medium">Library Health Score</div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center gap-3">
              <div className="p-3 rounded-lg bg-emerald-500/10 text-emerald-400">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-black text-emerald-400">{summary.healthy}</div>
                <div className="text-xs text-slate-400 font-medium">Fully Playable</div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center gap-3">
              <div className="p-3 rounded-lg bg-amber-500/10 text-amber-400">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-black text-amber-400">{summary.warnings}</div>
                <div className="text-xs text-slate-400 font-medium">Format Warnings</div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center gap-3">
              <div className="p-3 rounded-lg bg-rose-500/10 text-rose-400">
                <XCircle className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-black text-rose-400">{summary.corrupt}</div>
                <div className="text-xs text-slate-400 font-medium">Unplayable / Corrupt</div>
              </div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-b border-slate-800 bg-slate-900/40">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  filter === 'all'
                    ? 'bg-orange-500 text-white shadow-lg shadow-orange-500/20'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                All Tracks ({summary.total})
              </button>

              <button
                onClick={() => setFilter('unhealthy')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  filter === 'unhealthy'
                    ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/20'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                Needs Repair ({summary.warnings + summary.corrupt})
              </button>

              <button
                onClick={() => setFilter('repaired')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  filter === 'repaired'
                    ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                Repaired
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={runFullScan}
                disabled={isScanning || isFixingAll}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-all disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
                Scan Health
              </button>

              <button
                onClick={handleFixAllUnhealthy}
                disabled={isFixingAll || isScanning || summary.warnings + summary.corrupt === 0}
                className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-bold shadow-lg shadow-orange-500/20 flex items-center gap-1.5 transition-all disabled:opacity-50"
              >
                <Wrench className="w-3.5 h-3.5" />
                Auto-Fix All Unhealthy
              </button>
            </div>
          </div>

          {/* Progress bar if fixing all */}
          {isFixingAll && (
            <div className="px-6 py-2 bg-orange-950/40 border-b border-orange-500/30 flex items-center gap-4">
              <Sparkles className="w-4 h-4 text-orange-400 animate-spin" />
              <div className="flex-1">
                <div className="flex justify-between text-xs text-orange-300 font-medium mb-1">
                  <span>Auto-transcoding unsupported audio streams...</span>
                  <span>{fixProgress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-300"
                    style={{ width: `${fixProgress}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Diagnostics List */}
          <div className="flex-1 overflow-y-auto p-6 space-y-3">
            {isScanning ? (
              <div className="flex flex-col items-center justify-center py-16 text-center text-slate-400">
                <RefreshCw className="w-8 h-8 text-orange-400 animate-spin mb-3" />
                <p className="text-sm font-semibold text-slate-200">Analyzing Media Container Headers & Codecs...</p>
                <p className="text-xs text-slate-500 mt-1">Checking ALAC, CAF, FLAC, WAV, & MIME type integrity</p>
              </div>
            ) : filteredDiagnostics.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center text-slate-400">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mb-3" />
                <p className="text-base font-bold text-white">No Format Issues Found</p>
                <p className="text-xs text-slate-400 max-w-md mt-1">
                  {tracks.length === 0
                    ? 'No songs in library yet. Add your music tracks to inspect their formats.'
                    : 'All audio tracks in this filter are healthy and fully playable on Web & Desktop engines.'}
                </p>
              </div>
            ) : (
              filteredDiagnostics.map((diag) => {
                const isFixing = fixingTrackId === diag.trackId;
                const trackObj = tracks.find((t) => t.id === diag.trackId);

                return (
                  <div
                    key={diag.trackId}
                    className={`p-4 rounded-xl border transition-all ${
                      diag.repaired
                        ? 'bg-emerald-950/20 border-emerald-500/30'
                        : diag.health === 'healthy'
                        ? 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                        : diag.health === 'warning'
                        ? 'bg-amber-950/20 border-amber-500/30'
                        : 'bg-rose-950/20 border-rose-500/30'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      {/* Track Info */}
                      <div className="flex items-center gap-3.5 min-w-[240px] flex-1">
                        <div
                          className={`p-3 rounded-xl border font-bold text-xs flex items-center justify-center ${
                            diag.repaired || diag.health === 'healthy'
                              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                              : diag.health === 'warning'
                              ? 'bg-amber-500/10 border-amber-500/20 text-amber-400'
                              : 'bg-rose-500/10 border-rose-500/20 text-rose-400'
                          }`}
                        >
                          <FileAudio className="w-5 h-5" />
                        </div>

                        <div>
                          <div className="text-sm font-bold text-white flex items-center gap-2">
                            {diag.title}
                            {diag.repaired && (
                              <span className="text-2xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30">
                                Repaired (WAV PCM)
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-400">
                            {diag.artist} • <span className="text-slate-300 font-semibold">{diag.codec}</span> ({diag.container})
                          </div>
                        </div>
                      </div>

                      {/* Specs */}
                      <div className="flex items-center gap-4 text-xs">
                        <div className="text-right hidden sm:block">
                          <div className="text-slate-300 font-medium">{diag.mimeType}</div>
                          <div className="text-slate-500">{diag.fileSizeMb > 0 ? `${diag.fileSizeMb} MB` : 'Stream Source'}</div>
                        </div>

                        {/* Status Badge */}
                        <div
                          className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                            diag.repaired || diag.health === 'healthy'
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : diag.health === 'warning'
                              ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                              : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                          }`}
                        >
                          {diag.repaired || diag.health === 'healthy' ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              100% Playable
                            </>
                          ) : diag.health === 'warning' ? (
                            <>
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Format Warning
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3.5 h-3.5" />
                              Unplayable
                            </>
                          )}
                        </div>

                        {/* Action Buttons */}
                        <div className="flex items-center gap-2">
                          {trackObj && (
                            <button
                              onClick={() => actions.playTrack(trackObj)}
                              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                              title="Test Play Track"
                            >
                              <Play className="w-4 h-4 fill-current" />
                            </button>
                          )}

                          {diag.health !== 'healthy' && !diag.repaired && (
                            <button
                              onClick={() => handleFixSingleTrack(diag)}
                              disabled={isFixing}
                              className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-md shadow-orange-500/20 disabled:opacity-50"
                            >
                              {isFixing ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Wrench className="w-3.5 h-3.5" />
                              )}
                              Auto-Fix
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Detailed Issue Breakdown */}
                    {diag.issues.length > 0 && !diag.repaired && (
                      <div className="mt-3 pt-3 border-t border-slate-800/80 text-xs text-amber-300/90 space-y-1">
                        {diag.issues.map((iss) => (
                          <div key={`${diag.trackId}-issue-${iss}`} className="flex items-center gap-1.5">
                            <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>{iss}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Modal Footer */}
          <div className="px-6 py-4 border-t border-slate-800 bg-slate-900/80 flex items-center justify-between text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-orange-400" />
              <span>Transcoder converts unsupported ALAC/CAF files into standardized 320kbps MP3 or 16-bit WAV Blobs.</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  actions.closeMediaInspector();
                  actions.setActiveTab('settings');
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition-colors flex items-center gap-1.5"
                title="View Full Diagnostics Logs in Settings"
              >
                <Terminal className="w-3.5 h-3.5 text-orange-400" />
                Playback Logs
              </button>
              <button
                onClick={() => actions.closeMediaInspector()}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold transition-colors"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
