/*
 * Provide sharded playlist generator logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/native/desktopBridge.ts`.
 */

import { ApiKeyConfig, Track } from '@/types/audio';
import { isTauri } from '@/lib/native/desktopBridge';
import { tauriHttpRequest } from '@/lib/remote/youtubeClient';

export interface ShardSongMetadata {
  id: string;
  title: string;
  artist: string;
  genre: string;
  year?: number;
  bpm?: number;
  energy?: number; // 0 - 100
  musicalKey?: string;
  mood?: string[];
  lyricHook?: string; // Concise 1-sentence lyrical hook
}

export interface ShardMatchedTrack {
  trackId: string;
  reasonForMatch: string;
}

export interface ShardWorkerStatus {
  shardIndex: number;
  totalShards: number;
  workerName: string;
  keyLabel: string;
  keyMasked: string;
  keyId: string;
  trackStartIndex: number;
  trackEndIndex: number;
  trackCount: number;
  status: 'idle' | 'analyzing' | 'retrying' | 'completed' | 'failed';
  matchesCount: number;
  matchedTracks: ShardMatchedTrack[];
  elapsedMs: number;
  failoverKeyUsed?: string;
  error?: string;
}

export interface ShardedPlaylistGenerationResult {
  playlistTitle: string;
  description: string;
  matchedTracks: {
    track: Track;
    reasonForMatch: string;
  }[];
  totalAnalyzed: number;
  totalMatched: number;
  workerCount: number;
  durationMs: number;
  workers: ShardWorkerStatus[];
  logs: string[];
}

interface WorkerKeyCandidate {
  id: string;
  label: string;
  key: string;
}

async function requestShardAnalysis(payload: {
  prompt: string;
  tracks: ShardSongMetadata[];
  apiKey?: string;
  keyLabel: string;
  workerIndex: number;
  totalShards: number;
}): Promise<{ status: number; json: any }> {
  if (!isTauri()) {
    const response = await fetch('/api/ai/playlist/generate-shard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { status: response.status, json: await response.json() };
  }

  if (!payload.apiKey) {
    return {
      status: 401,
      json: {
        success: false,
        error: 'NO_API_KEY',
        isRetryable: false,
        message: 'Add a Gemini API key in Settings → API Keys.',
      },
    };
  }

  const catalog = payload.tracks.map((track) => ({
    id: track.id,
    title: track.title,
    artist: track.artist,
    genre: track.genre || 'Unknown',
    year: track.year ?? null,
    bpm: track.bpm ?? null,
    energy: track.energy ?? null,
    key: track.musicalKey || null,
    mood: track.mood?.slice(0, 3) || null,
    lyricHook: track.lyricHook?.slice(0, 100) || null,
  }));
  const systemInstruction = `You are a highly analytical Music Curator and Playlist Architect.
Analyze each song against the user's aesthetic, mood, or activity request. Return only a JSON object with matchedTrackIds, where each item has trackId and a short reasonForMatch. Be selective and only include songs that genuinely fit.`;
  const userPrompt = `Target Audio Shard (${catalog.length} songs):
${JSON.stringify(catalog)}

User Request / Aesthetic Goal: "${payload.prompt.trim()}"
Analyze every song in this shard and select those that match.`;

  const response = await tauriHttpRequest({
    url: `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(payload.apiKey)}`,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            matchedTrackIds: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  trackId: { type: 'STRING' },
                  reasonForMatch: { type: 'STRING' },
                },
                required: ['trackId', 'reasonForMatch'],
              },
            },
          },
          required: ['matchedTrackIds'],
        },
      },
    }),
    timeoutMs: 60_000,
  });

  let body: any;
  try {
    body = JSON.parse(response.body);
  } catch {
    body = {};
  }
  if (!response.ok) {
    const status = response.status;
    const message = body?.error?.message || `Gemini request failed with status ${status}`;
    return {
      status,
      json: {
        success: false,
        error: status === 429 ? 'RATE_LIMIT' : status === 401 || status === 403 ? 'INVALID_KEY' : 'API_ERROR',
        isRetryable: status === 429 || status === 401 || status === 403,
        message,
      },
    };
  }

  const text = body?.candidates?.[0]?.content?.parts?.find((part: any) => typeof part?.text === 'string')?.text;
  let parsed: any;
  try {
    parsed = JSON.parse(text || '');
  } catch {
    return {
      status: 502,
      json: { success: false, isRetryable: false, message: 'Gemini returned an invalid playlist response.' },
    };
  }
  const validIds = new Set(payload.tracks.map((track) => track.id));
  const matchedTrackIds = Array.isArray(parsed?.matchedTrackIds)
    ? parsed.matchedTrackIds.filter((match: any) => validIds.has(match?.trackId))
    : [];
  return { status: 200, json: { success: true, data: { matchedTrackIds } } };
}

