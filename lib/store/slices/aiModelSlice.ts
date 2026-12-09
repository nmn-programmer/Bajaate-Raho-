/*
 * Update shared state for ai model actions.
 * Keep feature state changes in the central store instead of screen-local copies.
 * Connects to `lib/store/core.ts` and `lib/store/playerStore.ts`.
 */

import { GeminiFeatureId, ThinkingPreference, AiModelConfig } from '@/types/audio';
import { parseModelId } from '@/lib/ai/gemini/modelId';
import { geminiListModels, geminiGetModel, GeminiModelInfo, GeminiError } from '@/lib/ai/gemini/client';
import { audioStorage } from '@/lib/storage/indexedDb';
import { globalState, updateState } from '../core';

export const aiModelSlice = {
  setDefaultAiModel(rawId: string): void {
    const parsed = parseModelId(rawId);
    if (!parsed.valid || !parsed.normalized) {
      throw new Error(`Invalid model identifier "${rawId}". Expected format like "gemini-3.8-flash" or "3.9".`);
    }

    const currentRecent = globalState.aiModelConfig.recentModels || [];
    const nextRecent = [parsed.normalized, ...currentRecent.filter((m) => m !== parsed.normalized)].slice(0, 8);

    const nextConfig: AiModelConfig = {
      ...globalState.aiModelConfig,
      defaultModel: parsed.normalized,
      recentModels: nextRecent,
    };

    updateState({ aiModelConfig: nextConfig });
    audioStorage.saveAiModelConfig(nextConfig).catch(console.error);
  },

  setFeatureAiModel(feature: GeminiFeatureId, rawId: string | null): void {
    const nextOverrides = { ...(globalState.aiModelConfig.featureOverrides || {}) };

    if (!rawId || !rawId.trim()) {
      delete nextOverrides[feature];
    } else {
      const parsed = parseModelId(rawId);
      if (!parsed.valid || !parsed.normalized) {
        throw new Error(`Invalid model identifier "${rawId}".`);
      }
      nextOverrides[feature] = parsed.normalized;

      const currentRecent = globalState.aiModelConfig.recentModels || [];
      const nextRecent = [parsed.normalized, ...currentRecent.filter((m) => m !== parsed.normalized)].slice(0, 8);
      globalState.aiModelConfig.recentModels = nextRecent;
    }

    const nextConfig: AiModelConfig = {
      ...globalState.aiModelConfig,
      featureOverrides: nextOverrides,
    };

    updateState({ aiModelConfig: nextConfig });
    audioStorage.saveAiModelConfig(nextConfig).catch(console.error);
  },

  setThinkingPreference(pref: ThinkingPreference, feature?: GeminiFeatureId): void {
    let nextConfig: AiModelConfig;

    if (feature) {
      const nextFeatureThinking = { ...(globalState.aiModelConfig.featureThinking || {}) };
      nextFeatureThinking[feature] = pref;
      nextConfig = {
        ...globalState.aiModelConfig,
        featureThinking: nextFeatureThinking,
      };
    } else {
      nextConfig = {
        ...globalState.aiModelConfig,
        thinking: pref,
      };
    }

    updateState({ aiModelConfig: nextConfig });
    audioStorage.saveAiModelConfig(nextConfig).catch(console.error);
  },

  setAutoSuggestNewer(enabled: boolean): void {
    const nextConfig: AiModelConfig = {
      ...globalState.aiModelConfig,
      autoSuggestNewer: enabled,
    };
    updateState({ aiModelConfig: nextConfig });
    audioStorage.saveAiModelConfig(nextConfig).catch(console.error);
  },

  dismissModelSuggestion(modelId: string): void {
    const nextConfig: AiModelConfig = {
      ...globalState.aiModelConfig,
      dismissedSuggestion: modelId,
    };
    updateState({ aiModelConfig: nextConfig });
    audioStorage.saveAiModelConfig(nextConfig).catch(console.error);
  },

  async refreshModelCatalog(): Promise<void> {
    const keysConfig = globalState.apiKeyConfig;
    const candidates = [
      keysConfig.primaryKey,
      ...(keysConfig.fallbackKeys || []).map((k) => k.key),
    ].filter(Boolean);

    const activeKey = candidates[0];
    if (!activeKey) return;

    try {
      const list = await geminiListModels(activeKey);
      const generateModels = list.filter((m) => m.methods.includes('generateContent'));

      const nextConfig: AiModelConfig = {
        ...globalState.aiModelConfig,
        lastCatalog: {
          fetchedAt: new Date().toISOString(),
          models: generateModels.map((m) => ({
            id: m.id,
            displayName: m.displayName,
            inputTokenLimit: m.inputTokenLimit,
            outputTokenLimit: m.outputTokenLimit,
          })),
        },
      };

      updateState({ aiModelConfig: nextConfig });
      await audioStorage.saveAiModelConfig(nextConfig);
    } catch (err) {
      console.warn('Could not refresh Gemini model catalog:', err);
    }
  },

  async validateModel(
    id: string
  ): Promise<{ ok: boolean; info?: GeminiModelInfo; error?: GeminiError }> {
    const keysConfig = globalState.apiKeyConfig;
    const candidates = [
      keysConfig.primaryKey,
      ...(keysConfig.fallbackKeys || []).map((k) => k.key),
    ].filter(Boolean);

    const activeKey = candidates[0];
    if (!activeKey) {
      return {
        ok: false,
        error: new GeminiError('no_key', 'No API key available to test model.'),
      };
    }

    try {
      const info = await geminiGetModel(activeKey, id);
      return { ok: true, info };
    } catch (err: any) {
      return {
        ok: false,
        error: err instanceof GeminiError ? err : new GeminiError('network', err?.message || 'Validation failed'),
      };
    }
  },
};
