'use client';

/*
 * Render the System Tab interface in the settings area.
 * Show this component’s content and handle its user actions.
 * Used by `components/settings/index.ts`; imports `lib/store/playerStore.ts`, `lib/native/desktopBridge.ts`.
 */

import React, { useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { isTauri } from '@/lib/native/desktopBridge';
import { checkKey } from '@/lib/ai/gemini/keyCheck';
import { notify } from '@/lib/toast';
import { offlineFeatureReason, requireOnlineFeature } from '@/lib/network/onlineAvailability';
import { nativeAudioBridge } from '@/lib/native/nativeAudioBridge';
import { Button, Input, Field, Dialog, Kbd, Switch, SettingRow } from '@/components/ui';
import {
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Clock,
  Keyboard,
  Cpu,
  Trash2,
  AlertTriangle,
  RefreshCw,
  Zap,
  AppWindow,
} from 'lucide-react';

interface SystemTabProps {
  audioCtxDiagnostics: {
    state: string;
    sampleRate: number;
    baseLatency?: number;
    outputLatency?: number;
  };
}

export function SystemTab({ audioCtxDiagnostics }: SystemTabProps) {
  const [
    { apiKeyConfig, isAiProcessing, audioSettings, customization, isOnline },
    actions,
  ] = usePlayerStore((s) => ({
    apiKeyConfig: s.apiKeyConfig,
    isAiProcessing: s.isAiProcessing,
    audioSettings: s.audioSettings,
    customization: s.customization,
    isOnline: s.isOnline,
  }));

  const isDesktop = isTauri();
  const supportsStartupOptions =
    typeof navigator !== 'undefined' && /Windows|Linux/i.test(`${navigator.platform} ${navigator.userAgent}`);
  const closeToTray = audioSettings.closeToTray !== false;
  const launchOnStartup = Boolean(customization.launchOnStartup);
  const startHiddenInTray = Boolean(customization.startHiddenInTray);
  const isLowResourceMode = Boolean(
    customization.lowPowerMode || customization.powerSaverMode || customization.batterySaverPreset
  );

  const [primaryKeyInput, setPrimaryKeyInput] = useState(apiKeyConfig.primaryKey || '');
  const [isTestingKey, setIsTestingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<string | null>(apiKeyConfig.primaryKeyStatus || null);
  const [isSavingStartup, setIsSavingStartup] = useState(false);

  // Factory Reset Modal State
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [resetStep, setResetStep] = useState('');
  const [resetPercent, setResetPercent] = useState(0);

  const handleSavePrimaryKey = () => {
    actions.setPrimaryApiKey(primaryKeyInput.trim());
    notify.success('API Key Saved', 'Gemini primary API key saved securely in local storage.');
  };

  const handleTestKey = async () => {
    if (!requireOnlineFeature(isOnline, 'api-verification')) return;
    const keyToTest = primaryKeyInput.trim() || apiKeyConfig.primaryKey;
    if (!keyToTest) {
      notify.error('Missing Key', 'Please enter a Gemini API key first.');
      return;
    }
    setIsTestingKey(true);
    setKeyStatus('Testing...');
    try {
      const res = await checkKey(keyToTest);
      if (res.status === 'working') {
        setKeyStatus('Working');
        actions.setPrimaryApiKey(keyToTest);
        notify.success('Key Verified', `Connected to Gemini in ${res.latencyMs} ms.`);
      } else {
        setKeyStatus(res.status === 'rate_limited' ? 'Rate limited' : res.status === 'invalid' ? 'Invalid' : 'Error');
        notify.error('Key Verification Failed', res.error || 'Could not verify the API key.');
      }
    } catch (err: any) {
      setKeyStatus('Error');
      notify.error('Connection Error', err.message || 'Could not verify API key');
    } finally {
      setIsTestingKey(false);
    }
  };

  const configureStartup = async (launch: boolean, startHidden: boolean) => {
    setIsSavingStartup(true);
    try {
      await nativeAudioBridge.setStartupOptions(launch, startHidden);
      actions.setCustomization({ launchOnStartup: launch, startHiddenInTray: startHidden });
    } catch (error) {
      notify.error(
        'Startup Settings Failed',
        error instanceof Error ? error.message : 'Could not update operating-system startup settings.'
      );
    } finally {
      setIsSavingStartup(false);
    }
  };

  const handleFactoryReset = async () => {
    if (confirmText.trim().toUpperCase() !== 'RESET') return;
    setIsResetting(true);
    try {
      await actions.factoryResetAllSiteData((step, pct) => {
        setResetStep(step);
        setResetPercent(pct);
      });
      setIsResetModalOpen(false);
      setConfirmText('');
    } catch (err) {
      // Notification handled in action
    } finally {
      setIsResetting(false);
    }
  };

  const shortcuts = [
    { keys: ['Space'], action: 'Play / Pause active track' },
    { keys: ['⌘ / Ctrl', '→'], action: 'Next track' },
    { keys: ['⌘ / Ctrl', '←'], action: 'Previous track' },
    { keys: ['M'], action: 'Mute / unmute audio' },
    { keys: ['F'], action: 'Toggle full-screen player' },
    { keys: ['N'], action: 'Minimize full-screen player' },
    { keys: ['P'], action: 'Toggle compact mini-dock / PiP mode' },
    { keys: ['L'], action: 'Toggle synchronized lyrics panel' },
    { keys: ['K'], action: 'Switch Art & Karaoke in full-screen player' },
    { keys: ['Z'], action: 'Toggle Background Mode (OLED Minimal)' },
    { keys: ['['], action: 'Collapse / expand left sidebar' },
    { keys: [']'], action: 'Collapse / expand right panel' },
    { keys: ['⌘ / Ctrl', 'K'], action: 'Open universal command & settings search' },
    { keys: ['1 – 9'], action: 'Switch workspace tabs' },
    { keys: ['?'], action: 'Open keyboard shortcuts cheat-sheet' },
  ];

  return (
    <div className="space-y-5">
      {/* Desktop & Window Behavior (Tauri only) */}
      {isDesktop && (
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <AppWindow className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white">Desktop &amp; Window Behavior</h3>
                <p className="text-xs text-slate-400">
                  Control whether closing the window keeps audio playing in the system tray or exits completely
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">Close to System Tray</p>
              <p className="text-xs text-slate-400 mt-0.5">
                When enabled, clicking Close hides the window to the tray and puts the UI to sleep. Turn off to exit completely.
              </p>
            </div>
            <Switch
              checked={closeToTray}
              onCheckedChange={(checked) => {
                actions.setAudioSettings({ closeToTray: checked });
                notify.info(
                  checked ? 'Close to Tray Enabled' : 'Exit on Close Enabled',
                  checked
                    ? 'Closing the window hides to the system tray and keeps music playing.'
                    : 'Closing the window will exit Bajaate Raho completely.'
                );
              }}
              aria-label="Close to System Tray"
            />
          </div>
          {supportsStartupOptions && (
            <div className="space-y-1 divide-y divide-slate-800/60 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3.5">
              <SettingRow
                label="Launch on Startup"
                description="Open Bajaate Raho automatically when you sign in to Windows or Linux."
                control={
                  <Switch
                    checked={launchOnStartup}
                    disabled={isSavingStartup}
                    onCheckedChange={(checked) => void configureStartup(checked, startHiddenInTray)}
                    aria-label="Launch on Startup"
                  />
                }
              />
              <SettingRow
                label="Start Hidden in Tray"
                description="Start without opening a window. Use the tray icon to show the player."
                control={
                  <Switch
                    checked={startHiddenInTray}
                    disabled={isSavingStartup}
                    onCheckedChange={(checked) => void configureStartup(launchOnStartup, checked)}
                    aria-label="Start Hidden in Tray"
                  />
                }
              />
            </div>
          )}
        </div>
      )}

      {/* Memory and runtime controls are system-wide and work in web and desktop builds. */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Cpu className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Performance &amp; Memory</h3>
            <p className="text-xs text-slate-400">Reduce background interface work while music keeps playing</p>
          </div>
        </div>

        <div className="space-y-1 divide-y divide-slate-800/60 pt-1">
          <SettingRow
            label="Memory Saver"
            description="Unmounts inactive workspace tabs after 10 seconds. The current tab and its transition stay mounted."
            control={
              <Switch
                checked={customization.memorySaverMode !== false}
                onCheckedChange={(checked) => actions.setCustomization({ memorySaverMode: checked })}
                aria-label="Memory Saver"
              />
            }
          />
          <SettingRow
            label="Low Resource Mode"
            description="Turns off visualizers, ambient glow, parallax, and scene motion without changing your saved preferences"
            control={
              <Switch
                checked={isLowResourceMode}
                onCheckedChange={(checked) => actions.setCustomization({ lowPowerMode: checked })}
                aria-label="Low Resource Mode"
              />
            }
          />
        </div>
      </div>

      {/* 1. Google Gemini AI Engine & API Key */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
            <KeyRound className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Google Gemini AI Engine</h3>
            <p className="text-xs text-slate-400">Powers smart playlists, audio fingerprinting, and metadata tagging</p>
          </div>
        </div>

        <div className="space-y-3 pt-1">
          <Field
            label="Gemini API Key"
            htmlFor="gemini-primary-key"
            description="Stored locally on this device and used to access Gemini."
          >
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <Input
                id="gemini-primary-key"
                type="password"
                placeholder="AIzaSy..."
                value={primaryKeyInput}
                onChange={(e) => setPrimaryKeyInput(e.target.value)}
                className="font-mono text-xs flex-1"
                aria-label="Google Gemini API Key"
              />
              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSavePrimaryKey}
                >
                  Save
                </Button>
                <Button
                  variant="soft"
                  size="sm"
                  disabled={!isOnline}
                  loading={isTestingKey}
                  onClick={handleTestKey}
                  leftIcon={<Zap className="h-3.5 w-3.5 text-amber-400" />}
                  title={!isOnline ? offlineFeatureReason('api-verification') : undefined}
                >
                  Test Connection
                </Button>
              </div>
            </div>
          </Field>
          {!isOnline && (
            <p className="text-xs text-amber-300" role="status">{offlineFeatureReason('api-verification')}</p>
          )}

          {keyStatus && (
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="text-slate-400">Connection Status:</span>
              <span
                className={`flex items-center gap-1 ${
                  keyStatus === 'Working'
                    ? 'text-emerald-400'
                    : keyStatus === 'Testing...'
                    ? 'text-amber-400'
                    : 'text-rose-400'
                }`}
              >
                {keyStatus === 'Working' && <CheckCircle2 className="h-3.5 w-3.5" />}
                {keyStatus === 'Testing...' && <Clock className="h-3.5 w-3.5 animate-spin" />}
                {keyStatus !== 'Working' && keyStatus !== 'Testing...' && <AlertCircle className="h-3.5 w-3.5" />}
                {keyStatus}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 2. Keyboard Shortcuts Guide */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400">
            <Keyboard className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Keyboard Shortcuts</h3>
            <p className="text-xs text-slate-400">Quick key bindings for fluid desktop control</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {shortcuts.map((sc) => (
            <div
              key={sc.action}
              className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs"
            >
              <span className="text-slate-300 font-medium">{sc.action}</span>
              <div className="flex items-center gap-1">
                {sc.keys.map((k) => (
                  <Kbd key={k} className="px-1.5 py-0.5 text-2xs font-mono font-bold bg-slate-900 border-slate-700">
                    {k}
                  </Kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Audio & Hardware Diagnostics */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
            <Cpu className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Hardware & Web Audio Diagnostics</h3>
            <p className="text-xs text-slate-400">Real-time Web Audio API context specifications</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1 text-xs">
          <div className="rounded-xl bg-slate-950/70 p-3 border border-slate-800/80 font-mono">
            <span className="text-2xs uppercase text-slate-500 font-bold block">Audio Context</span>
            <span className="text-sm font-bold text-emerald-400 uppercase mt-0.5 block">{audioCtxDiagnostics.state}</span>
          </div>
          <div className="rounded-xl bg-slate-950/70 p-3 border border-slate-800/80 font-mono">
            <span className="text-2xs uppercase text-slate-500 font-bold block">Hardware Sample Rate</span>
            <span className="text-sm font-bold text-white mt-0.5 block">{audioCtxDiagnostics.sampleRate.toLocaleString()} Hz</span>
          </div>
          <div className="rounded-xl bg-slate-950/70 p-3 border border-slate-800/80 font-mono col-span-2 sm:col-span-1">
            <span className="text-2xs uppercase text-slate-500 font-bold block">Base Buffer Latency</span>
            <span className="text-sm font-bold text-cyan-400 mt-0.5 block">
              {((audioCtxDiagnostics.baseLatency || 0.005) * 1000).toFixed(2)} ms
            </span>
          </div>
        </div>
      </div>

      {/* 4. Danger Zone: Factory Reset */}
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
              <Trash2 className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Factory Reset Application</h3>
              <p className="text-xs text-slate-400">Wipes all cached data and resets settings to out-of-the-box defaults</p>
            </div>
          </div>

          <Button
            variant="danger"
            size="sm"
            onClick={() => setIsResetModalOpen(true)}
          >
            Reset Site Data
          </Button>
        </div>
      </div>

      {/* Safe Reset Confirmation Modal */}
      <Dialog
        isOpen={isResetModalOpen}
        onClose={() => {
          if (!isResetting) {
            setIsResetModalOpen(false);
            setConfirmText('');
          }
        }}
        title="Factory Reset All Site Data?"
        description="This action cannot be undone"
        size="md"
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-300 leading-relaxed">
              This will completely erase your indexed track database, custom playlists, EQ presets, and cached files.
              Files on your physical hard drive will <span className="font-bold text-white">NOT</span> be deleted.
            </div>
          </div>

          {!isResetting ? (
            <div className="space-y-3">
              <label className="text-xs font-semibold text-slate-300 block">
                Type <span className="font-mono font-bold text-rose-400">RESET</span> to confirm:
              </label>
              <Input
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="RESET"
                className="font-mono text-center tracking-widest uppercase font-bold"
                autoFocus
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setIsResetModalOpen(false);
                    setConfirmText('');
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={confirmText.trim().toUpperCase() !== 'RESET'}
                  onClick={handleFactoryReset}
                >
                  Confirm & Wipe All Data
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 py-2 text-center">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900 border border-slate-800">
                <div
                  className="h-full bg-rose-500 transition-all duration-300"
                  style={{ width: `${resetPercent}%` }}
                />
              </div>
              <p className="text-xs font-mono text-slate-400">{resetStep}</p>
            </div>
          )}
        </div>
      </Dialog>
    </div>
  );
}
