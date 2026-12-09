/*
 * Purpose: Route operating-system media buttons to playback actions.
 * Responsibilities: Keep play and pause commands explicit and safe to repeat.
 * Connections: Used by the Tauri event listener and tested without audio devices.
 */

/** Media actions sent by Windows, browsers, headsets, and other system controls. */
export type ExternalMediaAction = 'play' | 'pause' | 'toggle' | 'stop' | 'next' | 'prev';

/** Callbacks keep this module independent from the audio engine and app store. */
export interface ExternalMediaActionCallbacks {
  play: () => void;
  pause: () => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
}

/**
 * Run a system media action without changing an already-correct play state.
 * Returns false for unknown actions so new OS events cannot accidentally toggle playback.
 */
export function dispatchExternalMediaAction(
  action: unknown,
  callbacks: ExternalMediaActionCallbacks
): action is ExternalMediaAction {
  switch (action) {
    case 'play':
      callbacks.play();
      return true;
    case 'pause':
    case 'stop':
      callbacks.pause();
      return true;
    case 'toggle':
      callbacks.toggle();
      return true;
    case 'next':
      callbacks.next();
      return true;
    case 'prev':
      callbacks.prev();
      return true;
    default:
      return false;
  }
}
