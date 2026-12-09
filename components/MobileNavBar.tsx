'use client';

/*
 * Render the Mobile Nav Bar interface in the MobileNavBar.tsx area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/store/playerStore.ts`, `components/ui/AnimatedNavIcon.tsx`.
 */

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { AnimatedNavIcon } from '@/components/ui/AnimatedNavIcon';
import { MobileMoreSheet } from '@/components/navigation/MobileMoreSheet';
import { MoreHorizontal } from 'lucide-react';
import { TABS } from '@/lib/nav/tabs';
import { prefetchViewChunk } from '@/lib/nav/viewLoaders';

export function MobileNavBar() {
  const [{ activeTab, customization }, actions] = usePlayerStore((s) => ({
    activeTab: s.activeTab,
    customization: s.customization,
  }));

  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const primaryTabs = TABS.filter((t) => t.showOnMobile);

  const isMoreActive = !primaryTabs.some((t) => t.id === activeTab);
  const reduceMotion = Boolean(customization?.reduceMotion);

  return (
    <>
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-20 flex md:hidden border-t border-slate-800/80 bg-slate-950/98 px-2 pt-1 justify-around items-center"
        style={{
          contain: 'layout paint',
          paddingBottom: 'calc(0.25rem + env(safe-area-inset-bottom, 0px))',
        }}
      >
        {primaryTabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              type="button"
              key={tab.id}
              id={`mobile-tab-${tab.id}`}
              onClick={() => actions.setActiveTab(tab.id)}
              onTouchStart={() => prefetchViewChunk(tab.id)}
              onMouseEnter={() => prefetchViewChunk(tab.id)}
              onFocus={() => prefetchViewChunk(tab.id)}
              aria-label={tab.label}
              aria-current={isActive ? 'page' : undefined}
              className={`focus-ring hit-44 relative flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-colors duration-150 select-none min-h-[44px] min-w-[48px] touch-manipulation cursor-pointer ${
                isActive ? 'text-[var(--accent-strong)] font-bold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId="active-mobile-nav-pill"
                  className="absolute inset-0 rounded-xl bg-[var(--accent-surface)] border border-[var(--accent-border)] pointer-events-none z-0"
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
              <div className="relative z-10 flex flex-col items-center">
                <AnimatedNavIcon
                  tabId={tab.id}
                  isActive={isActive}
                  className={`h-5 w-5 transition-transform duration-150 ${isActive ? 'scale-110 text-[var(--accent-strong)]' : ''}`}
                  reduceMotion={reduceMotion}
                />
                <span className="text-2xs mt-0.5 tracking-tight">{tab.label}</span>
              </div>
            </button>
          );
        })}

        {/* More Tab */}
        <button
          type="button"
          id="mobile-tab-more"
          onClick={() => setIsMoreOpen(true)}
          aria-label="More navigation destinations"
          aria-expanded={isMoreOpen}
          className={`focus-ring hit-44 relative flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-colors duration-150 select-none min-h-[44px] min-w-[48px] touch-manipulation cursor-pointer ${
            isMoreActive ? 'text-[var(--accent-strong)] font-bold' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {isMoreActive && (
            <motion.div
              layoutId="active-mobile-nav-pill"
              className="absolute inset-0 rounded-xl bg-[var(--accent-surface)] border border-[var(--accent-border)] pointer-events-none z-0"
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
          <div className="relative z-10 flex flex-col items-center">
            <MoreHorizontal
              className={`h-5 w-5 transition-transform duration-150 ${isMoreActive ? 'scale-110 text-[var(--accent-strong)]' : ''}`}
              aria-hidden="true"
            />
            <span className="text-2xs mt-0.5 tracking-tight">More</span>
          </div>
        </button>
      </nav>

      <MobileMoreSheet isOpen={isMoreOpen} onClose={() => setIsMoreOpen(false)} />
    </>
  );
}
