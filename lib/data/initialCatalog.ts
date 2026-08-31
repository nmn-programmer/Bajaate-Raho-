import { Track, RemoteDriveConfig, ApiKeyConfig, Playlist } from '@/types/audio';
import { parseLrcLyrics } from '@/lib/audio/tagParser';

export const INITIAL_REMOTE_DRIVES: RemoteDriveConfig[] = [
  {
    id: 'drive-webdav-1',
    name: 'Home NAS (Nextcloud WebDAV)',
    type: 'webdav',
    endpoint: 'https://nas.local/remote.php/dav/files/user/Music',
    username: 'audio_audiophile',
    basePath: '/Music/Lossless-Library',
    isConnected: true,
    lastSyncedAt: '2026-08-30T18:40:00.000Z',
    autoSync: true,
    trackCount: 1420,
  },
  {
    id: 'drive-s3-1',
    name: 'AWS S3 Hi-Fi Bucket',
    type: 's3',
    endpoint: 'https://s3.ap-south-1.amazonaws.com',
    bucket: 'bajaate-raho-flac-archive',
    region: 'ap-south-1',
    basePath: '/flac-masters',
    isConnected: true,
    lastSyncedAt: '2026-08-31T00:00:00.000Z',
    autoSync: false,
    trackCount: 856,
  },
  {
    id: 'drive-local-1',
    name: 'Local Directory Storage (SSD)',
    type: 'local_dir',
    endpoint: 'File System Access API',
    basePath: 'D:/Music/Hi-Res FLAC & MP3',
    isConnected: true,
    lastSyncedAt: '2026-08-31T05:12:00.000Z',
    autoSync: true,
    trackCount: 310,
  },
];

export const INITIAL_API_KEY_CONFIG: ApiKeyConfig = {
  primaryKey: '',
  fallbackKeys: [
    {
      id: 'fb-key-1',
      label: 'Secondary Developer Key',
      key: '',
      status: 'untested',
    },
    {
      id: 'fb-key-2',
      label: 'Backup Team Key',
      key: '',
      status: 'untested',
    },
  ],
  exportedAt: new Date().toISOString(),
};

