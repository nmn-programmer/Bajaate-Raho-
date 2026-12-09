/*
 * Provide theme storage logic for audio playback and processing.
 * Keep this audio playback and processing behavior reusable across the app.
 * Uses `lib/audio/colorExtractor.ts`.
 */

import { DynamicThemeColors, applyThemeVariablesToDocument } from './colorExtractor';

export const THEME_STORAGE_KEY = 'bajaate_raho_saved_theme';

export const DEFAULT_THEME_COLORS: DynamicThemeColors = {
  primary: 'var(--accent, #f97316)',
  secondary: '#f43f5e',
  glow: 'rgba(249, 115, 22, 0.45)',
  glowIntense: 'rgba(249, 115, 22, 0.85)',
  bgGradient: 'radial-gradient(ellipse 80% 55% at 50% 10%, rgba(249, 115, 22, 0.36) 0%, rgba(244, 63, 94, 0.18) 45%, rgba(6, 9, 17, 0.96) 88%)',
  rgb: '249, 115, 22',
  secondaryRgb: '244, 63, 94',
  surface: 'rgba(249, 115, 22, 0.14)',
  surfaceActive: 'rgba(249, 115, 22, 0.28)',
  border: 'rgba(249, 115, 22, 0.32)',
  borderActive: 'rgba(249, 115, 22, 0.70)',
  scrollbarThumb: 'rgba(249, 115, 22, 0.45)',
  scrollbarThumbHover: 'var(--accent, #f97316)',
  scrollbarTrack: 'rgba(249, 115, 22, 0.05)',
  textOnAccent: '#ffffff',
};

/**
 * Persists active dynamic theme and atmosphere colors to localStorage
 */
export function saveThemeColors(colors: DynamicThemeColors): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(colors));
  } catch {
    // LocalStorage quota or access error in private browsing
  }
}

/**
 * Retrieves persisted theme colors or returns default if not present
 */
export function getSavedThemeColors(): DynamicThemeColors {
  if (typeof window === 'undefined') return DEFAULT_THEME_COLORS;
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_THEME_COLORS;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.primary && parsed.bgGradient) {
      return parsed as DynamicThemeColors;
    }
  } catch {
    // Ignore parse error and fallback
  }
  return DEFAULT_THEME_COLORS;
}

/**
 * Pre-hydration inline script to prevent theme flash on initial paint / restart
 */
export const INLINE_THEME_BOOTSTRAP_SCRIPT = `
(function() {
  try {
    var isTauri = Boolean(window.__TAURI__ || window.__TAURI_INTERNALS__ || window.location.protocol === 'tauri:' || window.location.protocol === 'asset:' || window.location.hostname === 'tauri.localhost');
    if (isTauri) {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(function(regs) {
          for (var i = 0; i < regs.length; i++) {
            regs[i].unregister();
          }
        }).catch(function() {});
      }
      if ('caches' in window) {
        caches.keys().then(function(names) {
          for (var j = 0; j < names.length; j++) {
            caches.delete(names[j]);
          }
        }).catch(function() {});
      }
    }
    var raw = localStorage.getItem('${THEME_STORAGE_KEY}');
    if (!raw) return;
    var c = JSON.parse(raw);
    if (!c || !c.primary) return;
    var r = document.documentElement.style;
    r.setProperty('--track-accent-color', c.primary);
    if (c.secondary) r.setProperty('--track-accent-secondary', c.secondary);
    if (c.glow) r.setProperty('--track-accent-glow', c.glow);
    if (c.glowIntense) r.setProperty('--track-accent-glow-intense', c.glowIntense);
    if (c.rgb) r.setProperty('--track-accent-rgb', c.rgb);
    if (c.secondaryRgb) r.setProperty('--track-secondary-rgb', c.secondaryRgb);
    if (c.surface) r.setProperty('--track-accent-surface', c.surface);
    if (c.surfaceActive) r.setProperty('--track-accent-surface-active', c.surfaceActive);
    if (c.border) r.setProperty('--track-accent-border', c.border);
    if (c.borderActive) r.setProperty('--track-accent-border-active', c.borderActive);
    if (c.bgGradient) {
      r.setProperty('--track-accent-bg', c.bgGradient);
      r.setProperty('--ambient-bg-gradient', c.bgGradient);
    }
    if (c.textOnAccent) r.setProperty('--track-accent-text', c.textOnAccent);
    if (c.scrollbarThumb) r.setProperty('--ambient-scrollbar-thumb', c.scrollbarThumb);
    if (c.scrollbarThumbHover) r.setProperty('--ambient-scrollbar-hover', c.scrollbarThumbHover);
    if (c.scrollbarTrack) r.setProperty('--ambient-scrollbar-track', c.scrollbarTrack);
    if (c.glow) r.setProperty('--ambient-glow', c.glow);
    if (c.border) r.setProperty('--ambient-border', c.border);
    if (c.surface) r.setProperty('--ambient-surface', c.surface);
  } catch (e) {}
})();
`;
