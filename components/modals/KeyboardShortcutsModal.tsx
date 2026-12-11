'use client';

/*
 * Render the Keyboard Shortcuts Modal interface in the dialogs area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `components/ui/Dialog.tsx`, `components/ui/Button.tsx`.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { Command, Search, RotateCcw, AlertTriangle, X } from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { isTauri } from '@/lib/native/desktopBridge';
import {
  SHORTCUT_DEFINITIONS,
  ShortcutCategory,
  ShortcutDefinition,
  ShortcutId,
  getResolvedKeymap,
  readCustomKeybinds,
  saveCustomKeybind,
  resetCustomKeybind,
  resetAllKeybinds,
  findKeybindConflict,
  eventToCombo,
  formatComboTokens,
  KEYMAP_UPDATED_EVENT,
} from '@/lib/shortcuts/keymap';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CATEGORIES: Array<'All' | ShortcutCategory> = [
  'All',
  'Playback',
  'Navigation',
  'Editing',
  'AI & Organization',
];

export function KeyboardShortcutsModal({ isOpen, onClose }: KeyboardShortcutsModalProps) {
  const isTauriApp = isTauri();
  const visibleCategories = isTauriApp ? CATEGORIES : CATEGORIES.filter((cat) => cat !== 'Editing');
  const availableShortcutIds = useMemo(
    () => new Set(
      SHORTCUT_DEFINITIONS
        .filter((def) => !def.tauriOnly || isTauriApp)
        .map((def) => def.id)
    ),
    [isTauriApp]
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'All' | ShortcutCategory>('All');
  const [keymap, setKeymap] = useState<Record<ShortcutId, string>>(() => getResolvedKeymap());
  const [customOverrides, setCustomOverrides] = useState<Partial<Record<ShortcutId, string>>>(() =>
    readCustomKeybinds()
  );
  const [recordingId, setRecordingId] = useState<ShortcutId | null>(null);
  const [pendingConflict, setPendingConflict] = useState<{
    targetId: ShortcutId;
    combo: string;
    conflictDef: ShortcutDefinition;
  } | null>(null);

  const syncFromStorage = () => {
    setKeymap(getResolvedKeymap());
    setCustomOverrides(readCustomKeybinds());
  };

  useEffect(() => {
    if (!isOpen) {
      const rafId = requestAnimationFrame(() => {
        setRecordingId(null);
        setPendingConflict(null);
      });
      return () => cancelAnimationFrame(rafId);
    }
    const rafId = requestAnimationFrame(syncFromStorage);
    window.addEventListener(KEYMAP_UPDATED_EVENT, syncFromStorage);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener(KEYMAP_UPDATED_EVENT, syncFromStorage);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !recordingId) return;

    const handleCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setRecordingId(null);
        setPendingConflict(null);
        return;
      }

      const combo = eventToCombo(e);
      if (!combo) return;

      const conflict = findKeybindConflict(recordingId, combo, availableShortcutIds);
      if (conflict) {
        setPendingConflict({ targetId: recordingId, combo, conflictDef: conflict });
        setRecordingId(null);
        return;
      }

      saveCustomKeybind(recordingId, combo);
      setRecordingId(null);
      setPendingConflict(null);
      syncFromStorage();
    };

    window.addEventListener('keydown', handleCapture, true);
    return () => {
      window.removeEventListener('keydown', handleCapture, true);
    };
  }, [isOpen, recordingId, availableShortcutIds]);

  const customCount = Object.keys(customOverrides).length;

  const filteredShortcuts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SHORTCUT_DEFINITIONS.filter((def) => {
      if (def.tauriOnly && !isTauriApp) return false;
      if (activeCategory !== 'All' && def.category !== activeCategory) return false;
      if (!q) return true;
      const combo = keymap[def.id] || def.defaultCombo;
      const displayTokens = formatComboTokens(combo).join(' ').toLowerCase();
      return (
        def.description.toLowerCase().includes(q) ||
        def.category.toLowerCase().includes(q) ||
        combo.toLowerCase().includes(q) ||
        displayTokens.includes(q)
      );
    });
  }, [searchQuery, activeCategory, keymap, isTauriApp]);

  const groupedCategories = useMemo(() => {
    const order: ShortcutCategory[] = ['Playback', 'Navigation', 'Editing', 'AI & Organization'];
    return order
      .map((cat) => ({
        category: cat,
        items: filteredShortcuts.filter((item) => item.category === cat),
      }))
      .filter((group) => group.items.length > 0);
  }, [filteredShortcuts]);

  const handleConfirmSwap = () => {
    if (!pendingConflict) return;
    const { targetId, combo, conflictDef } = pendingConflict;
    const previousTargetCombo = keymap[targetId];
    saveCustomKeybind(targetId, combo);
    if (conflictDef.allowCustom !== false && previousTargetCombo) {
      saveCustomKeybind(conflictDef.id, previousTargetCombo);
    }
    setPendingConflict(null);
    syncFromStorage();
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={() => {
        if (recordingId) {
          setRecordingId(null);
          return;
        }
        onClose();
      }}
      ariaLabel="Keyboard Shortcuts and Keybind Studio"
      showCloseButton={true}
      className="max-w-2xl bg-slate-900 border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 text-slate-200"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800 pr-8">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-surface)] border border-[var(--accent-border)] text-[var(--accent-strong)] shrink-0">
            <Command className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white truncate">Keyboard Shortcuts & Keybinds</h2>
            <p className="text-xs text-slate-400 truncate">
              Search commands or click any shortcut to customize
            </p>
          </div>
        </div>
        {customCount > 0 && (
          <span className="shrink-0 rounded-xl bg-[var(--accent-surface)] border border-[var(--accent-border)] px-2.5 py-1 text-2xs font-bold text-[var(--accent-strong)] tabular-nums">
            {customCount} Custom
          </span>
        )}
      </div>

      {/* Search & Category Filters */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search shortcuts by action or key (e.g. queue, lyrics, seek, Cmd)..."
            aria-label="Search keyboard shortcuts"
            className="w-full rounded-xl border border-slate-800 bg-slate-950/80 pl-9 pr-8 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[var(--accent-border)] transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear shortcut search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {visibleCategories.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`rounded-xl px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--accent-surface)] text-[var(--accent-strong)] border border-[var(--accent-border)]'
                    : 'bg-slate-950/60 text-slate-400 border border-slate-800/80 hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Conflict Prompt */}
      {pendingConflict && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="min-w-0">
              <span className="font-bold">{formatComboTokens(pendingConflict.combo).join(' + ')}</span> is already bound to{' '}
              <span className="font-semibold text-white">&ldquo;{pendingConflict.conflictDef.description}&rdquo;</span>.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleConfirmSwap}
              className="rounded-lg bg-amber-500/20 border border-amber-400/40 px-2.5 py-1 text-xs font-bold text-amber-100 hover:bg-amber-500/30 transition-colors cursor-pointer whitespace-nowrap"
            >
              {pendingConflict.conflictDef.allowCustom === false ? 'Override' : 'Swap Keys'}
            </button>
            <button
              type="button"
              onClick={() => setPendingConflict(null)}
              className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Shortcuts Grouped List */}
      <div className="space-y-4 max-h-[52vh] overflow-y-auto pr-1 scrollbar-spotify">
        {groupedCategories.length === 0 ? (
          <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-8 text-center text-xs text-slate-400">
            No shortcuts match &ldquo;{searchQuery}&rdquo;.
          </div>
        ) : (
          groupedCategories.map((group) => (
            <div key={group.category} className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--accent-strong)]">
                {group.category}
              </h3>
              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 divide-y divide-slate-800/50 overflow-hidden">
                {group.items.map((shortcut) => {
                  const combo = keymap[shortcut.id] || shortcut.defaultCombo;
                  const tokens = formatComboTokens(combo);
                  const isCustom = Boolean(customOverrides[shortcut.id]);
                  const isRecording = recordingId === shortcut.id;
                  const editable = shortcut.allowCustom !== false;

                  return (
                    <div
                      key={shortcut.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs hover:bg-slate-900/50 transition-colors"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="text-slate-200 font-medium truncate">
                          {shortcut.description}
                        </span>
                        {isCustom && (
                          <span className="shrink-0 rounded-md bg-[var(--accent-surface)] px-1.5 py-0.5 text-2xs font-bold text-[var(--accent-strong)]">
                            Edited
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => {
                              resetCustomKeybind(shortcut.id);
                              syncFromStorage();
                            }}
                            title={`Reset to default (${formatComboTokens(shortcut.defaultCombo).join(' + ')})`}
                            aria-label={`Reset shortcut for ${shortcut.description}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}

                        {editable ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPendingConflict(null);
                              setRecordingId(isRecording ? null : shortcut.id);
                            }}
                            aria-label={`Change shortcut for ${shortcut.description}`}
                            title={isRecording ? 'Press desired key combo or Esc to cancel' : 'Click to rebind shortcut'}
                            className={`flex items-center gap-1 rounded-xl px-2 py-1 border transition-colors cursor-pointer ${
                              isRecording
                                ? 'bg-[var(--accent-surface)] border-[var(--accent)] text-[var(--accent-strong)] font-bold'
                                : 'border-transparent hover:border-slate-700 hover:bg-slate-900'
                            }`}
                          >
                            {isRecording ? (
                              <span className="text-2xs font-bold px-1.5 py-0.5 whitespace-nowrap">
                                Press keys... (Esc)
                              </span>
                            ) : (
                              tokens.map((k, idx) => (
                                <kbd
                                  key={`${shortcut.id}-${k}-${idx}`}
                                  className="px-2 py-0.5 rounded-lg bg-slate-800 border border-slate-700 font-mono text-2xs font-bold text-[var(--accent-strong)] shadow-sm min-w-[26px] text-center"
                                >
                                  {k}
                                </kbd>
                              ))
                            )}
                          </button>
                        ) : (
                          <div className="flex items-center gap-1 px-2 py-1">
                            {tokens.map((k, idx) => (
                              <kbd
                                key={`${shortcut.id}-${k}-${idx}`}
                                className="px-2 py-0.5 rounded-lg bg-slate-800 border border-slate-700 font-mono text-2xs font-bold text-slate-300 shadow-sm min-w-[26px] text-center"
                              >
                                {k}
                              </kbd>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer info */}
      <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 border-t border-slate-800">
        <span>
          Press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 font-mono">?</kbd> anywhere to open
        </span>
        <div className="flex items-center gap-2">
          {customCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                resetAllKeybinds();
                setRecordingId(null);
                setPendingConflict(null);
                syncFromStorage();
              }}
              className="px-3 text-xs font-semibold text-slate-300"
            >
              Reset All Defaults
            </Button>
          )}
          <Button
            type="button"
            variant="accent"
            size="sm"
            onClick={onClose}
            className="px-4 text-xs font-bold"
          >
            Done
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
