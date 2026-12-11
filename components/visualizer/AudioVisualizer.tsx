'use client';

/*
 * Render the Audio Visualizer interface in the visualizer area.
 * Show this component’s content and handle its user actions.
 * Used by its parent screen; imports `lib/store/playerStore.ts`, `lib/audio/audioEngine.ts`.
 */

import React, { useRef, useEffect } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { audioEngine } from '@/lib/audio/audioEngine';
import { shouldSavePower, subscribeBackgroundGovernor } from '@/lib/power/backgroundGovernor';
import { isTauri } from '@/lib/native/desktopBridge';
import { nativeAudioBridge, type VisualizerFrame } from '@/lib/native/nativeAudioBridge';

export interface VisualizerProps {
  height?: number;
  mode?: 'bars' | 'wave' | 'circle' | 'spectrum';
  className?: string;
}

/**
 * Ultra-Low Power Audio Visualizer
 * - Caps canvas redraw rate to user-selected FPS (default 30 FPS; Off / 15 / 30 / 60 / Native).
 * - Immediately cancels requestAnimationFrame and disconnects AnalyserNode FFT DSP when paused,
 *   set to Off, hidden, minimized, or in Background Mode ('Z').
 * - Uses logical CSS dimensions + setTransform DPR scaling and caches CanvasGradient objects.
 */
