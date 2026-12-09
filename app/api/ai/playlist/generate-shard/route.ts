/*
 * Handle POST requests for `/api/ai/playlist/generate-shard`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type } from '@google/genai';

interface ShardSongMetadata {
  id: string;
  title: string;
  artist: string;
  genre: string;
  year?: number;
  bpm?: number;
  energy?: number; // 0 - 100
  musicalKey?: string;
  mood?: string[];
  lyricHook?: string; // Concise 1-sentence lyrical hook
}

interface GenerateShardRequestBody {
  prompt: string;
  tracks: ShardSongMetadata[];
  apiKey?: string;
  keyLabel?: string;
  workerIndex?: number;
  totalShards?: number;
}

export async function POST(req: NextRequest) {
  const startTime = Date.now();

  try {
    const body: GenerateShardRequestBody = await req.json();
    const { prompt, tracks, apiKey, keyLabel = 'Worker', workerIndex = 0, totalShards = 1 } = body;

    if (!prompt || !prompt.trim()) {
      return NextResponse.json(
        { success: false, error: 'PROMPT_REQUIRED', message: 'Prompt is required' },
        { status: 400 }
      );
    }

    if (!tracks || !Array.isArray(tracks) || tracks.length === 0) {
      return NextResponse.json({
        success: true,
        data: {
          matchedTrackIds: [],
        },
        workerIndex,
        totalShards,
        analyzedCount: 0,
        elapsedMs: Date.now() - startTime,
      });
    }

    // Require user-provided API Key (never fall back to server-held environment keys)
    const targetApiKey = (apiKey && apiKey.trim().length > 5) ? apiKey.trim() : null;

    if (!targetApiKey) {
      return NextResponse.json(
        {
          success: false,
          error: 'NO_API_KEY',
          isRetryable: false,
          message: 'Add a Gemini API key in Settings → API Keys.',
          workerIndex,
        },
        { status: 401 }
      );
    }

    // Initialize GoogleGenAI SDK server-side
    const ai = new GoogleGenAI({ apiKey: targetApiKey });

    // Format lightweight track catalog (strictly under 200 tokens per song)
    const catalogPayload = tracks.map((t) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      genre: t.genre || 'Unknown',
      year: t.year || null,
      bpm: t.bpm || null,
      energy: t.energy ?? null,
      key: t.musicalKey || null,
      mood: t.mood && t.mood.length > 0 ? t.mood.slice(0, 3) : null,
      lyricHook: t.lyricHook ? t.lyricHook.slice(0, 100) : null,
    }));

    const systemInstruction = `You are a highly analytical Music Curator and Playlist Architect.
Your task is to analyze a batch of song metadata objects and identify which ones match the user's aesthetic, mood, or activity request.

### Instructions:
1. Parse the user's prompt carefully, paying attention to implicit acoustic requests (e.g., "chill" implies lower energy, "run" implies higher BPM).
2. Evaluate each song in the provided array.
3. Return ONLY a structured JSON object containing an array of matched track IDs and a short, 1-sentence reason why the song matches.
4. Be selective: only select songs that genuinely fit the vibe of the request.`;

    const userPrompt = `Target Audio Shard (${catalogPayload.length} songs assigned to this worker):
${JSON.stringify(catalogPayload)}

User Request / Aesthetic Goal: "${prompt.trim()}"

Analyze every song in this shard and select those that match.`;

    let response;
    try {
      response = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: userPrompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              matchedTrackIds: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    trackId: { type: Type.STRING },
                    reasonForMatch: { type: Type.STRING },
                  },
                  required: ['trackId', 'reasonForMatch'],
                },
              },
            },
            required: ['matchedTrackIds'],
          },
        },
      });
    } catch (apiErr: any) {
      const errMsg = (apiErr?.message || String(apiErr)).toLowerCase();
      console.warn(`[Shard Worker ${workerIndex}] Gemini API error:`, errMsg);

      // Check for Rate Limit (429) or Quota Exhaustion
      const isRateLimit =
        errMsg.includes('429') ||
        errMsg.includes('resource_exhausted') ||
        errMsg.includes('quota') ||
        errMsg.includes('rate limit');

      // Check for Invalid or Revoked API Key (401 / 403)
      const isAuthError =
        errMsg.includes('401') ||
        errMsg.includes('403') ||
        errMsg.includes('api_key_invalid') ||
        errMsg.includes('unauthenticated') ||
        errMsg.includes('permission_denied');

      return NextResponse.json(
        {
          success: false,
          error: isRateLimit ? 'RATE_LIMIT' : isAuthError ? 'INVALID_KEY' : 'API_ERROR',
          isRetryable: isRateLimit || isAuthError,
          message: apiErr?.message || 'Failed to analyze track shard with Gemini',
          workerIndex,
          keyLabel,
        },
        { status: isRateLimit ? 429 : isAuthError ? 401 : 500 }
      );
    }

    const responseText = response.text || '';
    let parsedData: { matchedTrackIds: { trackId: string; reasonForMatch: string }[] };

    try {
      parsedData = JSON.parse(responseText);
    } catch {
      // Clean possible markdown fences
      const cleaned = responseText.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
      parsedData = JSON.parse(cleaned);
    }

    // Filter matches to strictly ensure track IDs exist in the current shard
    const validTrackIdSet = new Set(tracks.map((t) => t.id));
    const safeMatches = (parsedData.matchedTrackIds || []).filter((m) =>
      validTrackIdSet.has(m.trackId)
    );

    return NextResponse.json({
      success: true,
      data: {
        matchedTrackIds: safeMatches,
      },
      workerIndex,
      totalShards,
      analyzedCount: tracks.length,
      matchedCount: safeMatches.length,
      elapsedMs: Date.now() - startTime,
      keyLabel,
    });
  } catch (err: any) {
    console.error('Unhandled error in generate-shard route:', err);
    return NextResponse.json(
      {
        success: false,
        error: 'SERVER_ERROR',
        isRetryable: true,
        message: err?.message || 'Unexpected server error while processing shard',
      },
      { status: 500 }
    );
  }
}
