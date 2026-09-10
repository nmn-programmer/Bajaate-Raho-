'use client';

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import {
  Sparkles,
  Search,
  Wifi,
  WifiOff,
  Sliders,
  Sun,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  ListMusic,
} from 'lucide-react';

export function Header() {
  const [
    { isPlaying, searchQuery, customization, isOnline, isAiProcessing, aiStatusMessage, isRightPanelOpen },
    actions,
  ] = usePlayerStore((s) => ({
    isPlaying: s.isPlaying,
    searchQuery: s.searchQuery,
    customization: s.customization,
    isOnline: s.isOnline,
    isAiProcessing: s.isAiProcessing,
    aiStatusMessage: s.aiStatusMessage,
    isRightPanelOpen: s.isRightPanelOpen,
  }));

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-xl px-4 py-2.5 sm:px-6">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
        {/* Brand & Logo */}
        <div className="flex items-center gap-3">
          <div
            id="brand-logo"
            onClick={() => actions.setActiveTab('home')}
            className="flex cursor-pointer items-center gap-2.5 transition-transform hover:scale-105"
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
                  Bajaate <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-rose-400 to-pink-500">Raho!</span>
                </h1>
                <span className="inline-block rounded-full bg-orange-500/15 border border-orange-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-orange-400">
                  v2.5.1
                </span>
                <span className="hidden sm:inline-block rounded-full bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                  AI HI-FI
                </span>
              </div>
              <p className="hidden md:block text-[11px] text-slate-400 leading-tight">
                Remote Storage & AI Metadata Management
              </p>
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
            aria-label="Open spotlight search and command palette"
            className="flex w-full items-center justify-between rounded-xl bg-slate-900/90 border border-slate-800/80 py-2 pl-3.5 pr-2.5 text-xs text-slate-400 hover:border-orange-500/60 hover:text-slate-200 transition-all text-left shadow-sm group"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Search className="h-4 w-4 text-orange-400 shrink-0 group-hover:scale-110 transition-transform" aria-hidden="true" />
              <span className="truncate">Search songs, artists, playlists, DSP & AI tools...</span>
            </div>
            <kbd className="hidden md:inline-flex items-center gap-0.5 rounded-md border border-slate-700/80 bg-slate-800/90 px-2 py-0.5 text-[10px] font-mono text-slate-400" aria-label="Command K">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Action Controls & Indicators */}
        <div className="flex items-center gap-2">
          {/* Dark / Light Mode Toggle */}
          <button
            type="button"
            id="btn-header-theme-toggle"
            onClick={() =>
              actions.setCustomization({
                colorMode: customization.colorMode === 'light' ? 'dark' : 'light',
              })
            }
            aria-label={`Switch to ${customization.colorMode === 'light' ? 'Dark' : 'Light'} Mode`}
            title={`Switch to ${customization.colorMode === 'light' ? 'Dark' : 'Light'} Mode`}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-slate-300 hover:bg-slate-800 hover:text-white transition-all active:scale-95"
          >
            {customization.colorMode === 'light' ? (
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 text-slate-300" aria-hidden="true" />
            )}
          </button>

          {/* Network / Offline Pill */}
          <div
            className={`flex items-center gap-1 rounded-xl px-2 py-1 text-[10px] font-bold ${
              isOnline
                ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
                : 'bg-amber-500/10 border border-amber-500/20 text-amber-400'
            }`}
            title={isOnline ? 'Online - Remote Sync Active' : 'Offline - Playing from IndexedDB Vault'}
          >
            {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            <span className="hidden sm:inline">{isOnline ? 'LIVE' : 'OFFLINE'}</span>
          </div>

          {/* Right Context Panel Toggle */}
          <button
            type="button"
            id="btn-header-toggle-right-panel"
            onClick={() => actions.toggleRightPanel()}
            aria-label={isRightPanelOpen ? 'Collapse side panel' : 'Expand side panel with track info, queue and lyrics'}
            aria-expanded={isRightPanelOpen}
            title={isRightPanelOpen ? 'Collapse Side Panel' : 'Expand Side Panel (Track Info, Queue & Lyrics)'}
            className={`flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-all active:scale-95 ${
              isRightPanelOpen
                ? 'border-orange-500/40 bg-orange-500/15 text-orange-400'
                : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            {isRightPanelOpen ? (
              <PanelRightClose className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelRightOpen className="h-4 w-4 text-orange-400" aria-hidden="true" />
            )}
            <span className="hidden lg:inline text-[11px]">Panel</span>
          </button>
        </div>
      </div>
    </header>
  );
}
