/**
 * SmartIdentificationManager
 * Complete, zero-cost, client-side metadata and audio resolution module.
 *
 * Implements the strict 5-stage sequential workflow:
 * [Stage 1: Tag Extraction & String Normalization]
 *     │
 *     ▼
 * [Stage 2: Metadata & Artwork Resolution (Spotify / MusicBrainz / Deezer / iTunes)]
 *     │
 *     ▼
 * [Stage 3: Audio Source Matching & Duration Verification (YouTube/Invidious/Piped ±5s)]
 *     │
 *     ▼
 * [Stage 4: Synced Lyrics Engine (LRCLIB & Fallbacks)]
 *     │
 *     ▼
 * [Stage 5: Unified Cache & Store Output (MD5 key-indexed in IndexedDB)]
 */

import {
  IdentificationInput,
  IdentificationStage,
  NormalizedMetadata,
  ResolvedMetadata,
  MatchedAudioSource,
  ResolvedLyrics,
  SmartIdentificationResult,
  StageStatus,
} from './types';
import {
  extractAndNormalizeStage1,
  generateSmartIdCacheKey,
} from './normalization';
import {
  resolveMetadataCascading,
  matchAudioSourceStage3,
  resolveSyncedLyricsStage4,
  queryItunesPublic,
  querySpotifyPublic,
  queryYouTubeMusic,
  queryYouTubeMusicCandidates,
} from './connectors';
import { audioStorage } from '@/lib/storage/indexedDb';
import { Track } from '@/types/audio';
import { writeId3v2TagsToAudio, parseLrcLyrics } from '@/lib/audio/tagParser';

export class SmartIdentificationManager {
  private static instance: SmartIdentificationManager | null = null;
  private memoryCache: Map<string, SmartIdentificationResult> = new Map();
  private debounceTimers: Map<string, NodeJS.Timeout> = new Map();

  public static getInstance(): SmartIdentificationManager {
    if (!SmartIdentificationManager.instance) {
      SmartIdentificationManager.instance = new SmartIdentificationManager();
    }
    return SmartIdentificationManager.instance;
  }

  /**
   * Fast memory and IndexedDB cache lookup without triggering network resolution
   */
  public async getCachedResult(
    input: IdentificationInput
  ): Promise<SmartIdentificationResult | null> {
    try {
      const normalized = extractAndNormalizeStage1({
        filename: input.filename,
        rawQuery: input.rawQuery,
        title: input.title,
        artist: input.artist,
        album: input.album,
        duration: input.duration,
        arrayBuffer: input.arrayBuffer,
      });

      const cacheKey = generateSmartIdCacheKey(
        normalized.cleanedArtist,
        normalized.cleanedTitle,
        normalized.extractedDuration
      );

      // Memory Cache hit
      if (this.memoryCache.has(cacheKey)) {
        const cached = this.memoryCache.get(cacheKey)!;
        return {
          ...cached,
          fromCache: true,
          trackId: input.trackId || cached.trackId,
        };
      }

      // IndexedDB hit
      const stored = await audioStorage.getCachedSmartIdentification(cacheKey);
      if (stored) {
        this.memoryCache.set(cacheKey, stored);
        return {
          ...stored,
          fromCache: true,
          trackId: input.trackId || stored.trackId,
        };
      }
    } catch {
      // cache lookup failure is non-fatal
    }
    return null;
  }

