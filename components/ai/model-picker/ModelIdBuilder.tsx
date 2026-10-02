'use client';

import React, { useState, useEffect } from 'react';
import {
  parseModelId,
  formatModelId,
  ModelTier,
  freeTierHint,
} from '@/lib/ai/gemini/modelId';
import { useModelValidation } from './useModelValidation';
import { notify } from '@/lib/toast';
import {
  Wand2,
  Check,
  Copy,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Sparkles,
  Info,
} from 'lucide-react';

interface ModelIdBuilderProps {
  modelId: string;
  onChangeModelId: (newId: string) => void;
}

export function ModelIdBuilder({
  modelId,
  onChangeModelId,
}: ModelIdBuilderProps) {
  const parsed = parseModelId(modelId);

  // Stepper state
  const [family, setFamily] = useState<ModelTier>(parsed.tier || 'flash');
  const [major, setMajor] = useState<number>(3);
  const [minor, setMinor] = useState<number | null>(8);
  const [noMinor, setNoMinor] = useState<boolean>(false);
  const [suffixType, setSuffixType] = useState<'none' | 'preview' | 'custom'>('none');
  const [customSuffix, setCustomSuffix] = useState<string>('');
  const [isRawOpen, setIsRawOpen] = useState(false);
  const [rawInput, setRawInput] = useState(modelId);
  const [copied, setCopied] = useState(false);

  // Sync from props if external selection changes
  useEffect(() => {
    const p = parseModelId(modelId);
    if (p.valid) {
      setFamily(p.tier || 'flash');
      if (p.version) {
        const parts = p.version.split('.');
        setMajor(parseInt(parts[0], 10) || 3);
        if (parts.length > 1) {
          setMinor(parseInt(parts[1], 10) || 0);
          setNoMinor(false);
        } else {
          setMinor(null);
          setNoMinor(true);
        }
      }
      if (p.isPreview) {
        setSuffixType('preview');
      } else if (p.suffix) {
        setSuffixType('custom');
        setCustomSuffix(p.suffix);
      } else {
        setSuffixType('none');
      }
    }
    setRawInput(modelId);
  }, [modelId]);

  // Validation Hook
  const { status, info, errorMsg, validateNow, hasKey } = useModelValidation(modelId, true);

  const updateFromControls = (
    nextFamily: ModelTier,
    nextMajor: number,
    nextMinor: number | null,
    nextSuffixType: 'none' | 'preview' | 'custom',
    nextCustomSuffix: string
  ) => {
    let versionStr = String(Math.max(1, nextMajor));
    if (nextMinor !== null && nextMinor >= 0) {
      versionStr += `.${nextMinor}`;
    }

    let suffixStr: string | undefined;
    if (nextSuffixType === 'preview') suffixStr = 'preview';
    else if (nextSuffixType === 'custom' && nextCustomSuffix.trim()) suffixStr = nextCustomSuffix.trim();

    const formatted = formatModelId({
      version: versionStr,
      tier: nextFamily,
      suffix: suffixStr,
    });

    onChangeModelId(formatted);
    setRawInput(formatted);
  };

  const handleCopy = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(modelId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      notify.success('Copied', `"${modelId}" copied to clipboard.`);
    }
  };

  const handleRawChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.trim();
    setRawInput(val);
    const p = parseModelId(val);
    if (p.valid && p.normalized) {
      onChangeModelId(p.normalized);
    } else {
      onChangeModelId(val);
    }
  };

  const rawParsed = parseModelId(rawInput);
  const tierHint = freeTierHint(parsed);

  return (
    <div className="rounded-2xl border border-border/80 bg-card/60 p-4 sm:p-5 space-y-4">
      <div>
        <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
          <Wand2 className="w-4 h-4 text-primary" />
          Model ID Builder & Stepper
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          Configure version numbers for future Gemini releases (e.g. Gemini 3.9 Flash or Gemini 4).
        </p>
      </div>

      {/* Interactive Builder Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        {/* Family Selector */}
        <div>
          <label className="font-semibold text-muted-foreground block mb-1.5">Model Family</label>
          <div className="grid grid-cols-3 gap-1 bg-background p-1 rounded-xl border border-border">
            {(['flash-lite', 'flash', 'pro'] as ModelTier[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setFamily(t);
                  updateFromControls(t, major, noMinor ? null : minor, suffixType, customSuffix);
                }}
                className={`py-1.5 rounded-lg font-bold text-[11px] capitalize transition-all ${
                  family === t
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t === 'flash-lite' ? 'Lite' : t}
              </button>
            ))}
          </div>
        </div>

        {/* Version Major.Minor Stepper */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="font-semibold text-muted-foreground">Version</label>
            <label className="flex items-center gap-1 cursor-pointer text-2xs text-muted-foreground">
              <input
                type="checkbox"
                checked={noMinor}
                onChange={(e) => {
                  setNoMinor(e.target.checked);
                  const nextMin = e.target.checked ? null : 0;
                  setMinor(nextMin);
                  updateFromControls(family, major, nextMin, suffixType, customSuffix);
                }}
                className="w-3 h-3 rounded accent-primary"
              />
              No minor
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Major */}
            <div className="flex items-center rounded-xl border border-border bg-background overflow-hidden flex-1">
              <button
                type="button"
                onClick={() => {
                  const m = Math.max(1, major - 1);
                  setMajor(m);
                  updateFromControls(family, m, noMinor ? null : minor, suffixType, customSuffix);
                }}
                className="px-2.5 py-1.5 hover:bg-muted font-bold text-muted-foreground"
              >
                -
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={major}
                onChange={(e) => {
                  const m = Math.max(1, parseInt(e.target.value, 10) || 1);
                  setMajor(m);
                  updateFromControls(family, m, noMinor ? null : minor, suffixType, customSuffix);
                }}
                className="w-full text-center bg-transparent text-xs font-bold text-foreground focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const m = major + 1;
                  setMajor(m);
                  updateFromControls(family, m, noMinor ? null : minor, suffixType, customSuffix);
                }}
                className="px-2.5 py-1.5 hover:bg-muted font-bold text-muted-foreground"
              >
                +
              </button>
            </div>

            {!noMinor && <span className="font-bold text-muted-foreground">.</span>}

            {/* Minor */}
            {!noMinor && (
              <div className="flex items-center rounded-xl border border-border bg-background overflow-hidden flex-1">
                <button
                  type="button"
                  onClick={() => {
                    const min = Math.max(0, (minor ?? 0) - 1);
                    setMinor(min);
                    updateFromControls(family, major, min, suffixType, customSuffix);
                  }}
                  className="px-2.5 py-1.5 hover:bg-muted font-bold text-muted-foreground"
                >
                  -
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={minor ?? 0}
                  onChange={(e) => {
                    const min = Math.max(0, parseInt(e.target.value, 10) || 0);
                    setMinor(min);
                    updateFromControls(family, major, min, suffixType, customSuffix);
                  }}
                  className="w-full text-center bg-transparent text-xs font-bold text-foreground focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const min = (minor ?? 0) + 1;
                    setMinor(min);
                    updateFromControls(family, major, min, suffixType, customSuffix);
                  }}
                  className="px-2.5 py-1.5 hover:bg-muted font-bold text-muted-foreground"
                >
                  +
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Suffix */}
        <div>
          <label className="font-semibold text-muted-foreground block mb-1.5">Suffix</label>
          <div className="flex items-center gap-1.5">
            <select
              value={suffixType}
              onChange={(e) => {
                const st = e.target.value as any;
                setSuffixType(st);
                updateFromControls(family, major, noMinor ? null : minor, st, customSuffix);
              }}
              className="w-full rounded-xl border border-border bg-background p-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="none">Standard (None)</option>
              <option value="preview">Preview</option>
              <option value="custom">Custom...</option>
            </select>

            {suffixType === 'custom' && (
              <input
                type="text"
                value={customSuffix}
                onChange={(e) => {
                  setCustomSuffix(e.target.value);
                  updateFromControls(family, major, noMinor ? null : minor, 'custom', e.target.value);
                }}
                placeholder="suffix"
                className="w-24 rounded-xl border border-border bg-background p-2 text-xs text-foreground focus:outline-none"
              />
            )}
          </div>
        </div>
      </div>

      {/* Formatted Output Result Box */}
      <div className="p-3 rounded-xl bg-background/90 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-inner">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-muted-foreground flex-shrink-0">Target ID:</span>
          <span className="font-mono font-bold text-sm text-primary truncate">{modelId}</span>
          <span
            className={`px-1.5 py-0.5 rounded text-2xs font-semibold flex-shrink-0 ${
              tierHint === 'free'
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : tierHint === 'paid'
                ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                : 'bg-slate-500/15 text-slate-400 border border-slate-500/30'
            }`}
          >
            {tierHint === 'free' ? 'Likely free' : tierHint === 'paid' ? 'Paid plan' : 'Unknown tier'}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={validateNow}
            disabled={status === 'checking' || !hasKey}
            className="px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition-all flex items-center gap-1.5 disabled:opacity-50"
          >
            {status === 'checking' ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" />
                <span>Checking...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                <span>Check Model</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="p-1.5 rounded-xl border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground transition-all"
            title="Copy Model ID"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Live Validation Banner */}
      {status === 'valid' && info && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-400 flex items-start gap-2 animate-in fade-in duration-200">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5 text-emerald-400" />
          <div>
            <span className="font-bold block">Available on your API Key: {info.displayName || modelId}</span>
            <span className="text-[11px] text-emerald-400/80">
              Limits: {info.inputTokenLimit?.toLocaleString()} input tokens · {info.outputTokenLimit?.toLocaleString()} output tokens
            </span>
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-400 flex items-start gap-2 animate-in fade-in duration-200">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-400" />
          <div>
            <span className="font-bold block">Model check notice</span>
            <span className="text-[11px] text-amber-400/90">{errorMsg}</span>
          </div>
        </div>
      )}

      {/* Advanced Raw ID Input Collapsible */}
      <div className="border-t border-border/40 pt-2">
        <button
          type="button"
          onClick={() => setIsRawOpen(!isRawOpen)}
          className="flex items-center justify-between w-full text-[11px] font-semibold text-muted-foreground hover:text-foreground py-1"
        >
          <span>Advanced: Type raw Model ID directly</span>
          {isRawOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {isRawOpen && (
          <div className="mt-2 space-y-2 animate-in slide-in-from-top-1 duration-200">
            <input
              type="text"
              value={rawInput}
              onChange={handleRawChange}
              placeholder="e.g. gemini-3.9-flash"
              className="w-full rounded-xl border border-border bg-background p-2.5 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
            {!rawParsed.valid && (
              <p className="text-[11px] text-destructive flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                {rawParsed.error || 'Invalid ID format'}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
