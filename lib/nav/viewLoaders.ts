/**
 * View Loaders & Chunk Prefetch Registry (T13a.7 & T13d.2a)
 * Centralizes all dynamic code-split chunk loaders so that view components,
 * navigation preload handlers, and idle warms share identical module import paths.
 */

export const VIEW_LOADERS = {
  library: () => import('@/components/workspace/LibraryView').then((m) => m.LibraryView),
  artists: () => import('@/components/workspace/ArtistsView').then((m) => m.ArtistsView),
  playlists: () => import('@/components/workspace/PlaylistsView').then((m) => m.PlaylistsView),
  ai_magic: () => import('@/components/workspace/AiMagicView').then((m) => m.AiMagicView),
  tagging: () => import('@/components/workspace/TaggingQueueView').then((m) => m.TaggingQueueView),
  drives: () => import('@/components/workspace/RemoteDrivesView').then((m) => m.RemoteDrivesView),
  equalizer: () => import('@/components/workspace/EqualizerView').then((m) => m.EqualizerView),
  keys: () => import('@/components/workspace/ApiKeyManagerView').then((m) => m.ApiKeyManagerView),
  offline: () => import('@/components/workspace/OfflineVaultView').then((m) => m.OfflineVaultView),
  settings: () => import('@/components/workspace/SettingsView').then((m) => m.SettingsView),
} as const;

export type ViewLoaderKey = keyof typeof VIEW_LOADERS;

// Set of already warmed view bundle keys to prevent duplicate requests
const warmedChunks = new Set<string>();

/**
 * Proactively triggers import of the specified view bundle to warm browser cache.
 * Safe to call multiple times on pointerdown, focus, mouseenter.
 */
export function warmView(tab: string): void {
  if (warmedChunks.has(tab)) return;
  if (tab in VIEW_LOADERS) {
    warmedChunks.add(tab);
    const loader = VIEW_LOADERS[tab as ViewLoaderKey];
    loader().catch(() => {
      warmedChunks.delete(tab);
    });
  }
}

// Backwards-compatible alias
export const prefetchViewChunk = warmView;

/**
 * Sequential background idle chunk warmer (T13d.2a)
 * Sequentially warms all view bundles one chunk per idle callback.
 * Automatically skipped on low-data (saveData) or battery-saver conditions.
 */
export function warmAllViews(): void {
  if (typeof window === 'undefined') return;

  // Check Save-Data client hint or battery-saver / low-resource mode
  const isSaveData = (navigator as any)?.connection?.saveData === true;
  if (isSaveData) return;

  const isLowResource = document.documentElement.classList.contains('battery-saver-active');

  const coreTabsToWarm: ViewLoaderKey[] = [
    'library',
    'artists',
    'playlists',
    'equalizer',
    'settings',
  ];

  const heavyOptionalTabs: ViewLoaderKey[] = [
    'ai_magic',
    'tagging',
    'drives',
    'offline',
    'keys',
  ];

  const tabsToWarm: ViewLoaderKey[] = isLowResource
    ? coreTabsToWarm
    : [...coreTabsToWarm.slice(0, 3), ...heavyOptionalTabs, 'equalizer', 'settings'];

  let currentIndex = 0;

  const scheduleNext = () => {
    if (currentIndex >= tabsToWarm.length) return;
    const nextTab = tabsToWarm[currentIndex++];

    const warmTask = () => {
      if (document.visibilityState !== 'hidden') {
        warmView(nextTab);
      }
      scheduleNext();
    };

    if ('requestIdleCallback' in window) {
      (window as any).requestIdleCallback(warmTask, { timeout: isLowResource ? 1200 : 500 });
    } else {
      setTimeout(warmTask, isLowResource ? 180 : 80);
    }
  };

  // Immediately warm top 3 most frequented tabs so dormant re-mounts stay instantaneous
  warmView('library');
  warmView('artists');
  warmView('playlists');

  scheduleNext();
}
