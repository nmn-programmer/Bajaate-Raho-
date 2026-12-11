'use client';

/*
 * Manage workspace screen mounting and transitions when the user changes tabs.
 * Keep active and exiting screens mounted, then release dormant screen trees using the memory and power settings.
 * `app/page.tsx` supplies each screen; shared preferences come from `playerStore` and scenes from `lib/motion/scenes.ts`.
 */

import React, { useState, useEffect, useCallback, useRef, createContext, useContext, useLayoutEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { useReducedMotion } from '@/lib/hooks/useReducedMotion';
import { TabId, useNavDirection } from '@/lib/nav/tabs';
import { resolveScene, SceneCtx, MotionPrefs, Scene } from '@/lib/motion/scenes';
import { WorkspaceErrorBoundary } from '@/components/ui/WorkspaceErrorBoundary';
import { playerStoreActions } from '@/lib/store/playerStore';

const STANDARD_IDLE_TTL_MS = 4 * 60 * 1000; // 4 minutes
const LOW_RESOURCE_IDLE_TTL_MS = 60 * 1000; // 60 seconds
const MEMORY_SAVER_IDLE_TTL_MS = 10_000; // Free inactive workspace views after 10 seconds.
const MAX_DORMANT_TABS = 2; // active + up to 2 most recent tabs

interface StageContextValue {
  beginChoreography: () => void;
  isEntering: boolean;
}

export const StageContext = createContext<StageContextValue>({
  beginChoreography: () => {},
  isEntering: false,
});

export function useStageChoreography() {
  return useContext(StageContext);
}

/**
 * ViewRoot (T13d.3c)
 * Tiny wrapper component used around view content to execute choreography handshake
 * with the stage as soon as real content mounts.
 */
export function ViewRoot({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const { beginChoreography } = useStageChoreography();

  useLayoutEffect(() => {
    beginChoreography();
  }, [beginChoreography]);

  return <div className={`w-full ${className}`}>{children}</div>;
}

// Module-level performance history buffer for T13d.4 diagnostics
export interface NavPerfEntry {
  tab: string;
  durationMs: number;
  timestamp: number;
}
export const NAV_PERF_HISTORY: NavPerfEntry[] = [];

/**
 * Marks navigation start on pointerdown/intent
 */
export function markNavStart(tab: string) {
  if (typeof performance === 'undefined') return;
  try {
    performance.mark(`nav:start:${tab}`);
    performance.mark('nav:start');
  } catch {}
}

interface WorkspaceViewTransitionProps {
  viewKey: string;
  renderView?: (key: string) => React.ReactNode;
  children?: React.ReactNode;
}

// Module-level persistent scroll positions per tab (T13a.5)
const tabScrollPositions = new Map<string, number>();

/**
 * useStageScroll provides deterministic scroll resetting of the main workspace scroller.
 * Called immediately inside onExitComplete when the outgoing view finishes unmounting,
 * guaranteeing the entering view always mounts at the top without visible offset snap (fixing TR-09).
 */
export function useStageScroll() {
  const scrollRef = useRef<HTMLElement | null>(null);

  const resetScroll = useCallback(() => {
    if (typeof document === 'undefined') return;
    const scrollEl = scrollRef.current || document.getElementById('center-workspace-scroll');
    if (scrollEl && scrollEl.scrollTop !== 0) {
      scrollEl.scrollTop = 0;
    }
  }, []);

  return { scrollRef, resetScroll };
}

/**
 * WorkspaceViewTransition / ViewStage
 * Keeps the current view and its short exit animation mounted. Old views are unmounted
 * after their idle limit so their UI trees can release memory. Playback state lives in
 * the shared store, so unmounting a view does not stop music or lose the active queue.
 */
export function WorkspaceViewTransition({ viewKey, renderView, children }: WorkspaceViewTransitionProps) {
  const [
    { customization, selectedArtistName, selectedPlaylistId, isBackgroundMode },
  ] = usePlayerStore((s) => ({
    customization: s.customization,
    selectedArtistName: s.selectedArtistName,
    selectedPlaylistId: s.selectedPlaylistId,
    isBackgroundMode: s.isBackgroundMode,
  }));

  const isLowResource = Boolean(
    customization?.lowPowerMode ||
      customization?.powerSaverMode ||
      customization?.batterySaverPreset
  );
  const isMemorySaverEnabled = customization?.memorySaverMode !== false;

  const isReducedMotion = useReducedMotion();
  const { resetScroll } = useStageScroll();

  const tabId = viewKey as TabId;
  const dir = useNavDirection(tabId);
  const speed = Math.max(0.25, Math.min(3.0, customization?.animationSpeed ?? 1.0));

  // Track last visit timestamps per view key for LRU + Idle-TTL eviction
  const lastVisitedAtRef = useRef<Map<string, number>>(new Map());

  // Mount active view immediately; avoid mounting extra heavy dormant trees at boot in Low Resource Mode
  const [mountedKeys, setMountedKeys] = useState<Set<string>>(() => new Set([viewKey]));

  const [isDocumentHidden, setIsDocumentHidden] = useState(false);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisChange = () => {
      setIsDocumentHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisChange);
    return () => document.removeEventListener('visibilitychange', handleVisChange);
  }, []);

  const motionPrefs: MotionPrefs = {
    reduceMotion: isReducedMotion,
    powerSaverMode: customization?.powerSaverMode,
    batterySaverPreset: customization?.batterySaverPreset,
    enableTransitionAnimations: customization?.enableTransitionAnimations !== false,
    isDocumentHidden,
    animationSpeed: speed,
    pageTransitionArchetype: customization?.pageTransitionArchetype || 'signature',
    pageTransitionDirection: customization?.pageTransitionDirection || 'horizontal',
  };

  const sceneResult = resolveScene(tabId, motionPrefs);
  const isCrossfade = sceneResult === 'crossfade';
  const scene: Scene = isCrossfade ? (null as unknown as Scene) : sceneResult;

  const [origin, setOrigin] = useState<{ x: number; y: number } | undefined>(undefined);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const rafId = requestAnimationFrame(() => {
      const navBtn = document.getElementById(`nav-tab-${viewKey}`);
      const stageEl = document.getElementById(`workspace-view-${viewKey}`);
      if (navBtn && stageEl) {
        const navRect = navBtn.getBoundingClientRect();
        const stageRect = stageEl.getBoundingClientRect();
        if (stageRect.width > 0 && stageRect.height > 0) {
          const centerX = navRect.left + navRect.width / 2;
          const centerY = navRect.top + navRect.height / 2;
          const ox = Math.round(((centerX - stageRect.left) / stageRect.width) * 100);
          const oy = Math.round(((centerY - stageRect.top) / stageRect.height) * 100);
          setOrigin({ x: ox, y: oy });
          return;
        }
      }
      setOrigin({ x: 50, y: 20 });
    });
    return () => cancelAnimationFrame(rafId);
  }, [viewKey]);

  const ctx: SceneCtx = { dir, speed, origin };

  const [isEntering, setIsEntering] = useState(true);
  const [prevViewKey, setPrevViewKey] = useState(viewKey);
  const [exitingKey, setExitingKey] = useState<string | null>(null);
  const lastFiredKeyRef = useRef<string | null>(null);

  const pruneDormantViews = useCallback(
    (currentActive: string, currentExiting: string | null) => {
      const now = Date.now();
      const ttlMs = isMemorySaverEnabled
        ? MEMORY_SAVER_IDLE_TTL_MS
        : isLowResource
          ? LOW_RESOURCE_IDLE_TTL_MS
          : STANDARD_IDLE_TTL_MS;
      const maxDormant = isBackgroundMode ? 0 : isLowResource ? 1 : MAX_DORMANT_TABS;

      setMountedKeys((prev) => {
        const dormantEntries: Array<{ key: string; ts: number }> = [];
        const keep = new Set<string>();

        for (const k of prev) {
          if (k === currentActive || k === currentExiting) {
            keep.add(k);
          } else {
            const ts = lastVisitedAtRef.current.get(k) ?? 0;
            if (!isBackgroundMode && now - ts < ttlMs) {
              dormantEntries.push({ key: k, ts });
            }
          }
        }

        // Keep at most maxDormant most recently visited dormant tabs
        dormantEntries.sort((a, b) => b.ts - a.ts);
        for (let i = 0; i < Math.min(maxDormant, dormantEntries.length); i++) {
          keep.add(dormantEntries[i].key);
        }

        if (keep.size === prev.size && Array.from(keep).every((k) => prev.has(k))) {
          return prev;
        }
        return keep;
      });
    },
    [isBackgroundMode, isLowResource, isMemorySaverEnabled]
  );

  // Synchronize entering/exiting keys during render so transitions start without effect cascades.
  if (!mountedKeys.has(viewKey)) {
    const next = new Set(mountedKeys);
    next.add(viewKey);
    setMountedKeys(next);
  }
  if (viewKey !== prevViewKey) {
    setPrevViewKey(viewKey);
    setExitingKey(prevViewKey);
    setIsEntering(true);
  }

  // Stamp lastVisitedAt for LRU eviction when viewKey changes
  useEffect(() => {
    lastVisitedAtRef.current.set(viewKey, Date.now());
  }, [viewKey]);

  // Clear outgoing exitingKey once the exit animation duration finishes
  useEffect(() => {
    if (!exitingKey) return;
    lastVisitedAtRef.current.set(exitingKey, Date.now());
    const exitMs = isCrossfade ? Math.round(120 / speed) : Math.round(200 / speed);
    const timer = setTimeout(() => {
      setExitingKey(null);
      pruneDormantViews(viewKey, null);
    }, exitMs);

    return () => clearTimeout(timer);
  }, [exitingKey, viewKey, isCrossfade, speed, pruneDormantViews]);

  // Evict dormant tabs at their actual idle deadline, then schedule the next one.
  // This avoids keeping heavy tab trees mounted just because a long polling interval has not run.
  useEffect(() => {
    pruneDormantViews(viewKey, exitingKey);

    const ttlMs = isMemorySaverEnabled
      ? MEMORY_SAVER_IDLE_TTL_MS
      : isLowResource
        ? LOW_RESOURCE_IDLE_TTL_MS
        : STANDARD_IDLE_TTL_MS;
    const nextExpiry = Array.from(mountedKeys)
      .filter((key) => key !== viewKey && key !== exitingKey)
      .reduce((nearest, key) => {
        const visitedAt = lastVisitedAtRef.current.get(key) ?? 0;
        return Math.min(nearest, visitedAt + ttlMs);
      }, Number.POSITIVE_INFINITY);

    if (!Number.isFinite(nextExpiry)) return;
    // Use one deadline timer instead of polling; visibility changes recalculate it if the OS delays it.
    const timeout = window.setTimeout(
      () => pruneDormantViews(viewKey, exitingKey),
      Math.max(0, nextExpiry - Date.now())
    );
    return () => window.clearTimeout(timeout);
  }, [
    viewKey,
    exitingKey,
    mountedKeys,
    isDocumentHidden,
    isLowResource,
    isMemorySaverEnabled,
    pruneDormantViews,
  ]);

  // Remember scroll offset of outgoing tab when navigating
  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') {
        const scrollEl = document.getElementById('center-workspace-scroll');
        if (scrollEl) {
          tabScrollPositions.set(viewKey, scrollEl.scrollTop);
        }
      }
    };
  }, [viewKey]);

  const isCrossfadeRef = useRef(isCrossfade);
  const speedRef = useRef(speed);
  const sceneEnterMsRef = useRef(scene?.enterMs || 360);

  useEffect(() => {
    isCrossfadeRef.current = isCrossfade;
    speedRef.current = speed;
    sceneEnterMsRef.current = scene?.enterMs || 360;
  }, [isCrossfade, speed, scene?.enterMs]);

  // Handshake function called when real view content mounts
  const beginChoreography = useCallback(() => {
    if (lastFiredKeyRef.current === viewKey) return;
    lastFiredKeyRef.current = viewKey;

    if (typeof performance !== 'undefined') {
      try {
        performance.mark(`view:content-ready:${viewKey}`);
        if (performance.getEntriesByName('nav:start').length > 0) {
          performance.measure('nav:first-content', 'nav:start', `view:content-ready:${viewKey}`);
          const measures = performance.getEntriesByName('nav:first-content');
          const lastMeasure = measures[measures.length - 1];
          if (lastMeasure) {
            NAV_PERF_HISTORY.unshift({
              tab: viewKey,
              durationMs: Math.round(lastMeasure.duration),
              timestamp: Date.now(),
            });
            if (NAV_PERF_HISTORY.length > 10) {
              NAV_PERF_HISTORY.pop();
            }
          }
        }
      } catch {}
    }

    setIsEntering(true);
    const enterDurationMs = isCrossfadeRef.current
      ? Math.round(120 / speedRef.current)
      : Math.round(sceneEnterMsRef.current / speedRef.current);
    setTimeout(() => {
      setIsEntering(false);
    }, enterDurationMs);
  }, [viewKey]);

  // Optional scroll memory restoration for collection tabs
  const prevArtistRef = useRef(selectedArtistName);
  const prevPlaylistRef = useRef(selectedPlaylistId);

  useEffect(() => {
    const artistChanged = selectedArtistName !== prevArtistRef.current;
    const playlistChanged = selectedPlaylistId !== prevPlaylistRef.current;
    prevArtistRef.current = selectedArtistName;
    prevPlaylistRef.current = selectedPlaylistId;

    if (customization?.restoreTabScroll !== false && ['library', 'artists', 'playlists'].includes(viewKey)) {
      if (viewKey === 'artists' && artistChanged && selectedArtistName) return;
      if (viewKey === 'playlists' && playlistChanged && selectedPlaylistId) return;

      const frameId = requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const savedPos = tabScrollPositions.get(viewKey);
          if (typeof savedPos === 'number' && savedPos > 0) {
            const scrollEl = document.getElementById('center-workspace-scroll');
            if (scrollEl) {
              scrollEl.scrollTop = savedPos;
            }
          }
        });
      });
      return () => cancelAnimationFrame(frameId);
    }
  }, [viewKey, customization?.restoreTabScroll, selectedArtistName, selectedPlaylistId]);

  return (
    <StageContext.Provider value={{ beginChoreography, isEntering }}>
      <div className="relative w-full min-h-full overflow-hidden">
        {Array.from(mountedKeys).map((key) => {
          const isActive = key === viewKey;
          const isExiting = key === exitingKey;
          const keyTabId = key as TabId;
          const keySceneResult = resolveScene(keyTabId, motionPrefs);
          const keyIsCrossfade = keySceneResult === 'crossfade';
          const keyScene: Scene = keyIsCrossfade ? (null as unknown as Scene) : keySceneResult;
          const keySceneId = keyIsCrossfade ? 'crossfade' : keyScene.id;

          const enterVariants = keyIsCrossfade
            ? {
                initial: { opacity: 0 },
                animate: { opacity: 1 },
                transition: { duration: 0.12 / speed },
              }
            : keyScene.enter(ctx);

          const exitVariants = keyIsCrossfade
            ? {
                opacity: 0,
                transition: { duration: 0.12 / speed },
              }
            : keyScene.exit(ctx);

          if (!isActive && !isExiting) {
            return (
              <div
                key={key}
                id={`workspace-view-${key}`}
                data-active="false"
                className="w-full absolute inset-0 hidden z-0 pointer-events-none opacity-0"
                aria-hidden="true"
              >
                {renderView ? renderView(key) : null}
              </div>
            );
          }

          if (isExiting) {
            return (
              <motion.div
                key={key}
                id={`workspace-view-${key}`}
                custom={ctx}
                initial={{ opacity: 1 }}
                animate={exitVariants}
                transition={exitVariants.transition}
                data-scene={keySceneId}
                data-active="exiting"
                className={`w-full absolute inset-0 z-0 pointer-events-none ${
                  !keyIsCrossfade ? `scene-${keySceneId}` : 'scene-crossfade'
                }`}
              >
                <WorkspaceErrorBoundary
                  viewKey={key}
                  onReset={() => playerStoreActions.setActiveTab('home')}
                >
                  {renderView ? renderView(key) : null}
                </WorkspaceErrorBoundary>
              </motion.div>
            );
          }

          return (
            <motion.div
              key={key}
              id={`workspace-view-${key}`}
              custom={ctx}
              initial={enterVariants.initial}
              animate={enterVariants.animate}
              transition={enterVariants.transition}
              onAnimationComplete={() => {
                beginChoreography();
              }}
              data-scene={keySceneId}
              data-active="true"
              data-entering={isEntering ? 'true' : 'false'}
              className={`w-full relative z-10 block pointer-events-auto opacity-100 ${
                !keyIsCrossfade ? `scene-${keySceneId}` : 'scene-crossfade'
              }`}
              style={
                {
                  '--ox': `${origin?.x ?? 50}%`,
                  '--oy': `${origin?.y ?? 20}%`,
                } as React.CSSProperties
              }
            >
              <WorkspaceErrorBoundary
                viewKey={key}
                onReset={() => {
                  if (key === 'artists') {
                    playerStoreActions.clearSelectedArtist();
                  } else {
                    playerStoreActions.setActiveTab('home');
                  }
                }}
              >
                {renderView ? renderView(key) : children}
              </WorkspaceErrorBoundary>
            </motion.div>
          );
        })}
      </div>
    </StageContext.Provider>
  );
}

// Export ViewStage alias as specified in task T13a.4
export const ViewStage = WorkspaceViewTransition;
