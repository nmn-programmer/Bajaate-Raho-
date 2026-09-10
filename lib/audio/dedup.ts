/**
 * Deduplication & Audio Quality Scoring Engine for Bajaate Raho!
 * Provides unified, deterministic scoring for choosing the best audio copy
 * across bitrates, lossless formats, and file signatures.
 */

export interface TrackLike {
  id: string;
  title: string;
  artist: string;
  format?: string;
  bitrate?: number;
  duration?: number;
  source?: string;
  [key: string]: any;
}

export interface DuplicateCluster {
  canonicalTitle: string;
  groupName: string;
  trackIds: string[];
  similarityScore: number;
  recommendation: string;
  reason: string;
  recommendedKeepId: string;
  qualityComparison?: Array<{
    id: string;
    format: string;
    bitrate: number;
    score: number;
    isKeeper: boolean;
  }>;
}

const LOSSLESS_FORMATS = new Set(['FLAC', 'WAV', 'ALAC', 'AIFF', 'APE']);
const HIGH_RES_FORMATS = new Set(['M4A', 'AAC', 'OGG', 'OPUS']);

/**
 * Deterministically scores a track's audio fidelity based on format and bitrate.
 * Higher score = higher quality audio file.
 */
export function scoreTrackQuality(track: Partial<TrackLike>): number {
  let score = 0;
  const formatUpper = (track.format || '').toUpperCase().trim();
  const bitrate = typeof track.bitrate === 'number' && !isNaN(track.bitrate) ? track.bitrate : 0;

  // 1. Format-tier baseline bonuses
  if (LOSSLESS_FORMATS.has(formatUpper)) {
    score += 10000; // Lossless baseline
  } else if (HIGH_RES_FORMATS.has(formatUpper)) {
    score += 2000;
  } else if (formatUpper === 'MP3') {
    score += 1000;
  }

  // 2. Bitrate contribution (normalized: 320 kbps = 320000 bps)
  // If bitrate is in kbps (e.g. 320), scale up to bps
  const normalizedBitrate = bitrate > 0 && bitrate < 1000 ? bitrate * 1000 : bitrate;
  score += normalizedBitrate;

  // 3. Prefer local files over temporary stream rips if quality is tied
  if (track.source === 'local') {
    score += 50;
  }

  return score;
}

/**
 * Returns the single best quality track from an array of tracks.
 */
export function selectBestQualityTrack<T extends TrackLike>(tracks: T[]): T | null {
  if (!tracks || tracks.length === 0) return null;
  if (tracks.length === 1) return tracks[0];

  const sorted = [...tracks].sort((a, b) => scoreTrackQuality(b) - scoreTrackQuality(a));
  return sorted[0];
}

/**
 * Normalizes title and artist into a canonical grouping key.
 */
export function computeDedupKey(title: string = '', artist: string = ''): string {
  const cleanT = (title || '')
    .toLowerCase()
    .replace(/\s*[\(\[].*?[\)\]]/g, '') // strip brackets like (Official Video), [Remastered]
    .replace(/[^a-z0-9]/g, '');
  const cleanA = (artist || '')
    .toLowerCase()
    .replace(/\s*[\(\[].*?[\)\]]/g, '')
    .replace(/[^a-z0-9]/g, '');
  return `${cleanT}___${cleanA}`;
}

/**
 * Computes deterministic duplicate groups using exact & fuzzy metadata clustering
 * and selects the highest-fidelity copy as recommendedKeepId.
 */
