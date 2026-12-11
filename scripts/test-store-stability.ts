/*
 * Check store selector stability and local precache guards.
 * Ensures shallowEqual, store state array defaults, and Tauri local-track guards hold.
 * Run with `npm run test:store` as part of `npm run verify`.
 */

import assert from 'node:assert/strict';
import { globalState, updateState, setCurrentTimeSilently, getCurrentTime } from '../lib/store/core';
import { shallowEqual, usePlayerStore } from '../lib/store/playerStore';
import { shouldPrecache } from '../lib/audio/precache';
import { setBackgroundGovernorFlags, shouldSavePower } from '../lib/power/backgroundGovernor';
import type { Track } from '../types/audio';

// 1. shallowEqual invariants
assert.equal(shallowEqual({ a: 1, b: 'x' }, { a: 1, b: 'x' }), true);
assert.equal(shallowEqual({ a: 1, b: [] }, { a: 1, b: [] }), false);
assert.equal(shallowEqual(null, null), true);
assert.equal(shallowEqual(null, {}), false);

// 2. Core array defaults never regress to undefined (prevents `|| []` snapshot instability)
assert.ok(Array.isArray(globalState.tracks));
assert.ok(Array.isArray(globalState.queue));
assert.ok(Array.isArray(globalState.playlists));
assert.ok(Array.isArray(globalState.localFolders));
assert.ok(Array.isArray(globalState.aiTaskHistory));
assert.ok(Array.isArray(globalState.failoverLogs));

// 3. Silent time ticks update getCurrentTime without replacing globalState reference
const stateBeforeTick = globalState;
setCurrentTimeSilently(12.5);
assert.equal(getCurrentTime(), 12.5);
assert.equal(usePlayerStore.getState(), stateBeforeTick);

// 4. updateState creates a fresh state snapshot while preserving untouched arrays
const prevTracks = globalState.tracks;
updateState({ isPlaying: true });
assert.notEqual(usePlayerStore.getState(), stateBeforeTick);
assert.equal(usePlayerStore.getState().tracks, prevTracks);
updateState({ isPlaying: false });
setCurrentTimeSilently(0);

// 5. Unfocused windows enable power-saving state for non-essential renderers.
setBackgroundGovernorFlags({
  isDocHidden: false,
  isNativeMinimized: false,
  isWindowUnfocused: true,
  isExplicitBackgroundMode: false,
  lowPowerMode: false,
});
assert.equal(shouldSavePower(), true);
setBackgroundGovernorFlags({ isWindowUnfocused: false });
assert.equal(shouldSavePower(), false);

// 6. Local tracks and virtual schemes never trigger remote network precaching
(async () => {
  const originalWindow = (globalThis as any).window;
  (globalThis as any).window = {};
  try {
    const localFileTrack: Track = {
      id: 'local-1',
      title: 'Local',
      artist: 'Artist',
      album: 'Album',
      duration: 180,
      coverArt: '',
      url: 'local://local-1',
      filePath: 'C:\\Music\\song.flac',
      source: 'local_dir',
      format: 'flac',
    };
    assert.equal(await shouldPrecache(localFileTrack), false);
    assert.equal(
      await shouldPrecache({ ...localFileTrack, filePath: undefined, url: 'asset://localhost/song.mp3' }),
      false
    );
    assert.equal(
      await shouldPrecache({ ...localFileTrack, filePath: undefined, source: 'webdav', url: 'device://1' }),
      false
    );
  } finally {
    (globalThis as any).window = originalWindow;
  }
  console.log('Store stability and precache guard checks passed.');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
