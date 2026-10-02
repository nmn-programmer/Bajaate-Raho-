/**
 * Dev-only Media Diagnostics & Pause/Playback Race Tracer (PB-03 & PB-05)
 * Enabled strictly when localStorage.getItem('br_trace') === '1'
 */

let isTracerInitialized = false;

export function isMediaTraceEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage?.getItem('br_trace') === '1';
  } catch {
    return false;
  }
}

export function logMediaTrace(event: string, details?: Record<string, unknown> | unknown) {
  if (!isMediaTraceEnabled()) return;
  console.log(`[MediaTrace ${new Date().toISOString()}] ${event}`, details !== undefined ? details : '');
}

export function initMediaTrace() {
  if (typeof window === 'undefined' || isTracerInitialized) return;
  if (!isMediaTraceEnabled()) return;
  isTracerInitialized = true;

  console.info('[MediaTrace] Initializing dev-only media & playback diagnostics tracer (br_trace=1)');

  // 1. Wrap HTMLMediaElement.prototype.pause to trace caller stack and context
  const originalPause = HTMLMediaElement.prototype.pause;
  HTMLMediaElement.prototype.pause = function (this: HTMLMediaElement) {
    if (isMediaTraceEnabled()) {
      console.trace('[MediaTrace: HTMLMediaElement.pause() invoked]', {
        activeElement: document.activeElement?.tagName,
        activeElementId: document.activeElement?.id,
        activeElementClass: document.activeElement?.className,
        hasFocus: document.hasFocus(),
        dialogOpen: Boolean(document.querySelector('[role="dialog"]')),
        currentTime: this.currentTime,
        paused: this.paused,
        ended: this.ended,
        readyState: this.readyState,
        networkState: this.networkState,
        src: this.src ? (this.src.length > 80 ? `${this.src.slice(0, 80)}...` : this.src) : '<empty>',
      });
    }
    return originalPause.apply(this);
  };

  // 2. Global window & document state events
  window.addEventListener('visibilitychange', () => {
    if (!isMediaTraceEnabled()) return;
    logMediaTrace('visibilitychange', {
      visibilityState: document.visibilityState,
      hidden: document.hidden,
      hasFocus: document.hasFocus(),
    });
  });

  window.addEventListener('focus', () => {
    if (!isMediaTraceEnabled()) return;
    logMediaTrace('window:focus', { activeElement: document.activeElement?.tagName });
  });

  window.addEventListener('blur', () => {
    if (!isMediaTraceEnabled()) return;
    logMediaTrace('window:blur', { activeElement: document.activeElement?.tagName });
  });

  window.addEventListener('desktop-window-state', ((e: CustomEvent) => {
    if (!isMediaTraceEnabled()) return;
    logMediaTrace('desktop-window-state', e.detail);
  }) as EventListener);
}

export function attachAudioElementTracer(audioEl: HTMLMediaElement) {
  if (typeof window === 'undefined') return;

  const events = ['pause', 'play', 'ended', 'emptied', 'stalled', 'error', 'waiting', 'playing', 'canplay', 'loadedmetadata'];
  events.forEach((evtName) => {
    audioEl.addEventListener(evtName, () => {
      if (!isMediaTraceEnabled()) return;
      logMediaTrace(`AudioEl:${evtName}`, {
        currentTime: audioEl.currentTime,
        duration: audioEl.duration,
        paused: audioEl.paused,
        readyState: audioEl.readyState,
        networkState: audioEl.networkState,
        errorCode: audioEl.error?.code,
        errorMessage: audioEl.error?.message,
        src: audioEl.src ? (audioEl.src.length > 60 ? `${audioEl.src.slice(0, 60)}...` : audioEl.src) : '<empty>',
      });
    });
  });
}
