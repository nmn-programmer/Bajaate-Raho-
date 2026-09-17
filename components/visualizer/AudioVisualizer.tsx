'use client';

import React, { useEffect, useRef } from 'react';
import { audioEngine } from '@/lib/audio/audioEngine';
import { usePlayerStore } from '@/lib/store/playerStore';
import { useReducedMotion } from '@/lib/hooks/useReducedMotion';

interface VisualizerProps {
  height?: number;
  mode?: 'bars' | 'wave' | 'circle' | 'spectrum';
  className?: string;
}

export function AudioVisualizer({ height = 64, mode: propMode, className = '' }: VisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isPlaying] = usePlayerStore((s) => s.isPlaying);
  const [isBackgroundMode] = usePlayerStore((s) => s.isBackgroundMode);
  const [storeVisualizerMode] = usePlayerStore((s) => s.audioSettings.visualizerMode);
  const isReducedMotion = useReducedMotion();
  const animationFrameId = useRef<number | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const isOffscreenTransferred = useRef<boolean>(false);
  const peakValuesRef = useRef<number[]>(new Array(40).fill(0));

  const activeMode = propMode || storeVisualizerMode || 'bars';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Handle High-DPI Retina resolution
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const rect = canvas.getBoundingClientRect();
    const displayWidth = rect.width || 280;
    const displayHeight = height;

    // Completely shut down visualizer animation loop during Background Mode to save battery/CPU
    if (isBackgroundMode) {
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
        animationFrameId.current = null;
      }
      return;
    }

    // Static display when Reduce Motion is enabled
    if (isReducedMotion) {
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
        animationFrameId.current = null;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        canvas.width = displayWidth * dpr;
        canvas.height = displayHeight * dpr;
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, displayWidth, displayHeight);

        const barCount = 28;
        const barWidth = (displayWidth / barCount) * 0.65;
        const gap = (displayWidth / barCount) * 0.35;
        const heights = [18, 30, 48, 22, 60, 42, 28, 55, 36, 68, 44, 26, 52, 70, 38, 24, 62, 45, 30, 50, 20, 35, 15, 25];

        for (let i = 0; i < barCount; i++) {
          const barHeight = isPlaying ? Math.min(displayHeight * 0.85, (heights[i % heights.length] / 80) * displayHeight) : 6;
          const x = i * (barWidth + gap);
          const y = displayHeight - barHeight;

          ctx.fillStyle = isPlaying ? '#f97316' : '#475569';
          ctx.beginPath();
          if (ctx.roundRect) {
            ctx.roundRect(x, y, barWidth, barHeight, [3, 3, 0, 0]);
          } else {
            ctx.rect(x, y, barWidth, barHeight);
          }
          ctx.fill();
        }
      }
      return;
    }

    let isRunning = true;
    let isVisible = typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true;
    let isIntersecting = true;
    let lastFrameTime = 0;

    // IntersectionObserver halts the RAF loop when the visualizer is offscreen or hidden
    const observer = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          ([entry]) => {
            isIntersecting = Boolean(entry?.isIntersecting && entry.intersectionRatio > 0);
            if (isIntersecting && isVisible && isRunning) {
              if (!animationFrameId.current) {
                animationFrameId.current = requestAnimationFrame(render);
              }
            } else {
              if (animationFrameId.current) {
                cancelAnimationFrame(animationFrameId.current);
                animationFrameId.current = null;
              }
            }
          },
          { threshold: 0.01 }
        )
      : null;

    if (observer && canvas) {
      observer.observe(canvas);
    }

    // Adaptive Frame Rate:
    // 120 FPS on high-refresh desktop, 60 FPS standard, 30 FPS when blurred
    const targetFps = isVisible ? (typeof window !== 'undefined' && window.screen && (window.screen as any).refreshRate >= 90 ? 120 : 60) : 30;
    const minFrameInterval = 1000 / targetFps;

    // Phase 5: OffscreenCanvas Worker Integration with Zero-Copy Transferables
    let useWorker = false;
    if (typeof Worker !== 'undefined' && 'transferControlToOffscreen' in canvas && !isOffscreenTransferred.current) {
      try {
        if (!workerRef.current) {
          workerRef.current = new Worker('/workers/visualizerWorker.js');
        }
        const offscreen = canvas.transferControlToOffscreen();
        isOffscreenTransferred.current = true;
        workerRef.current.postMessage(
          {
            type: 'INIT',
            canvas: offscreen,
            width: displayWidth,
            height: displayHeight,
            dpr,
            mode: activeMode,
          },
          [offscreen]
        );
        useWorker = true;
      } catch {
        useWorker = false;
      }
    } else if (workerRef.current && isOffscreenTransferred.current) {
      useWorker = true;
      workerRef.current.postMessage({
        type: 'SET_MODE',
        mode: activeMode,
      });
      workerRef.current.postMessage({
        type: 'RESIZE',
        width: displayWidth,
        height: displayHeight,
        dpr,
      });
    }

    let fallbackCtx: CanvasRenderingContext2D | null = null;
    if (!useWorker && !isOffscreenTransferred.current) {
      fallbackCtx = canvas.getContext('2d');
      if (fallbackCtx) {
        canvas.width = displayWidth * dpr;
        canvas.height = displayHeight * dpr;
        fallbackCtx.scale(dpr, dpr);
      }
    }

    const render = (time: number) => {
      if (!isRunning || !isVisible || !isIntersecting) return;

      // Throttle to target FPS
      if (time - lastFrameTime < minFrameInterval - 1) {
        animationFrameId.current = requestAnimationFrame(render);
        return;
      }
      lastFrameTime = time;

      const { frequencyData, waveData } = audioEngine.getVisualizerData(isPlaying);

      if (useWorker && workerRef.current) {
        // Zero-Copy ArrayBuffer Transfer List across Worker bridge
        const freqClone = new Uint8Array(frequencyData.length);
        freqClone.set(frequencyData);
        const waveClone = new Uint8Array(waveData.length);
        waveClone.set(waveData);

        workerRef.current.postMessage(
          {
            type: 'FRAME',
            isPlaying,
            frequencyBuffer: freqClone.buffer,
            waveBuffer: waveClone.buffer,
          },
          [freqClone.buffer, waveClone.buffer]
        );
      } else if (fallbackCtx) {
        const ctx = fallbackCtx;
        ctx.clearRect(0, 0, displayWidth, displayHeight);

        if (activeMode === 'bars') {
          const barCount = 36;
          const barWidth = (displayWidth / barCount) * 0.7;
          const gap = (displayWidth / barCount) * 0.3;

          for (let i = 0; i < barCount; i++) {
            const rawVal = isPlaying ? frequencyData[Math.floor((i * frequencyData.length) / barCount)] : 12;
            const percent = rawVal / 255;
            const barHeight = Math.max(4, percent * displayHeight * 0.92);
            const x = i * (barWidth + gap);
            const y = displayHeight - barHeight;

            const grad = ctx.createLinearGradient(0, y, 0, displayHeight);
            grad.addColorStop(0, '#f97316');
            grad.addColorStop(0.5, '#ec4899');
            grad.addColorStop(1, '#8b5cf6');

            ctx.fillStyle = grad;
            ctx.beginPath();
            if (ctx.roundRect) {
              ctx.roundRect(x, y, barWidth, barHeight, [4, 4, 0, 0]);
            } else {
              ctx.rect(x, y, barWidth, barHeight);
            }
            ctx.fill();
          }
        } else if (activeMode === 'spectrum') {
          const barCount = 40;
          const barWidth = (displayWidth / barCount) * 0.68;
          const gap = (displayWidth / barCount) * 0.32;
          const peaks = peakValuesRef.current;

          for (let i = 0; i < barCount; i++) {
            const rawVal = isPlaying ? frequencyData[Math.floor((i * frequencyData.length) / barCount)] || 8 : 6;
            const percent = rawVal / 255;
            const barHeight = Math.max(4, percent * displayHeight * 0.88);
            const x = i * (barWidth + gap);
            const y = displayHeight - barHeight;

            if (barHeight > (peaks[i] || 0)) {
              peaks[i] = barHeight;
            } else {
              peaks[i] = Math.max(0, (peaks[i] || 0) - 1.5);
            }

            const grad = ctx.createLinearGradient(0, y, 0, displayHeight);
            grad.addColorStop(0, '#38bdf8');
            grad.addColorStop(0.4, '#f97316');
            grad.addColorStop(1, '#e11d48');

            ctx.fillStyle = grad;
            ctx.beginPath();
            if (ctx.roundRect) {
              ctx.roundRect(x, y, barWidth, barHeight, [3, 3, 0, 0]);
            } else {
              ctx.rect(x, y, barWidth, barHeight);
            }
            ctx.fill();

            const peakY = Math.max(0, displayHeight - peaks[i] - 3);
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(x, peakY, barWidth, 2);
          }
        } else if (activeMode === 'wave') {
          ctx.beginPath();
          ctx.lineWidth = 2.5;
          const grad = ctx.createLinearGradient(0, 0, displayWidth, 0);
          grad.addColorStop(0, '#f97316');
          grad.addColorStop(0.5, '#ec4899');
          grad.addColorStop(1, '#06b6d4');
          ctx.strokeStyle = grad;

          const sliceWidth = displayWidth / (waveData.length || 1);
          let x = 0;

          for (let i = 0; i < waveData.length; i++) {
            const v = isPlaying ? waveData[i] / 128.0 : 1.0;
            const y = (v * displayHeight) / 2;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
            x += sliceWidth;
          }
          ctx.stroke();
        } else if (activeMode === 'circle') {
          const centerX = displayWidth / 2;
          const centerY = displayHeight / 2;
          const baseRadius = Math.min(centerX, centerY) * 0.45;

          ctx.beginPath();
          for (let i = 0; i < 36; i++) {
            const angle = (i / 36) * Math.PI * 2;
            const rawVal = isPlaying ? frequencyData[i * 2] || 20 : 15;
            const r = baseRadius + (rawVal / 255) * (baseRadius * 0.85);
            const x = centerX + Math.cos(angle) * r;
            const y = centerY + Math.sin(angle) * r;

            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#f97316';
          ctx.stroke();
        }
      }

      animationFrameId.current = requestAnimationFrame(render);
    };

    const handleVisibilityChange = () => {
      isVisible = document.visibilityState !== 'hidden';
      if (isVisible && isIntersecting) {
        if (!animationFrameId.current && isRunning) {
          animationFrameId.current = requestAnimationFrame(render);
        }
      } else {
        if (animationFrameId.current) {
          cancelAnimationFrame(animationFrameId.current);
          animationFrameId.current = null;
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (isVisible && isIntersecting) {
      animationFrameId.current = requestAnimationFrame(render);
    }

    return () => {
      isRunning = false;
      observer?.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
        animationFrameId.current = null;
      }
    };
  }, [activeMode, isPlaying, isReducedMotion, height, isBackgroundMode]);

  return (
    <canvas
      ref={canvasRef}
      width={280}
      height={height}
      className={`w-full rounded-xl ${className}`}
    />
  );
}
