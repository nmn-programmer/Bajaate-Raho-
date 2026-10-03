'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Track, Playlist, ThinkingPreference } from '@/types/audio';
import { notify } from '@/lib/toast';
import {
  generatePlaylist,
  PlaylistEngineResult,
  PlaylistItem,
} from '@/lib/ai/playlist/engine';
import { buildCatalog, CompactCatalog } from '@/lib/ai/playlist/catalog';
import { basicKeywordMatch } from '@/lib/ai/playlist/basic';
import { PlaylistEngineError, mapToPlaylistError } from '@/lib/ai/playlist/errors';
import { AiKeyRequiredCard } from '@/components/ai/AiKeyRequiredCard';
import { ModelPickerModal } from '@/components/ai/model-picker';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { animIndex } from '@/lib/motion/stagger';
import {
  Sparkles,
  Play,
  BookmarkPlus,
  Sliders,
  ChevronDown,
  ChevronUp,
  Pin,
  PinOff,
  GripVertical,
  Check,
  RefreshCw,
  X,
  AlertCircle,
  Clock,
  Zap,
  Music2,
  Info,
  Wand2,
  ListMusic,
  CheckCircle2,
  KeyRound,
  RotateCcw,
} from 'lucide-react';

interface PlaylistStudioProps {
  onPlaylistCreated?: (playlist: Playlist) => void;
  compact?: boolean;
}

const PRESET_CHIPS = [
  'Rainy day acoustic & chai vibes',
  'High-octane gym workout beats',
  'Late night lo-fi coding flow',
  '90s Bollywood nostalgic road trip',
  'Dreamy ambient sleep & meditation',
];

interface SortableTrackRowProps {
  item: PlaylistItem;
  track: Track;
  isPinned: boolean;
  isSelected: boolean;
  onTogglePin: (trackId: string) => void;
  onToggleSelect: (trackId: string) => void;
  onPlaySingle: (track: Track) => void;
}

