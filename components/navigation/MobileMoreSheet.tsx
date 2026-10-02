'use client';

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { APP_TABS, TabDefinition } from '@/lib/nav/tabs';
import { AnimatedNavIcon } from '@/components/ui/AnimatedNavIcon';
import { X, ChevronRight } from 'lucide-react';

interface MobileMoreSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileMoreSheet({ isOpen, onClose }: MobileMoreSheetProps) {
  const [
    { activeTab, tracks, cachedOfflineTrackIds, remoteDrives, customization },
    actions,
  ] = usePlayerStore((s) => ({
    activeTab: s.activeTab,
    tracks: s.tracks,
    cachedOfflineTrackIds: s.cachedOfflineTrackIds,
    remoteDrives: s.remoteDrives,
    customization: s.customization,
  }));

  const reduceMotion = Boolean(customization?.reduceMotion);

  const getBadge = (id: string) => {
    if (id === 'tagging') {
      const dirty = tracks.filter((t) => t.tagsDirty).length;
      return dirty > 0 ? `${dirty} pending` : undefined;
    }
    if (id === 'offline') {
      return cachedOfflineTrackIds.length > 0 ? `${cachedOfflineTrackIds.length}` : undefined;
    }
    if (id === 'drives') {
      return remoteDrives.length > 0 ? `${remoteDrives.length}` : undefined;
    }
    return undefined;
  };

  const moreTabs = APP_TABS.filter((t) => !t.showOnMobileNav);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end md:hidden">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            aria-hidden="true"
          />

          {/* Bottom Sheet Modal */}
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={
              reduceMotion
                ? { duration: 0.1 }
                : { type: 'spring', damping: 28, stiffness: 320, mass: 0.8 }
            }
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-more-title"
            className="relative z-10 max-h-[85vh] w-full rounded-t-3xl border-t border-slate-800 bg-slate-950/98 p-5 shadow-2xl backdrop-blur-2xl overflow-y-auto"
            style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}
          >
            {/* Sheet Handle */}
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-700/60" />

            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 id="mobile-more-title" className="text-base font-bold text-slate-100">
                  More Destinations
                </h2>
                <p className="text-2xs text-slate-400">
                  AI tools, storage drives, and system settings
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close navigation sheet"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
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
                    className={`group flex w-full items-center justify-between rounded-2xl p-3.5 transition-all text-left ${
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
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
