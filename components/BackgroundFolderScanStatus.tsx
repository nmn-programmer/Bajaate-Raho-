'use client';

/*
 * Render the Background Folder Scan Status interface in the BackgroundFolderScanStatus.tsx area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/library/importProgress.ts`.
 */

import { useSyncExternalStore } from 'react';
import { CheckCircle2, FolderSync, HardDriveDownload, RefreshCw, X } from 'lucide-react';
import { getDisplayProgressPercent, importProgress } from '@/lib/library/importProgress';

export function BackgroundFolderScanStatus() {
  const status = useSyncExternalStore(
    importProgress.subscribe,
    importProgress.getSnapshot,
    importProgress.getServerSnapshot
  );

  if (status.phase === 'idle') return null;

  const percent = getDisplayProgressPercent(status);
  const details = [
    ...status.disconnected.map((name) => `${name}: unavailable; reconnect the drive or check access`),
    ...status.skipped.map((name) => `${name}: skipped`),
    ...status.failed.map((name) => `${name}: scan failed; try rescanning from Drives`),
  ];

  const isManual = status.source !== 'startup-sync';
  const heading = (() => {
    if (status.phase === 'complete') {
      if (status.willReload) return 'Import committed — refreshing app…';
      return isManual ? 'Import complete' : 'Library up to date';
    }
    if (status.phase === 'saving') {
      return 'Saving library changes…';
    }
    switch (status.source) {
      case 'manual-files':
        return 'Importing audio files';
      case 'rescan':
        return 'Rescanning linked folder';
      case 'startup-sync':
        return status.totalSteps > 1
          ? `Checking folders (${Math.min(status.completedSteps + 1, status.totalSteps)}/${status.totalSteps})`
          : 'Checking linked folder';
      case 'manual-folder':
      default:
        return 'Scanning music folder';
    }
  })();

  const subline = (() => {
    if (status.phase === 'complete') {
      const parts: string[] = [];
      if (status.addedCount > 0) parts.push(`+${status.addedCount} added`);
      if (status.updatedCount > 0) parts.push(`${status.updatedCount} updated`);
      if (status.removedCount > 0) parts.push(`${status.removedCount} removed`);
      if (parts.length > 0) {
        return `${status.folderName || 'Library'}: ${parts.join(' · ')}`;
      }
      if (status.source === 'startup-sync') {
        const summary = [
          `${status.synced.length} synced`,
          status.disconnected.length ? `${status.disconnected.length} unavailable` : '',
          status.skipped.length ? `${status.skipped.length} skipped` : '',
          status.failed.length ? `${status.failed.length} failed` : '',
        ].filter(Boolean);
        return summary.join(' · ') || 'All linked folders verified';
      }
      return status.folderName || 'Synchronized with disk';
    }
    if (status.phase === 'saving') {
      return status.fileName || status.folderName || 'Writing metadata to local vault';
    }
    if (status.source === 'manual-files' && status.total > 0) {
      return `${status.processed} / ${status.total} files${status.fileName ? ` · ${status.fileName}` : ''}`;
    }
    return `${status.folderName || 'Scanning'}${status.processed > 0 ? ` · ${status.processed} tracks` : ''}${status.fileName ? ` · ${status.fileName}` : ''}`;
  })();

  const Icon =
    status.phase === 'complete'
      ? CheckCircle2
      : status.source === 'startup-sync'
        ? FolderSync
        : HardDriveDownload;

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label="Library import and sync progress"
      className="pointer-events-auto w-full sm:w-96 overflow-hidden rounded-2xl border border-orange-500/40 bg-slate-900 p-3.5 text-slate-100 shadow-2xl"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-orange-500/30 bg-orange-500/15 text-orange-400">
          {status.phase === 'saving' ? (
            <RefreshCw aria-hidden="true" className="h-4 w-4 animate-spin" />
          ) : (
            <Icon
              aria-hidden="true"
              className={`h-4 w-4 ${status.phase === 'complete' ? 'text-emerald-400' : ''}`}
            />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs font-bold text-slate-100">{heading}</p>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="text-[11px] font-bold tabular-nums text-orange-400">
                {percent}%
              </span>
              {status.phase === 'complete' && !status.willReload && (
                <button
                  type="button"
                  onClick={() => importProgress.dismiss()}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors cursor-pointer"
                  aria-label="Dismiss folder scan status"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <p
            className="mt-0.5 truncate text-[11px] text-slate-400 tabular-nums"
            title={status.fileName || subline}
          >
            {subline}
          </p>

          {/* Compositor-only transform progress fill bar */}
          <div
            className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Import progress"
          >
            <div
              className={`h-full w-full origin-left rounded-full transition-transform duration-300 ease-out ${
                status.phase === 'complete'
                  ? 'bg-emerald-500'
                  : 'bg-gradient-to-r from-orange-500 to-amber-400'
              }`}
              style={{ transform: `scaleX(${Math.max(0, Math.min(1, percent / 100))})` }}
            />
          </div>

          {details.length > 0 && (
            <details className="mt-2 text-[11px] text-slate-400">
              <summary className="cursor-pointer font-medium hover:text-slate-200">
                Folder details ({details.length})
              </summary>
              <ul className="mt-1 space-y-1 pl-1">
                {details.map((detail, index) => (
                  <li key={`${index}-${detail}`} className="truncate" title={detail}>
                    {detail}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
    </aside>
  );
}
