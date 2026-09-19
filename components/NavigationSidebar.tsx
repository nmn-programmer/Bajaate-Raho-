'use client';

import React, { useState } from 'react';
import { usePlayerStore, PlayerState } from '@/lib/store/playerStore';
import { AiTaskSidebarWidget } from '@/components/ai/AiTaskSidebarWidget';
import { AnimatedNavIcon } from '@/components/ui/AnimatedNavIcon';
import { motion } from 'motion/react';
import {
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Plus,
} from 'lucide-react';

interface NavItem {
  id: PlayerState['activeTab'];
  label: string;
  badge?: string | number;
}

// Proactively prefetch code-split view chunk on pointer hover for near-zero transition latency
const preloadTabChunk = (tab: PlayerState['activeTab']) => {
  switch (tab) {
    case 'library':
      import('@/components/workspace/LibraryView');
      break;
    case 'playlists':
      import('@/components/workspace/PlaylistsView');
      break;
    case 'ai_magic':
      import('@/components/workspace/AiMagicView');
      break;
    case 'tagging':
      import('@/components/workspace/TaggingQueueView');
      break;
    case 'drives':
      import('@/components/workspace/RemoteDrivesView');
      break;
    case 'offline':
      import('@/components/workspace/OfflineVaultView');
      break;
    case 'settings':
      import('@/components/workspace/SettingsView');
      break;
  }
};

