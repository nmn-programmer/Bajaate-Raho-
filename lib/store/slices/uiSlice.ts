/*
 * Update shared state for ui actions.
 * Keep feature state changes in the central store instead of screen-local copies.
 * Connects to `lib/store/core.ts` and `lib/store/playerStore.ts`.
 */

import React from 'react';
import { Track, AiTaskInfo } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { audioEngine } from '@/lib/audio/audioEngine';
import { youtubePlayer } from '@/lib/audio/youtubePlayer';
import { PlayerState } from '../types';
import { globalState, updateState, silentCatch } from '../core';
import { PlaylistSortField, SortDirection, getDefaultSortDirection } from '@/lib/library/trackSort';

const LIBRARY_SORT_STORAGE_KEY = 'bajaate_library_sort_v1';
const PLAYLIST_SORTS_STORAGE_KEY = 'bajaate_playlist_view_sorts_v1';

export const uiActions = {
  setActiveTab(tab: PlayerState['activeTab']) {
    if (globalState.activeTab === tab) {
      if (typeof window !== 'undefined') {
        const scrollEl = document.getElementById('center-workspace-scroll');
        if (scrollEl) {
          scrollEl.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
      return;
    }

    // Urgent state update: directly update without concurrent delay to guarantee instant tab activation
    updateState({
      activeTab: tab,
      selection: { scope: null, ids: [], anchorIndex: null },
    });

    // Reset workspace scroll to top so the newly mounted tab is cleanly at the top
    if (typeof window !== 'undefined') {
      const scrollEl = document.getElementById('center-workspace-scroll');
      if (scrollEl) {
        scrollEl.scrollTop = 0;
      }
    }

    audioStorage.saveQueueState({
      queue: globalState.queue,
      currentTrackId: globalState.currentTrack?.id || null,
      currentTime: globalState.currentTime,
      activeTab: tab,
      savedAt: new Date().toISOString(),
    }).catch(silentCatch);
  },

  setSearchQuery(q: string) {
    updateState({ searchQuery: q });
  },

  toggleFullPlayer(open?: boolean) {
    updateState((prev) => ({ isFullPlayerOpen: open !== undefined ? open : !prev.isFullPlayerOpen }));
  },

  toggleQueueDrawer(open?: boolean) {
    updateState((prev) => ({ isQueueDrawerOpen: open !== undefined ? open : !prev.isQueueDrawerOpen }));
  },

  toggleCompactMode(active?: boolean) {
    const nextActive = active !== undefined ? active : !globalState.isCompactMode;
    updateState({ isCompactMode: nextActive });

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('bajaate_compact_mode', String(nextActive));
      } catch {}

      // Native desktop window resize on Tauri (CachyOS Linux / Windows / macOS)
      if ((window as any).__TAURI_INTERNALS__ || (window as any).__TAURI__) {
        try {
          import('@tauri-apps/api/window').then(({ getCurrentWindow, LogicalSize }) => {
            const appWin = getCurrentWindow();
            if (appWin) {
              if (nextActive) {
                appWin.setSize(new LogicalSize(420, 160)).catch(() => {});
                appWin.setAlwaysOnTop(true).catch(() => {});
              } else {
                appWin.setSize(new LogicalSize(1280, 800)).catch(() => {});
                appWin.setAlwaysOnTop(false).catch(() => {});
              }
            }
          }).catch(() => {});
        } catch {}
      }
    }
  },

  toggleBackgroundMode(active?: boolean) {
    const nextActive = active !== undefined ? active : !globalState.isBackgroundMode;
    audioEngine.setBackgroundMode(nextActive);
    youtubePlayer.setBackgroundMode(nextActive);
    updateState({ isBackgroundMode: nextActive });
  },

  toggleLyrics(open?: boolean) {
    updateState((prev) => {
      const nextOpen = open !== undefined ? open : !prev.isLyricsOpen;
      const shouldCollapseLeft =
        nextOpen && typeof window !== 'undefined' && window.innerWidth < 1280;
      if (nextOpen) {
        return {
          isLyricsOpen: true,
          isRightPanelOpen: true,
          rightPanelTab: 'lyrics',
          isQueueDrawerOpen: false,
          isLeftSidebarCollapsed: shouldCollapseLeft ? true : prev.isLeftSidebarCollapsed,
        };
      }
      return {
        isLyricsOpen: false,
        isRightPanelOpen: prev.rightPanelTab === 'lyrics' ? false : prev.isRightPanelOpen,
      };
    });
  },

  toggleLeftSidebar(collapsed?: boolean) {
    updateState((prev) => ({
      isLeftSidebarCollapsed: collapsed !== undefined ? collapsed : !prev.isLeftSidebarCollapsed,
    }));
  },

  toggleRightPanel(open?: boolean) {
    updateState((prev) => {
      const nextOpen = open !== undefined ? open : !prev.isRightPanelOpen;
      const shouldCollapseLeft =
        nextOpen && typeof window !== 'undefined' && window.innerWidth < 1280;
      return {
        isRightPanelOpen: nextOpen,
        isQueueDrawerOpen: nextOpen ? false : prev.isQueueDrawerOpen,
        isLyricsOpen: nextOpen ? prev.rightPanelTab === 'lyrics' : false,
        isLeftSidebarCollapsed: shouldCollapseLeft ? true : prev.isLeftSidebarCollapsed,
      };
    });
  },

  setRightPanelTab(tab: 'now_playing' | 'queue' | 'lyrics') {
    updateState((prev) => {
      const shouldCollapseLeft = typeof window !== 'undefined' && window.innerWidth < 1280;
      return {
        rightPanelTab: tab,
        isRightPanelOpen: true,
        isLyricsOpen: tab === 'lyrics',
        isQueueDrawerOpen: false,
        isLeftSidebarCollapsed: shouldCollapseLeft ? true : prev.isLeftSidebarCollapsed,
      };
    });
  },

  toggleRightPanelTab(tab: 'now_playing' | 'queue' | 'lyrics') {
    updateState((prev) => {
      if (prev.isRightPanelOpen && prev.rightPanelTab === tab) {
        return {
          isRightPanelOpen: false,
          isLyricsOpen: false,
        };
      }
      const shouldCollapseLeft = typeof window !== 'undefined' && window.innerWidth < 1280;
      return {
        rightPanelTab: tab,
        isRightPanelOpen: true,
        isLyricsOpen: tab === 'lyrics',
        isQueueDrawerOpen: false,
        isLeftSidebarCollapsed: shouldCollapseLeft ? true : prev.isLeftSidebarCollapsed,
      };
    });
  },

  toggleEqualizerModal(open?: boolean) {
    updateState((prev) => ({ isEqualizerModalOpen: open !== undefined ? open : !prev.isEqualizerModalOpen }));
  },

  toggleYouTubeImportModal(open?: boolean) {
    updateState((prev) => ({ isYouTubeImportModalOpen: open !== undefined ? open : !prev.isYouTubeImportModalOpen }));
  },

  openYouTubeImportModal() {
    updateState({ isYouTubeImportModalOpen: true });
  },

  closeYouTubeImportModal() {
    updateState({ isYouTubeImportModalOpen: false });
  },

  openAiTaskModal() {
    updateState({ isAiTaskModalOpen: true });
  },

  closeAiTaskModal() {
    updateState({ isAiTaskModalOpen: false });
  },

  setAiTask(task: Partial<AiTaskInfo> | null) {
    if (!task) {
      updateState({ aiTask: null });
      return;
    }
    const current = globalState.aiTask;
    const updated: AiTaskInfo = {
      id: task.id || current?.id || `task-${Date.now()}`,
      name: task.name || current?.name || 'AI Task',
      status: task.status || current?.status || 'running',
      progress: task.progress !== undefined ? task.progress : current?.progress || 0,
      associatedTrackTitle: task.associatedTrackTitle !== undefined ? task.associatedTrackTitle : current?.associatedTrackTitle,
      confidence: task.confidence !== undefined ? task.confidence : current?.confidence,
      isKeyExhaustion: task.isKeyExhaustion !== undefined ? task.isKeyExhaustion : current?.isKeyExhaustion,
      errorMessage: task.errorMessage !== undefined ? task.errorMessage : current?.errorMessage,
      details: task.details !== undefined ? task.details : current?.details,
      startedAt: task.startedAt || current?.startedAt || Date.now(),
      completedAt: task.completedAt || (task.status === 'completed' || task.status === 'failed' ? Date.now() : current?.completedAt),
    };

    updateState((prev) => {
      let nextHistory = prev.aiTaskHistory || [];
      if (updated.status === 'completed' || updated.status === 'failed') {
        const existingIdx = nextHistory.findIndex((h) => h.id === updated.id);
        if (existingIdx >= 0) {
          nextHistory = nextHistory.map((h, i) => (i === existingIdx ? updated : h));
        } else {
          nextHistory = [updated, ...nextHistory.slice(0, 19)];
        }
      }
      return {
        aiTask: updated,
        aiTaskHistory: nextHistory,
        isAiProcessing: updated.status === 'running',
        aiStatusMessage: updated.status === 'running' ? updated.name : '',
      };
    });
  },

  updateAiProgress(progress: number, confidence?: number) {
    updateState((prev) => {
      if (!prev.aiTask) return {};
      return {
        aiTask: {
          ...prev.aiTask,
          progress: Math.min(100, Math.max(0, progress)),
          confidence: confidence !== undefined ? confidence : prev.aiTask.confidence,
        },
      };
    });
  },

  clearAiTaskHistory() {
    updateState({ aiTaskHistory: [] });
  },

  openSongAssistant(track: Track) {
    updateState({
      isSongAssistantModalOpen: true,
      songAssistantTargetTrack: track,
    });
  },

  openSmartIdentifier(track: Track) {
    this.openSongAssistant(track);
  },

  closeSongAssistant() {
    updateState({
      isSongAssistantModalOpen: false,
      songAssistantTargetTrack: null,
    });
  },

  closeSmartIdentifier() {
    this.closeSongAssistant();
  },

  openMetadataEditor(track: Track) {
    updateState({
      isMetadataEditorModalOpen: true,
      metadataEditorTargetTrack: track,
    });
  },

  closeMetadataEditor() {
    updateState({
      isMetadataEditorModalOpen: false,
      metadataEditorTargetTrack: null,
    });
  },

  openAddToPlaylistModal(target: Track | string[] | { track?: Track | null; trackIds?: string[] }) {
    if (Array.isArray(target)) {
      updateState({
        isAddToPlaylistModalOpen: true,
        addToPlaylistTarget: { track: null, trackIds: target },
      });
    } else if (target && 'title' in target) {
      const trk = target as Track;
      updateState({
        isAddToPlaylistModalOpen: true,
        addToPlaylistTarget: { track: trk, trackIds: [trk.id] },
      });
    } else if (target && typeof target === 'object') {
      const obj = target as { track?: Track | null; trackIds?: string[] };
      const ids = obj.trackIds || (obj.track ? [obj.track.id] : []);
      updateState({
        isAddToPlaylistModalOpen: true,
        addToPlaylistTarget: { track: obj.track || null, trackIds: ids },
      });
    }
  },

  closeAddToPlaylistModal() {
    updateState({
      isAddToPlaylistModalOpen: false,
      addToPlaylistTarget: null,
    });
  },

  openRemoveFromPlaylistsModal(target: Track | string[] | { track?: Track | null; trackIds?: string[] }) {
    if (Array.isArray(target)) {
      updateState({
        isRemoveFromPlaylistsModalOpen: true,
        removeFromPlaylistsTarget: { track: null, trackIds: target },
      });
    } else if (target && 'title' in target) {
      const trk = target as Track;
      updateState({
        isRemoveFromPlaylistsModalOpen: true,
        removeFromPlaylistsTarget: { track: trk, trackIds: [trk.id] },
      });
    } else if (target && typeof target === 'object') {
      const obj = target as { track?: Track | null; trackIds?: string[] };
      const ids = obj.trackIds || (obj.track ? [obj.track.id] : []);
      updateState({
        isRemoveFromPlaylistsModalOpen: true,
        removeFromPlaylistsTarget: { track: obj.track || null, trackIds: ids },
      });
    }
  },

  closeRemoveFromPlaylistsModal() {
    updateState({
      isRemoveFromPlaylistsModalOpen: false,
      removeFromPlaylistsTarget: null,
    });
  },

  setLibraryViewState(partial: Partial<PlayerState['libraryViewState']>) {
    updateState((prev) => {
      const nextState = { ...prev.libraryViewState, ...partial };
      if ((partial.sortBy !== undefined || partial.sortDirection !== undefined) && typeof window !== 'undefined') {
        try {
          localStorage.setItem(
            LIBRARY_SORT_STORAGE_KEY,
            JSON.stringify({
              sortBy: nextState.sortBy,
              sortDirection: nextState.sortDirection,
            })
          );
        } catch {}
      }
      return { libraryViewState: nextState };
    });
  },

  setPlaylistViewSort(playlistId: string, sortBy: PlaylistSortField, sortDirection?: SortDirection) {
    const resolvedDir = sortDirection ?? getDefaultSortDirection(sortBy);
    updateState((prev) => {
      const nextMap = {
        ...prev.playlistViewSorts,
        [playlistId]: { sortBy, sortDirection: resolvedDir },
      };
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(PLAYLIST_SORTS_STORAGE_KEY, JSON.stringify(nextMap));
        } catch {}
      }
      return { playlistViewSorts: nextMap };
    });
  },

  setAiMagicViewState(partial: Partial<PlayerState['aiMagicViewState']>) {
    updateState((prev) => ({
      aiMagicViewState: { ...prev.aiMagicViewState, ...partial },
    }));
  },

  openArtist(artistName?: string) {
    updateState({
      activeTab: 'artists',
      selectedArtistName: artistName ? artistName.trim() : null,
    });
    if (typeof window !== 'undefined') {
      const scrollEl = document.getElementById('center-workspace-scroll');
      if (scrollEl) {
        scrollEl.scrollTop = 0;
      }
    }
  },

  clearSelectedArtist() {
    updateState({ selectedArtistName: null });
    if (typeof window !== 'undefined') {
      const scrollEl = document.getElementById('center-workspace-scroll');
      if (scrollEl) {
        scrollEl.scrollTop = 0;
      }
    }
  },

  setArtistViewState(partial: Partial<PlayerState['artistViewState']>) {
    updateState((prev) => ({
      artistViewState: { ...prev.artistViewState, ...partial },
    }));
  },

  openMediaInspector() {
    updateState({ isMediaInspectorOpen: true });
  },

  closeMediaInspector() {
    updateState({ isMediaInspectorOpen: false });
  },

  openOutputDeviceModal() {
    updateState({ isOutputDeviceModalOpen: true });
  },

  closeOutputDeviceModal() {
    updateState({ isOutputDeviceModalOpen: false });
  },

  navigateToSetting(
    tab: 'playback' | 'audio_engine' | 'appearance' | 'local_data' | 'system',
    settingId?: string
  ) {
    updateState({
      activeTab: 'settings',
      settingsNavigationTarget: { tab, settingId },
    });
  },

  clearSettingsNavigationTarget() {
    updateState({ settingsNavigationTarget: null });
  },

  updateState(partial: Partial<PlayerState> | ((prev: PlayerState) => Partial<PlayerState>)) {
    updateState(partial);
  },
};
