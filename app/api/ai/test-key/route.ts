/*
 * Handle POST requests for `/api/ai/test-key`.
 * Check request data, run the server-side action, and return an HTTP response.
 * Called by web clients; Tauri static exports leave this server route out.
 */

import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';

export async function POST(req: NextRequest) {
  try {
    const { apiKey }: { apiKey?: string } = await req.json();

    if (!apiKey || apiKey.trim() === '') {
      return NextResponse.json({ success: false, error: 'API key is required' }, { status: 400 });
    }

    const startTime = Date.now();
    const ai = new GoogleGenAI({
      apiKey: apiKey.trim(),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: 'Ping test. Reply with word "PONG"',
    });

    const latencyMs = Date.now() - startTime;
    const text = response.text || '';

    return NextResponse.json({
      success: true,
      status: 'working',
      latencyMs,
      message: 'Key is valid and active',
      reply: text.trim(),
    });
  } catch (err: any) {
    const errorMsg = err.message || String(err);
    const lower = errorMsg.toLowerCase();
    const isRateLimited = lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted');
    const isInvalid = lower.includes('401') || lower.includes('403') || lower.includes('api_key_invalid') || lower.includes('permission_denied');

    return NextResponse.json({
      success: false,
      status: isRateLimited ? 'rate_limited' : isInvalid ? 'invalid' : 'error',
      error: errorMsg,
    });
  }
}
