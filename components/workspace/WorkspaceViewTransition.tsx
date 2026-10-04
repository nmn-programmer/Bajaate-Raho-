'use client';

import React, { useState, useEffect, useCallback, useRef, createContext, useContext, useLayoutEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { useReducedMotion } from '@/lib/hooks/useReducedMotion';
import { TabId, useNavDirection } from '@/lib/nav/tabs';
import { resolveScene, SceneCtx, MotionPrefs, Scene } from '@/lib/motion/scenes';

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
  children: React.ReactNode;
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
 * Orchestrates directional transitions between workspace views with AnimatePresence mode="wait",
 * direction tracking, lightweight 140ms exit transitions, compositor-only transforms (TR-02/TR-04),
 * per-tab scroll memory (T13a.5), user archetype overrides (T13a.6), stage choreography handshake (T13d.3c),
 * and performance instrumentation (T13a.8 & T13d.4).
 */
export function WorkspaceViewTransition({ viewKey, children }: WorkspaceViewTransitionProps) {
  const [
    { customization, selectedArtistName, selectedPlaylistId },
  ] = usePlayerStore((s) => ({
    customization: s.customization,
    selectedArtistName: s.selectedArtistName,
    selectedPlaylistId: s.selectedPlaylistId,
  }));

  const isReducedMotion = useReducedMotion();
  const { resetScroll } = useStageScroll();

  const tabId = viewKey as TabId;
  const dir = useNavDirection(tabId);
  const speed = Math.max(0.25, Math.min(3.0, customization?.animationSpeed ?? 1.0));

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
  }, [viewKey]);

  const ctx: SceneCtx = { dir, speed, origin };

  const [isEntering, setIsEntering] = useState(true);
  const [prevViewKey, setPrevViewKey] = useState(viewKey);
  const lastFiredKeyRef = useRef<string | null>(null);

  // Reset entering state when navigating to a new tab
  if (viewKey !== prevViewKey) {
    setPrevViewKey(viewKey);
    setIsEntering(true);
  }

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

  // T13d.3c: Handshake function called when real view content mounts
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

    // Trigger item entering choreography for the scene's duration
    setIsEntering(true);
    const enterDurationMs = isCrossfade ? Math.round(180 / speed) : Math.round((scene?.enterMs || 450) / speed);
    setTimeout(() => {
      setIsEntering(false);
    }, enterDurationMs);
  }, [viewKey, isCrossfade, scene, speed]);

  // T13a.5: Optional scroll memory restoration for heavy collection tabs (library, artists, playlists)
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

  // Safety fallback to guarantee data-entering is cleared
  useEffect(() => {
    if (!isEntering) return;
    const expectedDuration = isCrossfade
      ? 160
      : Math.round(scene.enterMs / speed) + 80;
    const timer = setTimeout(() => {
      setIsEntering(false);
    }, expectedDuration);
    return () => clearTimeout(timer);
  }, [isEntering, isCrossfade, scene, speed, viewKey]);

  // Entrance & Exit animation variants for the stage
  const enterVariants = isCrossfade
    ? {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        transition: { duration: 0.12 },
      }
    : scene.enter(ctx);

  const exitVariants = isCrossfade
    ? {
        opacity: 0,
        transition: { duration: 0.12 },
      }
    : scene.exit(ctx);

  const sceneId = isCrossfade ? 'crossfade' : scene.id;
  const perspectiveVal =
    !isCrossfade && scene.perspective ? `${scene.perspective}px` : undefined;

  return (
    <StageContext.Provider value={{ beginChoreography, isEntering }}>
      <AnimatePresence
        mode="popLayout"
        initial={false}
        onExitComplete={() => {
          resetScroll();
        }}
      >
        <motion.div
          key={viewKey}
          id={`workspace-view-${viewKey}`}
          custom={ctx}
          initial={enterVariants.initial}
          animate={enterVariants.animate}
          exit={exitVariants}
          transition={enterVariants.transition}
          onAnimationComplete={() => {
            beginChoreography();
          }}
          data-scene={sceneId}
          data-entering={isEntering ? 'true' : 'false'}
          className={`w-full ${!isCrossfade ? `scene-${sceneId}` : 'scene-crossfade'} ${
            isEntering ? 'overflow-clip max-h-[calc(100dvh-var(--header-h,4rem))]' : ''
          }`}
          style={{
            perspective: perspectiveVal,
            willChange: isEntering ? 'transform, opacity' : 'auto',
            '--ox': `${origin?.x ?? 50}%`,
            '--oy': `${origin?.y ?? 20}%`,
          } as React.CSSProperties}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </StageContext.Provider>
  );
}

// Export ViewStage alias as specified in task T13a.4
export const ViewStage = WorkspaceViewTransition;
