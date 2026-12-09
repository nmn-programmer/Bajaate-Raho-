'use client';

/*
 * Provide keymap logic for shortcuts.
 * Keep this shortcuts behavior reusable across the app.
 * Used by `app/page.tsx`, `components/modals/KeyboardShortcutsModal.tsx`.
 */

export type ShortcutCategory = 'Playback' | 'Navigation' | 'Editing' | 'AI & Organization';

export type ShortcutId =
  | 'play_pause'
  | 'next_track'
  | 'prev_track'
  | 'seek_forward'
  | 'seek_backward'
  | 'volume_up'
  | 'volume_down'
  | 'toggle_mute'
  | 'toggle_fullscreen'
  | 'minimize_player'
  | 'toggle_pip'
  | 'toggle_lyrics'
  | 'toggle_karaoke'
  | 'toggle_queue'
  | 'toggle_track_info'
  | 'toggle_background'
  | 'toggle_left_sidebar'
  | 'toggle_right_panel'
  | 'command_search'
  | 'open_equalizer'
  | 'save_metadata'
  | 'ai_enrich'
  | 'download_offline'
  | 'edit_metadata'
  | 'open_shortcuts'
  | 'tab_1'
  | 'tab_2'
  | 'tab_3'
  | 'tab_4'
  | 'tab_5'
  | 'tab_6'
  | 'tab_7'
  | 'tab_8'
  | 'tab_9';

export interface ShortcutDefinition {
  id: ShortcutId;
  description: string;
  category: ShortcutCategory;
  defaultCombo: string;
  allowCustom?: boolean;
  tauriOnly?: boolean;
}

