'use client';

import React, { useEffect, useState, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Header } from '@/components/Header';
import { NavigationSidebar } from '@/components/NavigationSidebar';
import { RightContextPanel } from '@/components/RightContextPanel';
import { MiniPlayer } from '@/components/player/MiniPlayer';
import { FullScreenPlayer } from '@/components/player/FullScreenPlayer';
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
import { KeyboardShortcutsModal } from '@/components/modals/KeyboardShortcutsModal';

export default function HomePage() {
  const [activeTab, actions] = usePlayerStore((s) => s.activeTab);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);

  // Initialize store and register PWA service worker
  useEffect(() => {
    actions.initFromStorage();

    // Register Service Worker for offline PWA & audio caching
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => console.log('PWA Service Worker registered:', reg.scope))
        .catch((err) => console.warn('SW registration skipped:', err));
    }

    // Global keyboard shortcuts
    const handleKeyDown = (e: KeyboardEvent) => {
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
      } else if (e.code === 'ArrowRight' && (e.metaKey || e.ctrlKey)) {
        actions.nextTrack();
      } else if (e.code === 'ArrowLeft' && (e.metaKey || e.ctrlKey)) {
        actions.prevTrack();
      } else if (e.key === '?' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setIsShortcutsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsShortcutsOpen(false);
        actions.toggleFullPlayer(false);
        actions.toggleLyrics(false);
      } else if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        const searchInput = document.getElementById('search-input');
        if (searchInput) {
          searchInput.focus();
        }
      } else if (e.key === 'm' || e.key === 'M') {
        actions.toggleMute();
      } else if (e.key === 'f' || e.key === 'F') {
        actions.toggleFullPlayer();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [actions]);

  // Render the center workspace view based on active tab
  const renderActiveView = () => {
    switch (activeTab) {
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
      <Header onOpenShortcuts={() => setIsShortcutsOpen(true)} />

      {/* Main Responsive 3-Pane Body */}
      <div className="flex flex-1 overflow-hidden pb-24 md:pb-20">
        {/* Left Pane: Desktop Navigation Sidebar */}
        <NavigationSidebar />

        {/* Center Workspace: Dynamic Tab View with Ultra-Wide support */}
        <main className="flex-1 overflow-y-auto p-3 sm:p-6 lg:p-8 max-w-full">
          <div className="mx-auto max-w-7xl 2xl:max-w-[1600px] w-full">
            {renderActiveView()}
          </div>
        </main>

        {/* Right Pane: Live Visualizer, Track Specs, Lyrics & Mobile Drawer */}
        <RightContextPanel />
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
    </div>
  );
}
