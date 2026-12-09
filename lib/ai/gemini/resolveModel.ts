/*
 * Provide resolve model logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `types/audio.ts`, `lib/store/core.ts`.
 */

import { GeminiFeatureId, ThinkingPreference } from '@/types/audio';
import { globalState } from '@/lib/store/core';

/**
 * Resolves the effective Gemini model identifier for a specific feature.
 * Hierarchy: Feature Override > Global Default > Hard Fallback ('gemini-3.8-flash')
 */
export function resolveModel(feature: GeminiFeatureId): string {
  const overrides = globalState.aiModelConfig?.featureOverrides;
  if (overrides && overrides[feature] && overrides[feature]!.trim()) {
    return overrides[feature]!.trim();
  }
  return globalState.aiModelConfig?.defaultModel || 'gemini-3.8-flash';
}

/**
 * Resolves the effective Thinking Preference ('auto' | 'low' | 'medium' | 'high').
 * Hierarchy: Feature Override > Global Default > 'auto'
 */
export function resolveThinking(feature: GeminiFeatureId): ThinkingPreference {
  const overrides = globalState.aiModelConfig?.featureThinking;
  if (overrides && overrides[feature]) {
    return overrides[feature]!;
  }
  return globalState.aiModelConfig?.thinking || 'auto';
}
