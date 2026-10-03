'use client';

import React, { useState, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { ApiKeyConfig } from '@/types/audio';
import { notify } from '@/lib/toast';
import { Dialog } from '@/components/ui';
import { ModelSummaryCard } from '@/components/ai/model-picker';
import { animIndex } from '@/lib/motion/stagger';
import {
  KeyRound,
  ShieldCheck,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  Activity,
  FileJson,
  Star,
  Scale,
  Sparkles,
} from 'lucide-react';

export function ApiKeyManagerView() {
  const [{ apiKeyConfig, failoverLogs }, actions] = usePlayerStore((s) => ({
    apiKeyConfig: s.apiKeyConfig,
    failoverLogs: s.failoverLogs,
  }));
  const [primaryKeyInput, setPrimaryKeyInput] = useState(apiKeyConfig.primaryKey || '');
  const [newFallbackLabel, setNewFallbackLabel] = useState('');
  const [newFallbackKey, setNewFallbackKey] = useState('');
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [isTestingAll, setIsTestingAll] = useState(false);
  const [jsonExportString, setJsonExportString] = useState('');
  const [showJsonModal, setShowJsonModal] = useState(false);
  const [showClearModal, setShowClearModal] = useState(false);
  const [jsonImportText, setJsonImportText] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const totalConfiguredKeys =
    (apiKeyConfig.primaryKey && apiKeyConfig.primaryKey.trim() !== '' ? 1 : 0) +
    apiKeyConfig.fallbackKeys.filter((k) => k.key && k.key.trim() !== '').length;

  const isUniformBalancingActive = totalConfiguredKeys > 1;

  const handleSavePrimaryKey = async () => {
    const nextConfig: ApiKeyConfig = {
      ...apiKeyConfig,
      primaryKey: primaryKeyInput.trim(),
    };
    await actions.setApiKeyConfig(nextConfig);
  };

  const handleTestKey = async (keyStr: string, keyId?: string) => {
    setTestingKeyId(keyId || 'primary');
    try {
      const res = await actions.testKey(keyStr, keyId);
      if (keyId === undefined) {
        // Tested primary
        await actions.setApiKeyConfig({
          ...apiKeyConfig,
          primaryKeyStatus: res.success ? 'working' : 'invalid',
        });
      }
    } finally {
      setTestingKeyId(null);
    }
  };

  const handleTestAllKeys = async () => {
    setIsTestingAll(true);
    try {
      await actions.testAllKeys();
    } finally {
      setIsTestingAll(false);
    }
  };

  const handleAddFallback = async () => {
    if (!newFallbackKey.trim()) return;
    await actions.addFallbackKey(newFallbackLabel || 'Fallback Key', newFallbackKey);
    setNewFallbackLabel('');
    setNewFallbackKey('');
  };

  const handleMoveKey = async (idx: number, direction: 'up' | 'down') => {
    const list = [...apiKeyConfig.fallbackKeys];
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;

    const temp = list[idx];
    list[idx] = list[targetIdx];
    list[targetIdx] = temp;

    await actions.reorderFallbackKeys(list);
  };

  const handleExportJson = () => {
    const exportObj: ApiKeyConfig = {
      primaryKey: apiKeyConfig.primaryKey,
      fallbackKeys: apiKeyConfig.fallbackKeys.map((k) => ({
        id: k.id,
        label: k.label,
        key: k.key,
      })),
      exportedAt: new Date().toISOString(),
    };
    const str = JSON.stringify(exportObj, null, 2);
    setJsonExportString(str);
    setShowJsonModal(true);
  };

  const handleDownloadJsonFile = () => {
    if (!jsonExportString) return;
    const blob = new Blob([jsonExportString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bajaate-raho-keys-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        setJsonImportText(content);
      }
    };
    reader.readAsText(file);
  };

  const handleDropFile = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        setJsonImportText(content);
      }
    };
    reader.readAsText(file);
  };

  const handleImportJson = async () => {
    try {
      const parsed = JSON.parse(jsonImportText);
      if (!parsed.primaryKey && !Array.isArray(parsed.fallbackKeys)) {
        throw new Error('Invalid JSON format');
      }

      const importedConfig: ApiKeyConfig = {
        primaryKey: parsed.primaryKey || '',
        primaryKeyStatus: 'untested',
        fallbackKeys: (parsed.fallbackKeys || []).map((k: any) => ({
          id: k.id || `fb-key-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          label: k.label || 'Imported Key',
          key: k.key,
          status: 'untested',
        })),
        exportedAt: parsed.exportedAt || new Date().toISOString(),
      };

      await actions.setApiKeyConfig(importedConfig);
      setPrimaryKeyInput(importedConfig.primaryKey || '');
      setShowJsonModal(false);
      setJsonImportText('');
      notify.success('Configuration Imported', 'API Key configuration loaded successfully.');
    } catch (err: any) {
      notify.error('Invalid JSON Config', err.message || 'Failed to parse JSON configuration file.');
    }
  };

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case 'working':
        return (
          <span data-anim="badge" className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-2xs font-bold text-emerald-400">
            <CheckCircle2 className="h-3 w-3" /> WORKING
          </span>
        );
      case 'rate_limited':
        return (
          <span data-anim="badge" className="flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-2xs font-bold text-amber-400">
            <AlertCircle className="h-3 w-3" /> 429 RATE LIMITED
          </span>
        );
      case 'invalid':
        return (
          <span data-anim="badge" className="flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-2xs font-bold text-rose-400">
            <AlertCircle className="h-3 w-3" /> INVALID KEY
          </span>
        );
      default:
        return (
          <span data-anim="badge" className="flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-2xs font-bold text-slate-400">
            UNTESTED
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-orange-400" />
            <h2 className="text-base font-bold text-white">Gemini API Key Load Balancer & Resilience Vault</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Uniform Workload Distribution across all configured keys with automatic rate limit & quota failover.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {totalConfiguredKeys > 0 && (
            <button
              onClick={handleTestAllKeys}
              disabled={isTestingAll}
              className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isTestingAll ? 'animate-spin text-orange-400' : ''}`} />
              <span>{isTestingAll ? 'Verifying...' : 'Verify All Keys'}</span>
            </button>
          )}

          <button
            onClick={handleExportJson}
            className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>

          <button
            onClick={() => {
              setJsonImportText('');
              setJsonExportString('');
              setShowJsonModal(true);
            }}
            className="flex items-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-md transition-all"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import JSON</span>
          </button>
        </div>
      </div>

      {/* Uniform Distribution Active Badge */}
      {isUniformBalancingActive ? (
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4">
          <div className="rounded-xl bg-emerald-500/20 p-2 text-emerald-400 shrink-0">
            <Scale className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-emerald-300">
                Uniform Workload Distribution Active ({totalConfiguredKeys} Keys in Pool)
              </span>
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-2xs font-bold text-emerald-400 uppercase tracking-wide">
                Round-Robin Balanced
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              All AI tasks (AI Smart Playlists, Audio Fingerprinting, Metadata Enrichment, Synced Lyrics & Semantic Discovery) are evenly balanced across all {totalConfiguredKeys} user-provided keys. If any key hits a 429 Rate Limit or quota boundary, the system automatically falls back to the next healthy key in the queue.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
          <div className="rounded-xl bg-orange-500/10 p-2 text-orange-400 shrink-0">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <span className="text-xs font-bold text-slate-200">
              Multi-Key Uniform Balancing Ready
            </span>
            <p className="text-xs text-slate-400 leading-relaxed">
              Add 2 or more Gemini API keys below to automatically distribute all AI generation workload uniformly across your keys and eliminate quota bottlenecks.
            </p>
          </div>
        </div>
      )}

      {/* AI Model Architecture & Picker */}
      <ModelSummaryCard />

      {/* Primary Key Card */}
      <div data-anim="card" style={animIndex(0)} className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span data-anim="icon" className="inline-flex">
              <KeyRound className="h-4 w-4 text-orange-400" />
            </span>
            <h3 className="text-sm font-bold text-white">Primary Gemini API Key (Key #1)</h3>
          </div>
          {getStatusBadge(apiKeyConfig.primaryKeyStatus)}
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-2">
          <input
            type="password"
            placeholder="AIzaSy... (Leave empty to use pre-configured internal server engine)"
            value={primaryKeyInput}
            onChange={(e) => setPrimaryKeyInput(e.target.value)}
            className="flex-1 w-full rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white placeholder-slate-600 focus:border-orange-500 focus:outline-none"
          />

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={handleSavePrimaryKey}
              className="flex-1 sm:flex-none rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-slate-200 transition-colors"
            >
              Save Key
            </button>
            <button
              onClick={() => handleTestKey(primaryKeyInput)}
              disabled={testingKeyId === 'primary' || !primaryKeyInput}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testingKeyId === 'primary' ? 'animate-spin' : ''}`} />
              <span>Test Ping</span>
            </button>
            {apiKeyConfig.primaryKey && (
              <button
                onClick={async () => {
                  await actions.clearPrimaryKey();
                  setPrimaryKeyInput('');
                }}
                title="Delete Primary API Key"
                className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-2.5 text-xs font-bold text-rose-300 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                <span>Delete Key</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Additional Keys List */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white">Additional Load-Balanced API Keys</h3>
            <p className="text-xs text-slate-400">
              Workload is distributed uniformly across all keys, with seamless failover if rate limits or errors occur.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(apiKeyConfig.fallbackKeys.length > 0 || apiKeyConfig.primaryKey) && (
              <button
                onClick={() => setShowClearModal(true)}
                className="flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-400 transition-colors"
              >
                <Trash2 className="h-3 w-3" />
                <span>Clear All Keys</span>
              </button>
            )}
            <span className="text-xs font-mono font-bold text-orange-400">
              {apiKeyConfig.fallbackKeys.length} Additional Keys
            </span>
          </div>
        </div>

        {/* List */}
        <div className="space-y-2">
          {apiKeyConfig.fallbackKeys.map((fb, idx) => {
            const isTesting = testingKeyId === fb.id;
            return (
              <div
                key={fb.id}
                data-anim="card"
                style={animIndex(idx + 1)}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3 hover:border-slate-700 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-[11px] font-bold text-slate-300">
                    {idx + 2}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-xs font-bold text-white">{fb.label}</p>
                      {getStatusBadge(fb.status)}
                    </div>
                    <p className="truncate font-mono text-[11px] text-slate-500">
                      {fb.key.slice(0, 8)}••••••••{fb.key.slice(-4)}
                    </p>
                  </div>
                </div>

                {/* Priority Controls & Actions */}
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={async () => {
                      await actions.setAsDefaultApiKey(fb.id);
                      setPrimaryKeyInput(fb.key);
                    }}
                    title="Make this key your Primary API key"
                    className="flex items-center gap-1 rounded-lg border border-orange-500/30 bg-orange-500/10 hover:bg-orange-500/20 px-2.5 py-1 text-[11px] font-bold text-orange-400 transition-colors"
                  >
                    <Star className="h-3 w-3 fill-orange-400 text-orange-400" />
                    <span className="hidden sm:inline">Set Primary</span>
                  </button>

                  <button
                    onClick={() => handleTestKey(fb.key, fb.id)}
                    disabled={isTesting}
                    title="Test Key Connectivity"
                    className="p-1.5 text-slate-400 hover:text-orange-400 transition-colors"
                  >
                    <RefreshCw className={`h-4 w-4 ${isTesting ? 'animate-spin text-orange-400' : ''}`} />
                  </button>

                  <button
                    onClick={() => handleMoveKey(idx, 'up')}
                    disabled={idx === 0}
                    title="Move Up"
                    className="p-1.5 text-slate-400 hover:text-white disabled:opacity-30"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>

                  <button
                    onClick={() => handleMoveKey(idx, 'down')}
                    disabled={idx === apiKeyConfig.fallbackKeys.length - 1}
                    title="Move Down"
                    className="p-1.5 text-slate-400 hover:text-white disabled:opacity-30"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>

                  <button
                    onClick={() => actions.removeFallbackKey(fb.id)}
                    title="Delete Key"
                    className="p-1.5 text-slate-400 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Add New Key Form */}
        <div className="pt-3 border-t border-slate-800">
          <p className="text-xs font-bold text-slate-400 mb-2">Add New API Key to Load Balancer Pool</p>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              placeholder="Key Label (e.g. Gemini Key 2 / Secondary Account)"
              value={newFallbackLabel}
              onChange={(e) => setNewFallbackLabel(e.target.value)}
              className="sm:col-span-4 rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white placeholder-slate-600 focus:border-orange-500 focus:outline-none"
            />
            <input
              type="password"
              placeholder="AIzaSy..."
              value={newFallbackKey}
              onChange={(e) => setNewFallbackKey(e.target.value)}
              className="sm:col-span-6 rounded-xl bg-slate-950 border border-slate-800 p-2.5 text-xs text-white placeholder-slate-600 focus:border-orange-500 focus:outline-none"
            />
            <button
              onClick={handleAddFallback}
              disabled={!newFallbackKey.trim()}
              className="sm:col-span-2 flex items-center justify-center gap-1 rounded-xl bg-orange-500 hover:bg-orange-600 px-3 py-2.5 text-xs font-bold text-slate-950 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>Add Key</span>
            </button>
          </div>
        </div>
      </div>

      {/* Real-Time Failover Activity Log */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-orange-400" />
            <h3 className="text-sm font-bold text-white">Live Load Balancing & Event Logs</h3>
          </div>
          <span className="text-[11px] text-slate-500 font-mono">
            {failoverLogs.length} Events Captured
          </span>
        </div>

        <div className="max-h-56 overflow-y-auto space-y-1.5 font-mono text-xs">
          {failoverLogs.length > 0 ? (
            failoverLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between rounded-lg bg-slate-950/80 p-2 border border-slate-800/60"
              >
                <div className="flex items-center gap-2">
                  <span className="text-2xs text-slate-500">{new Date(log.timestamp).toLocaleTimeString()}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-2xs font-bold ${
                      log.statusCode === 200
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-rose-500/20 text-rose-400'
                    }`}
                  >
                    HTTP {log.statusCode || 200}
                  </span>
                  <span className="text-slate-300 font-medium">
                    {log.keyLabel || 'Key'} → {log.destination || 'Gemini API'}
                  </span>
                </div>
                <div className="text-2xs text-slate-400">
                  {log.latencyMs ? `${log.latencyMs}ms • ` : ''}{log.modelUsed || 'gemini-3.8-flash'}
                </div>
              </div>
            ))
          ) : (
            <div className="p-4 text-center text-slate-500 text-xs">
              No API events yet. Load-balanced requests and failover metrics will appear here in real time.
            </div>
          )}
        </div>
      </div>

      {/* JSON Import/Export Modal */}
      {showJsonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-orange-400" />
                API Keys JSON Configuration
              </h3>
              <button
                onClick={() => setShowJsonModal(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            {jsonExportString ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-400">
                  Export your configured Gemini and failover API keys as a JSON file or copy to clipboard:
                </p>
                <textarea
                  readOnly
                  value={jsonExportString}
                  rows={6}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 font-mono text-xs text-orange-300 focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(jsonExportString);
                      notify.success('Copied to clipboard', 'API Key configuration copied.');
                    }}
                    className="flex items-center justify-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 py-2.5 text-xs font-bold text-white transition-all"
                  >
                    <span>Copy JSON</span>
                  </button>
                  <button
                    onClick={handleDownloadJsonFile}
                    className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 py-2.5 text-xs font-bold text-white shadow-md shadow-orange-500/20 transition-all"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download .json</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json,text/plain"
                  onChange={handleFilePicked}
                  className="hidden"
                />

                {/* File Drop & Browse Zone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={handleDropFile}
                  onClick={() => fileInputRef.current?.click()}
                  className={`cursor-pointer rounded-xl border-2 border-dashed p-4 text-center transition-all ${
                    isDragOver
                      ? 'border-orange-500 bg-orange-500/10'
                      : 'border-slate-800 bg-slate-950/60 hover:border-orange-500/50 hover:bg-slate-900'
                  }`}
                >
                  <FileJson className="h-7 w-7 mx-auto text-orange-400 mb-1.5" />
                  <p className="text-xs font-bold text-white">
                    Drop JSON key config here or <span className="text-orange-400 underline">Browse File</span>
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Select a .json file exported from another device or backup
                  </p>
                </div>

                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-slate-800" />
                  </div>
                  <div className="relative flex justify-center text-2xs uppercase">
                    <span className="bg-slate-900 px-2 text-slate-500 font-bold">Or paste raw text</span>
                  </div>
                </div>

                <textarea
                  placeholder='{ "primaryKey": "...", "fallbackKeys": [...] }'
                  value={jsonImportText}
                  onChange={(e) => setJsonImportText(e.target.value)}
                  rows={5}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 font-mono text-xs text-white placeholder-slate-600 focus:border-orange-500 focus:outline-none"
                />

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    onClick={() => setShowJsonModal(false)}
                    className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleImportJson}
                    disabled={!jsonImportText.trim()}
                    className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 px-5 py-2 text-xs font-bold text-slate-950 disabled:opacity-50 transition-all shadow-md shadow-orange-500/20"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Apply JSON Config</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {/* Clear Keys Confirmation Dialog */}
      <Dialog
        isOpen={showClearModal}
        onClose={() => setShowClearModal(false)}
        title="Delete All API Keys?"
        description="Are you sure you want to delete all stored API keys? This action cannot be undone."
      >
        <div className="flex items-center justify-end gap-2 pt-4">
          <button
            onClick={() => setShowClearModal(false)}
            className="rounded-xl px-4 py-2 text-xs font-bold text-slate-400 hover:text-white"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              actions.clearAllApiKeys();
              setPrimaryKeyInput('');
              setShowClearModal(false);
              notify.success('Keys Cleared', 'All stored API keys have been removed.');
            }}
            className="rounded-xl bg-rose-500 hover:bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-rose-500/20 transition-all"
          >
            Delete All
          </button>
        </div>
      </Dialog>
    </div>
  );
}
