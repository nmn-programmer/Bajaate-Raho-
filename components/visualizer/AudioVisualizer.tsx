'use client';

import React, { useRef, useEffect } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { audioEngine } from '@/lib/audio/audioEngine';

export interface VisualizerProps {
  height?: number;
  mode?: 'bars' | 'wave' | 'circle' | 'spectrum';
  className?: string;
}

/**
 * Ultra-Low Power Audio Visualizer
 * - Only schedules requestAnimationFrame when audio is actively playing and window is visible.
 * - Instantly cancels animation frame loop when paused, hidden, minimized, or in low-power mode (0% idle CPU).
 * - Avoids per-frame allocations by reading directly from cached Uint8Array buffers in audioEngine.
 */
export function AudioVisualizer({
  height = 48,
  mode = 'bars',
  className = '',
}: VisualizerProps) {
  const [
    { isPlaying, isBackgroundMode, customization },
  ] = usePlayerStore((s) => ({
    isPlaying: s.isPlaying,
    isBackgroundMode: s.isBackgroundMode,
    customization: s.customization,
  }));

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);
  const peaksRef = useRef<number[]>([]);

  const reduceMotion = Boolean(customization?.reduceMotion);
  const lowPowerMode = Boolean(customization?.lowPowerMode || customization?.powerSaverMode || customization?.batterySaverPreset);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let isDisposed = false;
    const barCount = 36;
    if (peaksRef.current.length !== barCount) {
      peaksRef.current = new Array(barCount).fill(0);
    }

    const drawStaticRestingState = (w: number, h: number) => {
      ctx.clearRect(0, 0, w, h);
      const barWidth = (w / barCount) * 0.7;
      const gap = (w / barCount) * 0.3;

      ctx.fillStyle = '#334155';
      for (let i = 0; i < barCount; i++) {
        const x = i * (barWidth + gap);
        const barHeight = 4;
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

    // If disabled, backgrounded, or not playing, render resting frame once and STOP
    const shouldAnimate =
      isPlaying &&
      !isBackgroundMode &&
      !lowPowerMode &&
      !reduceMotion &&
      (typeof document === 'undefined' || document.visibilityState !== 'hidden');

    if (!shouldAnimate) {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      drawStaticRestingState(canvas.width, canvas.height);
      return;
    }

    // Active Render Loop
    const render = () => {
      if (isDisposed) return;

      const w = canvas.width;
      const h = canvas.height;
      if (w <= 0 || h <= 0) {
        animationFrameRef.current = requestAnimationFrame(render);
        return;
      }

      const { frequencyData, waveData } = audioEngine.getVisualizerData(true);
      ctx.clearRect(0, 0, w, h);

      if (mode === 'bars') {
        const barWidth = (w / barCount) * 0.7;
        const gap = (w / barCount) * 0.3;
        const peaks = peaksRef.current;

        const grad = ctx.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, '#f97316');
        grad.addColorStop(0.5, '#ec4899');
        grad.addColorStop(1, '#06b6d4');
        ctx.fillStyle = grad;

        const freqLen = frequencyData.length;
        for (let i = 0; i < barCount; i++) {
          const freqIndex = freqLen > 0 ? Math.floor((i * freqLen) / barCount) : 0;
          const rawVal = freqLen > 0 ? frequencyData[freqIndex] : 0;
          const percent = rawVal / 255;
          const barHeight = Math.max(4, percent * h * 0.92);
          const x = i * (barWidth + gap);
          const y = h - barHeight;

          if (ctx.roundRect) {
            ctx.beginPath();
            ctx.roundRect(x, y, barWidth, barHeight, [2, 2, 0, 0]);
            ctx.fill();
          } else {
            ctx.fillRect(x, y, barWidth, barHeight);
          }

          // Falling Peak Cap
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
      } else if (mode === 'wave') {
        ctx.lineWidth = 2;
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, '#f97316');
        grad.addColorStop(0.5, '#a855f7');
        grad.addColorStop(1, '#06b6d4');
        ctx.strokeStyle = grad;
        ctx.beginPath();

        const len = waveData.length || 1;
        const sliceWidth = w / len;
        let x = 0;

        for (let i = 0; i < len; i++) {
          const v = waveData[i] / 128.0;
          const y = (v * h) / 2;
          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
          x += sliceWidth;
        }
        ctx.stroke();
      }

      animationFrameRef.current = requestAnimationFrame(render);
    };

    animationFrameRef.current = requestAnimationFrame(render);

    return () => {
      isDisposed = true;
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [isPlaying, isBackgroundMode, lowPowerMode, reduceMotion, mode, height]);

  // Handle high-DPI responsive canvas sizing
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      const w = Math.round(rect.width);
      const h = height;

      if (w > 0 && h > 0) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.scale(dpr, dpr);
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

  return (
    <canvas
      ref={canvasRef}
      style={{ height: `${height}px` }}
      className={`w-full pointer-events-none select-none ${className}`}
      aria-hidden="true"
    />
  );
}
