'use client';

import React, { useEffect, useRef } from 'react';
import { audioEngine } from '@/lib/audio/audioEngine';
import { usePlayerStore } from '@/lib/store/playerStore';
import { useReducedMotion } from '@/lib/hooks/useReducedMotion';

interface VisualizerProps {
  height?: number;
  mode?: 'bars' | 'wave' | 'circle';
  className?: string;
}

export function AudioVisualizer({ height = 64, mode = 'bars', className = '' }: VisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Selector: only re-render when isPlaying changes!
  const [isPlaying] = usePlayerStore((s) => s.isPlaying);
  const isReducedMotion = useReducedMotion();
  const animationFrameId = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Static display when Reduce Motion is enabled
    if (isReducedMotion) {
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
        animationFrameId.current = null;
      }

      const width = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, width, h);

      // Draw elegant static audio bars representation
      const barCount = 24;
      const barWidth = (width / barCount) * 0.65;
      const gap = (width / barCount) * 0.35;
      const heights = [18, 30, 48, 22, 60, 42, 28, 55, 36, 68, 44, 26, 52, 70, 38, 24, 62, 45, 30, 50, 20, 35, 15, 25];

      for (let i = 0; i < barCount; i++) {
        const barHeight = isPlaying ? Math.min(h * 0.85, (heights[i % heights.length] / 80) * h) : 6;
        const x = i * (barWidth + gap);
        const y = h - barHeight;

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

      const width = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, width, h);

      const { frequencyData, waveData } = audioEngine.getVisualizerData();

      if (mode === 'bars') {
        const barCount = 32;
        const barWidth = (width / barCount) * 0.7;
        const gap = (width / barCount) * 0.3;

        for (let i = 0; i < barCount; i++) {
          const rawVal = isPlaying ? frequencyData[Math.floor((i * frequencyData.length) / barCount)] : 12;
          const percent = rawVal / 255;
          const barHeight = Math.max(4, percent * h * 0.9);
          const x = i * (barWidth + gap);
          const y = h - barHeight;

          // Gradient color from orange to rose to cyan
          const grad = ctx.createLinearGradient(0, y, 0, h);
          grad.addColorStop(0, '#f97316');
          grad.addColorStop(0.5, '#ec4899');
          grad.addColorStop(1, '#8b5cf6');

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barHeight, [4, 4, 0, 0]);
          ctx.fill();
        }
      } else if (mode === 'wave') {
        ctx.beginPath();
        ctx.lineWidth = 2.5;
        const grad = ctx.createLinearGradient(0, 0, width, 0);
        grad.addColorStop(0, '#f97316');
        grad.addColorStop(0.5, '#ec4899');
        grad.addColorStop(1, '#06b6d4');
        ctx.strokeStyle = grad;

        const sliceWidth = width / waveData.length;
        let x = 0;

        for (let i = 0; i < waveData.length; i++) {
          const v = isPlaying ? waveData[i] / 128.0 : 1.0;
          const y = (v * h) / 2;

          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
          x += sliceWidth;
        }

        ctx.lineTo(width, h / 2);
        ctx.stroke();
      } else if (mode === 'circle') {
        const centerX = width / 2;
        const centerY = h / 2;
        const baseRadius = Math.min(centerX, centerY) * 0.5;

        ctx.beginPath();
        for (let i = 0; i < 36; i++) {
          const angle = (i / 36) * Math.PI * 2;
          const rawVal = isPlaying ? frequencyData[i * 2] || 20 : 15;
          const r = baseRadius + (rawVal / 255) * (baseRadius * 0.8);
          const x = centerX + Math.cos(angle) * r;
          const y = centerY + Math.sin(angle) * r;

          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#f97316';
        ctx.shadowColor = '#f97316';
        ctx.shadowBlur = 8;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      animationFrameId.current = requestAnimationFrame(render);
    };

    // Pause loop when browser tab is hidden to save CPU/battery (Issue 6)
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

    // Start render loop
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
  }, [mode, isPlaying, isReducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      width={280}
      height={height}
      className={`w-full rounded-xl ${className}`}
    />
  );
}
