'use client';

import React, { useEffect, useState, useRef } from 'react';
import dynamic from 'next/dynamic';
import { usePlayerStore } from '@/lib/store/playerStore';
import { BackgroundFolderScanStatus } from '@/components/BackgroundFolderScanStatus';
import { Header } from '@/components/Header';
import { NavigationSidebar } from '@/components/NavigationSidebar';
import { RightContextPanel } from '@/components/RightContextPanel';
import { MiniPlayer } from '@/components/player/MiniPlayer';
import { MobileNavBar } from '@/components/MobileNavBar';
import { HomeView } from '@/components/workspace/HomeView';
import { WorkspaceViewTransition } from '@/components/workspace/WorkspaceViewTransition';
import { SiteBootTransition } from '@/components/transitions/SiteBootTransition';
import { KineticRefreshTrigger } from '@/components/transitions/KineticRefreshTrigger';
import { ResumeLeftOffBanner } from '@/components/ResumeLeftOffBanner';
import { DynamicAmbientGlow } from '@/components/ui/DynamicAmbientGlow';
import { UniversalContextMenu } from '@/components/ui/UniversalContextMenu';
import { CompactMiniDock } from '@/components/player/CompactMiniDock';
import { useBackgroundPowerOptimizer } from '@/lib/hooks/useBackgroundPowerOptimizer';
import { useBackgroundCoverMigration } from '@/lib/audio/covers';
import { KEYBOARD_NAV_SHORTCUTS } from '@/lib/nav/tabs';
import { VIEW_LOADERS, warmAllViews } from '@/lib/nav/viewLoaders';

import { SkeletonBlock, SongRowSkeleton } from '@/components/ui/GranularSkeleton';

const ViewTransitionPlaceholder = () => (
  <div className="w-full min-h-[380px] space-y-4 p-4 sm:p-6 select-none opacity-60 transition-opacity duration-150">
    <div className="flex items-center justify-between pb-2 border-b border-slate-800/40">
      <SkeletonBlock className="h-6 w-40 rounded-lg" />
      <SkeletonBlock className="h-8 w-24 rounded-xl" />
    </div>
    <div className="space-y-2">
      <SongRowSkeleton />
      <SongRowSkeleton />
      <SongRowSkeleton />
    </div>
  </div>
);

