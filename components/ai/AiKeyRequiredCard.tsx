'use client';

/*
 * Render the Ai Key Required Card interface in the AI and playlist tools area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ai/playlist/PlaylistStudio.tsx`; imports `lib/store/playerStore.ts`, `components/ui/index.ts`.
 */

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Button } from '@/components/ui';
import { KeyRound, Sparkles, ExternalLink, ShieldCheck } from 'lucide-react';

interface AiKeyRequiredCardProps {
  featureName?: string;
  className?: string;
}

export function AiKeyRequiredCard({
  featureName = 'AI features',
  className = '',
}: AiKeyRequiredCardProps) {
  const [, actions] = usePlayerStore((s) => s);

  return (
    <div
      className={`rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-slate-900/96 to-amber-950/30 p-6 md:p-8 shadow-xl text-center flex flex-col items-center justify-center relative overflow-hidden ${className}`}
    >
      <div className="absolute -top-12 -right-12 w-40 h-40 rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.14)_0%,transparent_70%)] pointer-events-none" />
      <div className="absolute -bottom-12 -left-12 w-40 h-40 rounded-full bg-[radial-gradient(circle,rgba(249,115,22,0.14)_0%,transparent_70%)] pointer-events-none" />

      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white shadow-lg shadow-amber-500/25 mb-4 animate-in zoom-in-90 duration-300">
        <KeyRound className="w-7 h-7" />
      </div>

      <h3 className="text-xl font-bold text-foreground mb-2 flex items-center gap-2">
        <Sparkles className="w-5 h-5 text-amber-400" />
        Gemini API Key Required
      </h3>

      <p className="text-sm text-muted-foreground max-w-md mb-6 leading-relaxed">
        {featureName} run entirely client-side using your own personal Gemini API key. Free-tier keys are fast, private, and have generous limits.
      </p>

      <div className="flex flex-col sm:flex-row items-center gap-3 w-full max-w-xs justify-center">
        <Button
          type="button"
          variant="primary"
          size="md"
          onClick={() => actions.setActiveTab('keys')}
          leftIcon={<KeyRound className="w-4 h-4" />}
          className="w-full sm:w-auto"
        >
          Add API Key
        </Button>

        <a
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noopener noreferrer"
          className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-border bg-card/60 hover:bg-card text-foreground font-medium text-sm transition-all flex items-center justify-center gap-1.5 hover:border-amber-500/40"
        >
          <span>Get Free Key</span>
          <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
        </a>
      </div>

      <div className="mt-5 flex items-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="w-4 h-4 text-emerald-400" />
        <span>Your key is stored securely in local browser vault only</span>
      </div>
    </div>
  );
}
