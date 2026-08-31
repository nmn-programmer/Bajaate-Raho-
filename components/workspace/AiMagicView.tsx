'use client';

import React, { useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import {
  Sparkles,
  Search,
  Radio,
  Copy,
  Zap,
  ListPlus,
  Play,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Flame,
  Moon,
  Coffee,
  Heart,
} from 'lucide-react';

export function AiMagicView() {
  const [state, actions] = usePlayerStore();
  const [vibeQuery, setVibeQuery] = useState('');
  const [isSearchingVibe, setIsSearchingVibe] = useState(false);
  const [vibeResults, setVibeResults] = useState<any[]>([]);
  const [vibeExplanation, setVibeExplanation] = useState<string>('');
  const [dedupeResults, setDedupeResults] = useState<any[]>([]);
  const [isDeduping, setIsDeduping] = useState(false);

  const presetVibes = [
    { label: '🔥 High Energy Gym Peak', prompt: 'Fast-paced, high energy EDM and bass drops for max workout power' },
    { label: '🌙 Late Night Neon Drive', prompt: 'Moody synthwave and electronic retro wave with dark atmospheric basslines' },
    { label: '☕ Rainy Lofi Beats & Sitar', prompt: 'Calm fusion of acoustic strings, sitar, and mellow chillhop beats' },
    { label: '✨ Soulful Indie Vocals', prompt: 'Emotive acoustic vocal melodies with warm reverb and rich dynamics' },
  ];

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
          tracks: state.tracks.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            genre: t.genre,
            bpm: t.bpm,
            energy: t.energy,
            mood: t.mood,
          })),
          keyConfig: state.apiKeyConfig,
        }),
      });

      const json = await res.json();
      if (json.success && json.results) {
        setVibeResults(json.results);
        setVibeExplanation(json.explanation || 'Matches found based on audio vibe & energy analysis.');
      }
    } catch (err) {
      console.error('Semantic search error:', err);
    } finally {
      setIsSearchingVibe(false);
    }
  };

  const handleRunDeduplication = async () => {
    setIsDeduping(true);
    try {
      const res = await fetch('/api/ai/semantic-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'deduplicate',
          tracks: state.tracks.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            format: t.format,
            bitrate: t.bitrate,
            remotePath: t.remotePath,
          })),
          keyConfig: state.apiKeyConfig,
        }),
      });

      const json = await res.json();
      if (json.success && json.duplicateGroups) {
        setDedupeResults(json.duplicateGroups);
      }
    } catch (err) {
      console.error('Deduplication scan error:', err);
    } finally {
      setIsDeduping(false);
    }
  };

  const handleCreateVibePlaylist = async () => {
    if (vibeResults.length === 0) return;
    const trackIds = vibeResults.map((r) => r.trackId);
    const pl = await actions.createPlaylist(
      `AI Vibe: ${vibeQuery.slice(0, 24) || 'Smart Mix'}`,
      vibeExplanation || 'Generated dynamically by Gemini 3.5 Pro Semantic Matcher',
      trackIds
    );
    actions.setActiveTab('playlists');
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-orange-500/30 bg-gradient-to-br from-orange-950/40 via-slate-900/90 to-pink-950/40 p-6 sm:p-8 shadow-2xl">
        <div className="relative z-10 max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-orange-500/20 border border-orange-500/40 px-3 py-1 text-xs font-bold text-orange-400">
            <Sparkles className="h-3.5 w-3.5" />
            AI Audio Intelligence Suite
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Discover, Deduplicate & Fingerprint with Gemini
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Search your remote library using natural language vibes, find duplicate tracks across storage drives, and identify unlabeled rips in seconds.
          </p>
        </div>

        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-gradient-to-l from-orange-500/10 to-transparent pointer-events-none" />
      </div>

      {/* Semantic Vibe Search Section */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Radio className="h-5 w-5 text-orange-400" />
            <h3 className="text-base font-bold text-white">Semantic Vibe & Mood Explorer</h3>
          </div>
          <span className="text-[11px] text-slate-400 font-mono">Gemini 3.5 Model</span>
        </div>

        {/* Input Bar */}
        <div className="flex flex-col sm:flex-row items-center gap-2">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Describe your current vibe (e.g. 'Chill sunset rooftop with warm piano chords')..."
              value={vibeQuery}
              onChange={(e) => setVibeQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSemanticVibeSearch()}
              className="w-full rounded-xl bg-slate-950/80 border border-slate-800 py-2.5 pl-10 pr-4 text-xs text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
            />
          </div>
          <button
            onClick={() => handleSemanticVibeSearch()}
            disabled={isSearchingVibe || !vibeQuery.trim()}
            className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-orange-500/20 active:scale-95 transition-all disabled:opacity-50"
          >
            <Sparkles className={`h-4 w-4 ${isSearchingVibe ? 'animate-spin' : ''}`} />
            <span>{isSearchingVibe ? 'Analyzing Vibes...' : 'Match Vibes'}</span>
          </button>
        </div>

        {/* Preset Chips */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-slate-500 font-semibold">Quick Prompts:</span>
          {presetVibes.map((p) => (
            <button
              key={p.label}
              onClick={() => {
                setVibeQuery(p.prompt);
                handleSemanticVibeSearch(p.prompt);
              }}
              className="rounded-xl border border-slate-800 bg-slate-950/60 hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Results */}
        {vibeResults.length > 0 && (
          <div className="mt-4 space-y-3 pt-3 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-orange-400">
                  Vibe Match Results ({vibeResults.length})
                </h4>
                {vibeExplanation && (
                  <p className="text-xs text-slate-400 mt-0.5">{vibeExplanation}</p>
                )}
              </div>
              <button
                onClick={handleCreateVibePlaylist}
                className="flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-xs font-bold text-orange-400 border border-orange-500/30 transition-all"
              >
                <ListPlus className="h-4 w-4" />
                Save as AI Playlist
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {vibeResults.map((res) => {
                const track = state.tracks.find((t) => t.id === res.trackId);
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
                        className="h-10 w-10 shrink-0 rounded-lg object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-white group-hover:text-orange-400">
                          {track.title}
                        </p>
                        <p className="truncate text-[11px] text-slate-400">{track.artist}</p>
                        <p className="text-[10px] text-orange-300/80 italic line-clamp-1 mt-0.5">
                          {res.matchReason}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right ml-2">
                      <span className="rounded-full bg-orange-500/20 px-2 py-0.5 text-[10px] font-bold text-orange-400">
                        {Math.round((res.similarityScore || 0.9) * 100)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Library Deduplication Section */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Copy className="h-5 w-5 text-rose-400" />
            <h3 className="text-base font-bold text-white">Smart Audio Deduplication</h3>
          </div>
          <button
            onClick={handleRunDeduplication}
            disabled={isDeduping}
            className="flex items-center gap-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-md active:scale-95 transition-all disabled:opacity-50"
          >
            <Sparkles className={`h-3.5 w-3.5 ${isDeduping ? 'animate-spin' : ''}`} />
            <span>{isDeduping ? 'Scanning Library...' : 'Scan For Duplicates'}</span>
          </button>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed">
          Gemini identifies duplicate recordings across local folders, WebDAV, and S3 mounts by comparing acoustic signatures, track titles, bitrates, and file metadata.
        </p>

        {dedupeResults.length > 0 ? (
          <div className="space-y-3 pt-2">
            {dedupeResults.map((group, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-rose-500/30 bg-slate-950/60 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                    Duplicate Group: &quot;{group.canonicalTitle}&quot;
                  </span>
                  <span className="text-[11px] text-slate-400">{group.reason}</span>
                </div>

                <div className="space-y-1.5">
                  {group.trackIds.map((tid: string) => {
                    const t = state.tracks.find((item) => item.id === tid);
                    if (!t) return null;
                    const isRecommended = tid === group.recommendedKeepId;

                    return (
                      <div
                        key={tid}
                        className={`flex items-center justify-between rounded-lg p-2 text-xs ${
                          isRecommended
                            ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-200'
                            : 'bg-slate-900/60 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">{t.title}</span>
                          <span className="text-[10px] uppercase font-bold text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded">
                            {t.format} {t.bitrate ? `${t.bitrate}k` : ''}
                          </span>
                          <span className="text-[10px] text-slate-400">({t.source})</span>
                        </div>

                        <div>
                          {isRecommended ? (
                            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" /> Recommended Keep
                            </span>
                          ) : (
                            <button
                              onClick={() => {
                                // Keep only canonical
                              }}
                              className="rounded bg-slate-800 hover:bg-slate-700 px-2 py-0.5 text-[10px] text-slate-300"
                            >
                              Redundant
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-slate-500 text-xs">
            No duplicate scans run yet. Click &quot;Scan For Duplicates&quot; above.
          </div>
        )}
      </div>
    </div>
  );
}
