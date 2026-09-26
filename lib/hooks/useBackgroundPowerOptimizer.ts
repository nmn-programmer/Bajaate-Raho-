'use client';

import { useEffect } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { audioEngine } from '@/lib/audio/audioEngine';
import { youtubePlayer } from '@/lib/audio/youtubePlayer';
import { isTauri } from '@/lib/native/desktopBridge';
import { nativeAudioBridge } from '@/lib/native/nativeAudioBridge';

/**
 * useBackgroundPowerOptimizer
 * 
 * System-wide hardware battery, CPU & memory optimization manager:
 * 1. Monitors document visibility (tab switch, window minimize, screen lock).
 * 2. Hooks native OS window events (Tauri minimization & focus) with Windows DWM occlusion.
 * 3. In background mode / hidden state:
 *    - Disconnects non-essential Web Audio nodes (such as AnalyserNode FFT) to eliminate 
 *      continuous audio processing overhead.
 *    - Throttles high-frequency timers (e.g. YouTube playback sync from 150ms -> 1000ms).
 *    - Flushes Windows working set RAM via EmptyWorkingSet.
 *    - Allows CPU cores to enter deeper C-state idle power states during playback.
 * 4. Restores full visualizer pipeline and high-refresh timers when returning to foreground.
 */
export function useBackgroundPowerOptimizer() {
  const [isExplicitBackgroundMode] = usePlayerStore((s) => s.isBackgroundMode);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    let isNativeMinimized = false;

    const applyPowerOptimization = () => {
      const isDocHidden = document.visibilityState === 'hidden';
      const shouldSavePower = isDocHidden || isNativeMinimized || isExplicitBackgroundMode;

      audioEngine.setBackgroundMode(shouldSavePower);
      youtubePlayer.setBackgroundMode(shouldSavePower);

      if (typeof document !== 'undefined') {
        if (shouldSavePower) {
          document.documentElement.classList.add('app-background-throttled');
        } else {
          document.documentElement.classList.remove('app-background-throttled');
        }
      }

      if (shouldSavePower && isTauri()) {
        nativeAudioBridge.trimMemory();
      }
    };

    // Initial state check
    applyPowerOptimization();

    const handleVisibilityChange = () => {
      applyPowerOptimization();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handleVisibilityChange);

    // Native Tauri Desktop Window State Listener
    let unlistenTauriEvent: (() => void) | null = null;
    if (isTauri()) {
      import('@tauri-apps/api/event')
        .then(({ listen }) => {
          listen('desktop-window-state', (event: any) => {
            const payload = event?.payload;
            if (payload && typeof payload.isMinimized === 'boolean') {
              isNativeMinimized = payload.isMinimized;
              applyPowerOptimization();
            }
          }).then((unlistenFn) => {
            unlistenTauriEvent = unlistenFn;
          });
        })
        .catch((err) => {
          console.warn('[PowerOptimizer] Could not attach Tauri event listener:', err);
        });
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handleVisibilityChange);
      if (unlistenTauriEvent) {
        unlistenTauriEvent();
      }
    };
  }, [isExplicitBackgroundMode]);
}
