'use client';

/*
 * Expose the application store to React screens.
 * Combine feature actions and provide selectors for shared state.
 * Connects `lib/store/core.ts` and its slices to components.
 */

import { useSyncExternalStore, useRef, useCallback, useState } from 'react';
import { PlayerState } from './types';
import {
  globalState,
  listeners,
  timeListeners,
  currentTimeVersion,
  subscribeCurrentTime,
  getCurrentTime,
  registerActions,
} from './core';

// Slices
import { playbackActions } from './slices/playbackSlice';
import { queueActions } from './slices/queueSlice';
import { uiActions } from './slices/uiSlice';
import { settingsActions } from './slices/settingsSlice';
import { keysActions } from './slices/keysSlice';
import { libraryActions } from './slices/librarySlice';
import { playlistsActions } from './slices/playlistsSlice';
import { aiActions } from './slices/aiSlice';
import { aiModelSlice } from './slices/aiModelSlice';
import { selectionActions } from './slices/selectionSlice';

export type { PlayerState } from './types';
export { SYSTEM_FAVORITES_PLAYLIST_ID } from './core';

// Combined store actions
export const playerStoreActions = {
  ...playbackActions,
  ...queueActions,
  ...uiActions,
  ...settingsActions,
  ...keysActions,
  ...libraryActions,
  ...playlistsActions,
  ...aiActions,
  ...aiModelSlice,
  ...selectionActions,
};

registerActions(playerStoreActions);

export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a) as (keyof T)[];
  const keysB = Object.keys(b) as (keyof T)[];
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, k) || !Object.is(a[k], b[k])) {
      return false;
    }
  }
  return true;
}

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

function defaultSelector(state: PlayerState) {
  return state;
}

export function useCurrentTime(): number {
  return useSyncExternalStore(subscribeCurrentTime, getCurrentTime, getCurrentTime);
}

export const usePlaybackTime = useCurrentTime;

function detectTimeSubscription<T>(selector?: (state: PlayerState) => T): boolean {
  if (!selector) return true;
  let touchedTime = false;
  try {
    const probe = new Proxy(globalState, {
      get(target, prop) {
        if (prop === 'currentTime') touchedTime = true;
        return (target as any)[prop];
      },
    });
    selector(probe);
  } catch {
    // Fallback safely to non-time subscription if a selector reads non-configurable fields.
  }
  return touchedTime;
}

/** Return the shared action dispatchers without subscribing the caller to store updates. */
export function usePlayerActions(): typeof playerStoreActions {
  return playerStoreActions;
}

// Selector-based React hook to access state slice with stable snapshot identity
function usePlayerStoreBase<T = PlayerState>(
  selector?: (state: PlayerState) => T,
  equalityFn: (a: T, b: T) => boolean = shallowEqual
): [T, typeof playerStoreActions] {
  const sel = selector || (defaultSelector as unknown as (state: PlayerState) => T);

  // Evaluate once on mount whether this selector reads `currentTime`
  const [isTimeSubscriber] = useState(() => detectTimeSubscription(selector));

  const cacheRef = useRef<{
    state: PlayerState;
    timeVersion: number;
    slice: T;
  } | null>(null);

  const getSnapshot = useCallback(() => {
    const cached = cacheRef.current;
    if (
      cached &&
      cached.state === globalState &&
      (!isTimeSubscriber || cached.timeVersion === currentTimeVersion)
    ) {
      return cached.slice;
    }
    const nextSlice = sel(globalState);
    if (cached && equalityFn(cached.slice, nextSlice)) {
      cached.state = globalState;
      cached.timeVersion = currentTimeVersion;
      return cached.slice;
    }
    cacheRef.current = {
      state: globalState,
      timeVersion: currentTimeVersion,
      slice: nextSlice,
    };
    return nextSlice;
  }, [sel, equalityFn, isTimeSubscriber]);

  const customSubscribe = useCallback(
    (onStoreChange: () => void) => {
      const unsubStore = subscribe(onStoreChange);
      if (isTimeSubscriber) {
        const unsubTime = subscribeCurrentTime(onStoreChange);
        return () => {
          unsubStore();
          unsubTime();
        };
      }
      return unsubStore;
    },
    [isTimeSubscriber]
  );

  const slice = useSyncExternalStore(customSubscribe, getSnapshot, getSnapshot);

  return [slice, playerStoreActions];
}

export const usePlayerStore = Object.assign(usePlayerStoreBase, {
  getState: (): PlayerState => globalState,
});
