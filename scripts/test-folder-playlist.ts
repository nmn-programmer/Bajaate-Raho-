/*
 * Check folder playlist for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

import { Track, Playlist, LocalFolderConfig } from '../types/audio';
import { findMatchingFolderForTrack } from '../lib/store/folderMigration';
import {
  sortFolderTracks,
  generateUniquePlaylistName,
  syncFolderPlaylist,
} from '../lib/audio/folderPlaylist';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`FAIL: ${msg}`);
  }
  console.log(`✓ ${msg}`);
}

async function runFolderPlaylistTests() {
  console.log('=== Running Folder Playlist & Migration Tests ===\n');

  // Test 1: Two folders both named "Music" with different paths
  const folderA: LocalFolderConfig = {
    id: 'folder-internal-music',
    name: 'Music',
    path: 'D:/Media/Music',
    trackCount: 10,
    lastScannedAt: new Date().toISOString(),
  };

  const folderB: LocalFolderConfig = {
    id: 'folder-external-music',
    name: 'Music',
    path: 'E:/ExternalDrive/Music',
    trackCount: 20,
    lastScannedAt: new Date().toISOString(),
  };

  const trackFromA: Track = {
    id: 't-a1',
    title: 'Song A1',
    artist: 'Artist A',
    album: 'Album A',
    duration: 200,
    url: '',
    coverArt: '',
    format: 'mp3',
    source: 'local_dir',
    filePath: 'D:/Media/Music/Bollywood/song1.mp3',
    localFolderName: 'Music',
  };

  const trackFromB: Track = {
    id: 't-b1',
    title: 'Song B1',
    artist: 'Artist B',
    album: 'Album B',
    duration: 220,
    url: '',
    coverArt: '',
    format: 'flac',
    source: 'local_dir',
    filePath: 'E:/ExternalDrive/Music/Rock/song2.flac',
    localFolderName: 'Music',
  };

  const matchA = findMatchingFolderForTrack(trackFromA, [folderA, folderB]);
  const matchB = findMatchingFolderForTrack(trackFromB, [folderA, folderB]);

  assert(matchA?.id === 'folder-internal-music', 'Track A matches internal music folder by prefix');
  assert(matchB?.id === 'folder-external-music', 'Track B matches external music folder by prefix');

  // Test 2: Playlist Name Suffixing on Conflict
  const existingPlaylists: Playlist[] = [
    { id: 'p1', name: 'Music', trackIds: [], createdAt: '', updatedAt: '' },
    { id: 'p2', name: 'Music (2)', trackIds: [], createdAt: '', updatedAt: '' },
  ];

  const uniqueName = generateUniquePlaylistName('Music', existingPlaylists);
  assert(uniqueName === 'Music (3)', `Unique name is 'Music (3)': got ${uniqueName}`);

  // Test 3: Synced Folder Playlist - Add / Remove / Manual Order Preservation / Sticky Exclusion
  const track1: Track = { id: 't-1', title: '01 Intro', artist: 'A', album: '', duration: 100, url: '', coverArt: '', format: 'mp3', source: 'local_dir', filePath: '01_intro.mp3' };
  const track2: Track = { id: 't-2', title: '02 Verse', artist: 'A', album: '', duration: 120, url: '', coverArt: '', format: 'mp3', source: 'local_dir', filePath: '02_verse.mp3' };
  const track3: Track = { id: 't-3', title: '03 Chorus', artist: 'A', album: '', duration: 150, url: '', coverArt: '', format: 'mp3', source: 'local_dir', filePath: '03_chorus.mp3' };
  const track4New: Track = { id: 't-4', title: '04 Outro', artist: 'A', album: '', duration: 180, url: '', coverArt: '', format: 'mp3', source: 'local_dir', filePath: '04_outro.mp3' };

  // User manually reordered track 3 before track 1, and manually excluded track 2
  const initialPlaylist: Playlist = {
    id: 'pl-synced-1',
    name: 'Folder Playlist',
    sourceFolderId: 'folder-internal-music',
    sourceFolderSync: true,
    trackIds: ['t-3', 't-1'], // User manually reordered: t-3 first!
    excludedTrackIds: ['t-2'], // User excluded t-2
    createdAt: '',
    updatedAt: '',
  };

  // Rescan happens: folder now contains track1, track2, track4New (track3 was deleted from disk)
  const updatedFolderTracks = [track1, track2, track4New];

  const syncedPlaylist = syncFolderPlaylist(initialPlaylist, updatedFolderTracks, 'filename');

  // Expected result:
  // - t-3 was deleted from disk => dropped
  // - t-1 remains
  // - t-2 is excluded => NOT added
  // - t-4 is new => appended to the end
  // Order must be ['t-1', 't-4']
  assert(
    JSON.stringify(syncedPlaylist.trackIds) === JSON.stringify(['t-1', 't-4']),
    `Sync preserves surviving track order, drops deleted t-3, excludes t-2, and appends new t-4: got ${JSON.stringify(syncedPlaylist.trackIds)}`
  );

  console.log('\nAll folder playlist & migration tests passed cleanly!');
}

runFolderPlaylistTests().catch((e) => {
  console.error(e);
  process.exit(1);
});
