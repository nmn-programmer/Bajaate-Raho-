'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import {
  executeParallelShardedPlaylist,
  ShardWorkerStatus,
  ShardedPlaylistGenerationResult,
} from '@/lib/ai/shardedPlaylistGenerator';
import { Track } from '@/types/audio';
import { notify } from '@/lib/toast';
import {
  Sparkles,
  Search,
  Zap,
  CheckCircle2,
  AlertCircle,
  Clock,
  Play,
  ListPlus,
  ArrowRight,
  RefreshCw,
  Sliders,
  Check,
  Music,
  Layers,
  Terminal,
  ChevronDown,
  ChevronUp,
  Cpu,
} from 'lucide-react';

const ROTATING_PLACEHOLDERS = [
  'Upbeat synth tracks for a midnight highway drive',
  'Melancholic minor-key acoustics for a rainy day study session',
  'Energetic 140+ BPM workout anthems for peak endurance',
  'Soulful Bollywood retro fusion for twilight relaxation',
  'Chill lo-fi study beats with mellow jazz chords',
  'High-intensity electronic drops with heavy sub-bass',
  'Nostalgic 80s indie pop guitar tracks with sunny vibes',
];

const PRESET_VIBE_CHIPS = [
  { label: '🌃 Midnight Highway', prompt: 'Atmospheric electronic & synthwave for a late-night highway drive' },
  { label: '🌧️ Rainy Acoustic', prompt: 'Melancholic acoustic guitar and piano chords for a quiet rainy afternoon' },
  { label: '⚡ Peak Workout', prompt: 'High-BPM energetic anthems with driving percussion for gym training' },
  { label: '☕ Chill Focus', prompt: 'Relaxed low-energy instrumental beats for deep work and coding' },
  { label: '🌅 Sunset Melodies', prompt: 'Warm soulful vocal melodies with breezy acoustic arrangements' },
];

