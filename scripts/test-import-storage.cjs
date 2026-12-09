/*
 * Check audio storage and import behavior.
 * Exercise focused browser-storage and import cases.
 * Run as part of `npm run test:imports`.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const path = require('node:path');
const loaded = { exports: {} };
const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/storage/indexedDb.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(source, { module: loaded, exports: loaded.exports, console, setTimeout, clearTimeout, require: () => ({}), Blob });
const { AudioStorageDB } = loaded.exports;

(async () => {
  const storage = new AudioStorageDB();
  const transactions = [];
  storage.getDB = async () => ({ transaction(names) {
    const tx = { names, writes: [], objectStore(name) { return { put(value) { tx.writes.push({ name, value }); return {}; } }; }, abort() { tx.onabort?.(); } };
    transactions.push(tx);
    return tx;
  } });
  storage.getCachedTrackIds = async () => [];
  let evictions = 0;
  storage.evictOldestCachedTracks = async () => { evictions++; };
  const tick = () => new Promise((resolve) => setImmediate(resolve));

  let settled = false;
  const pending = storage.cacheTrackAudio('local-file-1', new Blob(['audio']), undefined, false, true).then(() => { settled = true; });
  await tick();
  assert.equal(settled, false, 'A queued write is not a committed import');
  transactions[0].error = Object.assign(new Error('full'), { name: 'QuotaExceededError' });
  transactions[0].onabort();
  await tick();
  assert.equal(evictions, 1);
  assert.equal(transactions[1].writes[0].value.isPermanent, true, 'Quota retry must not make imported files evictable');
  assert.equal(transactions[1].writes[0].value.verified, true);
  transactions[1].oncomplete();
  await pending;

  const failure = storage.cacheTrackAudio('local-file-2', new Blob(['audio']));
  const rejected = assert.rejects(failure, /full/);
  await tick();
  transactions[2].error = Object.assign(new Error('full'), { name: 'QuotaExceededError' });
  transactions[2].onabort();
  await tick();
  transactions[3].error = Object.assign(new Error('full'), { name: 'QuotaExceededError' });
  transactions[3].onabort();
  await rejected;

  const snapshot = storage.saveLocalFolderImport([{ id: 'track', duration: NaN }], [{ id: 'folder' }], [{ id: 'playlist', trackIds: ['track'] }]);
  const rolledBack = assert.rejects(snapshot, /rolled back/);
  await tick();
  const tx = transactions[4];
  assert.equal(JSON.stringify(tx.names), JSON.stringify(['tracks', 'playlists', 'appConfig']));
  assert.equal(tx.writes[0].value.duration, 0);
  tx.onabort();
  await rolledBack;
  let isCurrent = true;
  let invalidate = () => {};
  let unsubscribed = false;
  const guard = { isCurrent: () => isCurrent, subscribe: (fn) => { invalidate = fn; return () => { unsubscribed = true; }; } };
  const guarded = storage.saveLocalFolderImport([{ id: 'track' }], [{ id: 'folder' }], [], guard);
  const superseded = assert.rejects(guarded, /superseded/);
  await tick();
  isCurrent = false;
  invalidate();
  await superseded;
  assert.equal(unsubscribed, true, 'invalidated scan detaches its listener');
  const before = transactions.length;
  await assert.rejects(storage.saveLocalFolderImport([], [], [], guard), /superseded/);
  assert.equal(transactions.length, before, 'stale scan cannot begin a transaction');
  const older = storage.saveQueueState({ queue: [], currentTrackId: null });
  const newest = storage.saveQueueState({ queue: [{ id: 'track' }], currentTrackId: 'track' });
  await new Promise((resolve) => setTimeout(resolve, 430));
  const queueTx = transactions.at(-1);
  assert.equal(queueTx.writes[0].value.value.currentTrackId, 'track');
  queueTx.oncomplete();
  await Promise.all([older, newest]);
  console.log('Import storage checks passed: commits, quota handling, rollback, and stale scan protection.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
