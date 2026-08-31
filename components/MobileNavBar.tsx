'use client';

import React from 'react';
import { usePlayerStore, PlayerState } from '@/lib/store/playerStore';
import {
  Music,
  ListMusic,
  Sparkles,
  Tag,
  Settings,
  HardDrive,
  Download,
} from 'lucide-react';

export function MobileNavBar() {
  const [{ activeTab }, actions] = usePlayerStore((s) => ({ activeTab: s.activeTab }));

  const tabs: Array<{ id: PlayerState['activeTab']; label: string; icon: React.ElementType }> = [
    { id: 'library', label: 'Library', icon: Music },
    { id: 'playlists', label: 'Playlists', icon: ListMusic },
    { id: 'drives', label: 'Drives', icon: HardDrive },
    { id: 'ai_magic', label: 'AI Magic', icon: Sparkles },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-20 flex md:hidden border-t border-slate-800 bg-slate-950/95 backdrop-blur-xl px-2 py-1.5 justify-around items-center">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            id={`mobile-tab-${tab.id}`}
            onClick={() => actions.setActiveTab(tab.id)}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all ${
              isActive ? 'text-orange-400 font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className={`h-5 w-5 ${isActive ? 'scale-110 text-orange-400' : ''}`} />
            <span className="text-[10px] mt-0.5">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
