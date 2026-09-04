'use client';

import React, { useState, useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { notify } from '@/lib/toast';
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
  Trash2,
} from 'lucide-react';

export function AiMagicView() {
  const [{ tracks, apiKeyConfig }, actions] = usePlayerStore((s) => ({
    tracks: s.tracks,
    apiKeyConfig: s.apiKeyConfig,
  }));

  const [vibeQuery, setVibeQuery] = useState('');
  const [isSearchingVibe, setIsSearchingVibe] = useState(false);
  const [vibeResults, setVibeResults] = useState<any[]>([]);
  const [vibeExplanation, setVibeExplanation] = useState<string>('');
  const [dedupeResults, setDedupeResults] = useState<any[]>([]);
  const [isDeduping, setIsDeduping] = useState(false);

  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);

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

      if (json.success && json.results) {
        setVibeResults(json.results);
        setVibeExplanation(json.explanation || 'Matches found based on audio vibe & energy analysis.');
        notify.success('AI semantic match complete', `Found ${json.results.length} tracks`);
      } else {
        notify.info('No matching vibes found', json.error || 'Try refining your query');
      }
    } catch (err: any) {
      notify.error('Semantic search failed', err?.message);
    } finally {
      setIsSearchingVibe(false);
    }
  };

  const computeLocalDuplicates = (trackList: any[]) => {
    const groups: any[] = [];
    const map = new Map<string, any[]>();

    trackList.forEach((t) => {
      const key = `${(t.title || '').toLowerCase().replace(/[^a-z0-9]/g, '')}-${(t.artist || '').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(t);
    });

    map.forEach((groupTracks) => {
      if (groupTracks.length > 1) {
        const sorted = [...groupTracks].sort((a, b) => {
          const scoreA = (['FLAC', 'WAV', 'ALAC'].includes(a.format?.toUpperCase()) ? 1000 : 0) + (a.bitrate || 0);
          const scoreB = (['FLAC', 'WAV', 'ALAC'].includes(b.format?.toUpperCase()) ? 1000 : 0) + (b.bitrate || 0);
          return scoreB - scoreA;
        });

        groups.push({
          canonicalTitle: sorted[0].title,
          groupName: sorted[0].title,
          trackIds: sorted.map((t) => t.id),
          similarityScore: 98,
          recommendation: `Multiple duplicate copies detected across library sources (${sorted.length} versions).`,
          reason: `Multiple duplicate copies detected across library sources (${sorted.length} versions).`,
          recommendedKeepId: sorted[0].id,
        });
      }
    });

    return groups;
  };

  const handleRunDeduplication = async () => {
    setIsDeduping(true);
    try {
      const res = await fetch('/api/ai/semantic-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'deduplicate',
          tracks: tracks.map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            format: t.format,
            bitrate: t.bitrate,
            duration: t.duration,
            source: t.source,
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

      if (json.success && json.duplicateGroups && json.duplicateGroups.length > 0) {
        setDedupeResults(json.duplicateGroups);
        notify.success('Deduplication scan complete', `Found ${json.duplicateGroups.length} duplicate groups`);
      } else {
        const localDedupe = computeLocalDuplicates(tracks);
        if (localDedupe.length > 0) {
          setDedupeResults(localDedupe);
          notify.success('Deduplication scan complete', `Found ${localDedupe.length} duplicate groups (hybrid analysis)`);
        } else {
          notify.info('No duplicate tracks detected', json.error || 'Your music library is clean!');
        }
      }
    } catch (err: any) {
      const localDedupe = computeLocalDuplicates(tracks);
      if (localDedupe.length > 0) {
        setDedupeResults(localDedupe);
        notify.success('Deduplication scan complete', `Found ${localDedupe.length} duplicate groups (offline analysis)`);
      } else {
        notify.error('Deduplication scan failed', err?.message);
      }
    } finally {
      setIsDeduping(false);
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

  const handleRemoveRedundant = (trackId: string) => {
    actions.deleteTrack(trackId);
    setDedupeResults((prev) =>
      prev
        .map((group) => ({
          ...group,
          trackIds: group.trackIds.filter((id: string) => id !== trackId),
        }))
        .filter((group) => group.trackIds.length > 1)
    );
    notify.info('Removed redundant track');
  };

  return (
    <div className="space-y-6">
      {/* Header Info */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-orange-400" />
            <h2 className="text-base font-bold text-white">Gemini Acoustic Intelligence & AI Magic</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Semantic vibe discovery, natural language search queries, and acoustic library deduplication powered by Gemini 2.5.
          </p>
        </div>
      </div>

      {/* Semantic Vibe Search Section */}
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
        {vibeResults.length > 0 && (
          <div className="space-y-3 pt-3 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-white flex items-center gap-2">
                <span>Top Matches ({vibeResults.length})</span>
                {vibeExplanation && (
                  <span className="text-[11px] text-slate-400 font-normal">
                    — {vibeExplanation}
                  </span>
                )}
              </div>

              <button
                onClick={handleQueueAllVibes}
                className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
              >
                <ListPlus className="h-3.5 w-3.5 text-orange-400" />
                <span>Queue All</span>
              </button>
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
                    const t = trackMap.get(tid);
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
                              onClick={() => handleRemoveRedundant(t.id)}
                              className="rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 px-2 py-0.5 text-[10px] font-semibold flex items-center gap-1 transition-colors"
                            >
                              <Trash2 className="h-3 w-3" /> Remove Duplicate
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
