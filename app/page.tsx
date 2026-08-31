'use client';

import React, { useEffect } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Header } from '@/components/Header';
import { NavigationSidebar } from '@/components/NavigationSidebar';
import { RightContextPanel } from '@/components/RightContextPanel';
import { MiniPlayer } from '@/components/player/MiniPlayer';
import { FullScreenPlayer } from '@/components/player/FullScreenPlayer';
import { QueueDrawer } from '@/components/player/QueueDrawer';
import { SmartPlaylistModal } from '@/components/workspace/SmartPlaylistModal';
import { DeduplicateModal } from '@/components/workspace/DeduplicateModal';
import { MobileNavBar } from '@/components/MobileNavBar';
import { LibraryView } from '@/components/workspace/LibraryView';
import { RemoteDrivesView } from '@/components/workspace/RemoteDrivesView';
import { AiMagicView } from '@/components/workspace/AiMagicView';
import { TaggingQueueView } from '@/components/workspace/TaggingQueueView';
import { EqualizerView } from '@/components/workspace/EqualizerView';
import { ApiKeyManagerView } from '@/components/workspace/ApiKeyManagerView';
import { OfflineVaultView } from '@/components/workspace/OfflineVaultView';
import { PlaylistsView } from '@/components/workspace/PlaylistsView';
import { SettingsView } from '@/components/workspace/SettingsView';

export default function HomePage() {
  const [state, actions] = usePlayerStore();
  const currentTrackRef = React.useRef(state.currentTrack);

  useEffect(() => {
    currentTrackRef.current = state.currentTrack;
  }, [state.currentTrack]);

  // Initialize store and register PWA service worker
  useEffect(() => {
    actions.initFromStorage();

    // Register Service Worker for offline PWA
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => console.log('PWA Service Worker registered:', reg.scope))
        .catch((err) => console.warn('SW registration skipped:', err));
    }

    // Global keyboard shortcuts (Space: Play/Pause, ArrowRight: Next, ArrowLeft: Prev, Cmd+I: AI Identify)
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing in an input or textarea
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        actions.togglePlayPause();
      } else if (e.code === 'ArrowRight' && (e.metaKey || e.ctrlKey)) {
        actions.nextTrack();
      } else if (e.code === 'ArrowLeft' && (e.metaKey || e.ctrlKey)) {
        actions.prevTrack();
      } else if ((e.key === 'i' || e.key === 'I') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (currentTrackRef.current) {
          actions.runAiFingerprint(currentTrackRef.current).catch(console.warn);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [actions]);

  // Render the center workspace view based on active tab
  const renderActiveView = () => {
    switch (state.activeTab) {
      case 'library':
        return <LibraryView />;
      case 'drives':
        return <RemoteDrivesView />;
      case 'ai_magic':
        return <AiMagicView />;
      case 'tagging':
        return <TaggingQueueView />;
      case 'playlists':
        return <PlaylistsView />;
      case 'equalizer':
        return <EqualizerView />;
      case 'keys':
        return <ApiKeyManagerView />;
      case 'offline':
        return <OfflineVaultView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <LibraryView />;
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 selection:bg-orange-500 selection:text-white">
      {/* Top App Header */}
      <Header />

      {/* Main Responsive 3-Pane Body */}
      <div className="flex flex-1 overflow-hidden pb-24 md:pb-20">
        {/* Left Pane: Desktop Navigation Sidebar */}
        <NavigationSidebar />

        {/* Center Workspace: Dynamic Tab View */}
        <main className="flex-1 overflow-y-auto p-3 sm:p-6 lg:p-8 max-w-full">
          <div className="mx-auto max-w-6xl">
            {renderActiveView()}
          </div>
        </main>

        {/* Right Pane: Live Visualizer, Track Specs & Synced Lyrics */}
        <RightContextPanel />
      </div>

      {/* Persistent Mini-Player (Pinned Bottom Bar) */}
      <MiniPlayer />

      {/* Mobile-Only Bottom Navigation Tabs */}
      <MobileNavBar />

      {/* Full-Screen Player Canvas Modal (For Gestures, Lyrics, & Vinyl Artwork) */}
      <FullScreenPlayer />

      {/* Dynamic Queue Drawer & Endless Radio */}
      <QueueDrawer />

      {/* AI & Rule-Based Smart Playlist Studio Modal */}
      <SmartPlaylistModal />

      {/* Acoustic Deduplication Scanner Modal */}
      <DeduplicateModal />
    </div>
  );
}
