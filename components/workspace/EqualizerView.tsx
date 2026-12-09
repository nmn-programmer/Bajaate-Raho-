'use client';

/*
 * Render the Equalizer View interface in the workspace screens area.
 * Show this component’s content and handle its user actions.
 * Used by `components/modals/EqualizerModal.tsx`, `lib/nav/viewLoaders.ts`; imports `lib/store/playerStore.ts`, `components/ui/index.ts`.
 */

import React, { useState, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { PageShell, PageHeader, Badge, Slider, Switch, Input, Button, IconButton } from '@/components/ui';
import { DEFAULT_EQ_PRESETS, EQ_FREQUENCIES } from '@/lib/audio/audioEngine';
import { notify } from '@/lib/toast';
import { animIndex } from '@/lib/motion/stagger';
import {
  Sliders,
  Volume2,
  MicOff,
  RotateCcw,
  Sparkles,
  Save,
  Trash2,
  Plus,
  Minus,
  Check,
  Zap,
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

  // Normalized 0 to 1 for visual position (0dB is at 50%)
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
        className={`focus-ring hit-44 px-1.5 py-0.5 rounded-lg text-2xs sm:text-[11px] font-mono font-bold transition-colors ${
          isPositive
            ? 'text-[var(--accent-strong)] bg-[var(--accent-surface)] border border-[var(--accent-border)]'
            : isNegative
            ? 'text-pink-400 bg-pink-500/10 border border-pink-500/20'
            : 'text-slate-400 bg-slate-900 border border-slate-800'
        }`}
      >
        {isPositive ? `+${gain}` : `${gain}`}
      </button>

      {/* Granular Step Up Button */}
      <IconButton
        type="button"
        size="icon-xs"
        variant="ghost"
        aria-label={`Increase ${freqLabel}Hz by 1dB`}
        tooltip={`Increase ${freqLabel}Hz by 1dB`}
        onClick={() => onChange(idx, Math.min(12, gain + 1))}
        disabled={gain >= 12}
        className="text-slate-400 hover:text-[var(--accent-strong)] disabled:opacity-20"
        icon={<Plus className="h-3 w-3" />}
      />

      {/* Pointer & Touch Draggable Track */}
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        className={`relative w-4 sm:w-5 h-36 sm:h-44 rounded-full bg-slate-950/90 border cursor-ns-resize touch-none flex items-center justify-center transition-colors ${
          isDragging ? 'border-[var(--accent)] ring-2 ring-[var(--accent-border)]' : 'border-slate-800 hover:border-slate-700'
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
            className="absolute bottom-1/2 left-0.5 right-0.5 rounded-t-full bg-gradient-to-t from-[var(--accent-surface)] to-[var(--accent)] transition-[height] pointer-events-none"
            style={{ height: `${fillHeightPercent}%`, ...animIndex(idx) }}
          />
        )}
        {isNegative && (
          <div
            data-anim="band-fill"
            className="absolute top-1/2 left-0.5 right-0.5 rounded-b-full bg-gradient-to-b from-pink-500/40 to-pink-500 transition-[height] pointer-events-none"
            style={{ height: `${fillHeightPercent}%`, ...animIndex(idx) }}
          />
        )}

        {/* Draggable Thumb Knob */}
        <div
          className={`absolute left-1/2 -translate-x-1/2 w-4 sm:w-5 h-4 sm:h-5 rounded-full border-2 transition-transform pointer-events-none shadow-md ${
            isDragging
              ? 'scale-125 bg-[var(--accent-strong)] border-white'
              : isPositive
              ? 'bg-[var(--accent)] border-[var(--accent-contrast)]'
              : isNegative
              ? 'bg-pink-500 border-[var(--accent-contrast)]'
              : 'bg-slate-300 border-slate-950'
          }`}
          style={{
            top: `${(1 - (gain + 12) / 24) * 100}%`,
            transform: 'translate(-50%, -50%)',
          }}
        />
      </div>

      {/* Granular Step Down Button */}
      <IconButton
        type="button"
        size="icon-xs"
        variant="ghost"
        aria-label={`Decrease ${freqLabel}Hz by 1dB`}
        tooltip={`Decrease ${freqLabel}Hz by 1dB`}
        onClick={() => onChange(idx, Math.max(-12, gain - 1))}
        disabled={gain <= -12}
        className="text-slate-400 hover:text-pink-400 disabled:opacity-20"
        icon={<Minus className="h-3 w-3" />}
      />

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

export function EqualizerView({ compact = false }: { compact?: boolean }) {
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

  const eqActions = (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={handleResetFlat}
        title="Reset all bands to 0 dB"
        leftIcon={<RotateCcw className="h-3.5 w-3.5 text-[var(--accent-strong)]" />}
      >
        <span>Reset Flat</span>
      </Button>

      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={handleInvertCurve}
        title="Invert EQ curve"
        leftIcon={<Zap className="h-3.5 w-3.5 text-pink-400" />}
      >
        <span className="hidden sm:inline">Invert</span>
      </Button>

      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={handleRandomizeCurve}
        title="Randomize EQ curve"
        leftIcon={<Dices className="h-3.5 w-3.5 text-purple-400" />}
      >
        <span className="hidden sm:inline">Random</span>
      </Button>

      <Button
        type="button"
        size="sm"
        variant={settings.equalizerEnabled ? 'accent' : 'secondary'}
        onClick={() => actions.toggleEqualizer(!settings.equalizerEnabled)}
      >
        {settings.equalizerEnabled ? 'EQ ENABLED' : 'EQ BYPASS'}
      </Button>
    </div>
  );

  return (
    <PageShell bottomClearance={!compact} className="space-y-5 max-w-full min-w-0 overflow-hidden">
      {compact ? (
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/70 p-3 sm:p-4 space-y-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-surface)] border border-[var(--accent-border)] text-[var(--accent-strong)]">
              <Sliders className="h-4 w-4" aria-hidden="true" />
            </div>
            <Badge variant={isDspActive ? 'accent' : 'success'} dot>
              {isDspActive ? '10-Band DSP Active' : 'Hardware Bypass'}
            </Badge>
            <span className="text-xs text-slate-400">Flat EQ skips filter processing to save CPU.</span>
          </div>
          {eqActions}
        </section>
      ) : (
        <PageHeader
          icon={<Sliders className="h-5 w-5" />}
          title="Studio 10-Band Graphic Equalizer"
          badge={
            <Badge variant={isDspActive ? 'accent' : 'success'} dot>
              {isDspActive ? '10-Band DSP Active' : '0 IIR Operations (Hardware Direct)'}
            </Badge>
          }
          subtitle="Biquad IIR filter bank with dynamic zero-DSP hardware bypass when flat."
          actions={eqActions}
        />
      )}

      {/* Preset Selector Chips - Horizontal Scrolling Row */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Disc3 className="h-3.5 w-3.5 text-[var(--accent-strong)]" />
            EQ Presets
          </p>

          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            {!showSavePresetInput ? (
              <Button
                type="button"
                size="xs"
                variant="soft"
                onClick={() => setShowSavePresetInput(true)}
                leftIcon={<Save className="h-3 w-3" />}
              >
                <span>Save Custom</span>
              </Button>
            ) : (
              <div className="flex items-center gap-1">
                <Input
                  type="text"
                  size="sm"
                  placeholder="Preset name..."
                  value={customPresetName}
                  onChange={(e) => setCustomPresetName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSaveCustomPreset()}
                  className="w-32"
                  autoFocus
                />
                <IconButton
                  type="button"
                  size="icon-xs"
                  variant="primary"
                  onClick={handleSaveCustomPreset}
                  aria-label="Save custom preset"
                  tooltip="Save custom preset"
                  icon={<Check className="h-3.5 w-3.5" />}
                />
                <IconButton
                  type="button"
                  size="icon-xs"
                  variant="secondary"
                  onClick={() => setShowSavePresetInput(false)}
                  aria-label="Cancel custom preset creation"
                  tooltip="Cancel"
                  icon={<span>✕</span>}
                />
              </div>
            )}
            <span className="min-w-0 max-w-[55vw] truncate text-[11px] text-slate-400 font-mono sm:max-w-none">
              Selected: <strong className="text-[var(--accent-strong)] uppercase">{settings.equalizerPreset}</strong>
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
                className={`group flex items-center gap-1 whitespace-nowrap shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors ${
                  isActive
                    ? 'bg-purple-600 text-white font-bold border-purple-500 shadow-md shadow-purple-500/20'
                    : 'bg-slate-950/80 border-purple-900/40 text-purple-300 hover:bg-purple-950/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() => actions.setEqualizerPreset(custom.id)}
                  className="focus-ring hit-44 flex items-center gap-1"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{custom.name}</span>
                </button>
                <IconButton
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label={`Delete custom preset ${custom.name}`}
                  tooltip="Delete custom preset"
                  onClick={(e) => {
                    e.stopPropagation();
                    actions.deleteCustomEqPreset(custom.id);
                  }}
                  className="opacity-60 group-hover:opacity-100 hover:text-red-400"
                  icon={<Trash2 className="h-3 w-3" />}
                />
              </div>
            );
          })}

          {/* Standard Studio Presets */}
          {DEFAULT_EQ_PRESETS.map((preset) => {
            const isActive = settings.equalizerPreset === preset.id;
            return (
              <Button
                type="button"
                key={preset.id}
                size="sm"
                variant={isActive ? 'primary' : 'secondary'}
                onClick={() => actions.setEqualizerPreset(preset.id)}
              >
                {preset.name}
              </Button>
            );
          })}
        </div>
      </div>

      {/* Real-Time Bézier Frequency Curve Graph & 10-Band Sliders Grid */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider">
          <span className="flex items-center gap-1.5 text-slate-200">
            <Sparkles className="h-4 w-4 text-[var(--accent-strong)]" />
            Frequency Response Curve
          </span>
          <span className="text-[var(--accent-strong)] font-mono text-[11px]">+12 dB / -12 dB Range</span>
        </div>

        {/* Real-time Visual Curve SVG with Bézier Spline */}
        <div data-anim="curve" className="relative rounded-xl bg-slate-950/90 p-2 sm:p-3 border border-slate-800/80 overflow-hidden shadow-inner">
          <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-20 sm:h-24 overflow-visible">
            <defs>
              <linearGradient id="eqSmoothGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent, #f97316)" stopOpacity="0.45" />
                <stop offset="60%" stopColor="#f43f5e" stopOpacity="0.15" />
                <stop offset="100%" stopColor="var(--accent, #f97316)" stopOpacity="0.0" />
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
              <stop offset="0%" stopColor="var(--accent, #f97316)" />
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
                stroke="var(--accent, #f97316)"
                strokeWidth="2.5"
                className="transition-transform hover:scale-150"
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
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Analog-modeled Sub-Bass Boost */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-[var(--accent-strong)]" />
              <h3 className="text-sm font-bold text-white">Sub-Bass Punch</h3>
            </div>
            <span className="font-mono text-xs font-bold text-[var(--accent-strong)]">
              +{bassBoostVal} dB
            </span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Analog low-shelf boost at 80Hz for deep sub-bass impact without mid-frequency distortion.
          </p>
          <div className="space-y-1">
            <Slider
              aria-label="Sub-Bass Punch dB"
              min={0}
              max={12}
              step={1}
              value={bassBoostVal}
              tone="accent"
              onChange={(val) => actions.setBassBoost(val)}
            />
            <div className="flex justify-between text-2xs font-mono text-slate-500 tabular-nums">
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
            <Switch
              aria-label="Toggle Loudness Normalization"
              checked={settings.volumeNormalization}
              tone="emerald"
              onCheckedChange={(checked) => actions.toggleVolumeNormalization(checked)}
            />
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Maintains steady track output at broadcast target (-14 LUFS) to prevent sudden loudness jumps.
          </p>
          <div className="rounded-xl bg-slate-950/80 p-2 text-center text-xs font-mono text-emerald-400 font-bold border border-emerald-950 tabular-nums">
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
            <Switch
              aria-label="Toggle Karaoke Vocal Canceller"
              checked={settings.karaokeVocalSuppressor}
              tone="pink"
              onCheckedChange={(checked) => actions.toggleKaraoke(checked)}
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
    </PageShell>
  );
}
