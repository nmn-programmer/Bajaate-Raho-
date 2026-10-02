'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { GeminiFeatureId, ThinkingPreference } from '@/types/audio';
import { parseModelId } from '@/lib/ai/gemini/modelId';
import { notify } from '@/lib/toast';
import { Dialog } from '@/components/ui';
import { ModelCatalogList } from './ModelCatalogList';
import { ModelIdBuilder } from './ModelIdBuilder';
import { FeatureOverrides } from './FeatureOverrides';
import { useModelValidation } from './useModelValidation';
import {
  X,
  Sparkles,
  Zap,
  Check,
  AlertCircle,
  Sliders,
  Info,
  ChevronDown,
  ChevronUp,
  Brain,
  ShieldCheck,
} from 'lucide-react';

interface ModelPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialFeatureTab?: GeminiFeatureId;
}

export function ModelPickerModal({
  isOpen,
  onClose,
  initialFeatureTab,
}: ModelPickerModalProps) {
  const [{ aiModelConfig, apiKeyConfig }, actions] = usePlayerStore((s) => ({
    aiModelConfig: s.aiModelConfig,
    apiKeyConfig: s.apiKeyConfig,
  }));

  // Local Draft State
  const [draftDefaultModel, setDraftDefaultModel] = useState(aiModelConfig.defaultModel);
  const [draftThinking, setDraftThinking] = useState<ThinkingPreference>(aiModelConfig.thinking || 'auto');
  const [draftOverrides, setDraftOverrides] = useState<Partial<Record<GeminiFeatureId, string>>>(
    aiModelConfig.featureOverrides || {}
  );
  const [showDetails, setShowDetails] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Sync draft when modal opens
  useEffect(() => {
    if (isOpen) {
      setDraftDefaultModel(aiModelConfig.defaultModel);
      setDraftThinking(aiModelConfig.thinking || 'auto');
      setDraftOverrides(aiModelConfig.featureOverrides || {});
      setConfirmDiscard(false);
    }
  }, [isOpen, aiModelConfig]);

  // Model Validation for draft
  const { status, info, errorMsg, hasKey } = useModelValidation(draftDefaultModel, true);

  // Dirty check
  const isDirty = useMemo(() => {
    if (draftDefaultModel !== aiModelConfig.defaultModel) return true;
    if (draftThinking !== aiModelConfig.thinking) return true;
    const oldKeys = Object.keys(aiModelConfig.featureOverrides || {});
    const newKeys = Object.keys(draftOverrides);
    if (oldKeys.length !== newKeys.length) return true;
    for (const k of oldKeys) {
      if (
        aiModelConfig.featureOverrides?.[k as GeminiFeatureId] !==
        draftOverrides[k as GeminiFeatureId]
      ) {
        return true;
      }
    }
    return false;
  }, [draftDefaultModel, draftThinking, draftOverrides, aiModelConfig]);

  const handleAttemptClose = () => {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

  const handleSave = () => {
    const parsed = parseModelId(draftDefaultModel);
    if (!parsed.valid || !parsed.normalized) {
      notify.error('Invalid Model ID', parsed.error || 'Please enter a valid model format.');
      return;
    }

    try {
      // 1. Set default model
      actions.setDefaultAiModel(parsed.normalized);

      // 2. Set global thinking
      actions.setThinkingPreference(draftThinking);

      // 3. Set feature overrides
      const features: GeminiFeatureId[] = [
        'playlist',
        'enrich',
        'identify',
        'lyrics',
        'semanticSearch',
        'lyricsVideoSearch',
      ];
      for (const f of features) {
        const custom = draftOverrides[f];
        actions.setFeatureAiModel(f, custom || null);
      }

      notify.success('AI Model Saved', `Default model set to "${parsed.normalized}".`);
      onClose();
    } catch (err: any) {
      notify.error('Save Error', err?.message || 'Failed to persist model configuration.');
    }
  };

  const availableModelsForDropdown = useMemo(() => {
    const catalog = aiModelConfig.lastCatalog?.models || [];
    const set = new Map<string, string>();
    set.set('gemini-3.8-flash', 'Gemini 3.8 Flash');
    set.set('gemini-3.1-flash-lite-preview', 'Gemini 3.1 Flash-Lite');
    set.set('gemini-2.5-flash', 'Gemini 2.5 Flash');
    set.set('gemini-2.5-pro', 'Gemini 2.5 Pro');

    for (const m of catalog) {
      set.set(m.id, m.displayName || m.id);
    }
    for (const r of aiModelConfig.recentModels || []) {
      if (!set.has(r)) set.set(r, r);
    }

    return Array.from(set.entries()).map(([id, displayName]) => ({ id, displayName }));
  }, [aiModelConfig]);

  const parsedDraft = parseModelId(draftDefaultModel);

  return (
    <Dialog
      isOpen={isOpen}
      onClose={handleAttemptClose}
      className="h-[100dvh] max-h-[100dvh] w-full rounded-none sm:h-auto sm:max-h-[85vh] sm:max-w-2xl sm:rounded-3xl p-0 overflow-hidden flex flex-col bg-slate-950/95 backdrop-blur-2xl border border-slate-800 shadow-2xl ring-1 ring-white/10"
    >
      {/* Sticky Modal Header */}
      <div className="flex-shrink-0 px-5 py-4 border-b border-slate-800 bg-slate-900/90 backdrop-blur-md flex items-center justify-between z-10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-orange-500/20 text-orange-400 flex items-center justify-center border border-orange-500/30 shadow-sm shadow-orange-500/20">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-100">Choose Gemini AI Model</h2>
            <p className="text-[11px] text-slate-400">
              Select or customize the generative model powering all client-side audio AI.
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-label="Close model picker dialog"
          onClick={handleAttemptClose}
          className="w-11 h-11 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-100 flex items-center justify-center transition-all active:scale-95 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Discard Confirmation Bar */}
      {confirmDiscard && (
        <div className="p-3 bg-amber-500/15 border-b border-amber-500/30 text-xs text-amber-300 flex items-center justify-between gap-2 px-5 animate-in slide-in-from-top-1 duration-150">
          <span>You have unsaved changes. Discard them?</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs hover:brightness-110"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={() => setConfirmDiscard(false)}
              className="px-2.5 py-1 rounded-lg border border-border bg-card text-xs hover:bg-muted"
            >
              Keep editing
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Modal Body (5 Sections) */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 scrollbar-thin">
        {/* Section 1: Recommended Catalog Models */}
        <section>
          <ModelCatalogList
            selectedModelId={draftDefaultModel}
            onSelectModel={(id) => setDraftDefaultModel(id)}
          />
        </section>

        {/* Section 2: Model ID Builder & Stepper */}
        <section>
          <ModelIdBuilder
            modelId={draftDefaultModel}
            onChangeModelId={(id) => setDraftDefaultModel(id)}
          />
        </section>

        {/* Section 3: Quality (Thinking) Preference */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
              <Brain className="w-4 h-4 text-orange-400" />
              Thinking Budget & Reasoning Depth
            </h3>
            {info?.thinking === false && (
              <span className="px-2 py-0.5 rounded-full text-2xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                Not used by this model
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Controls how deeply Gemini reasons before returning answers. More thinking increases accuracy on complex vibe queries.
          </p>

          <div
            role="radiogroup"
            aria-label="Thinking budget preference"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1"
          >
            {[
              { id: 'auto', label: 'Auto', desc: 'Optimal default' },
              { id: 'low', label: 'Low', desc: 'Fastest output' },
              { id: 'medium', label: 'Medium', desc: 'Balanced depth' },
              { id: 'high', label: 'High', desc: 'Max accuracy' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={draftThinking === opt.id}
                onClick={() => setDraftThinking(opt.id as ThinkingPreference)}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  draftThinking === opt.id
                    ? 'bg-orange-500/20 border-orange-500 text-orange-200 shadow-sm ring-1 ring-orange-500/40'
                    : 'bg-slate-950 hover:bg-slate-900 border-slate-800 text-slate-400'
                }`}
              >
                <span className="block font-bold text-xs text-slate-100 capitalize">{opt.label}</span>
                <span className="text-2xs text-slate-400">{opt.desc}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Section 4: Per-Feature Model Overrides */}
        <section>
          <FeatureOverrides
            defaultModel={draftDefaultModel}
            overrides={draftOverrides}
            onChangeOverride={(f, mId) => {
              const next = { ...draftOverrides };
              if (!mId) delete next[f];
              else next[f] = mId;
              setDraftOverrides(next);
            }}
            availableModels={availableModelsForDropdown}
          />
        </section>

        {/* Section 5: Technical Details & Token Limits */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <button
            type="button"
            onClick={() => setShowDetails(!showDetails)}
            className="flex items-center justify-between w-full text-xs font-semibold text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-orange-400" />
              Model Telemetry & Architecture Specifications
            </span>
            {showDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showDetails && (
            <div className="mt-3 pt-3 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono text-slate-400 animate-in fade-in-50 duration-200">
              <div>
                <span className="block text-2xs font-bold uppercase text-slate-200">Family</span>
                <span className="capitalize">{parsedDraft.tier}</span>
              </div>
              <div>
                <span className="block text-2xs font-bold uppercase text-slate-200">Version</span>
                <span>{parsedDraft.version || 'Latest alias'}</span>
              </div>
              <div>
                <span className="block text-2xs font-bold uppercase text-slate-200">Input Limit</span>
                <span>{info?.inputTokenLimit ? `${(info.inputTokenLimit / 1000).toFixed(0)}k tokens` : '1M tokens'}</span>
              </div>
              <div>
                <span className="block text-2xs font-bold uppercase text-slate-200">Output Limit</span>
                <span>{info?.outputTokenLimit ? `${(info.outputTokenLimit / 1000).toFixed(0)}k tokens` : '64k tokens'}</span>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Sticky Modal Footer */}
      <div className="flex-shrink-0 px-5 py-3.5 border-t border-slate-800 bg-slate-900/90 backdrop-blur-md flex flex-col sm:flex-row items-center justify-between gap-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
        <div className="text-xs text-slate-400 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Active selection: <strong className="font-mono text-slate-100">{draftDefaultModel}</strong></span>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleAttemptClose}
            className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-200 transition-all cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={!parsedDraft.valid}
            className="flex-1 sm:flex-none px-6 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600 hover:brightness-110 text-slate-950 font-extrabold text-xs shadow-lg shadow-orange-500/20 disabled:opacity-50 transition-all flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Save Model
          </button>
        </div>
      </div>
    </Dialog>
  );
}
