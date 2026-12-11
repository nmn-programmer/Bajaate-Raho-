/*
 * Define shared audio data types.
 * Keep data contracts consistent across components, storage, and services.
 * Imported by app modules that read or write these values.
 */

export type StorageProtocol = 'webdav' | 's3' | 'sftp' | 'smb' | 'local_dir' | 'local' | 'demo' | 'youtube';

export interface SyncedLyricLine {
  timeMs: number;
  text: string;
}

export interface PlayEvent {
  trackId: string;
  artist: string;
  playedAt: number;
}

export interface TrackMetadata {
  title: string;
  artist: string;
  album: string;
  albumArtist?: string;
  composer?: string;
  discNumber?: number;
  year?: number;
  genre?: string;
  trackNumber?: number;
  duration?: number;
  bpm?: number;
  energy?: number; // 0 - 100
  mood?: string[];
  musicalKey?: string;
  replayGainLUFS?: number;
  comment?: string;
  lyrics?: string;
  lrcLyrics?: string;
  waveformPeaks?: number[]; // Pre-computed lightweight amplitude peaks (e.g. 64-100 normalized float values)
}

export interface Track extends TrackMetadata {
  id: string;
  url: string;
  duration: number; // in seconds
  coverArt: string;
  coverKey?: string; // T14a: Dedicated SHA-1/album key referencing optimized IndexedDB covers store
  format: 'mp3' | 'flac' | 'wav' | 'ogg' | 'm4a' | 'aac' | 'webm' | 'opus' | 'youtube';
  fileSize?: number; // in bytes
  bitrate?: number; // kbps
  sampleRate?: number; // Hz
  source: StorageProtocol;
  sourceDriveId?: string;
  remotePath?: string;
  sourceUrl?: string;
  audioUrl?: string;
  youtubeId?: string;
  youtubeChannel?: string;
  lrcLyrics?: string;
  parsedLyrics?: SyncedLyricLine[];
  lyricsSyncOffsetMs?: number;
  fingerprint?: string;
  isOfflineCached?: boolean;
  offlineBlobKey?: string;
  lastPlayedAt?: number;
  playCount?: number;
  isFavorite?: boolean;
  tagsDirty?: boolean; // Modified locally, needs remote write-back
  filePath?: string; // Direct filesystem path (Tauri or desktop device)
  localFolderName?: string; // Directory name on device
  localFolderId?: string; // Directory ID or identifier
  localFileHandleId?: string; // Native file system handle reference
  lastModifiedMs?: number; // File last modified timestamp on disk
  aiConfidence?: number;
  aiIdentified?: boolean;
  addedAt?: string;
}

export interface LocalFolderConfig {
  id: string;
  name: string;
  path: string; // Absolute path or display label
  trackCount: number;
  lastScannedAt: string;
  autoRescan?: boolean;
}

export interface ApiFallbackKey {
  id: string;
  label: string;
  key: string;
  status?: 'active' | 'working' | 'rate_limited' | 'invalid' | 'untested';
  lastTestedAt?: string;
  errorDetails?: string;
}

export type FallbackKeyEntry = ApiFallbackKey;

export interface ApiKeyConfig {
  primaryKey: string;
  primaryKeyStatus?: 'active' | 'working' | 'rate_limited' | 'invalid' | 'untested';
  fallbackKeys: ApiFallbackKey[];
  distributionMode?: 'uniform_round_robin' | 'priority_failover';
  exportedAt: string;
}

export interface RemoteDriveConfig {
  id: string;
  name: string;
  type: StorageProtocol;
  endpoint?: string;
  baseUrl?: string;
  username?: string;
  password?: string;
  bucket?: string;
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  basePath?: string;
  isConnected: boolean;
  lastSyncedAt?: string;
  autoSync?: boolean;
  autoSyncIntervalMinutes?: number;
  writeBackEnabled?: boolean;
  trackCount: number;
  error?: string;
}

