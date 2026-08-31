import { GoogleGenAI } from '@google/genai';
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
  fallbackModel: string = 'gemini-3.1-flash-lite'
): Promise<FailoverExecutionResult<T>> {
  const failoverLogs: KeyFailoverLog[] = [];

  // Build candidate keys queue:
  // 1. Primary key (if provided)
  // 2. Fallback keys in order
  // 3. Server-side environment key as final fallback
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

  // Always append server environment key if available
  if (process.env.GEMINI_API_KEY) {
    candidateKeys.push({
      key: process.env.GEMINI_API_KEY,
      label: 'Internal Server Engine',
      isServerFallback: true,
    });
  }

  if (candidateKeys.length === 0) {
    throw new Error('No Gemini API keys available. Please add a Gemini API key in API Key Settings or configure the server environment.');
  }

  let lastError: unknown = null;
  let isQuotaExceededOverall = false;

  for (let i = 0; i < candidateKeys.length; i++) {
    const candidate = candidateKeys[i];
    
    // Attempt with preferred model first, then lightweight model on quota hit
    const modelsToTry = [preferredModel];
    if (fallbackModel !== preferredModel && !modelsToTry.includes(fallbackModel)) {
      modelsToTry.push(fallbackModel);
    }

    for (const modelToUse of modelsToTry) {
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
          lower.includes('permission_denied');

        if (isQuota) {
          isQuotaExceededOverall = true;
        }

        const nextCandidate = candidateKeys[i + 1];

        failoverLogs.push({
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
          action: isQuota ? 'quota_exhausted' : nextCandidate?.isServerFallback ? 'switch_to_server_pro' : 'switch_to_fallback',
          keyLabel: candidate.label,
          statusCode: isQuota ? 429 : isAuth ? 401 : 500,
          reason: `${candidate.label} encountered ${isQuota ? 'quota limit' : 'error'} (${errorMsg.slice(0, 120)}...) on ${modelToUse}.`,
        });

        console.warn(`Key ${candidate.label} with model ${modelToUse} failed:`, errorMsg);
        
        // If it was an auth error (invalid key), don't waste time trying fallback model on the same bad key
        if (isAuth) {
          break;
        }
      }
    }
  }

  const baseErrMsg = lastError instanceof Error ? lastError.message : String(lastError);
  if (isQuotaExceededOverall) {
    throw new Error(
      `Gemini API quota exhausted on available key(s). Please add a backup Gemini API key in Settings > API Key Manager, or wait a moment for the rate limit window to refresh. (Details: ${baseErrMsg.slice(0, 160)})`
    );
  }

  throw new Error(`All API keys failed. Last error: ${baseErrMsg}`);
}
