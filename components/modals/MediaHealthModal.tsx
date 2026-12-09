'use client';

/*
 * Render the Media Health Modal interface in the dialogs area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/store/playerStore.ts`, `components/ui/index.ts`.
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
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
  Play,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Dialog, Spinner, Button, IconButton, SegmentedControl } from '@/components/ui';
import {
  diagnoseTrackHealth,
  autoFixTrackAudio,
  MediaHealthDiagnostic,
} from '@/lib/audio/mediaInspector';
import { chooseReplacementAudio } from '@/lib/audio/relinkLocalAudio';
import { notify } from '@/lib/toast';
import { Track } from '@/types/audio';
import { isTauri } from '@/lib/native/desktopBridge';
import { DiagnosticsLogsSection } from '@/components/settings/DiagnosticsLogsSection';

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
  const [showLogs, setShowLogs] = useState(false);
  const [confirmBatchConversion, setConfirmBatchConversion] = useState(false);
  const cancelFixRef = useRef(false);
  const operationBusyRef = useRef(false);
  const scanGenerationRef = useRef(0);
  const sessionRef = useRef(0);
  const [fixResults, setFixResults] = useState<Record<string, { success: boolean; message: string }>>({});
  const [filter, setFilter] = useState<'all' | 'unhealthy' | 'repaired'>('all');

  const runFullScan = useCallback(async () => {
    if (operationBusyRef.current) return;
    const generation = ++scanGenerationRef.current;
    const currentTracks = [...tracksRef.current];
    setDiagnostics([]);
    if (currentTracks.length === 0) {
      setIsScanning(false);
      return;
    }
    setIsScanning(true);
    const results: MediaHealthDiagnostic[] = [];
    let failed = 0;
    try {
      // Publish each completed batch; a single failed probe must not discard the scan.
      const BATCH = 8;
      for (let i = 0; i < currentTracks.length; i += BATCH) {
        const batch = await Promise.allSettled(
          currentTracks.slice(i, i + BATCH).map((track) => diagnoseTrackHealth(track))
        );
        if (generation !== scanGenerationRef.current) return;
        for (const result of batch) {
          if (result.status === 'fulfilled') results.push(result.value);
          else failed++;
        }
        const libraryIds = new Set(tracksRef.current.map((track) => track.id));
        setDiagnostics(results.filter((result) => libraryIds.has(result.trackId)));
      }
      if (failed) notify.info('Scan partially completed', `${failed} tracks could not be inspected. Completed results are shown.`);
    } finally {
      if (generation === scanGenerationRef.current) setIsScanning(false);
    }
  }, []);

  const invalidateSession = useCallback(() => {
    scanGenerationRef.current++;
    sessionRef.current++;
    cancelFixRef.current = true;
  }, []);

  useEffect(() => {
    if (isMediaInspectorOpen) {
      setShowLogs(false);
      setConfirmBatchConversion(false);
      setFixResults({});
      void runFullScan();
    } else {
      setIsScanning(false);
    }
    return () => {
      // Invalidate in-flight probes and prevent a closed scan/batch from writing into a new session.
      invalidateSession();
    };
  }, [isMediaInspectorOpen, runFullScan, invalidateSession]);

  const isNativeFile = (track: Track) => isTauri() && Boolean(track.filePath);
  const canRepair = (track: Track) => !isNativeFile(track) && track.source !== 'youtube';
  const actionable = (diag: MediaHealthDiagnostic) => Boolean(diag.canAutoFix || diag.canNativeTranscode);
  const actionableCount = diagnostics.filter(actionable).length;
  const canReplace = (diag: MediaHealthDiagnostic) => ['missing', 'tagsOnly', 'truncatedTag', 'empty', 'noAudio'].includes(diag.nativeStatus || '');

  const handleReplace = async (diag: MediaHealthDiagnostic, track: Track) => {
    if (operationBusyRef.current || isScanning || !isNativeFile(track)) return;
    operationBusyRef.current = true;
    setFixingTrackId(track.id);
    const session = sessionRef.current;
    try {
      const replacement = await chooseReplacementAudio(track);
      if (!replacement) return;
      const updated = await diagnoseTrackHealth(replacement);
      if (session === sessionRef.current) setDiagnostics((prev) => prev.map((item) => item.trackId === diag.trackId ? updated : item));
    } catch (error) {
      notify.error('Could not replace file', error instanceof Error ? error.message : String(error));
    } finally {
      operationBusyRef.current = false;
      setFixingTrackId(null);
    }
  };

  const handleFixSingleTrack = async (diag: MediaHealthDiagnostic, nativeTranscode = false) => {
    if (operationBusyRef.current || isScanning) return;
    const track = tracksRef.current.find((t) => t.id === diag.trackId);
    if (!track) return;
    operationBusyRef.current = true;
    const session = sessionRef.current;
    setFixingTrackId(diag.trackId);
    try {
      const result = await autoFixTrackAudio(track, nativeTranscode ? { nativeTranscode: true } : undefined);
      if (session !== sessionRef.current) return;
      setFixResults((prev) => ({ ...prev, [diag.trackId]: { success: result.success, message: result.message } }));
      if (result.success) {
        const updatedDiag = await diagnoseTrackHealth(result.repairedTrack || track);
        if (session !== sessionRef.current) return;
        setDiagnostics((prev) => prev.map((d) => d.trackId === diag.trackId ? updatedDiag : d));
        notify.success(nativeTranscode ? 'Conversion complete' : isNativeFile(track) ? 'Metadata updated' : 'Repair attempted', result.message);
      } else if (result.outcome === 'unchanged') {
        notify.info('No changes made', result.message);
      } else {
        notify.error('Action failed', result.message);
      }
    } catch (err: any) {
      if (session !== sessionRef.current) return;
      const message = err?.message || 'Could not process this track';
      setFixResults((prev) => ({ ...prev, [diag.trackId]: { success: false, message } }));
      notify.error('Action failed', message);
    } finally {
      operationBusyRef.current = false;
      setFixingTrackId(null);
    }
  };

  const handleFixAllUnhealthy = async (allowNativeConversion = false) => {
    if (operationBusyRef.current || isScanning) return;
    const candidates = diagnostics.filter(actionable).flatMap((diag) => {
      const track = tracksRef.current.find((t) => t.id === diag.trackId);
      return track && (canRepair(track) || isNativeFile(track)) ? [{ diag, track }] : [];
    });
    if (!candidates.length) {
      notify.info('No supported repairs', 'Native files can be inspected individually; unsupported sources are skipped.');
      return;
    }
    const nativeConversions = candidates.filter(({ diag, track }) => isNativeFile(track) && diag.health === 'unsupported' && diag.canNativeTranscode);
    if (nativeConversions.length && !allowNativeConversion) {
      setConfirmBatchConversion(true);
      return;
    }
    operationBusyRef.current = true;
    const session = sessionRef.current;
    setConfirmBatchConversion(false);
    setFilter('all');
    cancelFixRef.current = false;
    setIsFixingAll(true);
    setFixProgress(0);
    let completed = 0;
    let failures = 0;
    for (const { diag, track } of candidates) {
      if (cancelFixRef.current || session !== sessionRef.current) break;
      try {
        const nativeTranscode = isNativeFile(track) && diag.health === 'unsupported' && diag.canNativeTranscode;
        const result = await autoFixTrackAudio(track, nativeTranscode ? { nativeTranscode: true } : undefined);
        if (session !== sessionRef.current) break;
        setFixResults((prev) => ({ ...prev, [diag.trackId]: { success: result.success, message: result.message } }));
        if (result.outcome === 'failed') failures++;
        if (result.success) {
          const updated = await diagnoseTrackHealth(result.repairedTrack || track);
          if (session !== sessionRef.current) break;
          setDiagnostics((prev) => prev.map((d) => d.trackId === diag.trackId ? updated : d));
        }
      } catch (err: any) {
        if (session !== sessionRef.current) break;
        failures++;
        setFixResults((prev) => ({ ...prev, [diag.trackId]: { success: false, message: err?.message || 'Could not process this track' } }));
      }
      completed++;
      setFixProgress(Math.round(completed / candidates.length * 100));
    }
    operationBusyRef.current = false;
    setIsFixingAll(false);
    if (session !== sessionRef.current) return;
    notify.info(cancelFixRef.current ? 'Repair cancelled' : 'Repair attempts complete', `${completed} of ${candidates.length} processed; ${failures} failed. See each track for details.`);
  };

  // Metrics summary
  const summary = useMemo(() => {
    const total = diagnostics.length;
    const healthy = diagnostics.filter((d) => d.health === 'healthy').length;
    const warnings = diagnostics.filter((d) => d.health === 'warning').length;
    const corrupt = diagnostics.filter((d) => (d.health === 'corrupt' || d.health === 'unsupported')).length;
    const avgScore = total > 0 ? Math.round(diagnostics.reduce((acc, d) => acc + d.healthScore, 0) / total) : 0;

    return { total, healthy, warnings, corrupt, avgScore };
  }, [diagnostics]);

  const filteredDiagnostics = useMemo(() => {
    if (filter === 'unhealthy') {
      return diagnostics.filter((d) => (d.health !== 'healthy' || d.issues.length > 0));
    }
    if (filter === 'repaired') {
      return diagnostics.filter((d) => fixResults[d.trackId]?.success);
    }
    return diagnostics;
  }, [diagnostics, filter, fixResults]);

  return (
    <Dialog
      isOpen={isMediaInspectorOpen}
      onClose={() => actions.closeMediaInspector()}
      size="2xl"
      showCloseButton={false}
      ariaLabel="Media Health & Inspector Panel"
      contentClassName="flex flex-col overflow-hidden"
      className="max-w-4xl h-[min(85dvh,850px)] p-0 flex flex-col overflow-hidden"
    >
      {showLogs ? (
        <div className="flex flex-col h-full min-h-0">
          <div className="shrink-0 flex justify-between items-center p-4 border-b border-slate-800">
            <h2 className="text-lg font-bold">Playback Logs & Diagnostics</h2>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setShowLogs(false)}>Back to Inspector</Button>
              <IconButton size="sm" variant="ghost" onClick={() => actions.closeMediaInspector()} aria-label="Close diagnostics" icon={<X className="w-5 h-5" />} />
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-4"><DiagnosticsLogsSection /></div>
        </div>
      ) : (
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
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
                    Media inspection
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Inspects audio files and refreshes available metadata. Playback support depends on the installed codecs.
                </p>
              </div>
            </div>

            <IconButton
              size="sm"
              variant="ghost"
              onClick={() => actions.closeMediaInspector()}
              aria-label="Close (Esc)"
              tooltip="Close (Esc)"
              icon={<X className="w-5 h-5" />}
            />
          </div>

          {/* Health Metrics & Actions Bar */}
          <div className="p-3 sm:p-4 shrink-0 border-b border-slate-800 bg-slate-950/60 grid grid-cols-2 md:grid-cols-4 gap-2">
            <div className="p-2 sm:p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center gap-2">
              <div className="hidden sm:block p-2 rounded-lg bg-blue-500/10 text-blue-400">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-black text-white">{summary.total ? `${summary.avgScore}%` : '—'}</div>
                <div className="text-xs text-slate-400 font-medium">Library Health Score</div>
              </div>
            </div>

            <div className="p-2 sm:p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center gap-2">
              <div className="hidden sm:block p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-black text-emerald-400">{summary.healthy}</div>
                <div className="text-xs text-slate-400 font-medium">No Issues Detected</div>
              </div>
            </div>

            <div className="p-2 sm:p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center gap-2">
              <div className="hidden sm:block p-2 rounded-lg bg-amber-500/10 text-amber-400">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-black text-amber-400">{summary.warnings}</div>
                <div className="text-xs text-slate-400 font-medium">Format Warnings</div>
              </div>
            </div>

            <div className="p-2 sm:p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center gap-2">
              <div className="hidden sm:block p-2 rounded-lg bg-rose-500/10 text-rose-400">
                <XCircle className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-black text-rose-400">{summary.corrupt}</div>
                <div className="text-xs text-slate-400 font-medium">Corrupt / Unsupported</div>
              </div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-b border-slate-800 bg-slate-900/40">
            <SegmentedControl
              size="sm"
              aria-label="Diagnostics Filter"
              value={filter}
              onChange={(val) => setFilter(val)}
              options={[
                { value: 'all', label: `All Tracks (${summary.total})` },
                { value: 'unhealthy', label: `Issues (${summary.warnings + summary.corrupt})` },
                { value: 'repaired', label: 'Processed' },
              ]}
            />

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={runFullScan}
                disabled={isScanning || isFixingAll || Boolean(fixingTrackId)}
                isLoading={isScanning}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
              >
                Scan Health
              </Button>

              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => handleFixAllUnhealthy()}
                disabled={isFixingAll || isScanning || Boolean(fixingTrackId) || actionableCount === 0}
                isLoading={isFixingAll}
                leftIcon={<Wrench className="w-3.5 h-3.5" />}
              >
                Fix Available ({actionableCount})
              </Button>
            </div>
          </div>

          {confirmBatchConversion && (
            <div role="alert" className="shrink-0 px-4 py-3 bg-amber-950/50 border-b border-amber-500/30 text-sm text-amber-100 space-y-2">
              <p>Unsupported native files will be converted to new FLAC files. Originals are kept, and the new files use additional disk space. Other native files will receive metadata refreshes.</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="primary" onClick={() => handleFixAllUnhealthy(true)}>Convert and fix all</Button>
                <Button size="sm" variant="secondary" onClick={() => setConfirmBatchConversion(false)}>Cancel</Button>
              </div>
            </div>
          )}

          {/* Progress bar if fixing all */}
          {isFixingAll && (
            <div className="px-6 py-2 bg-orange-950/40 border-b border-orange-500/30 flex items-center gap-4">
              <Sparkles className="w-4 h-4 text-orange-400 animate-spin" />
              <div className="flex-1">
                <div className="flex justify-between text-xs text-orange-300 font-medium mb-1">
                  <span>Processing files...</span>
                  <span>{fixProgress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-300"
                    style={{ width: `${fixProgress}%` }}
                  />
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => { cancelFixRef.current = true; }}>Cancel after current file</Button>
            </div>
          )}

          {/* Diagnostics List */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-3">
            {isScanning && filteredDiagnostics.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center text-slate-400">
                <Spinner size="lg" className="text-orange-400 mb-3" />
                <p className="text-sm font-semibold text-slate-200">Analyzing Media Container Headers & Codecs...</p>
                <p className="text-xs text-slate-500 mt-1">Checking ALAC, CAF, FLAC, WAV, & MIME type integrity</p>
              </div>
            ) : filteredDiagnostics.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center text-slate-400">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mb-3" />
                <p className="text-base font-bold text-white">No tracks to show</p>
                <p className="text-xs text-slate-400 max-w-md mt-1">
                  {tracks.length === 0
                    ? 'No songs in library yet. Add your music tracks to inspect their formats.'
                    : 'No tracks match this filter. Inspection does not guarantee playback on every engine.'}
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
                      diag.health === 'healthy'
                        ? 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                        : diag.health === 'warning'
                        ? 'bg-amber-950/20 border-amber-500/30'
                        : 'bg-rose-950/20 border-rose-500/30'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      {/* Track Info */}
                      <div className="flex min-w-0 basis-64 grow items-center gap-3.5">
                        <div
                          className={`p-3 rounded-xl border font-bold text-xs flex items-center justify-center ${
                            diag.health === 'healthy'
                              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                              : diag.health === 'warning'
                              ? 'bg-amber-500/10 border-amber-500/20 text-amber-400'
                              : 'bg-rose-500/10 border-rose-500/20 text-rose-400'
                          }`}
                        >
                          <FileAudio className="w-5 h-5" />
                        </div>

                        <div>
                          <div className="text-sm font-bold text-white break-words">
                            {diag.title}

                          </div>
                          <div className="text-xs text-slate-400">
                            {diag.artist} • <span className="text-slate-300 font-semibold">{diag.codec}</span> ({diag.container})
                          </div>
                        </div>
                      </div>

                      {/* Specs */}
                      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3 text-xs">
                        <div className="text-right hidden sm:block">
                          <div className="text-slate-300 font-medium">{diag.mimeType}</div>
                          <div className="text-slate-500">{diag.fileSizeMb > 0 ? `${diag.fileSizeMb} MB` : diag.nativeStatus ? 'Size unavailable' : 'Stream source'}</div>
                        </div>

                        {/* Status Badge */}
                        <div
                          className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                            diag.health === 'healthy'
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : diag.health === 'warning'
                              ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                              : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                          }`}
                        >
                          {diag.health === 'healthy' ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              No Issues Detected
                            </>
                          ) : diag.health === 'warning' ? (
                            <>
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {diag.statusLabel || 'Needs inspection'}
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3.5 h-3.5" />
                              {diag.statusLabel || (diag.health === 'unsupported' ? 'Unsupported' : 'Needs attention')}
                            </>
                          )}
                        </div>

                        {/* Action Buttons */}
                        <div className="flex flex-wrap items-center gap-2">
                          {trackObj && !canReplace(diag) && diag.nativeStatus !== 'unreadable' && (
                            <IconButton
                              size="sm"
                              variant="secondary"
                              onClick={() => actions.playTrack(trackObj)}
                              aria-label="Test Play Track"
                              tooltip="Test Play Track"
                              icon={<Play className="w-4 h-4 fill-current" />}
                            />
                          )}

                          {trackObj && isNativeFile(trackObj) && canReplace(diag) && (
                            <Button size="sm" variant="primary" onClick={() => handleReplace(diag, trackObj)} disabled={Boolean(fixingTrackId) || isFixingAll || isScanning} isLoading={isFixing}>Choose file</Button>
                          )}
                          {diag.canAutoFix && trackObj && (isNativeFile(trackObj) || canRepair(trackObj)) && (
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              onClick={() => handleFixSingleTrack(diag)}
                              disabled={Boolean(fixingTrackId) || isFixingAll || isScanning}
                              isLoading={isFixing}
                              leftIcon={<Wrench className="w-3.5 h-3.5" />}
                            >
                              {isNativeFile(trackObj) ? 'Refresh Metadata' : 'Try Repair'}
                            </Button>
                          )}
                          {diag.health === 'unsupported' && diag.canNativeTranscode && trackObj && isNativeFile(trackObj) && (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              title="Creates a separate FLAC, keeps the original, and uses additional disk space."
                              onClick={() => handleFixSingleTrack(diag, true)}
                              disabled={Boolean(fixingTrackId) || isFixingAll || isScanning}
                            >
                              Convert to FLAC
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Detailed Issue Breakdown */}
                    {fixResults[diag.trackId] && (
                      <p className={`mt-3 text-xs ${fixResults[diag.trackId].success ? 'text-slate-300' : 'text-rose-300'}`} role="status">{fixResults[diag.trackId].message}</p>
                    )}
                    {diag.issues.length > 0 && (
                      <p className="mt-3 text-xs text-amber-300/90">{diag.issues[0]}</p>
                    )}
                    {(diag.technicalDetails || diag.issues.length > 1) && (
                      <details className="mt-2 text-xs text-slate-400">
                        <summary className="cursor-pointer">Technical details</summary>
                        <pre className="mt-2 whitespace-pre-wrap break-all">{[...diag.issues.slice(1), diag.technicalDetails].filter(Boolean).join('\n')}</pre>
                      </details>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Modal Footer */}
          <div className="shrink-0 px-4 py-3 border-t border-slate-800 bg-slate-900/80 flex flex-wrap gap-2 items-center justify-between text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-orange-400" />
              <span>Inspection and repair results depend on the available file and codecs.</span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={Boolean(fixingTrackId) || isFixingAll || isScanning}
                onClick={() => {
                  setShowLogs(true);
                }}
                leftIcon={<Terminal className="w-3.5 h-3.5 text-orange-400" />}
              >
                Playback Logs
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => actions.closeMediaInspector()}
              >
                Close Inspector
              </Button>
            </div>
          </div>
      </div>
      )}
    </Dialog>
  );
}
