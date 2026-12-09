/*
 * Run bench search for the project.
 * Provide a focused verification, build, packaging, or maintenance task.
 * Invoked by an npm script or developer command.
 */

import { Track } from '../types/audio';
import { buildSearchIndex, searchTracks } from '../lib/search/index';

function generateSyntheticTracks(count = 5000): Track[] {
  const artists = [
    'Arijit Singh', 'Pritam', 'Shreya Ghoshal', 'Badshah', 'Diljit Dosanjh',
    'Sidhu Moose Wala', 'AP Dhillon', 'Taylor Swift', 'Daft Punk', 'The Weeknd',
    'Coldplay', 'Billie Eilish', 'Ed Sheeran', 'Kendrick Lamar', 'Karan Aujla',
    'Anuv Jain', 'Prateek Kuhad', 'Jasleen Royal', 'B Praak', 'Neha Kakkar'
  ];

  const genres = ['Bollywood', 'Punjabi Pop', 'Electronic', 'Synthwave', 'Indie Acoustic', 'Hip-Hop', 'Lo-Fi Chill', 'R&B'];
  const titles = [
    'Kesariya Tera Ishq', 'Channa Mereya', 'Lover Night', 'Starboy', 'Blinding Lights',
    'Midnight City', 'Baarishein', 'Kasoor Acoustic', 'Apna Bana Le', 'Raataan Lambiyan',
    'Tum Hi Ho', 'Tera Yaar Hoon Main', 'G.O.A.T.', 'Born to Shine', 'Elevated',
    'Softly Vibe', 'Brown Munde', 'Hass Hass', 'Tauba Tauba', 'Illuminati Mix'
  ];

  const tracks: Track[] = [];

  for (let i = 0; i < count; i++) {
    const artist = artists[i % artists.length];
    const genre = genres[i % genres.length];
    const baseTitle = titles[i % titles.length];
    const suffix = i > 100 ? ` (Vol. ${Math.floor(i / 100)})` : '';
    const title = `${baseTitle} #${i + 1}${suffix}`;

    tracks.push({
      id: `track-${i + 1}`,
      title,
      artist,
      album: `${artist} Discography Vol ${Math.floor(i / 20) + 1}`,
      genre,
      duration: 180 + (i % 120),
      playCount: (i * 7) % 500,
      lastPlayedAt: Date.now() - (i * 3600000),
      bpm: 90 + (i % 60),
      musicalKey: ['C Maj', 'A Min', 'G Maj', 'D Min', 'F# Maj'][i % 5],
      url: `https://example.com/audio/track_${i + 1}.mp3`,
      coverArt: `https://picsum.photos/seed/track-${i}/200/200`,
      format: 'mp3',
      source: 'local',
    });
  }

  // Inject specific target test tracks for phonetic & diacritic benchmarking
  tracks.push({
    id: 'target-kesariya',
    title: 'Késariya (Audio Original)',
    artist: 'Arijit Singh & Pritam',
    album: 'Brahmastra Soundtrack',
    genre: 'Bollywood Romantic',
    duration: 268,
    playCount: 1520,
    lastPlayedAt: Date.now(),
    url: 'https://example.com/kesariya.mp3',
    coverArt: 'https://picsum.photos/seed/kesariya/200/200',
    format: 'mp3',
    source: 'local',
  });

  return tracks;
}

function runBenchmark() {
  console.log('--- Search Engine Benchmark (5,000 Synthetic Tracks) ---');

  const startGen = performance.now();
  const tracks = generateSyntheticTracks(5000);
  const genTime = performance.now() - startGen;
  console.log(`✓ Generated ${tracks.length} synthetic tracks in ${genTime.toFixed(2)} ms`);

  const startIndex = performance.now();
  const searchIndex = buildSearchIndex(tracks);
  const indexTime = performance.now() - startIndex;
  console.log(`✓ Built Search Index in ${indexTime.toFixed(2)} ms`);

  const testQueries = [
    'kesariya',
    'kesaria',
    'KESARIYA',
    'Késariya',
    'arijit',
    'arijit singh',
    'synthwave',
    'starboy',
    'brown munde',
    'channa',
    'nonexistent query xyz123',
  ];

  const timings: number[] = [];

  console.log('\nQuery Precision & Transliteration Checks:');
  for (const q of testQueries) {
    const res = searchTracks(searchIndex, q, 5);
    const topResult = res[0] ? `"${res[0].track.title}" by ${res[0].track.artist} (score: ${res[0].score})` : '<no match>';
    console.log(`  Query: "${q.padEnd(26)}" -> Hits: ${res.length.toString().padStart(2)} | Top: ${topResult}`);
  }

  console.log('\nRunning 200 iterations across query suite to measure latency distribution...');
  for (let iter = 0; iter < 200; iter++) {
    for (const q of testQueries) {
      const t0 = performance.now();
      searchTracks(searchIndex, q, 10);
      const t1 = performance.now();
      timings.push(t1 - t0);
    }
  }

  timings.sort((a, b) => a - b);
  const min = timings[0];
  const max = timings[timings.length - 1];
  const p50 = timings[Math.floor(timings.length * 0.5)];
  const p95 = timings[Math.floor(timings.length * 0.95)];
  const p99 = timings[Math.floor(timings.length * 0.99)];
  const avg = timings.reduce((sum, v) => sum + v, 0) / timings.length;

  console.log('\nLatency Results:');
  console.log(`  Samples : ${timings.length} searches`);
  console.log(`  Min     : ${min.toFixed(3)} ms`);
  console.log(`  Median  : ${p50.toFixed(3)} ms (Target: < 8.000 ms)`);
  console.log(`  Average : ${avg.toFixed(3)} ms`);
  console.log(`  P95     : ${p95.toFixed(3)} ms`);
  console.log(`  P99     : ${p99.toFixed(3)} ms`);
  console.log(`  Max     : ${max.toFixed(3)} ms`);

  if (p50 < 8.0) {
    console.log(`\n🎉 BENCHMARK PASSED: Median latency (${p50.toFixed(3)} ms) is well below target (< 8.0 ms).`);
  } else {
    console.error(`\n❌ BENCHMARK FAILED: Median latency (${p50.toFixed(3)} ms) exceeded 8.0 ms.`);
    process.exit(1);
  }
}

runBenchmark();