function SortableTrackRow({
  item,
  track,
  isPinned,
  isSelected,
  onTogglePin,
  onToggleSelect,
  onPlaySingle,
}: SortableTrackRowProps) {
  const [expandedReason, setExpandedReason] = useState(false);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.trackId,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 20 : 1,
  };

  const scoreBadgeColor =
    item.score >= 9
      ? 'bg-gradient-to-r from-emerald-500/20 via-teal-500/20 to-emerald-500/10 text-emerald-300 border-emerald-400/50 shadow-sm shadow-emerald-500/20'
      : item.score >= 7
      ? 'bg-gradient-to-r from-cyan-500/20 via-blue-500/20 to-indigo-500/10 text-cyan-300 border-cyan-400/50 shadow-sm shadow-cyan-500/20'
      : item.score >= 5
      ? 'bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-yellow-500/10 text-amber-300 border-amber-400/50 shadow-sm shadow-amber-500/20'
      : 'bg-gradient-to-r from-rose-500/20 to-pink-500/20 text-rose-300 border-rose-400/50 shadow-sm shadow-rose-500/20';

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative flex items-center gap-3 p-3 sm:p-3.5 rounded-2xl border transition-all duration-200 ${
        isSelected
          ? 'bg-gradient-to-r from-card/95 via-card/85 to-card/95 border-border/80 shadow-md shadow-black/20 hover:border-primary/50'
          : 'bg-card/40 border-transparent opacity-60 hover:opacity-85'
      } ${isPinned ? 'ring-1.5 ring-primary/60 border-primary/50 bg-primary/5' : ''}`}
    >
      {/* Drag handle */}
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="touch-none p-1.5 text-muted-foreground/50 hover:text-foreground cursor-grab active:cursor-grabbing rounded-lg hover:bg-muted/50 transition-colors"
        title="Drag to reorder"
      >
        <GripVertical className="w-4 h-4" />
      </button>

      {/* Select Checkbox */}
      <input
        type="checkbox"
        checked={isSelected}
        onChange={() => onToggleSelect(item.trackId)}
        className="w-4 h-4 rounded border-border accent-primary cursor-pointer transition-transform active:scale-90"
      />

      {/* Artwork */}
      <div
        onClick={() => onPlaySingle(track)}
        className="relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl overflow-hidden bg-muted flex-shrink-0 cursor-pointer shadow-md shadow-black/30 group/art ring-1 ring-white/10"
      >
        {track.coverArt ? (
          <img src={track.coverArt} alt="" className="w-full h-full object-cover group-hover/art:scale-105 transition-transform duration-300" />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-indigo-900/60 via-purple-900/40 to-slate-950 text-muted-foreground">
            <Music2 className="w-5 h-5 text-indigo-300/80" />
          </div>
        )}
        <div className="absolute inset-0 bg-black/50 backdrop-blur-[1px] opacity-0 group-hover/art:opacity-100 flex items-center justify-center transition-opacity duration-200">
          <Play className="w-4 h-4 text-white fill-white drop-shadow" />
        </div>
      </div>

      {/* Track info & reason */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-sm text-foreground truncate">{track.title}</span>
          {isPinned && (
            <span className="px-2 py-0.5 text-2xs font-bold uppercase tracking-wider rounded-md bg-gradient-to-r from-primary/30 to-purple-500/20 text-primary border border-primary/40 flex items-center gap-1 shadow-sm">
              <Pin className="w-2.5 h-2.5 fill-primary" /> Pinned
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground truncate font-medium">{track.artist}</p>

        {/* AI match reason */}
        {item.reason && (
          <p
            onClick={() => setExpandedReason(!expandedReason)}
            className={`mt-1 text-[11px] text-muted-foreground/90 cursor-pointer hover:text-foreground transition-colors ${
              expandedReason ? '' : 'line-clamp-1'
            }`}
            title="Click to expand full reasoning"
          >
            <span className="font-bold text-primary mr-1">✦</span>
            {item.reason}
          </p>
        )}
      </div>

      {/* Score Badge with Glow */}
      <div
        className={`px-2.5 py-1 rounded-xl border text-xs font-black font-mono flex items-center gap-1 backdrop-blur-sm ${scoreBadgeColor}`}
        title={`Match confidence: ${item.score}/10`}
      >
        <span>{item.score}</span>
        <span className="text-2xs opacity-70 font-medium">/10</span>
      </div>

      {/* Pin button */}
      <button
        type="button"
        onClick={() => onTogglePin(item.trackId)}
        className={`p-2 rounded-xl border transition-all ${
          isPinned
            ? 'bg-primary/25 text-primary border-primary/50 shadow-sm shadow-primary/20'
            : 'text-muted-foreground/60 border-transparent hover:text-foreground hover:bg-muted/60'
        }`}
        title={isPinned ? 'Unpin track' : 'Pin track (keep in regenerations)'}
      >
        {isPinned ? <Pin className="w-3.5 h-3.5 fill-primary" /> : <PinOff className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

export function PlaylistStudio({ onPlaylistCreated, compact = false }: PlaylistStudioProps) {
  const [
    { tracks, playlists, apiKeyConfig, aiModelConfig, isAiProcessing },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    playlists: s.playlists,
    apiKeyConfig: s.apiKeyConfig,
    aiModelConfig: s.aiModelConfig,
    isAiProcessing: s.isAiProcessing,
  }));

  // Form State
  const [prompt, setPrompt] = useState('');
  const [isFineTuneOpen, setIsFineTuneOpen] = useState(false);
  const [isModelPickerOpen, setIsModelPickerOpen] = useState(false);
  const [scope, setScope] = useState<'all' | 'favorites' | string>('all');
  const [targetCount, setTargetCount] = useState<'auto' | 15 | 30 | 50 | 100>('auto');
  const [strictness, setStrictness] = useState<'loose' | 'balanced' | 'strict'>('balanced');
  const [order, setOrder] = useState<'flow' | 'ranked'>('flow');
  const [quality, setQuality] = useState<'fast' | 'balanced' | 'max'>('balanced');

  // Generation & Result State
  const [progressStage, setProgressStage] = useState<{
    stage: 'prepare' | 'score' | 'curate';
    done: number;
    total: number;
  } | null>(null);
  const [result, setResult] = useState<PlaylistEngineResult | null>(null);
  const [items, setItems] = useState<PlaylistItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(new Set());
  const [refineFeedback, setRefineFeedback] = useState('');
  const [isRefining, setIsRefining] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [errorState, setErrorState] = useState<PlaylistEngineError | null>(null);
  const [isBasicFallback, setIsBasicFallback] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const trackMap = useMemo(() => new Map<string, Track>(tracks.map((t) => [t.id, t])), [tracks]);

  // Pre-flight catalog stats
  const preflightCatalog = useMemo(() => buildCatalog(tracks, { withDuration: true }), [tracks]);

  // Tracks missing critical metadata
  const missingMetadataTracks = useMemo(
    () => tracks.filter((t) => !t.bpm || t.energy === undefined || !t.mood || t.mood.length === 0),
    [tracks]
  );

  // DnD Sensors
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setItems((prev) => {
        const oldIndex = prev.findIndex((i) => i.trackId === active.id);
        const newIndex = prev.findIndex((i) => i.trackId === over.id);
        return arrayMove(prev, oldIndex, newIndex);
      });
    }
  };

  const handleTogglePin = (trackId: string) => {
    setPinnedIds((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return next;
    });
  };

  const handleToggleSelect = (trackId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return next;
    });
  };

  const handleCancel = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setProgressStage(null);
    notify.info('Generation Cancelled', 'Playlist curation process aborted.');
  };

  const executeGeneration = async (isRefine = false) => {
    if (!prompt.trim()) {
      notify.warn('Prompt Required', 'Please enter a playlist vibe, theme, or mood.');
      return;
    }

    // Determine candidate track pool
    let candidateTracks = tracks;
    if (scope === 'favorites') {
      candidateTracks = tracks.filter((t) => t.isFavorite);
    } else if (scope !== 'all') {
      const targetPl = playlists.find((p) => p.id === scope);
      if (targetPl) {
        const idSet = new Set(targetPl.trackIds);
        candidateTracks = tracks.filter((t) => idSet.has(t.id));
      }
    }

    if (candidateTracks.length === 0) {
      notify.warn('Empty Scope', 'No tracks found in the selected library scope.');
      return;
    }

    // Sync quality preference to store
    const thinkingPref: ThinkingPreference =
      quality === 'fast' ? 'low' : quality === 'max' ? 'high' : 'medium';
    actions.setThinkingPreference(thinkingPref, 'playlist');

    setErrorState(null);
    setIsBasicFallback(false);
    setProgressStage({ stage: 'prepare', done: 0, total: candidateTracks.length });

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const engineRes = await generatePlaylist({
        prompt: prompt.trim(),
        tracks: candidateTracks,
        targetCount,
        strictness,
        order,
        pinnedTrackIds: Array.from(pinnedIds),
        previous: isRefine && result
          ? {
              trackIds: items.map((i) => i.trackId),
              feedback: refineFeedback.trim(),
            }
          : undefined,
        signal: controller.signal,
        onProgress: (p) => setProgressStage(p),
      });

      setResult(engineRes);
      setItems(engineRes.items);
      setSelectedIds(new Set(engineRes.items.map((i) => i.trackId)));
      setProgressStage(null);
      setIsRefining(false);
      setRefineFeedback('');

      notify.success(
        isRefine ? 'Playlist Refined' : 'AI Playlist Curated',
        `Selected ${engineRes.items.length} tracks with high confidence.`
      );
    } catch (err: any) {
      setProgressStage(null);
      if (err.name === 'AbortError') return;

      const pError = mapToPlaylistError(err, aiModelConfig?.defaultModel);
      setErrorState(pError);
    } finally {
      abortControllerRef.current = null;
    }
  };

  const handleUseBasicMatching = () => {
    setErrorState(null);
    setIsBasicFallback(true);
    const basicRes = basicKeywordMatch(prompt.trim(), tracks);

    const mappedItems: PlaylistItem[] = basicRes.items.map((i) => ({
      trackId: i.trackId,
      score: i.score,
      reason: i.reason,
    }));

    setResult({
      title: basicRes.title,
      description: basicRes.description,
      items: mappedItems,
      stats: {
        libraryCount: tracks.length,
        consideredCount: tracks.length,
        selectedCount: mappedItems.length,
        stages: 1,
        model: 'basic-keyword-matcher',
        thinking: 'none',
        tokens: {},
        ms: 10,
        keyLabel: 'Local Engine',
        coverage: preflightCatalog.coverage,
      },
      warnings: ['Generated via offline heuristic keyword matching.'],
    });
    setItems(mappedItems);
    setSelectedIds(new Set(mappedItems.map((i) => i.trackId)));
    notify.info('Basic Match Applied', `Matched ${mappedItems.length} tracks via local metadata keywords.`);
  };

  const handleSavePlaylist = async () => {
    if (!result || items.length === 0) return;

    const finalTrackIds = items
      .filter((i) => selectedIds.has(i.trackId))
      .map((i) => i.trackId);

    if (finalTrackIds.length === 0) {
      notify.warn('No Tracks Selected', 'Please check at least one track to save into the playlist.');
      return;
    }

    const newPl = await actions.createPlaylist(
      result.title || prompt,
      result.description || `AI curated playlist for "${prompt}"`,
      finalTrackIds,
      {
        isSmart: true,
        smartPrompt: prompt,
        smartRules: result.smartRules || [],
        ruleMatchMode: result.ruleMatchMode || 'all',
      }
    );

    notify.success('Playlist Saved', `"${newPl.name}" added to your library with ${finalTrackIds.length} songs.`);
    onPlaylistCreated?.(newPl);
  };

  const handlePlayCurated = () => {
    const finalTracks = items
      .filter((i) => selectedIds.has(i.trackId))
      .map((i) => trackMap.get(i.trackId))
      .filter((t): t is Track => Boolean(t));

    if (finalTracks.length === 0) return;
    actions.playTrack(finalTracks[0], finalTracks);
    notify.success('Playing Curated Flow', `Starting playback for ${finalTracks.length} tracks.`);
  };

  const handleEnrichMissing = () => {
    const ids = missingMetadataTracks.map((t) => t.id).slice(0, 30);
    if (ids.length === 0) return;
    actions.enrichBatchTracksWithAI(ids);
  };

  const hasNoKeysConfigured =
    !apiKeyConfig.primaryKey && (!apiKeyConfig.fallbackKeys || apiKeyConfig.fallbackKeys.length === 0);

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6 pb-24 sm:pb-16">
      {/* Header Banner */}
      <div className="relative rounded-3xl border border-primary/30 bg-gradient-to-br from-primary/15 via-purple-950/30 to-background p-5 sm:p-7 backdrop-blur-2xl overflow-hidden shadow-2xl ring-1 ring-white/10">
        <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-br from-indigo-500/20 via-purple-500/20 to-pink-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-10 -left-10 w-72 h-72 bg-gradient-to-tr from-cyan-500/15 via-blue-500/15 to-transparent rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider rounded-full bg-gradient-to-r from-primary/30 via-indigo-500/20 to-purple-500/30 text-primary border border-primary/40 flex items-center gap-1.5 shadow-sm shadow-primary/20">
                <Wand2 className="w-3.5 h-3.5" /> Precision AI Curation Studio
              </span>
              <button
                type="button"
                onClick={() => setIsModelPickerOpen(true)}
                className="px-3 py-1 text-xs font-mono font-bold rounded-xl bg-orange-500/15 hover:bg-orange-500/25 text-orange-300 border border-orange-500/35 hover:border-orange-500/60 flex items-center gap-1.5 transition-all cursor-pointer shadow-sm shadow-orange-500/10 active:scale-95 group"
                title="Click to select or change Gemini AI Model"
              >
                <Sparkles className="w-3.5 h-3.5 text-orange-400 group-hover:rotate-12 transition-transform" />
                <span>{aiModelConfig?.defaultModel || 'gemini-3.8-flash'}</span>
                <Sliders className="w-3 h-3 text-orange-400/80 ml-0.5" />
              </button>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight bg-gradient-to-r from-white via-slate-100 to-slate-400 bg-clip-text text-transparent">
              Vibe & Flow Curation
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-xl leading-relaxed">
              Gemini evaluates your entire catalog in one high-context pass, judging musical tension, era, language nuances, and acoustic flow.
            </p>
          </div>

          {/* Pre-flight Library Health Card with Live Gradient Meters */}
          <div className="w-full md:w-auto flex-shrink-0 bg-gradient-to-br from-card/90 via-card/70 to-card/90 border border-border/80 rounded-2xl p-4 backdrop-blur-xl shadow-xl">
            <div className="flex items-center justify-between gap-4 text-xs font-bold mb-2.5">
              <span className="flex items-center gap-1.5 text-foreground">
                <Music2 className="w-3.5 h-3.5 text-primary" />
                Library: {tracks.length} tracks
              </span>
              <span className="text-[11px] font-mono text-muted-foreground bg-background/80 px-2 py-0.5 rounded-md border border-border/40">
                ~{preflightCatalog.estTokens.toLocaleString()} tokens
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 text-2xs text-muted-foreground text-center">
              <div className="bg-background/90 px-2 py-1.5 rounded-xl border border-border/60 space-y-1">
                <span className="block font-black text-emerald-400 text-xs">{preflightCatalog.coverage.bpm}%</span>
                <span className="font-semibold block text-2xs uppercase">BPM</span>
                <div className="w-full h-1 rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${preflightCatalog.coverage.bpm}%` }} />
                </div>
              </div>
              <div className="bg-background/90 px-2 py-1.5 rounded-xl border border-border/60 space-y-1">
                <span className="block font-black text-cyan-400 text-xs">{preflightCatalog.coverage.energy}%</span>
                <span className="font-semibold block text-2xs uppercase">Energy</span>
                <div className="w-full h-1 rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-cyan-400 rounded-full" style={{ width: `${preflightCatalog.coverage.energy}%` }} />
                </div>
              </div>
              <div className="bg-background/90 px-2 py-1.5 rounded-xl border border-border/60 space-y-1">
                <span className="block font-black text-purple-400 text-xs">{preflightCatalog.coverage.mood}%</span>
                <span className="font-semibold block text-2xs uppercase">Mood</span>
                <div className="w-full h-1 rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-purple-400 rounded-full" style={{ width: `${preflightCatalog.coverage.mood}%` }} />
                </div>
              </div>
              <div className="bg-background/90 px-2 py-1.5 rounded-xl border border-border/60 space-y-1">
                <span className="block font-black text-amber-400 text-xs">{preflightCatalog.coverage.lyrics}%</span>
                <span className="font-semibold block text-2xs uppercase">Lyrics</span>
                <div className="w-full h-1 rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-amber-400 rounded-full" style={{ width: `${preflightCatalog.coverage.lyrics}%` }} />
                </div>
              </div>
            </div>

            {missingMetadataTracks.length > 0 && (
              <button
                type="button"
                onClick={handleEnrichMissing}
                disabled={isAiProcessing}
                className="mt-3 w-full py-1.5 px-3 rounded-xl bg-gradient-to-r from-primary/20 via-indigo-500/20 to-purple-500/20 hover:from-primary/30 hover:to-purple-500/30 text-primary border border-primary/30 text-[11px] font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Enrich missing metadata ({missingMetadataTracks.length})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* No API Key Notice */}
      {hasNoKeysConfigured && <AiKeyRequiredCard featureName="Playlist Studio curation features" />}

      {/* Main Prompt Studio Input Block */}
      <div data-anim="hero" className="rounded-3xl border border-border/80 bg-gradient-to-b from-card/85 via-card/75 to-card/90 p-4 sm:p-6 backdrop-blur-xl shadow-xl space-y-4">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-foreground">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Describe Your Desired Playlist Vibe
            </span>
            <span className="text-[11px] font-normal lowercase text-muted-foreground hidden sm:inline">natural language · artists · eras · languages</span>
          </label>

          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder="e.g. Melancholic rainy-day acoustic Bollywood & Indie with gentle build, tempo under 110 BPM..."
            className="w-full rounded-2xl border border-border/80 bg-background/90 p-4 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all resize-none shadow-inner leading-relaxed font-medium"
          />
        </div>

        {/* Preset Chips (Horizontal Scroll on Mobile) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none no-scrollbar">
          <span className="text-[11px] font-extrabold uppercase text-muted-foreground/80 flex-shrink-0 flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-amber-400" /> Presets:
          </span>
          {PRESET_CHIPS.map((chip, chipIdx) => (
            <button
              key={chip}
              type="button"
              data-anim="chip"
              style={animIndex(chipIdx)}
              onClick={() => setPrompt(chip)}
              className="flex-shrink-0 px-3.5 py-1.5 rounded-full border border-border/80 bg-card/60 hover:bg-primary/15 hover:border-primary/50 text-xs font-medium text-muted-foreground hover:text-foreground transition-all active:scale-95 shadow-sm"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Fine-Tune Drawer Toggle */}
        <div className="border-t border-border/50 pt-3">
          <button
            type="button"
            onClick={() => setIsFineTuneOpen(!isFineTuneOpen)}
            className="flex items-center justify-between w-full text-xs font-semibold text-muted-foreground hover:text-foreground py-1 transition-colors"
          >
            <span className="flex items-center gap-2">
              <Sliders className="w-3.5 h-3.5 text-primary" />
              Fine-Tune Curatorial Parameters (Scope, Length, Strictness, Flow)
            </span>
            {isFineTuneOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {isFineTuneOpen && (
            <div className="mt-4 pt-4 border-t border-border/40 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4 text-xs animate-in slide-in-from-top-2 duration-200">
              {/* Scope */}
              <div>
                <label className="font-semibold text-slate-400 block mb-1.5">Scope</label>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 p-2 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-orange-500 font-medium cursor-pointer"
                >
                  <option value="all">Entire Library ({tracks.length})</option>
                  <option value="favorites">Favorites Only</option>
                  {playlists.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name} ({pl.trackIds.length})
                    </option>
                  ))}
                </select>
              </div>

              {/* Length */}
              <div>
                <label className="font-semibold text-slate-400 block mb-1.5">Target Length</label>
                <select
                  value={targetCount}
                  onChange={(e) => setTargetCount(e.target.value === 'auto' ? 'auto' : (Number(e.target.value) as any))}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 p-2 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-orange-500 font-medium cursor-pointer"
                >
                  <option value="auto">Auto (Natural Size)</option>
                  <option value="15">15 Tracks</option>
                  <option value="30">30 Tracks</option>
                  <option value="50">50 Tracks</option>
                  <option value="100">100 Tracks</option>
                </select>
              </div>

              {/* Strictness */}
              <div>
                <label className="font-semibold text-slate-400 block mb-1.5">Strictness</label>
                <select
                  value={strictness}
                  onChange={(e) => setStrictness(e.target.value as any)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 p-2 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-orange-500 font-medium cursor-pointer"
                >
                  <option value="loose">Loose (Score ≥ 5)</option>
                  <option value="balanced">Balanced (Score ≥ 6)</option>
                  <option value="strict">Strict (Score ≥ 8)</option>
                </select>
              </div>

              {/* Order */}
              <div>
                <label className="font-semibold text-slate-400 block mb-1.5">Track Sequence</label>
                <select
                  value={order}
                  onChange={(e) => setOrder(e.target.value as any)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 p-2 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-orange-500 font-medium cursor-pointer"
                >
                  <option value="flow">Flow (Listening Arc)</option>
                  <option value="ranked">Ranked (Best Fit First)</option>
                </select>
              </div>

              {/* Quality / Thinking */}
              <div>
                <label className="font-semibold text-slate-400 block mb-1.5">Thinking Depth</label>
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as any)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 p-2 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-orange-500 font-medium cursor-pointer"
                >
                  <option value="fast">Fast (Low Thinking)</option>
                  <option value="balanced">Balanced (Medium)</option>
                  <option value="max">Max (Deep Reasoning)</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Action Button & Progress */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <div className="w-full sm:w-auto">
            {progressStage ? (
              <div className="flex items-center gap-3" aria-live="polite">
                <div className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                <span className="text-xs font-semibold text-primary capitalize">
                  {progressStage.stage === 'prepare' && 'Preparing compact catalog...'}
                  {progressStage.stage === 'score' && `Scoring candidates (${progressStage.done}/${progressStage.total})...`}
                  {progressStage.stage === 'curate' && 'Curating flow & reasoning...'}
                </span>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-2.5 py-1 text-xs rounded-lg border border-destructive/40 text-destructive hover:bg-destructive/10 transition-colors"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">
                {pinnedIds.size > 0 && `${pinnedIds.size} pinned track(s) will be retained.`}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => executeGeneration(false)}
            disabled={isAiProcessing || !prompt.trim() || progressStage !== null}
            className="w-full sm:w-auto px-7 py-3 rounded-2xl bg-gradient-to-r from-primary via-indigo-500 to-purple-600 text-white font-bold text-sm shadow-lg shadow-primary/25 hover:brightness-110 active:scale-95 disabled:opacity-50 disabled:pointer-events-none transition-all flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            Curate Playlist
          </button>
        </div>
      </div>

      {/* Error Card */}
      {errorState && (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-5 backdrop-blur-md animate-in fade-in-50 duration-200">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-bold text-foreground mb-1">Curation Error</h4>
              <p className="text-xs text-muted-foreground leading-relaxed mb-3">
                {errorState.userMessage}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                {errorState.actions.includes('retry') && (
                  <button
                    type="button"
                    onClick={() => executeGeneration(false)}
                    className="px-3.5 py-1.5 rounded-xl bg-destructive text-white text-xs font-semibold hover:brightness-110 active:scale-95 transition-all flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Retry
                  </button>
                )}

                {errorState.actions.includes('openKeys') && (
                  <button
                    type="button"
                    onClick={() => actions.setActiveTab('keys')}
                    className="px-3.5 py-1.5 rounded-xl border border-border bg-card text-foreground text-xs font-semibold hover:bg-muted transition-all flex items-center gap-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5" /> Manage Keys
                  </button>
                )}

                {errorState.actions.includes('useBasic') && (
                  <button
                    type="button"
                    onClick={handleUseBasicMatching}
                    className="px-3.5 py-1.5 rounded-xl border border-border bg-card/60 text-foreground text-xs font-semibold hover:bg-card transition-all flex items-center gap-1.5"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-amber-400" /> Use basic keyword matching
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Curated Results View */}
      {result && items.length > 0 && (
        <div className="rounded-3xl border border-border/80 bg-card/70 p-4 sm:p-6 backdrop-blur-xl shadow-xl space-y-5 animate-in fade-in-50 duration-300">
          {/* Header & Controls */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border/50 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={result.title}
                  onChange={(e) => setResult({ ...result, title: e.target.value })}
                  className="text-lg sm:text-xl font-extrabold text-foreground bg-transparent border-b border-transparent hover:border-border focus:border-primary focus:outline-none transition-colors"
                />
                <span className="px-2 py-0.5 text-xs font-bold rounded-md bg-muted text-muted-foreground font-mono">
                  {selectedIds.size} / {items.length} tracks
                </span>
                {isBasicFallback && (
                  <span className="px-2 py-0.5 text-2xs font-bold rounded bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    Basic Offline Match
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-1">{result.description}</p>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handlePlayCurated}
                className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold shadow-md hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5 fill-white" /> Play Flow
              </button>

              <button
                type="button"
                onClick={handleSavePlaylist}
                className="flex-1 sm:flex-none px-4 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-bold transition-all flex items-center justify-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-primary" /> Save Playlist
              </button>
            </div>
          </div>

          {/* Warnings Banner */}
          {result.warnings && result.warnings.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-transparent border border-amber-500/30 text-xs text-amber-300 flex items-start gap-2.5 shadow-md">
              <Info className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-400" />
              <div className="space-y-1">
                {result.warnings.map((w, i) => (
                  <p key={`warning-msg-${w.slice(0, 15)}-${i}`} className="font-medium">{w}</p>
                ))}
              </div>
            </div>
          )}

          {/* Refine Toolbar */}
          <div className="p-3 rounded-2xl bg-muted/40 border border-border/60 flex flex-col sm:flex-row items-center gap-2">
            <span className="text-xs font-bold text-muted-foreground flex items-center gap-1 flex-shrink-0">
              <RefreshCw className="w-3.5 h-3.5 text-primary" /> Refine:
            </span>
            <input
              type="text"
              value={refineFeedback}
              onChange={(e) => setRefineFeedback(e.target.value)}
              placeholder="e.g. Remove slow tracks, add more energetic Punjabi hits, keep pinned songs..."
              className="flex-1 w-full bg-background rounded-xl border border-border px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <button
              type="button"
              onClick={() => executeGeneration(true)}
              disabled={!refineFeedback.trim() || progressStage !== null}
              className="w-full sm:w-auto px-4 py-1.5 rounded-xl bg-primary/20 text-primary hover:bg-primary hover:text-white font-semibold text-xs transition-all disabled:opacity-50"
            >
              Regenerate
            </button>
          </div>

          {/* Sortable Track List */}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={items.map((i) => i.trackId)} strategy={verticalListSortingStrategy}>
              <div className="space-y-2">
                {items.map((item) => {
                  const track = trackMap.get(item.trackId);
                  if (!track) return null;
                  return (
                    <SortableTrackRow
                      key={item.trackId}
                      item={item}
                      track={track}
                      isPinned={pinnedIds.has(item.trackId)}
                      isSelected={selectedIds.has(item.trackId)}
                      onTogglePin={handleTogglePin}
                      onToggleSelect={handleToggleSelect}
                      onPlaySingle={(t) => actions.playTrack(t)}
                    />
                  );
                })}
              </div>
            </SortableContext>
          </DndContext>

          {/* Technical Details Collapsible */}
          <div className="border-t border-border/50 pt-3">
            <button
              type="button"
              onClick={() => setShowDetails(!showDetails)}
              className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
            >
              <Info className="w-3 h-3" />
              <span>Diagnostic & Token Telemetry</span>
              {showDetails ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>

            {showDetails && result.stats && (
              <div className="mt-3 p-3 rounded-xl bg-muted/30 border border-border/50 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono text-muted-foreground animate-in fade-in-50 duration-200">
                <div>
                  <span className="block text-2xs uppercase font-bold text-foreground">Model</span>
                  <span>{result.stats.model}</span>
                </div>
                <div>
                  <span className="block text-2xs uppercase font-bold text-foreground">Duration</span>
                  <span>{result.stats.ms} ms</span>
                </div>
                <div>
                  <span className="block text-2xs uppercase font-bold text-foreground">Key Origin</span>
                  <span>{result.stats.keyLabel}</span>
                </div>
                <div>
                  <span className="block text-2xs uppercase font-bold text-foreground">Tokens</span>
                  <span>
                    In: {result.stats.tokens?.promptTokens || 0} / Out: {result.stats.tokens?.outputTokens || 0}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Interactive AI Model Picker Modal */}
      <ModelPickerModal
        isOpen={isModelPickerOpen}
        onClose={() => setIsModelPickerOpen(false)}
      />
    </div>
  );
}
