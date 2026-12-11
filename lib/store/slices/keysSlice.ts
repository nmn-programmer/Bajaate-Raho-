/*
 * Update shared state for keys actions.
 * Keep feature state changes in the central store instead of screen-local copies.
 * Connects to `lib/store/core.ts` and `lib/store/playerStore.ts`.
 */

import { ApiKeyConfig } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { notify } from '@/lib/toast';
import { globalState, updateState } from '../core';
import { checkKey } from '@/lib/ai/gemini/keyCheck';
import { offlineFeatureReason, requireOnlineFeature } from '@/lib/network/onlineAvailability';

export const keysActions = {
  async setApiKeyConfig(config: ApiKeyConfig) {
    await audioStorage.saveApiKeyConfig(config);
    updateState({ apiKeyConfig: config });
  },

  async clearPrimaryKey() {
    const nextConfig: ApiKeyConfig = {
      ...globalState.apiKeyConfig,
      primaryKey: '',
      primaryKeyStatus: 'untested',
      exportedAt: new Date().toISOString(),
    };
    await keysActions.setApiKeyConfig(nextConfig);
    notify.info('Primary API Key Removed', 'Add another primary key or configure fallback keys.');
  },

  async setAsDefaultApiKey(keyId: string) {
    const currentConfig = globalState.apiKeyConfig;
    const targetKey = currentConfig.fallbackKeys.find((k) => k.id === keyId);
    if (!targetKey) return;

    const oldPrimary = currentConfig.primaryKey;
    const oldPrimaryStatus = currentConfig.primaryKeyStatus;

    const newPrimary = targetKey.key;
    const newPrimaryStatus = targetKey.status || 'untested';

    let newFallbackKeys = currentConfig.fallbackKeys.filter((k) => k.id !== keyId);

    if (oldPrimary && oldPrimary.trim() && oldPrimary !== newPrimary) {
      newFallbackKeys = [
        {
          id: `fb-key-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          label: 'Previous Primary Key',
          key: oldPrimary,
          status: oldPrimaryStatus || 'untested',
        },
        ...newFallbackKeys,
      ];
    }

    const nextConfig: ApiKeyConfig = {
      ...currentConfig,
      primaryKey: newPrimary,
      primaryKeyStatus: newPrimaryStatus as any,
      fallbackKeys: newFallbackKeys,
      exportedAt: new Date().toISOString(),
    };

    await keysActions.setApiKeyConfig(nextConfig);
    notify.success('Default API Key Changed', `"${targetKey.label}" is now set as primary Gemini key`);
  },

  async clearAllApiKeys() {
    const nextConfig: ApiKeyConfig = {
      primaryKey: '',
      primaryKeyStatus: 'untested',
      fallbackKeys: [],
      exportedAt: new Date().toISOString(),
    };
    await keysActions.setApiKeyConfig(nextConfig);
    notify.info('API Keys Cleared', 'All API keys removed from vault');
  },

  async addFallbackKey(label: string, key: string) {
    const newFb = {
      id: `fb-key-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      label: label.trim() || 'Fallback Key',
      key: key.trim(),
      status: 'untested' as const,
    };
    const nextConfig: ApiKeyConfig = {
      ...globalState.apiKeyConfig,
      fallbackKeys: [...globalState.apiKeyConfig.fallbackKeys, newFb],
      exportedAt: new Date().toISOString(),
    };
    await keysActions.setApiKeyConfig(nextConfig);
  },

  async removeFallbackKey(id: string) {
    const nextConfig: ApiKeyConfig = {
      ...globalState.apiKeyConfig,
      fallbackKeys: globalState.apiKeyConfig.fallbackKeys.filter((k) => k.id !== id),
      exportedAt: new Date().toISOString(),
    };
    await keysActions.setApiKeyConfig(nextConfig);
  },

  async setPrimaryApiKey(key: string) {
    const nextConfig: ApiKeyConfig = {
      ...globalState.apiKeyConfig,
      primaryKey: key.trim(),
      primaryKeyStatus: 'untested',
      exportedAt: new Date().toISOString(),
    };
    await keysActions.setApiKeyConfig(nextConfig);
  },

  async addFallbackApiKey(key: string, label?: string) {
    await keysActions.addFallbackKey(label || 'Fallback Key', key);
  },

  async removeFallbackApiKey(id: string) {
    await keysActions.removeFallbackKey(id);
  },

  async reorderFallbackKey(sourceIndex: number, targetIndex: number) {
    const current = [...globalState.apiKeyConfig.fallbackKeys];
    if (sourceIndex < 0 || sourceIndex >= current.length || targetIndex < 0 || targetIndex >= current.length) return;
    const [moved] = current.splice(sourceIndex, 1);
    current.splice(targetIndex, 0, moved);
    await keysActions.reorderFallbackKeys(current);
  },

  async updateApiKeyStatus(target: 'primary' | number, status: 'active' | 'rate_limited' | 'invalid' | 'untested', errorDetails?: string) {
    if (target === 'primary') {
      const nextConfig: ApiKeyConfig = {
        ...globalState.apiKeyConfig,
        primaryKeyStatus: status as any,
        exportedAt: new Date().toISOString(),
      };
      await keysActions.setApiKeyConfig(nextConfig);
    } else {
      const updated = [...globalState.apiKeyConfig.fallbackKeys];
      if (updated[target]) {
        updated[target] = {
          ...updated[target],
          status: status as any,
          lastTestedAt: new Date().toISOString(),
          errorDetails,
        };
        await keysActions.reorderFallbackKeys(updated);
      }
    }
  },

  async importApiKeyConfig(config: ApiKeyConfig) {
    await keysActions.setApiKeyConfig(config);
  },

  async reorderFallbackKeys(newKeys: ApiKeyConfig['fallbackKeys']) {
    const nextConfig: ApiKeyConfig = {
      ...globalState.apiKeyConfig,
      fallbackKeys: newKeys,
      exportedAt: new Date().toISOString(),
    };
    await keysActions.setApiKeyConfig(nextConfig);
  },

  async testKey(keyStr: string, keyId?: string) {
    if (!requireOnlineFeature(globalState.isOnline, 'api-verification')) {
      return {
        success: false,
        status: 'error',
        error: offlineFeatureReason('api-verification'),
      };
    }
    try {
      const result = await checkKey(keyStr);
      const isWorking = result.status === 'working';
      const statusValue = isWorking ? 'active' : result.status === 'rate_limited' ? 'rate_limited' : 'invalid';

      if (keyId) {
        const nextFallback = globalState.apiKeyConfig.fallbackKeys.map((k) =>
          k.id === keyId
            ? {
                ...k,
                status: statusValue as any,
                lastTestedAt: new Date().toISOString(),
                errorDetails: result.error,
              }
            : k
        );
        await keysActions.setApiKeyConfig({ ...globalState.apiKeyConfig, fallbackKeys: nextFallback });
      }

      return {
        success: isWorking,
        status: result.status,
        latencyMs: result.latencyMs,
        modelCount: result.modelCount,
        error: result.error,
      };
    } catch (err: any) {
      return { success: false, status: 'error', error: err?.message || 'Key check failed' };
    }
  },

  async testAllKeys() {
    if (!requireOnlineFeature(globalState.isOnline, 'api-verification')) return;
    const config = globalState.apiKeyConfig;
    const allKeysToTest: Array<{ id?: string; key: string; isPrimary: boolean; label: string }> = [];

    if (config.primaryKey && config.primaryKey.trim()) {
      allKeysToTest.push({
        key: config.primaryKey.trim(),
        isPrimary: true,
        label: 'Primary Key',
      });
    }

    for (const fb of config.fallbackKeys) {
      if (fb.key && fb.key.trim()) {
        allKeysToTest.push({
          id: fb.id,
          key: fb.key.trim(),
          isPrimary: false,
          label: fb.label || 'User API Key',
        });
      }
    }

    if (allKeysToTest.length === 0) {
      notify.info('No keys configured', 'Add an API key in the manager first');
      return;
    }

    notify.info('Verifying Keys', `Testing ${allKeysToTest.length} API key(s)...`);

    let primaryStatus = config.primaryKeyStatus;
    const updatedFallbacks = [...config.fallbackKeys];

    for (const item of allKeysToTest) {
      const res = await keysActions.testKey(item.key, item.id);
      if (item.isPrimary) {
        primaryStatus = (res.status || (res.success ? 'working' : 'invalid')) as any;
      } else if (item.id) {
        const idx = updatedFallbacks.findIndex((k) => k.id === item.id);
        if (idx !== -1) {
          updatedFallbacks[idx] = {
            ...updatedFallbacks[idx],
            status: (res.status || (res.success ? 'working' : 'invalid')) as any,
            lastTestedAt: new Date().toISOString(),
            errorDetails: res.error,
          };
        }
      }
    }

    const nextConfig: ApiKeyConfig = {
      ...config,
      primaryKeyStatus: primaryStatus,
      fallbackKeys: updatedFallbacks,
      exportedAt: new Date().toISOString(),
    };

    await keysActions.setApiKeyConfig(nextConfig);
    notify.success('Verification Complete', `All ${allKeysToTest.length} key(s) verified`);
  },
};