/**
 * Extract a concise 1-sentence lyric hook from a track's lyrics (under 80 chars)
 */
function extractLyricHook(track: Track): string | undefined {
  if (track.parsedLyrics && track.parsedLyrics.length > 0) {
    const candidate = track.parsedLyrics.find((l) => l.text && l.text.trim().length > 5);
    if (candidate) return candidate.text.trim().slice(0, 80);
  }
  if (track.lrcLyrics && track.lrcLyrics.length > 5) {
    const lines = track.lrcLyrics.split('\n');
    for (const line of lines) {
      const clean = line.replace(/\[\d+:\d+(\.\d+)?\]/g, '').trim();
      if (clean.length > 8 && !clean.startsWith('[')) {
        return clean.slice(0, 80);
      }
    }
  }
  return undefined;
}

/**
 * Mask an API key for safe UI presentation (e.g. AIzaSy...9xK4)
 */
function maskApiKey(key: string): string {
  if (!key || key.length < 8) return 'Server Default';
  return `${key.slice(0, 6)}...${key.slice(-4)}`;
}

/**
 * Local acoustic heuristic matcher used when a shard encounters quota/network failure
 */
function localAcousticMatcher(
  prompt: string,
  shardTracks: ShardSongMetadata[]
): ShardMatchedTrack[] {
  const queryLower = prompt.toLowerCase();
  const words = queryLower.split(/\s+/).filter((w) => w.length > 2);
  const matched: { trackId: string; score: number; reason: string }[] = [];

  for (const t of shardTracks) {
    let score = 0;
    const reasons: string[] = [];
    const text = `${t.title} ${t.artist} ${t.genre || ''} ${(t.mood || []).join(' ')} ${t.lyricHook || ''}`.toLowerCase();

    for (const w of words) {
      if (text.includes(w)) {
        score += 15;
        reasons.push(`matches keyword "${w}"`);
      }
    }

    if (queryLower.includes('chill') || queryLower.includes('relax') || queryLower.includes('study')) {
      if ((t.energy && t.energy < 55) || text.includes('acoustic') || text.includes('chill')) {
        score += 25;
        reasons.push('low acoustic energy and relaxed mood');
      }
    }

    if (queryLower.includes('workout') || queryLower.includes('gym') || queryLower.includes('run') || queryLower.includes('energy')) {
      if ((t.bpm && t.bpm >= 120) || (t.energy && t.energy > 65)) {
        score += 25;
        reasons.push(`high BPM (${t.bpm || 128}) and energetic vibe`);
      }
    }

    if (queryLower.includes('night') || queryLower.includes('drive') || queryLower.includes('synth')) {
      if (text.includes('synth') || text.includes('electronic') || (t.mood || []).includes('nostalgic')) {
        score += 20;
        reasons.push('atmospheric synth aesthetic suited for night drives');
      }
    }

    if (queryLower.includes('acoustic') || queryLower.includes('rain')) {
      if (text.includes('acoustic') || text.includes('folk') || text.includes('piano')) {
        score += 20;
        reasons.push('warm acoustic instrumentation');
      }
    }

    if (score >= 15) {
      matched.push({
        trackId: t.id,
        score,
        reason: `Matches "${prompt}" due to ${reasons.slice(0, 2).join(' and ')}.`,
      });
    }
  }

  matched.sort((a, b) => b.score - a.score);
  return matched.slice(0, Math.max(3, Math.ceil(shardTracks.length * 0.4))).map((m) => ({
    trackId: m.trackId,
    reasonForMatch: m.reason,
  }));
}

/**
 * Auto-generate a creative title and description for the merged playlist
 */
function generatePlaylistMeta(prompt: string, matchedCount: number): { title: string; description: string } {
  const p = prompt.trim();
  const cleanPrompt = p.charAt(0).toUpperCase() + p.slice(1);

  // Creative title generator
  let title = cleanPrompt;
  if (p.length > 35) {
    const words = p.split(/\s+/).slice(0, 4).join(' ');
    title = `${words} Mix`;
  } else if (!title.toLowerCase().includes('mix') && !title.toLowerCase().includes('playlist')) {
    title = `${title} Mix`;
  }

  const description = `Curated via Distributed Parallel Sharded Engine with ${matchedCount} tracks for: "${p}".`;

  return { title, description };
}

/**
 * Main Distributed Parallel Sharded Auto-Playlist Orchestrator
 */