// Dynamically split heavy workspace views using shared loader hooks (T13a.7)
const LibraryView = dynamic(VIEW_LOADERS.library, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const ArtistsView = dynamic(VIEW_LOADERS.artists, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const RemoteDrivesView = dynamic(VIEW_LOADERS.drives, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const AiMagicView = dynamic(VIEW_LOADERS.ai_magic, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const TaggingQueueView = dynamic(VIEW_LOADERS.tagging, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const EqualizerView = dynamic(VIEW_LOADERS.equalizer, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const ApiKeyManagerView = dynamic(VIEW_LOADERS.keys, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const PlaylistsView = dynamic(VIEW_LOADERS.playlists, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const SettingsView = dynamic(VIEW_LOADERS.settings, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});

// Dynamically split FullScreenPlayer and Modals (T5.4) to reduce initial JS payload
const FullScreenPlayer = dynamic(
  () => import('@/components/player/FullScreenPlayer').then((m) => m.FullScreenPlayer),
  { ssr: false }
);
const KeyboardShortcutsModal = dynamic(
  () => import('@/components/modals/KeyboardShortcutsModal').then((m) => m.KeyboardShortcutsModal),
  { ssr: false }
);
const CommandSearchModal = dynamic(
  () => import('@/components/modals/CommandSearchModal').then((m) => m.CommandSearchModal),
  { ssr: false }
);
const SmartSongAssistantModal = dynamic(
  () => import('@/components/modals/SmartSongAssistantModal').then((m) => m.SmartSongAssistantModal),
  { ssr: false }
);
const AddToPlaylistModal = dynamic(
  () => import('@/components/modals/AddToPlaylistModal').then((m) => m.AddToPlaylistModal),
  { ssr: false }
);
const RemoveFromPlaylistsModal = dynamic(
  () => import('@/components/modals/RemoveFromPlaylistsModal').then((m) => m.RemoveFromPlaylistsModal),
  { ssr: false }
);
const MediaHealthModal = dynamic(
  () => import('@/components/modals/MediaHealthModal').then((m) => m.MediaHealthModal),
  { ssr: false }
);

function useWorkspaceInitialization(activeTab: string) {
  useEffect(() => {
    const scrollEl = document.getElementById('center-workspace-scroll');
    if (scrollEl && scrollEl.scrollTop !== 0) {
      scrollEl.scrollTop = 0;
    }
  }, [activeTab]);
}

export default function HomePage() {
  const [
    {
      activeTab,
      currentTrack,
      isFullPlayerOpen,
      isBackgroundMode,
      isSongAssistantModalOpen,
      isAddToPlaylistModalOpen,
      isRemoveFromPlaylistsModalOpen,
      isMediaInspectorOpen,
    },
    actions,
  ] = usePlayerStore((s) => ({
    activeTab: s.activeTab,
    currentTrack: s.currentTrack,
    isFullPlayerOpen: s.isFullPlayerOpen,
    isBackgroundMode: s.isBackgroundMode,
    isSongAssistantModalOpen: s.isSongAssistantModalOpen,
    isAddToPlaylistModalOpen: s.isAddToPlaylistModalOpen,
    isRemoveFromPlaylistsModalOpen: s.isRemoveFromPlaylistsModalOpen,
    isMediaInspectorOpen: s.isMediaInspectorOpen,
  }));

  const currentTrackRef = useRef(currentTrack);
  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  useWorkspaceInitialization(activeTab);
  useBackgroundPowerOptimizer();
  useBackgroundCoverMigration();

  // Post-boot idle view bundle pre-warming for high-frequency workspace views
  useEffect(() => {
    const timer = setTimeout(() => {
      warmAllViews();
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isCommandSearchOpen, setIsCommandSearchOpen] = useState(false);

  // Lazy-mount state keepers (mount on first request, remain mounted for exit animations)
  const [hasOpenedFullPlayer, setHasOpenedFullPlayer] = useState(false);
  const [hasOpenedShortcuts, setHasOpenedShortcuts] = useState(false);
  const [hasOpenedSearch, setHasOpenedSearch] = useState(false);
  const [hasOpenedAssistant, setHasOpenedAssistant] = useState(false);
  const [hasOpenedAddToPlaylist, setHasOpenedAddToPlaylist] = useState(false);
  const [hasOpenedRemoveFromPlaylists, setHasOpenedRemoveFromPlaylists] = useState(false);
  const [hasOpenedMediaHealth, setHasOpenedMediaHealth] = useState(false);

  useEffect(() => {
    if (isFullPlayerOpen) setHasOpenedFullPlayer(true);
  }, [isFullPlayerOpen]);

  useEffect(() => {
    if (isShortcutsOpen) setHasOpenedShortcuts(true);
  }, [isShortcutsOpen]);

  useEffect(() => {
    if (isCommandSearchOpen) setHasOpenedSearch(true);
  }, [isCommandSearchOpen]);

  useEffect(() => {
    if (isSongAssistantModalOpen) setHasOpenedAssistant(true);
  }, [isSongAssistantModalOpen]);

  useEffect(() => {
    if (isAddToPlaylistModalOpen) setHasOpenedAddToPlaylist(true);
  }, [isAddToPlaylistModalOpen]);

  useEffect(() => {
    if (isRemoveFromPlaylistsModalOpen) setHasOpenedRemoveFromPlaylists(true);
  }, [isRemoveFromPlaylistsModalOpen]);

  useEffect(() => {
    if (isMediaInspectorOpen) setHasOpenedMediaHealth(true);
  }, [isMediaInspectorOpen]);

  // Idle prefetching for modal chunks after initial paint
  useEffect(() => {
    const prefetchIdle = () => {
      import('@/components/player/FullScreenPlayer');
      import('@/components/modals/CommandSearchModal');
      import('@/components/modals/KeyboardShortcutsModal');
      import('@/components/modals/SmartSongAssistantModal');
      import('@/components/modals/AddToPlaylistModal');
      import('@/components/modals/RemoveFromPlaylistsModal');
      import('@/components/modals/MediaHealthModal');
    };

    if (typeof window !== 'undefined') {
      if ('requestIdleCallback' in window) {
        (window as any).requestIdleCallback(prefetchIdle, { timeout: 3000 });
      } else {
        setTimeout(prefetchIdle, 2000);
      }
    }
  }, []);

  // One-time store initialization on client mount
  useEffect(() => {
    actions.initFromStorage();
  }, [actions]);

  // Global keyboard shortcuts and search trigger
  useEffect(() => {
    const handleOpenSearchEvent = () => {
      setIsCommandSearchOpen(true);
      setHasOpenedSearch(true);
    };
    window.addEventListener('open-command-search', handleOpenSearchEvent);

    const handleKeyDown = (e: KeyboardEvent) => {
      const isMeta = e.metaKey || e.ctrlKey;

      if ((e.key === 'k' || e.key === 'K') && isMeta) {
        e.preventDefault();
        setIsCommandSearchOpen((prev) => {
          if (!prev) setHasOpenedSearch(true);
          return !prev;
        });
        return;
      }

      const targetEl = e.target as HTMLElement | null;
      const isInputOrInteractive =
        Boolean(targetEl) &&
        (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(targetEl!.tagName) ||
          targetEl!.isContentEditable ||
          Boolean(targetEl!.closest?.('[contenteditable="true"]')) ||
          Boolean(targetEl!.closest?.('input, textarea, select, button, [role="dialog"], [aria-modal="true"], dialog')));

      const hasActiveModal =
        isCommandSearchOpen ||
        isShortcutsOpen ||
        isFullPlayerOpen ||
        Boolean(document.querySelector('[aria-modal="true"], dialog[open], [data-modal-open="true"], [role="combobox"]'));

      if (isInputOrInteractive || hasActiveModal) {
        if (e.key === 'Escape') {
          targetEl?.blur();
          setIsShortcutsOpen(false);
          setIsCommandSearchOpen(false);
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        actions.togglePlayPause();
      } else if (e.code === 'ArrowRight' && isMeta) {
        e.preventDefault();
        actions.nextTrack();
      } else if (e.code === 'ArrowLeft' && isMeta) {
        e.preventDefault();
        actions.prevTrack();
      } else if (e.key === '?' && !isMeta) {
        e.preventDefault();
        setIsShortcutsOpen((prev) => {
          if (!prev) setHasOpenedShortcuts(true);
          return !prev;
        });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setIsShortcutsOpen(false);
        setIsCommandSearchOpen(false);
        actions.toggleFullPlayer(false);
        actions.toggleLyrics(false);
        actions.toggleBackgroundMode(false);
      } else if ((e.key === 'z' || e.key === 'Z') && !isMeta && !e.altKey) {
        e.preventDefault();
        actions.toggleBackgroundMode();
      } else if ((e.key === 'p' || e.key === 'P') && !isMeta) {
        e.preventDefault();
        actions.toggleCompactMode();
      } else if ((e.key === 'm' || e.key === 'M') && !isMeta) {
        e.preventDefault();
        actions.toggleMute();
      } else if ((e.key === 'f' || e.key === 'F') && !isMeta) {
        e.preventDefault();
        actions.toggleFullPlayer(!isFullPlayerOpen);
      } else if ((e.key === 'n' || e.key === 'N') && !isMeta) {
        e.preventDefault();
        actions.toggleFullPlayer(false);
      } else if (e.key === '[' || ((e.key === 'b' || e.key === 'B') && isMeta)) {
        e.preventDefault();
        actions.toggleLeftSidebar();
      } else if (e.key === ']' || ((e.key === 'r' || e.key === 'R') && isMeta && e.shiftKey)) {
        e.preventDefault();
        actions.toggleRightPanel();
      } else if ((e.key === 'l' || e.key === 'L') && !isMeta) {
        e.preventDefault();
        actions.toggleLyrics();
      } else if ((e.key === 'i' || e.key === 'I') && isMeta) {
        e.preventDefault();
        const cur = currentTrackRef.current;
        if (cur) actions.runAiFingerprint(cur);
      } else if (!isMeta && !e.altKey && !e.shiftKey && e.key >= '1' && e.key <= '9') {
        const targetTab = KEYBOARD_NAV_SHORTCUTS[e.key];
        if (targetTab) {
          e.preventDefault();
          actions.setActiveTab(targetTab);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('open-command-search', handleOpenSearchEvent);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [actions, isCommandSearchOpen, isShortcutsOpen, isFullPlayerOpen]);

  useEffect(() => {
    if (activeTab === 'media_inspector') {
      actions.openMediaInspector();
      actions.setActiveTab('home');
    }
  }, [activeTab, actions]);

  const renderViewByKey = (key: string) => {
    switch (key) {
      case 'home':
        return <HomeView />;
      case 'library':
        return <LibraryView />;
      case 'artists':
        return <ArtistsView />;
      case 'playlists':
        return <PlaylistsView />;
      case 'ai_magic':
        return <AiMagicView />;
      case 'tagging':
        return <TaggingQueueView />;
      case 'drives':
        return <RemoteDrivesView />;
      case 'equalizer':
        return <EqualizerView />;
      case 'keys':
        return <ApiKeyManagerView />;
      case 'offline':
        return <HomeView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <HomeView />;
    }
  };

  const bottomStackHeightMobile = currentTrack
    ? 'calc(8.5rem + env(safe-area-inset-bottom, 0px))'
    : 'calc(4rem + env(safe-area-inset-bottom, 0px))';

  const bottomStackHeightDesktop = currentTrack ? '6rem' : '0px';

  return (
    <div
      id="app-shell"
      className="relative flex h-screen h-[100dvh] w-screen max-w-[100vw] flex-col overflow-hidden bg-slate-950 text-slate-100 selection:bg-orange-500 selection:text-white"
      style={
        {
          '--bottom-stack-mobile': bottomStackHeightMobile,
          '--bottom-stack-desktop': bottomStackHeightDesktop,
          '--bottom-stack': 'var(--bottom-stack-mobile)',
        } as React.CSSProperties
      }
    >
      {/* Skip to Main Content Accessibility Landmark */}
      <a href="#center-workspace-scroll" className="skip-to-content">
        Skip to main content
      </a>

      {/* Dynamic Ambient Lighting Glow */}
      <DynamicAmbientGlow />

      {/* Universal Desktop Context Menu */}
      <UniversalContextMenu />

      {/* Top App Header */}
      <Header />
      <BackgroundFolderScanStatus />

      {/* Main Responsive 3-Pane Body */}
      <div
        className={`relative z-10 flex flex-1 min-h-0 overflow-hidden transition-[padding] duration-200 ${
          currentTrack
            ? 'pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))] md:pb-24'
            : 'pb-[calc(4rem+env(safe-area-inset-bottom,0px))] md:pb-0'
        }`}
      >
        {/* Left Pane */}
        <NavigationSidebar />

        {/* Center Workspace */}
        <main
          id="center-workspace-scroll"
          role="main"
          tabIndex={-1}
          className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden p-3 sm:p-5 lg:p-6 max-w-full scrollbar-spotify focus:outline-none"
        >
          <div className="w-full">
            {isBackgroundMode && !isFullPlayerOpen && (
              <div
                role="status"
                className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/35 bg-slate-950/95 px-4 py-3 shadow-lg"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">
                      Background Saver Mode Active
                    </p>
                    <p className="text-xs text-slate-400 truncate">
                      Visualizer, ambient animations, and background scans are paused while audio keeps playing.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => actions.toggleBackgroundMode(false)}
                  className="shrink-0 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 transition-colors cursor-pointer"
                >
                  Resume UI (Z)
                </button>
              </div>
            )}
            <KineticRefreshTrigger />
            <WorkspaceViewTransition viewKey={activeTab} renderView={renderViewByKey} />
          </div>
        </main>

        {/* Right Pane */}
        <RightContextPanel />
      </div>

      {/* Floating Bottom-Right Resume Left Off Banner */}
      <ResumeLeftOffBanner />

      {/* Persistent Mini-Player */}
      <MiniPlayer />

      {/* Mobile Bottom Navigation */}
      <MobileNavBar />

      {/* Full-Screen Player Canvas */}
      {hasOpenedFullPlayer && <FullScreenPlayer />}

      {/* Modals mounted on demand */}
      {hasOpenedShortcuts && (
        <KeyboardShortcutsModal
          isOpen={isShortcutsOpen}
          onClose={() => setIsShortcutsOpen(false)}
        />
      )}

      {hasOpenedSearch && (
        <CommandSearchModal
          isOpen={isCommandSearchOpen}
          onClose={() => setIsCommandSearchOpen(false)}
        />
      )}

      {hasOpenedAssistant && <SmartSongAssistantModal />}
      {hasOpenedAddToPlaylist && <AddToPlaylistModal />}
      {hasOpenedRemoveFromPlaylists && <RemoveFromPlaylistsModal />}
      {hasOpenedMediaHealth && <MediaHealthModal />}

      {/* Desktop PiP Mini-Dock */}
      <CompactMiniDock />

      {/* Bootloader & Startup Sequence */}
      <SiteBootTransition />
    </div>
  );
}
