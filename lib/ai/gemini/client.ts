/*
 * Provide client logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `lib/net/appFetch.ts`, `lib/utils/safeUri.ts`.
 */

import { appFetch } from '@/lib/net/appFetch';
import { safeEncodeURIComponent } from '@/lib/utils/safeUri';

export type GeminiErrorKind =
  | 'no_key'
  | 'auth'
  | 'rate_limit'
  | 'quota_daily'
  | 'model_not_found'
  | 'bad_request'
  | 'safety_blocked'
  | 'network'
  | 'timeout'
  | 'server'
  | 'parse';

export class GeminiError extends Error {
  public kind: GeminiErrorKind;
  public status?: number;
  public retryAfterMs?: number;
  public model?: string;

  constructor(
    kind: GeminiErrorKind,
    message: string,
    status?: number,
    retryAfterMs?: number,
    model?: string
  ) {
    super(message);
    this.name = 'GeminiError';
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.model = model;
  }
}

export type ThinkingLevel = 'low' | 'medium' | 'high';

export interface GeminiRequest {
  apiKey: string;
  model: string;
  prompt: string;
  systemInstruction?: string;
  responseMimeType?: 'application/json' | 'text/plain';
  responseSchema?: Record<string, unknown>;
  thinkingLevel?: ThinkingLevel | 'auto';
  maxOutputTokens?: number;
  googleSearch?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface GeminiUsage {
  promptTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
  totalTokens?: number;
}

export interface GeminiResult {
  text: string;
  usage: GeminiUsage;
  finishReason?: string;
  modelVersion?: string;
}

export interface GeminiModelInfo {
  id: string;
  displayName: string;
  description?: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  methods: string[];
  thinking?: boolean;
}

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Mask API key for secure logging and display. Never logs raw keys.
 */
export function redactKey(key: string): string {
  if (!key || key.length < 8) return '***';
  return `${key.slice(0, 6)}...${key.slice(-4)}`;
}

/**
 * Parses duration string like "34s" or "3.5s" into milliseconds.
 */
export function parseRetryDelayMs(delayStr?: string): number | undefined {
  if (!delayStr) return undefined;
  const match = delayStr.match(/^([\d.]+)\s*s?$/i);
  if (!match) return undefined;
  const sec = parseFloat(match[1]);
  return isNaN(sec) ? undefined : Math.round(sec * 1000);
}

/**
 * Constructs model-specific thinking configuration.
 * Never sends 'minimal' (returns HTTP 400 on Gemini 3.8+).
 */
export function buildThinkingConfig(
  model: string,
  level?: ThinkingLevel | 'auto'
): Record<string, unknown> | undefined {
  if (!level || level === 'auto') return undefined;

  const normalized = model.toLowerCase().replace(/^models\//, '');
  if (normalized.startsWith('gemini-3')) {
    return { thinkingLevel: level };
  }

  if (normalized.startsWith('gemini-2.5')) {
    const budgetMap: Record<ThinkingLevel, number> = {
      low: 1024,
      medium: 8192,
      high: 24576,
    };
    return { thinkingBudget: budgetMap[level] ?? 8192 };
  }

  return undefined;
}

/**
 * Parses error payload from Gemini REST API response.
 */
export function parseGeminiErrorBody(
  status: number,
  body: any,
  model?: string
): GeminiError {
  const errObj = body?.error || body;
  const apiStatus = errObj?.status as string | undefined;
  const apiMessage = (errObj?.message as string) || `HTTP error ${status}`;
  const details = Array.isArray(errObj?.details) ? errObj.details : [];

  let retryAfterMs: number | undefined;
  let isDailyQuota = false;

  for (const detail of details) {
    // Check RetryInfo
    if (detail['@type']?.includes('RetryInfo') || detail.retryDelay) {
      const parsed = parseRetryDelayMs(detail.retryDelay);
      if (parsed !== undefined) retryAfterMs = parsed;
    }

    // Check QuotaFailure
    if (detail['@type']?.includes('QuotaFailure') || Array.isArray(detail.violations)) {
      const violations = detail.violations || [detail];
      for (const v of violations) {
        const qId = `${v.quotaId || ''} ${v.quotaMetric || ''} ${v.description || ''}`.toLowerCase();
        if (qId.includes('perday') || qId.includes('daily') || qId.includes('day')) {
          isDailyQuota = true;
        }
      }
    }
  }

  // Check rate limit vs daily quota
  if (status === 429 || apiStatus === 'RESOURCE_EXHAUSTED') {
    if (isDailyQuota || apiMessage.toLowerCase().includes('perday') || apiMessage.toLowerCase().includes('daily')) {
      return new GeminiError('quota_daily', apiMessage, status, retryAfterMs, model);
    }
    return new GeminiError('rate_limit', apiMessage, status, retryAfterMs ?? 20_000, model);
  }

  if (status === 401 || apiStatus === 'UNAUTHENTICATED' || apiStatus === 'PERMISSION_DENIED') {
    return new GeminiError('auth', apiMessage, status, undefined, model);
  }

  if (status === 404 || apiStatus === 'NOT_FOUND') {
    return new GeminiError('model_not_found', apiMessage, status, undefined, model);
  }

  if (status === 400 || apiStatus === 'INVALID_ARGUMENT') {
    const lower = apiMessage.toLowerCase();
    if (lower.includes('api key not valid') || lower.includes('api_key_invalid') || lower.includes('key expired')) {
      return new GeminiError('auth', apiMessage, status, undefined, model);
    }
    return new GeminiError('bad_request', apiMessage, status, undefined, model);
  }

  if (status >= 500 || apiStatus === 'UNAVAILABLE' || apiStatus === 'INTERNAL') {
    return new GeminiError('server', apiMessage, status, undefined, model);
  }

  return new GeminiError('bad_request', apiMessage, status, undefined, model);
}

/**
 * Execute a Gemini generateContent request via client-side REST v1beta.
 */
export async function geminiGenerate(req: GeminiRequest): Promise<GeminiResult> {
  if (!req.apiKey || req.apiKey.trim().length === 0) {
    throw new GeminiError('no_key', 'Gemini API key is required.', undefined, undefined, req.model);
  }

  const cleanModel = req.model.trim().replace(/^models\//, '');
  const url = `${GEMINI_API_BASE}/models/${safeEncodeURIComponent(cleanModel)}:generateContent`;

  const makePayload = (withThinking: boolean) => {
    const generationConfig: Record<string, unknown> = {};
    if (req.responseMimeType) generationConfig.responseMimeType = req.responseMimeType;
    if (req.responseSchema) generationConfig.responseSchema = req.responseSchema;
    if (req.maxOutputTokens) generationConfig.maxOutputTokens = req.maxOutputTokens;
    if (withThinking) {
      const thinkingConfig = buildThinkingConfig(cleanModel, req.thinkingLevel);
      if (thinkingConfig) generationConfig.thinkingConfig = thinkingConfig;
    }

    const payload: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
    };

    if (req.systemInstruction) {
      payload.systemInstruction = {
        parts: [{ text: req.systemInstruction }],
      };
    }

    if (Object.keys(generationConfig).length > 0) {
      payload.generationConfig = generationConfig;
    }

    if (req.googleSearch) {
      payload.tools = [{ google_search: {} }];
    }

    return payload;
  };

  const executePost = async (payload: Record<string, unknown>): Promise<Response> => {
    return await appFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': req.apiKey.trim(),
      },
      body: JSON.stringify(payload),
      signal: req.signal,
      timeoutMs: req.timeoutMs ?? 90_000,
    });
  };

  let response: Response;
  try {
    response = await executePost(makePayload(true));
  } catch (err: any) {
    if (err.name === 'AbortError' || err.name === 'TimeoutError' || err.message?.includes('timed out')) {
      throw new GeminiError('timeout', `Request timed out: ${err.message}`, undefined, undefined, cleanModel);
    }
    throw new GeminiError('network', `Network connection failed: ${err.message}`, undefined, undefined, cleanModel);
  }

  // Handle potential 400 thinkingConfig incompatibility with one-time fallback retry
  if (!response.ok) {
    let errorJson: any = null;
    try {
      errorJson = await response.json();
    } catch {
      // not json
    }

    const errMessage = errorJson?.error?.message || '';
    if (response.status === 400 && errMessage.toLowerCase().includes('thinking')) {
      try {
        response = await executePost(makePayload(false));
      } catch (retryErr: any) {
        throw new GeminiError('network', `Retry without thinking failed: ${retryErr.message}`, undefined, undefined, cleanModel);
      }
    }

    if (!response.ok) {
      if (!errorJson) {
        try {
          errorJson = await response.json();
        } catch {
          errorJson = { error: { message: `HTTP ${response.status}: ${response.statusText}` } };
        }
      }
      throw parseGeminiErrorBody(response.status, errorJson, cleanModel);
    }
  }

  let data: any;
  try {
    data = await response.json();
  } catch (parseErr: any) {
    throw new GeminiError('parse', `Failed to parse response JSON: ${parseErr.message}`, response.status, undefined, cleanModel);
  }

  // Prompt feedback safety checks
  if (data?.promptFeedback?.blockReason) {
    throw new GeminiError(
      'safety_blocked',
      `Prompt was blocked by Gemini safety filters: ${data.promptFeedback.blockReason}`,
      response.status,
      undefined,
      cleanModel
    );
  }

  const candidate = data?.candidates?.[0];
  if (!candidate) {
    throw new GeminiError('parse', 'Gemini returned an empty candidate list.', response.status, undefined, cleanModel);
  }

  if (candidate.finishReason === 'SAFETY' || candidate.finishReason === 'PROHIBITED_CONTENT') {
    throw new GeminiError('safety_blocked', 'Response was flagged and blocked by safety policies.', response.status, undefined, cleanModel);
  }

  if (candidate.finishReason === 'MAX_TOKENS' && req.responseMimeType === 'application/json') {
    throw new GeminiError('parse', 'Response exceeded token limit before completing valid JSON structure.', response.status, undefined, cleanModel);
  }

  const parts = candidate.content?.parts || [];
  const text = parts
    .filter((p: any) => p && typeof p.text === 'string' && p.thought !== true)
    .map((p: any) => p.text)
    .join('');

  const usageMeta = data.usageMetadata || {};
  const usage: GeminiUsage = {
    promptTokens: usageMeta.promptTokenCount,
    outputTokens: usageMeta.candidatesTokenCount,
    thinkingTokens: usageMeta.thoughtsTokenCount,
    totalTokens: usageMeta.totalTokenCount,
  };

  return {
    text,
    usage,
    finishReason: candidate.finishReason,
    modelVersion: data.modelVersion,
  };
}