export const KEYBIND_STORAGE_KEY = 'bajaate_custom_keybinds_v1';
export const KEYMAP_UPDATED_EVENT = 'bajaate-keymap-updated';

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  { id: 'play_pause', description: 'Play / Pause audio playback', category: 'Playback', defaultCombo: 'Space', allowCustom: true },
  { id: 'next_track', description: 'Skip to next track', category: 'Playback', defaultCombo: 'Mod+ArrowRight', allowCustom: true },
  { id: 'prev_track', description: 'Skip to previous track', category: 'Playback', defaultCombo: 'Mod+ArrowLeft', allowCustom: true },
  { id: 'seek_forward', description: 'Seek forward 5 seconds', category: 'Playback', defaultCombo: 'ArrowRight', allowCustom: true },
  { id: 'seek_backward', description: 'Seek backward 5 seconds', category: 'Playback', defaultCombo: 'ArrowLeft', allowCustom: true },
  { id: 'volume_up', description: 'Increase volume (+5%)', category: 'Playback', defaultCombo: 'ArrowUp', allowCustom: true },
  { id: 'volume_down', description: 'Decrease volume (-5%)', category: 'Playback', defaultCombo: 'ArrowDown', allowCustom: true },
  { id: 'toggle_mute', description: 'Toggle mute audio', category: 'Playback', defaultCombo: 'M', allowCustom: true },
  { id: 'toggle_fullscreen', description: 'Expand player / Full-screen canvas', category: 'Playback', defaultCombo: 'F', allowCustom: true },
  { id: 'minimize_player', description: 'Minimize full-screen player', category: 'Playback', defaultCombo: 'N', allowCustom: true },
  { id: 'toggle_pip', description: 'Toggle compact desktop mini-dock / PiP mode', category: 'Playback', defaultCombo: 'P', allowCustom: true },
  { id: 'toggle_lyrics', description: 'Toggle synchronized lyrics panel', category: 'Playback', defaultCombo: 'L', allowCustom: true },
  { id: 'toggle_karaoke', description: 'Switch Art & Lyrics / Karaoke focus', category: 'Playback', defaultCombo: 'K', allowCustom: true },
  { id: 'toggle_queue', description: 'Toggle Up Next queue panel', category: 'Playback', defaultCombo: 'Q', allowCustom: true },
  { id: 'toggle_track_info', description: 'Toggle Track Info side panel', category: 'Playback', defaultCombo: 'T', allowCustom: true },
  { id: 'toggle_background', description: 'Toggle Background Mode (OLED Minimal)', category: 'Playback', defaultCombo: 'Z', allowCustom: true },
  { id: 'toggle_left_sidebar', description: 'Collapse / expand left navigation sidebar', category: 'Navigation', defaultCombo: '[', allowCustom: true },
  { id: 'toggle_right_panel', description: 'Collapse / expand right side panel', category: 'Navigation', defaultCombo: ']', allowCustom: true },
  { id: 'command_search', description: 'Open Spotlight Search & Command Palette', category: 'Navigation', defaultCombo: 'Mod+K', allowCustom: true },
  { id: 'open_equalizer', description: 'Open 10-Band Equalizer', category: 'Navigation', defaultCombo: 'G', allowCustom: true },
  { id: 'save_metadata', description: 'Save metadata changes in the editor', category: 'Editing', defaultCombo: 'Alt+S', allowCustom: true, tauriOnly: true },
  { id: 'open_shortcuts', description: 'Open Keyboard Shortcuts & Keybind Studio', category: 'Navigation', defaultCombo: '?', allowCustom: false },
  { id: 'tab_1', description: 'Navigate to Home', category: 'Navigation', defaultCombo: '1', allowCustom: true },
  { id: 'tab_2', description: 'Navigate to Audio Library', category: 'Navigation', defaultCombo: '2', allowCustom: true },
  { id: 'tab_3', description: 'Navigate to Artists Catalog', category: 'Navigation', defaultCombo: '3', allowCustom: true },
  { id: 'tab_4', description: 'Navigate to Playlists', category: 'Navigation', defaultCombo: '4', allowCustom: true },
  { id: 'tab_5', description: 'Navigate to AI Magic & Vibes', category: 'Navigation', defaultCombo: '5', allowCustom: true },
  { id: 'tab_6', description: 'Navigate to Smart Identification', category: 'Navigation', defaultCombo: '6', allowCustom: true },
  { id: 'tab_7', description: 'Navigate to Remote Drives', category: 'Navigation', defaultCombo: '7', allowCustom: true },
  { id: 'tab_8', description: 'Navigate to Downloaded Songs', category: 'Navigation', defaultCombo: '8', allowCustom: true },
  { id: 'tab_9', description: 'Navigate to Settings & DSP', category: 'Navigation', defaultCombo: '9', allowCustom: true },
  { id: 'ai_enrich', description: 'AI Track Fingerprint & Lyrics enrichment', category: 'AI & Organization', defaultCombo: 'Mod+I', allowCustom: true },
  { id: 'download_offline', description: 'Save active song to offline vault', category: 'AI & Organization', defaultCombo: 'Mod+D', allowCustom: true },
  { id: 'edit_metadata', description: 'Open Media Metadata Editor for active track', category: 'AI & Organization', defaultCombo: 'E', allowCustom: true },
];

export type KeybindOverrides = Partial<Record<ShortcutId, string>>;

export function readCustomKeybinds(): KeybindOverrides {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(KEYBIND_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as KeybindOverrides;
    }
  } catch {}
  return {};
}

export function getResolvedKeymap(): Record<ShortcutId, string> {
  const overrides = readCustomKeybinds();
  const map = {} as Record<ShortcutId, string>;
  for (const def of SHORTCUT_DEFINITIONS) {
    const custom = overrides[def.id];
    map[def.id] = def.allowCustom !== false && typeof custom === 'string' && custom.trim()
      ? custom.trim()
      : def.defaultCombo;
  }
  return map;
}

function writeOverrides(next: KeybindOverrides) {
  if (typeof window === 'undefined') return;
  try {
    if (Object.keys(next).length === 0) {
      localStorage.removeItem(KEYBIND_STORAGE_KEY);
    } else {
      localStorage.setItem(KEYBIND_STORAGE_KEY, JSON.stringify(next));
    }
    window.dispatchEvent(new CustomEvent(KEYMAP_UPDATED_EVENT));
  } catch {}
}

