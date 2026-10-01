import { Track } from '@/types/audio';
import { generateProceduralCoverArt } from '@/lib/audio/tagParser';

export interface AlbumAggregate {
  album: string;
  artist: string;
  coverArt: string;
  year?: number;
  tracks: Track[];
}

export interface ArtistAggregate {
  artist: string;
  coverArt: string;
  tracks: Track[];
  albumCount: number;
  albums: string[];
  totalDurationSec: number;
  formattedDuration: string;
  totalPlays: number;
  dominantGenre: string;
  genres: string[];
  topTrack: Track | null;
}

export interface GenreAggregate {
  genre: string;
  tracks: Track[];
}

export interface LibraryMetrics {
  totalDurationSec: number;
  formattedTotalTime: string;
  totalTracks: number;
  totalOffline: number;
}

// Internal cache slots
let cachedTracksRef: Track[] | null = null;
let cachedTrackMap: Map<string, Track> | null = null;
let cachedAlbums: AlbumAggregate[] | null = null;
let cachedArtists: ArtistAggregate[] | null = null;
let cachedGenres: GenreAggregate[] | null = null;
let cachedMetrics: LibraryMetrics | null = null;
const sortedCache = new Map<string, Track[]>();

function ensureCacheFreshness(tracks: Track[]) {
  if (tracks !== cachedTracksRef) {
    cachedTracksRef = tracks;
    cachedTrackMap = null;
    cachedAlbums = null;
    cachedArtists = null;
    cachedGenres = null;
    cachedMetrics = null;
    sortedCache.clear();
  }
}

export function getTrackMap(tracks: Track[]): Map<string, Track> {
  ensureCacheFreshness(tracks);
  if (cachedTrackMap) return cachedTrackMap;

  cachedTrackMap = new Map<string, Track>();
  for (let i = 0; i < tracks.length; i++) {
    cachedTrackMap.set(tracks[i].id, tracks[i]);
  }
  return cachedTrackMap;
}

export function getAlbumsAggregate(tracks: Track[]): AlbumAggregate[] {
  ensureCacheFreshness(tracks);
  if (cachedAlbums) return cachedAlbums;

  const map = new Map<string, AlbumAggregate>();
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const albumName = t.album ? t.album.trim() : 'Single Releases';
    const existing = map.get(albumName);
    if (!existing) {
      map.set(albumName, {
        album: albumName,
        artist: t.artist ? t.artist.trim() : 'Various Artists',
        coverArt: t.coverArt || generateProceduralCoverArt(albumName, t.artist || 'Album'),
        year: t.year,
        tracks: [t],
      });
    } else {
      existing.tracks.push(t);
      if (!existing.year && t.year) {
        existing.year = t.year;
      }
      if ((!existing.coverArt || existing.coverArt.includes('placeholder')) && t.coverArt) {
        existing.coverArt = t.coverArt;
      }
    }
  }

  // Sort albums by year descending, or alphabetical if year unavailable
  const albumsList = Array.from(map.values()).sort((a, b) => {
    if (a.year && b.year && a.year !== b.year) {
      return b.year - a.year;
    }
    return a.album.localeCompare(b.album);
  });

  cachedAlbums = albumsList;
  return cachedAlbums;
}

