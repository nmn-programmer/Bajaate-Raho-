'use client';

import React from 'react';
import { X, Command } from 'lucide-react';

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
  { keys: ['N'], description: 'Minimize player', category: 'Playback' },
  { keys: ['L'], description: 'Toggle synchronized lyrics sheet', category: 'Playback' },
  { keys: ['Cmd / Ctrl', 'K'], description: 'Focus quick search bar', category: 'Navigation' },
  { keys: ['1 - 9'], description: 'Jump directly between workspace tabs', category: 'Navigation' },
  { keys: ['?'], description: 'Open keyboard shortcuts cheat-sheet', category: 'Navigation' },
  { keys: ['Esc'], description: 'Close active modal / minimize player', category: 'Navigation' },
  { keys: ['Cmd / Ctrl', 'I'], description: 'AI Track Fingerprint & Lyrics enrichment', category: 'AI & Organization' },
  { keys: ['Cmd / Ctrl', 'D'], description: 'Download active song to local storage', category: 'AI & Organization' },
];

export function KeyboardShortcutsModal({ isOpen, onClose }: KeyboardShortcutsModalProps) {
  if (!isOpen) return null;

  const categories = ['Playback', 'Navigation', 'AI & Organization'] as const;

  return (
    <div
      id="keyboard-shortcuts-modal"
      className="fixed inset-0 z-70 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5 animate-slideUp text-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400">
              <Command className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Keyboard Shortcuts</h2>
              <p className="text-xs text-slate-400">Master Bajaate Raho with rapid desktop keybindings</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full bg-slate-800 text-slate-400 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Shortcuts Grouped */}
        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1 scrollbar-thin">
          {categories.map((category) => (
            <div key={category} className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-orange-400/90">
                {category}
              </h3>
              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 divide-y divide-slate-800/50 overflow-hidden">
                {SHORTCUTS.filter((s) => s.category === category).map((shortcut, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between px-3.5 py-2.5 text-xs hover:bg-slate-900/40 transition-colors"
                  >
                    <span className="text-slate-300 font-medium">{shortcut.description}</span>
                    <div className="flex items-center gap-1 shrink-0 ml-4">
                      {shortcut.keys.map((k, ki) => (
                        <kbd
                          key={ki}
                          className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 font-mono text-[10px] font-bold text-orange-200 shadow-sm min-w-[24px] text-center"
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
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-slate-950 font-bold text-xs"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
