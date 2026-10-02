import { PlayerState } from '@/lib/store/types';

export interface TabDefinition {
  id: PlayerState['activeTab'];
  label: string;
  category: 'discover' | 'system';
  shortcut?: number;
  showOnMobileNav?: boolean;
  description?: string;
}

export const APP_TABS: TabDefinition[] = [
  {
    id: 'home',
    label: 'Home & For You',
    category: 'discover',
    shortcut: 1,
    showOnMobileNav: true,
    description: 'Quick mix, recommended tracks, and recently played',
  },
  {
    id: 'library',
    label: 'Audio Library',
    category: 'discover',
    shortcut: 2,
    showOnMobileNav: true,
    description: 'Complete collection of all imported and remote tracks',
  },
  {
    id: 'artists',
    label: 'Artists',
    category: 'discover',
    shortcut: 3,
    showOnMobileNav: true,
    description: 'Browse music grouped by artist catalog',
  },
  {
    id: 'playlists',
    label: 'Playlists',
    category: 'discover',
    shortcut: 4,
    showOnMobileNav: true,
    description: 'Custom, smart AI, and sharded curated playlists',
  },
  {
    id: 'ai_magic',
    label: 'AI Magic & Vibes',
    category: 'discover',
    shortcut: 5,
    showOnMobileNav: false,
    description: 'Semantic search, mood tuning, and AI music discovery',
  },
  {
    id: 'tagging',
    label: 'Smart Identification',
    category: 'discover',
    shortcut: 6,
    showOnMobileNav: false,
    description: 'AI metadata tagging, acoustic fingerprints, and lyrics',
  },
  {
    id: 'drives',
    label: 'Remote Drives',
    category: 'system',
    shortcut: 7,
    showOnMobileNav: false,
    description: 'Google Drive, WebDAV, Nextcloud, S3, and local folders',
  },
  {
    id: 'offline',
    label: 'Downloaded Songs',
    category: 'system',
    shortcut: 8,
    showOnMobileNav: false,
    description: 'Offline vault cached in persistent browser storage',
  },
  {
    id: 'media_inspector',
    label: 'Media Health',
    category: 'system',
    showOnMobileNav: false,
    description: 'Audio integrity, bitrate analysis, and codec verification',
  },
  {
    id: 'settings',
    label: 'Settings & DSP',
    category: 'system',
    shortcut: 9,
    showOnMobileNav: true,
    description: 'Audio engine DSP, Gemini API keys, themes, and shortcuts',
  },
];

export const MOBILE_PRIMARY_TABS = APP_TABS.filter((t) => t.showOnMobileNav);
export const MOBILE_MORE_TABS = APP_TABS.filter((t) => !t.showOnMobileNav);

export const KEYBOARD_NAV_SHORTCUTS: Record<string, PlayerState['activeTab']> = APP_TABS.reduce(
  (acc, tab) => {
    if (tab.shortcut !== undefined) {
      acc[tab.shortcut.toString()] = tab.id;
    }
    return acc;
  },
  {} as Record<string, PlayerState['activeTab']>
);
