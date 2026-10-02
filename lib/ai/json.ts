/**
 * Robust JSON parser for AI outputs that strips Markdown fences, leading/trailing chatter,
 * and extracts cleanly formatted JSON payloads.
 */
export function parseJsonFromAiResponse<T>(text: string): T {
  if (!text || typeof text !== 'string') {
    throw new Error('AI returned an empty or non-string response.');
  }

  let cleaned = text.trim();

  // 1. Remove Markdown code block wrappers
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }

  // 2. Locate first { or [ and last } or ]
  const firstBrace = cleaned.indexOf('{');
  const firstBracket = cleaned.indexOf('[');

  let startIdx = -1;
  let endIdx = -1;

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    startIdx = firstBrace;
    endIdx = cleaned.lastIndexOf('}');
  } else if (firstBracket !== -1) {
    startIdx = firstBracket;
    endIdx = cleaned.lastIndexOf(']');
  }

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    cleaned = cleaned.slice(startIdx, endIdx + 1);
  }

  try {
    return JSON.parse(cleaned) as T;
  } catch (err: any) {
    // Attempt standard trailing comma cleanup
    try {
      const sanitized = cleaned
        .replace(/,\s*([}\]])/g, '$1')
        .replace(/([{,]\s*)([a-zA-Z0-9_$]+)\s*:/g, '$1"$2":');
      return JSON.parse(sanitized) as T;
    } catch {
      throw new Error(`Failed to parse AI response as JSON: ${err.message}. Raw output preview: "${text.slice(0, 150)}..."`);
    }
  }
}
