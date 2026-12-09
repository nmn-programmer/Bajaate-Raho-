/*
 * Check local imports for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

import assert from 'node:assert/strict';
import type { Track } from '../types/audio';
import { browserTrackId, nativeTrackId, normalizeLocalPath, reconcileLocalTracks } from '../lib/native/localImportIdentity';
import { parsePlaylistImport } from '../lib/playlists/importResolver';

const track = (id: string, changes: Partial<Track> = {}): Track => ({
  id, title: 'Song', artist: 'Artist', album: 'Album', duration: 0, coverArt: '',
  url: `asset://${id}`, source: 'local_dir', format: 'mp3', ...changes,
});

assert.notEqual(nativeTrackId('/music/a+b.mp3'), nativeTrackId('/music/a b.mp3'), 'punctuation cannot collapse native identity');
assert.equal(nativeTrackId('C:\\Music\\Song.mp3'), nativeTrackId('c:/music/song.mp3'), 'Windows spellings share identity');
assert.notEqual(nativeTrackId('/music/Song.mp3'), nativeTrackId('/music/song.mp3'), 'POSIX filename case is significant');
assert.equal(normalizeLocalPath('/music/album/../song.mp3'), '/music/song.mp3');
assert.equal(normalizeLocalPath('C:/'), normalizeLocalPath('c:/'), 'Windows drive roots preserve case-insensitive identity');
assert.notEqual(browserTrackId('disk-one', 'song.mp3'), browserTrackId('disk-two', 'song.mp3'), 'equal names on separate disks are distinct');
assert.notEqual(browserTrackId('disk-one', 'a/song.mp3'), browserTrackId('disk-one', 'b/song.mp3'), 'equal basenames in subfolders are distinct');

const old = track('legacy-index-7', { filePath: '/music/song.mp3', isFavorite: true, playCount: 8, addedAt: '2020-01-01', localFolderId: 'legacy-folder', coverArt: 'old', coverKey: 'old-key' });
const scanned = track(nativeTrackId('/music/song.mp3'), { filePath: '/music/song.mp3', title: 'Disk title', coverArt: 'new', addedAt: '2026-01-01' });
const merged = reconcileLocalTracks([old], [scanned], 'legacy-folder');
assert.equal(merged.tracks.length, 1, 'rescanning with a different traversal position reuses existing file');
assert.equal(merged.addedCount, 0);
assert.equal(merged.folderTracks[0].id, old.id, 'legacy playlist references remain valid');
assert.equal(merged.folderTracks[0].isFavorite, true);
assert.equal(merged.folderTracks[0].playCount, 8);
assert.equal(merged.folderTracks[0].addedAt, old.addedAt);
assert.equal(merged.folderTracks[0].title, 'Disk title');
assert.equal(merged.folderTracks[0].coverKey, undefined, 'changed disk art cannot keep a stale cover cache key');
const dirty = reconcileLocalTracks([{ ...old, tagsDirty: true, title: 'User edit', lrcLyrics: undefined }], [{ ...scanned, lrcLyrics: 'old disk lyrics' }], 'legacy-folder').folderTracks[0];
assert.equal(dirty.title, 'User edit');
assert.equal(dirty.lrcLyrics, undefined, 'a deliberate local removal survives rescan');
assert.equal(dirty.coverKey, 'old-key');
assert.equal(dirty.tagsDirty, true);
const browserOriginal = track('browser-original', { filePath: 'Music/song.mp3', localFolderId: 'disk-one' });
assert.equal(reconcileLocalTracks([browserOriginal], [track('browser-new', { filePath: 'Music/song.mp3' })], 'disk-two').tracks.length, 2, 'same directory label on another disk cannot steal track identity');

// A repaired/relinked track retains its ID at a new path; rediscovering the old
// original must create one stable separate record instead of reverting the repair.
const sourceId = nativeTrackId('/music/source.mp3');
const replacement = track(sourceId, { filePath: '/music/source-repaired.flac', localFolderId: 'folder', title: 'Repaired' });
const original = track(sourceId, { filePath: '/music/source.mp3', localFolderId: 'folder', title: 'Original' });
const repairedScan = track(nativeTrackId('/music/source-repaired.flac'), { filePath: '/music/source-repaired.flac', localFolderId: 'folder', title: 'Repaired on disk' });
const afterRelink = reconcileLocalTracks([replacement], [original, repairedScan], 'folder');
assert.equal(afterRelink.tracks.length, 2);
assert.equal(afterRelink.tracks.find((t) => t.id === sourceId)?.filePath, '/music/source-repaired.flac');
const originalId = afterRelink.tracks.find((t) => t.filePath === '/music/source.mp3')!.id;
assert.notEqual(originalId, sourceId);
const afterSecondScan = reconcileLocalTracks(afterRelink.tracks, [repairedScan, original], 'folder');
assert.equal(afterSecondScan.tracks.length, 2, 'repeat scans do not add ghost copies');
assert.equal(afterSecondScan.tracks.find((t) => t.filePath === '/music/source.mp3')?.id, originalId);
assert.equal(afterSecondScan.tracks.find((t) => t.filePath === '/music/source-repaired.flac')?.id, sourceId);

const tracks = [
  track('one', { title: 'Song', artist: 'First', filePath: '/music/one/song.mp3', remotePath: 'one/song.mp3' }),
  track('two', { title: 'Song', artist: 'Second', filePath: '/music/two/song.mp3', remotePath: 'two/song.mp3' }),
  track('three', { title: 'Unique', filePath: '/music/a=b.mp3', remotePath: 'a=b.mp3' }),
];
assert.deepEqual(parsePlaylistImport('missing.m3u', '#EXTM3U\nmissing.mp3', tracks).trackIds, [], 'unmatched playlists never invent tracks');
assert.deepEqual(parsePlaylistImport('mix.m3u', 'https://example.com/Unique.mp3\nsong.mp3', tracks).trackIds, [], 'unknown URLs and ambiguous filenames never match by title');
assert.deepEqual(parsePlaylistImport('mix.m3u', 'one/song.mp3\na=b.mp3\none/song.mp3', tracks).trackIds, ['one', 'three', 'one'], 'references preserve order and repeats');
assert.deepEqual(parsePlaylistImport('mix.pls', '[playlist]\nTitle1=Song\nFile2=two/song.mp3\nNumberOfEntries=2\nFile1=a=b.mp3\nVersion=2', tracks).trackIds, ['three', 'two'], 'only numbered PLS File entries are imported, including equals in filenames');
assert.deepEqual(parsePlaylistImport('mix.m3u', 'file:///music/one/song.mp3', tracks).trackIds, ['one']);
assert.deepEqual(parsePlaylistImport('mix.json', '{"trackIds":["missing"]}', tracks).trackIds, [], 'unknown JSON IDs remain unmatched');
assert.throws(() => parsePlaylistImport('bad.json', 'a=b.mp3', tracks), 'invalid JSON cannot fall through to playlist line parsing');
assert.throws(() => parsePlaylistImport('bad.json', '{"name":"Mix"}', tracks));
assert.deepEqual(parsePlaylistImport('mix.json', '{"tracks":[{"title":"Song"},{"title":"Song","artist":"Second"}]}', tracks).trackIds, ['two'], 'JSON title fallback requires unique exact metadata');
assert.equal(parsePlaylistImport('my-favorite-jazz.json', '{"isSystem":true,"tracks":[]}', tracks).isFavorites, false, 'generic system or descriptive playlist names do not silently import favorites');
console.log('Local import identity and strict playlist regression tests passed');
