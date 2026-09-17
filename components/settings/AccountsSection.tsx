'use client';

import React, { useState, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { ApiKeyConfig } from '@/types/audio';
import { notify } from '@/lib/toast';
import { Dialog } from '@/components/ui';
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
  Clock,
  HardDrive,
} from 'lucide-react';

export function AccountsSection() {
  const [
    { apiKeyConfig, remoteDrives, isAiProcessing },
    actions,
  ] = usePlayerStore((s) => ({
    apiKeyConfig: s.apiKeyConfig,
    remoteDrives: s.remoteDrives,
    isAiProcessing: s.isAiProcessing,
  }));

  const [primaryKeyInput, setPrimaryKeyInput] = useState(apiKeyConfig.primaryKey || '');
  const [newFallbackKeyInput, setNewFallbackKeyInput] = useState('');
  const [newFallbackLabelInput, setNewFallbackLabelInput] = useState('');
  const [testingKeyIndex, setTestingKeyIndex] = useState<number | 'primary' | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [showClearKeysModal, setShowClearKeysModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSavePrimaryKey = () => {
    actions.setPrimaryApiKey(primaryKeyInput.trim());
    notify.success('Primary Key Updated', 'Gemini primary API key saved to encrypted local storage.');
  };

  const handleAddFallbackKey = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFallbackKeyInput.trim()) return;

    actions.addFallbackApiKey(newFallbackKeyInput.trim(), newFallbackLabelInput.trim() || undefined);
    setNewFallbackKeyInput('');
    setNewFallbackLabelInput('');
    notify.success('Fallback Key Added', 'New Gemini API key added to resilience failover pool.');
  };

  const testApiKey = async (key: string, index: number | 'primary') => {
    if (!key) {
      notify.warn('Empty Key', 'Please enter a valid Gemini API key to test.');
      return;
    }

    setTestingKeyIndex(index);
    try {
      // Use our backend test route to avoid direct client CORS / permission header issues
      const res = await fetch('/api/ai/test-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: key.trim() }),
      });

      const data = await res.json();

      if (data.success) {
        if (index === 'primary') {
          actions.updateApiKeyStatus('primary', 'active');
        } else {
          actions.updateApiKeyStatus(index, 'active');
        }
        notify.success('Key Validated', `Gemini API connectivity verified successfully (${data.latencyMs ?? 0}ms).`);
      } else {
        const errorMsg = data.error || 'Failed to validate API key';
        const status: 'rate_limited' | 'invalid' = data.status === 'rate_limited' ? 'rate_limited' : 'invalid';
        if (index === 'primary') {
          actions.updateApiKeyStatus('primary', status, errorMsg);
        } else {
          actions.updateApiKeyStatus(index, status, errorMsg);
        }
        notify.error(status === 'rate_limited' ? 'Rate Limited' : 'Invalid Key / Permission Denied', errorMsg);
      }
    } catch (err: any) {
      if (index === 'primary') {
        actions.updateApiKeyStatus('primary', 'invalid', err.message);
      } else {
        actions.updateApiKeyStatus(index, 'invalid', err.message);
      }
      notify.error('Network Error', err.message || 'Failed to reach API validation endpoint.');
    } finally {
      setTestingKeyIndex(null);
    }
  };

  const handleExportKeys = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(apiKeyConfig, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `bajaate-raho-keys-${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    notify.success('Keys Exported', 'Configuration downloaded as JSON backup.');
  };

  const handleImportKeys = (jsonString: string) => {
    try {
      const parsed = JSON.parse(jsonString);
      if (parsed && typeof parsed === 'object') {
        const newConfig: ApiKeyConfig = {
          primaryKey: parsed.primaryKey || '',
          primaryKeyStatus: parsed.primaryKeyStatus || 'untested',
          exportedAt: parsed.exportedAt || new Date().toISOString(),
          fallbackKeys: Array.isArray(parsed.fallbackKeys)
            ? parsed.fallbackKeys.map((k: any, i: number) => ({
                id: k.id || `key-${Date.now()}-${i}`,
                key: k.key || '',
                label: k.label || `Fallback #${i + 1}`,
                status: k.status || 'untested',
                lastChecked: k.lastChecked || Date.now(),
              }))
            : [],
        };
        actions.importApiKeyConfig(newConfig);
        setPrimaryKeyInput(newConfig.primaryKey || '');
        notify.success('Keys Imported', `Successfully imported ${newConfig.fallbackKeys.length + (newConfig.primaryKey ? 1 : 0)} keys.`);
      } else {
        throw new Error('Invalid JSON structure');
      }
    } catch (err: any) {
      notify.error('Import Failed', err.message || 'Invalid JSON file format.');
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) handleImportKeys(content);
    };
    reader.readAsText(file);
  };

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case 'active':
        return (
          <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
            <CheckCircle2 className="h-3 w-3" />
            Active
          </span>
        );
      case 'rate_limited':
        return (
          <span className="flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-400">
            <Clock className="h-3 w-3" />
            Rate-Limited
          </span>
        );
      case 'invalid':
        return (
          <span className="flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-400">
            <AlertCircle className="h-3 w-3" />
            Invalid
          </span>
        );
      default:
        return (
          <span className="flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-400">
            Untested
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Registered Music Folders & Drives */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-white">Registered Music Folders & Remote Mounts</h3>
          <p className="text-xs text-slate-400">
            Locations on your device or remote servers where your audio tracks are indexed.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {remoteDrives.map((d) => (
            <div
              key={d.id}
              className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-orange-400" />
                  <h4 className="text-xs font-bold text-white">{d.name}</h4>
                </div>
                <span className="text-[10px] uppercase font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                  {d.type}
                </span>
              </div>
              <p className="font-mono text-[11px] text-slate-400 truncate">{d.basePath || d.endpoint}</p>
              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-800">
                <span>{d.trackCount} Tracks Indexed</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => actions.syncRemoteDrive(d.id)}
                    disabled={isAiProcessing}
                    className="text-orange-400 hover:underline font-bold cursor-pointer"
                  >
                    Sync
                  </button>
                  <button
                    type="button"
                    onClick={() => actions.deleteRemoteDrive(d.id)}
                    className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                    title="Delete drive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Gemini Multi-Key Resilience Pool */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Gemini 2.5 API Resilience Pool</h3>
              <p className="text-xs text-slate-400">
                Seamless automatic failover across multiple keys during high-concurrency requests.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportKeys}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/80 hover:bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300 transition-all cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-orange-400" />
              <span>Backup JSON</span>
            </button>
            <button
              type="button"
              onClick={() => setShowClearKeysModal(true)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/80 hover:border-rose-500/40 hover:bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-400 transition-all cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Keys</span>
            </button>
          </div>
        </div>

        {/* JSON Import Dropzone */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileInputChange}
          className="hidden"
        />
        <div
          onClick={() => fileInputRef.current?.click()}
          className="cursor-pointer rounded-xl border-2 border-dashed border-slate-800 bg-slate-950/40 hover:border-slate-700 hover:bg-slate-900/60 p-4 text-center transition-all"
        >
          <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400 mb-2">
            <Upload className="h-4 w-4" />
          </div>
          <h4 className="text-xs font-bold text-white">Import API Keys from JSON File</h4>
          <p className="text-[10px] text-slate-400 mt-0.5">
            Click or drag & drop a keys backup file from your device
          </p>
        </div>

        {/* Primary Key Card */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-orange-400" />
              <h4 className="text-xs font-bold text-white">Primary Gemini Key (Priority 1)</h4>
            </div>
            {getStatusBadge(apiKeyConfig.primaryKeyStatus)}
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-2">
            <input
              type="password"
              placeholder="AIzaSy... (Leave blank to use pre-configured internal server engine)"
              value={primaryKeyInput}
              onChange={(e) => setPrimaryKeyInput(e.target.value)}
              className="flex-1 w-full rounded-xl bg-slate-900 border border-slate-800 p-2.5 text-xs text-white placeholder-slate-600 focus:border-orange-500 focus:outline-none"
            />
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleSavePrimaryKey}
                className="flex-1 sm:flex-none rounded-xl bg-orange-500 hover:bg-orange-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-md cursor-pointer transition-all"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => testApiKey(primaryKeyInput, 'primary')}
                disabled={testingKeyIndex === 'primary'}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-2.5 text-xs font-bold text-slate-300 cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${testingKeyIndex === 'primary' ? 'animate-spin' : ''}`} />
                <span>Test</span>
              </button>
            </div>
          </div>
        </div>

        {/* Fallback Pool Section */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold text-white flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
            <span>Fallback Keys Pool ({apiKeyConfig.fallbackKeys.length})</span>
          </h4>

          {apiKeyConfig.fallbackKeys.length === 0 ? (
            <div className="rounded-xl border border-slate-800/60 bg-slate-950/40 p-4 text-center">
              <p className="text-xs text-slate-400">
                No fallback keys added yet. Add extra keys below for automatic resilience.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {apiKeyConfig.fallbackKeys.map((item, index) => (
                <div
                  key={item.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-800 text-[10px] font-bold text-slate-300">
                      #{index + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white truncate">{item.label}</span>
                        {getStatusBadge(item.status)}
                      </div>
                      <p className="font-mono text-[10px] text-slate-500 truncate">
                        {item.key.slice(0, 8)}••••••••{item.key.slice(-4)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => actions.reorderFallbackKey(index, index - 1)}
                      disabled={index === 0}
                      className="p-1.5 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                      title="Move up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => actions.reorderFallbackKey(index, index + 1)}
                      disabled={index === apiKeyConfig.fallbackKeys.length - 1}
                      className="p-1.5 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                      title="Move down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => testApiKey(item.key, index)}
                      disabled={testingKeyIndex === index}
                      className="p-1.5 text-slate-400 hover:text-cyan-400 cursor-pointer"
                      title="Test key"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${testingKeyIndex === index ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => actions.removeFallbackApiKey(item.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                      title="Remove key"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Add Fallback Form */}
          <form onSubmit={handleAddFallbackKey} className="flex flex-col sm:flex-row gap-2 pt-1">
            <input
              type="text"
              placeholder="Label (e.g. Project Beta Key)"
              value={newFallbackLabelInput}
              onChange={(e) => setNewFallbackLabelInput(e.target.value)}
              className="sm:w-1/3 rounded-xl bg-slate-950 border border-slate-800 p-2 text-xs text-white placeholder-slate-600 focus:border-orange-500 focus:outline-none"
            />
            <input
              type="password"
              placeholder="AIzaSy... Gemini API Key"
              value={newFallbackKeyInput}
              onChange={(e) => setNewFallbackKeyInput(e.target.value)}
              className="flex-1 rounded-xl bg-slate-950 border border-slate-800 p-2 text-xs text-white placeholder-slate-600 focus:border-orange-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newFallbackKeyInput.trim()}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 px-3.5 py-2 text-xs font-bold text-white cursor-pointer transition-all shadow-md"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Key</span>
            </button>
          </form>
        </div>
      </div>

      {/* Confirmation Dialog for Clearing Keys */}
      <Dialog
        isOpen={showClearKeysModal}
        onClose={() => setShowClearKeysModal(false)}
        title="Clear All Stored API Keys?"
        description="Are you sure you want to delete all stored API keys? This action cannot be undone."
      >
        <div className="flex items-center justify-end gap-2 pt-4">
          <button
            type="button"
            onClick={() => setShowClearKeysModal(false)}
            className="rounded-xl px-4 py-2 text-xs font-bold text-slate-400 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              actions.clearAllApiKeys();
              setPrimaryKeyInput('');
              setShowClearKeysModal(false);
              notify.success('Keys Cleared', 'All stored API keys have been removed.');
            }}
            className="rounded-xl bg-rose-500 hover:bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-rose-500/20 transition-all cursor-pointer"
          >
            Delete All
          </button>
        </div>
      </Dialog>
    </div>
  );
}
