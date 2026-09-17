'use client';

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { DEFAULT_EQ_PRESETS, EQ_FREQUENCIES } from '@/lib/audio/audioEngine';
import { AudioVisualizer } from '@/components/visualizer/AudioVisualizer';
import {
  Sliders,
  Volume2,
  MicOff,
  Activity,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

export function EqualizerView() {
  const [settings, actions] = usePlayerStore((s) => s.audioSettings);

  const handleBandChange = (idx: number, val: number) => {
    actions.setEqualizerBandGain(idx, val);
  };

  const handleResetFlat = () => {
    actions.setEqualizerPreset('flat');
  };

  // Generate SVG path points for the frequency response curve
  const gains = settings.equalizerGains || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const svgWidth = 600;
  const svgHeight = 90;
  
  const points = gains.map((gain, i) => {
    const x = (i / (gains.length - 1)) * (svgWidth - 40) + 20;
    // gain -12 to +12 maps to svgHeight down to 0
    const normalized = (gain + 12) / 24; // 0 to 1
    const y = svgHeight - 10 - normalized * (svgHeight - 20);
    return { x, y };
  });

  const dPath = points.reduce((acc, pt, i) => {
    return i === 0 ? `M ${pt.x} ${pt.y}` : `${acc} L ${pt.x} ${pt.y}`;
  }, '');

  const areaPath = `${dPath} L ${svgWidth - 20} ${svgHeight - 5} L 20 ${svgHeight - 5} Z`;
  const isFlat = gains.every((g) => Math.abs(g) < 0.05);
  const isDspActive = settings.equalizerEnabled && !isFlat;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
        <div>
          <div className="flex items-center gap-2">
            <Sliders className="h-5 w-5 text-orange-400" />
            <h2 className="text-base font-bold text-white">10-Band Graphic Equalizer & Audio Engine</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Studio-grade biquad filter bank (-12dB to +12dB) with dynamic zero-DSP hardware bypass when flat.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                isDspActive
                  ? 'bg-orange-500/10 text-orange-400 border border-orange-500/30'
                  : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${isDspActive ? 'bg-orange-400' : 'bg-emerald-400'}`} />
              {isDspActive ? '10-Band DSP Active' : '0 IIR Operations (Hardware Direct / C-State Optimized)'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleResetFlat}
            className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Flat</span>
          </button>

          <button
            onClick={() => actions.toggleEqualizer(!settings.equalizerEnabled)}
            className={`rounded-xl px-4 py-1.5 text-xs font-bold transition-all ${
              settings.equalizerEnabled
                ? 'bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-lg shadow-orange-500/20'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {settings.equalizerEnabled ? 'EQ ENABLED' : 'EQ BYPASSED'}
          </button>
        </div>
      </div>

      {/* Preset Selector Chips - Horizontal Scrolling Row */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Studio EQ Presets
          </p>
          <span className="text-[11px] text-slate-500 font-mono">
            Current: <span className="text-orange-400 font-bold uppercase">{settings.equalizerPreset}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
          {DEFAULT_EQ_PRESETS.map((preset) => {
            const isActive = settings.equalizerPreset === preset.id;
            return (
              <button
                key={preset.id}
                onClick={() => actions.setEqualizerPreset(preset.id)}
                className={`whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  isActive
                    ? 'bg-orange-500 text-slate-950 font-bold shadow-md shadow-orange-500/20'
                    : 'bg-slate-950/80 border border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Frequency Curve Graph & 10-Band Sliders Grid */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider">
          <span className="flex items-center gap-1.5 text-slate-300">
            <Sparkles className="h-4 w-4 text-orange-400" />
            Frequency Response Curve
          </span>
          <span className="text-orange-400 font-mono">+12 dB / -12 dB Range</span>
        </div>

        {/* Real-time Visual Curve SVG */}
        <div className="relative rounded-xl bg-slate-950/80 p-3 border border-slate-800/60 overflow-hidden">
          <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-20 overflow-visible">
            <defs>
              <linearGradient id="eqGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f97316" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#f97316" stopOpacity="0.0" />
              </linearGradient>
            </defs>
            {/* Center 0dB Reference Line */}
            <line x1="20" y1={svgHeight / 2} x2={svgWidth - 20} y2={svgHeight / 2} stroke="#334155" strokeDasharray="4 4" strokeWidth="1" />
            
            {/* Area Fill */}
            <path d={areaPath} fill="url(#eqGradient)" />
            {/* Main Spline Line */}
            <path d={dPath} fill="none" stroke="#f97316" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            
            {/* Points */}
            {points.map((pt, i) => (
              <circle key={i} cx={pt.x} cy={pt.y} r="4" fill="#1e293b" stroke="#f97316" strokeWidth="2" />
            ))}
          </svg>
        </div>

        {/* 10-Band Sliders Grid */}
        <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 sm:gap-3 py-4 bg-slate-950/60 rounded-2xl p-3 border border-slate-800/60">
          {EQ_FREQUENCIES.map((freq, idx) => {
            const gain = gains[idx] || 0;
            const freqLabel = freq >= 1000 ? `${freq / 1000}k` : `${freq}`;

            return (
              <div key={freq} className="flex flex-col items-center gap-2">
                {/* Gain value badge */}
                <span
                  className={`text-[11px] font-mono font-bold ${
                    gain > 0
                      ? 'text-orange-400'
                      : gain < 0
                      ? 'text-pink-400'
                      : 'text-slate-400'
                  }`}
                >
                  {gain > 0 ? `+${gain}` : `${gain}`}
                </span>

                {/* Clean Touch-Friendly Vertical Slider Container */}
                <div className="relative flex items-center justify-center h-40 w-full">
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={gain}
                    onChange={(e) => handleBandChange(idx, parseInt(e.target.value))}
                    className="h-36 w-full cursor-pointer accent-orange-500 bg-slate-800/80 rounded-lg"
                    style={{
                      writingMode: 'vertical-lr',
                      direction: 'rtl',
                    }}
                  />
                </div>

                {/* Frequency Label */}
                <span className="text-[11px] font-bold text-slate-300 font-mono">
                  {freqLabel}Hz
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Audio Engine Processing Modules (LUFS, Vocal Suppressor, Visualizer Mode) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* LUFS Normalization */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Volume2 className="h-5 w-5 text-orange-400" />
              <h3 className="text-sm font-bold text-white">ReplayGain Normalization</h3>
            </div>
            <input
              type="checkbox"
              checked={settings.volumeNormalization}
              onChange={(e) => actions.toggleVolumeNormalization(e.target.checked)}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Maintains steady track output at broadcast target (-14 LUFS) to prevent sudden loudness shifts between songs.
          </p>
          <div className="rounded-xl bg-slate-950/80 p-2 text-center text-xs font-mono text-orange-400 font-bold">
            Target Loudness: -14.0 LUFS
          </div>
        </div>

        {/* Karaoke Vocal Suppressor */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MicOff className="h-5 w-5 text-pink-400" />
              <h3 className="text-sm font-bold text-white">Karaoke Vocal Canceller</h3>
            </div>
            <input
              type="checkbox"
              checked={settings.karaokeVocalSuppressor}
              onChange={(e) => actions.toggleKaraoke(e.target.checked)}
              className="cursor-pointer accent-pink-500 h-4 w-4"
            />
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Stereo phase cancellation filtering center-panned lead vocals for sing-along karaoke sessions.
          </p>
          <div className="rounded-xl bg-slate-950/80 p-2 text-center text-xs font-mono text-pink-400 font-bold">
            Stereo Phase Inversion: {settings.karaokeVocalSuppressor ? 'ACTIVE' : 'OFF'}
          </div>
        </div>

        {/* Visualizer Renderer Switcher */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">Visualizer FX Mode</h3>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-1.5 pt-1">
            {(['bars', 'spectrum', 'wave', 'circle'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => actions.setVisualizerMode(mode)}
                className={`rounded-xl py-2 text-xs font-bold capitalize transition-all ${
                  settings.visualizerMode === mode
                    ? 'bg-emerald-500 text-slate-950 shadow-md'
                    : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
          <div className="pt-2">
            <AudioVisualizer height={40} mode={settings.visualizerMode} />
          </div>
        </div>
      </div>
    </div>
  );
}
