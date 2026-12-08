import type { LocalFolderConfig } from '@/types/audio';

type FolderResult = 'synced' | 'disconnected' | 'busy';
export interface BackgroundFolderScanStatus {
  phase: 'idle' | 'running' | 'complete';
  folderName: string;
  fileName: string;
  discovered: number;
  completed: number;
  total: number;
  synced: string[];
  disconnected: string[];
  skipped: string[];
  failed: string[];
}
const idle: BackgroundFolderScanStatus = { phase: 'idle', folderName: '', fileName: '', discovered: 0, completed: 0, total: 0, synced: [], disconnected: [], skipped: [], failed: [] };

export interface BackgroundScanHooks {
  onStart?: (totalFolders: number, initial: BackgroundFolderScanStatus) => void;
  onUpdate?: (status: BackgroundFolderScanStatus) => void;
  onComplete?: (status: BackgroundFolderScanStatus) => void;
}

// One scheduler per loaded app, independent of React mounts/Strict Mode effects.
// Dependencies are injected so sequencing and reload guards can be tested without UI or disk access.
export function createBackgroundFolderScanner(options: {
  now?: () => number;
  schedule?: (run: () => void, delay: number) => unknown;
  waitIfSuspended?: () => Promise<void> | void;
} = {}) {
  let started = false;
  let status = idle;
  const listeners = new Set<() => void>();
  let activeHooks: BackgroundScanHooks | undefined;
  const publish = (patch: Partial<BackgroundFolderScanStatus>) => {
    status = { ...status, ...patch };
    listeners.forEach((listener) => listener());
    activeHooks?.onUpdate?.(status);
  };
  return {
    getSnapshot: () => status,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    dismiss: () => { if (status.phase === 'complete') publish({ phase: 'idle' }); },
    start(
      getFolders: () => LocalFolderConfig[],
      scan: (id: string, onProgress: (count: number, name: string) => void) => Promise<FolderResult>,
      waitIfSuspended?: () => Promise<void> | void,
      hooks?: BackgroundScanHooks
    ) {
      if (started) return;
      started = true;
      activeHooks = hooks;
      const checkPause = waitIfSuspended || options.waitIfSuspended;
      (options.schedule || setTimeout)(() => {
        void (async () => {
          const folders = [...getFolders()];
          if (!folders.length) return;
          const enabled = folders.filter((folder) => folder.autoRescan !== false);
          const synced: string[] = [], disconnected: string[] = [], failed: string[] = [];
          const skipped = folders.filter((folder) => folder.autoRescan === false).map((folder) => `${folder.name} (automatic scan off)`);
          status = { ...idle, phase: 'running', total: enabled.length, skipped: [...skipped] };
          listeners.forEach((listener) => listener());
          activeHooks?.onStart?.(enabled.length, status);
          for (const [index, folder] of enabled.entries()) {
            const pausePromise = checkPause?.();
            if (pausePromise) await pausePromise;
            const current = getFolders().find((entry) => entry.id === folder.id);
            if (!current || current.autoRescan === false) {
              skipped.push(`${folder.name} (removed or disabled)`);
              publish({ completed: index + 1, skipped: [...skipped] });
              continue;
            }
            publish({ folderName: current.name, fileName: '', discovered: 0 });
            let active = true;
            let lastProgress = -Infinity;
            try {
              const result = await scan(current.id, (count, name) => {
                if (!active) return;
                const now = (options.now || Date.now)();
                if (now - lastProgress < 250) return;
                lastProgress = now;
                publish({ discovered: count, fileName: name });
              });
              if (result === 'synced') synced.push(current.name);
              else if (result === 'disconnected') disconnected.push(current.name);
              else skipped.push(`${current.name} (scan deferred)`);
            } catch {
              failed.push(current.name);
            } finally {
              active = false;
            }
            publish({ completed: index + 1, synced: [...synced], disconnected: [...disconnected], skipped: [...skipped], failed: [...failed] });
          }
          publish({ phase: 'complete', folderName: '', fileName: '' });
          activeHooks?.onComplete?.(status);
        })();
      }, 5000);
    },
  };
}
export const backgroundFolderScanner = createBackgroundFolderScanner();
