/*
 * Describe and guard features that require a live network connection.
 * Shared by workspace controls and store actions so offline behavior stays consistent.
 */

import { notify } from '@/lib/toast';

export type OnlineFeature =
  | 'ai-playlist'
  | 'smart-identification'
  | 'remote-storage'
  | 'synced-lyrics'
  | 'artwork-lookup'
  | 'api-verification';

const OFFLINE_REASONS: Record<OnlineFeature, string> = {
  'ai-playlist': 'AI playlist generation needs an internet connection. Your local library and saved playlists remain available.',
  'smart-identification': 'Smart identification needs an internet connection. Existing tags and cached artwork remain available.',
  'remote-storage': 'Remote sources need an internet connection. Local folders and previously cached tracks remain available.',
  'synced-lyrics': 'Online lyrics lookup needs an internet connection. Lyrics already saved to this library remain available.',
  'artwork-lookup': 'Online artwork lookup needs an internet connection. Cached and embedded artwork remains available.',
  'api-verification': 'API key verification needs an internet connection. Your saved key remains stored locally.',
};

export function isOnlineFeatureAvailable(isOnline: boolean): boolean {
  return isOnline;
}

export function offlineFeatureReason(feature: OnlineFeature): string {
  return OFFLINE_REASONS[feature];
}

export function requireOnlineFeature(isOnline: boolean, feature: OnlineFeature): boolean {
  if (isOnlineFeatureAvailable(isOnline)) return true;
  notify.info('Internet Connection Required', offlineFeatureReason(feature));
  return false;
}
