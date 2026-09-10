'use client';

import React from 'react';
import { usePlayerStore, PlayerState } from '@/lib/store/playerStore';
import { AnimatedNavIcon } from '@/components/ui/AnimatedNavIcon';

export function MobileNavBar() {
  const [{ activeTab, customization }, actions] = usePlayerStore((s) => ({
    activeTab: s.activeTab,
    customization: s.customization,
  }));

  const tabs: Array<{ id: PlayerState['activeTab']; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'library', label: 'Library' },
    { id: 'playlists', label: 'Playlists' },
    { id: 'ai_magic', label: 'AI Magic' },
    { id: 'settings', label: 'Settings' },
  ];

  const reduceMotion = Boolean(customization?.reduceMotion);

  return (
    <nav aria-label="Mobile Navigation" className="fixed bottom-0 left-0 right-0 z-20 flex md:hidden border-t border-slate-800/80 bg-slate-950/95 backdrop-blur-xl px-2 py-1.5 justify-around items-center">
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            type="button"
            key={tab.id}
            id={`mobile-tab-${tab.id}`}
            onClick={() => actions.setActiveTab(tab.id)}
            aria-label={tab.label}
            aria-current={isActive ? 'page' : undefined}
            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all duration-200 ${
              isActive ? 'text-orange-400 font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <AnimatedNavIcon
              tabId={tab.id}
              isActive={isActive}
              className={`h-5 w-5 transition-transform ${isActive ? 'scale-110 text-orange-400' : ''}`}
              reduceMotion={reduceMotion}
            />
            <span className="text-[10px] mt-0.5">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