/**
 * Fetch detailed info for a single model (GET /v1beta/models/{id}).
 */
export async function geminiGetModel(
  apiKey: string,
  modelId: string,
  signal?: AbortSignal
): Promise<GeminiModelInfo> {
  if (!apiKey || apiKey.trim().length === 0) {
    throw new GeminiError('no_key', 'Gemini API key is required.');
  }

  const cleanId = modelId.trim().replace(/^models\//, '');
  const url = `${GEMINI_API_BASE}/models/${safeEncodeURIComponent(cleanId)}`;

  let res: Response;
  try {
    res = await appFetch(url, {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey.trim(),
      },
      signal,
      timeoutMs: 15_000,
    });
  } catch (err: any) {
    if (err.name === 'AbortError' || err.name === 'TimeoutError') {
      throw new GeminiError('timeout', `Model query timed out: ${err.message}`);
    }
    throw new GeminiError('network', `Network error querying model: ${err.message}`);
  }

  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({}));
    throw parseGeminiErrorBody(res.status, errorBody, cleanId);
  }

  const json = await res.json();
  const rawId = (json.name || cleanId).replace(/^models\//, '');

  return {
    id: rawId,
    displayName: json.displayName || rawId,
    description: json.description,
    inputTokenLimit: json.inputTokenLimit,
    outputTokenLimit: json.outputTokenLimit,
    methods: json.supportedGenerationMethods || [],
    thinking: rawId.startsWith('gemini-3') || rawId.startsWith('gemini-2.5'),
  };
}

