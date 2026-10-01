'use client';

import React, { useEffect, useState, useRef } from 'react';
import dynamic from 'next/dynamic';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Header } from '@/components/Header';
import { NavigationSidebar } from '@/components/NavigationSidebar';
import { RightContextPanel } from '@/components/RightContextPanel';
import { MiniPlayer } from '@/components/player/MiniPlayer';
import { FullScreenPlayer } from '@/components/player/FullScreenPlayer';
import { MobileNavBar } from '@/components/MobileNavBar';
import { HomeView } from '@/components/workspace/HomeView';
import { WorkspaceViewTransition } from '@/components/workspace/WorkspaceViewTransition';
import { SiteBootTransition } from '@/components/transitions/SiteBootTransition';
import { KineticRefreshTrigger } from '@/components/transitions/KineticRefreshTrigger';
import { ResumeLeftOffBanner } from '@/components/ResumeLeftOffBanner';
import { KeyboardShortcutsModal } from '@/components/modals/KeyboardShortcutsModal';
import { CommandSearchModal } from '@/components/modals/CommandSearchModal';
import { SmartSongAssistantModal } from '@/components/modals/SmartSongAssistantModal';
import { AddToPlaylistModal } from '@/components/modals/AddToPlaylistModal';
import { MediaHealthModal } from '@/components/modals/MediaHealthModal';
import { DynamicAmbientGlow } from '@/components/ui/DynamicAmbientGlow';
import { UniversalContextMenu } from '@/components/ui/UniversalContextMenu';
import { CompactMiniDock } from '@/components/player/CompactMiniDock';
import { useBackgroundPowerOptimizer } from '@/lib/hooks/useBackgroundPowerOptimizer';

const ViewSkeleton = () => (
  <div className="space-y-4 animate-pulse p-4">
    <div className="h-8 w-48 rounded-lg bg-slate-800/80" />
    <div className="h-64 w-full rounded-2xl bg-slate-900/60 border border-slate-800/40" />
  </div>
);

// Dynamically split heavy workspace views and modals to minimize initial JS bundle size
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

