/*
 * Purpose: Check routing for operating-system play and pause buttons.
 * Responsibilities: Verify idempotent play/pause, toggle, navigation, and unknown events.
 * Connections: Exercises the pure helper used by browser and Tauri media controls.
 */

import assert from 'node:assert/strict';
import { dispatchExternalMediaAction } from '../lib/audio/mediaControlActions';

const received: string[] = [];
const callbacks = {
  play: () => received.push('play'),
  pause: () => received.push('pause'),
  toggle: () => received.push('toggle'),
  next: () => received.push('next'),
  prev: () => received.push('prev'),
};

for (const action of ['play', 'pause', 'toggle', 'stop', 'next', 'prev']) {
  assert.equal(dispatchExternalMediaAction(action, callbacks), true, `${action} is supported`);
}
assert.deepEqual(received, ['play', 'pause', 'toggle', 'pause', 'next', 'prev']);
assert.equal(dispatchExternalMediaAction('unexpected', callbacks), false);
assert.equal(received.length, 6, 'unknown OS events must never change playback');

console.log('System media button routing checks passed.');
