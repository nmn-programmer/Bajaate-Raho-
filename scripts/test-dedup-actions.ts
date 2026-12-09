/*
 * Check dedup actions for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

import { DuplicateCluster } from '../lib/audio/dedup';
import { planCleanup } from '../lib/audio/dedupActions';
import { Track, Playlist } from '../types/audio';

function assert(condition: boolean, msg: string) {
  if (!condition) {
    throw new Error(`FAIL: ${msg}`);
  }
  console.log(`✓ ${msg}`);
}

async function runTests() {
  console.log('=== Running Dedup Actions Tests ===\n');

  // Test 1: Cluster of 3 tracks where keeper is not the largest
  const t1: Track = {
    id: 't1-flac',
    title: 'Tum Hi Ho',
    artist: 'Arijit Singh',
    album: 'Aashiqui 2',
    duration: 262,
    url: 'file://tum_hi_ho.flac',
    coverArt: '',
    format: 'flac',
    bitrate: 1411,
    fileSize: 30 * 1024 * 1024, // 30 MB
    source: 'local',
    playCount: 10,
    lastPlayedAt: 1000,
    isFavorite: false,
  };

  const t2: Track = {
    id: 't2-mp3-320',
    title: 'Tum Hi Ho',
    artist: 'Arijit Singh',
    album: 'Aashiqui 2',
    duration: 262,
    url: 'file://tum_hi_ho_320.mp3',
    coverArt: '',
    format: 'mp3',
    bitrate: 320,
    fileSize: 10 * 1024 * 1024, // 10 MB
    source: 'local',
    playCount: 25,
    lastPlayedAt: 5000,
    isFavorite: true,
  };

  const t3: Track = {
    id: 't3-mp3-128',
    title: 'Tum Hi Ho',
    artist: 'Arijit Singh',
    album: 'Aashiqui 2',
    duration: 262,
    url: 'file://tum_hi_ho_128.mp3',
    coverArt: '',
    format: 'mp3',
    bitrate: 128,
    fileSize: 4 * 1024 * 1024, // 4 MB
    source: 'youtube',
    playCount: 5,
    lastPlayedAt: 2000,
    isFavorite: false,
  };

  const cluster1: DuplicateCluster = {
    canonicalTitle: 'Tum Hi Ho',
    groupName: 'Tum Hi Ho by Arijit Singh',
    trackIds: ['t1-flac', 't2-mp3-320', 't3-mp3-128'],
    similarityScore: 98,
    recommendation: 'Keep FLAC',
    reason: 'Lossless audio fidelity',
    recommendedKeepId: 't1-flac',
  };

  const playlist1: Playlist = {
    id: 'pl-romantic',
    name: 'Romantic Hits',
    trackIds: ['other-1', 't3-mp3-128', 'other-2', 't2-mp3-320'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // Run Plan with default recommendation (t1-flac)
  const planDefault = planCleanup([cluster1], {}, [t1, t2, t3], [playlist1]);

  assert(planDefault.keepIds[0] === 't1-flac', 'Keeper is recommended t1-flac');
  assert(planDefault.removeIds.length === 2, '2 tracks to remove');
  assert(planDefault.removeIds.includes('t2-mp3-320') && planDefault.removeIds.includes('t3-mp3-128'), 'Removed IDs match');
  assert(planDefault.reclaimBytes === (10 + 4) * 1024 * 1024, 'Reclaim bytes match removed tracks sum (14 MB)');

  // Verify merged stats on keeper
  const mergedKeeper = planDefault.mergedKeepers.find((k) => k.id === 't1-flac');
  assert(Boolean(mergedKeeper), 'Keeper exists in mergedKeepers');
  assert(mergedKeeper?.playCount === 40, `Play count summed: expected 40, got ${mergedKeeper?.playCount}`);
  assert(mergedKeeper?.lastPlayedAt === 5000, `Last played is max (5000), got ${mergedKeeper?.lastPlayedAt}`);
  assert(mergedKeeper?.isFavorite === true, `isFavorite is OR merged to true`);

  // Verify playlist merge order and no-duplicate behavior
  assert(planDefault.playlistsAffected === 1, '1 playlist affected');
  const updatedPl = planDefault.updatedPlaylists[0];
  // In playlist1: ['other-1', 't3-mp3-128', 'other-2', 't2-mp3-320']
  // t3-mp3-128 becomes t1-flac. Then other-2. Then t2-mp3-320 would become t1-flac, but t1-flac is already in list, so it's deduplicated!
  assert(
    JSON.stringify(updatedPl.trackIds) === JSON.stringify(['other-1', 't1-flac', 'other-2']),
    `Playlist replaced removed tracks with keeper in place and deduplicated: got ${JSON.stringify(updatedPl.trackIds)}`
  );

  // Test 2: Keeper Override
  // Suppose user overrides keeper to t2-mp3-320
  const planOverride = planCleanup(
    [cluster1],
    { [cluster1.groupName]: 't2-mp3-320' },
    [t1, t2, t3],
    [playlist1]
  );

  assert(planOverride.keepIds[0] === 't2-mp3-320', 'Override keeper respected');
  assert(planOverride.removeIds.includes('t1-flac') && planOverride.removeIds.includes('t3-mp3-128'), 'Removed t1 and t3');
  assert(planOverride.reclaimBytes === (30 + 4) * 1024 * 1024, 'Reclaim bytes calculates correctly with override (34 MB)');

  console.log('\nAll dedup-action tests passed cleanly!');
}

runTests().catch((e) => {
  console.error(e);
  process.exit(1);
});
