/**
 * Visibility-Aware Interval Utility (P14c)
 * 
 * Automatically pauses interval execution when document.hidden / tab is in background,
 * and immediately resumes when returning to foreground.
 * Eliminates unnecessary CPU timer wakeups and battery drain.
 */

export function setVisibleInterval(callback: () => void, ms: number): () => void {
  if (typeof window === 'undefined') {
    const id = setInterval(callback, ms);
    return () => clearInterval(id);
  }

  let intervalId: ReturnType<typeof setInterval> | null = null;
  let isDisposed = false;

  const start = () => {
    if (intervalId !== null || isDisposed) return;
    if (document.visibilityState !== 'hidden') {
      intervalId = setInterval(() => {
        if (document.visibilityState !== 'hidden' && !isDisposed) {
          callback();
        }
      }, ms);
    }
  };

  const stop = () => {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  };

  const handleVisibilityChange = () => {
    if (isDisposed) return;
    if (document.visibilityState === 'hidden') {
      stop();
    } else {
      // Execute immediately upon returning to foreground, then resume cadence
      callback();
      start();
    }
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  start();

  return () => {
    isDisposed = true;
    stop();
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}
