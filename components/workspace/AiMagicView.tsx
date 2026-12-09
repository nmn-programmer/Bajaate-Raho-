'use client';

/*
 * Render the Ai Magic View interface in the workspace screens area.
 * Show this component’s content and handle its user actions.
 * Used by `lib/nav/viewLoaders.ts`; imports `lib/store/playerStore.ts`, `components/ui/index.ts`.
 */

import React, { useState, useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { PageShell, PageHeader, Button, IconButton, SegmentedControl, Select, Input, Dialog } from '@/components/ui';
import { ArtworkImage } from '@/components/ui/ArtworkImage';
import { notify } from '@/lib/toast';
import { ParallelShardedPlaylistGenerator } from '@/components/ai/ParallelShardedPlaylistGenerator';
import { AiTaskSidebarWidget } from '@/components/ai/AiTaskSidebarWidget';
import { SmartPlaylistRule } from '@/types/audio';
import { runSemanticSearchTask } from '@/lib/ai/tasks/semanticSearch';
import { getTrackEnergyPercent } from '@/lib/audio/energy';
import {
  Sparkles,
  Search,
  ListPlus,
  BookmarkPlus,
  Plus,
  X,
  Music2,
  Zap,
  Layers,
  Filter,
} from 'lucide-react';

export function AiMagicView() {
  const [{ tracks, playlists, aiMagicViewState }, actions] = usePlayerStore((s) => ({
    tracks: s.tracks,
    playlists: s.playlists,
    aiMagicViewState: s.aiMagicViewState,
  }));

  const magicMode = aiMagicViewState.magicMode;
  const setMagicMode = (m: 'sharded_playlist' | 'dynamic_rules' | 'vibe_search') =>
    actions.setAiMagicViewState({ magicMode: m });

  const vibeQuery = aiMagicViewState.vibeQuery;
  const setVibeQuery = (q: string) => actions.setAiMagicViewState({ vibeQuery: q });

  const vibeResults = aiMagicViewState.vibeResults;
  const setVibeResults = (r: any[]) => actions.setAiMagicViewState({ vibeResults: r });

  const vibeExplanation = aiMagicViewState.vibeExplanation;
  const setVibeExplanation = (e: string) => actions.setAiMagicViewState({ vibeExplanation: e });

  const [isSearchingVibe, setIsSearchingVibe] = useState(false);

  // Dynamic Rule Builder State
  const [ruleMatchMode, setRuleMatchMode] = useState<'all' | 'any'>('all');
  const [smartRules, setSmartRules] = useState<SmartPlaylistRule[]>([
    { id: 'rule-1', field: 'bpm', operator: 'greaterThan', value: '120' },
  ]);

  // Playlist saving modal state
  const [isPlaylistModalOpen, setIsPlaylistModalOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [selectedTrackForPlaylist, setSelectedTrackForPlaylist] = useState<any | null>(null);

  const frequentPlaylist = actions.getFrequentlyAddedPlaylist();

  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);

  const presetVibes = [
    { label: '🔥 High Energy Gym Peak', prompt: 'Fast-paced, high energy EDM and bass drops for max workout power' },
    { label: '🌙 Late Night Neon Drive', prompt: 'Moody synthwave and electronic retro wave with dark atmospheric basslines' },
    { label: '☕ Rainy Lofi Beats & Sitar', prompt: 'Calm fusion of acoustic strings, sitar, and mellow chillhop beats' },
    { label: '✨ Soulful Indie Vocals', prompt: 'Emotive acoustic vocal melodies with warm reverb and rich dynamics' },
  ];

  // Rule Builder Helpers
  const addRule = () => {
    const newId = `rule-${Date.now()}`;
    setSmartRules((prev) => [...prev, { id: newId, field: 'bpm', operator: 'greaterThan', value: '120' }]);
  };

  const removeRule = (id: string) => {
    setSmartRules((prev) => prev.filter((r) => r.id !== id));
  };

  const updateRule = (id: string, updates: Partial<SmartPlaylistRule>) => {
    setSmartRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...updates } : r)));
  };

  const handleCreateRulePlaylist = async () => {
    const matched = tracks.filter((t) => {
      const matchResults = smartRules.map((rule) => {
        let val: any = '';
        if (rule.field === 'genre') val = t.genre || '';
        else if (rule.field === 'artist') val = t.artist || '';
        else if (rule.field === 'album') val = t.album || '';
        else if (rule.field === 'year') val = t.year || 0;
        else if (rule.field === 'bpm') val = t.bpm || 0;
        else if (rule.field === 'energy') val = getTrackEnergyPercent(t) ?? 0;
        else if (rule.field === 'isFavorite') val = Boolean(t.isFavorite);
        else if (rule.field === 'hasLyrics') val = Boolean(t.lrcLyrics && t.lrcLyrics.length > 20);

        const targetStr = String(rule.value).toLowerCase();
        const currentStr = String(val).toLowerCase();

        if (rule.operator === 'equals') return currentStr === targetStr;
        if (rule.operator === 'contains') return currentStr.includes(targetStr);
        if (rule.operator === 'notEquals') return currentStr !== targetStr;
        if (rule.operator === 'greaterThan') return Number(val) >= Number(rule.value);
        if (rule.operator === 'lessThan') return Number(val) <= Number(rule.value);
        return false;
      });

      return ruleMatchMode === 'all' ? matchResults.every(Boolean) : matchResults.some(Boolean);
    });

    const ruleNames = smartRules.map((r) => `${r.field} ${r.operator} ${r.value}`).join(' AND ');
    const newPl = await actions.createPlaylist(
      `Smart Rule Mix (${matched.length} Tracks)`,
      `Rule Filter: ${ruleNames}`,
      matched.map((t) => t.id),
      {
        isSmart: true,
        smartRules,
        ruleMatchMode,
      }
    );

    notify.success('Smart Rule Playlist Created', `${matched.length} tracks matched`);
    actions.setActiveTab('playlists');
  };

  const handleSemanticVibeSearch = async (queryToUse?: string) => {
    const q = queryToUse || vibeQuery;
    if (!q.trim()) return;

    setIsSearchingVibe(true);
    setVibeExplanation('');

    try {
      const searchResult = await runSemanticSearchTask(q, tracks, false);

      if (searchResult.success && Array.isArray(searchResult.matchedTracks)) {
        const filtered = searchResult.matchedTracks.filter((r) => r.score >= 55);
        setVibeResults(filtered);
        setVibeExplanation(searchResult.vibeDescription || 'Matches found based on audio vibe & energy analysis.');
        if (filtered.length > 0) {
          notify.success('AI semantic match complete', `Found ${filtered.length} track${filtered.length > 1 ? 's' : ''}`);
        } else {
          notify.info('No strong matches', 'No tracks met the 55% relevance threshold. Try refining your query.');
        }
      } else {
        notify.info('No matching vibes found', 'Try refining your query');
      }
    } catch (err: any) {
      notify.error('Semantic search failed', err?.message);
    } finally {
      setIsSearchingVibe(false);
    }
  };

  const handleQueueAllVibes = () => {
    const resultTracks = vibeResults
      .map((r) => trackMap.get(r.trackId))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
    if (resultTracks.length === 0) return;

    actions.addToQueue(resultTracks);
    notify.success(`Added ${resultTracks.length} tracks to queue`);
  };

  const handleSaveToExistingPlaylist = async (playlistId: string) => {
    const targetTracks = selectedTrackForPlaylist
      ? [selectedTrackForPlaylist]
      : vibeResults
          .map((r) => trackMap.get(r.trackId))
          .filter((t): t is NonNullable<typeof t> => Boolean(t));
    if (targetTracks.length === 0) return;

    const trackIds = targetTracks.map((t) => t.id);
    await actions.addTrackToPlaylist(playlistId, trackIds);
    const pl = playlists.find((p) => p.id === playlistId);
    notify.success('Playlist Updated', `Added ${targetTracks.length} track${targetTracks.length > 1 ? 's' : ''} to "${pl?.name || 'Playlist'}"`);
    setIsPlaylistModalOpen(false);
    setSelectedTrackForPlaylist(null);
  };

  const handleCreateAndSavePlaylist = async () => {
    if (!newPlaylistName.trim()) return;
    const targetTracks = selectedTrackForPlaylist
      ? [selectedTrackForPlaylist]
      : vibeResults
          .map((r) => trackMap.get(r.trackId))
          .filter((t): t is NonNullable<typeof t> => Boolean(t));
    if (targetTracks.length === 0) return;

    const trackIds = targetTracks.map((t) => t.id);
    const newPl = await actions.createPlaylist(
      newPlaylistName.trim(),
      `AI Semantic Vibe: "${vibeQuery}"`,
      trackIds
    );
    notify.success('Playlist Created & Saved', `Created "${newPl.name}" with ${targetTracks.length} track${targetTracks.length > 1 ? 's' : ''}`);
    setNewPlaylistName('');
    setIsPlaylistModalOpen(false);
    setSelectedTrackForPlaylist(null);
  };

  return (
    <PageShell>
      {/* One-shot Neural Bloom Glow Ring (T13c.1) */}
      <div className="ai-glow-ring pointer-events-none" aria-hidden="true" />

      {/* Header Info & Neural Task Monitor Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <PageHeader
          className="lg:col-span-2 flex flex-col justify-between"
          icon={<Sparkles className="h-5 w-5 text-[var(--accent-strong)]" />}
          title="Acoustic Intelligence & AI Magic"
          subtitle="Parallel AI playlist generation, acoustic feature extraction, dynamic rules & vibe discovery."
          tabs={
            <SegmentedControl
              aria-label="AI Magic Mode"
              value={magicMode}
              onChange={(val) => setMagicMode(val)}
              options={[
                { value: 'sharded_playlist', label: 'Parallel Auto-Playlist', icon: <Layers className="w-3.5 h-3.5 text-[var(--accent-strong)]" /> },
                { value: 'dynamic_rules', label: 'Dynamic Smart Rules', icon: <Filter className="w-3.5 h-3.5 text-[var(--accent-strong)]" /> },
                { value: 'vibe_search', label: 'Semantic Vibe Search', icon: <Search className="w-3.5 h-3.5 text-[var(--accent-strong)]" /> },
              ]}
            />
          }
        />

        {/* Dedicated AI Engine & Task Monitor Box */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-3.5 flex flex-col justify-center">
          <AiTaskSidebarWidget />
        </div>
      </div>

      {magicMode === 'sharded_playlist' && (
        <ParallelShardedPlaylistGenerator
          onPlaylistCreated={() => {
            actions.setActiveTab('playlists');
          }}
        />
      )}

      {magicMode === 'dynamic_rules' && (
        <div className="rounded-3xl border border-slate-800/80 bg-slate-900/50 p-5 space-y-5 shadow-xl animate-fadeIn">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[var(--accent-strong)] font-bold text-sm">
                <Filter className="h-5 w-5" />
                <span>Dynamic Rule-Based Smart Playlist Engine</span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Configure deterministic smart filters based on genre, release year, BPM tempo, energy, vocals, and favorites.
              </p>
            </div>

            <SegmentedControl
              size="sm"
              aria-label="Rule Match Mode"
              value={ruleMatchMode}
              onChange={(val) => setRuleMatchMode(val)}
              options={[
                { value: 'all', label: 'Match ALL (AND)' },
                { value: 'any', label: 'Match ANY (OR)' },
              ]}
            />
          </div>

          <div className="space-y-3">
            {smartRules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800/80 bg-slate-950/80 p-3"
              >
                <Select
                  size="sm"
                  aria-label="Rule field"
                  value={rule.field}
                  onChange={(e) => updateRule(rule.id, { field: e.target.value as any })}
                  options={[
                    { value: 'bpm', label: 'BPM Tempo' },
                    { value: 'energy', label: 'Energy %' },
                    { value: 'genre', label: 'Genre' },
                    { value: 'artist', label: 'Artist' },
                    { value: 'album', label: 'Album' },
                    { value: 'year', label: 'Release Year' },
                    { value: 'isFavorite', label: 'Is Favorite' },
                    { value: 'hasLyrics', label: 'Has Synced Lyrics' },
                  ]}
                />

                <Select
                  size="sm"
                  aria-label="Rule operator"
                  value={rule.operator}
                  onChange={(e) => updateRule(rule.id, { operator: e.target.value as any })}
                  options={[
                    { value: 'greaterThan', label: '>= (greater or equal)' },
                    { value: 'lessThan', label: '<= (less or equal)' },
                    { value: 'contains', label: 'contains' },
                    { value: 'equals', label: 'equals' },
                    { value: 'notEquals', label: 'does not equal' },
                  ]}
                />

                <Input
                  type="text"
                  size="sm"
                  placeholder="Filter value..."
                  aria-label="Rule filter value"
                  value={String(rule.value)}
                  onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                  className="flex-1 min-w-[120px]"
                />

                {smartRules.length > 1 && (
                  <IconButton
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Remove rule condition"
                    tooltip="Remove condition"
                    onClick={() => removeRule(rule.id)}
                    className="text-slate-500 hover:text-rose-400"
                    icon={<X className="h-4 w-4" />}
                  />
                )}
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={addRule}
                leftIcon={<Plus className="h-4 w-4 text-[var(--accent-strong)]" />}
              >
                <span>Add Rule Condition</span>
              </Button>

              <Button
                variant="primary"
                size="md"
                onClick={handleCreateRulePlaylist}
                leftIcon={<Filter className="h-4 w-4" />}
              >
                <span>Build Smart Rule Playlist</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {magicMode === 'vibe_search' && (
        /* Semantic Vibe Search Section */
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Search className="h-5 w-5 text-[var(--accent-strong)]" />
            <h3 className="text-base font-bold text-white">Semantic Vibe & Mood Search</h3>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            Describe the musical texture, BPM feeling, atmospheric mood, or setting in plain English. AI analyzes energy profiles, spectral data, and genres to find the exact sonic match.
          </p>

          {/* Input Bar */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Input
                type="text"
                aria-label="Semantic Vibe Search Query"
                placeholder="e.g. 'Chill lo-fi beats with rain ambience for deep coding'..."
                value={vibeQuery}
                onChange={(e) => setVibeQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSemanticVibeSearch()}
              />
            </div>

            <Button
              variant="primary"
              size="md"
              onClick={() => handleSemanticVibeSearch()}
              disabled={isSearchingVibe || !vibeQuery.trim()}
              isLoading={isSearchingVibe}
              leftIcon={<Sparkles className="h-4 w-4" />}
            >
              <span>{isSearchingVibe ? 'Analyzing Audio...' : 'Discover'}</span>
            </Button>
          </div>

          {/* Quick Presets */}
          <div className="flex flex-wrap gap-2 pt-1">
            {presetVibes.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setVibeQuery(p.prompt);
                  handleSemanticVibeSearch(p.prompt);
                }}
                className="focus-ring hit-44 rounded-full border border-slate-800 bg-slate-950 px-3 py-1 text-[11px] text-slate-300 hover:border-[var(--accent-border)] hover:text-white transition-colors cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Results Area */}
          {vibeResults.length > 0 ? (
            <div className="space-y-3 pt-3 border-t border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <span>Top Matches ({vibeResults.length})</span>
                  {vibeExplanation && (
                    <span className="text-[11px] text-slate-400 font-normal">
                      — {vibeExplanation}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleQueueAllVibes}
                    leftIcon={<ListPlus className="h-3.5 w-3.5 text-[var(--accent-strong)]" />}
                  >
                    <span>Queue All</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => setIsPlaylistModalOpen(true)}
                    leftIcon={<BookmarkPlus className="h-3.5 w-3.5 text-[var(--accent-strong)]" />}
                  >
                    <span>Save to Playlist</span>
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {vibeResults.map((res) => {
                  const track = trackMap.get(res.trackId);
                  if (!track) return null;

                  return (
                    <div
                      key={res.trackId}
                      onClick={() => actions.playTrack(track)}
                      className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3 hover:border-[var(--accent-border)] hover:bg-slate-900 transition-[background-color,border-color] group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ArtworkImage
                          src={track.coverArt}
                          coverKey={track.coverKey}
                          alt={track.title}
                          width={40}
                          height={40}
                          containerClassName="h-10 w-10 shrink-0 rounded-lg"
                          className="rounded-lg"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-white group-hover:text-[var(--accent-strong)]">
                            {track.title}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">{track.artist}</p>
                          <p className="text-2xs text-[var(--accent-strong)]/80 italic line-clamp-1 mt-0.5">
                            {res.matchReason || res.reason || 'Vibe match'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        <span className="rounded-full bg-[var(--accent-surface)] px-2 py-0.5 text-2xs font-bold text-[var(--accent-strong)] tabular-nums">
                          {Math.round(typeof res.score === 'number' ? res.score : (res.similarityScore || 0.9) * 100)}%
                        </span>
                        <IconButton
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Add ${track.title} to Playlist`}
                          tooltip="Add to Playlist"
                          onClick={(e) => {
                            e.stopPropagation();
                            actions.openAddToPlaylistModal(track);
                          }}
                          className="text-slate-400 hover:text-[var(--accent-strong)]"
                          icon={<ListPlus className="h-4 w-4" />}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : vibeExplanation && !isSearchingVibe ? (
            <div className="pt-3 border-t border-slate-800 text-center py-6 text-slate-400 text-xs">
              <p className="font-semibold text-slate-300">No tracks met the 55% relevance threshold</p>
              <p className="text-[11px] text-slate-500 mt-1">{vibeExplanation}</p>
            </div>
          ) : null}
        </div>
      )}

      {/* Save Vibe Results to Playlist Modal */}
      <Dialog
        isOpen={isPlaylistModalOpen}
        onClose={() => {
          setIsPlaylistModalOpen(false);
          setSelectedTrackForPlaylist(null);
        }}
        title={
          selectedTrackForPlaylist
            ? `Save "${selectedTrackForPlaylist.title}" to Playlist`
            : 'Save Classified Vibes to Playlist'
        }
        description={
          selectedTrackForPlaylist
            ? `Add this track to an existing playlist or create a new one.`
            : `Add all ${vibeResults.length} suggested tracks to an existing playlist or create a new playlist instantly.`
        }
        size="md"
      >
        <div className="space-y-4">
          {/* Frequently Added Suggestion Chip */}
          {frequentPlaylist && (
            <div className="flex items-center justify-between p-3 rounded-xl border border-amber-500/30 bg-amber-500/10">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                  <Zap className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  <span>Frequently Added (Active in last 5m)</span>
                </div>
                <p className="text-xs font-bold text-white truncate mt-0.5">{frequentPlaylist.name}</p>
              </div>
              <Button
                size="sm"
                variant="primary"
                onClick={() => handleSaveToExistingPlaylist(frequentPlaylist.id)}
              >
                Quick Add
              </Button>
            </div>
          )}

          {/* Create New Playlist Section */}
          <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-surface)] p-3.5 space-y-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-strong)]">
              Create New Playlist
            </label>
            <div className="flex gap-2">
              <Input
                type="text"
                size="sm"
                aria-label="New playlist name"
                placeholder="e.g. 'Late Night Coding Vibes'..."
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCreateAndSavePlaylist()}
                className="flex-1"
              />
              <Button
                size="sm"
                variant="primary"
                onClick={handleCreateAndSavePlaylist}
                disabled={!newPlaylistName.trim()}
                leftIcon={<Plus className="h-4 w-4" />}
              >
                <span>Create & Save</span>
              </Button>
            </div>
          </div>

          {/* Existing Playlists List */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Or Select Existing Playlist ({playlists.length})
            </label>
            <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
              {playlists.map((pl) => (
                <div
                  key={pl.id}
                  onClick={() => handleSaveToExistingPlaylist(pl.id)}
                  className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3 hover:border-[var(--accent-border)] hover:bg-slate-800/80 transition-[background-color,border-color] group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-[var(--accent-strong)] group-hover:bg-[var(--accent)] group-hover:text-[var(--accent-contrast)] transition-colors">
                      <Music2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-white group-hover:text-[var(--accent-strong)]">
                        {pl.name}
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {pl.trackIds?.length || 0} tracks
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[var(--accent-strong)] opacity-0 group-hover:opacity-100 transition-opacity">
                    Add Tracks →
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Dialog>
    </PageShell>
  );
}
