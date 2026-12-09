/*
 * Provide model id logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Used by `components/ai/model-picker/ModelCatalogList.tsx`, `components/ai/model-picker/ModelIdBuilder.tsx`.
 */

export type ModelTier = 'flash-lite' | 'flash' | 'pro' | 'other';

export interface ParsedModelId {
  raw: string;
  normalized: string;
  valid: boolean;
  version: string | null; // e.g. '3.8' or '4'
  major: number | null;
  minor: number | null;
  tier: ModelTier;
  suffix: string; // e.g. 'preview', '001', 'preview-09-2026'
  isPreview: boolean;
  isLatestAlias: boolean;
  error?: string;
}

const VERSIONED_RE = /^gemini-(\d+(?:\.\d+)?)-(flash-lite|flash|pro)(?:-(.+))?$/;
const ALIAS_RE = /^gemini-(flash-lite|flash|pro)-latest$/;
const GENERIC_VALID_RE = /^[a-z0-9][a-z0-9._-]{2,63}$/;

/**
 * Normalizes and parses any Gemini or open model identifier.
 * Works seamlessly with future models (e.g. gemini-3.9-flash, gemini-4-flash).
 */
export function parseModelId(rawInput: string): ParsedModelId {
  const raw = rawInput || '';
  if (!raw.trim()) {
    return {
      raw,
      normalized: '',
      valid: false,
      version: null,
      major: null,
      minor: null,
      tier: 'other',
      suffix: '',
      isPreview: false,
      isLatestAlias: false,
      error: 'Model ID cannot be empty',
    };
  }

  // Strip leading 'models/', collapse spaces into dashes, lowercase
  const normalized = raw
    .trim()
    .replace(/^models\//i, '')
    .replace(/\s+/g, '-')
    .toLowerCase();

  if (!GENERIC_VALID_RE.test(normalized)) {
    return {
      raw,
      normalized,
      valid: false,
      version: null,
      major: null,
      minor: null,
      tier: 'other',
      suffix: '',
      isPreview: false,
      isLatestAlias: false,
      error: 'Invalid Model ID format',
    };
  }

  // 1. Versioned pattern: gemini-3.8-flash, gemini-3.1-flash-lite-preview, gemini-4-flash
  const versionMatch = normalized.match(VERSIONED_RE);
  if (versionMatch) {
    const versionStr = versionMatch[1];
    const tier = versionMatch[2] as ModelTier;
    const suffix = versionMatch[3] || '';

    const parts = versionStr.split('.').map((p) => parseInt(p, 10));
    const major = parts[0] ?? null;
    const minor = parts.length > 1 ? (parts[1] ?? 0) : 0;
    const isPreview = suffix.includes('preview');

    return {
      raw,
      normalized,
      valid: true,
      version: versionStr,
      major,
      minor,
      tier,
      suffix,
      isPreview,
      isLatestAlias: false,
    };
  }

  // 2. Alias pattern: gemini-flash-latest, gemini-pro-latest
  const aliasMatch = normalized.match(ALIAS_RE);
  if (aliasMatch) {
    const tier = aliasMatch[1] as ModelTier;
    return {
      raw,
      normalized,
      valid: true,
      version: null,
      major: null,
      minor: null,
      tier,
      suffix: 'latest',
      isPreview: false,
      isLatestAlias: true,
    };
  }

  // 3. Generic other identifier (e.g. gemma-3-27b-it, custom tuned models)
  return {
    raw,
    normalized,
    valid: true,
    version: null,
    major: null,
    minor: null,
    tier: 'other',
    suffix: '',
    isPreview: normalized.includes('preview'),
    isLatestAlias: normalized.endsWith('-latest'),
  };
}

/**
 * Formats a model string from structured parameters.
 */
export function formatModelId(opts: {
  version: string;
  tier: ModelTier;
  suffix?: string;
}): string {
  const version = opts.version.trim();
  if (!/^\d+(\.\d+)?$/.test(version)) {
    throw new Error(`Invalid version format "${version}". Expected numeric format like "3.8" or "4".`);
  }

  const base = `gemini-${version}-${opts.tier}`;
  if (opts.suffix && opts.suffix.trim()) {
    return `${base}-${opts.suffix.trim().toLowerCase()}`;
  }
  return base;
}

/**
 * Numeric version comparison (e.g. "3.10" > "3.9").
 * Returns positive if a > b, negative if a < b, 0 if equal.
 */
export function compareVersions(a: string | null, b: string | null): number {
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;

  const aParts = a.split('.').map((p) => parseInt(p, 10));
  const bParts = b.split('.').map((p) => parseInt(p, 10));
  const maxLen = Math.max(aParts.length, bParts.length);

  for (let i = 0; i < maxLen; i++) {
    const aVal = aParts[i] ?? 0;
    const bVal = bParts[i] ?? 0;
    if (aVal !== bVal) {
      return aVal - bVal;
    }
  }

  return 0;
}

/**
 * Heuristic indicator for free-tier compatibility.
 * Google generally supports Flash and Flash-Lite on the free tier, whereas Pro requires a paid tier.
 */
export function freeTierHint(parsed: ParsedModelId): 'likely' | 'paid' | 'unknown' {
  if (!parsed.valid) return 'unknown';
  if (parsed.tier === 'flash' || parsed.tier === 'flash-lite') return 'likely';
  if (parsed.tier === 'pro') return 'paid';
  return 'unknown';
}

/**
 * Evaluates available catalog model IDs and suggests a newer release if available.
 * Favors the same tier, strictly higher version, and non-preview over preview releases.
 */
export function suggestNewer(
  currentId: string,
  availableIds: string[]
): string | null {
  const current = parseModelId(currentId);
  if (!current.valid || !current.version) return null;

  const candidates = availableIds
    .map(parseModelId)
    .filter(
      (m) =>
        m.valid &&
        m.version &&
        m.tier === current.tier &&
        compareVersions(m.version, current.version) > 0
    );

  if (candidates.length === 0) return null;

  // Sort candidates:
  // 1. Highest version first
  // 2. Non-preview preferred over preview
  candidates.sort((a, b) => {
    const vCmp = compareVersions(b.version, a.version);
    if (vCmp !== 0) return vCmp;
    if (a.isPreview && !b.isPreview) return 1;
    if (!a.isPreview && b.isPreview) return -1;
    return 0;
  });

  return candidates[0].normalized;
}
