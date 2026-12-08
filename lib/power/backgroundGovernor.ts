/**
 * Centralized Background & Power Governor
 *
 * Single source of truth for whether UI loops (rAF, intervals, background scans,
 * native position polling, artwork migration) should be suspended to save CPU & GPU
 * while keeping audio playback running uninterrupted.
 */

export interface BackgroundGovernorState {
  isDocHidden: boolean;
  isNativeMinimized: boolean;
  isWindowUnfocused: boolean;
  isExplicitBackgroundMode: boolean;
  lowPowerMode: boolean;
}

const state: BackgroundGovernorState = {
  isDocHidden: typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false,
  isNativeMinimized: false,
  isWindowUnfocused: false,
  isExplicitBackgroundMode: false,
  lowPowerMode: false,
};

type GovernorListener = (snapshot: BackgroundGovernorState) => void;
const listeners = new Set<GovernorListener>();

/**
 * True when all visual/UI loops, canvas rAFs, intervals, and background scans
 * must pause completely (audio continues playing).
 */
export function isUiSuspended(): boolean {
  return state.isDocHidden || state.isNativeMinimized || state.isExplicitBackgroundMode;
}

/**
 * True when UI loops are suspended OR low-power/unfocused throttling applies.
 */
export function shouldSavePower(): boolean {
  return isUiSuspended() || state.lowPowerMode || state.isWindowUnfocused;
}

export function getBackgroundGovernorState(): BackgroundGovernorState {
  return { ...state };
}

export function setBackgroundGovernorFlags(patch: Partial<BackgroundGovernorState>): void {
  let changed = false;
  (Object.keys(patch) as Array<keyof BackgroundGovernorState>).forEach((key) => {
    const val = patch[key];
    if (typeof val === 'boolean' && state[key] !== val) {
      state[key] = val;
      changed = true;
    }
  });
  if (!changed) return;

  const snapshot = getBackgroundGovernorState();
  listeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // Ignore listener errors so other subscribers continue receiving updates
    }
  });
}

export function subscribeBackgroundGovernor(listener: GovernorListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Yields and pauses long-running async background jobs (folder scans, cover migration)
 * for as long as the UI is suspended, resolving immediately once resumed or aborted.
 */
export function waitWhileUiSuspended(signal?: AbortSignal): Promise<void> {
  if (!isUiSuspended() || signal?.aborted) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let settled = false;
    let unsubscribe: (() => void) | null = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
      if (signal) {
        signal.removeEventListener('abort', finish);
      }
      resolve();
    };

    unsubscribe = subscribeBackgroundGovernor(() => {
      if (!isUiSuspended()) {
        finish();
      }
    });

    if (signal) {
      signal.addEventListener('abort', finish, { once: true });
    }

    // Re-check in case state flipped between initial check and subscription
    if (!isUiSuspended() || signal?.aborted) {
      finish();
    }
  });
}
