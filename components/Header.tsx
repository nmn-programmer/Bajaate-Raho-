'use client';

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Kbd } from '@/components/ui';
import {
  Sparkles,
  Search,
  Wifi,
  WifiOff,
  Sliders,
  Sun,
  Moon,
  ListMusic,
  PanelLeftOpen,
} from 'lucide-react';

export function Header() {
  const [
    { isPlaying, searchQuery, customization, isOnline, isAiProcessing, aiStatusMessage, isLeftSidebarCollapsed },
    actions,
  ] = usePlayerStore((s) => ({
    isPlaying: s.isPlaying,
    searchQuery: s.searchQuery,
    customization: s.customization,
    isOnline: s.isOnline,
    isAiProcessing: s.isAiProcessing,
    aiStatusMessage: s.aiStatusMessage,
    isLeftSidebarCollapsed: s.isLeftSidebarCollapsed,
  }));

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-xl px-4 py-2.5 sm:px-6">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
        {/* Brand & Logo */}
        <div className="flex items-center gap-3">
          {/* Quick expand left sidebar button in top row if sidebar is collapsed */}
          {isLeftSidebarCollapsed && (
            <button
              type="button"
              id="header-btn-expand-left-sidebar"
              onClick={() => actions.toggleLeftSidebar()}
              aria-label="Expand Left Sidebar"
              title="Expand Left Navigation Sidebar"
              className="focus-ring hit-44 flex items-center justify-center h-10 w-10 rounded-xl bg-slate-900/80 border border-slate-800/80 text-orange-400 hover:text-orange-300 hover:border-orange-500/50 hover:bg-slate-800 transition-all cursor-pointer shrink-0"
            >
              <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
            </button>
          )}

          <div
            id="brand-logo"
            onClick={() => actions.setActiveTab('home')}
            className="flex cursor-pointer items-center gap-2.5 select-none"
          >
            {/* Animated Equalizer Boombox Icon */}
            <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-orange-500 via-rose-500 to-pink-600 shadow-lg shadow-orange-500/20">
              <div className="flex items-end gap-0.5 h-5">
                <span className={`w-1 rounded-full bg-white ${isPlaying ? 'animate-wave-1' : 'h-2'}`} />
                <span className={`w-1 rounded-full bg-white ${isPlaying ? 'animate-wave-2' : 'h-4'}`} />
                <span className={`w-1 rounded-full bg-white ${isPlaying ? 'animate-wave-3' : 'h-5'}`} />
                <span className={`w-1 rounded-full bg-white ${isPlaying ? 'animate-wave-4' : 'h-3'}`} />
                <span className={`w-1 rounded-full bg-white ${isPlaying ? 'animate-wave-5' : 'h-2'}`} />
              </div>
            </div>

            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-lg sm:text-xl font-black tracking-tight text-white">
                  Bajaate <span style={{ color: '#ffffff' }}>Raho!</span>
                </h1>
              </div>
            </div>
          </div>
        </div>

        {/* Global Spotlight Search & Command Trigger Bar */}
        <div className="relative flex-1 max-w-md hidden sm:block">
          <button
            type="button"
            id="global-search-trigger"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('open-command-search'));
            }}
            onKeyDown={(e) => {
              if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                window.dispatchEvent(new CustomEvent('open-command-search'));
              }
            }}
            aria-label="Open spotlight search and command palette"
            className="focus-ring hit-44 flex w-full items-center justify-between rounded-xl bg-slate-900/90 border border-slate-800/80 py-2 pl-3.5 pr-2.5 text-xs text-slate-400 hover:border-orange-500/60 hover:text-slate-200 transition-all text-left shadow-sm group cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Search className="h-4 w-4 text-orange-400 shrink-0 group-hover:scale-110 transition-transform" aria-hidden="true" />
              <span className="truncate">Search songs, playlists, DSP & AI tools...</span>
            </div>
            <Kbd className="hidden md:inline-flex" aria-label="Command K">
              ⌘K
            </Kbd>
          </button>
        </div>

        {/* Action Controls & Indicators */}
        <div className="flex items-center gap-2">
          {/* Network / Offline Pill */}
          <div
            className={`flex items-center gap-1 rounded-xl px-2.5 py-1 text-2xs font-bold ${
              isOnline
                ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
                : 'bg-amber-500/10 border border-amber-500/20 text-amber-400'
            }`}
            title={isOnline ? 'Online - Remote Sync Active' : 'Offline - Playing from IndexedDB Vault'}
          >
            {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            <span className="hidden sm:inline">{isOnline ? 'LIVE' : 'OFFLINE'}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