export function computeDeterministicDuplicates<T extends TrackLike>(trackList: T[]): DuplicateCluster[] {
  if (!trackList || trackList.length < 2) return [];

  const groups: DuplicateCluster[] = [];
  const map = new Map<string, T[]>();

  trackList.forEach((t) => {
    const key = computeDedupKey(t.title, t.artist);
    if (!key || key === '___') return;
    if (!map.has(key)) {
      map.set(key, []);
    }
    map.get(key)!.push(t);
  });

  map.forEach((groupTracks) => {
    if (groupTracks.length > 1) {
      // Sort by audio quality: lossless first, then highest bitrate
      const sorted = [...groupTracks].sort((a, b) => scoreTrackQuality(b) - scoreTrackQuality(a));
      const keeper = sorted[0];

      const keeperFormat = (keeper.format || 'AUDIO').toUpperCase();
      const keeperBitrateKbps = keeper.bitrate
        ? Math.round(keeper.bitrate > 1000 ? keeper.bitrate / 1000 : keeper.bitrate)
        : null;

      const reason = `Found ${sorted.length} duplicate copies. Recommend keeping "${keeper.title}" (${keeperFormat}${keeperBitrateKbps ? ` @ ${keeperBitrateKbps}kbps` : ''}) for highest acoustic fidelity.`;

      groups.push({
        canonicalTitle: keeper.title,
        groupName: `${keeper.title} by ${keeper.artist || 'Unknown'}`,
        trackIds: sorted.map((t) => t.id),
        similarityScore: 98,
        recommendation: reason,
        reason,
        recommendedKeepId: keeper.id,
        qualityComparison: sorted.map((t) => ({
          id: t.id,
          format: t.format || 'Unknown',
          bitrate: t.bitrate || 0,
          score: scoreTrackQuality(t),
          isKeeper: t.id === keeper.id,
        })),
      });
    }
  });

  return groups;
}

/**
 * Enriches and validates duplicate clusters (from AI or local heuristic)
 * by rigorously calculating the best keeper ID using deterministic audio fidelity scoring.
 */
export function enrichDuplicateGroupsWithQuality(
  clusters: any[],
  catalogOrMap: TrackLike[] | Map<string, TrackLike>
): DuplicateCluster[] {
  if (!clusters || clusters.length === 0) return [];

  const trackMap = catalogOrMap instanceof Map
    ? catalogOrMap
    : new Map<string, TrackLike>(catalogOrMap.map((t) => [t.id, t]));

  const enriched: DuplicateCluster[] = [];

  for (const cluster of clusters) {
    const rawIds: string[] = Array.isArray(cluster.trackIds) ? cluster.trackIds : [];
    // Only keep track IDs that actually exist in the catalog
    const validTracks: TrackLike[] = [];
    for (const id of rawIds) {
      const tr = trackMap.get(id);
      if (tr) validTracks.push(tr);
    }

    if (validTracks.length < 2) {
      // If after filtering there aren't at least 2 duplicates, skip this cluster
      continue;
    }

    // Sort valid tracks deterministically by audio fidelity
    const sorted = [...validTracks].sort((a, b) => scoreTrackQuality(b) - scoreTrackQuality(a));
    const bestKeeper = sorted[0];

    const keeperFormat = (bestKeeper.format || 'AUDIO').toUpperCase();
    const keeperBitrateKbps = bestKeeper.bitrate
      ? Math.round(bestKeeper.bitrate > 1000 ? bestKeeper.bitrate / 1000 : bestKeeper.bitrate)
      : null;

    const recommendation = cluster.recommendation ||
      `Keep highest quality version (${keeperFormat}${keeperBitrateKbps ? ` @ ${keeperBitrateKbps}kbps` : ''}).`;

    enriched.push({
      canonicalTitle: cluster.canonicalTitle || bestKeeper.title,
      groupName: cluster.groupName || `${bestKeeper.title} by ${bestKeeper.artist}`,
      trackIds: sorted.map((t) => t.id),
      similarityScore: typeof cluster.similarityScore === 'number' ? cluster.similarityScore : 96,
      recommendation,
      reason: cluster.reason || recommendation,
      recommendedKeepId: bestKeeper.id,
      qualityComparison: sorted.map((t) => ({
        id: t.id,
        format: t.format || 'Unknown',
        bitrate: t.bitrate || 0,
        score: scoreTrackQuality(t),
        isKeeper: t.id === bestKeeper.id,
      })),
    });
  }

  return enriched;
}