/**
 * List all available models for an API key, following pagination tokens.
 */
export async function geminiListModels(
  apiKey: string,
  signal?: AbortSignal
): Promise<GeminiModelInfo[]> {
  if (!apiKey || apiKey.trim().length === 0) {
    throw new GeminiError('no_key', 'Gemini API key is required.');
  }

  const models: GeminiModelInfo[] = [];
  let pageToken: string | undefined = undefined;

  do {
    const query = new URLSearchParams({ pageSize: '1000' });
    if (pageToken) query.set('pageToken', pageToken);
    const url = `${GEMINI_API_BASE}/models?${query.toString()}`;

    let res: Response;
    try {
      res = await appFetch(url, {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey.trim(),
        },
        signal,
        timeoutMs: 15_000,
      });
    } catch (err: any) {
      if (err.name === 'AbortError' || err.name === 'TimeoutError') {
        throw new GeminiError('timeout', `List models timed out: ${err.message}`);
      }
      throw new GeminiError('network', `Network error listing models: ${err.message}`);
    }

    if (!res.ok) {
      const errorBody = await res.json().catch(() => ({}));
      throw parseGeminiErrorBody(res.status, errorBody);
    }

    const json = await res.json();
    const rawList = Array.isArray(json.models) ? json.models : [];

    for (const m of rawList) {
      const cleanId = (m.name || '').replace(/^models\//, '');
      if (!cleanId) continue;
      models.push({
        id: cleanId,
        displayName: m.displayName || cleanId,
        description: m.description,
        inputTokenLimit: m.inputTokenLimit,
        outputTokenLimit: m.outputTokenLimit,
        methods: m.supportedGenerationMethods || [],
        thinking: cleanId.startsWith('gemini-3') || cleanId.startsWith('gemini-2.5'),
      });
    }

    pageToken = json.nextPageToken;
  } while (pageToken);

  return models;
}
