/*
 * Provide logger logic for logger.ts.
 * Keep this logger.ts behavior reusable across the app.
 * Uses `lib/ai/gemini/client.ts`.
 */

import { redactKey } from './ai/gemini/client';

const isDev = process.env.NODE_ENV !== 'production';

function sanitizeArg(arg: unknown): unknown {
  if (typeof arg === 'string') {
    return arg.replace(/AIzaSy[A-Za-z0-9_-]{33}/g, (match) => redactKey(match));
  }
  if (arg instanceof Error) {
    arg.message = arg.message.replace(/AIzaSy[A-Za-z0-9_-]{33}/g, (match) => redactKey(match));
    if (arg.stack) {
      arg.stack = arg.stack.replace(/AIzaSy[A-Za-z0-9_-]{33}/g, (match) => redactKey(match));
    }
    return arg;
  }
  if (arg && typeof arg === 'object') {
    try {
      const json = JSON.stringify(arg);
      const redacted = json.replace(/AIzaSy[A-Za-z0-9_-]{33}/g, (match) => redactKey(match));
      return JSON.parse(redacted);
    } catch {
      return arg;
    }
  }
  return arg;
}

function sanitizeArgs(args: unknown[]): unknown[] {
  return args.map(sanitizeArg);
}

export const logger = {
  debug(scope: string, ...args: unknown[]) {
    if (isDev) {
      console.debug(`[${scope}]`, ...sanitizeArgs(args));
    }
  },
  warn(scope: string, ...args: unknown[]) {
    if (isDev) {
      console.warn(`[${scope}]`, ...sanitizeArgs(args));
    }
  },
  error(scope: string, ...args: unknown[]) {
    console.error(`[${scope}]`, ...sanitizeArgs(args));
  },
  info(scope: string, ...args: unknown[]) {
    if (isDev) {
      console.info(`[${scope}]`, ...sanitizeArgs(args));
    }
  },
};
