'use client';

import React, { useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { EqualizerView } from '@/components/workspace/EqualizerView';
import { Switch, Slider, SettingRow, SegmentedControl, Button } from '@/components/ui';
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
      <SegmentedControl
        value={subTab}
        onChange={setSubTab}
        aria-label="Audio settings mode"
        options={[
          { value: 'dsp', label: 'Playback & ReplayGain DSP', icon: <Volume2 className="h-3.5 w-3.5" /> },
          { value: 'eq', label: '10-Band Graphic EQ', icon: <Sliders className="h-3.5 w-3.5" /> },
        ]}
      />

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
                  <Button
                    key={opt.label}
                    type="button"
                    size="sm"
                    variant={isSelected ? 'primary' : 'secondary'}
                    onClick={() => actions.setSleepTimer(opt.secs)}
                    className="w-full"
                  >
                    {opt.label}
                  </Button>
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

            <SegmentedControl
              aria-label="Playback Speed"
              fullWidth
              value={String(audioSettings.playbackSpeed || 1.0)}
              onChange={(val) => actions.setPlaybackSpeed(parseFloat(val))}
              options={[0.75, 1.0, 1.25, 1.5, 2.0].map((speed) => ({
                value: String(speed),
                label: `${speed}x`,
              }))}
            />
          </div>

          {/* ReplayGain Normalization */}
          <SettingRow
            icon={<Volume2 className="h-4 w-4 text-orange-400" />}
            title="ReplayGain Volume Normalization"
            description={`Maintains steady listening volume at broadcast standard (${audioSettings.targetLUFS || -14.0} LUFS) across high-res lossless and standard files.`}
            control={
              <Switch
                id="pref-volume-norm"
                aria-label="ReplayGain Volume Normalization"
                checked={audioSettings.volumeNormalization}
                onCheckedChange={(checked) => actions.toggleVolumeNormalization(checked)}
              />
            }
          >
            {audioSettings.volumeNormalization && (
              <div className="pt-2 border-t border-slate-800/60 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Target Loudness:</span>
                  <span className="font-mono font-bold text-orange-400">{audioSettings.targetLUFS || -14.0} LUFS</span>
                </div>
                <Slider
                  aria-label="Target Loudness LUFS"
                  min={-24}
                  max={-8}
                  step={0.5}
                  value={audioSettings.targetLUFS || -14.0}
                  onChange={(val) => actions.setAudioSettings({ targetLUFS: val })}
                />
                <div className="flex justify-between text-2xs text-slate-500 font-mono">
                  <span>-24 LUFS (Dynamic)</span>
                  <span>-14 LUFS (Default)</span>
                  <span>-8 LUFS (Loud)</span>
                </div>
              </div>
            )}
          </SettingRow>

          {/* Audio Crossfade Duration */}
          <SettingRow
            icon={<SlidersHorizontal className="h-4 w-4 text-orange-400" />}
            title="Audio Crossfade"
            description="Smooth DJ transition overlap time when switching between consecutive tracks."
            control={
              <span className="text-xs font-mono font-bold text-orange-400">
                {customization.crossfadeDuration || 1.5}s
              </span>
            }
          >
            <Slider
              aria-label="Audio Crossfade Duration"
              min={0}
              max={10}
              step={0.5}
              value={customization.crossfadeDuration || 1.5}
              onChange={(val) => actions.setCustomization({ crossfadeDuration: val })}
            />
          </SettingRow>

          {/* Smart local playback read-ahead */}
          <SettingRow
            icon={<Activity className="h-4 w-4 text-emerald-400" />}
            title="Smart Pre-buffering"
            description="Read ahead from local music files to help smooth brief storage delays during playback."
            control={
              <Switch
                id="pref-smart-prebuffer"
                aria-label="Smart Pre-buffering"
                tone="emerald"
                checked={audioSettings.smartPreBufferEnabled}
                onCheckedChange={(checked) =>
                  actions.setAudioSettings({ smartPreBufferEnabled: checked })
                }
              />
            }
          >
            {audioSettings.smartPreBufferEnabled && (
              <div className="pt-2 border-t border-slate-800/60 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Local file read-ahead:</span>
                  <span className="font-mono font-bold text-emerald-400">
                    {audioSettings.smartPreBufferSeconds}s
                  </span>
                </div>
                <Slider
                  aria-label="Smart pre-buffer duration in seconds"
                  tone="emerald"
                  min={3}
                  max={60}
                  step={1}
                  value={audioSettings.smartPreBufferSeconds}
                  onChange={(val) =>
                    actions.setAudioSettings({ smartPreBufferSeconds: Math.round(val) })
                  }
                />
                <p className="text-[11px] leading-relaxed text-slate-500">Applies to native local-file playback when a track starts. The read-ahead memory is capped automatically.</p>
              </div>
            )}
          </SettingRow>

          {/* Auto Lyrics Fetching */}
          <SettingRow
            icon={<Sparkles className="h-4 w-4 text-amber-400" />}
            title="Auto-Fetch Synchronized Lyrics"
            description="Automatically fetches synchronized LRC lyrics from AI engine when starting playback."
            control={
              <Switch
                id="pref-auto-lyrics"
                aria-label="Auto-Fetch Synchronized Lyrics"
                tone="amber"
                checked={customization.autoFetchLyrics}
                onCheckedChange={(checked) => actions.setCustomization({ autoFetchLyrics: checked })}
              />
            }
          />

          {/* Endless Radio Mode */}
          <SettingRow
            icon={<Radio className="h-4 w-4 text-amber-400" />}
            title="Endless Radio Mode"
            description="Discovers and queues acoustically matching songs when the queue reaches the end."
            control={
              <Switch
                id="pref-endless-radio"
                aria-label="Endless Radio Mode"
                tone="amber"
                checked={isEndlessRadioEnabled}
                onCheckedChange={(checked) => actions.toggleEndlessRadio(checked)}
              />
            }
          />

          {/* Karaoke Vocal Canceller */}
          <SettingRow
            className="md:col-span-2"
            icon={<Activity className="h-4 w-4 text-pink-400" />}
            title="Karaoke Vocal Suppressor"
            description="Real-time center-channel stereo phase cancellation to attenuate lead vocals for sing-along practice."
            control={
              <Switch
                id="pref-karaoke"
                aria-label="Karaoke Vocal Suppressor"
                tone="pink"
                checked={audioSettings.karaokeVocalSuppressor}
                onCheckedChange={(checked) => actions.toggleKaraoke(checked)}
              />
            }
          />
        </div>
      ) : (
        <EqualizerView />
      )}
    </div>
  );
}
