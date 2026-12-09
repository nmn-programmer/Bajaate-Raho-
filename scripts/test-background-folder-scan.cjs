/*
 * Check background folder scan for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

// Run: node scripts/test-background-folder-scan.cjs
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');
const compiled = ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname, '../lib/library/backgroundFolderScan.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loaded = { exports: {} };

// Load the scanner without bringing browser storage, Tauri IPC, or app state
// into this focused scheduler test. The injected services keep it deterministic.
const testDependencies = {
  '@/lib/native/desktopBridge': {
    desktopBridge: { watchLocalFolders: async () => {} },
    isTauri: () => false,
  },
  '@/lib/store/core': { listeners: new Set() },
};
vm.runInNewContext(compiled, {
  module: loaded,
  exports: loaded.exports,
  setTimeout,
  Date,
  require: (name) => {
    if (!Object.hasOwn(testDependencies, name)) throw new Error(`Unexpected test dependency: ${name}`);
    return testDependencies[name];
  },
});
const { createBackgroundFolderScanner } = loaded.exports;
const tick = () => new Promise(setImmediate);
(async () => {
  let run, schedules = 0, delay, time = 1000, active = 0, maxActive = 0, releaseFirst, staleProgress;
  let folders = [
    { id: 'a', name: 'Music', autoRescan: true },
    { id: 'b', name: 'Disconnected', autoRescan: true },
    { id: 'c', name: 'Busy', autoRescan: true },
    { id: 'd', name: 'Disabled', autoRescan: false },
    { id: 'e', name: 'Error', autoRescan: true },
    { id: 'f', name: 'Removed', autoRescan: true },
    { id: 'g', name: 'Unspecified' },
  ];
  const scanner = createBackgroundFolderScanner({ schedule: (callback, ms) => { schedules++; run = callback; delay = ms; }, now: () => time });
  let updates = 0;
  const unsubscribe = scanner.subscribe(() => updates++);
  const calls = [];
  const scan = async (id, progress) => {
    calls.push(id); active++; maxActive = Math.max(maxActive, active);
    try {
      if (id === 'a') {
        staleProgress = progress;
        progress(1, 'First'); const count = updates;
        progress(2, 'Second'); assert.equal(updates, count, 'rapid progress is throttled');
        time += 250; progress(3, 'Third'); assert.equal(updates, count + 1);
        await new Promise((resolve) => { releaseFirst = resolve; });
      }
      if (id === 'e') throw new Error('read failed');
      return id === 'b' ? 'disconnected' : id === 'c' ? 'busy' : 'synced';
    } finally { active--; }
  };
  scanner.start(() => folders, scan);
  scanner.start(() => folders, scan); // Strict Mode and remounted consumers.
  assert.equal(schedules, 1); assert.equal(delay, 5000); assert.equal(calls.length, 0);
  run();
  assert.equal(calls.join(','), 'a'); assert.equal(scanner.getSnapshot().phase, 'running');
  folders = folders.filter((folder) => folder.id !== 'f');
  releaseFirst(); await tick();
  assert.equal(calls.join(','), 'a,b,c,e,g'); assert.equal(maxActive, 1);
  const status = scanner.getSnapshot();
  assert.equal(status.phase, 'complete'); assert.equal(status.completed, 6);
  assert.equal(status.synced.join(','), 'Music,Unspecified'); assert.equal(status.disconnected.join(','), 'Disconnected');
  assert.equal(status.failed.join(','), 'Error'); assert.equal(status.skipped.length, 3);
  staleProgress(999, 'late callback'); assert.equal(scanner.getSnapshot(), status, 'late callbacks must not alter completed state');
  scanner.dismiss(); assert.equal(scanner.getSnapshot().phase, 'idle');
  scanner.start(() => folders, scan); assert.equal(schedules, 1, 'dismiss/remount does not rescan');
  unsubscribe();
  console.log('Background folder scheduler checks passed (delay, remount guard, sequential scans, throttled progress, unavailable/busy/error/disabled/removed outcomes).');
})().catch((error) => { console.error(error); process.exitCode = 1; });
