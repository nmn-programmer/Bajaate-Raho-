'use client';

/*
 * Render the Playback Tab interface in the settings area.
 * Show this component’s content and handle its user actions.
 * Used by `components/settings/index.ts`; imports `lib/store/playerStore.ts`, `components/ui/index.ts`.
 */

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Switch, Slider, SettingRow, SegmentedControl, Button } from '@/components/ui';
import {
  PlayCircle,
  Moon,
  Radio,
  Sliders,
  RotateCcw,
  Volume2,
  Clock,
  Sparkles,
  Waves,
  Smartphone,
} from 'lucide-react';

interface PlaybackTabProps {
  remainingSleepSeconds: number | null;
}

function formatRemainingTime(secs: number): string {
  if (secs <= 0) return '0:00';
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function PlaybackTab({ remainingSleepSeconds }: PlaybackTabProps) {
  const [
    { audioSettings, customization, isEndlessRadioEnabled },
    actions,
  ] = usePlayerStore((s) => ({
    audioSettings: s.audioSettings,
    customization: s.customization,
    isEndlessRadioEnabled: s.isEndlessRadioEnabled,
  }));

  const crossfadeVal = audioSettings.crossfadeDuration ?? customization.crossfadeDuration ?? 0;
  const gapless = audioSettings.gaplessPlayback ?? true;
  const isEndless = isEndlessRadioEnabled ?? true;
  const scrubberStyle = customization.scrubberStyle ?? 'waveform';
  const restoreOnLaunch = customization.restoreTabScroll ?? true;
  const keepScreenAwake = customization.keepScreenAwake ?? false;
  const hapticFeedback = customization.hapticFeedback ?? true;

  return (
    <div className="space-y-5">
      {/* 1. Crossfade & Gapless Transition Card */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-surface)] text-[var(--accent-strong)]">
            <Sliders className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Track Transitions & Crossfade</h3>
            <p className="text-xs text-slate-400">Blend outgoing and incoming audio smoothly</p>
          </div>
        </div>

        <div className="space-y-4 pt-1">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-200">Crossfade Duration</span>
              <span className="text-xs font-mono font-bold text-[var(--accent-strong)]">
                {crossfadeVal === 0 ? 'Off (0s)' : `${crossfadeVal} seconds`}
              </span>
            </div>
            <Slider
              min={0}
              max={12}
              step={1}
              value={crossfadeVal}
              onChange={(val) => {
                actions.setAudioSettings({ crossfadeDuration: val });
                actions.setCustomization({ crossfadeDuration: val });
              }}
              aria-label="Crossfade Duration"
            />
            <div className="flex justify-between text-2xs text-slate-500 mt-1 font-mono">
              <span>0s (Off)</span>
              <span>4s</span>
              <span>8s</span>
              <span>12s</span>
            </div>
          </div>

          <SettingRow
            label="Gapless Playback"
            description="Pre-decode upcoming track headers for seamless uninterrupted album playback"
            control={
              <Switch
                checked={gapless}
                onCheckedChange={(checked) => actions.setAudioSettings({ gaplessPlayback: checked })}
                aria-label="Gapless Playback"
              />
            }
          />
        </div>
      </div>

      {/* 2. Sleep Timer Card */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400">
              <Moon className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Sleep Timer & Auto-Stop</h3>
              <p className="text-xs text-slate-400">Gradually fades out music when time expires</p>
            </div>
          </div>

          {remainingSleepSeconds !== null && (
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-purple-500/20 border border-purple-500/40 px-2.5 py-1 text-xs font-mono font-bold text-purple-300 animate-pulse">
                {formatRemainingTime(remainingSleepSeconds)} left
              </span>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => actions.setSleepTimer(null)}
                className="text-2xs text-slate-400 hover:text-white"
              >
                Cancel
              </Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
          {[
            { label: 'Off', secs: null },
            { label: '15m', secs: 15 * 60 },
            { label: '30m', secs: 30 * 60 },
            { label: '45m', secs: 45 * 60 },
            { label: '60m', secs: 60 * 60 },
            { label: 'End of Song', secs: -1 },
          ].map((opt) => {
            const isSelected =
              opt.secs === null
                ? audioSettings.sleepTimerDuration === null
                : opt.secs === -1
                ? audioSettings.sleepTimerDuration === -1
                : audioSettings.sleepTimerDuration === opt.secs;

            return (
              <button
                key={opt.label}
                type="button"
                onClick={() => actions.setSleepTimer(opt.secs)}
                className={`focus-ring hit-44 flex flex-col items-center justify-center rounded-xl py-2 px-1 text-xs font-semibold transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/50 shadow-sm'
                    : 'bg-slate-950/80 border border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Queue & Continuation Behavior */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
            <Radio className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Queue & Continuation</h3>
            <p className="text-xs text-slate-400">Configure playback behavior when songs finish</p>
          </div>
        </div>

        <div className="space-y-1 divide-y divide-slate-800/60 pt-1">
          <SettingRow
            label="Autoplay Similar Tracks (Endless Radio)"
            description="Automatically queues related music from your library when the active queue finishes"
            control={
              <Switch
                checked={isEndless}
                onCheckedChange={() => actions.toggleEndlessRadio()}
                aria-label="Autoplay Similar Tracks"
              />
            }
          />

          <SettingRow
            label="Remember Playback Position"
            description="Restores current track and timestamp when reopening the app"
            control={
              <Switch
                checked={restoreOnLaunch}
                onCheckedChange={(checked) => actions.setCustomization({ restoreTabScroll: checked })}
                aria-label="Remember Playback Position"
              />
            }
          />

          <SettingRow
            label="Auto-Fetch Synced Lyrics"
            description="Automatically searches for synchronized lyrics when a new song starts"
            control={
              <Switch
                checked={customization.autoFetchLyrics !== false}
                onCheckedChange={(checked) => actions.setCustomization({ autoFetchLyrics: checked })}
                aria-label="Auto-Fetch Synced Lyrics"
              />
            }
          />
        </div>
      </div>

      {/* 4. Player Scrubber Style */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Waves className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Player Progress Scrubber</h3>
            <p className="text-xs text-slate-400">Select interactive seek bar visual style</p>
          </div>
        </div>

        <div className="max-w-md pt-1">
          <SegmentedControl
            fullWidth
            value={scrubberStyle}
            onChange={(val) => actions.setCustomization({ scrubberStyle: val as any })}
            options={[
              { value: 'waveform', label: 'Audio Waveform', icon: <Waves className="h-3.5 w-3.5" /> },
              { value: 'linear', label: 'Classic Progress Line', icon: <PlayCircle className="h-3.5 w-3.5" /> },
            ]}
          />
        </div>
      </div>

      {/* 5. Device & Ergonomics */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <Smartphone className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Device & Ergonomics</h3>
            <p className="text-xs text-slate-400">Manage screen wake lock during playback and tactile control feedback</p>
          </div>
        </div>

        <div className="space-y-1 divide-y divide-slate-800/60 pt-1">
          <SettingRow
            label="Keep Screen Awake"
            description="Acquires Screen Wake Lock while actively playing music so lyrics and artwork stay visible"
            control={
              <Switch
                checked={keepScreenAwake}
                onCheckedChange={(checked) => actions.setCustomization({ keepScreenAwake: checked })}
                aria-label="Keep Screen Awake"
              />
            }
          />

          <SettingRow
            label="Tactile Haptic Vibrations"
            description="Subtle vibration feedback on supported devices when switching tracks or toggling controls"
            control={
              <Switch
                checked={hapticFeedback}
                onCheckedChange={(checked) => actions.setCustomization({ hapticFeedback: checked })}
                aria-label="Tactile Haptic Vibrations"
              />
            }
          />
        </div>
      </div>
    </div>
  );
}
