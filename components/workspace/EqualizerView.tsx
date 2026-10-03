'use client';

import React, { useState, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { DEFAULT_EQ_PRESETS, EQ_FREQUENCIES } from '@/lib/audio/audioEngine';
import { notify } from '@/lib/toast';
import { animIndex } from '@/lib/motion/stagger';
import {
  Sliders,
  Volume2,
  MicOff,
  Activity,
  RotateCcw,
  Sparkles,
  Save,
  Trash2,
  Plus,
  Minus,
  Check,
  Zap,
  Info,
  Disc3,
  Dices,
} from 'lucide-react';

const DEFAULT_GAINS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

interface VerticalSliderProps {
  freq: number;
  idx: number;
  gain: number;
  onChange: (idx: number, gain: number) => void;
  onReset: (idx: number) => void;
}

function VerticalEqSlider({ freq, idx, gain, onChange, onReset }: VerticalSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const freqLabel = freq >= 1000 ? `${freq / 1000}k` : `${freq}`;

  const calculateGainFromPointer = useCallback((clientY: number) => {
    if (!trackRef.current) return gain;
    const rect = trackRef.current.getBoundingClientRect();
    const height = rect.height;
    // Y: 0 (top) = +12dB, height (bottom) = -12dB
    const offsetY = Math.max(0, Math.min(height, clientY - rect.top));
    const ratio = 1 - offsetY / height; // 0 (bottom) to 1 (top)
    const rawGain = Math.round(ratio * 24 - 12); // -12 to +12
    return Math.max(-12, Math.min(12, rawGain));
  }, [gain]);

  const handlePointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    const newGain = calculateGainFromPointer(e.clientY);
    onChange(idx, newGain);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    const newGain = calculateGainFromPointer(e.clientY);
    onChange(idx, newGain);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  // Double click / tap to reset to 0dB
  const handleDoubleClick = () => {
    onReset(idx);
  };

  // Normalized 0 to 1 for visual position
  // 0dB is at 50%
  const zeroPercent = 50;
  const isPositive = gain > 0;
  const isNegative = gain < 0;
  const absRatio = Math.abs(gain) / 12; // 0 to 1
  const fillHeightPercent = absRatio * 50; // up to 50%

  return (
    <motion.div
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: idx * 0.025 + 0.05, type: 'spring', stiffness: 380, damping: 26 }}
      className="flex flex-col items-center gap-1 select-none w-full min-w-[34px] sm:min-w-[42px]"
    >
      {/* Gain Value Badge */}
      <button
        type="button"
        data-anim="label"
        onDoubleClick={handleDoubleClick}
        onClick={() => {}}
        title="Double-click to reset band to 0dB"
        className={`px-1.5 py-0.5 rounded-md text-2xs sm:text-[11px] font-mono font-bold transition-all ${
          isPositive
            ? 'text-orange-400 bg-orange-500/10 border border-orange-500/20'
            : isNegative
            ? 'text-pink-400 bg-pink-500/10 border border-pink-500/20'
            : 'text-slate-400 bg-slate-900 border border-slate-800'
        }`}
      >
        {isPositive ? `+${gain}` : `${gain}`}
      </button>

      {/* Granular Step Up Button */}
      <button
        type="button"
        onClick={() => onChange(idx, Math.min(12, gain + 1))}
        disabled={gain >= 12}
        className="text-slate-400 hover:text-orange-400 disabled:opacity-20 p-0.5 rounded transition-colors touch-manipulation"
        title={`Increase ${freqLabel}Hz by 1dB`}
      >
        <Plus className="h-3 w-3" />
      </button>

      {/* Pointer & Touch Draggable Track */}
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        className={`relative w-4 sm:w-5 h-36 sm:h-44 rounded-full bg-slate-950/90 border cursor-ns-resize touch-none flex items-center justify-center transition-colors ${
          isDragging ? 'border-orange-500 ring-2 ring-orange-500/30' : 'border-slate-800 hover:border-slate-700'
        }`}
      >
        {/* Subtle grid ticks at +12, +6, 0, -6, -12 */}
        <div className="absolute inset-y-1 left-0 right-0 pointer-events-none flex flex-col justify-between items-center opacity-30">
          <div className="w-1.5 h-0.5 bg-slate-400" />
          <div className="w-1 h-0.5 bg-slate-400" />
          <div className="w-2.5 h-0.5 bg-slate-300" />
          <div className="w-1 h-0.5 bg-slate-400" />
          <div className="w-1.5 h-0.5 bg-slate-400" />
        </div>

        {/* 0dB Center Reference Line */}
        <div className="absolute top-1/2 left-0 right-0 h-[1.5px] bg-slate-700/80 -translate-y-1/2 pointer-events-none z-10" />

        {/* Dynamic Center Fill (up for boost, down for cut) - T13c.4: animate fill only */}
        {isPositive && (
          <div
            data-anim="band-fill"
            className="absolute bottom-1/2 left-0.5 right-0.5 rounded-t-full bg-gradient-to-t from-orange-500/40 to-orange-500 transition-all pointer-events-none"
            style={{ height: `${fillHeightPercent}%`, ...animIndex(idx) }}
          />
        )}
        {isNegative && (
          <div
            data-anim="band-fill"
            className="absolute top-1/2 left-0.5 right-0.5 rounded-b-full bg-gradient-to-b from-pink-500/40 to-pink-500 transition-all pointer-events-none"
            style={{ height: `${fillHeightPercent}%`, ...animIndex(idx) }}
          />
        )}

        {/* Draggable Thumb Knob */}
        <div
          className={`absolute left-1/2 -translate-x-1/2 w-4 sm:w-5 h-4 sm:h-5 rounded-full border-2 transition-transform pointer-events-none shadow-md ${
            isDragging
              ? 'scale-125 bg-orange-400 border-white shadow-orange-500/50'
              : isPositive
              ? 'bg-orange-500 border-slate-900'
              : isNegative
              ? 'bg-pink-500 border-slate-900'
              : 'bg-slate-300 border-slate-950'
          }`}
          style={{
            top: `${(1 - (gain + 12) / 24) * 100}%`,
            transform: 'translate(-50%, -50%)',
          }}
        />
      </div>

      {/* Granular Step Down Button */}
      <button
        type="button"
        onClick={() => onChange(idx, Math.max(-12, gain - 1))}
        disabled={gain <= -12}
        className="text-slate-400 hover:text-pink-400 disabled:opacity-20 p-0.5 rounded transition-colors touch-manipulation"
        title={`Decrease ${freqLabel}Hz by 1dB`}
      >
        <Minus className="h-3 w-3" />
      </button>

      {/* Frequency Label */}
      <span data-anim="label" className="text-2xs sm:text-[11px] font-mono font-bold text-slate-300">
        {freqLabel}
      </span>
      <span data-anim="label" className="text-2xs font-mono text-slate-500 -mt-1 hidden sm:block">
        Hz
      </span>
    </motion.div>
  );
}

