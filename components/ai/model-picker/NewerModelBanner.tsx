'use client';

import React, { useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { suggestNewer } from '@/lib/ai/gemini/modelId';
import { notify } from '@/lib/toast';
import { Sparkles, ArrowRight, X, BellOff } from 'lucide-react';

export function NewerModelBanner() {
  const [{ aiModelConfig }, actions] = usePlayerStore((s) => ({
    aiModelConfig: s.aiModelConfig,
  }));

  const candidate = useMemo(() => {
    if (!aiModelConfig.autoSuggestNewer) return null;
    const catalogModels = aiModelConfig.lastCatalog?.models?.map((m) => m.id) || [];
    if (catalogModels.length === 0) return null;

    const newer = suggestNewer(aiModelConfig.defaultModel, catalogModels);
    if (newer && newer !== aiModelConfig.dismissedSuggestion) {
      return newer;
    }
    return null;
  }, [aiModelConfig]);

  if (!candidate) return null;

  const handleSwitch = () => {
    try {
      actions.setDefaultAiModel(candidate);
      notify.success('AI Model Updated', `Default model switched to "${candidate}".`);
    } catch (err: any) {
      notify.error('Model Update Error', err?.message || 'Could not set default model');
    }
  };

  const handleDismiss = () => {
    actions.dismissModelSuggestion(candidate);
  };

  const handleNeverRemind = () => {
    actions.setAutoSuggestNewer(false);
    notify.info('Auto-Suggest Disabled', 'You can re-enable suggestions in Model Settings.');
  };

  return (
    <div className="rounded-2xl border border-orange-500/30 bg-gradient-to-r from-slate-900/90 via-purple-950/30 to-slate-900/90 p-4 backdrop-blur-md shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in-50 duration-300 ring-1 ring-white/5">
      <div className="flex items-start sm:items-center gap-3">
        <div className="w-8 h-8 rounded-xl bg-orange-500/20 text-orange-400 flex items-center justify-center flex-shrink-0 border border-orange-500/30 shadow-sm shadow-orange-500/20">
          <Sparkles className="w-4 h-4" />
        </div>
        <div>
          <span className="font-bold text-sm text-slate-100 flex items-center gap-2">
            New Model Available: <span className="font-mono text-orange-300 font-extrabold">{candidate}</span>
          </span>
          <p className="text-xs text-slate-400 mt-0.5">
            A newer release in your active model family is available in Google&apos;s catalog.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={handleSwitch}
          className="px-3.5 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-slate-950 text-xs font-extrabold shadow-sm transition-all flex items-center gap-1.5 active:scale-95 cursor-pointer"
        >
          <span>Switch to {candidate}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          className="px-2.5 py-1.5 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-300 transition-all cursor-pointer"
        >
          Not now
        </button>

        <button
          type="button"
          onClick={handleNeverRemind}
          title="Never remind me about new model versions"
          className="p-1.5 rounded-xl border border-transparent hover:border-slate-800 text-slate-400 hover:text-slate-100 transition-all cursor-pointer"
        >
          <BellOff className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
