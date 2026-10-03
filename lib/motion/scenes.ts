import { TargetAndTransition, Transition } from 'motion/react';
import { TabId, SceneId, TABS } from '@/lib/nav/tabs';
import { PageTransitionArchetype } from '@/types/audio';

export type { SceneId };

export interface SceneCtx {
  dir: 1 | -1 | 0;
  speed: number;
  origin?: { x: number; y: number };
}

export interface Scene {
  id: SceneId;
  perspective?: number; // px, applied on the stage when defined
  enter: (c: SceneCtx) => {
    initial: TargetAndTransition;
    animate: TargetAndTransition;
    transition: Transition;
  };
  exit: (c: SceneCtx) => {
    opacity: number;
    scale?: number;
    transition: Transition;
  }; // always lightweight, compositor-friendly
  css?: string; // class suffix: stage gets `scene-<id>`
  enterMs: number; // used to clear data-entering
}

export interface MotionPrefs {
  reduceMotion?: boolean;
  powerSaverMode?: boolean;
  batterySaverPreset?: boolean;
  enableTransitionAnimations?: boolean;
  isDocumentHidden?: boolean;
  animationSpeed?: number;
  pageTransitionArchetype?: PageTransitionArchetype;
  pageTransitionDirection?: 'horizontal' | 'vertical';
}

// Windows 11 Fluent / Apple deceleration curve: cubic-bezier(0.22, 1, 0.36, 1)
const EASE_OUT_SMOOTH = [0.22, 1, 0.36, 1] as const;

