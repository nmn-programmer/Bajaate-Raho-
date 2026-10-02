'use client';

import React, { useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { parseModelId, freeTierHint } from '@/lib/ai/gemini/modelId';
import { ModelPickerModal } from './ModelPickerModal';
import { NewerModelBanner } from './NewerModelBanner';
import {
  Sparkles,
  Sliders,
  Brain,
  Zap,
  Shield,
  Layers,
  Info,
  ExternalLink,
} from 'lucide-react';

export function ModelSummaryCard() {
  const [{ aiModelConfig, apiKeyConfig }] = usePlayerStore((s) => ({
    aiModelConfig: s.aiModelConfig,
    apiKeyConfig: s.apiKeyConfig,
  }));

  const [isModalOpen, setIsModalOpen] = useState(false);

  const defaultModel = aiModelConfig.defaultModel || 'gemini-3.8-flash';
  const parsed = parseModelId(defaultModel);
  const tierHint = freeTierHint(parsed);

  const overrides = aiModelConfig.featureOverrides || {};
  const overrideCount = Object.keys(overrides).filter((k) => Boolean(overrides[k as any])).length;

  const thinkingLabel =
    aiModelConfig.thinking === 'low'
      ? 'Low (Fast)'
      : aiModelConfig.thinking === 'high'
      ? 'High (Deep)'
      : aiModelConfig.thinking === 'medium'
      ? 'Medium'
      : 'Auto';

  const hasKey = Boolean(
    apiKeyConfig.primaryKey ||
      (apiKeyConfig.fallbackKeys && apiKeyConfig.fallbackKeys.length > 0)
  );

  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card/90 to-background p-4 sm:p-6 backdrop-blur-xl shadow-lg relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-primary/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <div className="w-7 h-7 rounded-xl bg-primary/20 text-primary flex items-center justify-center border border-primary/30">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Active Generative AI Model
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono font-extrabold text-lg sm:text-xl text-foreground tracking-tight bg-muted/60 px-3 py-1 rounded-xl border border-border/80">
                {defaultModel}
              </span>

              {/* Tier Badge */}
              <span className="px-2.5 py-1 rounded-xl text-xs font-bold bg-primary/20 text-primary border border-primary/30 uppercase tracking-wider flex items-center gap-1">
                {parsed.tier === 'flash-lite' && <Zap className="w-3 h-3" />}
                {parsed.tier === 'pro' && <Shield className="w-3 h-3" />}
                {parsed.tier === 'flash' && <Sparkles className="w-3 h-3" />}
                <span className="capitalize">{parsed.tier}</span>
              </span>

              {/* Free Tier Hint Chip */}
              <span
                className={`px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1 border ${
                  tierHint === 'free'
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    : tierHint === 'paid'
                    ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    : 'bg-slate-500/15 text-slate-400 border-slate-500/30'
                }`}
                title="Estimated from the model name — Google does not publish free limits per model; check AI Studio."
              >
                <Info className="w-3 h-3" />
                {tierHint === 'free' ? 'Likely free' : tierHint === 'paid' ? 'May need paid plan' : 'Unknown tier'}
              </span>

              {/* Thinking Depth Chip */}
              <span className="px-2.5 py-1 rounded-xl text-xs font-medium bg-muted text-muted-foreground border border-border flex items-center gap-1">
                <Brain className="w-3 h-3 text-primary" />
                Thinking: {thinkingLabel}
              </span>
            </div>

            {/* Overrides indicator */}
            <div className="mt-2.5 flex items-center gap-3 text-xs text-muted-foreground">
              {overrideCount > 0 ? (
                <span className="text-primary font-semibold flex items-center gap-1">
                  <Sliders className="w-3 h-3" /> {overrideCount} feature(s) use a specialized model override
                </span>
              ) : (
                <span>All client-side features (playlists, enrich, lyrics, ID) share this model.</span>
              )}

              <a
                href="https://aistudio.google.com/usage"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground transition-colors flex items-center gap-1 text-[11px]"
              >
                <span>Check AI Studio limits</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto flex-shrink-0">
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="w-full md:w-auto min-h-[44px] px-6 py-2.5 rounded-2xl bg-gradient-to-r from-primary to-indigo-600 hover:brightness-110 text-white font-bold text-xs shadow-md shadow-primary/20 active:scale-95 transition-all flex items-center justify-center gap-2"
            >
              <Sliders className="w-4 h-4" />
              Change Model
            </button>
          </div>
        </div>
      </div>

      {/* Newer Model Suggestion Banner */}
      <NewerModelBanner />

      {/* Model Picker Modal */}
      <ModelPickerModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
}
