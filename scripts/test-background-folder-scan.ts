/*
 * Check background folder scan for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

import assert from 'node:assert/strict';
import { libraryActions } from '../lib/store/slices/librarySlice';
import { updateState, getGlobalState } from '../lib/store/core';
import { desktopBridge } from '../lib/native/desktopBridge';
import { audioStorage } from '../lib/storage/indexedDb';

const folder = { id: 'test-folder', name: 'Music', path: '/music', trackCount: 0, lastScannedAt: '' };
updateState({ tracks: [], playlists: [], localFolders: [folder] });
let finishScan!: (value: { tracks: any[]; playlists: any[] }) => void;
let progressSeen = 0;
let commits = 0;
const originalRescan = desktopBridge.rescanFolder;
const originalSave = audioStorage.saveLocalFolderImport;
(desktopBridge as any).rescanFolder = async (_folder: any, options: any) => {
  assert.equal(options.background, true);
  options.onProgress(1, 'song');
  return new Promise((resolve) => { finishScan = resolve; });
};
(audioStorage as any).saveLocalFolderImport = async (_tracks: any, _folders: any, _playlists: any, guard: any) => {
  assert.equal(guard.isCurrent(), true);
  commits++;
};
async function run() {
  const pending = libraryActions.backgroundRescanDeviceFolder(folder.id, (count) => { progressSeen = count; });
  assert.equal(await libraryActions.backgroundRescanDeviceFolder(folder.id, () => {}), 'busy');
  finishScan({ tracks: [], playlists: [] });
  assert.equal(await pending, 'synced');
  assert.equal(progressSeen, 1);
  assert.equal(commits, 1);
  assert.equal(getGlobalState().isAiProcessing, false);

  const edited = libraryActions.backgroundRescanDeviceFolder(folder.id, () => {});
  updateState({ playlists: [...getGlobalState().playlists] });
  finishScan({ tracks: [], playlists: [] });
  assert.equal(await edited, 'busy', 'edits during scan are never overwritten');
  assert.equal(commits, 1);

  const removed = libraryActions.backgroundRescanDeviceFolder(folder.id, () => {});
  updateState({ localFolders: [] });
  finishScan({ tracks: [], playlists: [] });
  assert.equal(await removed, 'disconnected', 'unlinked folder cannot be republished');
  assert.equal(commits, 1);
  console.log('Background folder scan checks passed');
}
run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  desktopBridge.rescanFolder = originalRescan;
  audioStorage.saveLocalFolderImport = originalSave;
});
