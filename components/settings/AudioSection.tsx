'use client';

import React, { useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { EqualizerView } from '@/components/workspace/EqualizerView';
import {
  Volume2,
  Sliders,
  Moon,
  Gauge,
  Activity,
  SlidersHorizontal,
  Sparkles,
  Radio,
} from 'lucide-react';

interface AudioSectionProps {
  remainingSleepSeconds: number | null;
}

function formatSeconds(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function AudioSection({ remainingSleepSeconds }: AudioSectionProps) {
  const [{ audioSettings, customization, isEndlessRadioEnabled }, actions] = usePlayerStore((s) => ({
    audioSettings: s.audioSettings,
    customization: s.customization,
    isEndlessRadioEnabled: s.isEndlessRadioEnabled,
  }));

  const [subTab, setSubTab] = useState<'dsp' | 'eq'>('dsp');

  return (
    <div className="space-y-4">
      {/* Subtab Toggle */}
      <div className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl p-1 w-fit">
        <button
          type="button"
          onClick={() => setSubTab('dsp')}
          aria-pressed={subTab === 'dsp'}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            subTab === 'dsp'
              ? 'bg-orange-500 text-white shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Volume2 className="h-3.5 w-3.5" />
          <span>Playback & ReplayGain DSP</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('eq')}
          aria-pressed={subTab === 'eq'}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            subTab === 'eq'
              ? 'bg-orange-500 text-white shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Sliders className="h-3.5 w-3.5" />
          <span>10-Band Graphic EQ</span>
        </button>
      </div>

      {subTab === 'dsp' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Sleep Timer & Auto-Stop Card */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
                  <Moon className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Sleep Timer / Auto-Stop</h3>
                  <p className="text-xs text-slate-400">Fades audio out smoothly when timer expires</p>
                </div>
              </div>

              {remainingSleepSeconds !== null && (
                <span className="rounded-full bg-orange-500/20 border border-orange-500/40 px-2.5 py-1 text-xs font-mono font-bold text-orange-400 animate-pulse">
                  {formatSeconds(remainingSleepSeconds)} left
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {[
                { label: 'Off', secs: null },
                { label: '15m', secs: 15 * 60 },
                { label: '30m', secs: 30 * 60 },
                { label: '45m', secs: 45 * 60 },
                { label: '1 Hour', secs: 60 * 60 },
                { label: 'End of Track', secs: -1 },
              ].map((opt) => {
                const isSelected =
                  opt.secs === null
                    ? audioSettings.sleepTimerDuration === null
                    : audioSettings.sleepTimerDuration === opt.secs;

                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => actions.setSleepTimer(opt.secs)}
                    className={`rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-orange-500 text-slate-950 shadow-md shadow-orange-500/20 font-black'
                        : 'bg-slate-950/80 border border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Playback Speed Control Card */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-pink-500/20 text-pink-400">
                  <Gauge className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Playback Speed</h3>
                  <p className="text-xs text-slate-400">Preserves natural pitch without chipmunk distortion</p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold text-pink-400">
                {audioSettings.playbackSpeed || 1.0}x
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {[0.75, 1.0, 1.25, 1.5, 2.0].map((speed) => {
                const isSelected = (audioSettings.playbackSpeed || 1.0) === speed;
                return (
                  <button
                    key={speed}
                    type="button"
                    onClick={() => actions.setPlaybackSpeed(speed)}
                    className={`rounded-xl py-2 text-xs font-bold transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-md'
                        : 'bg-slate-950/80 border border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {speed}x
                  </button>
                );
              })}
            </div>
          </div>

          {/* ReplayGain Normalization */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-orange-400" />
                <h3 className="text-sm font-bold text-white">ReplayGain Volume Normalization</h3>
              </div>
              <input
                type="checkbox"
                id="pref-volume-norm"
                checked={audioSettings.volumeNormalization}
                onChange={(e) => actions.toggleVolumeNormalization(e.target.checked)}
                className="cursor-pointer accent-orange-500 h-4 w-4"
              />
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Maintains steady listening volume at broadcast standard ({audioSettings.targetLUFS || -14.0} LUFS) across high-res lossless and standard files.
            </p>
            {audioSettings.volumeNormalization && (
              <div className="pt-2 border-t border-slate-800/60 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Target Loudness:</span>
                  <span className="font-mono font-bold text-orange-400">{audioSettings.targetLUFS || -14.0} LUFS</span>
                </div>
                <input
                  type="range"
                  min={-24}
                  max={-8}
                  step={0.5}
                  value={audioSettings.targetLUFS || -14.0}
                  onChange={(e) =>
                    actions.setAudioSettings({ targetLUFS: parseFloat(e.target.value) })
                  }
                  className="w-full cursor-pointer accent-orange-500"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                  <span>-24 LUFS (Dynamic)</span>
                  <span>-14 LUFS (Default)</span>
                  <span>-8 LUFS (Loud)</span>
                </div>
              </div>
            )}
          </div>

          {/* Audio Crossfade Duration */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-orange-400" />
                <h3 className="text-sm font-bold text-white">Audio Crossfade</h3>
              </div>
              <span className="text-xs font-mono font-bold text-orange-400">
                {customization.crossfadeDuration || 1.5}s
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Smooth DJ transition overlap time when switching between consecutive tracks.
            </p>
            <input
              type="range"
              min={0}
              max={10}
              step={0.5}
              value={customization.crossfadeDuration || 1.5}
              onChange={(e) => actions.setCustomization({ crossfadeDuration: parseFloat(e.target.value) })}
              className="w-full cursor-pointer accent-orange-500"
            />
          </div>

          {/* Smart Pre-buffering */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Smart Pre-buffering</h3>
              </div>
              <input
                type="checkbox"
                id="pref-gapless"
                checked={audioSettings.gaplessPlayback}
                onChange={(e) =>
                  actions.setAudioSettings({ gaplessPlayback: e.target.checked })
                }
                className="cursor-pointer accent-emerald-500 h-4 w-4"
              />
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Reduces latency during track transitions by pre-buffering upcoming audio data in the background.
            </p>
            {audioSettings.gaplessPlayback && (
              <div className="pt-2 border-t border-slate-800/60 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Lookahead Buffer:</span>
                  <span className="font-mono font-bold text-emerald-400">
                    {audioSettings.preBufferSeconds || 5}s
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={15}
                  step={1}
                  value={audioSettings.preBufferSeconds || 5}
                  onChange={(e) =>
                    actions.setAudioSettings({ preBufferSeconds: parseInt(e.target.value, 10) })
                  }
                  className="w-full cursor-pointer accent-emerald-500"
                />
              </div>
            )}
          </div>

          {/* Auto Lyrics Fetching */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">Auto-Fetch Synchronized Lyrics</h3>
              </div>
              <input
                type="checkbox"
                id="pref-auto-lyrics"
                checked={customization.autoFetchLyrics}
                onChange={(e) => actions.setCustomization({ autoFetchLyrics: e.target.checked })}
                className="cursor-pointer accent-amber-500 h-4 w-4"
              />
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Automatically fetches synchronized LRC lyrics from AI engine when starting playback.
            </p>
          </div>

          {/* Endless Radio Mode */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">Endless Radio Mode</h3>
              </div>
              <input
                type="checkbox"
                id="pref-endless-radio"
                checked={isEndlessRadioEnabled}
                onChange={(e) => actions.toggleEndlessRadio(e.target.checked)}
                className="cursor-pointer accent-amber-500 h-4 w-4"
              />
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Discovers and queues acoustically matching songs when the queue reaches the end.
            </p>
          </div>

          {/* Karaoke Vocal Canceller */}
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3 md:col-span-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-pink-400" />
                <h3 className="text-sm font-bold text-white">Karaoke Vocal Suppressor</h3>
              </div>
              <input
                type="checkbox"
                id="pref-karaoke"
                checked={audioSettings.karaokeVocalSuppressor}
                onChange={(e) => actions.toggleKaraoke(e.target.checked)}
                className="cursor-pointer accent-pink-500 h-4 w-4"
              />
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Real-time center-channel stereo phase cancellation to attenuate lead vocals for sing-along practice.
            </p>
          </div>
        </div>
      ) : (
        <EqualizerView />
      )}
    </div>
  );
}
