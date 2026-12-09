#!/usr/bin/env -S npx tsx
/*
 * Check scanned playlists for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

import assert from 'node:assert/strict';
import { importFolderPlaylists } from '../lib/playlists/folderImport.ts';

const tracks = [
  { id: 'one', filePath: '/music/albums/one.mp3', remotePath: 'albums/one.mp3' },
  { id: 'two', filePath: '/music/two.mp3', remotePath: 'two.mp3' },
];
const files = [
  {
    filePath: '/music/lists/mix.m3u8',
    relativePath: 'lists/mix.m3u8',
    content: '\uFEFF#EXTM3U\r\n../two.mp3\r\n../albums/one.mp3\r\n../two.mp3\r\n../missing.mp3\r\nhttps://example.com/two.mp3',
  },
  {
    filePath: '/music/lists/radio.pls',
    relativePath: 'lists/radio.pls',
    content: '[playlist]\nFile3=../two.mp3\nTitle1=Ignore this line\nFile1=../albums/one.mp3\nFile2=../missing.mp3\nFile4=https://example.com/one.mp3',
  },
  {
    filePath: '/music/lists/empty.m3u',
    relativePath: 'lists/empty.m3u',
    content: '#EXTM3U\n../missing.mp3\nhttps://example.com/one.mp3',
  },
];

const imported = importFolderPlaylists(files, tracks, [], '/music');
assert.equal(imported.length, 3, 'all discovered files are imported');
assert.deepEqual(imported[0].trackIds, ['two', 'one', 'two'], 'M3U resolves relative paths, preserving order and repeats');
assert.deepEqual(imported[1].trackIds, ['one', 'two'], 'PLS entries follow their File numbers');
assert.deepEqual(imported[2].trackIds, [], 'missing and remote paths do not become local tracks');
assert.equal(importFolderPlaylists(files, tracks, imported, '/music').length, 0, 'repeat scans do not duplicate playlists');
console.log('Scanned playlist import tests passed');

const nested = [{ filePath: '/music/lists/nested.m3u', relativePath: 'lists/nested.m3u', content: 'two.mp3\nC:\\old\\albums\\one.mp3' }];
const fixed = importFolderPlaylists(nested, tracks, [], '/music');
assert.deepEqual(fixed[0].trackIds, ['two', 'one'], 'unique filenames match moved and parent-folder tracks');
const empty = { ...fixed[0], lastImportedTrackIds: undefined, trackIds: [], name: 'User playlist' };
const repaired = importFolderPlaylists(nested, tracks, [empty], '/music');
assert.equal(repaired[0].id, empty.id);
assert.equal(repaired[0].name, empty.name);
assert.deepEqual(repaired[0].trackIds, ['two', 'one']);
const ambiguous = [...tracks, { id: 'other', remotePath: 'other/two.mp3', filePath: '/music/other/two.mp3' }];
assert.deepEqual(importFolderPlaylists(nested, ambiguous, [], '/music')[0].trackIds, ['one'], 'ambiguous filenames are skipped');
console.log('Playlist recovery and ambiguous filename tests passed');

const rootAndNested = [
  { id: 'root-song', filePath: 'Music/song.mp3', remotePath: 'song.mp3' },
  { id: 'nested-song', filePath: 'Music/album/song.mp3', remotePath: 'album/song.mp3' },
];
const rootPlaylist = [{ filePath: 'Music/root.m3u', relativePath: 'root.m3u', content: 'song.mp3\nalbum/song.mp3' }];
assert.deepEqual(importFolderPlaylists(rootPlaylist, rootAndNested, [], 'Music')[0].trackIds, ['root-song', 'nested-song'], 'a root playlist resolves root-relative paths before ambiguous filename fallback');
console.log('Root-relative browser playlist regression passed');

const revised = [{ ...nested[0], content: 'two.mp3' }];
assert.deepEqual(importFolderPlaylists(revised, tracks, fixed, '/music')[0].trackIds, ['two']);
assert.deepEqual(importFolderPlaylists(revised, tracks, [{ ...fixed[0], trackIds: [] }], '/music'), [], 'respect a deliberate user edit');
