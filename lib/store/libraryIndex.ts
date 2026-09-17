import { Track } from '@/types/audio';

export interface AlbumAggregate {
  album: string;
  artist: string;
  coverArt: string;
  tracks: Track[];
}

export interface ArtistAggregate {
  artist: string;
  coverArt: string;
  tracks: Track[];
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
    const albumName = t.album || 'Single Releases';
    const existing = map.get(albumName);
    if (!existing) {
      map.set(albumName, {
        album: albumName,
        artist: t.artist || 'Various Artists',
        coverArt: t.coverArt,
        tracks: [t],
      });
    } else {
      existing.tracks.push(t);
    }
  }

  cachedAlbums = Array.from(map.values());
  return cachedAlbums;
}

export function getArtistsAggregate(tracks: Track[]): ArtistAggregate[] {
  ensureCacheFreshness(tracks);
  if (cachedArtists) return cachedArtists;

  const map = new Map<string, ArtistAggregate>();
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const artistName = t.artist || 'Unknown Artist';
    const existing = map.get(artistName);
    if (!existing) {
      map.set(artistName, {
        artist: artistName,
        coverArt: t.coverArt,
        tracks: [t],
      });
    } else {
      existing.tracks.push(t);
    }
  }

  cachedArtists = Array.from(map.values());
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
