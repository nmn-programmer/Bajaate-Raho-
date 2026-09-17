'use client';

import { useEffect } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { audioEngine } from '@/lib/audio/audioEngine';
import { youtubePlayer } from '@/lib/audio/youtubePlayer';

/**
 * useBackgroundPowerOptimizer
 * 
 * System-wide hardware battery & CPU optimization manager:
 * 1. Monitors document visibility (tab switch, window minimize, screen lock).
 * 2. In background mode / hidden state:
 *    - Disconnects non-essential Web Audio nodes (such as AnalyserNode FFT) to eliminate 
 *      continuous audio processing overhead.
 *    - Throttles high-frequency timers (e.g. YouTube playback sync from 150ms -> 1000ms).
 *    - Allows CPU cores to enter deeper C-state idle power states during playback.
 * 3. Restores full visualizer pipeline and high-refresh timers when returning to foreground.
 */
export function useBackgroundPowerOptimizer() {
  const [isExplicitBackgroundMode] = usePlayerStore((s) => s.isBackgroundMode);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const handleVisibilityChange = () => {
      const isHidden = document.visibilityState === 'hidden';
      const shouldSavePower = isHidden || isExplicitBackgroundMode;

      audioEngine.setBackgroundMode(shouldSavePower);
      youtubePlayer.setBackgroundMode(shouldSavePower);
    };

    // Initial state check
    handleVisibilityChange();

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handleVisibilityChange);
    };
  }, [isExplicitBackgroundMode]);
}
