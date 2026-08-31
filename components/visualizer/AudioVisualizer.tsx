'use client';

import React, { useEffect, useRef } from 'react';
import { audioEngine } from '@/lib/audio/audioEngine';
import { usePlayerStore } from '@/lib/store/playerStore';

interface VisualizerProps {
  height?: number;
  mode?: 'bars' | 'wave' | 'circle';
  className?: string;
}

export function AudioVisualizer({ height = 64, mode = 'bars', className = '' }: VisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state] = usePlayerStore();
  const animationFrameId = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let isRunning = true;

    const render = () => {
      if (!isRunning) return;

      const width = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, width, h);

      const { frequencyData, waveData } = audioEngine.getVisualizerData();
      const isPlaying = state.isPlaying;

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

    render();

    return () => {
      isRunning = false;
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
      }
    };
  }, [mode, state.isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      width={280}
      height={height}
      className={`w-full rounded-xl ${className}`}
    />
  );
}