export function ParallelShardedPlaylistGenerator({
  onPlaylistCreated,
  compact = false,
}: {
  onPlaylistCreated?: (playlistId: string) => void;
  compact?: boolean;
}) {
  const [{ tracks, apiKeyConfig, currentTrack, isPlaying }, actions] = usePlayerStore((s) => ({
    tracks: s.tracks,
    apiKeyConfig: s.apiKeyConfig,
    currentTrack: s.currentTrack,
    isPlaying: s.isPlaying,
  }));

  const [prompt, setPrompt] = useState('');
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [workers, setWorkers] = useState<ShardWorkerStatus[]>([]);
  const [liveLogs, setLiveLogs] = useState<string[]>([]);
  const [showLogs, setShowLogs] = useState(false);
  const [result, setResult] = useState<ShardedPlaylistGenerationResult | null>(null);

  // Review states
  const [customTitle, setCustomTitle] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [selectedTrackIds, setSelectedTrackIds] = useState<Set<string>>(new Set());
  const [isSaving, setIsSaving] = useState(false);

  // Rotate search placeholder
  useEffect(() => {
    if (isGenerating) return;
    const interval = setInterval(() => {
      setPlaceholderIndex((prev) => (prev + 1) % ROTATING_PLACEHOLDERS.length);
    }, 4500);
    return () => clearInterval(interval);
  }, [isGenerating]);

  // Compute available healthy keys count
  const activeKeysCount = useMemo(() => {
    let count = 0;
    if (apiKeyConfig.primaryKey && apiKeyConfig.primaryKey.trim().length > 5 && apiKeyConfig.primaryKeyStatus !== 'invalid') {
      count++;
    }
    if (apiKeyConfig.fallbackKeys) {
      count += apiKeyConfig.fallbackKeys.filter(
        (k) => k.key && k.key.trim().length > 5 && k.status !== 'invalid'
      ).length;
    }
    return count > 0 ? count : 1; // At least 1 (server default key)
  }, [apiKeyConfig]);

  const handleStartGeneration = async (promptToUse?: string) => {
    const activePrompt = promptToUse || prompt;
    if (!activePrompt.trim()) {
      notify.warning('Prompt Required', 'Please enter a description or mood for your playlist.');
      return;
    }

    if (!tracks || tracks.length === 0) {
      notify.error('Library Empty', 'Please import songs into your library before generating playlists.');
      return;
    }

    setIsGenerating(true);
    setResult(null);
    setWorkers([]);
    setLiveLogs([]);

    try {
      const genResult = await executeParallelShardedPlaylist(
        activePrompt,
        tracks,
        apiKeyConfig,
        (updatedWorkers, newLog) => {
          setWorkers([...updatedWorkers]);
          if (newLog) {
            setLiveLogs((prev) => [...prev, newLog]);
          }
        }
      );

      setResult(genResult);
      setCustomTitle(genResult.playlistTitle);
      setCustomDesc(genResult.description);
      setSelectedTrackIds(new Set(genResult.matchedTracks.map((m) => m.track.id)));
      notify.success(
        'Map-Reduce Generation Complete',
        `Found ${genResult.totalMatched} matching songs across ${genResult.workerCount} parallel shards.`
      );
    } catch (err: any) {
      notify.error('Generation Failed', err.message || 'Error occurred while running parallel workers.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleToggleTrack = (id: string) => {
    setSelectedTrackIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = (select: boolean) => {
    if (!result) return;
    if (select) {
      setSelectedTrackIds(new Set(result.matchedTracks.map((m) => m.track.id)));
    } else {
      setSelectedTrackIds(new Set());
    }
  };

  const handleCreatePlaylist = async () => {
    if (!result) return;
    const finalTrackIds = Array.from(selectedTrackIds);
    if (finalTrackIds.length === 0) {
      notify.warning('No Tracks Selected', 'Please select at least one song for the playlist.');
      return;
    }

    setIsSaving(true);
    try {
      const newPl = await actions.createPlaylist(
        customTitle.trim() || result.playlistTitle,
        customDesc.trim() || result.description,
        finalTrackIds,
        {
          isSmart: true,
          smartPrompt: prompt,
        }
      );

      notify.success('Playlist Saved!', `"${newPl.name}" added to your playlists library.`);
      if (onPlaylistCreated) {
        onPlaylistCreated(newPl.id);
      }
    } catch (err: any) {
      notify.error('Save Failed', err.message || 'Could not save playlist.');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePlayNow = () => {
    if (!result) return;
    const finalTracks = result.matchedTracks
      .map((m) => m.track)
      .filter((t) => selectedTrackIds.has(t.id));

    if (finalTracks.length === 0) {
      notify.warning('No Tracks Selected', 'Select at least one track to play.');
      return;
    }

    actions.playTrack(finalTracks[0], finalTracks);
    notify.info('Playing Playlist', `Now playing "${customTitle || result.playlistTitle}"`);
  };

  const handleReset = () => {
    setResult(null);
    setWorkers([]);
    setLiveLogs([]);
    setPrompt('');
  };

  return (
    <div className="w-full space-y-6">
      {/* 1. Header & Architecture Badge */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-indigo-500/10 border border-emerald-500/20 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Layers className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              Distributed Parallel Sharded Auto-Playlist
              <span className="px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Map-Reduce
              </span>
            </h3>
            <p className="text-xs text-zinc-400">
              Shards your {tracks.length} library songs across multiple concurrent Gemini workers to prevent 429 rate-limits and accelerate curation.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs font-mono text-emerald-300">
            <Cpu className="w-3.5 h-3.5 text-emerald-400" />
            <span>{activeKeysCount} Worker{activeKeysCount > 1 ? 's' : ''} Ready</span>
          </div>
          <button
            onClick={() => actions.setActiveTab('keys')}
            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-300 hover:text-white transition flex items-center gap-1.5"
            title="Configure additional Gemini Fallback API Keys for higher parallel fan-out"
          >
            <Sliders className="w-3.5 h-3.5 text-zinc-400" />
            <span className="hidden sm:inline">Manage Keys</span>
          </button>
        </div>
      </div>

      {/* 2. Intelligent Search Box */}
      <div className="space-y-3">
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-zinc-400">
            <Sparkles className={`w-5 h-5 ${isGenerating ? 'text-emerald-400 animate-spin' : 'text-zinc-500'}`} />
          </div>
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !isGenerating) handleStartGeneration();
            }}
            disabled={isGenerating}
            placeholder={ROTATING_PLACEHOLDERS[placeholderIndex]}
            className="w-full pl-11 pr-32 py-3.5 rounded-xl bg-zinc-900/80 border border-white/10 text-white placeholder-zinc-500 text-sm md:text-base focus:outline-none focus:border-emerald-500/60 focus:ring-2 focus:ring-emerald-500/20 transition backdrop-blur-sm shadow-inner"
          />
          <div className="absolute inset-y-0 right-2 flex items-center gap-1.5">
            {prompt && !isGenerating && (
              <button
                onClick={() => setPrompt('')}
                className="px-2 py-1 text-xs text-zinc-400 hover:text-white"
              >
                Clear
              </button>
            )}
            <button
              onClick={() => handleStartGeneration()}
              disabled={isGenerating || !prompt.trim()}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:hover:bg-emerald-600 text-white font-medium text-xs md:text-sm flex items-center gap-2 shadow-lg shadow-emerald-900/20 transition active:scale-95"
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Sharding...</span>
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5" />
                  <span>Generate</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Preset Vibe Chips */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">Quick Vibes:</span>
          {PRESET_VIBE_CHIPS.map((chip) => (
            <button
              key={chip.label}
              onClick={() => {
                setPrompt(chip.prompt);
                handleStartGeneration(chip.prompt);
              }}
              disabled={isGenerating}
              className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-emerald-500/10 border border-white/10 hover:border-emerald-500/30 text-xs text-zinc-300 hover:text-emerald-300 transition active:scale-95"
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Parallel Worker Progress Grid (Map-Reduce Flow) */}
      {(isGenerating || workers.length > 0) && (
        <div className="rounded-xl bg-zinc-950/80 border border-white/10 p-5 space-y-4 backdrop-blur-md shadow-2xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-2.5 w-2.5 relative">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${isGenerating ? 'bg-emerald-400 opacity-75' : 'bg-transparent'}`} />
                <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${isGenerating ? 'bg-emerald-500' : 'bg-zinc-500'}`} />
              </span>
              <h4 className="text-sm font-semibold text-white">
                Engine Sharded into {workers.length} Parallel Worker{workers.length > 1 ? 's' : ''}
              </h4>
              <span className="text-xs text-zinc-400 font-mono">
                ({tracks.length} songs partitioned)
              </span>
            </div>

            <button
              onClick={() => setShowLogs(!showLogs)}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono text-zinc-400 hover:text-white rounded bg-white/5 hover:bg-white/10 transition"
            >
              <Terminal className="w-3 h-3 text-emerald-400" />
              <span>Map-Reduce Logs</span>
              {showLogs ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>

          {/* Workers Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {workers.map((w) => {
              const isDone = w.status === 'completed';
              const isRetrying = w.status === 'retrying';
              const isRunning = w.status === 'analyzing';

              return (
                <div
                  key={w.shardIndex}
                  className={`p-3.5 rounded-lg border transition-all ${
                    isDone
                      ? 'bg-emerald-950/20 border-emerald-500/30'
                      : isRetrying
                      ? 'bg-amber-950/20 border-amber-500/40'
                      : 'bg-zinc-900/60 border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white">{w.workerName}</span>
                      <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-white/10 text-zinc-300">
                        {w.keyLabel}
                      </span>
                    </div>

                    {/* Status Pill */}
                    {isRunning && (
                      <span className="flex items-center gap-1 text-[11px] text-amber-400 font-medium">
                        <RefreshCw className="w-3 h-3 animate-spin" />
                        Analyzing...
                      </span>
                    )}
                    {isRetrying && (
                      <span className="flex items-center gap-1 text-[11px] text-amber-300 font-medium">
                        <AlertCircle className="w-3 h-3" />
                        Retrying Failover
                      </span>
                    )}
                    {isDone && (
                      <span className="flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                        <CheckCircle2 className="w-3 h-3" />
                        Completed
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs text-zinc-400 mb-2 font-mono">
                    <span>
                      Tracks {w.trackStartIndex}–{w.trackEndIndex} ({w.trackCount} songs)
                    </span>
                    <span className="text-zinc-500">{w.keyMasked}</span>
                  </div>

                  {/* Progress / Outcome Bar */}
                  <div className="w-full bg-black/40 h-1.5 rounded-full overflow-hidden mb-2">
                    <div
                      className={`h-full transition-all duration-500 ${
                        isDone
                          ? 'bg-emerald-500 w-full'
                          : isRetrying
                          ? 'bg-amber-500 w-3/4 animate-pulse'
                          : 'bg-emerald-400/70 w-1/2 animate-pulse'
                      }`}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-emerald-400">
                      {isDone ? `${w.matchesCount} matches found` : 'Scanning acoustic features...'}
                    </span>
                    {w.elapsedMs > 0 && (
                      <span className="text-zinc-500 font-mono">{w.elapsedMs}ms</span>
                    )}
                  </div>

                  {w.failoverKeyUsed && (
                    <div className="mt-1.5 text-[10px] text-amber-300/80 font-mono">
                      Failover active: {w.failoverKeyUsed}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Collapsible Terminal Log */}
          {showLogs && liveLogs.length > 0 && (
            <div className="p-3 rounded-lg bg-black/80 border border-white/5 font-mono text-[11px] text-zinc-300 max-h-48 overflow-y-auto space-y-1">
              {liveLogs.map((log, i) => (
                <div key={i} className="leading-relaxed">
                  <span className="text-emerald-400">❯</span> {log}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Playlist Merging & Review Interface */}
      {result && (
        <div className="rounded-xl bg-zinc-900/90 border border-emerald-500/30 p-5 space-y-5 shadow-2xl backdrop-blur-md">
          {/* Top Banner / Metrics */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <h4 className="text-lg font-bold text-white">Curated Playlist Review</h4>
              </div>
              <p className="text-xs text-zinc-400">
                Generated in {(result.durationMs / 1000).toFixed(1)}s across {result.workerCount} parallel shards.
                Review and customize before saving.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handlePlayNow}
                disabled={selectedTrackIds.size === 0}
                className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white font-medium text-xs flex items-center gap-1.5 transition active:scale-95"
              >
                <Play className="w-3.5 h-3.5 text-emerald-400 fill-emerald-400" />
                <span>Play Now</span>
              </button>
              <button
                onClick={handleCreatePlaylist}
                disabled={isSaving || selectedTrackIds.size === 0}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs flex items-center gap-2 shadow-lg shadow-emerald-900/30 transition active:scale-95"
              >
                {isSaving ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <ListPlus className="w-4 h-4" />
                    <span>Save Playlist ({selectedTrackIds.size})</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Editable Metadata */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                Playlist Title
              </label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-white text-sm font-semibold focus:outline-none focus:border-emerald-500 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                Description / Curation Notes
              </label>
              <input
                type="text"
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-white text-xs focus:outline-none focus:border-emerald-500 transition"
              />
            </div>
          </div>

          {/* Selection Actions & Count */}
          <div className="flex items-center justify-between text-xs text-zinc-400 pt-2">
            <span>
              {selectedTrackIds.size} of {result.matchedTracks.length} tracks selected
            </span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => handleSelectAll(true)}
                className="text-emerald-400 hover:underline"
              >
                Select All
              </button>
              <span>•</span>
              <button
                onClick={() => handleSelectAll(false)}
                className="text-zinc-400 hover:underline"
              >
                Deselect All
              </button>
            </div>
          </div>

          {/* Matched Tracks List with Justification Reasons */}
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {result.matchedTracks.map(({ track, reasonForMatch }) => {
              const isSelected = selectedTrackIds.has(track.id);
              const isCurrentPlaying = currentTrack?.id === track.id && isPlaying;

              return (
                <div
                  key={track.id}
                  className={`flex items-center gap-3 p-2.5 rounded-lg border transition-all ${
                    isSelected
                      ? 'bg-white/5 border-white/10 hover:border-emerald-500/40'
                      : 'bg-black/20 border-white/5 opacity-60'
                  }`}
                >
                  {/* Select Checkbox */}
                  <button
                    onClick={() => handleToggleTrack(track.id)}
                    className={`w-5 h-5 rounded flex items-center justify-center border transition ${
                      isSelected
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'border-white/20 bg-black/40'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5" />}
                  </button>

                  {/* Artwork / Play Preview */}
                  <div
                    onClick={() => actions.playTrack(track)}
                    className="relative w-10 h-10 rounded-md overflow-hidden bg-zinc-800 shrink-0 cursor-pointer group"
                  >
                    <img
                      src={track.coverArt || '/default-album.png'}
                      alt={track.title}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                      <Play className="w-4 h-4 text-white fill-white" />
                    </div>
                  </div>

                  {/* Track Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-semibold truncate ${isCurrentPlaying ? 'text-emerald-400' : 'text-white'}`}>
                        {track.title}
                      </span>
                      {track.genre && (
                        <span className="px-1.5 py-0.2 text-[9px] rounded bg-white/10 text-zinc-300 shrink-0">
                          {track.genre}
                        </span>
                      )}
                      {track.bpm && (
                        <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                          {track.bpm} BPM
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {track.artist}
                    </div>

                    {/* AI Semantic Match Justification */}
                    <div className="text-[11px] text-emerald-400/90 italic truncate mt-0.5 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 shrink-0 text-emerald-400" />
                      <span>{reasonForMatch}</span>
                    </div>
                  </div>

                  {/* Track Duration */}
                  <div className="text-xs text-zinc-500 font-mono shrink-0">
                    {Math.floor(track.duration / 60)}:
                    {Math.floor(track.duration % 60)
                      .toString()
                      .padStart(2, '0')}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Action Footer */}
          <div className="flex items-center justify-between pt-3 border-t border-white/10">
            <button
              onClick={handleReset}
              className="text-xs text-zinc-400 hover:text-white transition"
            >
              Start New Query
            </button>
            <div className="flex items-center gap-2">
              <button
                onClick={handlePlayNow}
                disabled={selectedTrackIds.size === 0}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200 text-xs transition"
              >
                Play Selection
              </button>
              <button
                onClick={handleCreatePlaylist}
                disabled={isSaving || selectedTrackIds.size === 0}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow transition"
              >
                Create Playlist ({selectedTrackIds.size})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