export const SCENES: Record<SceneId, Scene> = {
  neutral: {
    id: 'neutral',
    enterMs: 360,
    css: 'neutral',
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      const yOffset = c.dir === 1 ? 14 : c.dir === -1 ? -14 : 10;
      return {
        initial: { opacity: 0, y: yOffset, scale: 0.99 },
        animate: { opacity: 1, y: 0, scale: 1 },
        transition: {
          duration: 0.36 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  },

  home: {
    id: 'home',
    enterMs: 520,
    css: 'home',
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      const yOffset = c.dir === -1 ? 12 : -12;
      return {
        initial: { opacity: 0, y: yOffset, scale: 0.985 },
        animate: { opacity: 1, y: 0, scale: 1 },
        transition: {
          type: 'spring',
          stiffness: Math.round(380 * s),
          damping: Math.round(28 * Math.sqrt(s)),
          mass: 0.5,
        },
      };
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  },

  // Library Scene: "Crate Flip" with 3D perspective and forward/backward tilt
  library: {
    id: 'library',
    perspective: 1400,
    enterMs: 700,
    css: 'library',
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      const xOffset = c.dir * 24;
      return {
        initial: {
          opacity: 0,
          x: xOffset,
          y: 28,
          rotateX: -7,
          transformOrigin: '50% 0%',
        },
        animate: {
          opacity: 1,
          x: 0,
          y: 0,
          rotateX: 0,
          transformOrigin: '50% 0%',
        },
        transition: {
          duration: 0.70 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  },

  // Artists Scene: "Spotlight" with lateral 3D yaw hinge and stage perspective
  artists: {
    id: 'artists',
    perspective: 1600,
    enterMs: 720,
    css: 'artists',
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      const xPct = c.dir * 3;
      const rotY = c.dir * 5;
      const originX = 50 - c.dir * 30;
      return {
        initial: {
          opacity: 0,
          x: `${xPct}%`,
          rotateY: rotY,
          scale: 0.985,
          transformOrigin: `${originX}% 50%`,
        },
        animate: {
          opacity: 1,
          x: '0%',
          rotateY: 0,
          scale: 1,
          transformOrigin: `${originX}% 50%`,
        },
        transition: {
          duration: 0.72 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  },

  // Playlists Scene: "Deal" with fanning card deal and lateral drift
  playlists: {
    id: 'playlists',
    perspective: 1500,
    enterMs: 640,
    css: 'playlists',
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      const xPct = c.dir * 4;
      return {
        initial: {
          opacity: 0,
          x: `${xPct}%`,
          y: 12,
          scale: 0.99,
        },
        animate: {
          opacity: 1,
          x: '0%',
          y: 0,
          scale: 1,
        },
        transition: {
          duration: 0.64 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  },
  // AI Magic Scene: "Neural bloom" (T13c.1)
  ai: {
    id: 'ai',
    enterMs: 680,
    css: 'ai',
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      const ox = c.origin?.x !== undefined ? `${c.origin.x}%` : 'var(--ox, 50%)';
      const oy = c.origin?.y !== undefined ? `${c.origin.y}%` : 'var(--oy, 20%)';
      return {
        initial: {
          opacity: 0,
          scale: 0.94,
          transformOrigin: `${ox} ${oy}`,
        },
        animate: {
          opacity: 1,
          scale: 1,
          transformOrigin: `${ox} ${oy}`,
        },
        transition: {
          duration: 0.68 / s,
          ease: [0.16, 1, 0.3, 1],
        },
      };
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  },

  // Tagging Scene: "Scan sweep" (T13c.2)
  tagging: {
    id: 'tagging',
    enterMs: 320,
    css: 'tagging',
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        transition: {
          duration: 0.32 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  },

  // Remote Drives Scene: "Dock in" (T13c.3)
  drives: {
    id: 'drives',
    enterMs: 600,
    css: 'drives',
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        initial: {
          opacity: 0,
          y: 24,
          scale: 0.985,
        },
        animate: {
          opacity: 1,
          y: 0,
          scale: 1,
        },
        transition: {
          duration: 0.60 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  },

  // Equalizer Scene: "Rise" (T13c.4)
  equalizer: {
    id: 'equalizer',
    enterMs: 300,
    css: 'equalizer',
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        transition: {
          duration: 0.30 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  },
  // Offline Vault Scene: "Vault door" (T13c.5)
  offline: {
    id: 'offline',
    perspective: 1800,
    enterMs: 760,
    css: 'offline',
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        initial: {
          opacity: 0,
          rotateY: -10,
          x: '-2%',
          transformOrigin: '0% 50%',
        },
        animate: {
          opacity: 1,
          rotateY: 0,
          x: '0%',
          transformOrigin: '0% 50%',
        },
        transition: {
          duration: 0.76 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  },

  // Settings Scene: "Calm" (T13c.6)
  settings: {
    id: 'settings',
    enterMs: 420,
    css: 'settings',
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        initial: {
          opacity: 0,
          y: 10,
        },
        animate: {
          opacity: 1,
          y: 0,
        },
        transition: {
          duration: 0.42 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  },

  // API Keys Scene: "Key turn" (T13c.7)
  keys: {
    id: 'keys',
    enterMs: 520,
    css: 'keys',
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      const xOffset = c.dir * 20;
      return {
        initial: {
          opacity: 0,
          x: xOffset,
        },
        animate: {
          opacity: 1,
          x: 0,
        },
        transition: {
          duration: 0.52 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  },
};

function createArchetypeScene(
  archetype: PageTransitionArchetype,
  direction: 'horizontal' | 'vertical' = 'horizontal'
): Scene {
  const isHoriz = direction === 'horizontal';
  const isVert = direction === 'vertical';

  return {
    id: 'neutral',
    enterMs: 360,
    css: archetype,
    enter: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      const sign = c.dir === -1 ? -1 : 1;

      switch (archetype) {
        case 'spatial_dock':
          return {
            initial: {
              opacity: 0,
              scale: 0.97,
              x: isHoriz ? -20 * sign : 0,
              y: isVert ? 16 * sign : 0,
            },
            animate: { opacity: 1, scale: 1, x: 0, y: 0 },
            transition: { duration: 0.34 / s, ease: EASE_OUT_SMOOTH },
          };
        case 'hyprland_slide':
          return {
            initial: {
              opacity: 0,
              x: isHoriz ? 60 * sign : 0,
              y: isVert ? 40 * sign : 0,
            },
            animate: { opacity: 1, x: 0, y: 0 },
            transition: { duration: 0.24 / s, ease: [0.15, 0.9, 0.2, 1] },
          };
        case 'gravity_drop':
          return {
            initial: { opacity: 0, y: -28 * sign, scale: 1.01 },
            animate: { opacity: 1, y: 0, scale: 1 },
            transition: {
              type: 'spring',
              stiffness: Math.round(360 * s),
              damping: Math.round(26 * Math.sqrt(s)),
              mass: 0.6,
            },
          };
        case 'origami_unfold':
        case 'portal_zoom':
          return {
            initial: { opacity: 0, scale: 0.94, y: 10 * sign },
            animate: { opacity: 1, scale: 1, y: 0 },
            transition: { duration: 0.32 / s, ease: EASE_OUT_SMOOTH },
          };
        case 'fade_subtle':
        default:
          return {
            initial: { opacity: 0, y: 6 },
            animate: { opacity: 1, y: 0 },
            transition: { duration: 0.2 / s, ease: EASE_OUT_SMOOTH },
          };
      }
    },
    exit: (c: SceneCtx) => {
      const s = Math.max(0.25, c.speed);
      return {
        opacity: 0,
        scale: 0.98,
        transition: {
          duration: 0.14 / s,
          ease: EASE_OUT_SMOOTH,
        },
      };
    },
  };
}

/**
 * Resolves the appropriate scene archetype for a tab.
 * Low-power paths (reduced motion, battery saver, document hidden, animations disabled)
 * cleanly bypass physical transforms in favor of a crisp, ultra-efficient 120ms crossfade.
 *
 * If an explicit archetype other than 'signature' is configured in user settings (TR-03),
 * that archetype's direction-aware motion variants are applied universally across all tabs.
 */
export function resolveScene(tab: TabId, prefs: MotionPrefs): Scene | 'crossfade' {
  if (
    prefs.reduceMotion ||
    prefs.powerSaverMode ||
    prefs.batterySaverPreset ||
    prefs.enableTransitionAnimations === false ||
    prefs.isDocumentHidden
  ) {
    return 'crossfade';
  }

  // If a global archetype override is selected (e.g. hyprland_slide, spatial_dock, etc.)
  if (prefs.pageTransitionArchetype && prefs.pageTransitionArchetype !== 'signature') {
    return createArchetypeScene(prefs.pageTransitionArchetype, prefs.pageTransitionDirection);
  }

  // Otherwise, default to signature per-tab scene
  const tabItem = TABS.find((t) => t.id === tab);
  const sceneId = tabItem?.scene || 'neutral';
  return SCENES[sceneId] || SCENES.neutral;
}
