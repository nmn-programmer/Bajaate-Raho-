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
import { LibraryView } from '@/components/workspace/LibraryView';
import { WorkspaceViewTransition } from '@/components/workspace/WorkspaceViewTransition';
import { SiteBootTransition } from '@/components/transitions/SiteBootTransition';
import { KineticRefreshTrigger } from '@/components/transitions/KineticRefreshTrigger';
import { YouTubePlayerHost } from '@/components/player/YouTubePlayerHost';
import { ResumeLeftOffBanner } from '@/components/ResumeLeftOffBanner';
import { KeyboardShortcutsModal } from '@/components/modals/KeyboardShortcutsModal';
import { YouTubeImportModal } from '@/components/modals/YouTubeImportModal';
import { CommandSearchModal } from '@/components/modals/CommandSearchModal';
import { SmartSongAssistantModal } from '@/components/modals/SmartSongAssistantModal';
import { AddToPlaylistModal } from '@/components/modals/AddToPlaylistModal';

const ViewSkeleton = () => (
  <div className="space-y-4 animate-pulse p-4">
    <div className="h-8 w-48 rounded-lg bg-slate-800/80" />
    <div className="h-64 w-full rounded-2xl bg-slate-900/60 border border-slate-800/40" />
  </div>
);

// Dynamically split heavy workspace views and modals to minimize initial JS bundle size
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
// is correctly mounted and its scroll container is reliably reset to top, with explicit validation.
function useWorkspaceInitialization(activeTab: string) {
  useEffect(() => {
    let cancelled = false;
    let rafId: number | null = null;

    const performScrollReset = () => {
      if (cancelled) return;
      const scrollEl = document.getElementById('center-workspace-scroll');
      if (scrollEl) {
        scrollEl.scrollTop = 0;
      }
    };

    if (activeTab === 'home') {
      // Validate that HomeView container is attached and ready in DOM before scrolling
      const validateAndResetHome = (attempts = 0) => {
        if (cancelled) return;
        const homeEl = document.getElementById('home-view-container');
        const scrollEl = document.getElementById('center-workspace-scroll');

        if (homeEl && scrollEl) {
          scrollEl.scrollTop = 0;
        } else if (attempts < 8) {
          rafId = requestAnimationFrame(() => validateAndResetHome(attempts + 1));
        } else {
          performScrollReset();
        }
      };

      rafId = requestAnimationFrame(() => validateAndResetHome(0));
    } else {
      rafId = requestAnimationFrame(performScrollReset);
    }

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [activeTab]);
}

export default function HomePage() {
  const [activeTab, actions] = usePlayerStore((s) => s.activeTab);
  const [currentTrack] = usePlayerStore((s) => s.currentTrack);
  const [isYouTubeImportModalOpen] = usePlayerStore((s) => s.isYouTubeImportModalOpen);
  const [isBackgroundMode] = usePlayerStore((s) => s.isBackgroundMode);
  const currentTrackRef = useRef(currentTrack);
  
  // Activate unified workspace view initialization and scroll validation
  useWorkspaceInitialization(activeTab);
  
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

      // Ignore if user is typing in an input or textarea
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        if (e.key === 'Escape') {
          (e.target as HTMLElement)?.blur();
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
  }, [actions]);

  // Render all workspace views persistently to eliminate tab switching delay & skeleton loading
  const renderActiveView = () => {
    return (
      <div className="w-full">
        <div style={{ display: activeTab === 'home' ? 'block' : 'none' }}>
          <HomeView />
        </div>
        <div style={{ display: activeTab === 'library' ? 'block' : 'none' }}>
          <LibraryView />
        </div>
        <div style={{ display: activeTab === 'drives' ? 'block' : 'none' }}>
          <RemoteDrivesView />
        </div>
        <div style={{ display: activeTab === 'ai_magic' ? 'block' : 'none' }}>
          <AiMagicView />
        </div>
        <div style={{ display: activeTab === 'tagging' ? 'block' : 'none' }}>
          <TaggingQueueView />
        </div>
        <div style={{ display: activeTab === 'playlists' ? 'block' : 'none' }}>
          <PlaylistsView />
        </div>
        <div style={{ display: activeTab === 'equalizer' ? 'block' : 'none' }}>
          <EqualizerView />
        </div>
        <div style={{ display: activeTab === 'keys' ? 'block' : 'none' }}>
          <ApiKeyManagerView />
        </div>
        <div style={{ display: activeTab === 'offline' ? 'block' : 'none' }}>
          <OfflineVaultView />
        </div>
        <div style={{ display: activeTab === 'settings' ? 'block' : 'none' }}>
          <SettingsView />
        </div>
      </div>
    );
  };

  return (
    <div className="relative flex h-screen h-[100dvh] w-screen max-w-[100vw] flex-col overflow-hidden bg-slate-950 text-slate-100 selection:bg-orange-500 selection:text-white">
      {/* Skip to Main Content Accessibility Landmark */}
      <a href="#center-workspace-scroll" className="skip-to-content">
        Skip to main content
      </a>

      {/* Ambient Lighting Mesh Gradient Overlay (Adapts dynamically to active song cover art, disabled in Background Mode) */}
      {!isBackgroundMode && (
        <div
          id="ambient-artwork-glow"
          className="pointer-events-none absolute inset-0 z-0 opacity-20 dark:opacity-35 transition-all duration-700 ease-out track-accent-ambient"
        />
      )}

      {/* Top App Header */}
      <header role="banner" className="relative z-30 shrink-0">
        <Header />
      </header>

      {/* Main Responsive 3-Pane Body (Left Nav, Center Workspace, Right Context) */}
      <div className="relative z-10 flex flex-1 min-h-0 overflow-hidden pb-24 md:pb-20">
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
            <ResumeLeftOffBanner />
            <KineticRefreshTrigger />
            <WorkspaceViewTransition viewKey={activeTab}>
              {renderActiveView()}
            </WorkspaceViewTransition>
          </div>
        </main>

        {/* Right Pane: Spotify-Grade Collapsible Context Panel (Track Info, Queue & Synced Lyrics) */}
        <aside aria-label="Context and Lyrics Panel" className="shrink-0">
          <RightContextPanel />
        </aside>
      </div>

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

      {/* YouTube Player Audio Engine Host */}
      <YouTubePlayerHost />

      {/* YouTube Audio Link Importer Modal */}
      <YouTubeImportModal
        isOpen={isYouTubeImportModalOpen}
        onClose={() => actions.closeYouTubeImportModal()}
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

      {/* Physics-Overloaded Site Bootloader & Startup Sequence */}
      <SiteBootTransition />
    </div>
  );
}
