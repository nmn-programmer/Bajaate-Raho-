'use client';

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Switch, SettingRow, SegmentedControl } from '@/components/ui';
import {
  Sun,
  Moon,
  Sparkles,
  Palette,
  Eye,
  Sliders,
  Check,
  LayoutGrid,
  FileText,
} from 'lucide-react';

export function AppearanceTab() {
  const [{ customization }, actions] = usePlayerStore((s) => ({
    customization: s.customization,
  }));

  const currentColorMode = customization.colorMode === 'light' || customization.colorMode === 'adaptive'
    ? customization.colorMode
    : 'dark';

  const isCompact = customization.compactDensity ?? false;
  const enableAmbientGlow = customization.enableAmbientGlow !== false;
  const visualizerBars = customization.visualizerBars || 64;
  const visualizerFps = customization.visualizerFps ?? 30;
  const autoLyrics = customization.autoFetchLyrics !== false;

  const themes = [
    {
      id: 'adaptive_atmosphere',
      name: 'Dynamic Artwork Aura',
      color: 'linear-gradient(135deg, #f97316 0%, #ec4899 100%)',
      desc: 'Adapts color accents to currently playing album artwork',
    },
    {
      id: 'orange_flame',
      name: 'Sunset Amber',
      color: '#f97316',
      desc: 'Signature warm music energy',
    },
    {
      id: 'cyberpunk',
      name: 'Electric Cyan',
      color: '#06b6d4',
      desc: 'Vibrant modern high-contrast tone',
    },
    {
      id: 'emerald_night',
      name: 'Emerald Grove',
      color: '#10b981',
      desc: 'Soothing organic natural jade',
    },
    {
      id: 'sunset_gold',
      name: 'Golden Hour',
      color: '#eab308',
      desc: 'Warm acoustic sunshine tones',
    },
    {
      id: 'oled_black',
      name: 'Rose & Velvet',
      color: '#f43f5e',
      desc: 'Deep crimson on dark slate',
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1. Display Mode Card */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <Sun className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Display Color Mode</h3>
            <p className="text-xs text-slate-400">Select canvas brightness and contrast profile</p>
          </div>
        </div>

        <div className="max-w-md pt-1">
          <SegmentedControl
            fullWidth
            value={currentColorMode}
            onChange={(val) => actions.setCustomization({ colorMode: val as any })}
            options={[
              { value: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5 text-slate-300" /> },
              { value: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5 text-amber-400" /> },
              { value: 'adaptive', label: 'System Adaptive', icon: <Sparkles className="h-3.5 w-3.5 text-purple-400" /> },
            ]}
          />
        </div>
      </div>

      {/* 2. Color Accent Palette */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
            <Palette className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Accent Theme & Aura</h3>
            <p className="text-xs text-slate-400">Concentrated accent color for buttons, sliders, and active tabs</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
          {themes.map((th) => {
            const isSelected = (customization.theme || 'orange_flame') === th.id;
            return (
              <button
                key={th.id}
                type="button"
                onClick={() => actions.setCustomization({ theme: th.id as any })}
                className={`focus-ring hit-44 flex items-center gap-3.5 rounded-xl p-3 border transition-all text-left cursor-pointer ${
                  isSelected
                    ? 'border-orange-500/80 bg-orange-500/10 shadow-sm ring-1 ring-orange-500/40'
                    : 'border-slate-800 bg-slate-950/70 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <div
                  className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center shadow-inner"
                  style={{ background: th.color }}
                >
                  {isSelected && <Check className="w-4 h-4 text-white stroke-[3] drop-shadow-md" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">{th.name}</div>
                  <div className="text-2xs text-slate-400 truncate">{th.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Interface Density & Ambient Effects */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400">
            <LayoutGrid className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Layout Density & Visual Atmosphere</h3>
            <p className="text-xs text-slate-400">Control list row spacing and atmospheric background effects</p>
          </div>
        </div>

        <div className="space-y-4 pt-1 divide-y divide-slate-800/60">
          <SettingRow
            label="Layout Density"
            description="Comfortable provides spacious touch targets; Compact fits 30% more tracks per screen"
            control={
              <SegmentedControl
                value={isCompact ? 'compact' : 'comfortable'}
                onChange={(val) => actions.setCustomization({ compactDensity: val === 'compact' })}
                options={[
                  { value: 'comfortable', label: 'Comfortable' },
                  { value: 'compact', label: 'Compact' },
                ]}
              />
            }
          />

          <SettingRow
            label="Dynamic Ambient Glow"
            description="Emits a soft, immersive atmospheric glow derived from the current album cover"
            control={
              <Switch
                checked={enableAmbientGlow}
                onCheckedChange={(checked) => actions.setCustomization({ enableAmbientGlow: checked })}
                aria-label="Dynamic Ambient Glow"
              />
            }
          />

          <SettingRow
            label="Audio Visualizer Density"
            description="Number of frequency bins rendered in the bottom player visualizer"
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
            description="Controls canvas refresh rate. Lower FPS saves battery & GPU; automatically pauses when hidden or in Background Mode"
            control={
              <SegmentedControl
                value={String(visualizerFps)}
                onChange={(val) =>
                  actions.setCustomization({
                    visualizerFps: parseInt(val, 10) as 0 | 15 | 30 | 60 | -1,
                  })
                }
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

          <SettingRow
            label="Auto-Fetch Synced Lyrics"
            description="Automatically retrieves synced LRC lyrics when playing new songs"
            control={
              <Switch
                checked={autoLyrics}
                onCheckedChange={(checked) => actions.setCustomization({ autoFetchLyrics: checked })}
                aria-label="Auto-Fetch Synced Lyrics"
              />
            }
          />
        </div>
      </div>
    </div>
  );
}
