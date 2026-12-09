/*
 * Check device save for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

// Run with: node scripts/test-device-save.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');
const { webcrypto } = require('node:crypto');
function load(file, imports) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: (name) => imports[name] || {},
    Blob, Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, crypto: webcrypto, atob, console,
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }, setTimeout() {},
    document: { createElement: () => ({ click() {}, remove() {} }), body: { appendChild() {}, removeChild() {} } },
    fetch: async () => ({ ok: false, status: 404 }),
  }, { filename: file });
  return module.exports;
}
const notFound = () => Object.assign(new Error('not found'), { name: 'NotFoundError' });
class FakeFile {
  constructor(name, data) { this.name = name; this.data = Uint8Array.from(data); }
  async arrayBuffer() { return this.data.slice().buffer; }
}
class Handle {
  constructor(name, data) { this.name = name; this.data = Uint8Array.from(data); this.fail = false; }
  async getFile() { return new FakeFile(this.name, this.data); }
  async isSameEntry(other) { return this === other; }
  async createWritable() {
    let pending;
    return { write: async (data) => {
      if (this.fail) throw new Error('disk full');
      pending = typeof data === 'string' ? new TextEncoder().encode(data)
        : data.arrayBuffer ? new Uint8Array(await data.arrayBuffer()) : new Uint8Array(data);
    }, close: async () => { this.data = pending; }, abort: async () => {} };
  }
}
class Directory {
  constructor(name) { this.name = name; this.files = new Map(); this.dirs = new Map(); }
  async requestPermission() { return 'granted'; }
  async getFileHandle(name, options) {
    if (!this.files.has(name)) {
      if (!options?.create) throw notFound();
      this.files.set(name, new Handle(name, []));
    }
    return this.files.get(name);
  }
  async getDirectoryHandle(name, options) {
    if (!this.dirs.has(name)) {
      if (!options?.create) throw notFound();
      this.dirs.set(name, new Directory(name));
    }
    return this.dirs.get(name);
  }
}
const safety = load('lib/audio/browserFileSafety.ts', {});
const mp3 = Uint8Array.from([0xff, 0xfb, 0x90, 0, 1, 2, 3, 4]).buffer;
let root, handles, persisted, cached, cacheWrites;
const tagged = Uint8Array.from([73, 68, 51, 0, 1, 2, 3]).buffer;
let zipFiles;
class Zip {
  constructor() { zipFiles = new Map(); }
  file(name, data) { zipFiles.set(name, data); }
  folder(name) { return { file: (file, data) => this.file(`${name}/${file}`, data) }; }
  async generateAsync() { return new Blob(['zip']); }
}
const bridge = {
  isTauri: () => false, supportsFileSystemAccess: () => true,
  getPersistedDirectoryHandles: async () => persisted,
  resolveImageBytes: async () => null,
  fileRegistry: {
    getDirHandle: () => root,
    getFileHandle: (id) => handles.get(id),
    setFileHandle: (id, handle) => handles.set(id, handle),
    setDirHandle() {}, registerBlobUrl() {},
  },
  desktopBridge: { resolveTrackAudioUrl: async () => 'https://example.invalid/missing.mp3' },
};
const { deviceSyncEngine } = load('lib/audio/deviceSyncEngine.ts', {
  '@/lib/audio/browserFileSafety': safety,
  '@/lib/native/desktopBridge': bridge,
  '@/lib/audio/tagParser': { writeId3v2TagsToAudio: () => tagged, parseLrcLyrics: () => [] },
  '@/lib/storage/indexedDb': { audioStorage: { getCachedTrackAudioEntry: async () => cached, cacheTrackAudio: async () => cacheWrites++ } },
  jszip: Zip,
});
const track = { id: 'local-file-test', source: 'local_dir', title: 'Song', artist: 'Artist', album: 'Album',
  format: 'mp3', remotePath: 'Artist - Song.mp3', localFolderId: 'root', coverArt: '' };
function reset() {
  root = new Directory('Music'); handles = new Map(); persisted = []; cached = undefined; cacheWrites = 0;
  const original = new Handle('Artist - Song.mp3', new Uint8Array(mp3));
  root.files.set(original.name, original); handles.set(track.id, original);
  return original;
}
async function main() {
  let count = 0;
  safety.assertMp3Audio(mp3, 'mp3'); count++;
  assert.throws(() => safety.assertMp3Audio(mp3, 'flac'), /MP3 only/); count++;
  assert.throws(() => safety.assertMp3Audio(new Uint8Array([60, 104, 116, 109, 108]).buffer, 'mp3'), /MP3 stream/); count++;
  let original = reset();
  await assert.rejects(deviceSyncEngine.rewriteAndArchiveTrack({ track: { ...track, format: 'flac' }, updatedMetadata: {} }), /MP3 only/);
  assert.equal(root.dirs.size, 0); assert.deepEqual(original.data, new Uint8Array(mp3)); count++;
  original = reset();
  const collision = new Handle('New.mp3', [9, 8, 7]); root.files.set('New.mp3', collision);
  await assert.rejects(deviceSyncEngine.rewriteAndArchiveTrack({ track, updatedMetadata: {}, targetFileName: 'New.mp3' }), /different file/);
  assert.deepEqual(collision.data, Uint8Array.from([9, 8, 7])); assert.equal(root.dirs.size, 0); count++;
  original = reset();
  const lyrics = new Handle('Artist - Song.lrc', [1, 2]); root.files.set(lyrics.name, lyrics);
  const result = await deviceSyncEngine.rewriteAndArchiveTrack({ track, updatedMetadata: {}, lyrics: '[00:00]new' });
  assert.equal(result.exportType, 'chromium_fsa'); assert.equal(result.updatedTrack.tagsDirty, false);
  const backups = [...root.dirs.get('duplicates').files.values()];
  assert.equal(backups.length, 2); assert(backups.some((entry) => Buffer.from(entry.data).equals(Buffer.from(mp3))));
  assert(backups.some((entry) => Buffer.from(entry.data).equals(Buffer.from([1, 2])))); count++;
  original = reset();
  const badLyrics = new Handle('Artist - Song.lrc', [4, 5]); badLyrics.fail = true; root.files.set(badLyrics.name, badLyrics);
  await assert.rejects(deviceSyncEngine.rewriteAndArchiveTrack({ track, updatedMetadata: {}, lyrics: 'new' }), /some files may have changed/);
  assert.equal(root.dirs.get('duplicates').files.size, 2); count++;
  original = reset();
  root = undefined; cached = { blob: new Blob([mp3]), verified: false };
  const exported = await deviceSyncEngine.rewriteAndArchiveTrack({ track, updatedMetadata: { title: 'Updated' } });
  assert.equal(exported.exportType, 'zip_download'); assert.equal(exported.updatedTrack.tagsDirty, true);
  assert.equal(cacheWrites, 0); assert(zipFiles.has('duplicates/original_Song.mp3'));
  assert.deepEqual(new Uint8Array(zipFiles.get('duplicates/original_Song.mp3')), new Uint8Array(mp3)); count++;
  cached = undefined;
  await assert.rejects(deviceSyncEngine.rewriteAndArchiveTrack({ track, updatedMetadata: {} }), /Could not read/); count++;
  reset(); root = undefined; persisted = [{ id: 'unrelated', name: 'Other', handle: new Directory('Other') }]; cached = { blob: new Blob([mp3]), verified: false };
  const fallback = await deviceSyncEngine.rewriteAndArchiveTrack({ track, updatedMetadata: {} });
  assert.equal(fallback.exportType, 'zip_download'); assert.equal(persisted[0].handle.files.size, 0); count++;
  const ui = fs.readFileSync(path.join(__dirname, '..', 'components/workspace/SmartIdentificationView.tsx'), 'utf8');
  const header = ui.slice(ui.indexOf('{/* Active Track Header */}'), ui.indexOf('{/* Sequential Pipeline Stepper */}'));
  assert(header.includes('onClick={handleSaveAndEmbedId3}')); count++;
  const state = { tracks: [{ ...track, tagsDirty: true }], queue: [{ ...track, tagsDirty: true }], currentTrack: { ...track, tagsDirty: true }, remoteDrives: [] };
  const notices = [];
  let savedSuccessfully = false;
  const { libraryActions } = load('lib/store/slices/librarySlice.ts', {
    '@/lib/native/desktopBridge': { desktopBridge: { writeTagsToDisk: async () => ({ success: savedSuccessfully, error: 'Read-only disk' }) } },
    '@/lib/storage/indexedDb': { audioStorage: { updateTrack: async () => {} } },
    '@/lib/toast': { notify: { error: (...args) => notices.push(['error', ...args]), success: (...args) => notices.push(['success', ...args]), info() {} } },
    '../core': { globalState: state, updateState: (value) => Object.assign(state, typeof value === 'function' ? value(state) : value) },
  });
  await libraryActions.saveTrackMetadataLocally(track.id, { title: 'Edited' });
  assert.equal(state.tracks[0].tagsDirty, true); assert.equal(state.queue[0].tagsDirty, true); assert.equal(notices.at(-1)[0], 'error'); count++;
  savedSuccessfully = true;
  await libraryActions.saveTrackMetadataLocally(track.id);
  assert.equal(state.tracks[0].tagsDirty, false); assert.equal(state.queue[0].tagsDirty, false); count++;
  savedSuccessfully = false; state.tracks[0].tagsDirty = true;
  await libraryActions.saveAllDirtyTracks();
  assert.equal(state.tracks[0].tagsDirty, true); assert.equal(state.isAiProcessing, false); assert.equal(notices.at(-1)[0], 'error'); count++;
  await libraryActions.writeBackTagsToRemote(track.id);
  assert.equal(state.tracks[0].tagsDirty, true); assert.equal(state.isAiProcessing, false); assert.equal(notices.at(-1)[0], 'error'); count++;
  console.log(`Device save checks passed (${count} cases).`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