export function AudioVisualizer({
  height = 48,
  mode = 'bars',
  className = '',
}: VisualizerProps) {
  const [{ isPlaying, isBackgroundMode, activePlaybackEngine, customization }] = usePlayerStore((s) => ({
    isPlaying: s.isPlaying,
    isBackgroundMode: s.isBackgroundMode,
    activePlaybackEngine: s.activePlaybackEngine,
    customization: s.customization,
  }));

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);
  const peaksRef = useRef<number[]>([]);
  const logicalSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: height });
  const gradientCacheRef = useRef<{
    w: number;
    h: number;
    mode: string;
    grad: CanvasGradient;
  } | null>(null);
  const lastRenderMsRef = useRef<number>(0);
  const nativeFrameRef = useRef<VisualizerFrame | null>(null);

  const reduceMotion = Boolean(customization?.reduceMotion);
  const lowPowerMode = Boolean(
    customization?.lowPowerMode ||
      customization?.powerSaverMode ||
      customization?.batterySaverPreset
  );
  const enableVisualizer = customization?.enableVisualizer !== false;
  const barCount = Math.max(16, Math.min(128, Number(customization?.visualizerBars) || 64));
  const visualizerFps = customization?.visualizerFps ?? 30;

  // Handle high-DPI responsive canvas sizing cleanly via setTransform
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr =
        typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      const w = Math.round(rect.width);
      const h = height;

      logicalSizeRef.current = { w, h };
      gradientCacheRef.current = null;

      if (w > 0 && h > 0) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        const ctx = canvas.getContext('2d', { alpha: true });
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
      }
    };

    updateSize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updateSize();
      });
      resizeObserver.observe(canvas);
    }

    return () => {
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let isDisposed = false;
    let unregisterConsumer: (() => void) | null = null;
    let unregisterNativeConsumer: (() => void) | null = null;
    let nativeFrameRequestInFlight = false;
    let lastNativeFrameRequestMs = 0;
    const useNativeVisualizer = isTauri() && activePlaybackEngine === 'native-rust';

    if (peaksRef.current.length !== barCount) {
      peaksRef.current = new Array(barCount).fill(0);
    }

    const getLogicalSize = () => {
      let { w, h } = logicalSizeRef.current;
      if (w <= 0) {
        w = Math.round(canvas.getBoundingClientRect().width) || 0;
        h = height;
        logicalSizeRef.current = { w, h };
      }
      return { w, h };
    };

    const drawStaticRestingState = () => {
      const { w, h } = getLogicalSize();
      if (w <= 0 || h <= 0) return;

      ctx.clearRect(0, 0, w, h);
      const slotWidth = w / barCount;
      const barWidth = Math.max(1.5, slotWidth * 0.68);

      ctx.fillStyle = '#334155';
      for (let i = 0; i < barCount; i++) {
        const x = i * slotWidth;
        const barHeight = 3;
        const y = h - barHeight;
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barHeight, [2, 2, 0, 0]);
          ctx.fill();
        } else {
          ctx.fillRect(x, y, barWidth, barHeight);
        }
      }
    };

    const getCachedGradient = (w: number, h: number): CanvasGradient => {
      const cached = gradientCacheRef.current;
      if (cached && cached.w === w && cached.h === h && cached.mode === mode) {
        return cached.grad;
      }

      const grad =
        mode === 'wave'
          ? ctx.createLinearGradient(0, 0, w, 0)
          : ctx.createLinearGradient(0, h, 0, 0);

      if (mode === 'wave') {
        grad.addColorStop(0, '#f97316');
        grad.addColorStop(0.5, '#a855f7');
        grad.addColorStop(1, '#06b6d4');
      } else {
        grad.addColorStop(0, '#f97316');
        grad.addColorStop(0.5, '#ec4899');
        grad.addColorStop(1, '#06b6d4');
      }

      gradientCacheRef.current = { w, h, mode, grad };
      return grad;
    };

    const canAnimateNow = () =>
      isPlaying &&
      enableVisualizer &&
      visualizerFps !== 0 &&
      !isBackgroundMode &&
      !lowPowerMode &&
      !reduceMotion &&
      !shouldSavePower();

    const stopLoopAndDetachDsp = () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      if (unregisterConsumer) {
        unregisterConsumer();
        unregisterConsumer = null;
      }
      if (unregisterNativeConsumer) {
        unregisterNativeConsumer();
        unregisterNativeConsumer = null;
      }
      nativeFrameRef.current = null;
      drawStaticRestingState();
    };

    const render = (now: number) => {
      if (isDisposed || !canAnimateNow()) {
        stopLoopAndDetachDsp();
        return;
      }

      // Frame rate cap: -1 = Native display refresh rate, 15/30/60 = capped interval
      if (visualizerFps > 0 && visualizerFps < 120) {
        const minIntervalMs = 1000 / visualizerFps;
        if (now - lastRenderMsRef.current < minIntervalMs - 1) {
          animationFrameRef.current = requestAnimationFrame(render);
          return;
        }
      }
      lastRenderMsRef.current = now;

      const { w, h } = getLogicalSize();
      if (w <= 0 || h <= 0) {
        animationFrameRef.current = requestAnimationFrame(render);
        return;
      }

      const webAudioFrame = useNativeVisualizer ? null : audioEngine.getVisualizerData(true);
      if (
        useNativeVisualizer &&
        !nativeFrameRequestInFlight &&
        now - lastNativeFrameRequestMs >= Math.max(1000 / 30, visualizerFps > 0 ? 1000 / visualizerFps : 0)
      ) {
        lastNativeFrameRequestMs = now;
        nativeFrameRequestInFlight = true;
        void nativeAudioBridge
          .getVisualizerFrame()
          .then((frame) => {
            if (!isDisposed && frame) nativeFrameRef.current = frame;
          })
          .finally(() => {
            nativeFrameRequestInFlight = false;
          });
      }
      const frequencyData = useNativeVisualizer
        ? nativeFrameRef.current?.frequencyData || []
        : webAudioFrame?.frequencyData || [];
      const waveData = useNativeVisualizer
        ? nativeFrameRef.current?.waveData || []
        : webAudioFrame?.waveData || [];
      ctx.clearRect(0, 0, w, h);

      if (mode === 'wave') {
        ctx.lineWidth = 2;
        ctx.strokeStyle = getCachedGradient(w, h);
        ctx.beginPath();

        const len = waveData.length || 1;
        const sliceWidth = w / len;
        let x = 0;

        for (let i = 0; i < len; i++) {
          const v = (waveData[i] ?? 128) / 128.0;
          const y = (v * h) / 2;
          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
          x += sliceWidth;
        }
        ctx.stroke();
      } else {
        const slotWidth = w / barCount;
        const barWidth = Math.max(1.5, slotWidth * 0.68);
        const peaks = peaksRef.current;
        const grad = getCachedGradient(w, h);
        ctx.fillStyle = grad;

        const freqLen = frequencyData.length;
        for (let i = 0; i < barCount; i++) {
          const freqIndex = freqLen > 0 ? Math.floor((i * freqLen) / barCount) : 0;
          const rawVal = freqLen > 0 ? frequencyData[freqIndex] : 0;
          const percent = rawVal / 255;
          const barHeight = Math.max(3, percent * h * 0.92);
          const x = i * slotWidth;
          const y = h - barHeight;

          if (ctx.roundRect) {
            ctx.beginPath();
            ctx.roundRect(x, y, barWidth, barHeight, [2, 2, 0, 0]);
            ctx.fill();
          } else {
            ctx.fillRect(x, y, barWidth, barHeight);
          }

          if (barHeight > (peaks[i] || 0)) {
            peaks[i] = barHeight;
          } else {
            peaks[i] = Math.max(0, (peaks[i] || 0) - 1.2);
          }

          if (peaks[i] > 6) {
            ctx.fillStyle = '#fed7aa';
            const peakY = Math.max(0, h - peaks[i] - 2);
            ctx.fillRect(x, peakY, barWidth, 1.5);
            ctx.fillStyle = grad;
          }
        }
      }

      animationFrameRef.current = requestAnimationFrame(render);
    };

    const syncLifecycle = () => {
      if (isDisposed) return;
      if (canAnimateNow()) {
        if (useNativeVisualizer && !unregisterNativeConsumer) {
          unregisterNativeConsumer = nativeAudioBridge.registerVisualizerConsumer();
        } else if (!useNativeVisualizer && !unregisterConsumer) {
          unregisterConsumer = audioEngine.registerVisualizerConsumer();
        }
        if (animationFrameRef.current === null) {
          lastRenderMsRef.current = 0;
          animationFrameRef.current = requestAnimationFrame(render);
        }
      } else {
        stopLoopAndDetachDsp();
      }
    };

    syncLifecycle();
    const unsubscribeGovernor = subscribeBackgroundGovernor(syncLifecycle);

    return () => {
      isDisposed = true;
      unsubscribeGovernor();
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      if (unregisterConsumer) {
        unregisterConsumer();
        unregisterConsumer = null;
      }
      if (unregisterNativeConsumer) {
        unregisterNativeConsumer();
        unregisterNativeConsumer = null;
      }
    };
  }, [
    isPlaying,
    isBackgroundMode,
    activePlaybackEngine,
    lowPowerMode,
    reduceMotion,
    enableVisualizer,
    barCount,
    visualizerFps,
    mode,
    height,
  ]);

  return (
    <canvas
      ref={canvasRef}
      style={{ height: `${height}px` }}
      className={`w-full pointer-events-none select-none ${className}`}
      aria-hidden="true"
    />
  );
}
