import { GeminiFeatureId, GeminiUsage, KeyFailoverLog } from '@/types/audio';
import {
  geminiGenerate,
  GeminiError,
  GeminiErrorKind,
  GeminiRequest,
  GeminiResult,
  redactKey,
} from './client';
import { resolveModel, resolveThinking } from './resolveModel';
import { globalState, updateState } from '@/lib/store/core';
import { audioStorage } from '@/lib/storage/indexedDb';

export interface RunOptions<T> {
  feature: GeminiFeatureId;
  request: (model: string) => Omit<GeminiRequest, 'apiKey' | 'model'>;
  parse: (r: GeminiResult) => T;
  signal?: AbortSignal;
  onAttempt?: (a: AttemptLog) => void;
}

export interface AttemptLog {
  keyLabel: string;
  model: string;
  ok: boolean;
  kind?: GeminiErrorKind;
  latencyMs: number;
  waitedMs?: number;
}

// In-memory key tracking
const cooldownMap = new Map<string, number>(); // apiKey -> cooldownUntil timestamp
const lastRequestTimeMap = new Map<string, number>(); // apiKey -> timestamp of last start
const inFlightCountMap = new Map<string, number>(); // apiKey -> in-flight requests count
let roundRobinCounter = 0;

/**
 * Calculates next midnight in America/Los_Angeles (Pacific Time) timestamp.
 */
export function getNextPacificMidnightMs(): number {
  const now = new Date();
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
  });

  const parts = dtf.formatToParts(now);
  const partMap: Record<string, string> = {};
  for (const p of parts) partMap[p.type] = p.value;

  const curHour = parseInt(partMap.hour || '0', 10);
  const curMin = parseInt(partMap.minute || '0', 10);
  const curSec = parseInt(partMap.second || '0', 10);

  // Time remaining until 24:00:00 in Pacific Time
  const secondsUntilMidnight = (23 - curHour) * 3600 + (59 - curMin) * 60 + (60 - curSec);
  return Date.now() + Math.max(secondsUntilMidnight, 60) * 1000;
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      return reject(new DOMException('The operation was aborted', 'AbortError'));
    }
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new DOMException('The operation was aborted', 'AbortError'));
        },
        { once: true }
      );
    }
  });
}

/**
 * Executes a Gemini AI request with key rotation, Pacific midnight cooldowns,
 * rate-limit handling, attempt budget limits, and concurrency safety.
 */
