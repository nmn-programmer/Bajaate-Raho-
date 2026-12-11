/*
 * Provide import progress logic for library.
 * Keep this library behavior reusable across the app.
 * Used by `components/BackgroundFolderScanStatus.tsx`, `lib/store/slices/librarySlice.ts`.
 */

export type ImportPhase = 'idle' | 'scanning' | 'saving' | 'complete';
export type ImportSource = 'manual-folder' | 'manual-files' | 'rescan' | 'startup-sync';

export interface ImportProgressSnapshot {
  phase: ImportPhase;
  source: ImportSource;
  folderName: string;
  fileName: string;
  processed: number;
  total: number;
  completedSteps: number;
  totalSteps: number;
  hasChanges: boolean;
  addedCount: number;
  updatedCount: number;
  removedCount: number;
  synced: string[];
  disconnected: string[];
  skipped: string[];
  failed: string[];
  willReload: boolean;
}

const INITIAL_SNAPSHOT: ImportProgressSnapshot = {
  phase: 'idle',
  source: 'manual-folder',
  folderName: '',
  fileName: '',
  processed: 0,
  total: 0,
  completedSteps: 0,
  totalSteps: 1,
  hasChanges: false,
  addedCount: 0,
  updatedCount: 0,
  removedCount: 0,
  synced: [],
  disconnected: [],
  skipped: [],
  failed: [],
  willReload: false,
};

let snapshot: ImportProgressSnapshot = INITIAL_SNAPSHOT;
const listeners = new Set<() => void>();
let autoDismissTimer: ReturnType<typeof setTimeout> | null = null;
let reloadTimer: ReturnType<typeof setTimeout> | null = null;

function clearTimers() {
  if (autoDismissTimer !== null) {
    clearTimeout(autoDismissTimer);
    autoDismissTimer = null;
  }
  if (reloadTimer !== null) {
    clearTimeout(reloadTimer);
    reloadTimer = null;
  }
}

function emit() {
  listeners.forEach((listener) => listener());
}

export function getDisplayProgressPercent(current: ImportProgressSnapshot = snapshot): number {
  if (current.phase === 'idle') return 0;
  if (current.phase === 'complete') return 100;
  if (current.phase === 'saving') return 97;

  let raw = 0;
  if (current.total > 0) {
    raw = (current.processed / current.total) * 86;
  } else if (current.totalSteps > 1) {
    const stepBase = (current.completedSteps / current.totalSteps) * 84;
    const withinStep = (1 - Math.exp(-current.processed / 45)) * (84 / current.totalSteps) * 0.92;
    raw = stepBase + withinStep;
  } else {
    raw = 86 * (1 - Math.exp(-current.processed / 55));
  }

  // Smooth optimistic +5% to +10% visual lead so users never see 0% stalls, capped strictly under 96% before save completes.
  const optimisticBoost = current.processed > 0 ? 8 : 6;
  return Math.min(95, Math.max(6, Math.round(raw + optimisticBoost)));
}

export const importProgress = {
  getSnapshot: (): ImportProgressSnapshot => snapshot,
  getServerSnapshot: (): ImportProgressSnapshot => INITIAL_SNAPSHOT,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  start(params: {
    source: ImportSource;
    folderName?: string;
    total?: number;
    totalSteps?: number;
  }) {
    clearTimers();
    snapshot = {
      ...INITIAL_SNAPSHOT,
      phase: 'scanning',
      source: params.source,
      folderName: params.folderName || '',
      total: params.total || 0,
      totalSteps: Math.max(1, params.totalSteps || 1),
    };
    emit();
  },

  update(partial: Partial<ImportProgressSnapshot>) {
    if (snapshot.phase === 'idle') return;
    snapshot = { ...snapshot, ...partial };
    emit();
  },

  dismiss() {
    clearTimers();
    snapshot = INITIAL_SNAPSHOT;
    emit();
  },

  async finishAndReload(options: {
    isManual: boolean;
    hasChanges: boolean;
    forceReload?: boolean;
    summary?: Partial<ImportProgressSnapshot>;
  }): Promise<void> {
    clearTimers();
    // All library mutations commit directly to IndexedDB and the live store;
    // avoid full-page reloads by default so playback and active workspace state stay intact.
    const shouldReload = Boolean(options.forceReload);

    snapshot = {
      ...snapshot,
      ...options.summary,
      phase: 'complete',
      hasChanges: options.hasChanges,
      willReload: shouldReload,
      fileName: '',
    };
    emit();

    if (!shouldReload) {
      autoDismissTimer = setTimeout(() => {
        if (snapshot.phase === 'complete' && !snapshot.willReload) {
          importProgress.dismiss();
        }
      }, 6500);
      return;
    }

    await new Promise<void>((resolve) => {
      reloadTimer = setTimeout(() => {
        reloadTimer = null;
        resolve();
        if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
          window.location.reload();
        }
      }, 450);
    });
  },
};
