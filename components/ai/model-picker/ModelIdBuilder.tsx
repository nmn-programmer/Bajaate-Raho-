'use client';

/*
 * Render the Model Id Builder interface in the AI and playlist tools area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ai/model-picker/ModelPickerModal.tsx`, `components/ai/model-picker/index.ts`; imports `lib/ai/gemini/modelId.ts`, `components/ai/model-picker/useModelValidation.ts`.
 */

import React, { useState, useEffect } from 'react';
import {
  parseModelId,
  formatModelId,
  ModelTier,
  freeTierHint,
} from '@/lib/ai/gemini/modelId';
import { useModelValidation } from './useModelValidation';
import { Spinner, Switch, SegmentedControl, Select, Input, Button, IconButton } from '@/components/ui';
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
    const rafId = requestAnimationFrame(() => {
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
    });
    return () => cancelAnimationFrame(rafId);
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
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5 space-y-4">
      <div>
        <h3 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
          <Wand2 className="w-4 h-4 text-orange-400" />
          Model ID Builder & Stepper
        </h3>
        <p className="text-xs text-slate-400 mt-0.5">
          Configure version numbers for future Gemini releases (e.g. Gemini 3.9 Flash or Gemini 4).
        </p>
      </div>

      {/* Interactive Builder Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        {/* Family Selector */}
        <div>
          <label className="font-semibold text-slate-400 block mb-1.5">Model Family</label>
          <SegmentedControl
            size="sm"
            fullWidth
            aria-label="Model Family"
            value={family}
            onChange={(t) => {
              setFamily(t);
              updateFromControls(t, major, noMinor ? null : minor, suffixType, customSuffix);
            }}
            options={[
              { value: 'flash-lite', label: 'Lite' },
              { value: 'flash', label: 'Flash' },
              { value: 'pro', label: 'Pro' },
            ]}
          />
        </div>

        {/* Version Major.Minor Stepper */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="font-semibold text-slate-400">Version</label>
            <div className="flex items-center gap-1.5 text-2xs text-slate-400">
              <Switch
                size="sm"
                checked={noMinor}
                aria-label="No minor version"
                onCheckedChange={(checked) => {
                  setNoMinor(checked);
                  const nextMin = checked ? null : 0;
                  setMinor(nextMin);
                  updateFromControls(family, major, nextMin, suffixType, customSuffix);
                }}
              />
              <span>No minor</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Major */}
            <div className="flex items-center rounded-xl border border-slate-800 bg-slate-950 overflow-hidden flex-1">
              <button
                type="button"
                aria-label="Decrease major version"
                onClick={() => {
                  const m = Math.max(1, major - 1);
                  setMajor(m);
                  updateFromControls(family, m, noMinor ? null : minor, suffixType, customSuffix);
                }}
                className="focus-ring hit-44 px-2.5 py-1.5 hover:bg-slate-800 font-bold text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                -
              </button>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                aria-label="Major version"
                value={major}
                onChange={(e) => {
                  const m = Math.max(1, parseInt(e.target.value, 10) || 1);
                  setMajor(m);
                  updateFromControls(family, m, noMinor ? null : minor, suffixType, customSuffix);
                }}
                className="w-full text-center bg-transparent border-transparent px-1 py-1 text-xs font-bold text-slate-100"
              />
              <button
                type="button"
                aria-label="Increase major version"
                onClick={() => {
                  const m = major + 1;
                  setMajor(m);
                  updateFromControls(family, m, noMinor ? null : minor, suffixType, customSuffix);
                }}
                className="focus-ring hit-44 px-2.5 py-1.5 hover:bg-slate-800 font-bold text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                +
              </button>
            </div>

            {!noMinor && <span className="font-bold text-slate-500">.</span>}

            {/* Minor */}
            {!noMinor && (
              <div className="flex items-center rounded-xl border border-slate-800 bg-slate-950 overflow-hidden flex-1">
                <button
                  type="button"
                  aria-label="Decrease minor version"
                  onClick={() => {
                    const min = Math.max(0, (minor ?? 0) - 1);
                    setMinor(min);
                    updateFromControls(family, major, min, suffixType, customSuffix);
                  }}
                  className="focus-ring hit-44 px-2.5 py-1.5 hover:bg-slate-800 font-bold text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  -
                </button>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  aria-label="Minor version"
                  value={minor ?? 0}
                  onChange={(e) => {
                    const min = Math.max(0, parseInt(e.target.value, 10) || 0);
                    setMinor(min);
                    updateFromControls(family, major, min, suffixType, customSuffix);
                  }}
                  className="w-full text-center bg-transparent border-transparent px-1 py-1 text-xs font-bold text-slate-100"
                />
                <button
                  type="button"
                  aria-label="Increase minor version"
                  onClick={() => {
                    const min = (minor ?? 0) + 1;
                    setMinor(min);
                    updateFromControls(family, major, min, suffixType, customSuffix);
                  }}
                  className="focus-ring hit-44 px-2.5 py-1.5 hover:bg-slate-800 font-bold text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  +
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Suffix */}
        <div>
          <label className="font-semibold text-slate-400 block mb-1.5">Suffix</label>
          <div className="flex items-center gap-1.5">
            <Select
              aria-label="Model suffix"
              value={suffixType}
              onChange={(e) => {
                const st = e.target.value as any;
                setSuffixType(st);
                updateFromControls(family, major, noMinor ? null : minor, st, customSuffix);
              }}
              className="w-full"
            >
              <option value="none">Standard (None)</option>
              <option value="preview">Preview</option>
              <option value="custom">Custom...</option>
            </Select>

            {suffixType === 'custom' && (
              <Input
                type="text"
                aria-label="Custom suffix"
                value={customSuffix}
                onChange={(e) => {
                  setCustomSuffix(e.target.value);
                  updateFromControls(family, major, noMinor ? null : minor, 'custom', e.target.value);
                }}
                placeholder="suffix"
                className="w-24"
              />
            )}
          </div>
        </div>
      </div>

      {/* Formatted Output Result Box */}
      <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-inner">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-slate-400 flex-shrink-0">Target ID:</span>
          <span className="font-mono font-extrabold text-sm text-orange-300 truncate">{modelId}</span>
          <span
            className={`px-1.5 py-0.5 rounded text-2xs font-semibold flex-shrink-0 ${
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

        <div className="flex items-center gap-2 flex-shrink-0">
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={validateNow}
            disabled={status === 'checking' || !hasKey}
            isLoading={status === 'checking'}
            leftIcon={<Sparkles className="w-3.5 h-3.5 text-orange-400" />}
          >
            {status === 'checking' ? 'Checking...' : 'Check Model'}
          </Button>

          <IconButton
            type="button"
            size="sm"
            variant="secondary"
            onClick={handleCopy}
            aria-label="Copy Model ID"
            tooltip="Copy Model ID"
            icon={copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          />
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
          className="focus-ring hit-44 flex items-center justify-between w-full text-[11px] font-semibold text-muted-foreground hover:text-foreground py-1 rounded-lg cursor-pointer"
        >
          <span>Advanced: Type raw Model ID directly</span>
          {isRawOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {isRawOpen && (
          <div className="mt-2 space-y-2 animate-in slide-in-from-top-1 duration-200">
            <Input
              type="text"
              aria-label="Raw Model ID"
              value={rawInput}
              onChange={handleRawChange}
              placeholder="e.g. gemini-3.9-flash"
              className="font-mono"
            />
            {!rawParsed.valid && (
              <p className="text-[11px] text-destructive flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                {(rawParsed as { error?: string }).error || 'Invalid ID format'}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
