'use client';

import React from 'react';
import { Command } from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  keys: string[];
  description: string;
  category: 'Playback' | 'Navigation' | 'AI & Organization';
}

const SHORTCUTS: ShortcutItem[] = [
  { keys: ['Space'], description: 'Play / Pause audio playback', category: 'Playback' },
  { keys: ['Cmd / Ctrl', '→'], description: 'Skip to next track', category: 'Playback' },
  { keys: ['Cmd / Ctrl', '←'], description: 'Skip to previous track', category: 'Playback' },
  { keys: ['M'], description: 'Toggle mute audio', category: 'Playback' },
  { keys: ['F'], description: 'Expand player / Full-screen canvas', category: 'Playback' },
  { keys: ['P'], description: 'Toggle compact desktop mini-dock / PiP mode', category: 'Playback' },
  { keys: ['N'], description: 'Minimize player', category: 'Playback' },
  { keys: ['L'], description: 'Toggle synchronized lyrics panel', category: 'Playback' },
  { keys: ['K'], description: 'Switch Art & Karaoke tabs in full-screen player', category: 'Playback' },
  { keys: ['Z'], description: 'Toggle Background Saver Mode (pause UI loops, keep audio playing)', category: 'Playback' },
  { keys: ['['], description: 'Collapse / expand left navigation sidebar', category: 'Navigation' },
  { keys: [']'], description: 'Collapse / expand right side panel (queue & lyrics)', category: 'Navigation' },
  { keys: ['Cmd / Ctrl', 'K'], description: 'Focus quick search bar', category: 'Navigation' },
  { keys: ['1'], description: 'Navigate to Home & For You', category: 'Navigation' },
  { keys: ['2'], description: 'Navigate to Audio Library', category: 'Navigation' },
  { keys: ['3'], description: 'Navigate to Artists Catalog', category: 'Navigation' },
  { keys: ['4'], description: 'Navigate to Playlists', category: 'Navigation' },
  { keys: ['5'], description: 'Navigate to AI Magic & Vibes', category: 'Navigation' },
  { keys: ['6'], description: 'Navigate to Smart Identification', category: 'Navigation' },
  { keys: ['7'], description: 'Navigate to Remote Drives', category: 'Navigation' },
  { keys: ['8'], description: 'Navigate to Downloaded Songs', category: 'Navigation' },
  { keys: ['9'], description: 'Navigate to Settings & DSP', category: 'Navigation' },
  { keys: ['?'], description: 'Open keyboard shortcuts cheat-sheet', category: 'Navigation' },
  { keys: ['Esc'], description: 'Close active modal / minimize player', category: 'Navigation' },
  { keys: ['Cmd / Ctrl', 'I'], description: 'AI Track Fingerprint & Lyrics enrichment', category: 'AI & Organization' },
  { keys: ['Cmd / Ctrl', 'D'], description: 'Download active song to local storage', category: 'AI & Organization' },
];

export function KeyboardShortcutsModal({ isOpen, onClose }: KeyboardShortcutsModalProps) {
  const categories = ['Playback', 'Navigation', 'AI & Organization'] as const;

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Keyboard Shortcuts"
      showCloseButton={true}
      className="max-w-xl bg-slate-900 border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5 text-slate-200"
    >
      {/* Header */}
      <div className="flex items-center gap-2.5 pb-3 border-b border-slate-800 pr-8">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400 shrink-0">
          <Command className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-base font-bold text-white">Keyboard Shortcuts</h2>
          <p className="text-xs text-slate-400">Master Bajaate Raho with rapid desktop keybindings</p>
        </div>
      </div>

      {/* Shortcuts Grouped */}
      <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1 scrollbar-thin">
        {categories.map((category) => (
          <div key={category} className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-orange-400/90">
              {category}
            </h3>
            <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 divide-y divide-slate-800/50 overflow-hidden">
              {SHORTCUTS.filter((s) => s.category === category).map((shortcut) => (
                <div
                  key={`${category}-${shortcut.description}`}
                  className="flex items-center justify-between px-3.5 py-2.5 text-xs hover:bg-slate-900/40 transition-colors"
                >
                  <span className="text-slate-300 font-medium">{shortcut.description}</span>
                  <div className="flex items-center gap-1 shrink-0 ml-4">
                    {shortcut.keys.map((k) => (
                      <kbd
                        key={`${shortcut.description}-${k}`}
                        className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 font-mono text-2xs font-bold text-orange-200 shadow-sm min-w-[24px] text-center"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Footer info */}
      <div className="pt-2 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-800">
        <span>Press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">?</kbd> anywhere to open</span>
        <Button
          type="button"
          variant="accent"
          size="sm"
          onClick={onClose}
          className="px-4 text-xs font-bold"
        >
          Got it
        </Button>
      </div>
    </Dialog>
  );
}
