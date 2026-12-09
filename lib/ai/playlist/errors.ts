/*
 * Provide errors logic for AI and playlist tools.
 * Keep this AI and playlist tools behavior reusable across the app.
 * Uses `lib/ai/gemini/client.ts`.
 */

import { GeminiErrorKind } from '@/lib/ai/gemini/client';

export type PlaylistEngineErrorKind = GeminiErrorKind | 'empty';
export type PlaylistAction = 'retry' | 'openKeys' | 'switchModel' | 'useBasic';

export class PlaylistEngineError extends Error {
  public kind: PlaylistEngineErrorKind;
  public userMessage: string;
  public retryAfterMs?: number;
  public actions: PlaylistAction[];

  constructor(
    kind: PlaylistEngineErrorKind,
    userMessage: string,
    retryAfterMs?: number,
    actions: PlaylistAction[] = ['retry']
  ) {
    super(userMessage);
    this.name = 'PlaylistEngineError';
    this.kind = kind;
    this.userMessage = userMessage;
    this.retryAfterMs = retryAfterMs;
    this.actions = actions;
  }
}

/**
 * Maps a low-level GeminiError or failure into an actionable PlaylistEngineError.
 */
export function mapToPlaylistError(err: any, model?: string): PlaylistEngineError {
  if (err instanceof PlaylistEngineError) return err;

  const kind: PlaylistEngineErrorKind = err?.kind || 'network';
  const retryAfterMs: number | undefined = err?.retryAfterMs;

  switch (kind) {
    case 'no_key':
      return new PlaylistEngineError(
        'no_key',
        'Add a Gemini API key in Settings to generate AI playlists.',
        undefined,
        ['openKeys', 'useBasic']
      );

    case 'rate_limit': {
      const sec = Math.ceil((retryAfterMs ?? 20_000) / 1000);
      return new PlaylistEngineError(
        'rate_limit',
        `Rate limit reached — please wait ${sec}s before retrying.`,
        retryAfterMs ?? 20_000,
        ['retry', 'openKeys', 'useBasic']
      );
    }

    case 'quota_daily':
      return new PlaylistEngineError(
        'quota_daily',
        'Daily free quota used up on all configured keys. Resets at midnight Pacific time or add another key.',
        undefined,
        ['openKeys', 'useBasic']
      );

    case 'auth':
      return new PlaylistEngineError(
        'auth',
        'Gemini API key is invalid or unauthorized. Please verify your key in Settings.',
        undefined,
        ['openKeys', 'useBasic']
      );

    case 'model_not_found':
      return new PlaylistEngineError(
        'model_not_found',
        `Model "${model || 'selected model'}" is not available for your API key. Pick another model in Settings.`,
        undefined,
        ['switchModel', 'retry', 'useBasic']
      );

    case 'safety_blocked':
      return new PlaylistEngineError(
        'safety_blocked',
        'Gemini safety filters declined this prompt. Please try rephrasing your request.',
        undefined,
        ['retry', 'useBasic']
      );

    case 'empty':
      return new PlaylistEngineError(
        'empty',
        'No tracks met the strictness threshold for this prompt. Try "Loose" mode or a broader prompt.',
        undefined,
        ['retry', 'useBasic']
      );

    case 'timeout':
      return new PlaylistEngineError(
        'timeout',
        'The curation request timed out. Please check your network connection and retry.',
        undefined,
        ['retry', 'useBasic']
      );

    default:
      return new PlaylistEngineError(
        kind,
        err?.message || 'Playlist generation failed. Check your network or try basic matching.',
        undefined,
        ['retry', 'useBasic']
      );
  }
}