export interface SmartPlaylistRule {
  id: string;
  field: 'genre' | 'year' | 'bpm' | 'energy' | 'artist' | 'album' | 'isFavorite' | 'hasLyrics' | 'title' | 'format' | 'playCount' | 'daysInLibrary';
  operator: 'equals' | 'contains' | 'greaterThan' | 'lessThan' | 'notEquals' | 'in';
  value: string | number | boolean;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  coverArt?: string;
  coverArtMode?: 'custom' | 'collated';
  trackIds: string[];
  isSystem?: boolean;
  isFavorites?: boolean;
  isSmart?: boolean;
  smartPrompt?: string;
  smartRules?: SmartPlaylistRule[];
  ruleMatchMode?: 'all' | 'any'; // AND vs OR
  sourcePlaylistIds?: string[];
  importFolderId?: string;
  lastImportedTrackIds?: string[]; // Membership last read from the playlist file
  importSourcePath?: string; // Source identity for playlists discovered during a folder scan
  importSourceLabel?: string; // Discreet provenance text shown only inside playlist overflow/edit metadata
  sourceFolderId?: string;
  sourceFolderSync?: boolean;
  excludedTrackIds?: string[];
  isOfflineAvailable?: boolean;
  isPinned?: boolean;
  pinnedAt?: number;
  createdAt: string;
  updatedAt: string;
}

export type MotionPhysicsPreset = 'macos_fluid';
export type ArtworkMotionMode = 'vinyl_spin' | 'breathing_pulse' | '3d_tilt' | 'static';
export type PageTransitionArchetype =
  | 'signature'
  | 'spatial_dock'
  | 'hyprland_slide'
  | 'gravity_drop'
  | 'origami_unfold'
  | 'portal_zoom'
  | 'fade_subtle';
export type BootAnimationArchetype = 'vinyl_needle_drop';

export interface CustomizationSettings {
  theme: 'orange_flame' | 'neon_cyber' | 'cyberpunk' | 'oled_black' | 'sunset_glow' | 'sunset_gold' | 'emerald_night' | 'adaptive_atmosphere';
  colorMode: 'dark' | 'light' | 'adaptive';
  compactDensity: boolean;
  hapticFeedback: boolean;
  keepScreenAwake: boolean;
  autoFetchLyrics: boolean;
  crossfadeDuration: number; // 0 - 12 seconds
  visualizerBars: number; // 32, 64, 128
  visualizerFps?: 0 | 15 | 30 | 60 | -1; // 0 = Off, -1 = Native Display, 15/30/60 FPS cap
  reduceMotion: boolean; // master motion & animation reducer
  lowPowerMode?: boolean; // battery & low power mode toggle
  memorySaverMode?: boolean; // defaults on; unmounts inactive workspace views after 10 seconds
  enableBackdropBlur?: boolean; // glassmorphism GPU blur effects (default true)
  enableAmbientGlow?: boolean; // dynamic-color glow/gradient mesh (default true)
  enableVisualizer?: boolean; // live audio analyser render loop (default true)
  enableTransitionAnimations?: boolean; // view/modal transition animations (default true)
  enableParallax?: boolean; // 3D tilts and parallax offsets (default true)
  backgroundSyncEnabled?: boolean; // remote-drive background sync & pre-caching (default true)
  smartPrecachePolicy?: 'off' | 'wifi_only' | 'always'; // Smart Pre-cache policy (default 'wifi_only')
  powerSaverMode?: boolean; // unified battery & power saver preset
  waylandHighRefreshMode?: boolean; // 120Hz Wayland / CachyOS optimized rendering: bypasses heavy backdrop-blur during animations for locked 120 FPS
  disableBlur?: boolean; // legacy alias
  disableAmbientGlow?: boolean; // legacy alias
  disableParallax?: boolean; // legacy alias
  batterySaverPreset?: boolean; // legacy alias
  scrubberStyle?: 'waveform' | 'linear'; // Player seekbar style preference
  ambientTransitionSpeed?: 'instant' | 'fast' | 'gentle' | 'slow' | 'dreamy'; // Ambient theme color transition speed (0s, 0.6s, 1.5s, 2.5s, 4.0s)
  // Physics & Motion Engine (Standardized macOS Fluid: mass 1.0, stiffness 260, damping 20)
  motionPreset?: MotionPhysicsPreset;
  animationSpeed?: number; // 0.5 to 2.0x
  artworkMotionMode?: ArtworkMotionMode;
  enableSpringPhysics?: boolean;
  enableKineticLists?: boolean;
  enableTabSlidingIndicator?: boolean;
  enableVinylInertia?: boolean;
  // Page Switching, Boot & Refresh Physics
  pageTransitionArchetype?: PageTransitionArchetype;
  pageTransitionDirection?: 'horizontal' | 'vertical';
  pageTransitionOvershoot?: number; // 0.0 to 1.5
  enableBootAnimation?: boolean;
  bootAnimationArchetype?: BootAnimationArchetype;
  enablePullToRefresh?: boolean;
  restoreTabScroll?: boolean; // Remember and restore scroll position on core tabs (default true)
  launchOnStartup?: boolean;
  startHiddenInTray?: boolean;
}

