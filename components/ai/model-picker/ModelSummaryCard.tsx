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

  return (
    <div className="space-y-3">
      <div className="rounded-3xl border border-orange-500/25 bg-gradient-to-br from-slate-900/90 via-slate-900/70 to-purple-950/40 p-4 sm:p-6 backdrop-blur-xl shadow-2xl relative overflow-hidden ring-1 ring-white/5">
        <div className="absolute top-0 right-0 w-72 h-72 bg-gradient-to-br from-orange-500/15 via-purple-500/10 to-transparent rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-10 -left-10 w-48 h-48 bg-amber-500/10 rounded-full blur-2xl pointer-events-none" />

        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center gap-2 mb-2.5">
              <div className="w-7 h-7 rounded-xl bg-orange-500/20 text-orange-400 flex items-center justify-center border border-orange-500/30 shadow-sm shadow-orange-500/20">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-orange-400/90">
                Active Generative AI Model
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono font-extrabold text-lg sm:text-xl text-orange-200 tracking-tight bg-slate-950/80 px-3.5 py-1 rounded-xl border border-orange-500/30 shadow-inner">
                {defaultModel}
              </span>

              {/* Tier Badge */}
              <span className="px-2.5 py-1 rounded-xl text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 uppercase tracking-wider flex items-center gap-1 shadow-sm">
                {parsed.tier === 'flash-lite' && <Zap className="w-3 h-3 text-amber-400" />}
                {parsed.tier === 'pro' && <Shield className="w-3 h-3 text-purple-400" />}
                {parsed.tier === 'flash' && <Sparkles className="w-3 h-3 text-orange-400" />}
                <span className="capitalize">{parsed.tier}</span>
              </span>

              {/* Free Tier Hint Chip */}
              <span
                className={`px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1 border ${
                  tierHint === 'likely'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : tierHint === 'paid'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
                title="Estimated from the model name — Google does not publish free limits per model; check AI Studio."
              >
                <Info className="w-3 h-3" />
                {tierHint === 'likely' ? 'Likely free' : tierHint === 'paid' ? 'May need paid plan' : 'Unknown tier'}
              </span>

              {/* Thinking Depth Chip */}
              <span className="px-2.5 py-1 rounded-xl text-xs font-medium bg-slate-950/80 text-slate-300 border border-slate-800 flex items-center gap-1">
                <Brain className="w-3 h-3 text-orange-400" />
                Thinking: {thinkingLabel}
              </span>
            </div>

            {/* Overrides indicator */}
            <div className="mt-3 flex items-center gap-3 text-xs text-slate-400">
              {overrideCount > 0 ? (
                <span className="text-orange-400 font-semibold flex items-center gap-1">
                  <Sliders className="w-3 h-3" /> {overrideCount} feature(s) use a specialized model override
                </span>
              ) : (
                <span className="text-slate-400">All client-side AI features share this default model.</span>
              )}

              <a
                href="https://aistudio.google.com/usage"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-slate-200 transition-colors flex items-center gap-1 text-[11px] text-slate-400"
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
              className="w-full md:w-auto min-h-[44px] px-6 py-2.5 rounded-2xl bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600 hover:brightness-110 text-slate-950 font-extrabold text-xs shadow-lg shadow-orange-500/20 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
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
