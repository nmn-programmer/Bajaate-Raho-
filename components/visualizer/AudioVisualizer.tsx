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
  const peakValuesRef = useRef<number[]>(new Array(40).fill(0));

  const activeMode = propMode || storeVisualizerMode || 'bars';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Handle High-DPI Retina resolution
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const rect = canvas.getBoundingClientRect();
    const displayWidth = rect.width || 280;
    const displayHeight = height;

    canvas.width = displayWidth * dpr;
    canvas.height = displayHeight * dpr;
    ctx.scale(dpr, dpr);

    // Completely shut down visualizer animation loop during Background Mode to save battery/CPU
    if (isBackgroundMode) {
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
        animationFrameId.current = null;
      }
      ctx.clearRect(0, 0, displayWidth, displayHeight);
      return;
    }

    // Static display when Reduce Motion is enabled
    if (isReducedMotion) {
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
        animationFrameId.current = null;
      }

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
        ctx.roundRect(x, y, barWidth, barHeight, [3, 3, 0, 0]);
        ctx.fill();
      }
      return;
    }

    let isRunning = true;
    let isVisible = typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true;

    const render = () => {
      if (!isRunning || !isVisible) return;

      ctx.clearRect(0, 0, displayWidth, displayHeight);

      const { frequencyData, waveData } = audioEngine.getVisualizerData(isPlaying);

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

          // Gradient color from orange to rose to cyan
          const grad = ctx.createLinearGradient(0, y, 0, displayHeight);
          grad.addColorStop(0, '#f97316');
          grad.addColorStop(0.5, '#ec4899');
          grad.addColorStop(1, '#8b5cf6');

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barHeight, [4, 4, 0, 0]);
          ctx.fill();
        }
      } else if (activeMode === 'spectrum') {
        // Spectrum Peak Glow mode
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

          // Peak dot physics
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
          ctx.shadowColor = '#f97316';
          ctx.shadowBlur = isPlaying ? 6 : 0;
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barHeight, [3, 3, 0, 0]);
          ctx.fill();
          ctx.shadowBlur = 0;

          // Floating peak indicator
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

        const sliceWidth = displayWidth / waveData.length;
        let x = 0;

        for (let i = 0; i < waveData.length; i++) {
          const v = isPlaying ? waveData[i] / 128.0 : 1.0;
          const y = (v * displayHeight) / 2;

          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
          x += sliceWidth;
        }

        ctx.lineTo(displayWidth, displayHeight / 2);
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
        ctx.shadowColor = '#f97316';
        ctx.shadowBlur = isPlaying ? 10 : 0;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      animationFrameId.current = requestAnimationFrame(render);
    };

    const handleVisibilityChange = () => {
      isVisible = document.visibilityState !== 'hidden';
      if (isVisible) {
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

    if (isVisible) {
      animationFrameId.current = requestAnimationFrame(render);
    }

    return () => {
      isRunning = false;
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