  /**
   * Main 5-Stage Sequential Pipeline for a single track or file
   */
  public async identifyTrack(
    input: IdentificationInput,
    options: {
      skipCache?: boolean;
      onStageChange?: (stage: IdentificationStage, status: StageStatus) => void;
    } = {}
  ): Promise<SmartIdentificationResult> {
    const startTime = Date.now();
    const stageErrors: Partial<Record<IdentificationStage, string>> = {};

    const stageStatuses: Record<IdentificationStage, StageStatus> = {
      1: 'pending',
      2: 'pending',
      3: 'pending',
      4: 'pending',
      5: 'pending',
    };

    const updateStage = (stage: IdentificationStage, status: StageStatus) => {
      stageStatuses[stage] = status;
      if (options.onStageChange) {
        options.onStageChange(stage, status);
      }
    };

    // ========================================================================
    // STAGE 1: Tag Extraction & String Normalization
    // ========================================================================
    updateStage(1, 'running');
    let normalized: NormalizedMetadata;

    try {
      normalized = extractAndNormalizeStage1({
        filename: input.filename,
        rawQuery: input.rawQuery,
        title: input.title,
        artist: input.artist,
        album: input.album,
        duration: input.duration,
        arrayBuffer: input.arrayBuffer,
      });
      updateStage(1, 'completed');
    } catch (err: any) {
      stageErrors[1] = err?.message || 'Stage 1 normalization failed';
      updateStage(1, 'failed');
      normalized = {
        rawInput: input.rawQuery || input.title || 'Unknown',
        cleanedTitle: input.title || 'Unknown Title',
        cleanedArtist: input.artist || 'Unknown Artist',
        hasId3Tags: false,
        detectedDelimiters: [],
        noiseRemoved: [],
      };
    }

    // Determine deterministic cache key: MD5(Artist + Title + Duration)
    const cacheKey = generateSmartIdCacheKey(
      normalized.cleanedArtist,
      normalized.cleanedTitle,
      normalized.extractedDuration
    );

    // Check caches (Memory -> IndexedDB) unless skipCache is requested
    if (!options.skipCache) {
      // Memory hit
      if (this.memoryCache.has(cacheKey)) {
        const cached = this.memoryCache.get(cacheKey)!;
        return {
          ...cached,
          fromCache: true,
          trackId: input.trackId || cached.trackId,
        };
      }

      // IndexedDB hit
      try {
        const stored = await audioStorage.getCachedSmartIdentification(cacheKey);
        if (stored) {
          this.memoryCache.set(cacheKey, stored);
          return {
            ...stored,
            fromCache: true,
            trackId: input.trackId || stored.trackId,
          };
        }
      } catch (e) {
        console.warn('Cache lookup failed, proceeding to live identification:', e);
      }
    }

    // ========================================================================
    // STAGE 2: Metadata & Artwork Resolution (Spotify -> MB -> iTunes/Deezer)
    // ========================================================================
    updateStage(2, 'running');
    let metadata: ResolvedMetadata;

    try {
      metadata = await resolveMetadataCascading(
        normalized.cleanedTitle,
        normalized.cleanedArtist,
        normalized.extractedDuration
      );

      // If existing cover art was supplied and remote resolution didn't yield artwork, preserve it
      if (!metadata.artwork && input.existingCoverArt) {
        metadata.artwork = {
          url: input.existingCoverArt,
          width: 500,
          height: 500,
          source: 'itunes',
          isHighRes: false,
        };
      }

      updateStage(2, 'completed');
    } catch (err: any) {
      stageErrors[2] = err?.message || 'Stage 2 metadata resolution failed';
      updateStage(2, 'failed');
      metadata = {
        title: normalized.cleanedTitle,
        artist: normalized.cleanedArtist,
        album: normalized.cleanedAlbum || normalized.cleanedTitle,
        artists: [normalized.cleanedArtist],
        artwork: input.existingCoverArt
          ? {
              url: input.existingCoverArt,
              width: 500,
              height: 500,
              source: 'itunes',
              isHighRes: false,
            }
          : null,
        sourceProvider: 'itunes',
        sourceConfidence: 30,
      };
    }

    // ========================================================================
    // STAGE 3: Audio Source Matching & Duration Verification (YouTube/YTM)
    // ========================================================================
    updateStage(3, 'running');
    let audioSource: MatchedAudioSource | null = null;

    try {
      const targetDuration = normalized.extractedDuration;
      audioSource = await matchAudioSourceStage3(
        metadata.title,
        metadata.artist,
        targetDuration
      );
      updateStage(3, audioSource ? 'completed' : 'skipped');
    } catch (err: any) {
      stageErrors[3] = err?.message || 'Stage 3 audio source matching failed';
      updateStage(3, 'failed');
    }

    // ========================================================================
    // STAGE 4: Synced Lyrics Resolution Engine (LRCLIB & Fallbacks)
    // ========================================================================
    updateStage(4, 'running');
    let lyrics: ResolvedLyrics | null = null;

    try {
      const durSec = normalized.extractedDuration || audioSource?.durationSec;
      lyrics = await resolveSyncedLyricsStage4(
        metadata.title,
        metadata.artist,
        metadata.album,
        durSec
      );
      updateStage(4, lyrics ? 'completed' : 'skipped');
    } catch (err: any) {
      stageErrors[4] = err?.message || 'Stage 4 lyrics resolution failed';
      updateStage(4, 'failed');
    }

    // ========================================================================
    // STAGE 5: Unified Cache & Data Store Output
    // ========================================================================
    updateStage(5, 'running');

    // Calculate composite confidence score (0 to 100)
    let compositeConfidence = metadata.sourceConfidence || 60;
    if (audioSource) {
      compositeConfidence = Math.round(
        compositeConfidence * 0.45 + audioSource.confidenceScore * 0.4 + (lyrics?.isSynced ? 15 : 0)
      );
    } else if (lyrics?.isSynced) {
      compositeConfidence = Math.min(99, compositeConfidence + 10);
    }
    compositeConfidence = Math.max(20, Math.min(100, compositeConfidence));

    const provenanceSummary = [
      `Stage 1: Normalized "${normalized.cleanedArtist} - ${normalized.cleanedTitle}"`,
      `Stage 2: Metadata from ${metadata.sourceProvider.toUpperCase()}${
        metadata.artwork?.isHighRes ? ' (High-Res Art)' : ''
      }`,
      audioSource
        ? `Stage 3: Matched Audio (${audioSource.sourceEndpoint}, ±${audioSource.durationDiffSec}s diff, ${
            audioSource.isTopicChannel ? 'Topic Channel' : 'Clean Title'
          })`
        : 'Stage 3: Audio Source Skipped',
      lyrics
        ? `Stage 4: Lyrics via ${lyrics.sourceProvider.toUpperCase()} (${
            lyrics.isEstimatedSync ? 'Paced Sync' : 'Exact LRC'
          })`
        : 'Stage 4: No Synced Lyrics Found',
      `Stage 5: Stored in Local IndexedDB with key ${cacheKey.slice(0, 10)}...`,
    ].join(' • ');

    const result: SmartIdentificationResult = {
      cacheKey,
      trackId: input.trackId,
      status: 'success',
      currentStage: 5,
      stageStatuses,
      stageErrors,
      normalized,
      metadata,
      candidates: (metadata as any).candidates || [],
      audioSource,
      lyrics,
      compositeConfidence,
      timestamp: Date.now(),
      fromCache: false,
      executionDurationMs: Date.now() - startTime,
      provenanceSummary,
    };

    // Cache locally in IndexedDB & Memory
    try {
      this.memoryCache.set(cacheKey, result);
      await audioStorage.cacheSmartIdentification({
        cacheKey,
        artist: metadata.artist,
        title: metadata.title,
        durationSec: normalized.extractedDuration || audioSource?.durationSec,
        result,
        timestamp: Date.now(),
      });
    } catch (e) {
      console.warn('Failed to save to local IndexedDB cache:', e);
    }

    updateStage(5, 'completed');
    return result;
  }

