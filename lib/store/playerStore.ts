'use client';

/*
 * Expose the application store to React screens.
 * Combine feature actions and provide selectors for shared state.
 * Connects `lib/store/core.ts` and its slices to components.
 */

import { useSyncExternalStore, useRef, useCallback, useMemo } from 'react';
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

// Selector-based React hook to access state slice
function usePlayerStoreBase<T = PlayerState>(
  selector?: (state: PlayerState) => T,
  equalityFn: (a: T, b: T) => boolean = shallowEqual
): [T, typeof playerStoreActions] {
  const sel = selector || (defaultSelector as unknown as (state: PlayerState) => T);

  // Finding B1: Inspect if this selector accesses currentTime
  const isTimeSubscriber = useMemo(() => {
    if (!selector) return true;
    let touchedTime = false;
    try {
      const probe = new Proxy(globalState, {
        get(target, prop) {
          if (prop === 'currentTime') touchedTime = true;
          return (target as any)[prop];
        },
      });
      sel(probe);
    } catch {
      // fallback
    }
    return touchedTime;
  }, [sel, selector]);

  const cacheRef = useRef<{
    state: PlayerState;
    timeVersion: number;
    slice: T;
    sel: (state: PlayerState) => T;
    eq: (a: T, b: T) => boolean;
  } | null>(null);

  const getSnapshot = useCallback(() => {
    const cached = cacheRef.current;
    if (
      cached &&
      cached.state === globalState &&
      (!isTimeSubscriber || cached.timeVersion === currentTimeVersion) &&
      cached.sel === sel &&
      cached.eq === equalityFn
    ) {
      return cached.slice;
    }
    const nextSlice = sel(globalState);
    if (cached && cached.eq(cached.slice, nextSlice)) {
      cached.state = globalState;
      cached.timeVersion = currentTimeVersion;
      cached.sel = sel;
      cached.eq = equalityFn;
      return cached.slice;
    }
    cacheRef.current = {
      state: globalState,
      timeVersion: currentTimeVersion,
      slice: nextSlice,
      sel,
      eq: equalityFn,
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
