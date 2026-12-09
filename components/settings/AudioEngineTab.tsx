'use client';

/*
 * Render the Audio Engine Tab interface in the settings area.
 * Show this component’s content and handle its user actions.
 * Used by `components/settings/index.ts`; imports `lib/store/playerStore.ts`, `lib/audio/audioEngine.ts`.
 */

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { audioEngine, DEFAULT_EQ_PRESETS } from '@/lib/audio/audioEngine';
import { Switch, Slider, SettingRow, SegmentedControl, Select } from '@/components/ui';
import {
  Volume2,
  Sliders,
  Sparkles,
  Mic2,
  Gauge,
  Activity,
} from 'lucide-react';

interface AudioEngineTabProps {
  audioCtxDiagnostics: {
    state: string;
    sampleRate: number;
    baseLatency?: number;
    outputLatency?: number;
  };
}

export function AudioEngineTab({ audioCtxDiagnostics }: AudioEngineTabProps) {
  const [
    { audioSettings, customization },
    actions,
  ] = usePlayerStore((s) => ({
    audioSettings: s.audioSettings,
    customization: s.customization,
  }));

  const isNorm = audioSettings.volumeNormalization ?? false;
  const targetLUFS = audioSettings.targetLUFS ?? -14;
  const eqEnabled = audioSettings.equalizerEnabled ?? false;
  const currentPreset = audioSettings.equalizerPreset || 'flat';
  const eqGains = audioSettings.equalizerGains || new Array(10).fill(0);
  const bassBoost = audioSettings.bassBoostDb || 0;
  const isKaraoke = audioSettings.karaokeVocalSuppressor ?? false;
  const visualizerBars = customization.visualizerBars || 64;
  const visualizerFps = customization.visualizerFps ?? 30;

  const bandFrequencies = ['32Hz', '64Hz', '125Hz', '250Hz', '500Hz', '1kHz', '2kHz', '4kHz', '8kHz', '16kHz'];

  return (
    <div className="space-y-5">
      {/* Volume normalization and loudness processing */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-surface)] text-[var(--accent-strong)]">
            <Volume2 className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Loudness & Volume Normalization</h3>
            <p className="text-xs text-slate-400">Maintains consistent perceived loudness across varying songs</p>
          </div>
        </div>

        <div className="space-y-4 pt-1">
          <SettingRow
            label="Volume Normalization"
            description="Dynamically prevents quiet or overly loud tracks from shocking your ears (ReplayGain standard)"
            control={
              <Switch
                checked={isNorm}
                onCheckedChange={(checked) => actions.toggleVolumeNormalization(checked)}
                aria-label="Volume Normalization"
              />
            }
          />

          {isNorm && (
            <div className="rounded-xl bg-slate-950/70 p-4 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">Target Loudness</span>
                <span className="text-xs font-mono font-bold text-[var(--accent-strong)]">{targetLUFS} LUFS</span>
              </div>
              <Slider
                min={-23}
                max={-9}
                step={1}
                value={targetLUFS}
                onChange={(val) => actions.setAudioSettings({ targetLUFS: val })}
                aria-label="Target Loudness in LUFS"
              />
              <div className="flex justify-between text-2xs text-slate-500 font-mono">
                <span>-23 LUFS (Broadcasting)</span>
                <span>-14 LUFS (Streaming Standard)</span>
                <span>-9 LUFS (Club Loud)</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 10-band graphic equalizer */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pink-500/15 text-pink-400">
              <Sliders className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">10-Band Graphic Equalizer</h3>
              <p className="text-xs text-slate-400">Hardware-accurate Web Audio biquad filter bank</p>
            </div>
          </div>

          <Switch
            checked={eqEnabled}
            onCheckedChange={(checked) => actions.toggleEqualizer(checked)}
            aria-label="Toggle Equalizer"
          />
        </div>

        {eqEnabled && (
          <div className="space-y-5 pt-2">
            {/* Presets Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-400 mr-1">Presets:</span>
              {DEFAULT_EQ_PRESETS.map((p) => {
                const isActive = currentPreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => actions.setEqualizerPreset(p.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-pink-500 text-slate-950 font-bold shadow-sm'
                        : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>

            {/* Slider Bank */}
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 bg-slate-950/70 p-4 rounded-xl border border-slate-800/80">
              {bandFrequencies.map((freq, idx) => {
                const gain = eqGains[idx] ?? 0;
                return (
                  <div key={freq} className="flex flex-col items-center gap-2">
                    <span className="text-2xs font-mono text-slate-400">
                      {gain > 0 ? `+${gain}` : gain}dB
                    </span>
                    <div className="h-28 flex items-center justify-center">
                      <Slider
                        orientation="vertical"
                        size="sm"
                        tone="pink"
                        min={-12}
                        max={12}
                        step={1}
                        value={gain}
                        onChange={(val) => actions.setEqualizerBandGain(idx, val)}
                        aria-label={`${freq} Gain`}
                        aria-valuetext={`${gain > 0 ? `+${gain}` : gain} dB`}
                      />
                    </div>
                    <span className="text-2xs font-mono font-bold text-slate-300">{freq}</span>
                  </div>
                );
              })}
            </div>

            {/* Bass Boost Punch Slider */}
            <div className="rounded-xl bg-slate-950/70 p-4 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">Bass Punch / Low-Shelf Sub Boost</span>
                <span className="text-xs font-mono font-bold text-pink-400">+{bassBoost} dB</span>
              </div>
              <Slider
                min={0}
                max={12}
                step={1}
                value={bassBoost}
                onChange={(val) => actions.setBassBoost(val)}
                aria-label="Bass Boost Punch"
              />
            </div>
          </div>
        )}
      </div>

      {/* Karaoke vocal attenuation */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Mic2 className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Vocal Suppression (Karaoke Mode)</h3>
            <p className="text-xs text-slate-400">Real-time center channel stereo cancellation</p>
          </div>
        </div>

        <SettingRow
          label="Vocal Suppressor"
          description="Attenuates center-panned lead vocals to let you sing along over any track"
          control={
            <Switch
              checked={isKaraoke}
              onCheckedChange={(checked) => actions.toggleKaraoke(checked)}
              aria-label="Vocal Suppressor"
            />
          }
        />
      </div>

      {/* Visualizer load belongs with audio output settings because it trades detail for GPU work. */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
            <Activity className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Audio Visualizer</h3>
            <p className="text-xs text-slate-400">Adjust visual detail and refresh rate to control graphics work</p>
          </div>
        </div>

        <div className="space-y-4 pt-1 divide-y divide-slate-800/60">
          <SettingRow
            label="Visualizer Density"
            description="More bars show finer detail and use more graphics work"
            control={
              <SegmentedControl
                value={visualizerBars.toString()}
                onChange={(val) => actions.setCustomization({ visualizerBars: parseInt(val, 10) })}
                options={[
                  { value: '32', label: '32 Bars' },
                  { value: '64', label: '64 Bars' },
                  { value: '128', label: '128 Bars' },
                ]}
              />
            }
          />
          <SettingRow
            label="Visualizer Frame Rate"
            description="Lower frame rates reduce GPU work; the visualizer pauses when hidden or in Background Mode"
            control={
              <SegmentedControl
                value={String(visualizerFps)}
                onChange={(val) => actions.setCustomization({ visualizerFps: parseInt(val, 10) as 0 | 15 | 30 | 60 | -1 })}
                options={[
                  { value: '0', label: 'Off' },
                  { value: '15', label: '15 FPS' },
                  { value: '30', label: '30 FPS' },
                  { value: '60', label: '60 FPS' },
                  { value: '-1', label: 'Native' },
                ]}
              />
            }
          />
        </div>
      </div>

      {/* Live audio context diagnostics */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-4 flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
        <div className="flex items-center gap-2 text-slate-400">
          <Activity className="h-4 w-4 text-emerald-400" />
          <span>Web Audio State:</span>
          <span className="font-bold text-emerald-400 uppercase">{audioCtxDiagnostics.state}</span>
        </div>
        <div className="text-slate-400">
          Sample Rate: <span className="font-bold text-white">{audioCtxDiagnostics.sampleRate.toLocaleString()} Hz</span>
        </div>
        <div className="text-slate-400">
          Buffer Latency: <span className="font-bold text-white">{((audioCtxDiagnostics.baseLatency || 0.005) * 1000).toFixed(1)} ms</span>
        </div>
      </div>
    </div>
  );
}
