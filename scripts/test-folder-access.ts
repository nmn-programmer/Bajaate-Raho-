/*
 * Check folder access for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

import assert from 'node:assert/strict';
import { desktopBridge, fileRegistry, scanDirectoryHandle } from '../lib/native/desktopBridge';

const records = new Map<string, any>();
const permissionModes: string[] = [];
const queryModes: string[] = [];
let permission: PermissionState = 'granted';
const db = {
  objectStoreNames: { contains: () => true }, close() {},
  transaction() {
    const tx: any = { error: null };
    tx.objectStore = () => ({
      put(value: any) { setTimeout(() => { records.set(value.id, value); tx.oncomplete?.(); }, 0); },
      delete(id: string) { setTimeout(() => { records.delete(id); tx.oncomplete?.(); }, 0); },
      getAll() { const request: any = {}; setTimeout(() => { request.result = [...records.values()]; request.onsuccess?.(); }, 0); return request; },
    });
    return tx;
  },
};
(globalThis as any).window = { indexedDB: {}, showDirectoryPicker: () => Promise.resolve(root) };
(globalThis as any).indexedDB = { open() { const req: any = {}; setTimeout(() => { req.result = db; req.onsuccess?.(); }, 0); return req; } };
const makeFile = (name: string, content: string) => ({ kind: 'file', name, getFile: async () => new File([content], name, { lastModified: Date.now() }) });
const song = makeFile('Song.mp3', 'not-a-valid-mp3');
const lyric = makeFile('SONG.LRC', '[00:01.00] words');
const dir = (name: string, files: any[]): any => ({
  kind: 'directory', name,
  async *values() { yield* files; },
  async getFileHandle(name: string) { const file = files.find((f) => f.name === name && f.kind === 'file'); if (!file) throw new Error('missing'); return file; },
  async getDirectoryHandle(name: string) { const sub = files.find((f) => f.name === name && f.kind === 'directory'); if (!sub) throw new Error('missing'); return sub; },
  async queryPermission(opts: {mode: string}) { queryModes.push(opts.mode); return permission; },
  async requestPermission(opts: {mode: string}) { permissionModes.push(opts.mode); return permission; },
  async isSameEntry(other: any) { return this === other; },
});
const nested = dir('Music', [song, lyric]);
const root = dir('Music', [nested]);

async function run() {
  const first = await scanDirectoryHandle(root, undefined, 'disk-one');
  assert.equal(records.has('disk-one'), true, 'handle transaction completed before scan returned');
  assert.equal(first.tracks[0].remotePath, 'Music/Song.mp3');
  assert.equal(first.tracks[0].lrcLyrics, '[00:01.00] words', 'sidecar lookup ignores extension/name case');
  assert.equal(first.tracks[0].year, undefined, 'file modification time is not a release year');
  assert.equal(first.tracks[0].duration, 0);
  const next = await desktopBridge.rescanFolder(first.folder);
  assert.equal(next.tracks[0].id, first.tracks[0].id, 'rescan keeps identity');
  // Rehydrate from the persisted folder after dropping the in-memory file handle.
  const lookupTrack = { ...first.tracks[0], id: 'legacy-id' };
  const url = await desktopBridge.resolveTrackAudioUrl(lookupTrack);
  assert.ok(url?.startsWith('blob:'), 'a relative path beginning with the root name keeps its first segment');
  assert.equal(fileRegistry.getFileHandle('legacy-id'), song);
  const deniedRoot = dir('Music', [song]);
  records.set('denied', { id: 'denied', name: 'Music', handle: deniedRoot });
  permission = 'denied';
  await assert.rejects(() => desktopBridge.rescanFolder({ ...first.folder, id: 'denied' }), /unavailable/);
  assert.deepEqual(permissionModes, ['read', 'read'], 'manual rescans ask for read access only');
  await assert.rejects(() => desktopBridge.rescanFolder({ ...first.folder, id: 'denied' }, { background: true }), /unavailable/);
  assert.deepEqual(queryModes, ['read'], 'background rescan checks read permission');
  assert.equal(permissionModes.length, 2, 'background rescan never prompts');
  permission = 'granted';
  let progress = 0;
  const bg = await desktopBridge.rescanFolder(first.folder, { background: true, onProgress: (count) => { progress = count; } });
  assert.equal(bg.tracks[0].id, first.tracks[0].id);
  assert.equal(progress, 1, 'background scanning reports progress');
  const unknown = await desktopBridge.resolveTrackAudioUrl({ ...first.tracks[0], id: 'unknown', localFolderId: 'missing' });
  assert.equal(unknown, null, 'a missing folder ID never falls back to an identically named folder');
  const ambiguous = await desktopBridge.resolveTrackAudioUrl({ ...first.tracks[0], id: 'ambiguous', localFolderId: undefined });
  assert.equal(ambiguous, null, 'legacy tracks do not choose arbitrarily between identical folder names');

  const releasedUrls: string[] = [];
  const revokeObjectURL = URL.revokeObjectURL;
  URL.revokeObjectURL = ((url: string) => { releasedUrls.push(url); }) as typeof URL.revokeObjectURL;
  try {
    fileRegistry.releaseTrack('legacy-id');
    assert.equal(fileRegistry.getFileHandle('legacy-id'), undefined, 'deleting a track releases its file handle');
    assert.equal(fileRegistry.getFileParent('legacy-id'), undefined, 'deleting a track releases its parent directory handle');
    assert.equal(releasedUrls.length, 1, 'deleting a track revokes its active blob URL');
    fileRegistry.releaseDirectory('disk-one');
    assert.equal(fileRegistry.getDirHandle('disk-one'), undefined, 'disconnecting a folder releases its directory handle');
  } finally {
    URL.revokeObjectURL = revokeObjectURL;
  }
  console.log('Folder access and reconnect tests passed');
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