export async function runGemini<T>(
  opts: RunOptions<T>
): Promise<{
  data: T;
  model: string;
  keyLabel: string;
  usage: GeminiUsage;
  attempts: AttemptLog[];
}> {
  const { feature, request, parse, signal, onAttempt } = opts;
  const attempts: AttemptLog[] = [];

  // 1. Resolve effective model & thinking configuration
  const targetModel = resolveModel(feature);
  const targetThinking = resolveThinking(feature);

  // 2. Collect and filter valid API keys
  const apiKeyConfig = globalState.apiKeyConfig;
  const rawKeyEntries: Array<{ key: string; label: string }> = [];

  if (apiKeyConfig.primaryKey && apiKeyConfig.primaryKey.trim().length > 5) {
    if (apiKeyConfig.keyStatuses?.primary !== 'invalid') {
      rawKeyEntries.push({
        key: apiKeyConfig.primaryKey.trim(),
        label: apiKeyConfig.primaryLabel || 'Primary Key',
      });
    }
  }

  for (const fb of apiKeyConfig.fallbackKeys || []) {
    if (fb.key && fb.key.trim().length > 5 && fb.status !== 'invalid') {
      rawKeyEntries.push({
        key: fb.key.trim(),
        label: fb.label || `Fallback (${redactKey(fb.key)})`,
      });
    }
  }

  // Deduplicate keys by value
  const seenKeys = new Set<string>();
  const uniqueKeys = rawKeyEntries.filter((k) => {
    if (seenKeys.has(k.key)) return false;
    seenKeys.add(k.key);
    return true;
  });

  if (uniqueKeys.length === 0) {
    throw new GeminiError(
      'no_key',
      'No active Gemini API key configured. Please add an API key in Settings → API Key Manager.',
      undefined,
      undefined,
      targetModel
    );
  }

  // Determine starting order based on distributionMode
  let keyQueue: Array<{ key: string; label: string }>;
  if (apiKeyConfig.distributionMode === 'priority_failover') {
    keyQueue = [...uniqueKeys];
  } else {
    // Uniform round-robin
    const startIdx = roundRobinCounter % uniqueKeys.length;
    roundRobinCounter = (roundRobinCounter + 1) % 1_000_000;
    keyQueue = [];
    for (let i = 0; i < uniqueKeys.length; i++) {
      keyQueue.push(uniqueKeys[(startIdx + i) % uniqueKeys.length]);
    }
  }

  // Attempt budget: max min(2 * keys.length, 6) attempts total
  const maxAttempts = Math.min(2 * uniqueKeys.length, 6);
  const attemptsPerKey = new Map<string, number>();

  let lastError: GeminiError | null = null;

  for (let attemptIdx = 0; attemptIdx < maxAttempts; attemptIdx++) {
    if (signal?.aborted) {
      throw new DOMException('The operation was aborted', 'AbortError');
    }

    const now = Date.now();

    // Find first key whose cooldown has elapsed and hasn't exceeded 2 tries
    let candidate = keyQueue.find((k) => {
      const cd = cooldownMap.get(k.key) || 0;
      const count = attemptsPerKey.get(k.key) || 0;
      return cd <= now && count < 2;
    });

    let waitedMs = 0;

    // If all available keys are cooling down
    if (!candidate) {
      // Find earliest cooldown among keys with tries remaining
      let earliestCd = Infinity;
      let earliestKey: { key: string; label: string } | null = null;

      for (const k of keyQueue) {
        const tries = attemptsPerKey.get(k.key) || 0;
        if (tries < 2) {
          const cd = cooldownMap.get(k.key) || 0;
          if (cd < earliestCd) {
            earliestCd = cd;
            earliestKey = k;
          }
        }
      }

      if (earliestKey && earliestCd !== Infinity) {
        const waitNeeded = earliestCd - now;
        if (waitNeeded <= 20_000 && waitNeeded > 0) {
          waitedMs = waitNeeded;
          await delay(waitNeeded, signal);
          candidate = earliestKey;
        } else {
          // Cooldown too long (> 20s), abort and surface last error with retryAfterMs
          const err =
            lastError ||
            new GeminiError(
              'rate_limit',
              `All API keys are currently rate-limited. Retry in ${Math.ceil(waitNeeded / 1000)} seconds.`,
              429,
              waitNeeded,
              targetModel
            );
          throw err;
        }
      } else {
        // No keys left with retry budget
        break;
      }
    }

    if (!candidate) break;

    const currentKey = candidate;
    attemptsPerKey.set(currentKey.key, (attemptsPerKey.get(currentKey.key) || 0) + 1);

    // Concurrency control: wait if in-flight count >= 2
    while ((inFlightCountMap.get(currentKey.key) || 0) >= 2) {
      await delay(100, signal);
    }

    // Minimum 250ms spacing between requests on the same key
    const lastStart = lastRequestTimeMap.get(currentKey.key) || 0;
    const timeSinceLast = Date.now() - lastStart;
    if (timeSinceLast < 250) {
      await delay(250 - timeSinceLast, signal);
    }

    lastRequestTimeMap.set(currentKey.key, Date.now());
    inFlightCountMap.set(currentKey.key, (inFlightCountMap.get(currentKey.key) || 0) + 1);

    const callStartTime = Date.now();
    const reqPayload = request(targetModel);

    try {
      const result = await geminiGenerate({
        ...reqPayload,
        apiKey: currentKey.key,
        model: targetModel,
        thinkingLevel: targetThinking,
        signal,
      });

      const parsedData = parse(result);
      const latencyMs = Date.now() - callStartTime;

      const logEntry: AttemptLog = {
        keyLabel: currentKey.label,
        model: targetModel,
        ok: true,
        latencyMs,
        waitedMs,
      };
      attempts.push(logEntry);
      onAttempt?.(logEntry);

      // Persist success log
      const failoverLog: KeyFailoverLog = {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        action: 'key_succeeded',
        keyLabel: currentKey.label,
        reason: `Completed ${feature} query successfully`,
        latencyMs,
        modelUsed: targetModel,
      };
      audioStorage.addFailoverLog(failoverLog).catch(() => {});

      return {
        data: parsedData,
        model: targetModel,
        keyLabel: currentKey.label,
        usage: result.usage,
        attempts,
      };
    } catch (err: any) {
      const latencyMs = Date.now() - callStartTime;
      const gemError =
        err instanceof GeminiError
          ? err
          : new GeminiError('network', err?.message || 'Unknown network error', undefined, undefined, targetModel);

      lastError = gemError;

      const logEntry: AttemptLog = {
        keyLabel: currentKey.label,
        model: targetModel,
        ok: false,
        kind: gemError.kind,
        latencyMs,
        waitedMs,
      };
      attempts.push(logEntry);
      onAttempt?.(logEntry);

      // Handle specific error kinds
      if (gemError.kind === 'rate_limit') {
        const cd = (gemError.retryAfterMs ?? 20_000) + Math.random() * 1500;
        cooldownMap.set(currentKey.key, Date.now() + cd);
      } else if (gemError.kind === 'quota_daily') {
        const nextPacificMidnight = getNextPacificMidnightMs();
        cooldownMap.set(currentKey.key, nextPacificMidnight);

        // Update key status in store to rate_limited
        const updatedConfig = { ...globalState.apiKeyConfig };
        if (currentKey.key === updatedConfig.primaryKey) {
          updatedConfig.keyStatuses = {
            ...(updatedConfig.keyStatuses || {}),
            primary: 'rate_limited',
          };
        } else if (updatedConfig.fallbackKeys) {
          updatedConfig.fallbackKeys = updatedConfig.fallbackKeys.map((f) =>
            f.key === currentKey.key ? { ...f, status: 'rate_limited' } : f
          );
        }
        updateState({ apiKeyConfig: updatedConfig });
        audioStorage.saveApiKeyConfig(updatedConfig).catch(() => {});
      } else if (gemError.kind === 'auth') {
        // Mark key invalid, never retry
        const updatedConfig = { ...globalState.apiKeyConfig };
        if (currentKey.key === updatedConfig.primaryKey) {
          updatedConfig.keyStatuses = {
            ...(updatedConfig.keyStatuses || {}),
            primary: 'invalid',
          };
        } else if (updatedConfig.fallbackKeys) {
          updatedConfig.fallbackKeys = updatedConfig.fallbackKeys.map((f) =>
            f.key === currentKey.key ? { ...f, status: 'invalid' } : f
          );
        }
        updateState({ apiKeyConfig: updatedConfig });
        audioStorage.saveApiKeyConfig(updatedConfig).catch(() => {});
      }

      // Record failover log in storage
      const failoverLog: KeyFailoverLog = {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        action: gemError.kind === 'quota_daily' ? 'quota_exhausted' : 'key_failed',
        keyLabel: currentKey.label,
        statusCode: gemError.status,
        reason: gemError.message,
        latencyMs,
        modelUsed: targetModel,
      };
      audioStorage.addFailoverLog(failoverLog).catch(() => {});

      // Fatal non-retryable errors: throw immediately
      if (
        gemError.kind === 'bad_request' ||
        gemError.kind === 'safety_blocked' ||
        gemError.kind === 'parse' ||
        gemError.kind === 'model_not_found'
      ) {
        throw gemError;
      }

      // Network / server / timeout errors: apply exponential backoff before next attempt
      if (gemError.kind === 'network' || gemError.kind === 'server' || gemError.kind === 'timeout') {
        const tries = attemptsPerKey.get(currentKey.key) || 1;
        const backoffMs = 600 * Math.pow(2, tries) + Math.random() * 400;
        await delay(backoffMs, signal);
      }
    } finally {
      inFlightCountMap.set(
        currentKey.key,
        Math.max(0, (inFlightCountMap.get(currentKey.key) || 1) - 1)
      );
    }
  }

  throw (
    lastError ||
    new GeminiError(
      'rate_limit',
      'Exceeded attempt budget across all configured API keys.',
      undefined,
      undefined,
      targetModel
    )
  );
}
