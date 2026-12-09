'use client';

/*
 * Show the internal UI and theme preview page.
 * Provide a focused place to inspect shared components and appearance settings.
 * Uses shared interface components and theme helpers without changing the main workspace.
 */

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { applyColorModePreference } from '@/lib/theme/colorMode';
import {
  Button,
  IconButton,
  Switch,
  Slider,
  Tooltip,
  Badge,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Input,
  SearchInput,
  SegmentedControl,
  EmptyState,
  Kbd,
  PageShell,
  PageHeader,
  Dialog,
  Sheet,
  uiTokens,
} from '@/components/ui';
import {
  Palette,
  Play,
  Heart,
  Sparkles,
  Sliders,
  Volume2,
  Trash2,
  Plus,
  Download,
  Music,
  ArrowLeft,
  Sun,
  Moon,
  Check,
  Layers,
  Zap,
} from 'lucide-react';

const THEME_PRESETS = [
  { id: 'orange_flame', label: 'Orange Flame', color: 'var(--accent, #f97316)' },
  { id: 'cyberpunk', label: 'Neon Cyberpunk', color: '#06b6d4' },
  { id: 'oled_black', label: 'OLED Black', color: '#f43f5e' },
  { id: 'sunset_gold', label: 'Sunset Gold', color: '#eab308' },
  { id: 'emerald_night', label: 'Emerald Night', color: '#10b981' },
  { id: 'adaptive_atmosphere', label: 'Adaptive Track', color: 'var(--track-accent-color)' },
] as const;

