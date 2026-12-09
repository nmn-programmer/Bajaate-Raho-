/*
 * Provide color mode logic for theme selection.
 * Keep this theme selection behavior reusable across the app.
 * Used by `app/dev/ui/page.tsx`, `lib/store/slices/playbackSlice.ts`.
 */

export type ColorModePreference = 'light' | 'dark' | 'adaptive';
type ResolvedColorMode = Exclude<ColorModePreference, 'adaptive'>;

const SYSTEM_LIGHT_QUERY = '(prefers-color-scheme: light)';

let activePreference: ColorModePreference = 'dark';
let systemPreferenceQuery: MediaQueryList | null = null;

function getResolvedColorMode(preference: ColorModePreference): ResolvedColorMode {
  if (preference !== 'adaptive') return preference;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'dark';
  return window.matchMedia(SYSTEM_LIGHT_QUERY).matches ? 'light' : 'dark';
}

function updateDocumentColorMode(): void {
  if (typeof document === 'undefined') return;

  const resolvedMode = getResolvedColorMode(activePreference);
  const root = document.documentElement;
  // CSS reads the resolved mode; the second attribute preserves the user's Adaptive choice.
  root.setAttribute('data-color-mode-preference', activePreference);
  root.setAttribute('data-color-mode', resolvedMode);
  root.classList.toggle('light', resolvedMode === 'light');
  root.classList.toggle('dark', resolvedMode === 'dark');
}

// Keep one small OS theme listener for the app, and remove it for fixed themes.
function handleSystemPreferenceChange(): void {
  if (activePreference === 'adaptive') updateDocumentColorMode();
}

function removeSystemPreferenceListener(): void {
  if (!systemPreferenceQuery) return;

  if (typeof systemPreferenceQuery.removeEventListener === 'function') {
    systemPreferenceQuery.removeEventListener('change', handleSystemPreferenceChange);
  } else {
    systemPreferenceQuery.removeListener(handleSystemPreferenceChange);
  }
  systemPreferenceQuery = null;
}

export function applyColorModePreference(preference: ColorModePreference): void {
  activePreference = preference;

  if (preference === 'adaptive' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    if (!systemPreferenceQuery) {
      systemPreferenceQuery = window.matchMedia(SYSTEM_LIGHT_QUERY);
      if (typeof systemPreferenceQuery.addEventListener === 'function') {
        systemPreferenceQuery.addEventListener('change', handleSystemPreferenceChange);
      } else {
        systemPreferenceQuery.addListener(handleSystemPreferenceChange);
      }
    }
  } else {
    removeSystemPreferenceListener();
  }

  updateDocumentColorMode();
}
