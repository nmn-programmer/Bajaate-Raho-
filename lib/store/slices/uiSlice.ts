import { Track, AiTaskInfo } from '@/types/audio';
import { audioStorage } from '@/lib/storage/indexedDb';
import { PlayerState } from '../types';
import { globalState, updateState, silentCatch, computeActiveLyricIndex } from '../core';

export const uiActions = {
  setActiveTab(tab: PlayerState['activeTab']) {
    updateState({ activeTab: tab, selectedArtist: null, previousTabForArtist: null });
    audioStorage.saveQueueState({
      queue: globalState.queue,
      currentTrackId: globalState.currentTrack?.id || null,
      currentTime: globalState.currentTime,
      activeTab: tab,
      savedAt: new Date().toISOString(),
    }).catch(silentCatch);
  },

  openArtist(artistName: string) {
    if (!artistName) return;
    updateState((prev) => ({
      selectedArtist: artistName,
      previousTabForArtist: prev.selectedArtist ? prev.previousTabForArtist : prev.activeTab,
    }));
  },

  closeArtist() {
    updateState((prev) => ({
      selectedArtist: null,
      activeTab: prev.previousTabForArtist || prev.activeTab || 'home',
      previousTabForArtist: null,
    }));
  },

  setSearchQuery(q: string) {
    updateState({ searchQuery: q });
  },

  toggleFullPlayer(open?: boolean) {
    updateState((prev) => {
      const nextOpen = open !== undefined ? open : !prev.isFullPlayerOpen;
      return {
        isFullPlayerOpen: nextOpen,
        activeLyricIndex: nextOpen
          ? computeActiveLyricIndex(prev.currentTrack, prev.currentTime)
          : prev.activeLyricIndex,
      };
    });
  },

  toggleLyrics(open?: boolean) {
    updateState((prev) => {
      const nextOpen = open !== undefined ? open : !prev.isLyricsOpen;
      if (nextOpen) {
        return {
          isLyricsOpen: true,
          isRightPanelOpen: true,
          rightPanelTab: 'lyrics',
          activeLyricIndex: computeActiveLyricIndex(prev.currentTrack, prev.currentTime),
        };
      }
      return { isLyricsOpen: false };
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
      const isLyrics = nextOpen && prev.rightPanelTab === 'lyrics';
      return {
        isRightPanelOpen: nextOpen,
        activeLyricIndex: isLyrics
          ? computeActiveLyricIndex(prev.currentTrack, prev.currentTime)
          : prev.activeLyricIndex,
      };
    });
  },

  setRightPanelTab(tab: 'now_playing' | 'queue' | 'lyrics') {
    const isLyrics = tab === 'lyrics';
    updateState((prev) => ({
      rightPanelTab: tab,
      isRightPanelOpen: true,
      isLyricsOpen: isLyrics,
      activeLyricIndex: isLyrics
        ? computeActiveLyricIndex(prev.currentTrack, prev.currentTime)
        : prev.activeLyricIndex,
    }));
  },

  toggleEqualizerModal(open?: boolean) {
    updateState((prev) => ({ isEqualizerModalOpen: open !== undefined ? open : !prev.isEqualizerModalOpen }));
  },

  toggleYouTubeImportModal(open?: boolean) {
    updateState((prev) => ({ isYouTubeImportModalOpen: open !== undefined ? open : !prev.isYouTubeImportModalOpen }));
  },

  toggleBrowseAllArtistsModal(open?: boolean) {
    updateState((prev) => ({ isBrowseAllArtistsOpen: open !== undefined ? open : !prev.isBrowseAllArtistsOpen }));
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
};
