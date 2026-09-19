'use client';

import React, { useState, useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { notify } from '@/lib/toast';
import { ParallelShardedPlaylistGenerator } from '@/components/ai/ParallelShardedPlaylistGenerator';
import { AiTaskSidebarWidget } from '@/components/ai/AiTaskSidebarWidget';
import { SmartPlaylistRule } from '@/types/audio';
import {
  Sparkles,
  Search,
  ListPlus,
  BookmarkPlus,
  Plus,
  CheckCircle2,
  X,
  Music2,
  Zap,
  Layers,
  Filter,
  Activity,
} from 'lucide-react';

export function AiMagicView() {
  const [{ tracks, playlists, apiKeyConfig, aiMagicViewState }, actions] = usePlayerStore((s) => ({
    tracks: s.tracks,
    playlists: s.playlists,
    apiKeyConfig: s.apiKeyConfig,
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
        else if (rule.field === 'energy') val = t.energy ? Math.round(t.energy * 100) : 0;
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
      const res = await fetch('/api/ai/semantic-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'semantic_search',
          query: q,
          tracks: tracks.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            genre: t.genre,
            bpm: t.bpm,
            energy: t.energy,
            mood: t.mood,
          })),
          keyConfig: apiKeyConfig,
        }),
      });

      const text = await res.text();
      let json: any = {};
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error('Server returned non-JSON response');
      }

      if (json.success && Array.isArray(json.results)) {
        const filtered = json.results.filter((r: any) => {
          const score = typeof r.score === 'number' ? r.score : (r.similarityScore ? r.similarityScore * 100 : 0);
          return score >= 55;
        });
        setVibeResults(filtered);
        setVibeExplanation(json.explanation || 'Matches found based on audio vibe & energy analysis.');
        if (filtered.length > 0) {
          notify.success('AI semantic match complete', `Found ${filtered.length} track${filtered.length > 1 ? 's' : ''}`);
        } else {
          notify.info('No strong matches', 'No tracks met the 55% relevance threshold. Try refining your query.');
        }
      } else {
        notify.info('No matching vibes found', json.error || 'Try refining your query');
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
    <div className="space-y-6">
      {/* Header Info & Neural Task Monitor Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <div className="lg:col-span-2 flex flex-col justify-between rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-orange-400" />
              <h2 className="text-base font-bold text-white">Gemini Acoustic Intelligence & AI Magic</h2>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Distributed Map-Reduce playlist generation, acoustic feature extraction, dynamic rules & vibe discovery.
            </p>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 mt-4 rounded-xl bg-slate-950 border border-slate-800">
            <button
              onClick={() => setMagicMode('sharded_playlist')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                magicMode === 'sharded_playlist'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-emerald-400" />
              <span>Parallel Auto-Playlist</span>
            </button>
            <button
              onClick={() => setMagicMode('dynamic_rules')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                magicMode === 'dynamic_rules'
                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Filter className="w-3.5 h-3.5 text-purple-400" />
              <span>Dynamic Smart Rules</span>
            </button>
            <button
              onClick={() => setMagicMode('vibe_search')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                magicMode === 'vibe_search'
                  ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Search className="w-3.5 h-3.5 text-orange-400" />
              <span>Semantic Vibe Search</span>
            </button>
          </div>
        </div>

        {/* Dedicated AI Engine & Task Monitor Box */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-3.5 flex flex-col justify-center">
          <AiTaskSidebarWidget />
        </div>
      </div>

      {magicMode === 'sharded_playlist' && (
        <ParallelShardedPlaylistGenerator
          onPlaylistCreated={(playlistId) => {
            actions.setActiveTab('playlists');
          }}
        />
      )}

      {magicMode === 'dynamic_rules' && (
        <div className="rounded-3xl border border-purple-500/30 bg-gradient-to-br from-slate-900/90 via-slate-950 to-purple-950/20 p-5 space-y-5 shadow-2xl animate-fadeIn">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-purple-400 font-bold text-sm">
                <Filter className="h-5 w-5" />
                <span>Dynamic Rule-Based Smart Playlist Engine</span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Configure deterministic smart filters based on genre, release year, BPM tempo, energy, vocals, and favorites.
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-slate-950 border border-slate-800 p-1">
              <button
                onClick={() => setRuleMatchMode('all')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-all ${
                  ruleMatchMode === 'all'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Match ALL (AND)
              </button>
              <button
                onClick={() => setRuleMatchMode('any')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-all ${
                  ruleMatchMode === 'any'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Match ANY (OR)
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {smartRules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-950 p-3"
              >
                <select
                  value={rule.field}
                  onChange={(e) => updateRule(rule.id, { field: e.target.value as any })}
                  className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="bpm">BPM Tempo</option>
                  <option value="energy">Energy %</option>
                  <option value="genre">Genre</option>
                  <option value="artist">Artist</option>
                  <option value="album">Album</option>
                  <option value="year">Release Year</option>
                  <option value="isFavorite">Is Favorite</option>
                  <option value="hasLyrics">Has Synced Lyrics</option>
                </select>

                <select
                  value={rule.operator}
                  onChange={(e) => updateRule(rule.id, { operator: e.target.value as any })}
                  className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="greaterThan">&gt;= (greater or equal)</option>
                  <option value="lessThan">&lt;= (less or equal)</option>
                  <option value="contains">contains</option>
                  <option value="equals">equals</option>
                  <option value="notEquals">does not equal</option>
                </select>

                <input
                  type="text"
                  placeholder="Filter value..."
                  value={String(rule.value)}
                  onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                  className="flex-1 min-w-[120px] rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-600 outline-none"
                />

                {smartRules.length > 1 && (
                  <button
                    onClick={() => removeRule(rule.id)}
                    className="p-2 text-slate-500 hover:text-rose-400 rounded-lg hover:bg-slate-900"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                onClick={addRule}
                className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 hover:bg-slate-800 px-3 py-2 text-xs font-bold text-purple-400"
              >
                <Plus className="h-4 w-4" />
                <span>Add Rule Condition</span>
              </button>

              <button
                onClick={handleCreateRulePlaylist}
                className="flex items-center gap-2 rounded-2xl bg-purple-600 hover:bg-purple-500 px-6 py-2.5 text-xs font-bold text-white shadow-xl shadow-purple-600/30 active:scale-95 transition-all"
              >
                <Filter className="h-4 w-4" />
                <span>Build Smart Rule Playlist</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {magicMode === 'vibe_search' && (
        /* Semantic Vibe Search Section */
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Search className="h-5 w-5 text-orange-400" />
            <h3 className="text-base font-bold text-white">Semantic Vibe & Mood Search</h3>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            Describe the musical texture, BPM feeling, atmospheric mood, or setting in plain English. Gemini analyzes energy profiles, spectral data, and genres to find the exact sonic match.
          </p>

          {/* Input Bar */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                placeholder="e.g. 'Chill lo-fi beats with rain ambience for deep coding'..."
                value={vibeQuery}
                onChange={(e) => setVibeQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSemanticVibeSearch()}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:border-orange-500 outline-none"
              />
            </div>

            <button
              onClick={() => handleSemanticVibeSearch()}
              disabled={isSearchingVibe || !vibeQuery.trim()}
              className="flex items-center justify-center gap-2 rounded-xl bg-orange-500 hover:bg-orange-600 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-md active:scale-95 transition-all disabled:opacity-50"
            >
              <Sparkles className={`h-4 w-4 ${isSearchingVibe ? 'animate-spin' : ''}`} />
              <span>{isSearchingVibe ? 'Analyzing Audio...' : 'Discover'}</span>
            </button>
          </div>

          {/* Quick Presets */}
          <div className="flex flex-wrap gap-2 pt-1">
            {presetVibes.map((p) => (
              <button
                key={p.label}
                onClick={() => {
                  setVibeQuery(p.prompt);
                  handleSemanticVibeSearch(p.prompt);
                }}
                className="rounded-full border border-slate-800 bg-slate-950 px-3 py-1 text-[11px] text-slate-300 hover:border-orange-500/40 hover:text-white transition-colors"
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
                  <button
                    onClick={handleQueueAllVibes}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
                  >
                    <ListPlus className="h-3.5 w-3.5 text-orange-400" />
                    <span>Queue All</span>
                  </button>
                  <button
                    onClick={() => setIsPlaylistModalOpen(true)}
                    className="flex items-center gap-1.5 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 border border-orange-500/30 px-3 py-1.5 text-xs font-semibold transition-colors"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5 text-orange-400" />
                    <span>Save to Playlist</span>
                  </button>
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
                      className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3 hover:border-orange-500/40 hover:bg-slate-900 transition-all group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={track.coverArt}
                          alt={track.title}
                          loading="lazy"
                          decoding="async"
                          className="h-10 w-10 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-white group-hover:text-orange-400">
                            {track.title}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">{track.artist}</p>
                          <p className="text-[10px] text-orange-300/80 italic line-clamp-1 mt-0.5">
                            {res.matchReason || res.reason || 'Vibe match'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        <span className="rounded-full bg-orange-500/20 px-2 py-0.5 text-[10px] font-bold text-orange-400">
                          {Math.round(typeof res.score === 'number' ? res.score : (res.similarityScore || 0.9) * 100)}%
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            actions.openAddToPlaylistModal(track);
                          }}
                          title="Add to Playlist"
                          className="rounded-lg p-1.5 text-slate-400 hover:text-orange-400 hover:bg-slate-800 transition-colors"
                        >
                          <ListPlus className="h-4 w-4" />
                        </button>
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
      {isPlaylistModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookmarkPlus className="h-5 w-5 text-orange-400" />
                <h3 className="text-base font-bold text-white">
                  {selectedTrackForPlaylist
                    ? `Save "${selectedTrackForPlaylist.title}" to Playlist`
                    : 'Save Classified Vibes to Playlist'}
                </h3>
              </div>
              <button
                onClick={() => {
                  setIsPlaylistModalOpen(false);
                  setSelectedTrackForPlaylist(null);
                }}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              {selectedTrackForPlaylist
                ? `Add this track to an existing playlist or create a new one.`
                : `Add all ${vibeResults.length} suggested tracks to an existing playlist or create a new playlist instantly.`}
            </p>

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
                <button
                  onClick={() => handleSaveToExistingPlaylist(frequentPlaylist.id)}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 transition-all active:scale-95 shrink-0"
                >
                  Quick Add
                </button>
              </div>
            )}

            {/* Create New Playlist Section */}
            <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 p-3.5 space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-orange-300">
                Create New Playlist
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. 'Late Night Coding Vibes'..."
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateAndSavePlaylist()}
                  className="flex-1 rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-orange-500 outline-none"
                />
                <button
                  onClick={handleCreateAndSavePlaylist}
                  disabled={!newPlaylistName.trim()}
                  className="flex items-center gap-1 rounded-lg bg-orange-500 hover:bg-orange-600 px-3.5 py-2 text-xs font-bold text-slate-950 transition-all disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>Create & Save</span>
                </button>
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
                    className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3 hover:border-orange-500/40 hover:bg-slate-800/80 transition-all group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-orange-400 group-hover:bg-orange-500 group-hover:text-slate-950 transition-colors">
                        <Music2 className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-white group-hover:text-orange-400">
                          {pl.name}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {pl.trackIds?.length || 0} tracks
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-orange-400 opacity-0 group-hover:opacity-100 transition-opacity">
                      Add Tracks →
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
