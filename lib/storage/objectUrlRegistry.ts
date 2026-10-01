/**
 * Ephemeral Object URL Registry for deterministic memory cleanup and garbage collection.
 * Tracks all active blob: URLs allocated across local file imports, offline caches,
 * and audio sessions, guaranteeing clean revocation on deletion, replacement, or unload.
 */
class ObjectUrlRegistry {
  private trackBlobUrls = new Map<string, Set<string>>();
  private allUrls = new Set<string>();

  /**
   * Registers or creates a tracked Object URL from a Blob or File.
   */
  public create(blob: Blob | File, trackId?: string): string {
    if (typeof window === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
      return '';
    }
    const url = URL.createObjectURL(blob);
    this.allUrls.add(url);

    if (trackId) {
      let set = this.trackBlobUrls.get(trackId);
      if (!set) {
        set = new Set();
        this.trackBlobUrls.set(trackId, set);
      }
      set.add(url);
    }
    return url;
  }

  /**
   * Registers an already created object URL with a track identifier.
   */
  public register(url: string, trackId?: string) {
    if (!url || !url.startsWith('blob:')) return;
    this.allUrls.add(url);
    if (trackId) {
      let set = this.trackBlobUrls.get(trackId);
      if (!set) {
        set = new Set();
        this.trackBlobUrls.set(trackId, set);
      }
      set.add(url);
    }
  }

  /**
   * Systematically revokes a single Object URL.
   */
  public revoke(url: string | null | undefined) {
    if (!url || typeof URL === 'undefined' || !URL.revokeObjectURL) return;
    if (this.allUrls.has(url)) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
      this.allUrls.delete(url);
      for (const set of this.trackBlobUrls.values()) {
        set.delete(url);
      }
    } else if (url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
  }

  /**
   * Revokes all Object URLs associated with a specific track.
   */
  public revokeTrackUrls(trackId: string) {
    const urls = this.trackBlobUrls.get(trackId);
    if (urls) {
      for (const u of urls) {
        try {
          URL.revokeObjectURL(u);
        } catch {}
        this.allUrls.delete(u);
      }
      this.trackBlobUrls.delete(trackId);
    }
  }

  /**
   * Completely flushes and revokes all tracked Object URLs (called on beforeunload).
   */
  public revokeAll() {
    for (const url of this.allUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
    this.allUrls.clear();
    this.trackBlobUrls.clear();
  }
}

export const objectUrlRegistry = new ObjectUrlRegistry();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    objectUrlRegistry.revokeAll();
  });
}