  /**
   * Batch Identification with Rate-Limited Concurrency (e.g. 3 at a time)
   */
  public async identifyBatch(
    inputs: IdentificationInput[],
    options: {
      concurrency?: number;
      skipCache?: boolean;
      signal?: AbortSignal;
      onItemStart?: (input: IdentificationInput) => void;
      onProgress?: (progress: {
        completed: number;
        total: number;
        input: IdentificationInput;
        result: SmartIdentificationResult | null;
        error?: unknown;
      }) => void | Promise<void>;
    } = {}
  ): Promise<SmartIdentificationResult[]> {
    const total = inputs.length;
    const concurrency = Math.max(1, options.concurrency || 3);
    const results: SmartIdentificationResult[] = [];
    let completed = 0;

    const queue = [...inputs];
    const workers = Array.from({ length: concurrency }, async () => {
      // Cancellation stops new lookups. Network requests already in flight are
      // allowed to finish, but their results are ignored after the user stops.
      while (!options.signal?.aborted && queue.length > 0) {
        const item = queue.shift();
        if (!item) break;
        options.onItemStart?.(item);

        let result: SmartIdentificationResult | null = null;
        let itemError: unknown;
        try {
          result = await this.identifyTrack(item, {
            skipCache: options.skipCache,
          });
        } catch (err) {
          console.error('Batch item identification error:', err);
          itemError = err;
        }

        if (options.signal?.aborted) break;
        if (result) results.push(result);
        completed++;

        try {
          await options.onProgress?.({
            completed,
            total,
            input: item,
            result,
            error: itemError,
          });
        } catch (progressError) {
          // A UI/progress listener must not stop other tracks from being identified.
          console.error('Batch identification progress handler failed:', progressError);
        }
      }
    });

    await Promise.all(workers);
    return results;
  }

