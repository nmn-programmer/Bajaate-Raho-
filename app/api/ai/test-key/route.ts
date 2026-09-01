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
      model: 'gemini-3.5-flash',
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
    const isRateLimited = errorMsg.includes('429') || errorMsg.includes('quota') || errorMsg.includes('RESOURCE_EXHAUSTED');
    const isInvalid = errorMsg.includes('401') || errorMsg.includes('403') || errorMsg.includes('API_KEY_INVALID');

    return NextResponse.json({
      success: false,
      status: isRateLimited ? 'rate_limited' : isInvalid ? 'invalid' : 'error',
      error: errorMsg,
    });
  }
}
