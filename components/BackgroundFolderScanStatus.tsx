'use client';

import { useSyncExternalStore } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { backgroundFolderScanner } from '@/lib/library/backgroundFolderScan';

export function BackgroundFolderScanStatus() {
  const status = useSyncExternalStore(backgroundFolderScanner.subscribe, backgroundFolderScanner.getSnapshot, backgroundFolderScanner.getSnapshot);
  if (status.phase === 'idle') return null;
  const details = [
    ...status.disconnected.map((name) => `${name}: unavailable; reconnect the drive or check access`),
    ...status.skipped.map((name) => `${name}: skipped`),
    ...status.failed.map((name) => `${name}: scan failed; try rescanning from Drives`),
  ];
  return (
    <div className="relative z-10 shrink-0 border-b border-slate-800 bg-slate-900/80 px-4 py-2 text-xs text-slate-300">
      <div className="flex items-center gap-2">
        <RefreshCw aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 text-orange-400 ${status.phase === 'running' ? 'animate-spin' : ''}`} />
        <p role="status" className="min-w-0 flex-1 truncate">
          {status.phase === 'running'
            ? `Checking linked folders (${Math.min(status.completed + 1, status.total)}/${status.total}): ${status.folderName} · ${status.discovered} tracks found`
            : `Folder check complete: ${status.synced.length} synced${status.disconnected.length ? ` · ${status.disconnected.length} unavailable` : ''}${status.skipped.length ? ` · ${status.skipped.length} skipped` : ''}${status.failed.length ? ` · ${status.failed.length} failed` : ''}`}
        </p>
        {status.phase === 'complete' && <button type="button" onClick={backgroundFolderScanner.dismiss} className="rounded p-1 hover:bg-slate-800" aria-label="Dismiss folder scan status"><X className="h-3.5 w-3.5" /></button>}
      </div>
      {status.phase === 'running' && status.fileName && <p className="ml-5 truncate text-slate-500" title={status.fileName}>{status.fileName}</p>}
      {details.length > 0 && <details className="ml-5 mt-1 text-slate-400"><summary className="cursor-pointer">Folder details</summary><ul className="mt-1 space-y-1">{details.map((detail, index) => <li key={`${index}-${detail}`}>{detail}</li>)}</ul></details>}
    </div>
  );
}
