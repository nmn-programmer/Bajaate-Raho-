import { PlayerState } from '@/lib/store/types';
import {
  Home,
  Music2,
  Users,
  ListMusic,
  Sparkles,
  Tag,
  HardDrive,
  Download,
  HeartPulse,
  Settings,
  SlidersHorizontal,
  Key,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';

export type TabId = PlayerState['activeTab'];

export type SceneId =
  | 'neutral'
  | 'home'
  | 'library'
  | 'artists'
  | 'playlists'
  | 'ai'
  | 'tagging'
  | 'drives'
  | 'equalizer'
  | 'offline'
  | 'settings'
  | 'keys';

export interface TabItem {
  id: TabId;
  label: string;
  icon: LucideIcon;
  shortcut?: string;
  showOnMobile: boolean;
  scene: SceneId;
  media: 'tracks' | 'avatars' | 'covers' | 'sliders' | 'drives' | 'vault' | 'ai' | 'settings' | 'keys' | 'tagging';
  category?: 'discover' | 'system' | 'auxiliary';
  description?: string;
}

/**
 * Master Registry of all application tabs and workspace views.
 * Preserves the exact sidebar hierarchy:
 * - Discover: home, library, artists, playlists, ai_magic, tagging
 * - System: drives, offline, media_inspector, settings
 * - Auxiliary views: equalizer, keys (reached contextually, no main sidebar buttons)
 */
export const TABS: readonly TabItem[] = [
  {
    id: 'home',
    label: 'Home & For You',
    icon: Home,
    shortcut: '1',
    showOnMobile: true,
    scene: 'home',
    media: 'tracks',
    category: 'discover',
    description: 'Quick mix, recommended tracks, and recently played',
  },
  {
    id: 'library',
    label: 'Audio Library',
    icon: Music2,
    shortcut: '2',
    showOnMobile: true,
    scene: 'library',
    media: 'tracks',
    category: 'discover',
    description: 'Complete collection of all imported and remote tracks',
  },
  {
    id: 'artists',
    label: 'Artists',
    icon: Users,
    shortcut: '3',
    showOnMobile: true,
    scene: 'artists',
    media: 'avatars',
    category: 'discover',
    description: 'Browse music grouped by artist catalog',
  },
  {
    id: 'playlists',
    label: 'Playlists',
    icon: ListMusic,
    shortcut: '4',
    showOnMobile: true,
    scene: 'playlists',
    media: 'covers',
    category: 'discover',
    description: 'Custom, smart AI, and sharded curated playlists',
  },
  {
    id: 'ai_magic',
    label: 'AI Magic & Vibes',
    icon: Sparkles,
    shortcut: '5',
    showOnMobile: false,
    scene: 'ai',
    media: 'ai',
    category: 'discover',
    description: 'Semantic search, mood tuning, and AI music discovery',
  },
  {
    id: 'tagging',
    label: 'Smart Identification',
    icon: Tag,
    shortcut: '6',
    showOnMobile: false,
    scene: 'tagging',
    media: 'tagging',
    category: 'discover',
    description: 'AI metadata tagging, acoustic fingerprints, and lyrics',
  },
  // System section (NavigationSidebar bottom section)
  {
    id: 'drives',
    label: 'Remote Drives',
    icon: HardDrive,
    shortcut: '7',
    showOnMobile: false,
    scene: 'drives',
    media: 'drives',
    category: 'system',
    description: 'Google Drive, WebDAV, Nextcloud, S3, and local folders',
  },
  {
    id: 'offline',
    label: 'Downloaded Songs',
    icon: Download,
    shortcut: '8',
    showOnMobile: false,
    scene: 'offline',
    media: 'vault',
    category: 'system',
    description: 'Offline vault cached in persistent browser storage',
  },
  {
    id: 'media_inspector',
    label: 'Media Health',
    icon: HeartPulse,
    showOnMobile: false,
    scene: 'neutral',
    media: 'settings',
    category: 'system',
    description: 'Audio integrity, bitrate analysis, and codec verification',
  },
  {
    id: 'settings',
    label: 'Settings & DSP',
    icon: Settings,
    shortcut: '9',
    showOnMobile: false,
    scene: 'settings',
    media: 'settings',
    category: 'system',
    description: 'Audio engine DSP, Gemini API keys, themes, and shortcuts',
  },
  // Auxiliary views (valid tabs reached via contextual buttons, not added to sidebar)
  {
    id: 'equalizer',
    label: 'Equalizer & DSP',
    icon: SlidersHorizontal,
    showOnMobile: false,
    scene: 'equalizer',
    media: 'sliders',
    category: 'auxiliary',
    description: '10-band equalizer, LUFS normalization, and DSP controls',
  },
  {
    id: 'keys',
    label: 'API Keys',
    icon: Key,
    showOnMobile: false,
    scene: 'keys',
    media: 'keys',
    category: 'auxiliary',
    description: 'Gemini API key management, model selection, and failover',
  },
] as const;

/**
 * Returns the 0-based index of the tab in the master TABS registry.
 */
export function tabIndex(id: TabId): number {
  const idx = TABS.findIndex((tab) => tab.id === id);
  return idx >= 0 ? idx : 0;
}

/**
 * Direction tracking hook:
 * Returns 1 (forward), -1 (backward), or 0 (initial render / same tab).
 * Tracks previous active tab and derives direction smoothly for exit and enter animations.
 */
export function useNavDirection(activeTab: TabId): 1 | -1 | 0 {
  const [navState, setNavState] = useState<{
    prevTab: TabId | null;
    currentTab: TabId;
    dir: 1 | -1 | 0;
  }>({
    prevTab: null,
    currentTab: activeTab,
    dir: 0,
  });

  if (navState.currentTab !== activeTab) {
    const prevIdx = tabIndex(navState.currentTab);
    const currIdx = tabIndex(activeTab);
    const dir: 1 | -1 | 0 = currIdx > prevIdx ? 1 : currIdx < prevIdx ? -1 : 0;
    setNavState({
      prevTab: navState.currentTab,
      currentTab: activeTab,
      dir,
    });
    return dir;
  }

  return navState.dir;
}

// Backwards-compatible exports for existing callers
export type TabDefinition = TabItem & { showOnMobileNav?: boolean };

export const APP_TABS: TabDefinition[] = TABS.filter(
  (t) => t.category !== 'auxiliary'
).map((t) => ({
  ...t,
  showOnMobileNav: t.showOnMobile,
}));

export const MOBILE_PRIMARY_TABS = TABS.filter((t) => t.showOnMobile);
export const MOBILE_MORE_TABS = TABS.filter((t) => !t.showOnMobile && t.category !== 'auxiliary');

export const KEYBOARD_NAV_SHORTCUTS: Record<string, TabId> = TABS.reduce(
  (acc, tab) => {
    if (tab.shortcut !== undefined) {
      acc[tab.shortcut] = tab.id;
    }
    return acc;
  },
  {} as Record<string, TabId>
);
