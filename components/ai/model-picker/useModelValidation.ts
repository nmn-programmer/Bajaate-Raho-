'use client';

/*
 * Render the Use Model Validation interface in the AI and playlist tools area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ai/model-picker/ModelIdBuilder.tsx`, `components/ai/model-picker/ModelPickerModal.tsx`; imports `lib/store/playerStore.ts`, `lib/ai/gemini/client.ts`.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { GeminiModelInfo } from '@/lib/ai/gemini/client';
import { parseModelId } from '@/lib/ai/gemini/modelId';

export type ValidationStatus = 'idle' | 'checking' | 'valid' | 'invalid' | 'error';

export interface ModelValidationState {
  status: ValidationStatus;
  info?: GeminiModelInfo;
  errorMsg?: string;
  checkedModelId?: string;
}

/**
 * Hook for live model validation with debounce and cancellation.
 */
export function useModelValidation(modelId: string, autoCheck: boolean = true) {
  const [{ apiKeyConfig }, actions] = usePlayerStore((s) => ({
    apiKeyConfig: s.apiKeyConfig,
  }));

  const [state, setState] = useState<ModelValidationState>({
    status: 'idle',
  });

  const abortControllerRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const hasKey = Boolean(
    apiKeyConfig.primaryKey ||
      (apiKeyConfig.fallbackKeys && apiKeyConfig.fallbackKeys.length > 0)
  );

  const validate = useCallback(
    async (targetId: string) => {
      if (!targetId || !targetId.trim()) {
        setState({ status: 'idle' });
        return;
      }

      const parsed = parseModelId(targetId);
      if (!parsed.valid || !parsed.normalized) {
        setState({
          status: 'invalid',
          errorMsg: parsed.error || 'Invalid model ID format',
          checkedModelId: targetId,
        });
        return;
      }

      if (!hasKey) {
        setState({
          status: 'idle',
          checkedModelId: targetId,
        });
        return;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setState({ status: 'checking', checkedModelId: targetId });

      try {
        const res = await actions.validateModel(parsed.normalized);
        if (controller.signal.aborted) return;

        if (res.ok && res.info) {
          setState({
            status: 'valid',
            info: res.info,
            checkedModelId: targetId,
          });
        } else {
          const kind = res.error?.kind;
          let msg = res.error?.message || 'Model check failed';
          if (kind === 'model_not_found') {
            msg = 'Your key cannot see this model (typo, not rolled out yet, or restricted plan).';
          } else if (kind === 'auth') {
            msg = 'Key unauthorized or invalid.';
          } else if (kind === 'rate_limit') {
            msg = 'Rate limited. Try checking again shortly.';
          }

          setState({
            status: 'error',
            errorMsg: msg,
            checkedModelId: targetId,
          });
        }
      } catch (err: any) {
        if (!controller.signal.aborted) {
          setState({
            status: 'error',
            errorMsg: err?.message || 'Validation request failed',
            checkedModelId: targetId,
          });
        }
      }
    },
    [actions, hasKey]
  );

  useEffect(() => {
    if (!autoCheck || !modelId || !hasKey) {
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      validate(modelId);
    }, 600);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, [modelId, autoCheck, hasKey, validate]);

  const effectiveState: ModelValidationState = !modelId ? { status: 'idle' } : state;

  return {
    ...effectiveState,
    validateNow: () => validate(modelId),
    hasKey,
  };
}
