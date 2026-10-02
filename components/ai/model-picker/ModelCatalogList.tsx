'use client';

import React, { useState, useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import {
  parseModelId,
  freeTierHint,
  compareVersions,
} from '@/lib/ai/gemini/modelId';
import {
  RefreshCw,
  Search,
  CheckCircle2,
  Sparkles,
  Zap,
  Shield,
  Layers,
  Info,
} from 'lucide-react';

interface ModelCatalogListProps {
  selectedModelId: string;
  onSelectModel: (modelId: string) => void;
}

export function ModelCatalogList({
  selectedModelId,
  onSelectModel,
}: ModelCatalogListProps) {
  const [{ aiModelConfig, apiKeyConfig }, actions] = usePlayerStore((s) => ({
    aiModelConfig: s.aiModelConfig,
    apiKeyConfig: s.apiKeyConfig,
  }));

  const [searchQuery, setSearchQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const hasKey = Boolean(
    apiKeyConfig.primaryKey ||
      (apiKeyConfig.fallbackKeys && apiKeyConfig.fallbackKeys.length > 0)
  );

  const handleRefresh = async () => {
    if (!hasKey) return;
    setIsRefreshing(true);
    try {
      await actions.refreshModelCatalog();
    } finally {
      setIsRefreshing(false);
    }
  };

  // Group and sort catalog models
  const groupedModels = useMemo(() => {
    const rawList = aiModelConfig.lastCatalog?.models || [];
    const modelsToUse =
      rawList.length > 0
        ? rawList
        : [
            {
              id: 'gemini-3.8-flash',
              displayName: 'Gemini 3.8 Flash',
              inputTokenLimit: 1048576,
              outputTokenLimit: 65536,
            },
            {
              id: 'gemini-3.1-flash-lite-preview',
              displayName: 'Gemini 3.1 Flash-Lite',
              inputTokenLimit: 1048576,
              outputTokenLimit: 65536,
            },
            {
              id: 'gemini-2.5-flash',
              displayName: 'Gemini 2.5 Flash',
              inputTokenLimit: 1048576,
              outputTokenLimit: 8192,
            },
            {
              id: 'gemini-2.5-pro',
              displayName: 'Gemini 2.5 Pro',
              inputTokenLimit: 2097152,
              outputTokenLimit: 8192,
            },
          ];

    const q = searchQuery.toLowerCase().trim();
    const filtered = modelsToUse.filter((m) => {
      if (!q) return true;
      return m.id.toLowerCase().includes(q) || m.displayName.toLowerCase().includes(q);
    });

    const groups: {
      flash: typeof filtered;
      flashLite: typeof filtered;
      pro: typeof filtered;
      other: typeof filtered;
    } = {
      flash: [],
      flashLite: [],
      pro: [],
      other: [],
    };

    for (const m of filtered) {
      const parsed = parseModelId(m.id);
      if (parsed.tier === 'flash-lite') groups.flashLite.push(m);
      else if (parsed.tier === 'flash') groups.flash.push(m);
      else if (parsed.tier === 'pro') groups.pro.push(m);
      else groups.other.push(m);
    }

    const sortFn = (a: any, b: any) => {
      const pA = parseModelId(a.id);
      const pB = parseModelId(b.id);
      if (pA.version && pB.version) {
        return compareVersions(pB.version, pA.version);
      }
      return a.id.localeCompare(b.id);
    };

    groups.flash.sort(sortFn);
    groups.flashLite.sort(sortFn);
    groups.pro.sort(sortFn);
    groups.other.sort(sortFn);

    return groups;
  }, [aiModelConfig.lastCatalog, searchQuery]);

  const totalRows =
    groupedModels.flash.length +
    groupedModels.flashLite.length +
    groupedModels.pro.length +
    groupedModels.other.length;

  const formatTokens = (num?: number) => {
    if (!num) return '';
    if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(0)}M`;
    if (num >= 1_000) return `${(num / 1_000).toFixed(0)}k`;
    return String(num);
  };

  const renderModelCard = (model: any, isHighestVersionInTier: boolean) => {
    const isSelected = selectedModelId.toLowerCase().trim() === model.id.toLowerCase().trim();
    const isSavedDefault = aiModelConfig.defaultModel.toLowerCase().trim() === model.id.toLowerCase().trim();
    const parsed = parseModelId(model.id);
    const tierHint = freeTierHint(parsed);

    const tokenText =
      model.inputTokenLimit && model.outputTokenLimit
        ? `${formatTokens(model.inputTokenLimit)} in · ${formatTokens(model.outputTokenLimit)} out`
        : '';

    return (
      <button
        key={model.id}
        type="button"
        role="radio"
        aria-checked={isSelected}
        onClick={() => onSelectModel(model.id)}
        className={`w-full text-left p-3.5 rounded-2xl border transition-all duration-200 flex items-center justify-between gap-3 min-h-[56px] cursor-pointer ${
          isSelected
            ? 'bg-orange-500/15 border-orange-500/60 shadow-lg shadow-orange-500/10 ring-1 ring-orange-500/30'
            : 'bg-slate-900/60 hover:bg-slate-900 border-slate-800/80 hover:border-slate-700'
        }`}
      >
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1">
            <span className="font-bold text-sm text-slate-100">{model.displayName || model.id}</span>

            {isSavedDefault && (
              <span className="px-1.5 py-0.5 rounded text-2xs font-extrabold bg-orange-500/20 text-orange-400 border border-orange-500/30 uppercase tracking-wider">
                Current
              </span>
            )}

            {isHighestVersionInTier && (
              <span className="px-1.5 py-0.5 rounded text-2xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 uppercase tracking-wider flex items-center gap-0.5">
                <Sparkles className="w-2.5 h-2.5 text-amber-400" /> Newest
              </span>
            )}

            {parsed.isPreview && (
              <span className="px-1.5 py-0.5 rounded text-2xs font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30 uppercase tracking-wider">
                Preview
              </span>
            )}

            <span
              className={`px-1.5 py-0.5 rounded text-2xs font-semibold ${
                tierHint === 'likely'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : tierHint === 'paid'
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                  : 'bg-slate-800 text-slate-300 border border-slate-700'
              }`}
            >
              {tierHint === 'likely' ? 'Likely free' : tierHint === 'paid' ? 'Paid plan' : 'Unknown tier'}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono text-slate-400 truncate">
            <span className="truncate">{model.id}</span>
            {tokenText && (
              <>
                <span className="text-slate-700">•</span>
                <span className="text-[11px] text-slate-400/90 flex-shrink-0">{tokenText}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex-shrink-0 ml-2">
          <div
            className={`w-5 h-5 rounded-full border flex items-center justify-center transition-all ${
              isSelected ? 'border-orange-500 bg-orange-500 text-slate-950 shadow-sm' : 'border-slate-700 bg-slate-950'
            }`}
          >
            {isSelected && <CheckCircle2 className="w-4 h-4 fill-orange-500 text-slate-950" />}
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
            <Zap className="w-4 h-4 text-primary" />
            Recommended Catalog Models
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Verified Gemini generative models available for free API keys.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={isRefreshing || !hasKey}
          title={hasKey ? 'Refresh live models from Google AI Studio' : 'Add API key to refresh catalog'}
          className="px-2.5 py-1.5 rounded-xl border border-border bg-card/60 hover:bg-card text-xs font-semibold text-muted-foreground hover:text-foreground transition-all flex items-center gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-primary' : ''}`} />
          <span className="hidden sm:inline">{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </div>

      {totalRows > 8 && (
        <div className="relative">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter models by ID or name..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
      )}

      {/* Group: Flash (Standard) */}
      {groupedModels.flash.length > 0 && (
        <div className="space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-primary" /> Flash (High Speed & Balanced)
          </span>
          <div className="space-y-2">
            {groupedModels.flash.map((m, idx) => renderModelCard(m, idx === 0))}
          </div>
        </div>
      )}

      {/* Group: Flash-Lite */}
      {groupedModels.flashLite.length > 0 && (
        <div className="space-y-2 pt-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Zap className="w-3 h-3 text-amber-400" /> Flash-Lite (Ultra Lightweight)
          </span>
          <div className="space-y-2">
            {groupedModels.flashLite.map((m, idx) => renderModelCard(m, idx === 0))}
          </div>
        </div>
      )}

      {/* Group: Pro (Paid) */}
      {groupedModels.pro.length > 0 && (
        <div className="space-y-2 pt-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Shield className="w-3 h-3 text-purple-400" /> Pro (Deep Reasoning · Paid Plan Recommended)
          </span>
          <div className="space-y-2">
            {groupedModels.pro.map((m, idx) => renderModelCard(m, idx === 0))}
          </div>
        </div>
      )}

      {/* Group: Other */}
      {groupedModels.other.length > 0 && (
        <div className="space-y-2 pt-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Layers className="w-3 h-3" /> Other Models
          </span>
          <div className="space-y-2">
            {groupedModels.other.map((m, idx) => renderModelCard(m, idx === 0))}
          </div>
        </div>
      )}
    </div>
  );
}