export function EqualizerView() {
  const [settings, actions] = usePlayerStore((s) => s.audioSettings);

  const [customPresetName, setCustomPresetName] = useState('');
  const [showSavePresetInput, setShowSavePresetInput] = useState(false);

  const handleBandChange = (idx: number, val: number) => {
    actions.setEqualizerBandGain(idx, val);
  };

  const handleBandReset = (idx: number) => {
    actions.setEqualizerBandGain(idx, 0);
  };

  const handleResetFlat = () => {
    actions.setEqualizerPreset('flat');
    notify.info('Equalizer reset to Flat (Hardware Bypass)');
  };

  const handleInvertCurve = () => {
    const current = settings.equalizerGains || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const inverted = current.map((g) => -g);
    inverted.forEach((val, idx) => actions.setEqualizerBandGain(idx, val));
    notify.info('Inverted Equalizer Curve');
  };

  const handleRandomizeCurve = () => {
    const randomGains = Array.from({ length: 10 }, () => Math.floor(Math.random() * 15) - 7);
    randomGains.forEach((val, idx) => actions.setEqualizerBandGain(idx, val));
    notify.success('Generated Random Curve');
  };

  const handleSaveCustomPreset = () => {
    if (!customPresetName.trim()) return;
    const gains = settings.equalizerGains || DEFAULT_GAINS;
    actions.saveCustomEqPreset(customPresetName.trim(), gains);
    setCustomPresetName('');
    setShowSavePresetInput(false);
  };

  const gains = settings.equalizerGains || DEFAULT_GAINS;
  const customPresets = settings.customEqPresets || [];

  // Generate smooth SVG Catmull-Rom spline points for the response curve
  const svgWidth = 600;
  const svgHeight = 100;
  
  const rawPoints = useMemo(() => {
    return gains.map((gain, i) => {
      const x = (i / (gains.length - 1)) * (svgWidth - 40) + 20;
      // gain -12 to +12 maps to svgHeight down to 0
      const normalized = (gain + 12) / 24; // 0 to 1
      const y = svgHeight - 12 - normalized * (svgHeight - 24);
      return { x, y };
    });
  }, [gains]);

  // Smooth Bézier curve generator through control points
  const smoothPathD = useMemo(() => {
    if (rawPoints.length === 0) return '';
    if (rawPoints.length === 1) return `M ${rawPoints[0].x} ${rawPoints[0].y}`;

    let path = `M ${rawPoints[0].x} ${rawPoints[0].y}`;
    for (let i = 0; i < rawPoints.length - 1; i++) {
      const p0 = rawPoints[Math.max(0, i - 1)];
      const p1 = rawPoints[i];
      const p2 = rawPoints[i + 1];
      const p3 = rawPoints[Math.min(rawPoints.length - 1, i + 2)];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return path;
  }, [rawPoints]);

  const areaPath = useMemo(() => {
    if (!smoothPathD) return '';
    return `${smoothPathD} L ${svgWidth - 20} ${svgHeight - 6} L 20 ${svgHeight - 6} Z`;
  }, [smoothPathD]);

  const isFlat = gains.every((g) => Math.abs(g) < 0.05);
  const isDspActive = settings.equalizerEnabled && !isFlat;
  const bassBoostVal = settings.bassBoostDb || 0;

  return (
    <div className="space-y-5 max-w-full overflow-hidden">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
        <div>
          <div className="flex items-center gap-2">
            <Sliders className="h-5 w-5 text-orange-400" />
            <h2 className="text-base font-extrabold text-white">Studio 10-Band Graphic Equalizer</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Biquad IIR filter bank with dynamic zero-DSP hardware bypass when flat.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                isDspActive
                  ? 'bg-orange-500/10 text-orange-400 border border-orange-500/30'
                  : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${isDspActive ? 'bg-orange-400 animate-pulse' : 'bg-emerald-400'}`} />
              {isDspActive ? '10-Band DSP Active' : '0 IIR Operations (Hardware Direct / C-State Sleep)'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetFlat}
            className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors"
            title="Reset all bands to 0 dB"
          >
            <RotateCcw className="h-3.5 w-3.5 text-orange-400" />
            <span>Reset Flat</span>
          </button>

          <button
            type="button"
            onClick={handleInvertCurve}
            className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition-colors"
            title="Invert EQ curve"
          >
            <Zap className="h-3.5 w-3.5 text-pink-400" />
            <span className="hidden sm:inline">Invert</span>
          </button>

          <button
            type="button"
            onClick={handleRandomizeCurve}
            className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition-colors"
            title="Randomize EQ curve"
          >
            <Dices className="h-3.5 w-3.5 text-purple-400" />
            <span className="hidden sm:inline">Random</span>
          </button>

          <button
            type="button"
            onClick={() => actions.toggleEqualizer(!settings.equalizerEnabled)}
            className={`rounded-xl px-4 py-1.5 text-xs font-extrabold transition-all shadow-md ${
              settings.equalizerEnabled
                ? 'bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-orange-500/20'
                : 'bg-slate-800 text-slate-400 border border-slate-700'
            }`}
          >
            {settings.equalizerEnabled ? 'EQ ENABLED' : 'EQ BYPASS'}
          </button>
        </div>
      </div>

      {/* Preset Selector Chips - Horizontal Scrolling Row */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Disc3 className="h-3.5 w-3.5 text-orange-400" />
            EQ Presets
          </p>

          <div className="flex items-center gap-2">
            {!showSavePresetInput ? (
              <button
                type="button"
                onClick={() => setShowSavePresetInput(true)}
                className="flex items-center gap-1 text-[11px] font-bold text-orange-400 hover:text-orange-300 transition-colors bg-orange-500/10 border border-orange-500/30 px-2 py-0.5 rounded-lg"
              >
                <Save className="h-3 w-3" />
                <span>Save Custom</span>
              </button>
            ) : (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  placeholder="Preset name..."
                  value={customPresetName}
                  onChange={(e) => setCustomPresetName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSaveCustomPreset()}
                  className="rounded-lg border border-orange-500/60 bg-slate-950 px-2 py-0.5 text-xs text-white placeholder-slate-500 outline-none w-32"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleSaveCustomPreset}
                  aria-label="Save custom preset"
                  className="p-1 rounded-lg bg-orange-500 text-slate-950 font-bold hover:bg-orange-400"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowSavePresetInput(false)}
                  aria-label="Cancel custom preset creation"
                  className="p-1 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
                >
                  ✕
                </button>
              </div>
            )}
            <span className="text-[11px] text-slate-400 font-mono">
              Selected: <strong className="text-orange-400 uppercase">{settings.equalizerPreset}</strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-spotify">
          {/* Custom Presets (if any) */}
          {customPresets.map((custom) => {
            const isActive = settings.equalizerPreset === custom.id;
            return (
              <div
                key={custom.id}
                className={`group flex items-center gap-1 whitespace-nowrap shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold border transition-all ${
                  isActive
                    ? 'bg-purple-600 text-white font-bold border-purple-500 shadow-md shadow-purple-500/20'
                    : 'bg-slate-950/80 border-purple-900/40 text-purple-300 hover:bg-purple-950/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() => actions.setEqualizerPreset(custom.id)}
                  className="flex items-center gap-1"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{custom.name}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    actions.deleteCustomEqPreset(custom.id);
                  }}
                  className="opacity-60 group-hover:opacity-100 hover:text-red-400 p-0.5 rounded transition-opacity"
                  title="Delete custom preset"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}

          {/* Standard Studio Presets */}
          {DEFAULT_EQ_PRESETS.map((preset) => {
            const isActive = settings.equalizerPreset === preset.id;
            return (
              <button
                type="button"
                key={preset.id}
                onClick={() => actions.setEqualizerPreset(preset.id)}
                className={`whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  isActive
                    ? 'bg-orange-500 text-slate-950 font-extrabold shadow-md shadow-orange-500/20'
                    : 'bg-slate-950/80 border border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Real-Time Bézier Frequency Curve Graph & 10-Band Sliders Grid */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider">
          <span className="flex items-center gap-1.5 text-slate-200">
            <Sparkles className="h-4 w-4 text-orange-400" />
            Frequency Response Curve
          </span>
          <span className="text-orange-400 font-mono text-[11px]">+12 dB / -12 dB Range</span>
        </div>

        {/* Real-time Visual Curve SVG with Bézier Spline */}
        <div data-anim="curve" className="relative rounded-xl bg-slate-950/90 p-2 sm:p-3 border border-slate-800/80 overflow-hidden shadow-inner">
          <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-20 sm:h-24 overflow-visible">
            <defs>
              <linearGradient id="eqSmoothGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f97316" stopOpacity="0.45" />
                <stop offset="60%" stopColor="#f43f5e" stopOpacity="0.15" />
                <stop offset="100%" stopColor="#f97316" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Reference Grid Lines */}
            <line x1="20" y1="12" x2={svgWidth - 20} y2="12" stroke="#1e293b" strokeDasharray="2 2" strokeWidth="1" />
            <line x1="20" y1={svgHeight / 2} x2={svgWidth - 20} y2={svgHeight / 2} stroke="#334155" strokeDasharray="4 4" strokeWidth="1.5" />
            <line x1="20" y1={svgHeight - 12} x2={svgWidth - 20} y2={svgHeight - 12} stroke="#1e293b" strokeDasharray="2 2" strokeWidth="1" />

            {/* Area Fill */}
            {areaPath && <path d={areaPath} fill="url(#eqSmoothGradient)" />}

            {/* Main Smooth Spline Line */}
            {smoothPathD && (
              <path
                d={smoothPathD}
                fill="none"
                stroke="url(#eqLineGrad)"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            <linearGradient id="eqLineGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#f97316" />
              <stop offset="50%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#f43f5e" />
            </linearGradient>

            {/* Points for each frequency band */}
            {rawPoints.map((pt, i) => (
              <circle
                key={`eq-point-${i}`}
                cx={pt.x}
                cy={pt.y}
                r="4.5"
                fill="#0f172a"
                stroke="#f97316"
                strokeWidth="2.5"
                className="transition-all hover:scale-150"
              />
            ))}
          </svg>
        </div>

        {/* 10-Band Precision Sliders (Horizontal scrolling container on mobile, full grid on desktop) */}
        <div className="bg-slate-950/80 rounded-2xl p-3 sm:p-4 border border-slate-800/80">
          <div className="flex items-center justify-between overflow-x-auto pb-2 pt-1 gap-2 sm:gap-3 scrollbar-spotify">
            {EQ_FREQUENCIES.map((freq, idx) => (
              <VerticalEqSlider
                key={freq}
                freq={freq}
                idx={idx}
                gain={gains[idx] || 0}
                onChange={handleBandChange}
                onReset={handleBandReset}
              />
            ))}
          </div>
          <p className="text-[11px] text-slate-500 text-center mt-2 font-mono">
            Double-tap or double-click any band to snap to 0 dB
          </p>
        </div>
      </div>

      {/* Audio Engine Processing Modules (Bass Boost, LUFS Normalization, Vocal Suppressor) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Analog-modeled Sub-Bass Boost */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-orange-400" />
              <h3 className="text-sm font-bold text-white">Sub-Bass Punch</h3>
            </div>
            <span className="font-mono text-xs font-bold text-orange-400">
              +{bassBoostVal} dB
            </span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Analog low-shelf boost at 80Hz for deep sub-bass impact without mid-frequency distortion.
          </p>
          <div className="space-y-1">
            <input
              type="range"
              min={0}
              max={12}
              step={1}
              value={bassBoostVal}
              onChange={(e) => actions.setBassBoost(parseInt(e.target.value))}
              className="w-full accent-orange-500 cursor-pointer h-2 bg-slate-800 rounded-lg"
            />
            <div className="flex justify-between text-2xs font-mono text-slate-500">
              <span>0 dB (Off)</span>
              <span>+6 dB</span>
              <span>+12 dB (Max)</span>
            </div>
          </div>
        </div>

        {/* ReplayGain / Loudness Normalization */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Volume2 className="h-5 w-5 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">Loudness Normalization</h3>
            </div>
            <input
              type="checkbox"
              checked={settings.volumeNormalization}
              onChange={(e) => actions.toggleVolumeNormalization(e.target.checked)}
              className="cursor-pointer accent-emerald-500 h-4 w-4"
            />
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Maintains steady track output at broadcast target (-14 LUFS) to prevent sudden loudness jumps.
          </p>
          <div className="rounded-xl bg-slate-950/80 p-2 text-center text-xs font-mono text-emerald-400 font-bold border border-emerald-950">
            Target Output: -14.0 LUFS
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
          <div className={`rounded-xl p-2 text-center text-xs font-mono font-bold border transition-colors ${
            settings.karaokeVocalSuppressor
              ? 'bg-pink-500/10 text-pink-400 border-pink-500/30'
              : 'bg-slate-950/80 text-slate-500 border-slate-800'
          }`}>
            Stereo Phase Inversion: {settings.karaokeVocalSuppressor ? 'ACTIVE (L - R)' : 'BYPASS'}
          </div>
        </div>
      </div>
    </div>
  );
}
