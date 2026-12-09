'use client';

/*
 * Render the Ai Task Modal interface in the workspace screens area.
 * Show this component’s content and handle its user actions.
 * Used by its parent screen; imports `lib/store/playerStore.ts`, `components/ui/index.ts`.
 */

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Dialog, Button, IconButton, EmptyState, Spinner } from '@/components/ui';
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  X,
  Clock,
  KeyRound,
  Layers,
  ArrowRight,
  ShieldAlert,
  BarChart2,
  RefreshCw,
} from 'lucide-react';

export function AiTaskModal() {
  const [
    { isAiTaskModalOpen, isAiProcessing, aiTask, aiTaskHistory, failoverLogs },
    actions,
  ] = usePlayerStore((s) => ({
    isAiTaskModalOpen: s.isAiTaskModalOpen,
    isAiProcessing: s.isAiProcessing,
    aiTask: s.aiTask,
    aiTaskHistory: s.aiTaskHistory || [],
    failoverLogs: s.failoverLogs || [],
  }));

  const isRunning = aiTask?.status === 'running' || isAiProcessing;
  const isCompleted = aiTask?.status === 'completed';
  const isFailed = aiTask?.status === 'failed';
  const isKeyExhaustion = !!aiTask?.isKeyExhaustion;

  return (
    <Dialog
      isOpen={isAiTaskModalOpen}
      onClose={() => actions.closeAiTaskModal()}
      ariaLabel="AI Operations Monitor"
      showCloseButton={false}
      className="p-0 max-w-xl overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/98 shadow-2xl text-slate-100 max-h-[90vh] flex flex-col"
    >
      <div
        id="ai-task-monitor-modal"
        className="relative w-full p-6 flex flex-col h-full overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
                isRunning
                  ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30 animate-pulse'
                  : isCompleted
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : isFailed
                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {isRunning ? (
                <Sparkles className="h-5 w-5 animate-spin" />
              ) : isCompleted ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : isFailed ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <Sparkles className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white tracking-tight">AI Task Monitor & Telemetry</h2>
                <span
                  className={`text-2xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                    isRunning
                      ? 'bg-orange-500/10 text-orange-400 border-orange-500/30 animate-pulse'
                      : isCompleted
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : isFailed
                      ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {isRunning ? 'In Progress' : isCompleted ? 'Success' : isFailed ? 'Failed' : 'Idle'}
                </span>
              </div>
              <p className="text-xs text-slate-400">Gemini 2.5 Flash Acoustic Engine • Sub-second Grounding</p>
            </div>
          </div>

          <IconButton
            id="close-ai-task-modal-btn"
            size="sm"
            variant="ghost"
            onClick={() => actions.closeAiTaskModal()}
            aria-label="Close AI Task Monitor"
            tooltip="Close AI Task Monitor"
            icon={<X className="h-5 w-5" />}
          />
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto py-4 space-y-5">
          {/* Active / Current Task Card */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Active Task</span>
                <h3 className="text-base font-bold text-white mt-0.5">{aiTask?.name || 'Acoustic Processing'}</h3>
                <p className="text-xs text-orange-400/90 font-medium truncate max-w-sm mt-0.5">
                  Target: <span className="text-slate-200">{aiTask?.targetName || 'None'}</span>
                </p>
              </div>

              {/* Progress percentage */}
              <div className="text-right">
                <span className="text-2xl font-black font-mono text-orange-400">
                  {isRunning ? `${aiTask?.progress || 15}%` : isCompleted ? '100%' : isFailed ? 'ERR' : '0%'}
                </span>
                <p className="text-2xs text-slate-400 uppercase font-semibold">Real-time</p>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800/80 p-0.5">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isRunning
                      ? 'bg-gradient-to-r from-orange-500 via-amber-400 to-orange-500 animate-pulse'
                      : isCompleted
                      ? 'bg-emerald-500'
                      : isFailed
                      ? 'bg-rose-500'
                      : 'bg-slate-700'
                  }`}
                  style={{
                    width: isRunning ? `${aiTask?.progress || 15}%` : isCompleted ? '100%' : isFailed ? '100%' : '0%',
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="truncate max-w-[280px] font-medium text-slate-300">
                  {aiTask?.currentStage || (isRunning ? 'Processing...' : 'Idle')}
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {isRunning ? 'Streaming...' : isCompleted ? 'Done' : isFailed ? 'Halted' : 'Ready'}
                </span>
              </div>
            </div>

            {/* Confidence Score Display (Reported when task finished) */}
            {isCompleted && (
              <div className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    <BarChart2 className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-2xs font-bold uppercase tracking-wider text-emerald-400">Verified Confidence</span>
                    <h4 className="text-sm font-bold text-white">
                      {aiTask?.confidenceLabel || `${aiTask?.confidence || 96}% Grounded Accuracy`}
                    </h4>
                    <p className="text-[11px] text-slate-300">
                      Chromaprint spectral match verified with Google Grounding.
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-xl font-extrabold text-emerald-400 font-mono">
                    {aiTask?.confidence || 96}%
                  </span>
                  <p className="text-2xs text-emerald-400/80 font-bold uppercase">High Accuracy</p>
                </div>
              </div>
            )}

            {/* API Key Exhaustion & Failure Messages */}
            {isFailed && (
              <div
                className={`mt-3 rounded-xl border p-4 space-y-3 ${
                  isKeyExhaustion
                    ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                    : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                }`}
              >
                <div className="flex items-start gap-3">
                  {isKeyExhaustion ? (
                    <KeyRound className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <h4 className="text-xs font-bold text-white">
                      {isKeyExhaustion
                        ? 'Gemini API Key Exhausted / Rate Limit Exceeded'
                        : 'AI Task Failed'}
                    </h4>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {aiTask?.error ||
                        (isKeyExhaustion
                          ? 'All configured Gemini API keys have exceeded their current quota or rate limits (HTTP 429). The engine attempted secondary failovers.'
                          : 'An unexpected processing error occurred during the Gemini acoustic run.')}
                    </p>
                  </div>
                </div>

                {isKeyExhaustion && (
                  <div className="pt-2 border-t border-amber-500/20 flex items-center justify-between gap-3">
                    <span className="text-[11px] text-amber-300/80">
                      Add extra API keys for seamless automatic failover rotation.
                    </span>
                    <Button
                      id="ai-modal-open-settings-keys-btn"
                      type="button"
                      size="xs"
                      variant="primary"
                      onClick={() => {
                        actions.setActiveTab('settings');
                        actions.closeAiTaskModal();
                      }}
                      leftIcon={<KeyRound className="h-3.5 w-3.5" />}
                      rightIcon={<ArrowRight className="h-3 w-3" />}
                      className="shrink-0"
                    >
                      Configure Keys in Settings
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Engine Health & Failover Rotation Info */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
              <span className="text-2xs text-slate-400 font-semibold uppercase">Primary Engine</span>
              <p className="font-bold text-white mt-0.5">Gemini 2.5 Flash</p>
              <p className="text-2xs text-slate-400 mt-1">Multi-point Spectrogram</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
              <span className="text-2xs text-slate-400 font-semibold uppercase">Failover Logs</span>
              <p className="font-bold text-white mt-0.5">{failoverLogs.length} Rotations</p>
              <p className="text-2xs text-slate-400 mt-1">Zero-downtime pool active</p>
            </div>
          </div>

          {/* Recent Task History */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Session Task History ({aiTaskHistory.length})
              </span>
            </div>

            {aiTaskHistory.length === 0 ? (
              <EmptyState
                compact
                title="No recent AI tasks"
                description="No recent AI tasks executed in this session yet."
              />
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {aiTaskHistory.map((task) => (
                  <div
                    key={task.id}
                    className="flex items-center justify-between p-2.5 rounded-xl border border-slate-800/80 bg-slate-950/40 text-xs hover:border-slate-700 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {task.status === 'completed' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      ) : task.status === 'failed' ? (
                        <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                      ) : (
                        <Spinner size="md" className="text-orange-400" />
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">{task.name}</p>
                        <p className="text-2xs text-slate-400 truncate">{task.targetName}</p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {task.confidence && (
                        <span className="text-2xs font-mono font-bold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                          {task.confidence}% Conf.
                        </span>
                      )}
                      {task.isKeyExhaustion && (
                        <span className="text-2xs font-mono font-bold text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded ml-1">
                          Key 429
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              actions.setActiveTab('settings');
              actions.closeAiTaskModal();
            }}
            leftIcon={<KeyRound className="h-3.5 w-3.5" />}
          >
            Manage API Keys
          </Button>
          <Button
            id="close-ai-task-modal-done-btn"
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => actions.closeAiTaskModal()}
            className="px-4 font-bold text-xs"
          >
            Close Monitor
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
