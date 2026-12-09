'use client';

/*
 * Show progress for batch identification and safe tag saving outside workspace tabs.
 * It subscribes to `lib/smart-id/backgroundBatchTasks.ts` so status survives tab unmounts.
 */

import { useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, CircleAlert, LoaderCircle, Save, Sparkles, X } from 'lucide-react';
import { backgroundBatchTasks } from '@/lib/smart-id/backgroundBatchTasks';
import { useMotionEnvironment } from '@/lib/motion/MotionEnvironment';

export function BackgroundTagTaskStatus() {
  const task = useSyncExternalStore(
    backgroundBatchTasks.subscribe,
    backgroundBatchTasks.getSnapshot,
    backgroundBatchTasks.getServerSnapshot
  );
  const { reducedMotion } = useMotionEnvironment();

  const isActive = task.phase === 'running' || task.phase === 'stopping';
  const isFinished = task.phase === 'completed' || task.phase === 'cancelled' || task.phase === 'failed';
  const percent = task.total > 0 ? Math.max(0, Math.min(100, (task.completed / task.total) * 100)) : 0;
  const isSave = task.kind === 'save';
  const Icon = task.phase === 'completed'
    ? CheckCircle2
    : task.phase === 'failed'
      ? CircleAlert
      : isSave
        ? Save
        : Sparkles;

  const heading = task.phase === 'stopping'
    ? 'Stopping batch safely…'
    : task.phase === 'completed'
      ? isSave ? 'Tag save finished' : 'Identification finished'
      : task.phase === 'cancelled'
        ? 'Batch stopped safely'
        : task.phase === 'failed'
          ? 'Batch could not finish'
          : isSave ? 'Saving unsaved tags' : 'Identifying selected tracks';

  const countLabel = isSave
    ? `${task.succeeded} saved or exported · ${task.failed} failed`
    : `${task.succeeded} identified · ${task.failed} need attention`;

  const transition = reducedMotion
    ? { duration: 0 }
    : { duration: 0.2, ease: 'easeOut' as const };

  return (
    <AnimatePresence initial={false}>
      {task.phase !== 'idle' && (
        <motion.aside
          key="background-tag-task-status"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
          transition={transition}
          role="status"
          aria-live="polite"
          aria-label={isSave ? 'Background tag save progress' : 'Background identification progress'}
          className="pointer-events-auto w-full sm:w-96 overflow-hidden rounded-2xl border border-orange-500/40 bg-slate-900 p-3.5 text-slate-100 shadow-2xl"
        >
          <div className="flex items-start gap-3">
            <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
              isSave
                ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                : 'border-orange-500/30 bg-orange-500/15 text-orange-400'
            }`}>
              {isActive ? (
                <LoaderCircle aria-hidden="true" className={`h-4 w-4 ${reducedMotion ? '' : 'animate-spin'}`} />
              ) : (
                <Icon aria-hidden="true" className={`h-4 w-4 ${task.phase === 'completed' ? 'text-emerald-400' : ''}`} />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-bold text-slate-100">{heading}</p>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[11px] font-bold tabular-nums text-orange-400">
                    {task.completed} / {task.total}
                  </span>
                  {isActive ? (
                    <button
                      type="button"
                      onClick={backgroundBatchTasks.cancel}
                      disabled={task.phase === 'stopping'}
                      className="rounded-lg border border-slate-700 px-2 py-1 text-[10px] font-semibold text-slate-300 transition-colors hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-200 disabled:cursor-wait disabled:opacity-60"
                      aria-label="Stop the background batch after the current safe operation"
                    >
                      {task.phase === 'stopping' ? 'Stopping…' : 'Stop'}
                    </button>
                  ) : isFinished ? (
                    <button
                      type="button"
                      onClick={backgroundBatchTasks.dismiss}
                      className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
                      aria-label="Dismiss batch status"
                    >
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              <p className="mt-0.5 truncate text-[11px] text-slate-400" title={task.currentTrackTitle || task.currentStep}>
                {task.currentTrackTitle || task.currentStep || countLabel}
              </p>
              <p className="mt-0.5 truncate text-[10px] capitalize text-slate-500" title={task.currentStep}>
                {task.currentStep}
              </p>

              <div
                className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
                role="progressbar"
                aria-valuenow={task.completed}
                aria-valuemin={0}
                aria-valuemax={task.total}
                aria-label={`${isSave ? 'Tag save' : 'Identification'} progress`}
              >
                <motion.div
                  className={`h-full w-full origin-left rounded-full ${isFinished && task.failed === 0 ? 'bg-emerald-500' : 'bg-gradient-to-r from-orange-500 to-amber-400'}`}
                  animate={{ scaleX: percent / 100 }}
                  transition={transition}
                />
              </div>

              <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                <span className="truncate">{countLabel}</span>
                {isSave && <span className="shrink-0">Originals preserved</span>}
              </div>
              {task.message && (
                <p className="mt-1 line-clamp-2 text-[10px] text-amber-300/90" title={task.message}>
                  {task.message}
                </p>
              )}
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