export default function DesignSystemGalleryPage() {
  const [activeTheme, setActiveTheme] = useState<string>('orange_flame');
  const [colorMode, setColorMode] = useState<'dark' | 'light' | 'adaptive'>('dark');

  // Interactive demo states
  const [switchAccent, setSwitchAccent] = useState(true);
  const [switchEmerald, setSwitchEmerald] = useState(true);
  const [switchAmber, setSwitchAmber] = useState(false);
  const [switchPink, setSwitchPink] = useState(true);

  const [sliderAccent, setSliderAccent] = useState(72);
  const [sliderEmerald, setSliderEmerald] = useState(45);
  const [sliderCrossfade, setSliderCrossfade] = useState(2.5);

  const [searchQuery, setSearchQuery] = useState('');
  const [textValue, setTextValue] = useState('A.R. Rahman — Dil Se Re');
  const [segmentTab, setSegmentTab] = useState<'all' | 'lossless' | 'offline'>('all');
  const [heartActive, setHeartActive] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-theme', activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    applyColorModePreference(colorMode);
  }, [colorMode]);

  return (
    <div className="h-dvh w-full overflow-y-auto scrollbar-spotify bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-10">
      <div className="mx-auto max-w-6xl">
        <PageShell>
          {/* Top Hero Header */}
          <PageHeader
            variant="hero"
            kicker={
              <>
                <Palette className="h-3.5 w-3.5" />
                <span>Design System & Component Primitives (P15)</span>
              </>
            }
            icon={<Layers className="h-5 w-5" />}
            title="Bajaate Raho! UI Gallery"
            badge={<Badge variant="accent" dot>v5.2 Tokens</Badge>}
            subtitle="Canonical token variables (--accent), accessible primitives, surface hierarchy, and responsive layout shells verified across 360px, 768px, and 1280px viewports."
            actions={
              <>
                <Link
                  href="/"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/80 hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:text-white transition-colors"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back to Player</span>
                </Link>
                <Button variant="primary" size="md" onClick={() => setIsDialogOpen(true)}>
                  Open Dialog Demo
                </Button>
                <Button variant="secondary" size="md" onClick={() => setIsSheetOpen(true)}>
                  Open Sheet Demo
                </Button>
              </>
            }
          />

          {/* 1. Theme & Accent Token Switcher */}
          <Card variant="panel" padding="md">
            <CardHeader>
              <div>
                <CardTitle>01. Theme Presets & Canonical --accent Variable</CardTitle>
                <CardDescription>
                  Live switching of data-theme and data-color-mode updating --accent, --accent-hover, and --color-orange-500.
                </CardDescription>
              </div>
              <SegmentedControl
                aria-label="Color Mode"
                size="sm"
                value={colorMode}
                onChange={setColorMode}
                options={[
                  { value: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
                  { value: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
                  { value: 'adaptive', label: 'Adaptive', icon: <Sparkles className="h-3.5 w-3.5" /> },
                ]}
              />
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {THEME_PRESETS.map((preset) => {
                  const selected = activeTheme === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setActiveTheme(preset.id)}
                      aria-pressed={selected}
                      className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-orange-500 bg-orange-500/15 text-white shadow-md'
                          : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span
                        className="h-5 w-5 rounded-lg shrink-0 border border-white/20"
                        style={{ backgroundColor: preset.color }}
                      />
                      <span className="text-xs font-bold truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex items-center gap-3">
                  <span className="h-8 w-8 rounded-lg shrink-0" style={{ backgroundColor: 'var(--accent)' }} />
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-white">--accent</span>
                    <span className="text-2xs font-mono text-slate-400">Primary Action</span>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex items-center gap-3">
                  <span className="h-8 w-8 rounded-lg shrink-0" style={{ backgroundColor: 'var(--accent-hover)' }} />
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-white">--accent-hover</span>
                    <span className="text-2xs font-mono text-slate-400">Hover State</span>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex items-center gap-3">
                  <span className="h-8 w-8 rounded-lg shrink-0" style={{ backgroundColor: 'var(--accent-secondary)' }} />
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-white">--accent-secondary</span>
                    <span className="text-2xs font-mono text-slate-400">Gradient Stop</span>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex items-center gap-3">
                  <span className="h-8 w-8 rounded-lg shrink-0 border border-orange-500/40" style={{ backgroundColor: 'var(--accent-surface)' }} />
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-white">--accent-surface</span>
                    <span className="text-2xs font-mono text-slate-400">Tinted Fill</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 2. Buttons & IconButtons */}
          <Card variant="panel" padding="md">
            <CardHeader>
              <div>
                <CardTitle>02. Button & IconButton Primitives</CardTitle>
                <CardDescription>
                  Hardened variants, sizes, loading states, icon slots, and mandatory aria-label enforcement on IconButton.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <Button variant="primary" leftIcon={<Play className="h-3.5 w-3.5 fill-current" />}>
                  Primary
                </Button>
                <Button variant="accent" leftIcon={<Sparkles className="h-3.5 w-3.5" />}>
                  Accent Gradient
                </Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="subtle">Subtle</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="success" leftIcon={<Download className="h-3.5 w-3.5" />}>
                  Success
                </Button>
                <Button variant="purple" leftIcon={<Plus className="h-3.5 w-3.5" />}>
                  Purple
                </Button>
                <Button variant="danger" leftIcon={<Trash2 className="h-3.5 w-3.5" />}>
                  Danger
                </Button>
                <Button variant="dangerSolid">Danger Solid</Button>
                <Button variant="primary" isLoading>
                  Loading
                </Button>
                <Button variant="secondary" disabled>
                  Disabled
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-800/70">
                <Button size="xs" variant="secondary">Size XS</Button>
                <Button size="sm" variant="secondary">Size SM</Button>
                <Button size="md" variant="secondary">Size MD</Button>
                <Button size="lg" variant="primary">Size LG</Button>
                <Button size="xl" variant="accent">Size XL</Button>

                <Tooltip content="Favorite Track (Toggle Active)">
                  <IconButton
                    aria-label="Favorite track"
                    active={heartActive}
                    onClick={() => setHeartActive(!heartActive)}
                    icon={<Heart className={`h-4 w-4 ${heartActive ? 'fill-current' : ''}`} />}
                  />
                </Tooltip>
                <Tooltip content="Equalizer Settings">
                  <IconButton
                    aria-label="Equalizer settings"
                    variant="secondary"
                    icon={<Sliders className="h-4 w-4" />}
                  />
                </Tooltip>
                <Tooltip content="Quick Boost">
                  <IconButton
                    aria-label="Quick boost"
                    size="icon-lg"
                    variant="outline"
                    icon={<Zap className="h-5 w-5 text-orange-400" />}
                  />
                </Tooltip>
              </div>
            </CardContent>
          </Card>

          {/* 3. Switches & Sliders */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card variant="panel" padding="md">
              <CardHeader>
                <div>
                  <CardTitle>03. Switch Primitive</CardTitle>
                  <CardDescription>
                    Accessible role=&quot;switch&quot; with keyboard Space/Enter toggle, tone variants, and integrated labels.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <Switch
                  checked={switchAccent}
                  onCheckedChange={setSwitchAccent}
                  tone="accent"
                  label="ReplayGain Volume Normalization"
                  description="Maintains steady listening loudness at -14.0 LUFS"
                />
                <Switch
                  checked={switchEmerald}
                  onCheckedChange={setSwitchEmerald}
                  tone="emerald"
                  label="Smart Gapless Pre-buffering"
                  description="Pre-buffers upcoming tracks in background memory"
                />
                <Switch
                  checked={switchAmber}
                  onCheckedChange={setSwitchAmber}
                  tone="amber"
                  size="sm"
                  label="Endless Radio Mode (Compact SM)"
                  description="Auto-queues matching songs when queue ends"
                />
                <Switch
                  checked={switchPink}
                  onCheckedChange={setSwitchPink}
                  tone="pink"
                  label="Karaoke Center-Channel Suppressor"
                  description="Real-time stereo phase vocal attenuation"
                />
              </CardContent>
            </Card>

            <Card variant="panel" padding="md">
              <CardHeader>
                <div>
                  <CardTitle>04. Slider Primitive</CardTitle>
                  <CardDescription>
                    Pointer-captured drag, Home/End/PageUp/PageDown/Arrow key support, and tabular numeral readouts.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white flex items-center gap-1.5">
                      <Volume2 className="h-3.5 w-3.5 text-orange-400" />
                      Master Output Gain
                    </span>
                    <span className="font-mono tabular-nums font-bold text-orange-400">{sliderAccent}%</span>
                  </div>
                  <Slider
                    aria-label="Master Output Gain"
                    value={sliderAccent}
                    min={0}
                    max={100}
                    step={1}
                    tone="accent"
                    onChange={setSliderAccent}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">Lookahead Buffer Window</span>
                    <span className="font-mono tabular-nums font-bold text-emerald-400">{sliderEmerald}s</span>
                  </div>
                  <Slider
                    aria-label="Lookahead Buffer Window"
                    value={sliderEmerald}
                    min={2}
                    max={60}
                    step={1}
                    tone="emerald"
                    onChange={setSliderEmerald}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">DJ Crossfade Overlap (0.5s step)</span>
                    <span className="font-mono tabular-nums font-bold text-pink-400">{sliderCrossfade.toFixed(1)}s</span>
                  </div>
                  <Slider
                    aria-label="DJ Crossfade Overlap"
                    value={sliderCrossfade}
                    min={0}
                    max={10}
                    step={0.5}
                    tone="pink"
                    onChange={setSliderCrossfade}
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* 4. Inputs, SegmentedControl, Badges & Kbd */}
          <Card variant="panel" padding="md">
            <CardHeader>
              <div>
                <CardTitle>05. Inputs, SegmentedControl, Badges & Kbd</CardTitle>
                <CardDescription>
                  Unified form inputs, arrow-navigable segmented controls, semantic status badges, and shortcut keycaps.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300 block">SearchInput (with Clear Action)</label>
                  <SearchInput
                    value={searchQuery}
                    onChange={(valOrEvent) => setSearchQuery(typeof valOrEvent === 'string' ? valOrEvent : valOrEvent.target.value)}
                    placeholder="Filter tracks, artists, or albums..."
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300 block">Standard Input (with Icon)</label>
                  <Input
                    value={textValue}
                    onChange={(e) => setTextValue(e.target.value)}
                    leftIcon={<Music className="h-3.5 w-3.5" />}
                    placeholder="Track title..."
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-800/70">
                <SegmentedControl
                  aria-label="Library Filter Demo"
                  value={segmentTab}
                  onChange={setSegmentTab}
                  options={[
                    { value: 'all', label: 'All Tracks', badge: 248 },
                    { value: 'lossless', label: 'Hi-Res FLAC', badge: 92 },
                    { value: 'offline', label: 'Offline Vault', badge: 34 },
                  ]}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="default">Default</Badge>
                  <Badge variant="accent" dot>Active DSP</Badge>
                  <Badge variant="success" dot>Verified</Badge>
                  <Badge variant="warning">Rate Limited</Badge>
                  <Badge variant="danger">Offline</Badge>
                  <Badge variant="purple">AI Curated</Badge>
                  <Kbd>⌘K</Kbd>
                  <Kbd>Space</Kbd>
                  <Kbd>Esc</Kbd>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 5. Typography & EmptyState */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card variant="panel" padding="md">
              <CardHeader>
                <div>
                  <CardTitle>06. Typographic Scale & Tabular Numerals</CardTitle>
                  <CardDescription>
                    Strict typographic hierarchy and tabular-nums alignment from uiTokens.typography.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className={uiTokens.typography.kicker}>Kicker · Acoustic Intelligence</div>
                <div className={uiTokens.typography.display}>Display Heading</div>
                <div className={uiTokens.typography.sectionHeader}>Section Header (16–18px Bold)</div>
                <div className={uiTokens.typography.cardTitle}>Card Title — Kun Faya Kun (Rockstar)</div>
                <div className={uiTokens.typography.body}>
                  Body prose copy rendered with relaxed line height and balanced measure for comfortable reading across desktop and mobile viewports.
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span>FLAC 24-bit</span>
                  <span aria-hidden="true">·</span>
                  <span className={uiTokens.typography.tabularNum}>1,411 kbps</span>
                  <span aria-hidden="true">·</span>
                  <span className={uiTokens.typography.tabularNum}>07:53</span>
                </div>
              </CardContent>
            </Card>

            <EmptyState
              icon={<Music className="h-6 w-6" />}
              title="No Offline Tracks Cached Yet"
              description="Pin your favorite songs or playlists to the Offline Audio Vault for zero-network playback anywhere."
              action={
                <Button variant="primary" size="sm" leftIcon={<Download className="h-3.5 w-3.5" />}>
                  Cache Sample Track
                </Button>
              }
              secondaryAction={
                <Button variant="secondary" size="sm">
                  Learn More
                </Button>
              }
            />
          </div>
        </PageShell>
      </div>

      {/* Interactive Dialog Demo */}
      <Dialog
        isOpen={isDialogOpen}
        onClose={() => setIsDialogOpen(false)}
        title="Unified Dialog Overlay (z-60)"
        description="Focus-trapped modal dialog with Escape key dismissal, backdrop blur, and reduced-motion support."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setIsDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Check className="h-3.5 w-3.5" />}
              onClick={() => setIsDialogOpen(false)}
            >
              Confirm Action
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-slate-300">
          <p>
            This dialog shares the canonical overlay contract with <code className="font-mono text-orange-400">Sheet</code>:
            portal rendering, focus trap restoration, Escape handling, and consistent backdrop elevation.
          </p>
        </div>
      </Dialog>

      {/* Interactive Sheet Demo */}
      <Sheet
        isOpen={isSheetOpen}
        onClose={() => setIsSheetOpen(false)}
        title="Unified Bottom / Modal Sheet"
        description="Swipe-down drag handle on mobile viewports, centered modal sheet on desktop."
      >
        <div className="space-y-4 py-2 text-xs text-slate-300">
          <p>
            Drag the top handle downward on mobile or press <Kbd>Esc</Kbd> to dismiss this sheet.
          </p>
          <div className="flex justify-end">
            <Button variant="primary" size="sm" onClick={() => setIsSheetOpen(false)}>
              Done
            </Button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
