/*
 * Provide initial catalog logic for data.
 * Keep this data behavior reusable across the app.
 * Uses `types/audio.ts`.
 */

import { Track, RemoteDriveConfig, ApiKeyConfig, Playlist } from '@/types/audio';

export const INITIAL_REMOTE_DRIVES: RemoteDriveConfig[] = [];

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

// Clean initial tracks: empty by default for production publishing
export const INITIAL_TRACKS: Track[] = [];

export const INITIAL_PLAYLISTS: Playlist[] = [
  {
    id: 'pl-favorites',
    name: 'Favorites',
    description: 'Your collection of liked songs',
    coverArt: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=80',
    trackIds: [],
    isSystem: true,
    isFavorites: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];