// Curated demo tracks with real royalty-free audio streams and high-resolution album arts
export const INITIAL_TRACKS: Track[] = (
  [
    {
      id: 'track-1',
    title: 'Bajaate Raho (Anthem 2026)',
    artist: 'Aaryan & Nucleya',
    album: 'Desi Cyberpunk',
    year: 2026,
    genre: 'Desi Bass / Cyberpunk',
    bpm: 138,
    energy: 95,
    mood: ['Festival Banger', 'Energetic', 'Bass Boosted', 'Euphoric'],
    musicalKey: 'F# Minor',
    duration: 185,
    format: 'flac',
    fileSize: 28400000,
    bitrate: 1411,
    sampleRate: 48000,
    source: 'webdav',
    sourceDriveId: 'drive-webdav-1',
    remotePath: '/Music/Lossless-Library/Desi/Bajaate_Raho_Anthem.flac',
    coverArt: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=80',
    url: 'https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3?filename=electronic-future-beats-117997.mp3',
    lrcLyrics: `[00:00.00] (Heavy Cyber-Dhol groove ignites)
[00:08.50] Bassdrop ready... three, two, one!
[00:15.20] Bajaate Raho bina ruke raat bhar!
[00:22.00] Desi beats hitting straight to the heart!
[00:30.40] Turn up the speakers, let the frequency spark!
[00:38.90] (Massive synthesizer drop with sub-bass)
[00:52.10] Dil ki dhadkan, soundwave rhythm
[01:05.50] Bajaate Raho all across the kingdom!
[01:18.80] (Full crowd cheering and percussion build-up)
[01:32.00] Non-stop energy, lossless quality!
[01:45.00] Bajaate Raho forever!`,
    isFavorite: true,
  },
  {
    id: 'track-2',
    title: 'Midnight Synth Horizon',
    artist: 'Lazerhawk & Timecop1983',
    album: 'Neon Highway Nocturne',
    year: 2025,
    genre: 'Synthwave / Outrun',
    bpm: 122,
    energy: 84,
    mood: ['Late Night Drive', 'Nostalgic', 'Retro 80s', 'Melodic'],
    musicalKey: 'D Minor',
    duration: 224,
    format: 'flac',
    fileSize: 31200000,
    bitrate: 1411,
    sampleRate: 44100,
    source: 's3',
    sourceDriveId: 'drive-s3-1',
    remotePath: '/flac-masters/synthwave/midnight_synth_horizon.flac',
    coverArt: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80',
    url: 'https://cdn.pixabay.com/download/audio/2022/01/18/audio_d0a13f69d2.mp3?filename=synthwave-80s-110045.mp3',
    lrcLyrics: `[00:00.00] (Analog Arpeggiator sweeping in stereo)
[00:14.20] Gliding down the neon strip
[00:22.80] Analog memories on a night trip
[00:32.10] City skyline glowing rose and blue
[00:41.50] Every synth chord taking me to you
[00:55.00] (Saxophone solo over dynamic drums)
[01:12.30] Speeding through the retro grid
[01:25.80] Just like the wild dream we hid
[01:42.00] Endless summer under chrome skies`,
    isFavorite: true,
  },
  {
    id: 'track-3',
    title: 'Raindrops & Chai (Lo-Fi Beats)',
    artist: 'Komorebi Sound & Tanmay',
    album: 'Monsoon Chai Chronicles',
    year: 2024,
    genre: 'Lo-Fi Hip Hop / Chill',
    bpm: 84,
    energy: 45,
    mood: ['Relaxing', 'Rainy Day', 'Focus Study', 'Peaceful'],
    musicalKey: 'C Major',
    duration: 172,
    format: 'mp3',
    fileSize: 6800000,
    bitrate: 320,
    sampleRate: 44100,
    source: 'local_dir',
    sourceDriveId: 'drive-local-1',
    remotePath: 'D:/Music/Hi-Res FLAC & MP3/lofi/raindrops_chai.mp3',
    coverArt: 'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=800&auto=format&fit=crop&q=80',
    url: 'https://cdn.pixabay.com/download/audio/2022/03/15/audio_c8c8a73467.mp3?filename=lofi-study-112191.mp3',
    lrcLyrics: `[00:00.00] (Gentle monsoon rain and vinyl dust)
[00:09.10] Warm cup of ginger tea in hand
[00:18.40] Water droplets dance upon the land
[00:29.00] Soft Rhodes piano flowing free
[00:40.20] In this quiet room just you and me
[00:54.00] (Subtle acoustic guitar chords)
[01:08.50] Let the thoughts gently float away
[01:24.00] Peaceful comfort throughout the day`,
    isFavorite: false,
  },
  {
    id: 'track-4',
    title: 'Electric Odyssey',
    artist: 'Cosmic Pulse & DJ Vayu',
    album: 'Interstellar Resonance',
    year: 2025,
    genre: 'Progressive House',
    bpm: 128,
    energy: 92,
    mood: ['Club', 'Uplifting', 'Euphoric', 'Hypnotic'],
    musicalKey: 'E Minor',
    duration: 240,
    format: 'flac',
    fileSize: 34000000,
    bitrate: 1411,
    sampleRate: 48000,
    source: 'webdav',
    sourceDriveId: 'drive-webdav-1',
    remotePath: '/Music/Lossless-Library/House/Electric_Odyssey.flac',
    coverArt: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=800&auto=format&fit=crop&q=80',
    url: 'https://cdn.pixabay.com/download/audio/2022/10/14/audio_9939f792cb.mp3?filename=powerful-beat-121791.mp3',
    lrcLyrics: `[00:00.00] (Progressive kick drum and cosmic pad)
[00:16.00] Launching into orbit beyond the stars
[00:32.00] Leaving behind all the earthly scars
[00:48.00] Feel the soundwave lift you high
[01:04.00] (Deep bassline rolling through the mix)
[01:20.00] We are electric, we are alive!`,
    isFavorite: true,
  },
  {
    id: 'track-5',
    title: 'Acoustic Sunset Melody',
    artist: 'Rohan Sharma',
    album: 'Himalayan Breeze',
    year: 2024,
    genre: 'Acoustic Indie / Folk',
    bpm: 96,
    energy: 55,
    mood: ['Romantic', 'Calm', 'Organic', 'Sunset'],
    musicalKey: 'G Major',
    duration: 198,
    format: 'wav',
    fileSize: 22000000,
    bitrate: 1411,
    sampleRate: 44100,
    source: 'local_dir',
    sourceDriveId: 'drive-local-1',
    remotePath: 'D:/Music/Hi-Res FLAC & MP3/Indie/acoustic_sunset.wav',
    coverArt: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800&auto=format&fit=crop&q=80',
    url: 'https://cdn.pixabay.com/download/audio/2021/08/04/audio_12b0c7443c.mp3?filename=acoustic-guitars-ambient-uplifting-11234.mp3',
    lrcLyrics: `[00:00.00] (Fingerpicked acoustic guitar in DADGAD)
[00:12.50] Golden sun dipping below the ridge
[00:24.00] Standing alone upon the wooden bridge
[00:36.20] Breeze whispering stories from the pine
[00:48.00] Everything will be gentle and fine
[01:02.00] (Harmonica melodies entering smoothly)
[01:20.00] Walk along the quiet trail`,
    isFavorite: false,
  },
  {
    id: 'track-6',
    title: 'Bass Dholak Revolution',
    artist: 'Bhangra Knights',
    album: 'Desi Bass Drop 3',
    year: 2026,
    genre: 'Bhangra Fusion',
    bpm: 142,
    energy: 98,
    mood: ['Party', 'High Octane', 'Bhangra', 'Dance'],
    musicalKey: 'B Minor',
    duration: 210,
    format: 'mp3',
    fileSize: 8100000,
    bitrate: 320,
    sampleRate: 48000,
    source: 's3',
    sourceDriveId: 'drive-s3-1',
    remotePath: '/flac-masters/desi/bass_dholak_revolution.mp3',
    coverArt: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=800&auto=format&fit=crop&q=80',
    url: 'https://cdn.pixabay.com/download/audio/2022/03/10/audio_c361957597.mp3?filename=electronic-rock-king-around-here-15045.mp3',
    lrcLyrics: `[00:00.00] (Dholak solo rhythms kick off)
[00:10.00] Chak de phatte! Bajaate Raho!
[00:21.00] Nacho saare kood ke!
[00:34.00] Heavy sub bass hitting the floor!
[00:48.00] (Festival drop with Tumbi and 808s)
[01:10.00] Bajaate Raho all through the night!`,
    isFavorite: true,
  },
] as unknown as Track[]).map((t) => ({
  ...t,
  parsedLyrics: parseLrcLyrics(t.lrcLyrics || ''),
}));

export const INITIAL_PLAYLISTS: Playlist[] = [
  {
    id: 'pl-favorites',
    name: 'Bajaate Raho! Favorites',
    description: 'Top hand-picked high-octane tracks & chill vibes',
    coverArt: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=80',
    trackIds: ['track-1', 'track-2', 'track-4', 'track-6'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'pl-synthwave',
    name: 'Neon Cyberpunk & Synth',
    description: 'High octane retro synthesizers and cyberpunk basslines',
    coverArt: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80',
    trackIds: ['track-1', 'track-2', 'track-4'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'pl-chill-monsoon',
    name: 'Monsoon Chai & Lo-Fi',
    description: 'Calm acoustic harmonies, rain sounds, and chill study beats',
    coverArt: 'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=800&auto=format&fit=crop&q=80',
    trackIds: ['track-3', 'track-5'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];