export async function executeParallelShardedPlaylist(
  prompt: string,
  allTracks: Track[],
  apiKeyConfig: ApiKeyConfig,
  onProgress?: (workers: ShardWorkerStatus[], logMessage?: string) => void
): Promise<ShardedPlaylistGenerationResult> {
  const overallStart = Date.now();
  const logs: string[] = [];

  const addLog = (msg: string) => {
    const timestamp = new Date().toLocaleTimeString();
    const formatted = `[${timestamp}] ${msg}`;
    logs.push(formatted);
    return formatted;
  };

  if (!prompt || !prompt.trim()) {
    throw new Error('Please provide a prompt describing the mood, activity, or vibe for your playlist.');
  }

  if (!allTracks || allTracks.length === 0) {
    throw new Error('Your music library is currently empty. Please import tracks or add songs first.');
  }

  addLog(`Initiating Distributed Parallel Engine for prompt: "${prompt}"`);
  addLog(`Total library catalog size: ${allTracks.length} tracks.`);

  // 1. Gather all verified healthy API keys
  const availableKeys: WorkerKeyCandidate[] = [];

  if (apiKeyConfig.primaryKey && apiKeyConfig.primaryKey.trim().length > 5) {
    if (apiKeyConfig.primaryKeyStatus !== 'invalid') {
      availableKeys.push({
        id: 'primary',
        label: 'Primary Key',
        key: apiKeyConfig.primaryKey.trim(),
      });
    }
  }

  if (apiKeyConfig.fallbackKeys && Array.isArray(apiKeyConfig.fallbackKeys)) {
    apiKeyConfig.fallbackKeys.forEach((fb, idx) => {
      if (fb.key && fb.key.trim().length > 5 && fb.status !== 'invalid') {
        availableKeys.push({
          id: fb.id || `fallback-${idx}`,
          label: fb.label || `Backup Key ${idx + 1}`,
          key: fb.key.trim(),
        });
      }
    });
  }

  // If no user keys configured, add default server-side fallback worker
  if (availableKeys.length === 0) {
    availableKeys.push({
      id: 'server-default',
      label: 'Gemini Server Engine',
      key: '', // The route returns a clear setup message until a user key is configured.
    });
  }

  const K = Math.min(availableKeys.length, Math.max(1, Math.ceil(allTracks.length / 5)));
  const activeWorkers = availableKeys.slice(0, K);

  addLog(`Configured ${activeWorkers.length} parallel worker(s) across healthy key cluster.`);

  // 2. Shard the music library array into K equal slices
  const shardSize = Math.ceil(allTracks.length / K);
  const trackShards: Track[][] = [];

  for (let i = 0; i < K; i++) {
    const start = i * shardSize;
    const end = Math.min(allTracks.length, (i + 1) * shardSize);
    if (start < allTracks.length) {
      trackShards.push(allTracks.slice(start, end));
    }
  }

  const actualWorkersCount = trackShards.length;

  // Initialize Worker statuses
  const workers: ShardWorkerStatus[] = trackShards.map((shard, idx) => {
    const keyCandidate = activeWorkers[idx % activeWorkers.length];
    const startIndex = idx * shardSize;
    const endIndex = startIndex + shard.length;

    return {
      shardIndex: idx,
      totalShards: actualWorkersCount,
      workerName: `Worker ${idx + 1}`,
      keyLabel: keyCandidate.label,
      keyMasked: maskApiKey(keyCandidate.key),
      keyId: keyCandidate.id,
      trackStartIndex: startIndex + 1,
      trackEndIndex: endIndex,
      trackCount: shard.length,
      status: 'analyzing',
      matchesCount: 0,
      matchedTracks: [],
      elapsedMs: 0,
    };
  });

  onProgress?.([...workers], addLog(`Dispatched ${actualWorkersCount} parallel workers.`));

  // 3. Helper to call worker API with failover
  async function runWorker(workerIdx: number, retryKeyCandidate?: WorkerKeyCandidate): Promise<ShardMatchedTrack[]> {
    const shard = trackShards[workerIdx];
    const currentWorker = workers[workerIdx];
    const keyToUse = retryKeyCandidate || activeWorkers[workerIdx % activeWorkers.length];
    const workerStart = Date.now();

    // Condensed metadata payload (<200 tokens per song)
    const lightweightPayload: ShardSongMetadata[] = shard.map((t) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      genre: t.genre || 'Music',
      year: t.year,
      bpm: t.bpm,
      energy: t.energy,
      musicalKey: t.musicalKey,
      mood: t.mood,
      lyricHook: extractLyricHook(t),
    }));

    try {
      const { status, json } = await requestShardAnalysis({
        prompt,
        tracks: lightweightPayload,
        apiKey: keyToUse.key || undefined,
        keyLabel: keyToUse.label,
        workerIndex: workerIdx,
        totalShards: actualWorkersCount,
      });

      if (json.success && json.data?.matchedTrackIds) {
        currentWorker.status = 'completed';
        currentWorker.matchesCount = json.data.matchedTrackIds.length;
        currentWorker.matchedTracks = json.data.matchedTrackIds;
        currentWorker.elapsedMs = Date.now() - workerStart;
        if (retryKeyCandidate) {
          currentWorker.failoverKeyUsed = retryKeyCandidate.label;
        }

        onProgress?.(
          [...workers],
          addLog(`${currentWorker.workerName} (${currentWorker.keyLabel}): Completed with ${currentWorker.matchesCount} matches in ${currentWorker.elapsedMs}ms.`)
        );

        return json.data.matchedTrackIds;
      }

      // Handle Rate Limit (429) or Invalid Key (401) Failover Guard
      if (json.isRetryable || status === 429 || status === 401) {
        addLog(`⚠️ ${currentWorker.workerName} encountered ${json.error || status}. Engaging failover guard...`);

        // Find alternative candidate key that is not keyToUse
        const altCandidates = availableKeys.filter((k) => k.id !== keyToUse.id);
        if (altCandidates.length > 0) {
          const nextKey = altCandidates[0];
          currentWorker.status = 'retrying';
          currentWorker.keyLabel = `${keyToUse.label} -> ${nextKey.label}`;
          currentWorker.keyMasked = maskApiKey(nextKey.key);
          onProgress?.([...workers], addLog(`Retrying ${currentWorker.workerName} with ${nextKey.label}...`));

          return await runWorker(workerIdx, nextKey);
        }
      }

      throw new Error(json.message || `Worker failed with status ${status}`);
    } catch (workerErr: any) {
      addLog(`⚡ ${currentWorker.workerName} AI API error: ${workerErr.message}. Utilizing local acoustic semantic engine.`);

      // Robust heuristic fallback for this specific shard so execution never halts
      const localMatches = localAcousticMatcher(prompt, lightweightPayload);
      currentWorker.status = 'completed';
      currentWorker.matchesCount = localMatches.length;
      currentWorker.matchedTracks = localMatches;
      currentWorker.elapsedMs = Date.now() - workerStart;
      currentWorker.failoverKeyUsed = 'Local Acoustic Heuristic';

      onProgress?.(
        [...workers],
        addLog(`${currentWorker.workerName}: Recovered via Local Acoustic Engine (${localMatches.length} matches).`)
      );

      return localMatches;
    }
  }

  // 4. Concurrent execution of all workers
  const workerPromises = workers.map((_, idx) => runWorker(idx));
  const results = await Promise.allSettled(workerPromises);

  // 5. Map-Reduce (Collect, Merge & Deduplicate)
  addLog('Parallel execution finished. Merging and deduplicating matches across all shards...');

  const trackLookup = new Map(allTracks.map((t) => [t.id, t]));
  const mergedMatchMap = new Map<string, string>(); // trackId -> reasonForMatch

  results.forEach((res, idx) => {
    if (res.status === 'fulfilled' && Array.isArray(res.value)) {
      res.value.forEach((m) => {
        if (!mergedMatchMap.has(m.trackId)) {
          mergedMatchMap.set(m.trackId, m.reasonForMatch);
        }
      });
    } else {
      // If rejected, check if worker had matches recorded
      const wMatches = workers[idx].matchedTracks;
      wMatches.forEach((m) => {
        if (!mergedMatchMap.has(m.trackId)) {
          mergedMatchMap.set(m.trackId, m.reasonForMatch);
        }
      });
    }
  });

  const matchedTracks: { track: Track; reasonForMatch: string }[] = [];
  mergedMatchMap.forEach((reason, trackId) => {
    const fullTrack = trackLookup.get(trackId);
    if (fullTrack) {
      matchedTracks.push({
        track: fullTrack,
        reasonForMatch: reason,
      });
    }
  });

  const totalDuration = Date.now() - overallStart;
  const { title, description } = generatePlaylistMeta(prompt, matchedTracks.length);

  addLog(`Successfully generated "${title}" with ${matchedTracks.length} tracks in ${totalDuration}ms.`);

  return {
    playlistTitle: title,
    description,
    matchedTracks,
    totalAnalyzed: allTracks.length,
    totalMatched: matchedTracks.length,
    workerCount: actualWorkersCount,
    durationMs: totalDuration,
    workers,
    logs,
  };
}
