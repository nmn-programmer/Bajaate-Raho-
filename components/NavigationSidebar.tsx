'use client';

import React from 'react';
import { usePlayerStore, PlayerState } from '@/lib/store/playerStore';
import {
  Music,
  HardDrive,
  Sparkles,
  Tag,
  ListMusic,
  Download,
  Settings,
  Sliders,
  Youtube,
  Plus,
} from 'lucide-react';

interface NavItem {
  id: PlayerState['activeTab'];
  label: string;
  icon: React.ElementType;
  badge?: string | number;
}

export function NavigationSidebar() {
  const [
    { tracks, playlists, remoteDrives, cachedOfflineTrackIds, activeTab, audioSettings },
    actions,
  ] = usePlayerStore((s) => ({
    tracks: s.tracks,
    playlists: s.playlists,
    remoteDrives: s.remoteDrives,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    activeTab: s.activeTab,
    audioSettings: s.audioSettings,
  }));

  const navItems: NavItem[] = [
    { id: 'library', label: 'Audio Library', icon: Music, badge: tracks.length },
    { id: 'playlists', label: 'Playlists', icon: ListMusic, badge: playlists.length },
    { id: 'ai_magic', label: 'AI Magic & Vibes', icon: Sparkles },
    { id: 'tagging', label: 'Batch Tagging', icon: Tag, badge: tracks.filter((t) => t.tagsDirty).length || undefined },
    { id: 'drives', label: 'Drives & Storage', icon: HardDrive, badge: remoteDrives.length },
    { id: 'offline', label: 'Offline Vault', icon: Download, badge: cachedOfflineTrackIds.length || undefined },
    { id: 'settings', label: 'Settings & DSP', icon: Settings },
  ];

  return (
    <aside className="w-64 shrink-0 flex-col justify-between border-r border-slate-800/80 bg-slate-950/60 p-4 hidden md:flex min-h-[calc(100vh-65px-80px)]">
      <div className="space-y-6">
        {/* Main Navigation Menu */}
        <div>
          <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Navigation
          </p>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  id={`nav-tab-${item.id}`}
                  onClick={() => actions.setActiveTab(item.id)}
                  className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-orange-500/20 to-rose-500/20 text-orange-400 border border-orange-500/30'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 transition-colors ${
                        isActive ? 'text-orange-400' : 'text-slate-400 group-hover:text-slate-200'
                      }`}
                    />
                    <span>{item.label}</span>
                  </div>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isActive
                          ? 'bg-orange-500 text-slate-950'
                          : 'bg-slate-800 text-slate-400 group-hover:bg-slate-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Quick Import Action */}
          <div className="pt-3">
            <button
              id="btn-sidebar-import-youtube"
              onClick={() => actions.openYouTubeImportModal()}
              className="flex w-full items-center justify-between rounded-xl border border-red-500/30 bg-gradient-to-r from-red-500/10 via-rose-500/10 to-orange-500/10 hover:from-red-500/20 hover:to-rose-500/20 px-3 py-2 text-xs font-bold text-red-400 hover:text-red-300 transition-all shadow-sm active:scale-95 group"
            >
              <div className="flex items-center gap-2">
                <Youtube className="h-4 w-4 text-red-500 group-hover:scale-110 transition-transform" />
                <span>Import YouTube</span>
              </div>
              <Plus className="h-3.5 w-3.5 text-red-400" />
            </button>
          </div>
        </div>

        {/* Quick DSP Status Card */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
            <span className="flex items-center gap-1.5 text-slate-300">
              <Sliders className="h-3.5 w-3.5 text-orange-400" />
              DSP Engine
            </span>
            <button
              onClick={() => actions.setActiveTab('settings')}
              className="text-[10px] text-orange-400 font-bold hover:underline"
            >
              Configure
            </button>
          </div>

          <div className="space-y-1 text-[11px]">
            <div className="flex items-center justify-between text-slate-400">
              <span>Speed</span>
              <span className="font-mono font-bold text-white">{audioSettings.playbackSpeed || 1.0}x</span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span>Equalizer</span>
              <span className="font-bold text-rose-400 capitalize">
                {audioSettings.equalizerEnabled ? audioSettings.equalizerPreset : 'Off'}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span>Sleep Timer</span>
              <span className="font-bold text-emerald-400">
                {audioSettings.sleepTimerDuration ? `${Math.round(audioSettings.sleepTimerDuration / 60)}m` : 'Off'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Connected Drives Status Card */}
      <div className="rounded-2xl border border-slate-800/80 bg-gradient-to-br from-slate-900/60 to-slate-950/90 p-3 text-xs space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-400 font-medium">Remote Sync</span>
          <span className="font-bold text-emerald-400">
            {remoteDrives.filter((d) => d.isConnected).length} Drives
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-400 font-medium">Model Engine</span>
          <span className="font-bold text-pink-400">Gemini 3.5 Flash</span>
        </div>
        <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-800/60">
          <span className="text-slate-400 font-medium">Build Version</span>
          <span className="font-mono font-bold text-orange-400">v2.0.0</span>
        </div>
      </div>
    </aside>
  );
}
