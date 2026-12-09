/*
 * Provide types logic for shared application state.
 * Keep this shared application state behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/audio/colorExtractor.ts`.
 */

import {
  Track,
  Playlist,
  PlayEvent,
  RemoteDriveConfig,
  ApiKeyConfig,
  AiModelConfig,
  AudioEngineSettings,
  CustomizationSettings,
  KeyFailoverLog,
  AiTaskInfo,
  LocalFolderConfig,
} from '@/types/audio';
import { DynamicThemeColors } from '@/lib/audio/colorExtractor';
import type { LibrarySortField, PlaylistSortField, SortDirection } from '@/lib/library/trackSort';

export interface SelectionState {
  scope: string | null;
  ids: string[];
  anchorIndex: number | null;
}

export interface PlayerState {
  tracks: Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  queue: Track[];
  history: Track[];
  playEvents: PlayEvent[];
  shuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';
  activeTab: 'home' | 'library' | 'artists' | 'playlists' | 'drives' | 'ai_magic' | 'tagging' | 'equalizer' | 'keys' | 'offline' | 'settings' | 'media_inspector';
  selectedArtistName: string | null;
  selectedPlaylistId: string | null;
  artistViewState: {
    viewMode: 'grid' | 'list';
    sortBy: 'trackCount' | 'name' | 'playCount' | 'recent';
    filterGenre: string;
    searchQuery: string;
  };
  isFullPlayerOpen: boolean;
  isQueueDrawerOpen: boolean;
  isCompactMode: boolean;
  isBackgroundMode: boolean;
  isLyricsOpen: boolean;
  isEqualizerModalOpen: boolean;
  isMediaInspectorOpen: boolean;
  isOutputDeviceModalOpen: boolean;
  settingsNavigationTarget: {
    tab: 'playback' | 'audio_engine' | 'appearance' | 'local_data' | 'system';
    settingId?: string;
  } | null;
  isYouTubeImportModalOpen: boolean;
  isAddToPlaylistModalOpen: boolean;
  addToPlaylistTarget: { track?: Track | null; trackIds: string[] } | null;
  isRemoveFromPlaylistsModalOpen: boolean;
  removeFromPlaylistsTarget: { track?: Track | null; trackIds: string[] } | null;
  isSongAssistantModalOpen: boolean;
  songAssistantTargetTrack: Track | null;
  isMetadataEditorModalOpen: boolean;
  metadataEditorTargetTrack: Track | null;
  isLeftSidebarCollapsed: boolean;
  isRightPanelOpen: boolean;
  rightPanelTab: 'now_playing' | 'queue' | 'lyrics';
  activeLyricIndex: number;
  dynamicColors: DynamicThemeColors;
  audioSettings: AudioEngineSettings;
  customization: CustomizationSettings;
  apiKeyConfig: ApiKeyConfig;
  aiModelConfig: AiModelConfig;
  remoteDrives: RemoteDriveConfig[];
  localFolders: LocalFolderConfig[];
  playlists: Playlist[];
  failoverLogs: KeyFailoverLog[];
  cachedOfflineTrackIds: string[];
  searchQuery: string;
  selection: SelectionState;
  selectedTaggingTrackIds: string[];
  libraryViewState: {
    viewMode: 'list' | 'grid';
    sortBy: LibrarySortField;
    sortDirection: SortDirection;
    activeShelf: 'all' | 'favorites' | 'high-energy' | 'chill' | 'offline' | 'unsaved';
    scrollOffset: number;
  };
  playlistViewSorts: Record<string, { sortBy: PlaylistSortField; sortDirection: SortDirection }>;
  aiMagicViewState: {
    magicMode: 'sharded_playlist' | 'dynamic_rules' | 'vibe_search';
    vibeQuery: string;
    vibeResults: any[];
    vibeExplanation: string;
  };
  isAiProcessing: boolean;
  aiStatusMessage: string;
  isAiTaskModalOpen: boolean;
  aiTask: AiTaskInfo | null;
  aiTaskHistory: AiTaskInfo[];
  isEndlessRadioEnabled: boolean;
  isOnline: boolean;
  isStorageLoaded: boolean;
  playbackError: { trackId: string; trackTitle: string; message: string } | null;
  activePlaybackEngine: 'html5' | 'youtube-iframe' | 'native-rust';
  lastLeftOffSession: {
    track: Track;
    currentTime: number;
    activeTab: 'home' | 'library' | 'artists' | 'playlists' | 'drives' | 'ai_magic' | 'tagging' | 'equalizer' | 'keys' | 'offline' | 'settings';
    savedAt: string;
    dismissed?: boolean;
  } | null;
}
