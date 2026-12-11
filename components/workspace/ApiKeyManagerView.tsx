'use client';

/*
 * Render the Api Key Manager View interface in the workspace screens area.
 * Show this component’s content and handle its user actions.
 * Used by `lib/nav/viewLoaders.ts`; imports `lib/store/playerStore.ts`, `types/audio.ts`.
 */

import React, { useState, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { ApiKeyConfig } from '@/types/audio';
import { notify } from '@/lib/toast';
import { offlineFeatureReason, requireOnlineFeature } from '@/lib/network/onlineAvailability';
import { Dialog, PageShell, PageHeader, Button, IconButton, Input, Field } from '@/components/ui';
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
  const [{ apiKeyConfig, failoverLogs, isOnline }, actions] = usePlayerStore((s) => ({
    apiKeyConfig: s.apiKeyConfig,
    failoverLogs: s.failoverLogs,
    isOnline: s.isOnline,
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
    if (!requireOnlineFeature(isOnline, 'api-verification')) return;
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
    if (!requireOnlineFeature(isOnline, 'api-verification')) return;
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
    <PageShell>
      {!isOnline && (
        <p className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200" role="status">
          {offlineFeatureReason('api-verification')} Saved keys and local key management remain available.
        </p>
      )}
      {/* Header Banner */}
      <PageHeader
        icon={<ShieldCheck className="h-5 w-5" />}
        title="Gemini API Key Load Balancer & Resilience Vault"
        subtitle="Uniform Workload Distribution across all configured keys with automatic rate limit & quota failover."
        actions={
          <div className="flex items-center gap-2">
            {totalConfiguredKeys > 0 && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleTestAllKeys}
                disabled={!isOnline || isTestingAll}
                title={!isOnline ? offlineFeatureReason('api-verification') : undefined}
                leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isTestingAll ? 'animate-spin text-orange-400' : ''}`} />}
              >
                <span>{isTestingAll ? 'Verifying...' : 'Verify All Keys'}</span>
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleExportJson}
              leftIcon={<Download className="h-3.5 w-3.5" />}
            >
              <span>Export JSON</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => {
                setJsonImportText('');
                setJsonExportString('');
                setShowJsonModal(true);
              }}
              leftIcon={<Upload className="h-3.5 w-3.5" />}
            >
              <span>Import JSON</span>
            </Button>
          </div>
        }
      />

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
          <Field htmlFor="api-mgr-primary-key" label="Primary Gemini API Key" hideLabel className="flex-1 w-full">
            <Input
              id="api-mgr-primary-key"
              type="password"
              placeholder="AIzaSy... (Leave empty to use pre-configured internal server engine)"
              value={primaryKeyInput}
              onChange={(e) => setPrimaryKeyInput(e.target.value)}
            />
          </Field>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Button
              size="md"
              variant="secondary"
              onClick={handleSavePrimaryKey}
              className="flex-1 sm:flex-none"
            >
              Save Key
            </Button>
            <Button
              size="md"
              variant="primary"
              onClick={() => handleTestKey(primaryKeyInput)}
              disabled={!isOnline || testingKeyId === 'primary' || !primaryKeyInput}
              title={!isOnline ? offlineFeatureReason('api-verification') : undefined}
              leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${testingKeyId === 'primary' ? 'animate-spin' : ''}`} />}
              className="flex-1 sm:flex-none"
            >
              <span>Test Ping</span>
            </Button>
            {apiKeyConfig.primaryKey && (
              <Button
                size="md"
                variant="danger"
                onClick={async () => {
                  await actions.clearPrimaryKey();
                  setPrimaryKeyInput('');
                }}
                title="Delete Primary API Key"
                leftIcon={<Trash2 className="h-3.5 w-3.5 text-rose-400" />}
                className="flex-1 sm:flex-none"
              >
                <span>Delete Key</span>
              </Button>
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
              <Button
                size="xs"
                variant="danger"
                onClick={() => setShowClearModal(true)}
                leftIcon={<Trash2 className="h-3 w-3" />}
              >
                <span>Clear All Keys</span>
              </Button>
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
                  <Button
                    size="xs"
                    variant="soft"
                    onClick={async () => {
                      await actions.setAsDefaultApiKey(fb.id);
                      setPrimaryKeyInput(fb.key);
                    }}
                    title="Make this key your Primary API key"
                    leftIcon={<Star className="h-3 w-3 fill-orange-400 text-orange-400" />}
                  >
                    <span className="hidden sm:inline">Set Primary</span>
                  </Button>

                  <IconButton
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Test connectivity for ${fb.label}`}
                    tooltip="Test Key Connectivity"
                    onClick={() => handleTestKey(fb.key, fb.id)}
                    disabled={!isOnline || isTesting}
                    className="hover:text-orange-400"
                    icon={<RefreshCw className={`h-4 w-4 ${isTesting ? 'animate-spin text-orange-400' : ''}`} />}
                  />

                  <IconButton
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Move key ${fb.label} up`}
                    tooltip="Move Up"
                    onClick={() => handleMoveKey(idx, 'up')}
                    disabled={idx === 0}
                    icon={<ArrowUp className="h-4 w-4" />}
                  />

                  <IconButton
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Move key ${fb.label} down`}
                    tooltip="Move Down"
                    onClick={() => handleMoveKey(idx, 'down')}
                    disabled={idx === apiKeyConfig.fallbackKeys.length - 1}
                    icon={<ArrowDown className="h-4 w-4" />}
                  />

                  <IconButton
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Delete key ${fb.label}`}
                    tooltip="Delete Key"
                    onClick={() => actions.removeFallbackKey(fb.id)}
                    className="hover:text-rose-400"
                    icon={<Trash2 className="h-4 w-4" />}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Add New Key Form */}
        <div className="pt-3 border-t border-slate-800">
          <p className="text-xs font-bold text-slate-400 mb-2">Add New API Key to Load Balancer Pool</p>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <Field htmlFor="api-mgr-fallback-label" label="Key Label" hideLabel className="sm:col-span-4">
              <Input
                id="api-mgr-fallback-label"
                type="text"
                placeholder="Key Label (e.g. Gemini Key 2 / Secondary Account)"
                value={newFallbackLabel}
                onChange={(e) => setNewFallbackLabel(e.target.value)}
              />
            </Field>
            <Field htmlFor="api-mgr-fallback-key" label="API Key" hideLabel className="sm:col-span-6">
              <Input
                id="api-mgr-fallback-key"
                type="password"
                placeholder="AIzaSy..."
                value={newFallbackKey}
                onChange={(e) => setNewFallbackKey(e.target.value)}
              />
            </Field>
            <Button
              variant="primary"
              size="md"
              onClick={handleAddFallback}
              disabled={!newFallbackKey.trim()}
              leftIcon={<Plus className="h-4 w-4" />}
              className="sm:col-span-2"
            >
              <span>Add Key</span>
            </Button>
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
      <Dialog
        isOpen={showJsonModal}
        onClose={() => setShowJsonModal(false)}
        title="API Keys JSON Configuration"
        description="Export or import your configured Gemini and failover API keys"
        size="lg"
      >
        <div className="space-y-4">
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
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    navigator.clipboard.writeText(jsonExportString);
                    notify.success('Copied to clipboard', 'API Key configuration copied.');
                  }}
                >
                  <span>Copy JSON</span>
                </Button>
                <Button
                  variant="accent"
                  size="md"
                  onClick={handleDownloadJsonFile}
                  leftIcon={<Download className="h-4 w-4" />}
                >
                  <span>Download .json</span>
                </Button>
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
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowJsonModal(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="accent"
                  size="sm"
                  onClick={handleImportJson}
                  disabled={!jsonImportText.trim()}
                  leftIcon={<Upload className="h-3.5 w-3.5" />}
                >
                  <span>Apply JSON Config</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </Dialog>
      {/* Clear Keys Confirmation Dialog */}
      <Dialog
        isOpen={showClearModal}
        onClose={() => setShowClearModal(false)}
        title="Delete All API Keys?"
        description="Are you sure you want to delete all stored API keys? This action cannot be undone."
      >
        <div className="flex items-center justify-end gap-2 pt-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowClearModal(false)}
          >
            Cancel
          </Button>
          <Button
            variant="dangerSolid"
            size="sm"
            onClick={() => {
              actions.clearAllApiKeys();
              setPrimaryKeyInput('');
              setShowClearModal(false);
              notify.success('Keys Cleared', 'All stored API keys have been removed.');
            }}
          >
            Delete All
          </Button>
        </div>
      </Dialog>
    </PageShell>
  );
}