export function saveCustomKeybind(id: ShortcutId, combo: string) {
  const def = SHORTCUT_DEFINITIONS.find((d) => d.id === id);
  const current = readCustomKeybinds();
  if (def && combo === def.defaultCombo) {
    delete current[id];
  } else {
    current[id] = combo;
  }
  writeOverrides(current);
}

export function resetCustomKeybind(id: ShortcutId) {
  const current = readCustomKeybinds();
  if (id in current) {
    delete current[id];
    writeOverrides(current);
  }
}

export function resetAllKeybinds() {
  writeOverrides({});
}

export function findKeybindConflict(
  targetId: ShortcutId,
  combo: string,
  availableIds?: ReadonlySet<ShortcutId>
): ShortcutDefinition | null {
  const resolved = getResolvedKeymap();
  const normalizedTarget = combo.toLowerCase();
  for (const def of SHORTCUT_DEFINITIONS) {
    if (availableIds && !availableIds.has(def.id)) continue;
    if (def.id === targetId) continue;
    if ((resolved[def.id] || def.defaultCombo).toLowerCase() === normalizedTarget) {
      return def;
    }
  }
  return null;
}

const MODIFIER_ONLY_KEYS = new Set(['Control', 'Meta', 'Shift', 'Alt', 'OS']);

export function normalizeEventKey(e: KeyboardEvent): string | null {
  if (MODIFIER_ONLY_KEYS.has(e.key)) return null;
  if (e.code === 'Space' || e.key === ' ') return 'Space';
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    return e.key;
  }
  if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'Tab' || e.key === 'Backspace') {
    return e.key;
  }
  if (e.key.length === 1) {
    return e.key.toUpperCase();
  }
  return e.key;
}

export function eventToCombo(e: KeyboardEvent): string | null {
  const key = normalizeEventKey(e);
  if (!key) return null;

  const parts: string[] = [];
  if (e.metaKey || e.ctrlKey) parts.push('Mod');
  if (e.altKey) parts.push('Alt');
  // Preserve Shift only for modified chords or non-shifted punctuation
  if (e.shiftKey && (parts.length > 0 || /^[A-Z0-9]$/.test(key) || key.startsWith('Arrow') || key === 'Space')) {
    parts.push('Shift');
  }
  parts.push(key);
  return parts.join('+');
}

export function matchesShortcut(e: KeyboardEvent, combo: string): boolean {
  if (!combo) return false;
  if (combo === '?') {
    return e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey;
  }

  const tokens = combo.split('+').map((t) => t.trim());
  const wantMod = tokens.includes('Mod');
  const wantAlt = tokens.includes('Alt');
  const wantShift = tokens.includes('Shift');
  const mainKey = tokens[tokens.length - 1];

  const hasMod = e.metaKey || e.ctrlKey;
  if (wantMod !== hasMod) return false;
  if (wantAlt !== e.altKey) return false;

  // For punctuation keys like '[' or ']' or '?', ignore shiftKey mismatch unless Shift explicitly requested
  const isSinglePunctuation = mainKey.length === 1 && !/^[A-Z0-9]$/i.test(mainKey);
  if (!isSinglePunctuation || wantShift) {
    if (wantShift !== e.shiftKey) return false;
  }

  const normalized = normalizeEventKey(e);
  if (!normalized) return false;

  return normalized.toUpperCase() === mainKey.toUpperCase();
}

export function formatComboTokens(combo: string): string[] {
  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || '');
  return combo.split('+').map((token) => {
    switch (token) {
      case 'Mod':
        return isMac ? '⌘' : 'Ctrl';
      case 'ArrowRight':
        return '→';
      case 'ArrowLeft':
        return '←';
      case 'ArrowUp':
        return '↑';
      case 'ArrowDown':
        return '↓';
      default:
        return token;
    }
  });
}
