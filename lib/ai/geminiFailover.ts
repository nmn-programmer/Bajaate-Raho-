import { GoogleGenAI } from '@google/genai';
import { ApiKeyConfig, KeyFailoverLog } from '@/types/audio';

export interface FailoverExecutionResult<T> {
  data: T;
  keyUsed: string;
  keyLabel: string;
  modelUsed: string;
  failoverLogs: KeyFailoverLog[];
  distributionStrategy?: 'uniform_round_robin' | 'single_key' | 'server_fallback';
  activeKeysCount?: number;
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Global round-robin request distribution pointer.
 * Ensures uniform workload distribution across all user-provided API keys.
 */
let globalRoundRobinCounter = 0;

/**
 * Robust JSON extraction helper that parses JSON even if wrapped in markdown fences
 * or preamble text, preventing unexpected syntax token crashes.
 */
export function parseJsonFromAiResponse<T>(text: string | null | undefined): T {
  if (!text || typeof text !== 'string' || text.trim() === '') {
    throw new Error('AI response was empty.');
  }

  const trimmed = text.trim();

  // 1. Direct JSON parse
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Continue to extraction attempts
  }

  // 2. Strip Markdown code fences ```json ... ``` or ``` ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim()) as T;
    } catch {
      // Continue
    }
  }

  // 3. Extract outermost JSON object {...} or array [...]
  const firstBrace = trimmed.indexOf('{');
  const firstBracket = trimmed.indexOf('[');

  let startIdx = -1;
  let isArray = false;

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    startIdx = firstBrace;
    isArray = false;
  } else if (firstBracket !== -1) {
    startIdx = firstBracket;
    isArray = true;
  }

  if (startIdx !== -1) {
    const endIdx = isArray ? trimmed.lastIndexOf(']') : trimmed.lastIndexOf('}');
    if (endIdx > startIdx) {
      const slice = trimmed.slice(startIdx, endIdx + 1);
      try {
        return JSON.parse(slice) as T;
      } catch {
        // Continue
      }
    }
  }

  throw new Error(`Invalid JSON returned by AI model: "${trimmed.slice(0, 160)}"`);
}

