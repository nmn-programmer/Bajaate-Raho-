/*
 * Persist the browser library, playlists, cached audio, settings, and related local data in IndexedDB.
 * Own database creation, schema upgrades, and the storage methods used by import and store actions.
 * `audioStorage` is the shared entry point; preserve its database version and upgrade path when changing stored data.
 */

import { Track, Playlist, PlayEvent, RemoteDriveConfig, ApiKeyConfig, AiModelConfig, KeyFailoverLog, CachedIdentification, LocalFolderConfig } from '@/types/audio';
import { notify } from '@/lib/toast';

const DB_NAME = 'bajaate_raho_db_v1';
const DB_VERSION = 5;

export interface CoverStoreEntry {
  key: string; // `${coverKey}:${size}`
  coverKey: string;
  size: 'sm' | 'lg';
  blob: Blob;
  mime: string;
  w: number;
  h: number;
  createdAt: number;
}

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

          // T14a.2: Optimized Cover Art Store (key = `${coverKey}:${size}`)
          if (!db.objectStoreNames.contains('covers')) {
            const coversStore = db.createObjectStore('covers', { keyPath: 'key' });
            coversStore.createIndex('coverKey', 'coverKey', { unique: false });
            coversStore.createIndex('size', 'size', { unique: false });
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
          : 0, // T14a.4: 0 = unknown duration (no false 180s rewriting)
      };
      store.put(cleanTrack);
    }
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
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
              : 0, // T14a.4: 0 = unknown duration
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
        : 0, // T14a.4: 0 = unknown duration
    };
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('tracks', 'readwrite');
      const store = tx.objectStore('tracks');
      store.put(cleanTrack);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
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
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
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
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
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

    // Automatically mark local files as permanent and verified so they are never evicted or deleted
    const permanentFlag = isPermanent || trackId.startsWith('local-file-') || !sourceUrl;
    const verifiedFlag = verified || permanentFlag || trackId.startsWith('local-file-');

    const writeBlob = () => new Promise<void>((resolve, reject) => {
      const tx = db.transaction('audioBlobs', 'readwrite');
      // Request success precedes commit; only report a successful import once
      // the transaction is durable. Aborts must reject, including quota errors.
      tx.oncomplete = () => resolve();
      // Wait for abort: during a bubbling request error tx.error can still be
      // null, which would hide QuotaExceededError and bypass the safe retry.
      tx.onabort = () => reject(tx.error || new Error('Audio storage transaction aborted'));
      tx.objectStore('audioBlobs').put({
        trackId, blob, cachedAt: Date.now(), sourceUrl: sourceUrl || null,
        verified: verifiedFlag, isPermanent: permanentFlag,
      });
    });
    try {
      await writeBlob();
    } catch (err: any) {
      if (err?.name !== 'QuotaExceededError') throw err;
      await this.evictOldestCachedTracks(5);
      // Preserve permanent/verified flags on retry. Propagate failure so the
      // importer cannot publish a track whose only audio copy was never saved.
      await writeBlob();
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
          const isLocal = Boolean(result.isPermanent || trackId.startsWith('local-file-') || !result.sourceUrl);
          resolve({
            blob: result.blob,
            sourceUrl: typeof result.sourceUrl === 'string' ? result.sourceUrl : null,
            verified: result.verified === true || isLocal,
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
  // NOT marked `verified: true` (legacy entries from before provenance tracking).
  // CRITICAL: NEVER returns local files or permanent tracks.
  async getUnverifiedCachedTrackIds(): Promise<string[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('audioBlobs', 'readonly');
      const store = tx.objectStore('audioBlobs');
      const request = store.getAll();
      request.onsuccess = () => {
        const rows = (request.result as Array<{ trackId: string; verified?: boolean; isPermanent?: boolean }>) || [];
        resolve(
          rows
            .filter((r) => r.verified !== true && !r.isPermanent && !r.trackId?.startsWith('local-file-'))
            .map((r) => r.trackId)
        );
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
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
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
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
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

  // --- Persistent Queue & Left-Off Session Methods (T14a.5 — Slim Queue Persistence v2) ---
  private queueSaveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingQueueWrite: (() => Promise<void>) | null = null;
  private queueWaiters: Array<() => void> = [];

  async saveQueueState(data: {
    queue: Track[];
    libraryTrackIds?: Set<string> | string[];
    currentTrackId: string | null;
    currentTime?: number;
    activeTab?: string;
    savedAt?: string;
  }): Promise<void> {
    this.pendingQueueWrite = async () => {
      const db = await this.getDB();
      const librarySet = data.libraryTrackIds
        ? (data.libraryTrackIds instanceof Set ? data.libraryTrackIds : new Set(data.libraryTrackIds))
        : null;

      const queueIds: string[] = [];
      const extras: Record<string, Track> = {};

      for (const track of data.queue || []) {
        if (!track || !track.id) continue;
        queueIds.push(track.id);
        // If track is not part of the main library catalog, store as extra
        if (!librarySet || !librarySet.has(track.id)) {
          extras[track.id] = track;
        }
      }

      const slimPayload = {
        v: 2,
        queueIds,
        currentTrackId: data.currentTrackId,
        currentTime: data.currentTime || 0,
        activeTab: data.activeTab,
        savedAt: data.savedAt || new Date().toISOString(),
        extras,
      };

      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      store.put({ key: 'player_queue_state', value: slimPayload });
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        tx.onerror = () => reject(tx.error);
      });
    };
    return new Promise<void>((resolve) => {
      this.queueWaiters.push(resolve);
      if (this.queueSaveDebounceTimer !== null) return;
      // A steady stream of playback updates must neither starve the write nor
      // strand the promise of a repair/relink whose queue snapshot was superseded.
      this.queueSaveDebounceTimer = setTimeout(async () => {
        this.queueSaveDebounceTimer = null;
        const write = this.pendingQueueWrite;
        this.pendingQueueWrite = null;
        const waiters = this.queueWaiters.splice(0);
        try { await write?.(); }
        catch (error) { console.warn('Queue snapshot could not be saved', error); }
        finally { waiters.forEach((done) => done()); }
      }, 400);
    });
  }

  async getQueueState(): Promise<{
    v?: number;
    queue?: Track[];
    queueIds?: string[];
    currentTrackId: string | null;
    currentTime?: number;
    activeTab?: string;
    savedAt?: string;
    extras?: Record<string, Track>;
  } | null> {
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
  /** Commit an import as one unit. A failed write must not leave playlists or
   * folder configuration pointing to tracks from an uncommitted import. */
  async saveLocalFolderImport(tracks: Track[], folders: LocalFolderConfig[], playlists: Playlist[], guard?: { isCurrent: () => boolean; subscribe: (listener: () => void) => () => void }): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      if (guard && !guard.isCurrent()) { reject(new Error('Folder scan was superseded')); return; }
      const tx = db.transaction(['tracks', 'playlists', 'appConfig'], 'readwrite');
      let stale = false;
      const unsubscribe = guard?.subscribe(() => {
        if (!guard.isCurrent()) { stale = true; try { tx.abort(); } catch {} }
      });
      tx.oncomplete = () => { unsubscribe?.(); resolve(); };
      tx.onerror = () => { unsubscribe?.(); reject(tx.error || new Error('Folder import could not be saved')); };
      tx.onabort = () => { unsubscribe?.(); reject(new Error(stale ? 'Folder scan was superseded' : tx.error?.message || 'Folder import was rolled back')); };
      try {
        const store = tx.objectStore('tracks');
        for (const track of tracks) {
          if (!track?.id) continue;
          store.put({ ...track, title: track.title || 'Untitled', artist: track.artist || 'Unknown Artist',
            duration: Number.isFinite(track.duration) && track.duration > 0 ? Math.round(track.duration * 10) / 10 : 0 });
        }
        const playlistStore = tx.objectStore('playlists');
        for (const playlist of playlists) playlistStore.put(playlist);
        tx.objectStore('appConfig').put({ key: 'local_folders_config', value: folders });
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  }

  async saveLocalFolders(folders: LocalFolderConfig[]): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      store.put({ key: 'local_folders_config', value: folders });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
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

  // --- Listening History & Play Events (Durable Home Recents & Timeframe Stats) ---
  async saveListeningHistoryIds(trackIds: string[]): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      const clean = Array.from(new Set(trackIds.filter(Boolean))).slice(0, 60);
      const request = store.put({ key: 'listening_history_ids', value: clean });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getListeningHistoryIds(): Promise<string[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readonly');
      const store = tx.objectStore('appConfig');
      const request = store.get('listening_history_ids');
      request.onsuccess = () => {
        resolve(Array.isArray(request.result?.value) ? request.result.value : []);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async savePlayEvents(events: PlayEvent[]): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      const clean = (events || [])
        .filter((e) => e && e.trackId && typeof e.playedAt === 'number' && Number.isFinite(e.playedAt))
        .slice(-5000);
      const request = store.put({ key: 'listening_play_events', value: clean });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getPlayEvents(): Promise<PlayEvent[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readonly');
      const store = tx.objectStore('appConfig');
      const request = store.get('listening_play_events');
      request.onsuccess = () => {
        resolve(Array.isArray(request.result?.value) ? request.result.value : []);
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
    listeningHistoryIds: string[];
    playEvents: PlayEvent[];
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
      let listeningHistoryIds: string[] = [];
      let playEvents: PlayEvent[] = [];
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

      const reqHistory = appConfigStore.get('listening_history_ids');
      reqHistory.onsuccess = () => { if (Array.isArray(reqHistory.result?.value)) listeningHistoryIds = reqHistory.result.value; };

      const reqPlayEvents = appConfigStore.get('listening_play_events');
      reqPlayEvents.onsuccess = () => { if (Array.isArray(reqPlayEvents.result?.value)) playEvents = reqPlayEvents.result.value; };

      const reqDrives = drivesStore.getAll();
      reqDrives.onsuccess = () => { remoteDrives = reqDrives.result || []; };

      const reqTracks = tracksStore.getAll();
      reqTracks.onsuccess = () => { tracks = reqTracks.result || []; };

      const reqPlaylists = playlistsStore.getAll();
      reqPlaylists.onsuccess = () => { playlists = reqPlaylists.result || []; };

      const reqBlobs = blobsStore.getAllKeys();
      reqBlobs.onsuccess = () => { cachedTrackIds = (reqBlobs.result as string[]) || []; };

      tx.oncomplete = () => {
        let hydratedQueueState = queueState;
        if (queueState) {
          if (Array.isArray(queueState.queueIds)) {
            const trackMap = new Map((tracks || []).map((t) => [t.id, t]));
            const extras = queueState.extras || {};
            const hydratedQueue: Track[] = queueState.queueIds
              .map((id: string) => trackMap.get(id) || extras[id])
              .filter((t: Track | undefined): t is Track => Boolean(t));
            hydratedQueueState = {
              ...queueState,
              queue: hydratedQueue,
            };
          } else if (!Array.isArray(queueState.queue)) {
            hydratedQueueState = null;
          }
        }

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
          queueState: hydratedQueueState,
          localFolders,
          listeningHistoryIds,
          playEvents,
        });
      };

      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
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

  // --- Optimized Cover Store Methods (T14a.2) ---
  async saveCoverEntry(entry: CoverStoreEntry): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('covers', 'readwrite');
      const store = tx.objectStore('covers');
      const request = store.put(entry);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async saveCoverEntries(entries: CoverStoreEntry[]): Promise<void> {
    if (!entries.length) return;
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('covers', 'readwrite');
      const store = tx.objectStore('covers');
      for (const entry of entries) {
        store.put(entry);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
    });
  }

  async getCoverEntry(key: string): Promise<CoverStoreEntry | null> {
    if (!key) return null;
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('covers')) return null;
      return new Promise((resolve, reject) => {
        const tx = db.transaction('covers', 'readonly');
        const store = tx.objectStore('covers');
        const request = store.get(key);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error);
      });
    } catch {
      return null;
    }
  }

  async getCoverBlob(coverKey: string, size: 'sm' | 'lg' = 'sm'): Promise<Blob | null> {
    if (!coverKey) return null;
    const key = `${coverKey}:${size}`;
    const entry = await this.getCoverEntry(key);
    if (entry && entry.blob) {
      return entry.blob;
    }
    // Fallback if requested size is sm but only lg is available or vice-versa
    if (size === 'sm') {
      const lgEntry = await this.getCoverEntry(`${coverKey}:lg`);
      if (lgEntry && lgEntry.blob) return lgEntry.blob;
    } else {
      const smEntry = await this.getCoverEntry(`${coverKey}:sm`);
      if (smEntry && smEntry.blob) return smEntry.blob;
    }
    return null;
  }

  async hasCover(coverKey: string, size?: 'sm' | 'lg'): Promise<boolean> {
    if (!coverKey) return false;
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('covers')) return false;
      return new Promise((resolve) => {
        const tx = db.transaction('covers', 'readonly');
        const store = tx.objectStore('covers');
        if (size) {
          const request = store.get(`${coverKey}:${size}`);
          request.onsuccess = () => resolve(Boolean(request.result));
          request.onerror = () => resolve(false);
        } else {
          const index = store.index('coverKey');
          const request = index.get(coverKey);
          request.onsuccess = () => resolve(Boolean(request.result));
          request.onerror = () => resolve(false);
        }
      });
    } catch {
      return false;
    }
  }

  async deleteCover(coverKey: string): Promise<void> {
    if (!coverKey) return;
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('covers')) return;
      return new Promise((resolve, reject) => {
        const tx = db.transaction('covers', 'readwrite');
        const store = tx.objectStore('covers');
        store.delete(`${coverKey}:sm`);
        store.delete(`${coverKey}:lg`);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('deleteCover error:', err);
    }
  }

  /** Remove only orphaned cover entries. Referenced thumbnails may be the
   * sole copy of migrated artwork and must not be deleted. */
  async clearCovers(): Promise<{ removed: number; coverKeys: string[] }> {
    const db = await this.getDB();
    if (!db.objectStoreNames.contains('covers')) return { removed: 0, coverKeys: [] };
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['tracks', 'covers'], 'readwrite');
      const tracksRequest = tx.objectStore('tracks').getAll();
      const deletedKeys = new Set<string>();
      let removed = 0;
      tracksRequest.onsuccess = () => {
        const referenced = new Set((tracksRequest.result as Track[]).map((track) => track?.coverKey).filter(Boolean));
        const cursorRequest = tx.objectStore('covers').openCursor();
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result;
          if (!cursor) return;
          const key = cursor.value?.coverKey;
          if (typeof key === 'string' && !referenced.has(key)) {
            cursor.delete();
            deletedKeys.add(key);
            removed++;
          }
          cursor.continue();
        };
      };
      tx.oncomplete = () => resolve({ removed, coverKeys: [...deletedKeys] });
      tx.onerror = () => reject(tx.error || new Error('Could not clear unused thumbnails'));
      tx.onabort = () => reject(tx.error || new Error('Thumbnail cleanup was aborted'));
    });
  }

  async clearOldCoverCache(_maxAgeDays?: number): Promise<void> {
    await this.clearCovers();
  }

  async getCoversCount(): Promise<number> {
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('covers')) return 0;
      return new Promise((resolve) => {
        const tx = db.transaction('covers', 'readonly');
        const store = tx.objectStore('covers');
        const request = store.count();
        request.onsuccess = () => resolve(request.result || 0);
        request.onerror = () => resolve(0);
      });
    } catch {
      return 0;
    }
  }

  // --- Bulk Methods for Backup & Restore Export / Import ---
  async getAllAudioBlobEntries(): Promise<Array<{ trackId: string; blob: Blob; cachedAt?: number; sourceUrl?: string | null; verified?: boolean; isPermanent?: boolean }>> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('audioBlobs', 'readonly');
      const store = tx.objectStore('audioBlobs');
      const request = store.getAll();
      request.onsuccess = () => resolve((request.result as Array<{ trackId: string; blob: Blob; cachedAt?: number; sourceUrl?: string | null; verified?: boolean; isPermanent?: boolean }>) || []);
      request.onerror = () => reject(request.error);
    });
  }

  async saveAudioBlobsBatch(entries: Array<{ trackId: string; blob: Blob; cachedAt?: number; sourceUrl?: string | null; verified?: boolean; isPermanent?: boolean }>): Promise<void> {
    if (!entries.length) return;
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('audioBlobs', 'readwrite');
      const store = tx.objectStore('audioBlobs');
      for (const item of entries) {
        if (!item || !item.trackId || !item.blob) continue;
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
    });
  }

  async getAllCoverEntries(): Promise<CoverStoreEntry[]> {
    const db = await this.getDB();
    if (!db.objectStoreNames.contains('covers')) return [];
    return new Promise((resolve, reject) => {
      const tx = db.transaction('covers', 'readonly');
      const store = tx.objectStore('covers');
      const request = store.getAll();
      request.onsuccess = () => resolve((request.result as CoverStoreEntry[]) || []);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllAppConfigs(): Promise<Array<{ key: string; value: any }>> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readonly');
      const store = tx.objectStore('appConfig');
      const request = store.getAll();
      request.onsuccess = () => resolve((request.result as Array<{ key: string; value: any }>) || []);
      request.onerror = () => reject(request.error);
    });
  }

  async saveAppConfigsBatch(entries: Array<{ key: string; value: any }>): Promise<void> {
    if (!entries.length) return;
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('appConfig', 'readwrite');
      const store = tx.objectStore('appConfig');
      for (const item of entries) {
        if (!item || !item.key) continue;
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
    });
  }

  async getAllFingerprints(): Promise<any[]> {
    const db = await this.getDB();
    if (!db.objectStoreNames.contains('fingerprintCache')) return [];
    return new Promise((resolve, reject) => {
      const tx = db.transaction('fingerprintCache', 'readonly');
      const store = tx.objectStore('fingerprintCache');
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async saveFingerprintsBatch(items: any[]): Promise<void> {
    if (!items.length) return;
    const db = await this.getDB();
    if (!db.objectStoreNames.contains('fingerprintCache')) return;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('fingerprintCache', 'readwrite');
      const store = tx.objectStore('fingerprintCache');
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
    });
  }

  async getAllSmartIdEntries(): Promise<any[]> {
    const db = await this.getDB();
    if (!db.objectStoreNames.contains('smartIdCache')) return [];
    return new Promise((resolve, reject) => {
      const tx = db.transaction('smartIdCache', 'readonly');
      const store = tx.objectStore('smartIdCache');
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async saveSmartIdEntriesBatch(items: any[]): Promise<void> {
    if (!items.length) return;
    const db = await this.getDB();
    if (!db.objectStoreNames.contains('smartIdCache')) return;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('smartIdCache', 'readwrite');
      const store = tx.objectStore('smartIdCache');
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
    });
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
