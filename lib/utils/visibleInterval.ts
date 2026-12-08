/**
 * Visibility & Background-Governor Aware Interval Utility
 *
 * Automatically pauses interval execution when document is hidden,
 * Tauri window is minimized, or user enters Background Mode ('Z'),
 * and executes once then resumes cadence when returning to foreground.
 */

import { isUiSuspended, subscribeBackgroundGovernor } from '@/lib/power/backgroundGovernor';

export function setVisibleInterval(callback: () => void, ms: number): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    const id = setInterval(callback, ms);
    return () => clearInterval(id);
  }

  let intervalId: ReturnType<typeof setInterval> | null = null;
  let isDisposed = false;
  const checkSuspended = () => isUiSuspended() || document.visibilityState === 'hidden';
  let wasSuspended = checkSuspended();

  const stop = () => {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  };

  const start = () => {
    if (intervalId !== null || isDisposed || checkSuspended()) return;
    intervalId = setInterval(() => {
      if (!isDisposed && !checkSuspended()) {
        callback();
      }
    }, ms);
  };

  const sync = () => {
    if (isDisposed) return;
    const suspended = checkSuspended();
    if (suspended) {
      stop();
    } else {
      if (wasSuspended) {
        callback();
      }
      start();
    }
    wasSuspended = suspended;
  };

  const unsubscribeGovernor = subscribeBackgroundGovernor(sync);
  document.addEventListener('visibilitychange', sync);
  if (!wasSuspended) {
    start();
  }

  return () => {
    isDisposed = true;
    stop();
    unsubscribeGovernor();
    document.removeEventListener('visibilitychange', sync);
  };
}
