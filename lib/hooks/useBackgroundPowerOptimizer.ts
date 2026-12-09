'use client';

/*
 * Provide use background power optimizer logic for hooks.
 * Keep this hooks behavior reusable across the app.
 * Uses `lib/store/playerStore.ts`, `lib/audio/audioEngine.ts`.
 */

import { useEffect, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { audioEngine } from '@/lib/audio/audioEngine';
import { youtubePlayer } from '@/lib/audio/youtubePlayer';
import { isTauri } from '@/lib/native/desktopBridge';
import { nativeAudioBridge } from '@/lib/native/nativeAudioBridge';
import { isUiSuspended, setBackgroundGovernorFlags } from '@/lib/power/backgroundGovernor';

/**
 * useBackgroundPowerOptimizer
 *
 * System-wide hardware battery, CPU & memory optimization manager:
 * 1. Syncs document visibility, native Tauri window state, explicit Background Mode ('Z'),
 *    and Low Power settings into backgroundGovernor.
 * 2. Disconnects non-essential Web Audio nodes (AnalyserNode) during power-save/background.
 * 3. Trims Tauri process working-set RAM cleanly on transition into background/power-save.
 * 4. Disposes all native & DOM listeners deterministically without handle leaks.
 */
export function useBackgroundPowerOptimizer() {
  const [{ isBackgroundMode: isExplicitBackgroundMode, customization, isPlaying }] = usePlayerStore((s) => ({
    isBackgroundMode: s.isBackgroundMode,
    customization: s.customization,
    isPlaying: s.isPlaying,
  }));

  const lowPowerMode = Boolean(
    customization?.lowPowerMode ||
      customization?.powerSaverMode ||
      customization?.batterySaverPreset
  );

  const keepScreenAwake = Boolean(customization?.keepScreenAwake);
  const wasSavingPowerRef = useRef(false);

  // Screen Wake Lock management while Keep Screen Awake + active playback + visible document
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined' || typeof navigator === 'undefined') return;
    const wakeLockApi = (navigator as any).wakeLock;
    if (!wakeLockApi || typeof wakeLockApi.request !== 'function') return;

    let disposed = false;
    let sentinel: any = null;

    const releaseWakeLock = async () => {
      if (sentinel) {
        const current = sentinel;
        sentinel = null;
        try {
          await current.release();
        } catch {}
      }
    };

    const syncWakeLock = async () => {
      const shouldLock =
        !disposed &&
        keepScreenAwake &&
        isPlaying &&
        !isExplicitBackgroundMode &&
        document.visibilityState === 'visible';

      if (!shouldLock) {
        await releaseWakeLock();
        return;
      }

      if (sentinel && !sentinel.released) return;

      try {
        const lock = await wakeLockApi.request('screen');
        if (disposed) {
          await lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
        lock.addEventListener?.('release', () => {
          if (sentinel === lock) {
            sentinel = null;
          }
        });
      } catch {
        // Wake lock can fail on battery-critical or unsupported platforms silently
      }
    };

    syncWakeLock();

    const onVisibility = () => {
      syncWakeLock();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      releaseWakeLock();
    };
  }, [keepScreenAwake, isPlaying, isExplicitBackgroundMode]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    let isDisposed = false;
    let isNativeMinimized = false;
    let isWindowFocused = document.hasFocus ? document.hasFocus() : true;

    const applyPowerOptimization = () => {
      if (isDisposed) return;

      const isDocHidden = document.visibilityState === 'hidden';
      setBackgroundGovernorFlags({
        isDocHidden,
        isNativeMinimized,
        isWindowUnfocused: !isWindowFocused,
        isExplicitBackgroundMode,
        lowPowerMode,
      });

      const suspended = isUiSuspended();
      const shouldSavePower = suspended || lowPowerMode;

      audioEngine.setBackgroundMode(shouldSavePower);
      youtubePlayer.setBackgroundMode(shouldSavePower);

      const root = document.documentElement;
      root.classList.toggle('app-background-throttled', shouldSavePower);
      root.classList.toggle('battery-saver-active', shouldSavePower);
      root.classList.toggle('app-window-unfocused', !isWindowFocused);

      // Trim OS working set once on entry into background/power-saver mode
      if (shouldSavePower && !wasSavingPowerRef.current && isTauri()) {
        nativeAudioBridge.trimMemory();
      }
      wasSavingPowerRef.current = shouldSavePower;
    };

    applyPowerOptimization();

    const handleVisibilityChange = () => {
      applyPowerOptimization();
    };

    const handleWindowBlur = () => {
      isWindowFocused = false;
      applyPowerOptimization();
    };

    const handleWindowFocus = () => {
      isWindowFocused = true;
      applyPowerOptimization();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);

    let unlistenTauriEvent: (() => void) | null = null;
    let unlistenFocusChanged: (() => void) | null = null;
    let unlistenSingleInstance: (() => void) | null = null;

    if (isTauri()) {
      import('@tauri-apps/api/event')
        .then(({ listen }) =>
          listen('desktop-window-state', (event: any) => {
            if (isDisposed) return;
            const payload = event?.payload;
            if (payload && typeof payload.isMinimized === 'boolean') {
              isNativeMinimized = payload.isMinimized;
              if (typeof payload.isFocused === 'boolean') {
                isWindowFocused = payload.isFocused;
              }
              applyPowerOptimization();
            }
          })
        )
        .then((unlistenFn) => {
          if (isDisposed) {
            unlistenFn();
          } else {
            unlistenTauriEvent = unlistenFn;
          }
        })
        .catch((err) => {
          console.warn('[PowerOptimizer] Could not attach Tauri event listener:', err);
        });

      import('@tauri-apps/api/event')
        .then(({ listen }) =>
          listen('single-instance', (event: any) => {
            if (isDisposed) return;
            const args: unknown = event?.payload?.args;
            if (!Array.isArray(args) || args.length <= 1) return;
            const audioExtPattern = /\.(mp3|flac|wav|ogg|m4a|aac|opus|webm|wma)$/i;
            const candidatePath = args
              .slice(1)
              .find((arg): arg is string => typeof arg === 'string' && audioExtPattern.test(arg.trim()));
            if (!candidatePath) return;

            const normalizedCandidate = candidatePath.trim().replace(/\\/g, '/').toLowerCase();
            Promise.all([
              import('@/lib/store/playerStore'),
            ])
              .then(([{ usePlayerStore, playerStoreActions }]) => {
                const tracks = usePlayerStore.getState().tracks;
                const matched = tracks.find(
                  (t) => t.filePath && t.filePath.replace(/\\/g, '/').toLowerCase() === normalizedCandidate
                );
                if (matched) {
                  playerStoreActions.playTrack(matched);
                }
              })
              .catch(() => {});
          })
        )
        .then((unlistenFn) => {
          if (isDisposed) {
            unlistenFn();
          } else {
            unlistenSingleInstance = unlistenFn;
          }
        })
        .catch(() => {});

      import('@tauri-apps/api/window')
        .then(({ getCurrentWindow }) => {
          const win = getCurrentWindow();
          if (win && typeof win.onFocusChanged === 'function') {
            return win.onFocusChanged(({ payload: focused }) => {
              if (isDisposed) return;
              isWindowFocused = focused;
              applyPowerOptimization();
            });
          }
          return null;
        })
        .then((unlistenFn) => {
          if (!unlistenFn) return;
          if (isDisposed) {
            unlistenFn();
          } else {
            unlistenFocusChanged = unlistenFn;
          }
        })
        .catch(() => {});
    }

    return () => {
      isDisposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      if (unlistenTauriEvent) {
        unlistenTauriEvent();
        unlistenTauriEvent = null;
      }
      if (unlistenFocusChanged) {
        unlistenFocusChanged();
        unlistenFocusChanged = null;
      }
      if (unlistenSingleInstance) {
        unlistenSingleInstance();
        unlistenSingleInstance = null;
      }
    };
  }, [isExplicitBackgroundMode, lowPowerMode]);
}