// Unified initialization hook that ensures the active workspace view (specifically HomeView)
// is correctly mounted and its scroll container is reliably reset to top, using a performant
// IntersectionObserver-based approach for DOM ready state detection (eliminating recursive rAF loops).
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
      // Immediate observer setup with a single deferred fallback tick for dynamic mount
      setupObserver();
      fallbackTimer = setTimeout(setupObserver, 50);
    } else {
      // Coordinate scroll reset with the 160ms exit transition of the outgoing tab
      // so the exiting view doesn't abruptly snap to top while fading out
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
  const [activeTab, actions] = usePlayerStore((s) => s.activeTab);
  const [currentTrack] = usePlayerStore((s) => s.currentTrack);
  const [isBackgroundMode] = usePlayerStore((s) => s.isBackgroundMode);
  const currentTrackRef = useRef(currentTrack);
  
  // Activate unified workspace view initialization and scroll validation
  useWorkspaceInitialization(activeTab);
  
  // Activate automatic system-wide background power & DSP optimizer
  useBackgroundPowerOptimizer();
  
  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isCommandSearchOpen, setIsCommandSearchOpen] = useState(false);

  // Native zero-latency 120Hz smooth scrolling restored

  // Initialize store and keyboard shortcuts
  useEffect(() => {
    actions.initFromStorage();

    const handleOpenSearchEvent = () => setIsCommandSearchOpen(true);
    window.addEventListener('open-command-search', handleOpenSearchEvent);

    // Global keyboard shortcuts
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMeta = e.metaKey || e.ctrlKey;

      // Handle Cmd/Ctrl + K or / to open search anywhere
      if ((e.key === 'k' || e.key === 'K') && isMeta) {
        e.preventDefault();
        setIsCommandSearchOpen((prev) => !prev);
        return;
      }

      // Ignore if user is typing in an input, textarea, select, or contenteditable
      const targetEl = e.target as HTMLElement | null;
      const isInput =
        Boolean(targetEl) &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(targetEl!.tagName) ||
          targetEl!.isContentEditable ||
          Boolean(targetEl!.closest?.('[contenteditable="true"]')) ||
          Boolean(targetEl!.closest?.('input, textarea, select')));

      if (isInput) {
        if (e.key === 'Escape') {
          targetEl?.blur();
        }
        return;
      }

      // If active modal/dialog is open, do not intercept single-key navigation/toggles
      const hasActiveModal =
        isCommandSearchOpen ||
        isShortcutsOpen ||
        Boolean(document.querySelector('[role="dialog"], dialog[open], [data-modal-open="true"]'));

      if (hasActiveModal && !isMeta) {
        if (e.key === 'Escape') {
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
        setIsShortcutsOpen((prev) => !prev);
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
        const tabMap: Record<string, 'home' | 'library' | 'playlists' | 'ai_magic' | 'tagging' | 'drives' | 'equalizer' | 'offline' | 'settings'> = {
          '1': 'home',
          '2': 'library',
          '3': 'playlists',
          '4': 'ai_magic',
          '5': 'tagging',
          '6': 'drives',
          '7': 'equalizer',
          '8': 'offline',
          '9': 'settings',
        };
        const targetTab = tabMap[e.key];
        if (targetTab) {
          e.preventDefault();
          actions.setActiveTab(targetTab);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [actions, isCommandSearchOpen, isShortcutsOpen]);

  useEffect(() => {
    if (activeTab === 'media_inspector') {
      actions.openMediaInspector();
      actions.setActiveTab('home');
    }
  }, [activeTab, actions]);

  // Dynamically render only the active workspace view.
  // This enables clean Framer Motion unmounting, completely eliminates the ghost transition stutter,
  // halts background re-renders/polling on inactive tabs, and avoids eager loading of all code-split chunks at launch.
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
      case 'media_inspector':
        return <HomeView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <HomeView />;
    }
  };

  return (
    <div className="relative flex h-screen h-[100dvh] w-screen max-w-[100vw] flex-col overflow-hidden bg-slate-950 text-slate-100 selection:bg-orange-500 selection:text-white">
      {/* Skip to Main Content Accessibility Landmark */}
      <a href="#center-workspace-scroll" className="skip-to-content">
        Skip to main content
      </a>

      {/* Dynamic Ambient Lighting Glow Engine with Smooth 1.2s Dual-Buffered Cross-Fade */}
      <DynamicAmbientGlow />

      {/* Universal Native-Grade Desktop Context Menu */}
      <UniversalContextMenu />

      {/* Top App Header */}
      <Header />

      {/* Main Responsive 3-Pane Body (Left Nav, Center Workspace, Right Context) */}
      <div
        className={`relative z-10 flex flex-1 min-h-0 overflow-hidden transition-[padding] duration-200 ${
          currentTrack
            ? 'pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))] md:pb-24'
            : 'pb-[calc(4rem+env(safe-area-inset-bottom,0px))] md:pb-0'
        }`}
      >
        {/* Left Pane: Desktop Collapsible Navigation Sidebar / Icon-Rail */}
        <NavigationSidebar />

        {/* Center Workspace: Dynamic Tab View with Delegated Inner Scrolling */}
        <main
          id="center-workspace-scroll"
          role="main"
          tabIndex={-1}
          className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden p-3 sm:p-5 lg:p-6 max-w-full scrollbar-spotify focus:outline-none"
        >
          <div className="mx-auto max-w-7xl 2xl:max-w-[1600px] w-full">
            <KineticRefreshTrigger />
            <WorkspaceViewTransition viewKey={activeTab}>
              {renderActiveView()}
            </WorkspaceViewTransition>
          </div>
        </main>

        {/* Right Pane: Spotify-Grade Collapsible Context Panel (Track Info, Queue & Synced Lyrics) */}
        <RightContextPanel />
      </div>

      {/* Floating Bottom-Right Resume Left Off Session Prompt */}
      <ResumeLeftOffBanner />

      {/* Persistent Mini-Player (Pinned Bottom Bar) */}
      <MiniPlayer />

      {/* Mobile-Only Bottom Navigation Tabs */}
      <MobileNavBar />

      {/* Full-Screen Player Canvas Modal (For Gestures, Lyrics, & Vinyl Artwork) */}
      <FullScreenPlayer />

      {/* Keyboard Shortcuts Cheat-Sheet Modal */}
      <KeyboardShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {/* Global Spotlight Search & Command Modal */}
      <CommandSearchModal
        isOpen={isCommandSearchOpen}
        onClose={() => setIsCommandSearchOpen(false)}
      />

      {/* Unified Smart Song Assistant / Smart Identifier Modal */}
      <SmartSongAssistantModal />

      {/* Unified Add to Playlist Modal */}
      <AddToPlaylistModal />

      {/* Media Health & Diagnostics Inspector Modal */}
      <MediaHealthModal />

      {/* Floating Desktop PiP Mini-Dock */}
      <CompactMiniDock />

      {/* Physics-Overloaded Site Bootloader & Startup Sequence */}
      <SiteBootTransition />
    </div>
  );
}
