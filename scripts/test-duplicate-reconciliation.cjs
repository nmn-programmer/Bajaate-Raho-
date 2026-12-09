/*
 * Check duplicate reconciliation for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

// Run: node scripts/test-duplicate-reconciliation.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const file = path.join(__dirname, '../lib/audio/reconcileDuplicateArchive.ts');
const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const moduleUnderTest = { exports: {} };
vm.runInNewContext(compiled, { exports: moduleUnderTest.exports, module: moduleUnderTest });
const { reconcileDuplicateArchive } = moduleUnderTest.exports;
const track = (id, filePath) => ({ id, filePath, title: id, artist: 'Artist', album: 'Album', format: 'mp3', source: 'local_dir', url: `old:${filePath}`, remotePath: filePath, tagsDirty: true, playCount: 7, isFavorite: true });
const keeper = track('keeper', '/music/album/main.mp3');
const copy = track('copy', '/music/other/copy.mp3');
const unrelated = track('other', '/music-extra/copy.mp3');
const state = { tracks: [keeper, copy, unrelated], queue: [copy, keeper, copy, unrelated], history: [copy, copy], currentTrack: copy,
  playlists: [{ id: 'p', trackIds: ['copy', 'keeper', 'copy'] }], currentTime: 123, isPlaying: true,
  selection: { ids: ['copy'] }, selectedTaggingTrackIds: ['copy'], songAssistantTargetTrack: copy, addToPlaylistTarget: { track: copy, trackIds: ['copy'] } };
const options = { rootFolderPath: '/music', toPlayableUrl: (p) => `asset:${p}` };
const result = { archived: [{ originalPath: copy.filePath, archivedPath: '/music/duplicates/copy.mp3', keptPath: keeper.filePath }], movedKeepers: [{ originalPath: keeper.filePath, keptPath: '/music/main.mp3' }], errors: ['one unreadable file'], manifestPath: '/music/duplicates/manifest.json' };
const before = JSON.stringify(state);
const changed = reconcileDuplicateArchive(state, result, options);
assert.equal(JSON.stringify(state), before, 'input must remain unchanged');
assert.equal(changed.nextState.tracks.length, 3);
assert.equal(changed.nextState.tracks[0].id, 'keeper');
assert.equal(changed.nextState.tracks[1].id, 'copy');
assert.equal(changed.nextState.tracks[1].filePath, '/music/main.mp3');
assert.equal(changed.nextState.tracks[1].remotePath, 'main.mp3');
assert.equal(changed.nextState.tracks[1].url, 'asset:/music/main.mp3');
assert.equal(changed.nextState.tracks[1].tagsDirty, true);
assert.equal(changed.nextState.tracks[1].playCount, 7);
assert.equal(changed.nextState.tracks[1].isFavorite, true);
assert.equal(changed.nextState.tracks[2], unrelated);
assert.equal(changed.nextState.playlists, state.playlists);
assert.equal(changed.nextState.selection, state.selection);
assert.equal(changed.nextState.currentTime, 123);
assert.equal(changed.nextState.isPlaying, true);
assert.equal(changed.nextState.currentTrack.id, 'copy');
assert.equal(changed.nextState.currentTrack.filePath, '/music/main.mp3');
assert.equal(changed.nextState.queue.map((t) => t.id).join(','), 'copy,keeper,copy,other');
assert.equal(changed.nextState.history.map((t) => t.id).join(','), 'copy,copy');
assert.equal(changed.nextState.songAssistantTargetTrack.filePath, '/music/main.mp3');
assert.equal(changed.nextState.addToPlaylistTarget.track.filePath, '/music/main.mp3');
assert.equal(changed.tracksToSave.length, 2);
assert.equal(changed.queueStateToSave.currentTrackId, 'copy');
assert.equal(changed.queueStateToSave.queue.length, 4);
assert.equal(changed.counts.additionalAliases, 1);
assert.equal(changed.nativeErrors[0], 'one unreadable file');
assert.equal(changed.manifestPath, result.manifestPath);
const unchanged = reconcileDuplicateArchive(state, { archived: [], movedKeepers: [] }, options);
assert.equal(Object.keys(unchanged.statePatch).length, 0);
assert.equal(unchanged.nextState.tracks, state.tracks);
assert.equal(unchanged.queueStateToSave, undefined);
const outside = reconcileDuplicateArchive(state, { archived: [
  { originalPath: copy.filePath, keptPath: '/elsewhere/file.mp3', archivedPath: '/music/duplicates/copy.mp3' },
  { originalPath: '/music/../music-extra/copy.mp3', keptPath: keeper.filePath, archivedPath: '/music/duplicates/copy.mp3' },
  { originalPath: copy.filePath, keptPath: keeper.filePath, archivedPath: '/other/copy.mp3' },
], movedKeepers: [] }, options);
assert.equal(outside.tracksToSave.length, 0); assert.equal(outside.rejectedMappings.length, 3);
const cycle = reconcileDuplicateArchive(state, { archived: [], movedKeepers: [
  { originalPath: copy.filePath, keptPath: keeper.filePath }, { originalPath: keeper.filePath, keptPath: copy.filePath },
] }, options);
assert.equal(cycle.tracksToSave.length, 0);
const conflict = reconcileDuplicateArchive(state, { archived: [], movedKeepers: [
  { originalPath: copy.filePath, keptPath: keeper.filePath }, { originalPath: copy.filePath, keptPath: '/music/second.mp3' },
] }, options);
assert.equal(conflict.tracksToSave.length, 0); assert.equal(conflict.rejectedMappings.length, 1);
const windows = { ...state, tracks: [track('win', 'C:\\Music\\Album\\COPY.mp3')], queue: [], history: [], currentTrack: null };
const winResult = { archived: [], movedKeepers: [{ originalPath: 'c:/music/album/copy.mp3', keptPath: 'C:/Music/Kept.mp3' }] };
assert.equal(reconcileDuplicateArchive(windows, winResult, { rootFolderPath: 'C:/Music', toPlayableUrl: options.toPlayableUrl, caseInsensitivePaths: true }).nextState.tracks[0].remotePath, 'Kept.mp3');
assert.equal(reconcileDuplicateArchive(windows, winResult, { rootFolderPath: 'C:/Music', toPlayableUrl: options.toPlayableUrl }).tracksToSave.length, 0);
const driveRoot = { ...windows, tracks: [track('root-win', 'E:/copy.mp3')] };
assert.equal(reconcileDuplicateArchive(driveRoot, { archived: [], movedKeepers: [{ originalPath: 'E:/copy.mp3', keptPath: 'E:/kept.mp3' }] }, { rootFolderPath: 'E:/', toPlayableUrl: options.toPlayableUrl }).nextState.tracks[0].remotePath, 'kept.mp3');
console.log('Duplicate reconciliation checks passed (including drive roots).');
