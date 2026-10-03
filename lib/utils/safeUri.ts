/**
 * Safe URI Encoding/Decoding Utilities
 * Prevents Uncaught URIError: URI malformed when handling raw metadata,
 * ID3 tags, filenames, or remote URLs with lone surrogates or corrupt encoding.
 */

export function safeEncodeURIComponent(str: unknown): string {
  if (str === null || str === undefined) return '';
  const inputStr = String(str);
  try {
    const wellFormedStr =
      typeof inputStr.toWellFormed === 'function' ? inputStr.toWellFormed() : inputStr;
    return encodeURIComponent(wellFormedStr);
  } catch {
    try {
      // Strip lone surrogates (\uD800-\uDFFF)
      const sanitized = inputStr.replace(
        /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
        ''
      );
      return encodeURIComponent(sanitized);
    } catch {
      // Ultimate fallback: strip all surrogates
      return encodeURIComponent(inputStr.replace(/[\uD800-\uDFFF]/g, ''));
    }
  }
}

export function safeDecodeURIComponent(str: unknown): string {
  if (str === null || str === undefined) return '';
  const inputStr = String(str);
  try {
    return decodeURIComponent(inputStr);
  } catch {
    try {
      return inputStr.replace(/%[0-9a-f]{2}/gi, (match) => {
        try {
          return decodeURIComponent(match);
        } catch {
          return match;
        }
      });
    } catch {
      return inputStr;
    }
  }
}
