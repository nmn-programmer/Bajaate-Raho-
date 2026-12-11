/*
 * Verify online-only feature gates and their offline explanations.
 * Covers the policy shared by network-backed workspace controls and store actions.
 */

import assert from 'node:assert/strict';
import {
  isOnlineFeatureAvailable,
  offlineFeatureReason,
  type OnlineFeature,
} from '../lib/network/onlineAvailability';

const onlineFeatures: OnlineFeature[] = [
  'ai-playlist',
  'smart-identification',
  'remote-storage',
  'synced-lyrics',
  'artwork-lookup',
  'api-verification',
];

assert.equal(isOnlineFeatureAvailable(true), true);
assert.equal(isOnlineFeatureAvailable(false), false);
for (const feature of onlineFeatures) {
  assert.match(offlineFeatureReason(feature), /internet connection/i);
}
assert.match(offlineFeatureReason('synced-lyrics'), /saved to this library remain available/i);
assert.match(offlineFeatureReason('remote-storage'), /cached tracks remain available/i);

console.log('Online feature availability checks passed.');
