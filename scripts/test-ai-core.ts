/*
 * Check AI and playlist core behavior.
 * Run focused assertions against playlist generation helpers.
 * Run with `npm run test:ai`.
 */

import assert from 'node:assert';
import {
  parseModelId,
  formatModelId,
  compareVersions,
  freeTierHint,
  suggestNewer,
} from '../lib/ai/gemini/modelId';
import {
  buildThinkingConfig,
  parseGeminiErrorBody,
  redactKey,
} from '../lib/ai/gemini/client';

console.log('--- Starting Bajaate Raho AI Core Unit Tests ---');

// 1. T1.3 Table Verification
const t1 = parseModelId('gemini-3.8-flash');
assert.strictEqual(t1.valid, true);
assert.strictEqual(t1.version, '3.8');
assert.strictEqual(t1.tier, 'flash');
assert.strictEqual(t1.normalized, 'gemini-3.8-flash');

const t2 = parseModelId('models/gemini-3.9-flash');
assert.strictEqual(t2.valid, true);
assert.strictEqual(t2.version, '3.9');
assert.strictEqual(t2.tier, 'flash');
assert.strictEqual(t2.normalized, 'gemini-3.9-flash');

const t3 = parseModelId('gemini-3.1-flash-lite-preview');
assert.strictEqual(t3.valid, true);
assert.strictEqual(t3.version, '3.1');
assert.strictEqual(t3.tier, 'flash-lite');
assert.strictEqual(t3.isPreview, true);

const t4 = parseModelId('gemini-2.5-pro');
assert.strictEqual(t4.valid, true);
assert.strictEqual(t4.version, '2.5');
assert.strictEqual(t4.tier, 'pro');
assert.strictEqual(freeTierHint(t4), 'paid');

const t5 = parseModelId('gemini-flash-latest');
assert.strictEqual(t5.valid, true);
assert.strictEqual(t5.version, null);
assert.strictEqual(t5.tier, 'flash');
assert.strictEqual(t5.isLatestAlias, true);

const t6 = parseModelId('GEMINI-4-FLASH');
assert.strictEqual(t6.valid, true);
assert.strictEqual(t6.version, '4');
assert.strictEqual(t6.tier, 'flash');
assert.strictEqual(t6.normalized, 'gemini-4-flash');

const t7 = parseModelId('gemma-3-27b-it');
assert.strictEqual(t7.valid, true);
assert.strictEqual(t7.version, null);
assert.strictEqual(t7.tier, 'other');

const t8 = parseModelId('gemini 3.8 flash');
assert.strictEqual(t8.valid, true);
assert.strictEqual(t8.normalized, 'gemini-3.8-flash');

const t9a = parseModelId('');
assert.strictEqual(t9a.valid, false);

const t9b = parseModelId('../etc');
assert.strictEqual(t9b.valid, false);

console.log('✓ Model ID parsing table passed');

// 2. compareVersions
assert.ok(compareVersions('3.10', '3.9') > 0, '3.10 should be greater than 3.9');
assert.strictEqual(compareVersions('3.8', '3.8'), 0);
assert.ok(compareVersions('3.8', '3.9') < 0);
assert.ok(compareVersions('4', '3.9') > 0);
console.log('✓ compareVersions passed');

// 3. suggestNewer
const newer = suggestNewer('gemini-3.8-flash', [
  'gemini-3.9-flash-preview',
  'gemini-3.9-flash',
  'gemini-3.8-flash-lite',
]);
assert.strictEqual(newer, 'gemini-3.9-flash');
console.log('✓ suggestNewer passed');

// 4. formatModelId
assert.strictEqual(formatModelId({ version: '3.9', tier: 'flash' }), 'gemini-3.9-flash');
assert.strictEqual(
  formatModelId({ version: '3.1', tier: 'flash-lite', suffix: 'preview' }),
  'gemini-3.1-flash-lite-preview'
);
console.log('✓ formatModelId passed');

// 5. buildThinkingConfig
const tc38 = buildThinkingConfig('gemini-3.8-flash', 'medium');
assert.deepStrictEqual(tc38, { thinkingLevel: 'medium' });

const tc25 = buildThinkingConfig('gemini-2.5-flash', 'low');
assert.deepStrictEqual(tc25, { thinkingBudget: 1024 });

const tcAuto = buildThinkingConfig('gemini-3.8-flash', 'auto');
assert.strictEqual(tcAuto, undefined);

console.log('✓ buildThinkingConfig passed');

// 6. Error mapping fixtures
// Fixture 1: 429 rate limit with RetryInfo delay
const errRateLimit = parseGeminiErrorBody(429, {
  error: {
    status: 'RESOURCE_EXHAUSTED',
    message: 'Quota exceeded',
    details: [
      {
        '@type': 'type.googleapis.com/google.rpc.RetryInfo',
        retryDelay: '34s',
      },
    ],
  },
});
assert.strictEqual(errRateLimit.kind, 'rate_limit');
assert.strictEqual(errRateLimit.retryAfterMs, 34000);

// Fixture 2: 429 daily quota failure
const errQuotaDaily = parseGeminiErrorBody(429, {
  error: {
    status: 'RESOURCE_EXHAUSTED',
    message: 'Quota exceeded for GenerateRequestsPerDayPerProjectPerModel-FreeTier',
    details: [
      {
        '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
        violations: [
          {
            quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier',
            description: 'Requests per day quota exceeded',
          },
        ],
      },
    ],
  },
});
assert.strictEqual(errQuotaDaily.kind, 'quota_daily');

// Fixture 3: 400 Invalid API Key
const errAuth400 = parseGeminiErrorBody(400, {
  error: {
    status: 'INVALID_ARGUMENT',
    message: 'API key not valid. Please pass a valid API key.',
  },
});
assert.strictEqual(errAuth400.kind, 'auth');

// Fixture 4: 403 Permission Denied
const errAuth403 = parseGeminiErrorBody(403, {
  error: {
    status: 'PERMISSION_DENIED',
    message: 'User location is not supported for the API use.',
  },
});
assert.strictEqual(errAuth403.kind, 'auth');

// Fixture 5: 404 Model Not Found
const errNotFound = parseGeminiErrorBody(404, {
  error: {
    status: 'NOT_FOUND',
    message: 'models/gemini-9-flash is not found',
  },
});
assert.strictEqual(errNotFound.kind, 'model_not_found');

// Fixture 6: 503 Unavailable / Server
const errServer = parseGeminiErrorBody(503, {
  error: {
    status: 'UNAVAILABLE',
    message: 'The service is temporarily unavailable.',
  },
});
assert.strictEqual(errServer.kind, 'server');

console.log('✓ Error mapping fixtures passed');

// 7. redactKey
assert.strictEqual(redactKey('AIzaSyDxyz1234567890abcdef9xK4'), 'AIzaSy...9xK4');
console.log('✓ redactKey passed');

console.log('\nAll AI Core unit tests passed successfully (100% verified)!');