export async function executeWithFailover<T>(
  keyConfig: ApiKeyConfig | null | undefined,
  task: (ai: GoogleGenAI, modelName: string) => Promise<T>,
  preferredModel: string = 'gemini-3.5-flash',
  fallbackModel: string = 'gemini-3.5-flash'
): Promise<FailoverExecutionResult<T>> {
  const failoverLogs: KeyFailoverLog[] = [];

  // 1. Gather all distinct user-provided keys
  const userKeys: Array<{ key: string; label: string; isServerFallback?: boolean }> = [];
  const seenKeyStrings = new Set<string>();

  if (keyConfig?.primaryKey && keyConfig.primaryKey.trim() !== '') {
    const trimmed = keyConfig.primaryKey.trim();
    userKeys.push({
      key: trimmed,
      label: 'Primary Key',
    });
    seenKeyStrings.add(trimmed);
  }

  if (keyConfig?.fallbackKeys && keyConfig.fallbackKeys.length > 0) {
    for (const fb of keyConfig.fallbackKeys) {
      if (fb.key && fb.key.trim() !== '') {
        const trimmed = fb.key.trim();
        if (!seenKeyStrings.has(trimmed)) {
          userKeys.push({
            key: trimmed,
            label: fb.label || 'User Added Key',
          });
          seenKeyStrings.add(trimmed);
        }
      }
    }
  }

  const hasMultipleUserKeys = userKeys.length > 1;
  let distributionStrategy: 'uniform_round_robin' | 'single_key' | 'server_fallback' = 'single_key';

  // 2. Build candidateKeys sequence
  const candidateKeys: Array<{ key: string; label: string; isServerFallback?: boolean }> = [];

  if (hasMultipleUserKeys) {
    distributionStrategy = 'uniform_round_robin';
    // Uniform Round-Robin workload distribution:
    // Determine start index from rotating counter, and sequence all user keys starting from that index.
    const startIdx = globalRoundRobinCounter % userKeys.length;
    globalRoundRobinCounter = (globalRoundRobinCounter + 1) % 1000000;

    for (let i = 0; i < userKeys.length; i++) {
      const idx = (startIdx + i) % userKeys.length;
      candidateKeys.push(userKeys[idx]);
    }
  } else if (userKeys.length === 1) {
    distributionStrategy = 'single_key';
    candidateKeys.push(userKeys[0]);
  }

  // 3. Always attach environment key as fallback engine if configured
  const envKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  if (envKey && !seenKeyStrings.has(envKey.trim())) {
    candidateKeys.push({
      key: envKey.trim(),
      label: 'Default Gemini Engine',
      isServerFallback: true,
    });
    if (userKeys.length === 0) {
      distributionStrategy = 'server_fallback';
    }
  }

  if (candidateKeys.length === 0) {
    throw new Error(
      'No Gemini API keys available. Please add an API key in Settings > API Key Manager or configure your environment.'
    );
  }

  let lastError: unknown = null;
  let isQuotaExceededOverall = false;

  for (let i = 0; i < candidateKeys.length; i++) {
    const candidate = candidateKeys[i];

    // Attempt preferredModel first, then fallbackModel
    const modelsToTry = [preferredModel];
    if (fallbackModel !== preferredModel && !modelsToTry.includes(fallbackModel)) {
      modelsToTry.push(fallbackModel);
    }

    for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
      const modelToUse = modelsToTry[mIdx];
      const maxRetries = 2; // Backoff retries per key & model

      for (let attempt = 0; attempt < maxRetries; attempt++) {
        const startTime = Date.now();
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
          const latencyMs = Date.now() - startTime;

          failoverLogs.push({
            id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            action: hasMultipleUserKeys ? 'uniform_dispatch' as any : 'key_succeeded',
            keyLabel: candidate.label,
            statusCode: 200,
            latencyMs,
            modelUsed: modelToUse,
            destination: 'Gemini Generative API',
            reason: hasMultipleUserKeys
              ? `Uniformly balanced request handled by ${candidate.label} (${modelToUse})`
              : `Executed successfully with ${candidate.label} (${modelToUse})`,
          });

          return {
            data: result,
            keyUsed: candidate.key.slice(0, 4) + '...' + candidate.key.slice(-4),
            keyLabel: candidate.label,
            modelUsed: modelToUse,
            failoverLogs,
            distributionStrategy,
            activeKeysCount: userKeys.length,
          };
        } catch (err: unknown) {
          lastError = err;
          const errorMsg = err instanceof Error ? err.message : String(err);
          const lower = errorMsg.toLowerCase();
          const isQuota =
            lower.includes('429') ||
            lower.includes('quota') ||
            lower.includes('resource_exhausted') ||
            lower.includes('rate_limit') ||
            lower.includes('rate limit');
          const isAuth =
            lower.includes('401') ||
            lower.includes('403') ||
            lower.includes('api_key_invalid') ||
            lower.includes('permission_denied') ||
            lower.includes('unauthorized');
          const isServerError =
            lower.includes('500') ||
            lower.includes('503') ||
            lower.includes('overloaded') ||
            lower.includes('unavailable') ||
            lower.includes('server error');

          if (isQuota) {
            isQuotaExceededOverall = true;
          }

          // Exponential backoff for transient errors
          if ((isQuota || isServerError) && attempt < maxRetries - 1) {
            const backoffMs = Math.pow(2, attempt) * 400;
            console.warn(`Transient error on ${candidate.label} (${modelToUse}), retrying in ${backoffMs}ms...`);
            await delay(backoffMs);
            continue;
          }

          const nextCandidate = candidateKeys[i + 1];

          failoverLogs.push({
            id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            action: isQuota
              ? 'quota_exhausted'
              : nextCandidate?.isServerFallback
              ? 'switch_to_server_pro'
              : 'switch_to_fallback',
            keyLabel: candidate.label,
            statusCode: isQuota ? 429 : isAuth ? 401 : 500,
            latencyMs: Date.now() - startTime,
            modelUsed: modelToUse,
            destination: 'Gemini Generative API',
            reason: `${candidate.label} failed (${errorMsg.slice(0, 100)}).${
              nextCandidate ? ` Balancing/Failing over to ${nextCandidate.label}.` : ' All available keys exhausted.'
            }`,
          });

          console.warn(`Key ${candidate.label} with model ${modelToUse} failed:`, errorMsg);

          // If invalid key, switch to next key candidate immediately without retrying models
          if (isAuth) {
            break;
          }
        }
      }
    }
  }

  const baseErrMsg = lastError instanceof Error ? lastError.message : String(lastError);
  if (isQuotaExceededOverall) {
    throw new Error(
      `Gemini API quota exhausted across all configured keys (${candidateKeys
        .map((k) => k.label)
        .join(', ')}). Details: ${baseErrMsg.slice(0, 160)}`
    );
  }

  throw new Error(`All available Gemini API keys failed. Last error: ${baseErrMsg}`);
}