export function NavigationSidebar() {
  const [
    { trackCount, dirtyTagsCount, playlistsCount, remoteDrivesCount, offlineCount, activeTab, isLeftSidebarCollapsed, reduceMotion },
    actions,
  ] = usePlayerStore((s) => ({
    trackCount: s.tracks.length,
    dirtyTagsCount: s.tracks.filter((t) => t.tagsDirty).length,
    playlistsCount: s.playlists.length,
    remoteDrivesCount: s.remoteDrives.length,
    offlineCount: s.cachedOfflineTrackIds.length,
    activeTab: s.activeTab,
    isLeftSidebarCollapsed: s.isLeftSidebarCollapsed,
    reduceMotion: Boolean(s.customization?.reduceMotion),
  }));

  const [hoveredTab, setHoveredTab] = useState<string | null>(null);
  const [isYoutubeHovered, setIsYoutubeHovered] = useState(false);

  const discoverItems: NavItem[] = [
    { id: 'home', label: 'Home & For You' },
    { id: 'library', label: 'Audio Library', badge: trackCount },
    { id: 'playlists', label: 'Playlists', badge: playlistsCount },
    { id: 'ai_magic', label: 'AI Magic & Vibes' },
    { id: 'tagging', label: 'Smart Identification', badge: dirtyTagsCount || undefined },
  ];

  const systemItems: NavItem[] = [
    { id: 'offline', label: 'Downloaded Songs', badge: offlineCount || undefined },
    { id: 'settings', label: 'Settings & DSP' },
  ];

  const isCollapsed = isLeftSidebarCollapsed;

  const renderNavButton = (item: NavItem) => {
    const isActive = activeTab === item.id;
    const isHovered = hoveredTab === item.id;

    return (
      <button
        type="button"
        key={item.id}
        id={`nav-tab-${item.id}`}
        onClick={() => actions.setActiveTab(item.id)}
        onMouseEnter={() => {
          setHoveredTab(item.id);
          preloadTabChunk(item.id);
        }}
        onMouseLeave={() => setHoveredTab(null)}
        aria-current={isActive ? 'page' : undefined}
        aria-label={`${item.label}${item.badge !== undefined ? ` (${item.badge})` : ''}`}
        title={isCollapsed ? item.label : undefined}
        className={`group relative flex w-full items-center rounded-xl text-xs font-semibold transition-colors duration-150 ${
          isCollapsed
            ? 'justify-center p-3'
            : 'justify-between px-3 py-2.5'
        } ${
          isActive
            ? 'text-orange-400 font-bold'
            : 'text-slate-400 hover:text-slate-100'
        }`}
      >
        {/* Windows 11 Fluent continuous sliding active indicator */}
        {isActive && (
          <motion.div
            layoutId="active-sidebar-nav-pill"
            className="absolute inset-0 rounded-xl bg-gradient-to-r from-orange-500/20 via-rose-500/15 to-transparent border border-orange-500/35 shadow-sm shadow-orange-500/10 pointer-events-none z-0"
            transition={
              reduceMotion
                ? { duration: 0 }
                : {
                    type: 'spring',
                    stiffness: 420,
                    damping: 34,
                    mass: 0.6,
                  }
            }
          />
        )}

        {/* Hover backdrop when not active */}
        {!isActive && (
          <div className="absolute inset-0 rounded-xl bg-transparent group-hover:bg-slate-900/80 transition-colors duration-150 pointer-events-none z-0" />
        )}

        <div className={`relative z-10 flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
          <AnimatedNavIcon
            tabId={item.id}
            isActive={isActive}
            isHovered={isHovered}
            className={`h-4 w-4 shrink-0 transition-colors ${
              isActive ? 'text-orange-400' : 'text-slate-400 group-hover:text-slate-200'
            }`}
            reduceMotion={reduceMotion}
          />
          {!isCollapsed && <span className="truncate">{item.label}</span>}
        </div>

        {!isCollapsed && item.badge !== undefined && (
          <span
            className={`relative z-10 rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 transition-colors ${
              isActive
                ? 'bg-orange-500 text-slate-950 shadow-sm'
                : 'bg-slate-800/90 text-slate-400 group-hover:bg-slate-700 group-hover:text-slate-200'
            }`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside
      id="left-navigation-sidebar"
      className={`shrink-0 flex flex-col justify-between border-r border-slate-800/80 bg-slate-950/80 backdrop-blur-xl hidden md:flex transition-[width,padding] duration-200 ease-[cubic-bezier(0.1,0.9,0.2,1)] h-full overflow-hidden select-none z-20 ${
        isCollapsed ? 'w-[72px] p-2.5' : 'w-60 lg:w-64 p-3.5'
      }`}
      style={{ contain: 'layout paint' }}
    >
      <div className="flex flex-col h-full justify-between overflow-hidden">
        {/* Top: Header & Discover Navigation */}
        <div className="flex flex-col overflow-y-auto overflow-x-hidden scrollbar-spotify space-y-4">
          {/* Navigation Header & Collapse Control */}
          <div className="flex items-center justify-between px-1.5 py-1">
            {!isCollapsed && (
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Main / Discover
              </span>
            )}
            <button
              type="button"
              id="btn-toggle-left-sidebar"
              onClick={() => actions.toggleLeftSidebar()}
              aria-label={isCollapsed ? 'Expand Navigation Sidebar' : 'Collapse Navigation Sidebar'}
              aria-expanded={!isCollapsed}
              title={isCollapsed ? 'Expand Navigation Sidebar' : 'Collapse Sidebar'}
              className={`flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800/80 hover:text-white transition-colors duration-150 active:scale-95 ${
                isCollapsed ? 'mx-auto' : ''
              }`}
            >
              {isCollapsed ? (
                <PanelLeftOpen className="h-4 w-4 text-orange-400" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Discover Nav Items */}
          <nav aria-label="Main & Discover Navigation" className="space-y-1 relative">
            {discoverItems.map(renderNavButton)}
          </nav>

          {/* Quick Import Action */}
          <div className="pt-1">
            <button
              type="button"
              id="btn-sidebar-import-youtube"
              onClick={() => actions.openYouTubeImportModal()}
              onMouseEnter={() => setIsYoutubeHovered(true)}
              onMouseLeave={() => setIsYoutubeHovered(false)}
              aria-label="Import Audio via YouTube Link"
              title="Import Audio via YouTube Link"
              className={`flex w-full items-center rounded-xl border border-red-500/30 bg-gradient-to-r from-red-500/10 via-rose-500/10 to-orange-500/10 hover:from-red-500/20 hover:to-rose-500/20 text-xs font-bold text-red-400 hover:text-red-300 transition-all shadow-sm active:scale-95 group ${
                isCollapsed ? 'justify-center p-3' : 'justify-between px-3 py-2'
              }`}
            >
              <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-2'}`}>
                <AnimatedNavIcon
                  tabId="youtube"
                  isActive={false}
                  isHovered={isYoutubeHovered}
                  className="h-4 w-4 text-red-500 shrink-0"
                  reduceMotion={reduceMotion}
                />
                {!isCollapsed && <span>Import YouTube Songs</span>}
              </div>
              {!isCollapsed && <Plus className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* Bottom Pinned: Library & System Section */}
        <div className="border-t border-slate-800/80 pt-3 space-y-1">
          {!isCollapsed && (
            <div className="px-1.5 pb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Library & System
              </span>
            </div>
          )}
          <nav aria-label="Library and System Navigation" className="space-y-1 relative">
            {systemItems.map(renderNavButton)}
          </nav>
        </div>
      </div>
    </aside>
  );
}
