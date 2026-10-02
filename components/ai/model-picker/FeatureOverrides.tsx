'use client';

import React, { useState } from 'react';
import { GeminiFeatureId } from '@/types/audio';
import { ChevronDown, ChevronUp, Sliders, Check } from 'lucide-react';

interface FeatureOverridesProps {
  defaultModel: string;
  overrides: Partial<Record<GeminiFeatureId, string>>;
  onChangeOverride: (feature: GeminiFeatureId, modelId: string | null) => void;
  availableModels: Array<{ id: string; displayName: string }>;
}

const FEATURE_DEFINITIONS: Array<{ id: GeminiFeatureId; label: string; description: string }> = [
  { id: 'playlist', label: 'Playlist Studio', description: 'Curating playlists & ordering song flow' },
  { id: 'enrich', label: 'Metadata Enrichment', description: 'Google-grounded BPM, year & genres' },
  { id: 'identify', label: 'Song Identification', description: 'Audio fingerprint & Smart-ID resolution' },
  { id: 'lyrics', label: 'Synced Lyrics Engine', description: 'Grounded lyrics search & story generation' },
  { id: 'semanticSearch', label: 'Semantic Vibe Search', description: 'Natural language library query search' },
  { id: 'lyricsVideoSearch', label: 'Lyrics Video Matching', description: 'YouTube video audio connector' },
];

export function FeatureOverrides({
  defaultModel,
  overrides,
  onChangeOverride,
  availableModels,
}: FeatureOverridesProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [customFeature, setCustomFeature] = useState<GeminiFeatureId | null>(null);
  const [customInput, setCustomInput] = useState('');

  const overrideCount = Object.keys(overrides).filter((k) => Boolean(overrides[k as GeminiFeatureId])).length;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between w-full text-left cursor-pointer"
      >
        <div>
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-orange-400" />
            Per-Feature Model Overrides
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {overrideCount === 0
              ? 'All AI features use the global default model.'
              : `${overrideCount} feature(s) use a specialized model override.`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {overrideCount > 0 && (
            <span className="px-2.5 py-0.5 rounded-full text-2xs font-extrabold bg-orange-500/20 text-orange-400 border border-orange-500/30">
              {overrideCount} custom
            </span>
          )}
          {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </div>
      </button>

      {isOpen && (
        <div className="space-y-3 pt-3 border-t border-slate-800 animate-in slide-in-from-top-1 duration-200">
          {FEATURE_DEFINITIONS.map((f) => {
            const hasOverride = Boolean(overrides[f.id]);
            const currentVal = overrides[f.id] || defaultModel;

            return (
              <div
                key={f.id}
                className="p-3 rounded-xl border border-slate-800 bg-slate-950/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-bold text-slate-100 block">{f.label}</span>
                  <span className="text-[11px] text-slate-400 truncate">{f.description}</span>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-400 hover:text-slate-200 select-none">
                    <input
                      type="checkbox"
                      checked={!hasOverride}
                      onChange={(e) => {
                        if (e.target.checked) {
                          onChangeOverride(f.id, null);
                        } else {
                          onChangeOverride(f.id, defaultModel);
                        }
                      }}
                      className="w-3.5 h-3.5 rounded accent-orange-500 cursor-pointer"
                    />
                    Use default
                  </label>

                  {hasOverride && (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={customFeature === f.id ? 'custom' : currentVal}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === 'custom') {
                            setCustomFeature(f.id);
                            setCustomInput(currentVal);
                          } else {
                            setCustomFeature(null);
                            onChangeOverride(f.id, val);
                          }
                        }}
                        className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-mono text-orange-300 font-bold focus:outline-none focus:ring-1 focus:ring-orange-500"
                      >
                        {availableModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id}
                          </option>
                        ))}
                        <option value="custom">Custom ID...</option>
                      </select>

                      {customFeature === f.id && (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={customInput}
                            onChange={(e) => setCustomInput(e.target.value)}
                            placeholder="model-id"
                            className="w-28 rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:ring-1 focus:ring-orange-500"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (customInput.trim()) {
                                onChangeOverride(f.id, customInput.trim());
                                setCustomFeature(null);
                              }
                            }}
                            className="p-1 rounded-lg bg-orange-500 text-slate-950 hover:brightness-110 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {!hasOverride && (
                    <span className="font-mono text-[11px] text-slate-400 px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                      {defaultModel}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