export function getArtistsAggregate(tracks: Track[]): ArtistAggregate[] {
  ensureCacheFreshness(tracks);
  if (cachedArtists) return cachedArtists;

  const map = new Map<string, {
    artist: string;
    coverArt: string;
    tracks: Track[];
    albumSet: Set<string>;
    genreCountMap: Map<string, number>;
    totalDurationSec: number;
    totalPlays: number;
    topTrack: Track | null;
  }>();

  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const rawArtist = t.artist ? t.artist.trim() : 'Unknown Artist';
    
    // Group primary artists cleanly
    let entry = map.get(rawArtist);

    if (!entry) {
      entry = {
        artist: rawArtist,
        coverArt: t.coverArt || generateProceduralCoverArt(rawArtist, 'Artist'),
        tracks: [],
        albumSet: new Set<string>(),
        genreCountMap: new Map<string, number>(),
        totalDurationSec: 0,
        totalPlays: 0,
        topTrack: t,
      };
      map.set(rawArtist, entry);
    }

    entry.tracks.push(t);
    if (t.album && t.album.trim()) {
      entry.albumSet.add(t.album.trim());
    }
    const g = (t.genre || 'Other').trim();
    entry.genreCountMap.set(g, (entry.genreCountMap.get(g) || 0) + 1);

    const dur = t.duration || 0;
    entry.totalDurationSec += dur;
    const plays = t.playCount || 0;
    entry.totalPlays += plays;

    if (!entry.topTrack || plays > (entry.topTrack.playCount || 0)) {
      entry.topTrack = t;
    }
    // Prefer higher quality or non-default coverArt if available
    if (t.coverArt && (!entry.coverArt || entry.coverArt.includes('default') || entry.coverArt.includes('placeholder'))) {
      entry.coverArt = t.coverArt;
    }
  }

  const result: ArtistAggregate[] = [];
  for (const entry of map.values()) {
    // Determine dominant genre
    let dominantGenre = 'Various';
    let maxGenreCount = 0;
    for (const [gen, count] of entry.genreCountMap.entries()) {
      if (count > maxGenreCount) {
        maxGenreCount = count;
        dominantGenre = gen;
      }
    }

    const totalSec = entry.totalDurationSec;
    let formattedDuration = '';
    if (totalSec >= 3600) {
      formattedDuration = `${(totalSec / 3600).toFixed(1)} hrs`;
    } else {
      formattedDuration = `${Math.floor(totalSec / 60)} min`;
    }

    const albums = Array.from(entry.albumSet);
    const resolvedCoverArt = entry.coverArt || generateProceduralCoverArt(entry.artist, 'Artist');

    result.push({
      artist: entry.artist,
      coverArt: resolvedCoverArt,
      tracks: entry.tracks,
      albumCount: Math.max(1, albums.length),
      albums,
      totalDurationSec: totalSec,
      formattedDuration,
      totalPlays: entry.totalPlays,
      dominantGenre,
      genres: Array.from(entry.genreCountMap.keys()),
      topTrack: entry.topTrack,
    });
  }

  cachedArtists = result;
  return cachedArtists;
}

export function getGenresAggregate(tracks: Track[]): GenreAggregate[] {
  ensureCacheFreshness(tracks);
  if (cachedGenres) return cachedGenres;

  const map = new Map<string, Track[]>();
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const g = t.genre || 'Other';
    const list = map.get(g);
    if (!list) {
      map.set(g, [t]);
    } else {
      list.push(t);
    }
  }

  cachedGenres = Array.from(map.entries()).map(([genre, tList]) => ({
    genre,
    tracks: tList,
  }));
  return cachedGenres;
}

export function getLibraryMetrics(tracks: Track[], cachedOfflineTrackIds: string[] = []): LibraryMetrics {
  ensureCacheFreshness(tracks);
  if (cachedMetrics) return cachedMetrics;

  let totalDurationSec = 0;
  for (let i = 0; i < tracks.length; i++) {
    totalDurationSec += tracks[i].duration || 0;
  }

  const hours = (totalDurationSec / 3600).toFixed(1);

  cachedMetrics = {
    totalDurationSec,
    formattedTotalTime: `${hours} hrs`,
    totalTracks: tracks.length,
    totalOffline: cachedOfflineTrackIds.length,
  };

  return cachedMetrics;
}

export function getSortedTracks(tracks: Track[], sortBy: string): Track[] {
  ensureCacheFreshness(tracks);
  const hit = sortedCache.get(sortBy);
  if (hit) return hit;

  const copy = [...tracks];
  switch (sortBy) {
    case 'title':
      copy.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case 'artist':
      copy.sort((a, b) => a.artist.localeCompare(b.artist));
      break;
    case 'bpm':
      copy.sort((a, b) => (b.bpm || 0) - (a.bpm || 0));
      break;
    case 'energy':
      copy.sort((a, b) => (b.energy || 0) - (a.energy || 0));
      break;
    case 'duration':
      copy.sort((a, b) => (b.duration || 0) - (a.duration || 0));
      break;
    default:
      break;
  }

  sortedCache.set(sortBy, copy);
  return copy;
}