  /**
   * Debounced Search for interactive real-time queries (300ms debounce)
   * Fetches multiple ranked candidates from YouTube Music Innertube, Spotify, and Apple Music
   */
  public debouncedSearch(
    query: string,
    callback: (results: ResolvedMetadata[]) => void,
    delayMs: number = 300
  ): void {
    const timerId = 'search-query-timer';
    if (this.debounceTimers.has(timerId)) {
      clearTimeout(this.debounceTimers.get(timerId)!);
    }

    const timer = setTimeout(async () => {
      this.debounceTimers.delete(timerId);
      if (!query || query.trim().length < 2) {
        callback([]);
        return;
      }
      try {
        const clean = query.trim();
        // Run parallel public searches across YouTube Music candidates, Apple Music, and Spotify
        const [ytmCandidatesRes, itunesRes, spotifyRes] = await Promise.allSettled([
          queryYouTubeMusicCandidates(clean, undefined, undefined, 8),
          queryItunesPublic(clean),
          querySpotifyPublic(clean),
        ]);

        const list: ResolvedMetadata[] = [];
        const seenKeys = new Set<string>();

        const addCandidate = (cand: ResolvedMetadata) => {
          const key = `${cand.title.trim().toLowerCase()}:::${cand.artist.trim().toLowerCase()}:::${cand.ytmVideoId || cand.spotifyId || ''}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            list.push(cand);
          }
        };

        // YouTube Music results (highest playback fidelity & catalog breadth)
        if (ytmCandidatesRes.status === 'fulfilled' && Array.isArray(ytmCandidatesRes.value)) {
          ytmCandidatesRes.value.forEach(addCandidate);
        }
        if (itunesRes.status === 'fulfilled' && itunesRes.value) {
          addCandidate(itunesRes.value);
        }
        if (spotifyRes.status === 'fulfilled' && spotifyRes.value) {
          addCandidate(spotifyRes.value);
        }

        callback(list);
      } catch {
        callback([]);
      }
    }, delayMs);

    this.debounceTimers.set(timerId, timer);
  }

  /**
   * Switch the active identification outcome to an alternate candidate chosen by the user
   */
  public async selectCandidate(
    currentResult: SmartIdentificationResult,
    chosen: ResolvedMetadata
  ): Promise<SmartIdentificationResult> {
    const duration = chosen.duration || currentResult.normalized.extractedDuration || currentResult.audioSource?.durationSec || 0;

    let audioSource: MatchedAudioSource | null = currentResult.audioSource;
    if (chosen.ytmVideoId) {
      const diff = currentResult.normalized.extractedDuration && duration > 0
        ? Math.abs(duration - currentResult.normalized.extractedDuration)
        : (chosen.durationDiffSec || 0);
      const isExact = diff <= 2.5;

      audioSource = {
        videoId: chosen.ytmVideoId,
        title: chosen.title,
        channelTitle: chosen.artist,
        durationSec: duration,
        durationDiffSec: Math.round(diff * 10) / 10,
        isExactDurationMatch: isExact,
        titleSimilarity: 0.95,
        isTopicChannel: true,
        confidenceScore: isExact ? 98 : diff <= 6.0 ? 88 : chosen.sourceConfidence,
        streamUrl: `/api/youtube/stream?v=${chosen.ytmVideoId}`,
        sourceEndpoint: 'ytm',
        thumbnailUrl: chosen.artwork?.url || `https://i.ytimg.com/vi/${chosen.ytmVideoId}/hqdefault.jpg`,
      };
    }

    // Resolve synced lyrics for chosen candidate
    let lyrics = currentResult.lyrics;
    try {
      const resolvedLyrics = await resolveSyncedLyricsStage4(
        chosen.title,
        chosen.artist,
        chosen.album,
        duration
      );
      if (resolvedLyrics) {
        lyrics = resolvedLyrics;
      }
    } catch {
      // Keep existing lyrics if fresh lookup fails
    }

    const updatedResult: SmartIdentificationResult = {
      ...currentResult,
      metadata: chosen,
      audioSource,
      lyrics,
      compositeConfidence: chosen.sourceConfidence,
      timestamp: Date.now(),
    };

    // Update in memory & IndexedDB
    try {
      this.memoryCache.set(currentResult.cacheKey, updatedResult);
      await audioStorage.cacheSmartIdentification({
        cacheKey: currentResult.cacheKey,
        artist: chosen.artist,
        title: chosen.title,
        durationSec: duration,
        result: updatedResult,
        timestamp: Date.now(),
      });
    } catch {}

    return updatedResult;
  }

  /**
   * Apply identification outcome to an existing player Track object
   */
  public applyResultToTrack(track: Track, result: SmartIdentificationResult): Track {
    const meta = result.metadata;
    const artUrl = meta.artwork?.url || track.coverArt;
    const synced = result.lyrics?.syncedLyrics;
    const plainLyrics = result.lyrics?.plainLyrics;
    const audioSrc = result.audioSource;
    const effectiveLrc = synced || track.lrcLyrics;
    const parsedLyrics = effectiveLrc ? parseLrcLyrics(effectiveLrc) : track.parsedLyrics;

    const updated: Track = {
      ...track,
      title: meta.title || track.title,
      artist: meta.artist || track.artist,
      album: meta.album || track.album,
      year: meta.year || track.year,
      genre: meta.genre || track.genre,
      bpm: meta.bpm || track.bpm,
      musicalKey: meta.musicalKey || track.musicalKey,
      trackNumber: meta.trackNumber ?? track.trackNumber,
      duration: meta.duration && meta.duration > 0 ? meta.duration : (result.audioSource?.durationSec && result.audioSource.durationSec > 0 ? result.audioSource.durationSec : track.duration),
      coverArt: artUrl,
      lrcLyrics: effectiveLrc,
      lyrics: plainLyrics || track.lyrics,
      parsedLyrics,
      aiConfidence: result.compositeConfidence || track.aiConfidence,
      aiIdentified: true,
      tagsDirty: Boolean(track.source === 'local_dir' || track.filePath),
      lastModifiedMs: Date.now(),
    };

    // If audio source was matched and track is an online/youtube stream, update stream link
    if (audioSrc && audioSrc.videoId && track.source === 'youtube') {
      updated.url = audioSrc.streamUrl || `/api/youtube/stream?v=${audioSrc.videoId}`;
      updated.sourceUrl = audioSrc.streamUrl;
    }

    return updated;
  }

  /**
   * Embed resolved metadata and high-res cover art directly into an audio buffer (ID3v2)
   */
  public async embedIdentificationToAudioBuffer(
    originalBuffer: ArrayBuffer,
    result: SmartIdentificationResult
  ): Promise<ArrayBuffer> {
    const meta = result.metadata;

    return writeId3v2TagsToAudio(originalBuffer, {
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      year: meta.year,
      genre: meta.genre,
      bpm: meta.bpm,
      musicalKey: meta.musicalKey,
      lyrics: result.lyrics?.plainLyrics,
      lrcLyrics: result.lyrics?.syncedLyrics,
    });
  }

  /**
   * Invalidate or clear smart identification cache
   */
  public async clearCache(): Promise<void> {
    this.memoryCache.clear();
    await audioStorage.clearSmartIdCache();
  }
}

export const smartIdManager = SmartIdentificationManager.getInstance();
