/*
 * Provide key check logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `lib/net/appFetch.ts`, `lib/ai/gemini/client.ts`.
 */

import { appFetch } from '@/lib/net/appFetch';
import { parseGeminiErrorBody } from './client';

export interface KeyCheckResult {
  status: 'working' | 'invalid' | 'rate_limited' | 'error';
  latencyMs: number;
  modelCount?: number;
  error?: string;
}

/**
 * Validates a Gemini API key using a lightweight GET /models?pageSize=1 request.
 * Does NOT spend generation quota or invoke generateContent.
 */
export async function checkKey(apiKey: string): Promise<KeyCheckResult> {
  const cleanKey = apiKey ? apiKey.trim() : '';
  if (!cleanKey) {
    return {
      status: 'invalid',
      latencyMs: 0,
      error: 'API key is empty',
    };
  }

  const startTime = Date.now();
  const url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1';

  try {
    const res = await appFetch(url, {
      method: 'GET',
      headers: {
        'x-goog-api-key': cleanKey,
      },
      timeoutMs: 15_000,
    });

    const latencyMs = Date.now() - startTime;

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      const count = Array.isArray(data.models) ? data.models.length : 1;
      return {
        status: 'working',
        latencyMs,
        modelCount: count,
      };
    }

    const errJson = await res.json().catch(() => ({}));
    const geminiErr = parseGeminiErrorBody(res.status, errJson);

    if (geminiErr.kind === 'auth') {
      return {
        status: 'invalid',
        latencyMs,
        error: geminiErr.message || 'API key is invalid or unauthorized.',
      };
    }

    if (geminiErr.kind === 'rate_limit' || geminiErr.kind === 'quota_daily') {
      return {
        status: 'rate_limited',
        latencyMs,
        error: geminiErr.message || 'Rate limit reached on this key.',
      };
    }

    return {
      status: 'error',
      latencyMs,
      error: geminiErr.message || `HTTP ${res.status}: Check failed`,
    };
  } catch (err: any) {
    const latencyMs = Date.now() - startTime;
    return {
      status: 'error',
      latencyMs,
      error: err?.message || 'Network connection failed while checking key.',
    };
  }
}
