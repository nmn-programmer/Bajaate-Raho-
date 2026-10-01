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
 * 1. Monitors document visibility (tab switch, window minimize, screen lock, Wayland surface unmapping).
 * 2. Hooks native OS window events (Tauri minimization, blur, and focus) across Wayland / Niri / X11.
 * 3. In background mode / hidden state:
 *    - Disconnects non-essential Web Audio nodes (such as AnalyserNode FFT) to eliminate 
 *      continuous audio processing overhead.
 *    - Throttles high-frequency timers (e.g. YouTube playback sync from 150ms -> 1000ms).
 *    - Pauses visualizer animation frames and CSS infinite spin/pulse animations.
 *    - Allows CPU cores to enter deeper C-state idle power states during playback.
 * 4. Restores full visualizer pipeline and high-refresh timers when returning to foreground.
 */
export function useBackgroundPowerOptimizer() {
  const [{ isBackgroundMode: isExplicitBackgroundMode, customization }] = usePlayerStore((s) => ({
    isBackgroundMode: s.isBackgroundMode,
    customization: s.customization,
  }));

  const lowPowerMode = Boolean(customization?.lowPowerMode || customization?.powerSaverMode || customization?.batterySaverPreset);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    let isNativeMinimized = false;
    let isWindowFocused = document.hasFocus ? document.hasFocus() : true;

    const applyPowerOptimization = () => {
      const isDocHidden = document.visibilityState === 'hidden';
      const shouldSavePower = isDocHidden || isNativeMinimized || isExplicitBackgroundMode || lowPowerMode;

      audioEngine.setBackgroundMode(shouldSavePower);
      youtubePlayer.setBackgroundMode(shouldSavePower);

      if (typeof document !== 'undefined') {
        const root = document.documentElement;
        if (shouldSavePower) {
          root.classList.add('app-background-throttled');
          root.classList.add('battery-saver-active');
        } else {
          root.classList.remove('app-background-throttled');
          if (!lowPowerMode) {
            root.classList.remove('battery-saver-active');
          }
        }

        if (!isWindowFocused) {
          root.classList.add('app-window-unfocused');
        } else {
          root.classList.remove('app-window-unfocused');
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

      // Also listen to Tauri window focus change if available
      import('@tauri-apps/api/window')
        .then(({ getCurrentWindow }) => {
          const win = getCurrentWindow();
          if (win && typeof win.onFocusChanged === 'function') {
            win.onFocusChanged(({ payload: focused }) => {
              isWindowFocused = focused;
              applyPowerOptimization();
            });
          }
        })
        .catch(() => {});
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      if (unlistenTauriEvent) {
        unlistenTauriEvent();
      }
    };
  }, [isExplicitBackgroundMode, lowPowerMode]);
}
