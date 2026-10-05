/**
 * Types & Data Contracts for the Smart Identification Engine
 * Mirroring and enhancing Spotube-grade zero-cost, client-side metadata resolution.
 */

export interface NormalizedMetadata {
  rawInput: string;
  cleanedTitle: string;
  cleanedArtist: string;
  cleanedAlbum?: string;
  extractedDuration?: number;
  extractedTrackNumber?: number;
  extractedYear?: number;
  extractedGenre?: string;
  hasId3Tags: boolean;
  detectedDelimiters: string[];
  noiseRemoved: string[];
}

export interface SmartArtwork {
  url: string;
  width: number;
  height: number;
  source: 'spotify' | 'ytm' | 'itunes' | 'musicbrainz' | 'deezer' | 'coverartarchive';
  aspectRatio?: string;
  isHighRes: boolean;
}

export interface ResolvedMetadata {
  title: string;
  artist: string;
  album: string;
  artists: string[];
  isrc?: string;
  year?: number;
  genre?: string;
  bpm?: number;
  musicalKey?: string;
  trackNumber?: number;
  duration?: number;
  durationDiffSec?: number;
  isExactMatch?: boolean;
  channelTitle?: string;
  artwork: SmartArtwork | null;
  alternativeArtworks?: SmartArtwork[];
  sourceProvider: 'spotify' | 'ytm' | 'youtube' | 'itunes' | 'musicbrainz' | 'deezer';
  sourceConfidence: number; // 0 - 100
  externalUrl?: string;
  spotifyId?: string;
  ytmVideoId?: string;
  musicbrainzId?: string;
  itunesId?: number;
}

export interface MatchedAudioSource {
  videoId: string;
  title: string;
  channelTitle: string;
  durationSec: number;
  durationDiffSec: number;
  isExactDurationMatch: boolean;
  titleSimilarity: number; // 0 - 1
  isTopicChannel: boolean;
  confidenceScore: number; // 0 - 100
  streamUrl?: string;
  sourceEndpoint: 'ytm' | 'youtube' | 'invidious' | 'piped';
  thumbnailUrl: string;
}

export interface SyncedLyricLineItem {
  timeMs: number;
  text: string;
}

export interface ResolvedLyrics {
  syncedLyrics?: string;
  plainLyrics?: string;
  parsedLines: SyncedLyricLineItem[];
  sourceProvider: 'lrclib' | 'netease' | 'musixmatch' | 'algorithmic_sync';
  isSynced: boolean;
  isEstimatedSync: boolean;
  syncOffsetMs?: number;
  lrclibId?: number;
}

export type IdentificationStage = 1 | 2 | 3 | 4 | 5;
export type StageStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';

export interface StageStatusMap {
  1: StageStatus; // Stage 1: Tag Extraction & Normalization
  2: StageStatus; // Stage 2: Metadata & Artwork Resolution
  3: StageStatus; // Stage 3: Audio Source Matching & Duration Verification
  4: StageStatus; // Stage 4: Synced Lyrics Engine
  5: StageStatus; // Stage 5: Unified Cache & Store Output
}

export interface SmartIdentificationResult {
  cacheKey: string; // MD5(Artist + Title + Duration)
  trackId?: string;
  status: 'idle' | 'running' | 'success' | 'partial' | 'failed';
  currentStage: IdentificationStage;
  stageStatuses: StageStatusMap;
  stageErrors: Partial<Record<IdentificationStage, string>>;
  normalized: NormalizedMetadata;
  metadata: ResolvedMetadata;
  candidates?: ResolvedMetadata[];
  audioSource: MatchedAudioSource | null;
  lyrics: ResolvedLyrics | null;
  compositeConfidence: number; // 0 - 100
  timestamp: number;
  fromCache: boolean;
  executionDurationMs: number;
  provenanceSummary: string;
}

export interface IdentificationInput {
  trackId?: string;
  filename?: string;
  rawQuery?: string;
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  arrayBuffer?: ArrayBuffer;
  file?: File;
  existingCoverArt?: string;
  filePath?: string;
}

export interface SmartIdCacheEntry {
  cacheKey: string;
  artist: string;
  title: string;
  durationSec: number;
  result: SmartIdentificationResult;
  timestamp: number;
}
