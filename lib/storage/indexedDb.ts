import { Track, Playlist, RemoteDriveConfig, ApiKeyConfig, AiModelConfig, KeyFailoverLog, CachedIdentification, LocalFolderConfig } from '@/types/audio';
import { notify } from '@/lib/toast';

const DB_NAME = 'bajaate_raho_db_v1';
const DB_VERSION = 4;

export class AudioStorageDB {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private getDB(): Promise<IDBDatabase> {
    if (typeof window === 'undefined') {
      return Promise.reject(new Error('IndexedDB is only available in browser'));
    }

    if (!this.dbPromise) {
      this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
          const db = (event.target as IDBOpenDBRequest).result;

          // Tracks store
          if (!db.objectStoreNames.contains('tracks')) {
            const trackStore = db.createObjectStore('tracks', { keyPath: 'id' });
            trackStore.createIndex('source', 'source', { unique: false });
            trackStore.createIndex('artist', 'artist', { unique: false });
            trackStore.createIndex('album', 'album', { unique: false });
          }

          // Audio Blobs for offline caching
          if (!db.objectStoreNames.contains('audioBlobs')) {
            db.createObjectStore('audioBlobs', { keyPath: 'trackId' });
          }

          // Playlists store
          if (!db.objectStoreNames.contains('playlists')) {
            db.createObjectStore('playlists', { keyPath: 'id' });
          }

          // Remote drives store
          if (!db.objectStoreNames.contains('remoteDrives')) {
            db.createObjectStore('remoteDrives', { keyPath: 'id' });
          }

          // App Settings & API Keys store
          if (!db.objectStoreNames.contains('appConfig')) {
            db.createObjectStore('appConfig', { keyPath: 'key' });
          }

          // Failover logs
          if (!db.objectStoreNames.contains('failoverLogs')) {
            const logStore = db.createObjectStore('failoverLogs', { keyPath: 'id' });
            logStore.createIndex('timestamp', 'timestamp', { unique: false });
          }

          // Fingerprint & Smart Identification Cache (Pillar 5)
          if (!db.objectStoreNames.contains('fingerprintCache')) {
            const fpStore = db.createObjectStore('fingerprintCache', { keyPath: 'fingerprintHash' });
            fpStore.createIndex('durationSec', 'durationSec', { unique: false });
            fpStore.createIndex('timestamp', 'timestamp', { unique: false });
          }

          // Smart Identification Engine Cache (MD5 key-indexed)
          if (!db.objectStoreNames.contains('smartIdCache')) {
            const smartStore = db.createObjectStore('smartIdCache', { keyPath: 'cacheKey' });
            smartStore.createIndex('artist', 'artist', { unique: false });
            smartStore.createIndex('title', 'title', { unique: false });
            smartStore.createIndex('timestamp', 'timestamp', { unique: false });
          }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => {
          this.dbPromise = null;
          reject(request.error);
        };
        request.onblocked = () => {
          this.dbPromise = null;
          console.warn('[IndexedDB] Connection blocked by another tab');
        };
      }).catch((err) => {
        this.dbPromise = null;
        throw err;
      });
    }

    return this.dbPromise;
  }

  // --- Track Methods ---
  async saveTracks(tracks: Track[]): Promise<void> {
    const db = await this.getDB();
    const tx = db.transaction('tracks', 'readwrite');
    const store = tx.objectStore('tracks');
    for (const track of tracks) {
      if (!track || !track.id) continue;
      const cleanTrack: Track = {
        ...track,
        title: track.title || 'Untitled',
        artist: track.artist || 'Unknown Artist',
        duration: (typeof track.duration === 'number' && isFinite(track.duration) && track.duration > 0)
          ? Math.round(track.duration * 10) / 10
          : 180,
      };
      store.put(cleanTrack);
    }
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async getAllTracks(): Promise<Track[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('tracks', 'readonly');
      const store = tx.objectStore('tracks');
      const request = store.getAll();
      request.onsuccess = () => {
        const raw = (request.result as Track[]) || [];
        const sanitized = raw
          .filter((t): t is Track => Boolean(t && typeof t === 'object' && t.id))
          .map((t) => ({
            ...t,
            title: t.title || 'Untitled',
            artist: t.artist || 'Unknown Artist',
            duration: (typeof t.duration === 'number' && isFinite(t.duration) && t.duration > 0)
              ? Math.round(t.duration * 10) / 10
              : 180,
          }));
        resolve(sanitized);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async updateTrack(track: Track): Promise<void> {
    if (!track || !track.id) return;
    const cleanTrack: Track = {
      ...track,
      title: track.title || 'Untitled',
      artist: track.artist || 'Unknown Artist',
      duration: (typeof track.duration === 'number' && isFinite(track.duration) && track.duration > 0)
        ? Math.round(track.duration * 10) / 10
        : 180,
    };
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('tracks', 'readwrite');
      const store = tx.objectStore('tracks');
      const request = store.put(cleanTrack);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async deleteTrack(trackId: string): Promise<void> {
    const db = await this.getDB();
    const tx = db.transaction(['tracks', 'audioBlobs'], 'readwrite');
    tx.objectStore('tracks').delete(trackId);
    tx.objectStore('audioBlobs').delete(trackId);
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async deleteBatchTracks(trackIds: string[]): Promise<void> {
    if (!trackIds || trackIds.length === 0) return;
    const db = await this.getDB();
    const tx = db.transaction(['tracks', 'audioBlobs'], 'readwrite');
    const tracksStore = tx.objectStore('tracks');
    const blobsStore = tx.objectStore('audioBlobs');
    trackIds.forEach((id) => {
      tracksStore.delete(id);
      blobsStore.delete(id);
    });
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  // --- Audio Blob Offline Cache Methods with LRU Eviction & Quota Boundaries ---
  private readonly MAX_CACHED_TRACKS = 1000;

  async evictOldestCachedTracks(countToEvict: number = 1): Promise<void> {
    if (countToEvict <= 0) return;
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('audioBlobs', 'readwrite');
      const store = tx.objectStore('audioBlobs');
      const request = store.getAll();
      request.onsuccess = () => {
        const rows = (request.result as Array<{ trackId: string; cachedAt?: number; isPermanent?: boolean; sourceUrl?: string }>) || [];
        // CRITICAL: NEVER evict user's locally imported audio files or permanently saved tracks!
        const evictableRows = rows.filter((r) => !r.isPermanent && !r.trackId?.startsWith('local-file-') && r.sourceUrl);
        evictableRows.sort((a, b) => (a.cachedAt || 0) - (b.cachedAt || 0));
        const toDelete = evictableRows.slice(0, countToEvict);
        toDelete.forEach((item) => store.delete(item.trackId));
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  // `sourceUrl`/`verified` record provenance so a cached blob can be trusted (or
  // invalidated) later instead of being treated as correct just because it exists.
  async cacheTrackAudio(
    trackId: string,
    blob: Blob,
    sourceUrl?: string,
    verified: boolean = true,
    isPermanent: boolean = false
  ): Promise<void> {
    const db = await this.getDB();

    // Check storage quota and evict LRU if usage is high (>85%) or track count reaches maximum boundary
    try {
      if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
        const estimate = await navigator.storage.estimate();
        const usageRatio = estimate.usage && estimate.quota ? estimate.usage / estimate.quota : 0;
        if (usageRatio > 0.85) {
          await this.evictOldestCachedTracks(5);
        }
      }
    } catch {
      // Storage estimation fallback
    }

    const cachedKeys = await this.getCachedTrackIds();
    if (cachedKeys.length >= this.MAX_CACHED_TRACKS) {
      await this.evictOldestCachedTracks(cachedKeys.length - this.MAX_CACHED_TRACKS + 1);
    }

    // Automatically mark local files as permanent so they are never evicted
    const permanentFlag = isPermanent || trackId.startsWith('local-file-') || !sourceUrl;

    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('audioBlobs', 'readwrite');
        const store = tx.objectStore('audioBlobs');
        const request = store.put({
          trackId,
          blob,
          cachedAt: Date.now(),
          sourceUrl: sourceUrl || null,
          verified,
          isPermanent: permanentFlag,
        });
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } catch (err: any) {
      if (err?.name === 'QuotaExceededError') {
        console.warn('IndexedDB QuotaExceededError encountered. Evicting 5 oldest offline blobs and retrying...');
        await this.evictOldestCachedTracks(5);
        try {
          const txRetry = db.transaction('audioBlobs', 'readwrite');
          const storeRetry = txRetry.objectStore('audioBlobs');
          storeRetry.put({ trackId, blob, cachedAt: Date.now(), sourceUrl: sourceUrl || null, verified });
          await new Promise<void>((resolve, reject) => {
            txRetry.oncomplete = () => resolve();
            txRetry.onerror = () => reject(txRetry.error);
          });
        } catch {
          notify.error(
            'Storage Limit Reached',
            'Browser storage is full. Clear older cached songs in the Offline Vault to free up space.'
          );
        }
      } else {
        throw err;
      }
    }
  }

  async getCachedTrackAudio(trackId: string): Promise<Blob | null> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('audioBlobs', 'readwrite');
      const store = tx.objectStore('audioBlobs');
      const request = store.get(trackId);
      request.onsuccess = () => {
        if (request.result && request.result.blob) {
          // Touch access timestamp for LRU tracking
          try {
            store.put({ ...request.result, cachedAt: Date.now() });
          } catch {}
          resolve(request.result.blob);
        } else {
          resolve(null);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  // Returns the blob plus its provenance so callers can refuse to trust an
  // unverified/legacy cache entry (e.g. one written before provenance tracking
  // existed, or one written by a fallback chain that never actually confirmed
  // it fetched the right track's audio).
  async getCachedTrackAudioEntry(trackId: string): Promise<{ blob: Blob; sourceUrl: string | null; verified: boolean } | null> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('audioBlobs', 'readonly');
      const store = tx.objectStore('audioBlobs');
      const request = store.get(trackId);
      request.onsuccess = () => {
        const result = request.result;
        if (result && result.blob) {
          resolve({
            blob: result.blob,
            sourceUrl: typeof result.sourceUrl === 'string' ? result.sourceUrl : null,
            // Legacy entries (cached before this field existed) have `verified === undefined`.
            // Treat those as untrusted rather than silently assuming they're fine.
            verified: result.verified === true,
          });
        } else {
          resolve(null);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  async removeCachedTrackAudio(trackId: string): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('audioBlobs', 'readwrite');
      const store = tx.objectStore('audioBlobs');
      const request = store.delete(trackId);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getCachedTrackIds(): Promise<string[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('audioBlobs', 'readonly');
      const store = tx.objectStore('audioBlobs');
      const request = store.getAllKeys();
      request.onsuccess = () => resolve((request.result as string[]) || []);
      request.onerror = () => reject(request.error);
    });
  }

  // One-time migration helper: returns the trackIds of cached audio blobs that are
  // NOT marked `verified: true` (legacy entries from before provenance tracking, or
  // ones written by a fallback chain that never confirmed it fetched the right
  // track's audio). Reads only the small metadata fields, not the blob bytes.
  async getUnverifiedCachedTrackIds(): Promise<string[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('audioBlobs', 'readonly');
      const store = tx.objectStore('audioBlobs');
      const request = store.getAll();
      request.onsuccess = () => {
        const rows = (request.result as Array<{ trackId: string; verified?: boolean }>) || [];
        resolve(rows.filter((r) => r.verified !== true).map((r) => r.trackId));
      };
      request.onerror = () => reject(request.error);
    });
  }

  // --- Playlists Methods ---
  async savePlaylists(playlists: Playlist[]): Promise<void> {
    const db = await this.getDB();
    const tx = db.transaction('playlists', 'readwrite');
    const store = tx.objectStore('playlists');
    for (const pl of playlists) {
      store.put(pl);
    }
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async getAllPlaylists(): Promise<Playlist[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('playlists', 'readonly');
      const store = tx.objectStore('playlists');
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async deletePlaylist(id: string): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('playlists', 'readwrite');
      const store = tx.objectStore('playlists');
      const request = store.delete(id);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  // --- Remote Drives Methods ---
  async saveRemoteDrives(drives: RemoteDriveConfig[]): Promise<void> {
    const db = await this.getDB();
    const tx = db.transaction('remoteDrives', 'readwrite');
    const store = tx.objectStore('remoteDrives');
    for (const drive of drives) {
      store.put(drive);
    }
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async getAllRemoteDrives(): Promise<RemoteDriveConfig[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('remoteDrives', 'readonly');
      const store = tx.objectStore('remoteDrives');
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async deleteRemoteDrive(id: string): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('remoteDrives', 'readwrite');
      const store = tx.objectStore('remoteDrives');
      const request = store.delete(id);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  // --- Key Management & Config Store ---
  async isStorageInitialized(): Promise<boolean> {
    const db = await this.getDB();
    return new Promise((resolve) => {
      const tx = db.transaction('appConfig', 'readonly');
      const store = tx.objectStore('appConfig');
      const request = store.get('storage_initialized');
      request.onsuccess = () => {
        resolve(Boolean(request.result && request.result.value));
      };
      request.onerror = () => resolve(false);
    });
  }

  async setStorageInitialized(): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      const request = store.put({ key: 'storage_initialized', value: true });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async saveApiKeyConfig(config: ApiKeyConfig): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      const request = store.put({ key: 'api_keys_config', value: config });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getApiKeyConfig(): Promise<ApiKeyConfig | null> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readonly');
      const store = tx.objectStore('appConfig');
      const request = store.get('api_keys_config');
      request.onsuccess = () => {
        if (request.result && request.result.value) {
          resolve(request.result.value);
        } else {
          resolve(null);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  async saveAiModelConfig(config: AiModelConfig): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      const request = store.put({ key: 'ai_model_config', value: config });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getAiModelConfig(): Promise<AiModelConfig | null> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readonly');
      const store = tx.objectStore('appConfig');
      const request = store.get('ai_model_config');
      request.onsuccess = () => {
        if (request.result && request.result.value) {
          resolve(request.result.value);
        } else {
          resolve(null);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  async saveAudioSettings(settings: any): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      const request = store.put({ key: 'audio_engine_settings', value: settings });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getAudioSettings(): Promise<any | null> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readonly');
      const store = tx.objectStore('appConfig');
      const request = store.get('audio_engine_settings');
      request.onsuccess = () => {
        if (request.result && request.result.value) {
          resolve(request.result.value);
        } else {
          resolve(null);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  async saveCustomizationSettings(settings: any): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      const request = store.put({ key: 'customization_settings', value: settings });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getCustomizationSettings(): Promise<any | null> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readonly');
      const store = tx.objectStore('appConfig');
      const request = store.get('customization_settings');
      request.onsuccess = () => {
        if (request.result && request.result.value) {
          resolve(request.result.value);
        } else {
          resolve(null);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  // --- Persistent Queue & Left-Off Session Methods ---
  async saveQueueState(data: { queue: Track[]; currentTrackId: string | null; currentTime?: number; activeTab?: string; savedAt?: string }): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      const request = store.put({ key: 'player_queue_state', value: data });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getQueueState(): Promise<{ queue: Track[]; currentTrackId: string | null; currentTime?: number; activeTab?: string; savedAt?: string } | null> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readonly');
      const store = tx.objectStore('appConfig');
      const request = store.get('player_queue_state');
      request.onsuccess = () => {
        if (request.result && request.result.value) {
          resolve(request.result.value);
        } else {
          resolve(null);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  // --- Local Tracked Device Folders ---
  async saveLocalFolders(folders: LocalFolderConfig[]): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      const request = store.put({ key: 'local_folders_config', value: folders });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getLocalFolders(): Promise<LocalFolderConfig[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readonly');
      const store = tx.objectStore('appConfig');
      const request = store.get('local_folders_config');
      request.onsuccess = () => {
        if (request.result && request.result.value) {
          resolve(request.result.value);
        } else {
          resolve([]);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getAppConfig<T = any>(key: string): Promise<T | null> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readonly');
      const store = tx.objectStore('appConfig');
      const request = store.get(key);
      request.onsuccess = () => {
        if (request.result && typeof request.result.value !== 'undefined') {
          resolve(request.result.value);
        } else {
          resolve(null);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  async setAppConfig(key: string, value: any): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      const request = store.put({ key, value });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  // --- Recent Searches (PB-04 / Spotlight) ---
  async saveRecentSearches(searches: string[]): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      const clean = searches.slice(0, 8);
      const request = store.put({ key: 'recent_searches', value: clean });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getRecentSearches(): Promise<string[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readonly');
      const store = tx.objectStore('appConfig');
      const request = store.get('recent_searches');
      request.onsuccess = () => {
        if (request.result && Array.isArray(request.result.value)) {
          resolve(request.result.value);
        } else {
          resolve([]);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  // --- Batched Initial State Load ---
  async getInitialAppState(): Promise<{
    isInitialized: boolean;
    apiKeyConfig: ApiKeyConfig | null;
    aiModelConfig: AiModelConfig | null;
    remoteDrives: RemoteDriveConfig[];
    tracks: Track[];
    playlists: Playlist[];
    cachedTrackIds: string[];
    audioSettings: any | null;
    customizationSettings: any | null;
    queueState: { queue: Track[]; currentTrackId: string | null; currentTime?: number; activeTab?: string; savedAt?: string } | null;
    localFolders: LocalFolderConfig[];
  }> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['appConfig', 'tracks', 'playlists', 'remoteDrives', 'audioBlobs'], 'readonly');

      const appConfigStore = tx.objectStore('appConfig');
      const tracksStore = tx.objectStore('tracks');
      const playlistsStore = tx.objectStore('playlists');
      const drivesStore = tx.objectStore('remoteDrives');
      const blobsStore = tx.objectStore('audioBlobs');

      let isInitialized = false;
      let apiKeyConfig: ApiKeyConfig | null = null;
      let aiModelConfig: AiModelConfig | null = null;
      let audioSettings: any = null;
      let customizationSettings: any = null;
      let queueState: any = null;
      let localFolders: LocalFolderConfig[] = [];
      let remoteDrives: RemoteDriveConfig[] = [];
      let tracks: Track[] = [];
      let playlists: Playlist[] = [];
      let cachedTrackIds: string[] = [];

      const reqInit = appConfigStore.get('storage_initialized');
      reqInit.onsuccess = () => { isInitialized = Boolean(reqInit.result && reqInit.result.value); };

      const reqKeys = appConfigStore.get('api_keys_config');
      reqKeys.onsuccess = () => { if (reqKeys.result?.value) apiKeyConfig = reqKeys.result.value; };

      const reqAiModel = appConfigStore.get('ai_model_config');
      reqAiModel.onsuccess = () => { if (reqAiModel.result?.value) aiModelConfig = reqAiModel.result.value; };

      const reqAudio = appConfigStore.get('audio_engine_settings');
      reqAudio.onsuccess = () => { if (reqAudio.result?.value) audioSettings = reqAudio.result.value; };

      const reqCust = appConfigStore.get('customization_settings');
      reqCust.onsuccess = () => { if (reqCust.result?.value) customizationSettings = reqCust.result.value; };

      const reqQueue = appConfigStore.get('player_queue_state');
      reqQueue.onsuccess = () => { if (reqQueue.result?.value) queueState = reqQueue.result.value; };

      const reqFolders = appConfigStore.get('local_folders_config');
      reqFolders.onsuccess = () => { if (reqFolders.result?.value) localFolders = reqFolders.result.value; };

      const reqDrives = drivesStore.getAll();
      reqDrives.onsuccess = () => { remoteDrives = reqDrives.result || []; };

      const reqTracks = tracksStore.getAll();
      reqTracks.onsuccess = () => { tracks = reqTracks.result || []; };

      const reqPlaylists = playlistsStore.getAll();
      reqPlaylists.onsuccess = () => { playlists = reqPlaylists.result || []; };

      const reqBlobs = blobsStore.getAllKeys();
      reqBlobs.onsuccess = () => { cachedTrackIds = (reqBlobs.result as string[]) || []; };

      tx.oncomplete = () => {
        resolve({
          isInitialized,
          apiKeyConfig,
          aiModelConfig,
          remoteDrives,
          tracks,
          playlists,
          cachedTrackIds,
          audioSettings,
          customizationSettings,
          queueState,
          localFolders,
        });
      };

      tx.onerror = () => reject(tx.error);
    });
  }

  // --- Logs ---
  async addFailoverLog(log: KeyFailoverLog): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('failoverLogs', 'readwrite');
      const store = tx.objectStore('failoverLogs');
      const request = store.put(log);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getFailoverLogs(): Promise<KeyFailoverLog[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('failoverLogs', 'readonly');
      const store = tx.objectStore('failoverLogs');
      const request = store.getAll();
      request.onsuccess = () => {
        const logs = request.result || [];
        logs.sort((a: KeyFailoverLog, b: KeyFailoverLog) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
        resolve(logs);
      };
      request.onerror = () => reject(request.error);
    });
  }

  // --- Fingerprint & Smart Identification Cache (Pillar 5) ---
  async cacheSongIdentification(item: CachedIdentification): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('fingerprintCache', 'readwrite');
      const store = tx.objectStore('fingerprintCache');
      const request = store.put(item);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getCachedIdentification(fingerprintHash: string): Promise<CachedIdentification | null> {
    if (!fingerprintHash) return null;
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('fingerprintCache', 'readonly');
      const store = tx.objectStore('fingerprintCache');
      const request = store.get(fingerprintHash);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  async findCachedIdentification(
    fingerprint: string,
    durationSec: number,
    toleranceSec: number = 3
  ): Promise<CachedIdentification | null> {
    if (!fingerprint) return null;
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('fingerprintCache', 'readonly');
      const store = tx.objectStore('fingerprintCache');
      const request = store.getAll();
      request.onsuccess = () => {
        const list: CachedIdentification[] = request.result || [];
        // Match by exact fingerprint or duration within tolerance
        const match = list.find((item) => {
          if (item.fingerprint === fingerprint) return true;
          const durDiff = Math.abs(item.durationSec - durationSec);
          return durDiff <= toleranceSec && item.fingerprint.slice(0, 32) === fingerprint.slice(0, 32);
        });
        resolve(match || null);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async clearFingerprintCache(): Promise<void> {
    const db = await this.getDB();
    if (!db.objectStoreNames.contains('fingerprintCache')) return;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('fingerprintCache', 'readwrite');
      const store = tx.objectStore('fingerprintCache');
      const request = store.clear();
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getFingerprintCacheCount(): Promise<number> {
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('fingerprintCache')) return 0;
      return new Promise((resolve, reject) => {
        const tx = db.transaction('fingerprintCache', 'readonly');
        const store = tx.objectStore('fingerprintCache');
        const request = store.count();
        request.onsuccess = () => resolve(request.result || 0);
        request.onerror = () => resolve(0);
      });
    } catch {
      return 0;
    }
  }

  async clearAudioCache(): Promise<void> {
    const db = await this.getDB();
    if (!db.objectStoreNames.contains('audioBlobs')) return;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('audioBlobs', 'readwrite');
      const store = tx.objectStore('audioBlobs');
      const request = store.clear();
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  // --- Smart Identification Cache Methods (Stage 5) ---
  async cacheSmartIdentification(entry: {
    cacheKey: string;
    artist: string;
    title: string;
    durationSec?: number;
    result: any;
    timestamp: number;
  }): Promise<void> {
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('smartIdCache')) return;
      return new Promise((resolve, reject) => {
        const tx = db.transaction('smartIdCache', 'readwrite');
        const store = tx.objectStore('smartIdCache');
        const request = store.put(entry);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } catch (err) {
      console.warn('Could not cache smart identification in IndexedDB:', err);
    }
  }

  async getCachedSmartIdentification(cacheKey: string): Promise<any | null> {
    if (!cacheKey) return null;
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('smartIdCache')) return null;
      return new Promise((resolve, reject) => {
        const tx = db.transaction('smartIdCache', 'readonly');
        const store = tx.objectStore('smartIdCache');
        const request = store.get(cacheKey);
        request.onsuccess = () => {
          const entry = request.result;
          resolve(entry?.result || null);
        };
        request.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  async clearSmartIdCache(): Promise<void> {
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('smartIdCache')) return;
      return new Promise((resolve, reject) => {
        const tx = db.transaction('smartIdCache', 'readwrite');
        const store = tx.objectStore('smartIdCache');
        const request = store.clear();
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } catch (err) {
      console.warn('clearSmartIdCache error:', err);
    }
  }

  async getSmartIdCacheCount(): Promise<number> {
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('smartIdCache')) return 0;
      return new Promise((resolve, reject) => {
        const tx = db.transaction('smartIdCache', 'readonly');
        const store = tx.objectStore('smartIdCache');
        const request = store.count();
        request.onsuccess = () => resolve(request.result || 0);
        request.onerror = () => resolve(0);
      });
    } catch {
      return 0;
    }
  }

  // --- Total Factory Wipe / Purge All Storage ---
  async wipeEntireDatabase(): Promise<void> {
    if (typeof window === 'undefined') return;

    try {
      // 1. If DB is currently open, try to clear all object stores first
      if (this.dbPromise) {
        try {
          const db = await this.dbPromise;
          const storeNames = Array.from(db.objectStoreNames);
          if (storeNames.length > 0) {
            const tx = db.transaction(storeNames, 'readwrite');
            for (const storeName of storeNames) {
              try {
                tx.objectStore(storeName).clear();
              } catch {}
            }
            await new Promise<void>((resolve) => {
              tx.oncomplete = () => resolve();
              tx.onerror = () => resolve();
              tx.onabort = () => resolve();
            });
          }
          db.close();
        } catch (err) {
          console.warn('Non-fatal error clearing stores before DB delete:', err);
        }
      }

      this.dbPromise = null;

      // 2. Delete the main IndexedDB database
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase(DB_NAME);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });

      // 3. Scan for any legacy or extra databases and delete if supported
      if ('databases' in indexedDB && typeof indexedDB.databases === 'function') {
        try {
          const dbs = await indexedDB.databases();
          for (const d of dbs) {
            if (d.name && (d.name.includes('bajaate') || d.name.includes('audio') || d.name.includes('applet'))) {
              try {
                indexedDB.deleteDatabase(d.name);
              } catch {}
            }
          }
        } catch {}
      }
    } catch (err) {
      console.warn('Error during IndexedDB wipe:', err);
    }
  }
}

export const audioStorage = new AudioStorageDB();
