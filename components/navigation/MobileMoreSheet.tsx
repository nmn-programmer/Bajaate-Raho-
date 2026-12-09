'use client';

/*
 * Render the Mobile More Sheet interface in the navigation area.
 * Show this component’s content and handle its user actions.
 * Used by `components/MobileNavBar.tsx`; imports `lib/store/playerStore.ts`, `lib/nav/tabs.ts`.
 */

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { APP_TABS } from '@/lib/nav/tabs';
import { AnimatedNavIcon, Sheet } from '@/components/ui';
import { ChevronRight } from 'lucide-react';

interface MobileMoreSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileMoreSheet({ isOpen, onClose }: MobileMoreSheetProps) {
  const [
    { activeTab, tracks, cachedOfflineTrackIds, remoteDrives },
    actions,
  ] = usePlayerStore((s) => ({
    activeTab: s.activeTab,
    tracks: s.tracks,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    remoteDrives: s.remoteDrives,
  }));

  const getBadge = (id: string) => {
    if (id === 'tagging') {
      const dirty = tracks.filter((t) => t.tagsDirty).length;
      return dirty > 0 ? `${dirty} pending` : undefined;
    }
    if (id === 'drives') {
      return remoteDrives.length > 0 ? `${remoteDrives.length}` : undefined;
    }
    return undefined;
  };

  const moreTabs = APP_TABS.filter((t) => !t.showOnMobileNav);

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="More Destinations"
      description="AI tools, storage drives, and system settings"
      overlayClassName="md:hidden"
    >
      <div className="space-y-2 pt-2">
        {moreTabs.map((tab) => {
          const isActive = activeTab === tab.id;
          const badge = getBadge(tab.id);

          return (
            <button
              type="button"
              key={tab.id}
              onClick={() => {
                if (tab.id === 'media_inspector') {
                  actions.openMediaInspector();
                } else {
                  actions.setActiveTab(tab.id);
                }
                onClose();
              }}
              aria-label={`${tab.label}: ${tab.description || ''}`}
              className={`focus-ring hit-44 group flex w-full items-center justify-between rounded-2xl p-3.5 transition-all text-left cursor-pointer ${
                isActive
                  ? 'bg-orange-500/15 border border-orange-500/30 text-orange-400 font-bold'
                  : 'bg-slate-900/60 border border-slate-800/80 text-slate-300 hover:bg-slate-800/70 hover:text-white active:scale-[0.99]'
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    isActive
                      ? 'bg-orange-500/25 text-orange-400'
                      : 'bg-slate-800 text-slate-400 group-hover:text-slate-200'
                  }`}
                >
                  <AnimatedNavIcon tabId={tab.id} isActive={isActive} className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold truncate">{tab.label}</span>
                    {tab.shortcut && (
                      <span className="text-2xs font-mono text-slate-500">
                        (Key: {tab.shortcut})
                      </span>
                    )}
                  </div>
                  {tab.description && (
                    <p className="text-2xs text-slate-400 truncate mt-0.5">
                      {tab.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {badge && (
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-2xs font-mono text-orange-400 font-bold">
                    {badge}
                  </span>
                )}
                <ChevronRight className="h-4 w-4 text-slate-500 group-hover:text-slate-300" />
              </div>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
