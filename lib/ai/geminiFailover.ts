import { GoogleGenAI, Type } from '@google/genai';
import { ApiKeyConfig, KeyFailoverLog } from '@/types/audio';

export interface FailoverExecutionResult<T> {
  data: T;
  keyUsed: string;
  keyLabel: string;
  modelUsed: string;
  failoverLogs: KeyFailoverLog[];
}

export async function executeWithFailover<T>(
  keyConfig: ApiKeyConfig | null | undefined,
  task: (ai: GoogleGenAI, modelName: string) => Promise<T>,
  preferredModel: string = 'gemini-3.7-flash',
  fallbackModel: string = 'gemini-3.1-pro-preview'
): Promise<FailoverExecutionResult<T>> {
  const failoverLogs: KeyFailoverLog[] = [];

  // Build candidate keys queue:
  // 1. Primary key (if provided)
  // 2. Fallback keys in order
  // 3. Server-side environment key as absolute final fallback with fallbackModel
  const candidateKeys: Array<{ key: string; label: string; isServerFallback?: boolean }> = [];

  if (keyConfig?.primaryKey && keyConfig.primaryKey.trim() !== '') {
    candidateKeys.push({
      key: keyConfig.primaryKey.trim(),
      label: 'Primary Key',
    });
  }

  if (keyConfig?.fallbackKeys && keyConfig.fallbackKeys.length > 0) {
    for (const fb of keyConfig.fallbackKeys) {
      if (fb.key && fb.key.trim() !== '') {
        candidateKeys.push({
          key: fb.key.trim(),
          label: fb.label || 'Fallback Key',
        });
      }
    }
  }

  // Always append server environment key
  if (process.env.GEMINI_API_KEY) {
    candidateKeys.push({
      key: process.env.GEMINI_API_KEY,
      label: 'Internal Server Engine',
      isServerFallback: true,
    });
  }

  if (candidateKeys.length === 0) {
    throw new Error('No API keys available. Please provide a Gemini API key or check system settings.');
  }

  let lastError: unknown = null;

  for (let i = 0; i < candidateKeys.length; i++) {
    const candidate = candidateKeys[i];
    const isLastServerKey = candidate.isServerFallback;
    const modelToUse = isLastServerKey ? fallbackModel : preferredModel;

    try {
      const ai = new GoogleGenAI({
        apiKey: candidate.key,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const result = await task(ai, modelToUse);

      failoverLogs.push({
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        action: 'key_succeeded',
        keyLabel: candidate.label,
        reason: `Successfully executed AI task with model ${modelToUse}`,
      });

      return {
        data: result,
        keyUsed: candidate.key.slice(0, 4) + '...' + candidate.key.slice(-4),
        keyLabel: candidate.label,
        modelUsed: modelToUse,
        failoverLogs,
      };
    } catch (err: unknown) {
      lastError = err;
      const errorMsg = err instanceof Error ? err.message : String(err);
      const isQuotaOrAuth =
        errorMsg.includes('429') ||
        errorMsg.includes('quota') ||
        errorMsg.includes('RESOURCE_EXHAUSTED') ||
        errorMsg.includes('401') ||
        errorMsg.includes('403') ||
        errorMsg.includes('API_KEY_INVALID');

      const nextCandidate = candidateKeys[i + 1];

      failoverLogs.push({
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        action: nextCandidate?.isServerFallback ? 'switch_to_server_pro' : 'switch_to_fallback',
        keyLabel: candidate.label,
        statusCode: errorMsg.includes('429') ? 429 : errorMsg.includes('401') ? 401 : errorMsg.includes('403') ? 403 : 500,
        reason: `${candidate.label} encountered error: ${errorMsg}. Failing over to ${nextCandidate?.label || 'none'}.`,
      });

      console.warn(`Key ${candidate.label} failed, rotating:`, errorMsg);
      // Continue to next key in loop
    }
  }

  throw new Error(`All API keys failed. Last error: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
}