export interface EqualizerPreset {
  id: string;
  name: string;
  gains: number[]; // 10 bands in dB: [-12 to +12]
}

export interface AudioEngineSettings {
  volumeNormalization: boolean;
  targetLUFS: number; // default -14
  gaplessPlayback: boolean;
  smartPreBufferEnabled: boolean;
  smartPreBufferSeconds: number; // local native read-ahead duration, 3-60 seconds
  karaokeVocalSuppressor: boolean;
  equalizerEnabled: boolean;
  equalizerPreset: string;
  equalizerGains: number[]; // 10 bands
  crossfadeDuration: number; // 0 to 5s
  visualizerMode: 'bars' | 'wave' | 'circle' | 'spectrum';
  playbackSpeed: number; // 0.75, 1.0, 1.25, 1.5, 2.0
  sleepTimerDuration: number | null; // seconds or null
  sleepTimerEndAt: number | null; // timestamp in ms or null
  bassBoostDb?: number; // 0 to 12 dB low-shelf punch
  customEqPresets?: EqualizerPreset[]; // User-saved custom EQ curves
  closeToTray?: boolean; // Minimize/hide to system tray when closing desktop window
  pauseOnOutputDisconnect?: boolean; // Safely pause when active output device disconnects
  audioOutputDeviceId?: string; // 'system-default' or OS device ID/name
  backupBeforeTagWrite?: boolean; // Archive original copy to duplicates/ before writing tags (default true)
}

export interface KeyFailoverLog {
  id: string;
  timestamp: string;
  action: 'switch_to_fallback' | 'switch_to_server_pro' | 'key_failed' | 'key_succeeded' | 'quota_exhausted';
  keyLabel: string;
  statusCode?: number;
  reason: string;
  destination?: string;
  latencyMs?: number;
  modelUsed?: string;
}

export interface CachedIdentification {
  fingerprintHash: string;
  fingerprint: string;
  durationSec: number;
  title: string;
  artist: string;
  album?: string;
  year?: number;
  genre?: string;
  bpm?: number;
  energy?: number;
  musicalKey?: string;
  lrcLyrics?: string;
  coverArtUrl?: string;
  verifiedSource: string;
  confidence: number;
  timestamp: number;
  hpssMetrics?: {
    hprRatio: number;
    transientDensity: number;
  };
}

export interface IdentificationPipelineMetrics {
  cachedHit: boolean;
  fingerprintHash?: string;
  acoustIdMatched?: boolean;
  hpssApplied: boolean;
  hprRatio?: number;
  dspFiltered: boolean;
  verifiedBy?: string;
  confidence: number;
  latencyMs: number;
}

export interface AiTaskInfo {
  id: string;
  name: string;
  status: 'idle' | 'running' | 'completed' | 'failed';
  progress: number; // 0 to 100
  targetName?: string;
  associatedTrackTitle?: string;
  currentStage?: string;
  confidence?: number; // 0 to 100
  confidenceLabel?: string;
  isKeyExhaustion?: boolean;
  errorMessage?: string;
  error?: string;
  details?: string;
  startedAt?: number;
  completedAt?: number;
}

export type GeminiFeatureId =
  | 'playlist'
  | 'enrich'
  | 'identify'
  | 'lyrics'
  | 'semanticSearch'
  | 'lyricsVideoSearch'
  | 'keyTest';

export type ThinkingPreference = 'auto' | 'low' | 'medium' | 'high';

export interface AiModelConfig {
  version: 1;
  defaultModel: string; // 'gemini-3.8-flash'
  featureOverrides: Partial<Record<GeminiFeatureId, string>>; // unset => inherits default
  thinking: ThinkingPreference; // global
  featureThinking: Partial<Record<GeminiFeatureId, ThinkingPreference>>;
  recentModels: string[]; // max 8, most-recent first
  autoSuggestNewer: boolean; // default true
  lastCatalog?: {
    fetchedAt: string;
    models: {
      id: string;
      displayName: string;
      inputTokenLimit?: number;
      outputTokenLimit?: number;
    }[];
  };
  dismissedSuggestion?: string; // don't re-nag for this ID
}

export interface GeminiUsage {
  promptTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
  totalTokens?: number;
}



