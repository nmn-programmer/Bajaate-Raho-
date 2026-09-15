// High-Performance OffscreenCanvas Audio Visualizer Worker
// Offloads rendering, FFT coordinate calculation, and trigonometric geometry loops
// from the main UI thread to achieve jitter-free 120 FPS performance.

let canvas = null;
let ctx = null;
let width = 300;
let height = 64;
let dpr = 1;
let mode = 'bars';
let peaks = new Array(48).fill(0);

self.onmessage = function (e) {
  const { type } = e.data;

  if (type === 'INIT') {
    canvas = e.data.canvas;
    width = e.data.width || 300;
    height = e.data.height || 64;
    dpr = e.data.dpr || 1;
    mode = e.data.mode || 'bars';

    if (canvas) {
      ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(dpr, dpr);
      }
    }
  } else if (type === 'RESIZE') {
    width = e.data.width || width;
    height = e.data.height || height;
    dpr = e.data.dpr || dpr;
    if (canvas && ctx) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.scale(dpr, dpr);
    }
  } else if (type === 'SET_MODE') {
    mode = e.data.mode || 'bars';
  } else if (type === 'FRAME') {
    if (!ctx) return;

    const isPlaying = e.data.isPlaying;
    const frequencyData = new Uint8Array(e.data.frequencyBuffer);
    const waveData = new Uint8Array(e.data.waveBuffer);

    ctx.clearRect(0, 0, width, height);

    if (mode === 'bars') {
      const barCount = 36;
      const barWidth = (width / barCount) * 0.7;
      const gap = (width / barCount) * 0.3;

      for (let i = 0; i < barCount; i++) {
        const rawVal = isPlaying ? frequencyData[Math.floor((i * frequencyData.length) / barCount)] : 12;
        const percent = rawVal / 255;
        const barHeight = Math.max(4, percent * height * 0.92);
        const x = i * (barWidth + gap);
        const y = height - barHeight;

        // Gradient color from orange to rose to cyan
        const grad = ctx.createLinearGradient(0, height, 0, 0);
        grad.addColorStop(0, '#f97316');
        grad.addColorStop(0.5, '#ec4899');
        grad.addColorStop(1, '#06b6d4');

        ctx.fillStyle = isPlaying ? grad : '#334155';
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(x, y, barWidth, barHeight, [3, 3, 0, 0]);
        } else {
          ctx.rect(x, y, barWidth, barHeight);
        }
        ctx.fill();

        // Falling Peak Caps
        if (barHeight > (peaks[i] || 0)) {
          peaks[i] = barHeight;
        } else {
          peaks[i] = Math.max(0, (peaks[i] || 0) - 1.5);
        }

        if (isPlaying && peaks[i] > 6) {
          ctx.fillStyle = '#fdba74';
          const peakY = Math.max(0, height - peaks[i] - 3);
          ctx.fillRect(x, peakY, barWidth, 2);
        }
      }
    } else if (mode === 'wave') {
      ctx.lineWidth = 2.5;
      const grad = ctx.createLinearGradient(0, 0, width, 0);
      grad.addColorStop(0, '#f97316');
      grad.addColorStop(0.5, '#a855f7');
      grad.addColorStop(1, '#06b6d4');
      ctx.strokeStyle = isPlaying ? grad : '#475569';
      ctx.beginPath();

      const sliceWidth = width / (waveData.length || 1);
      let x = 0;

      for (let i = 0; i < waveData.length; i++) {
        const v = waveData[i] / 128.0;
        const y = (v * height) / 2;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
        x += sliceWidth;
      }
      ctx.stroke();
    } else if (mode === 'circle') {
      const centerX = width / 2;
      const centerY = height / 2;
      const radius = Math.min(centerX, centerY) * 0.45;
      const bars = 48;
      const angleStep = (Math.PI * 2) / bars;

      for (let i = 0; i < bars; i++) {
        const val = isPlaying ? frequencyData[Math.floor((i * frequencyData.length) / bars)] : 15;
        const barLen = Math.max(3, (val / 255) * (Math.min(centerX, centerY) * 0.5));
        const angle = i * angleStep;

        const x1 = centerX + Math.cos(angle) * radius;
        const y1 = centerY + Math.sin(angle) * radius;
        const x2 = centerX + Math.cos(angle) * (radius + barLen);
        const y2 = centerY + Math.sin(angle) * (radius + barLen);

        ctx.strokeStyle = isPlaying ? `hsl(${(i / bars) * 280 + 20}, 90%, 55%)` : '#334155';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    } else if (mode === 'spectrum') {
      const count = 48;
      const step = width / count;
      for (let i = 0; i < count; i++) {
        const val = isPlaying ? frequencyData[Math.floor((i * frequencyData.length) / count)] : 10;
        const h = (val / 255) * height * 0.85;
        ctx.fillStyle = `hsla(${200 - (val / 255) * 160}, 90%, 55%, 0.75)`;
        ctx.fillRect(i * step, height - h, step - 1, h);
      }
    }
  }
};
