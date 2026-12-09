/*
 * Check relink local for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const track = { id: 'saved-id', title: 'Original title', filePath: '/music/old.mp3', tagsDirty: true, isFavorite: true };
const globalState = { tracks: [track], localFolders: [{ id: 'folder', name: 'Music', path: '/music' }] };
let picked = null, saved;
const probe = { exists: true, readable: true, nativeDecodable: true, format: 'mp3', duration: 30, fileSize: 50000 };
const imports = {
  '@/lib/store/core': { globalState },
  '@/lib/native/desktopBridge': { isTauri: () => true, desktopBridge: { probeLocalFile: async () => probe, diagnoseLocalFileWithFfprobe: async () => ({ audioStreams: 0 }) } },
  '@/lib/native/localImportIdentity': { normalizeLocalPath: (s) => s },
  '@tauri-apps/plugin-dialog': { open: async () => picked },
  '@tauri-apps/api/core': { convertFileSrc: (s) => `asset:${s}` },
  './mediaInspector': { persistUpdatedAudioTrack: async (t) => { saved = t; } },
};
const file = require('node:path').join(__dirname, '../lib/audio/relinkLocalAudio.ts');
const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const exportsForTest = {};
vm.runInNewContext(compiled, { exports: exportsForTest, require: (id) => imports[id] });
(async () => {
  const select = () => exportsForTest.chooseReplacementAudio(track);
  assert.equal(await select(), null);
  picked = '/music/nested/new.mp3';
  probe.payloadStatus = 'tagsOnly';
  await assert.rejects(select(), /complete|audio/); assert.equal(saved, undefined);
  probe.payloadStatus = null; probe.nativeDecodable = false;
  await assert.rejects(select(), /No audio stream/); assert.equal(saved, undefined);
  probe.nativeDecodable = true;
  await select(); assert.equal(saved.filePath, picked); assert.equal(saved.id, track.id); assert.equal(saved.tagsDirty, true);
  assert.equal(saved.isFavorite, true); assert.equal(saved.remotePath, 'nested/new.mp3'); assert.equal(saved.localFolderId, 'folder');
  globalState.tracks = []; await assert.rejects(select(), /entry changed/);
  console.log('Replacement selection checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
