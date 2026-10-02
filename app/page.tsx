'use client';

import React, { useEffect, useState, useRef } from 'react';
import dynamic from 'next/dynamic';
import { usePlayerStore } from '@/lib/store/playerStore';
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
import { KEYBOARD_NAV_SHORTCUTS } from '@/lib/nav/tabs';

const ViewSkeleton = () => (
  <div className="space-y-4 animate-pulse p-4">
    <div className="h-8 w-48 rounded-lg bg-slate-800/80" />
    <div className="h-64 w-full rounded-2xl bg-slate-900/60 border border-slate-800/40" />
  </div>
);

// Dynamically split heavy workspace views
const LibraryView = dynamic(() => import('@/components/workspace/LibraryView').then((m) => m.LibraryView), {
  loading: () => <ViewSkeleton />,
  ssr: false,
});
const ArtistsView = dynamic(() => import('@/components/workspace/ArtistsView').then((m) => m.ArtistsView), {
  loading: () => <ViewSkeleton />,
  ssr: false,
});
const RemoteDrivesView = dynamic(() => import('@/components/workspace/RemoteDrivesView').then((m) => m.RemoteDrivesView), {
  loading: () => <ViewSkeleton />,
  ssr: false,
});
const AiMagicView = dynamic(() => import('@/components/workspace/AiMagicView').then((m) => m.AiMagicView), {
  loading: () => <ViewSkeleton />,
  ssr: false,
});
const TaggingQueueView = dynamic(() => import('@/components/workspace/TaggingQueueView').then((m) => m.TaggingQueueView), {
  loading: () => <ViewSkeleton />,
  ssr: false,
});
const EqualizerView = dynamic(() => import('@/components/workspace/EqualizerView').then((m) => m.EqualizerView), {
  loading: () => <ViewSkeleton />,
  ssr: false,
});
const ApiKeyManagerView = dynamic(() => import('@/components/workspace/ApiKeyManagerView').then((m) => m.ApiKeyManagerView), {
  loading: () => <ViewSkeleton />,
  ssr: false,
});
const OfflineVaultView = dynamic(() => import('@/components/workspace/OfflineVaultView').then((m) => m.OfflineVaultView), {
  loading: () => <ViewSkeleton />,
  ssr: false,
});
const PlaylistsView = dynamic(() => import('@/components/workspace/PlaylistsView').then((m) => m.PlaylistsView), {
  loading: () => <ViewSkeleton />,
  ssr: false,
});
const SettingsView = dynamic(() => import('@/components/workspace/SettingsView').then((m) => m.SettingsView), {
  loading: () => <ViewSkeleton />,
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
const MediaHealthModal = dynamic(
  () => import('@/components/modals/MediaHealthModal').then((m) => m.MediaHealthModal),
  { ssr: false }
);

function useWorkspaceInitialization(activeTab: string) {
  useEffect(() => {
    let cancelled = false;
    let observer: IntersectionObserver | null = null;
    let fallbackTimer: NodeJS.Timeout | null = null;

    const performScrollReset = () => {
      if (cancelled) return;
      const scrollEl = document.getElementById('center-workspace-scroll');
      if (scrollEl && scrollEl.scrollTop !== 0) {
        scrollEl.scrollTop = 0;
      }
    };

    const setupObserver = () => {
      if (cancelled) return;
      const scrollEl = document.getElementById('center-workspace-scroll');
      const targetId = activeTab === 'home' ? 'home-view-container' : `workspace-view-${activeTab}`;
      const targetEl =
        document.getElementById(targetId) ||
        document.getElementById(`workspace-view-${activeTab}`) ||
        (scrollEl?.firstElementChild as HTMLElement | null);

      if (typeof window !== 'undefined' && 'IntersectionObserver' in window && scrollEl && targetEl) {
        if (observer) {
          observer.disconnect();
        }

        observer = new IntersectionObserver(
          (entries) => {
            if (cancelled) return;
            for (const entry of entries) {
              if (entry.isIntersecting || entry.target.isConnected) {
                performScrollReset();
                observer?.disconnect();
                observer = null;
                break;
              }
            }
          },
          {
            root: scrollEl,
            rootMargin: '0px',
            threshold: 0,
          }
        );

        observer.observe(targetEl);
      } else {
        performScrollReset();
      }
    };

    if (activeTab === 'home') {
      setupObserver();
      fallbackTimer = setTimeout(setupObserver, 50);
    } else {
      fallbackTimer = setTimeout(setupObserver, 160);
    }

    return () => {
      cancelled = true;
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
      }
    };
  }, [activeTab]);
}

export default function HomePage() {
  const [
    {
      activeTab,
      currentTrack,
      isFullPlayerOpen,
      isSongAssistantModalOpen,
      isAddToPlaylistModalOpen,
      isMediaInspectorOpen,
    },
    actions,
  ] = usePlayerStore((s) => ({
    activeTab: s.activeTab,
    currentTrack: s.currentTrack,
    isFullPlayerOpen: s.isFullPlayerOpen,
    isSongAssistantModalOpen: s.isSongAssistantModalOpen,
    isAddToPlaylistModalOpen: s.isAddToPlaylistModalOpen,
    isMediaInspectorOpen: s.isMediaInspectorOpen,
  }));

  const currentTrackRef = useRef(currentTrack);
  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  useWorkspaceInitialization(activeTab);
  useBackgroundPowerOptimizer();

  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isCommandSearchOpen, setIsCommandSearchOpen] = useState(false);

  // Lazy-mount state keepers (mount on first request, remain mounted for exit animations)
  const [hasOpenedFullPlayer, setHasOpenedFullPlayer] = useState(false);
  const [hasOpenedShortcuts, setHasOpenedShortcuts] = useState(false);
  const [hasOpenedSearch, setHasOpenedSearch] = useState(false);
  const [hasOpenedAssistant, setHasOpenedAssistant] = useState(false);
  const [hasOpenedAddToPlaylist, setHasOpenedAddToPlaylist] = useState(false);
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

  // Initialize store and keyboard shortcuts
  useEffect(() => {
    actions.initFromStorage();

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
          Boolean(targetEl!.closest?.('input, textarea, select, button')));

      if (isInputOrInteractive) {
        if (e.key === 'Escape') {
          targetEl?.blur();
        }
        return;
      }

      const hasActiveModal =
        isCommandSearchOpen ||
        isShortcutsOpen ||
        Boolean(document.querySelector('[aria-modal="true"], dialog[open], [data-modal-open="true"], [role="combobox"]'));

      if (hasActiveModal) {
        if (e.key === 'Escape' && !isMeta) {
          e.preventDefault();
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
      } else if ((e.key === 'p' || e.key === 'P') && !isMeta) {
        e.preventDefault();
        actions.toggleCompactMode();
      } else if ((e.key === 'm' || e.key === 'M') && !isMeta) {
        e.preventDefault();
        actions.toggleMute();
      } else if ((e.key === 'f' || e.key === 'F') && !isMeta) {
        e.preventDefault();
        actions.toggleFullPlayer(true);
      } else if ((e.key === 'n' || e.key === 'N') && !isMeta) {
        e.preventDefault();
        actions.toggleFullPlayer(false);
      } else if ((e.key === 'l' || e.key === 'L') && !isMeta) {
        e.preventDefault();
        actions.toggleLyrics();
      } else if ((e.key === 'i' || e.key === 'I') && isMeta) {
        e.preventDefault();
        const cur = currentTrackRef.current;
        if (cur) actions.runAiFingerprint(cur);
      } else if ((e.key === 'd' || e.key === 'D') && isMeta) {
        e.preventDefault();
        const cur = currentTrackRef.current;
        if (cur) actions.cacheTrackOffline(cur.id);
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
  }, [actions, isCommandSearchOpen, isShortcutsOpen]);

  useEffect(() => {
    if (activeTab === 'media_inspector') {
      actions.openMediaInspector();
      actions.setActiveTab('home');
    }
  }, [activeTab, actions]);

  const renderActiveView = () => {
    switch (activeTab) {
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
        return <OfflineVaultView />;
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
            <KineticRefreshTrigger />
            <WorkspaceViewTransition viewKey={activeTab}>
              {renderActiveView()}
            </WorkspaceViewTransition>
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
      {hasOpenedMediaHealth && <MediaHealthModal />}

      {/* Desktop PiP Mini-Dock */}
      <CompactMiniDock />

      {/* Bootloader & Startup Sequence */}
      <SiteBootTransition />
    </div>
  );
}
