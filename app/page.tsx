'use client';

/*
 * Coordinate the main application workspace.
 * Own the app shell, global navigation, and top-level overlays.
 * Loads workspace screens and connects them to the shared player store.
 */

import React, { useEffect, useState, useRef } from 'react';
import dynamic from 'next/dynamic';
import { usePlayerStore } from '@/lib/store/playerStore';
import { BackgroundFolderScanStatus } from '@/components/BackgroundFolderScanStatus';
import { BackgroundTagTaskStatus } from '@/components/BackgroundTagTaskStatus';
import { Header } from '@/components/Header';
import { NavigationSidebar } from '@/components/NavigationSidebar';
import { RightContextPanel } from '@/components/RightContextPanel';
import { MiniPlayer } from '@/components/player/MiniPlayer';
import { MobileNavBar } from '@/components/MobileNavBar';
import { HomeView } from '@/components/workspace/HomeView';
import { WorkspaceViewTransition } from '@/components/workspace/WorkspaceViewTransition';
import { SiteBootTransition } from '@/components/transitions/SiteBootTransition';
import { KineticRefreshTrigger } from '@/components/transitions/KineticRefreshTrigger';
import { ResumeLeftOffBanner } from '@/components/ResumeLeftOffBanner';
import { DynamicAmbientGlow } from '@/components/ui/DynamicAmbientGlow';
import { UniversalContextMenu } from '@/components/ui/UniversalContextMenu';
import { CompactMiniDock } from '@/components/player/CompactMiniDock';
import { OLEDZenPlayer } from '@/components/player/OLEDZenPlayer';
import { useBackgroundPowerOptimizer } from '@/lib/hooks/useBackgroundPowerOptimizer';
import { useBackgroundCoverMigration } from '@/lib/audio/covers';
import { KEYBOARD_NAV_SHORTCUTS } from '@/lib/nav/tabs';
import { VIEW_LOADERS, warmAllViews } from '@/lib/nav/viewLoaders';
import {
  getResolvedKeymap,
  matchesShortcut,
  KEYMAP_UPDATED_EVENT,
} from '@/lib/shortcuts/keymap';

import { SkeletonBlock, SongRowSkeleton } from '@/components/ui/GranularSkeleton';

const ViewTransitionPlaceholder = () => (
  <div className="w-full min-h-[380px] space-y-4 p-4 sm:p-6 select-none opacity-60 transition-opacity duration-150">
    <div className="flex items-center justify-between pb-2 border-b border-slate-800/40">
      <SkeletonBlock className="h-6 w-40 rounded-lg" />
      <SkeletonBlock className="h-8 w-24 rounded-xl" />
    </div>
    <div className="space-y-2">
      <SongRowSkeleton />
      <SongRowSkeleton />
      <SongRowSkeleton />
    </div>
  </div>
);

// Dynamically split heavy workspace views using shared loader hooks (T13a.7)
const LibraryView = dynamic(VIEW_LOADERS.library, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const ArtistsView = dynamic(VIEW_LOADERS.artists, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const RemoteDrivesView = dynamic(VIEW_LOADERS.drives, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const AiMagicView = dynamic(VIEW_LOADERS.ai_magic, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const TaggingQueueView = dynamic(VIEW_LOADERS.tagging, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const EqualizerView = dynamic(VIEW_LOADERS.equalizer, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const ApiKeyManagerView = dynamic(VIEW_LOADERS.keys, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const PlaylistsView = dynamic(VIEW_LOADERS.playlists, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});
const SettingsView = dynamic(VIEW_LOADERS.settings, {
  loading: () => <ViewTransitionPlaceholder />,
  ssr: false,
});

// Dynamically split FullScreenPlayer and Modals (T5.4) to reduce initial JS payload
const FullScreenPlayer = dynamic(
  () => import('@/components/player/FullScreenPlayer').then((m) => m.FullScreenPlayer),
  { ssr: false }
);
const KeyboardShortcutsModal = dynamic(
  () => import('@/components/modals/KeyboardShortcutsModal').then((m) => m.KeyboardShortcutsModal),
  { ssr: false }
);
const EqualizerModal = dynamic(
  () => import('@/components/modals/EqualizerModal').then((m) => m.EqualizerModal),
  { ssr: false }
);
const CommandSearchModal = dynamic(
  () => import('@/components/modals/CommandSearchModal').then((m) => m.CommandSearchModal),
  { ssr: false }
);
const SmartSongAssistantModal = dynamic(
  () => import('@/components/modals/SmartSongAssistantModal').then((m) => m.SmartSongAssistantModal),
  { ssr: false }
);
const AddToPlaylistModal = dynamic(
  () => import('@/components/modals/AddToPlaylistModal').then((m) => m.AddToPlaylistModal),
  { ssr: false }
);
const RemoveFromPlaylistsModal = dynamic(
  () => import('@/components/modals/RemoveFromPlaylistsModal').then((m) => m.RemoveFromPlaylistsModal),
  { ssr: false }
);
const MediaHealthModal = dynamic(
  () => import('@/components/modals/MediaHealthModal').then((m) => m.MediaHealthModal),
  { ssr: false }
);
const AudioOutputModal = dynamic(
  () => import('@/components/modals/AudioOutputModal').then((m) => m.AudioOutputModal),
  { ssr: false }
);
const ManualMetadataModal = dynamic(
  () => import('@/components/modals/ManualMetadataModal').then((m) => m.ManualMetadataModal),
  { ssr: false }
);
const DuplicateManagerModal = dynamic(
  () => import('@/components/modals/DuplicateManagerModal').then((m) => m.DuplicateManagerModal),
  { ssr: false }
);

function useWorkspaceInitialization(activeTab: string) {
  useEffect(() => {
    const scrollEl = document.getElementById('center-workspace-scroll');
    if (scrollEl && scrollEl.scrollTop !== 0) {
      scrollEl.scrollTop = 0;
    }
  }, [activeTab]);
}

export default function HomePage() {
  const [
    {
      activeTab,
      currentTrack,
      isFullPlayerOpen,
      isBackgroundMode,
      isEqualizerModalOpen,
      isSongAssistantModalOpen,
      isAddToPlaylistModalOpen,
      isRemoveFromPlaylistsModalOpen,
      isMediaInspectorOpen,
      isOutputDeviceModalOpen,
      isMetadataEditorModalOpen,
    },
    actions,
  ] = usePlayerStore((s) => ({
    activeTab: s.activeTab,
    currentTrack: s.currentTrack,
    isFullPlayerOpen: s.isFullPlayerOpen,
    isBackgroundMode: s.isBackgroundMode,
    isEqualizerModalOpen: s.isEqualizerModalOpen,
    isSongAssistantModalOpen: s.isSongAssistantModalOpen,
    isAddToPlaylistModalOpen: s.isAddToPlaylistModalOpen,
    isRemoveFromPlaylistsModalOpen: s.isRemoveFromPlaylistsModalOpen,
    isMediaInspectorOpen: s.isMediaInspectorOpen,
    isOutputDeviceModalOpen: s.isOutputDeviceModalOpen,
    isMetadataEditorModalOpen: s.isMetadataEditorModalOpen,
  }));

  const currentTrackRef = useRef(currentTrack);
  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  useWorkspaceInitialization(activeTab);
  useBackgroundPowerOptimizer();
  useBackgroundCoverMigration();

  // Preserve center workspace scroll across OLED Background Mode unmounts
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isCommandSearchOpen, setIsCommandSearchOpen] = useState(false);
  const [isDuplicateManagerOpen, setIsDuplicateManagerOpen] = useState(false);

  const savedScrollTopRef = useRef(0);
  const wasBackgroundModeRef = useRef(false);

  useEffect(() => {
    if (isBackgroundMode) return;
    const scrollEl = document.getElementById('center-workspace-scroll');
    if (!scrollEl) return;
    const onScroll = () => {
      savedScrollTopRef.current = scrollEl.scrollTop;
    };
    scrollEl.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scrollEl.removeEventListener('scroll', onScroll);
    };
  }, [isBackgroundMode, activeTab]);

  useEffect(() => {
    if (isBackgroundMode && !wasBackgroundModeRef.current) {
      wasBackgroundModeRef.current = true;
      setIsCommandSearchOpen(false);
      setIsShortcutsOpen(false);
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    } else if (!isBackgroundMode && wasBackgroundModeRef.current) {
      wasBackgroundModeRef.current = false;
      requestAnimationFrame(() => {
        const scrollEl = document.getElementById('center-workspace-scroll');
        if (scrollEl && savedScrollTopRef.current > 0) {
          scrollEl.scrollTop = savedScrollTopRef.current;
        }
      });
    }
  }, [isBackgroundMode]);

  // Post-boot idle view bundle pre-warming for high-frequency workspace views
  useEffect(() => {
    const timer = setTimeout(() => {
      warmAllViews();
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  // Lazy-mount state keepers (mount on first request, remain mounted for exit animations)
  const [hasOpenedFullPlayer, setHasOpenedFullPlayer] = useState(false);
  const [hasOpenedEqualizerModal, setHasOpenedEqualizerModal] = useState(false);
  const [hasOpenedShortcuts, setHasOpenedShortcuts] = useState(false);
  const [hasOpenedSearch, setHasOpenedSearch] = useState(false);
  const [hasOpenedAssistant, setHasOpenedAssistant] = useState(false);
  const [hasOpenedAddToPlaylist, setHasOpenedAddToPlaylist] = useState(false);
  const [hasOpenedRemoveFromPlaylists, setHasOpenedRemoveFromPlaylists] = useState(false);
  const [hasOpenedMediaHealth, setHasOpenedMediaHealth] = useState(false);
  const [hasOpenedOutputModal, setHasOpenedOutputModal] = useState(false);
  const [hasOpenedMetadataEditor, setHasOpenedMetadataEditor] = useState(false);

  useEffect(() => {
    if (isFullPlayerOpen) setHasOpenedFullPlayer(true);
  }, [isFullPlayerOpen]);

  useEffect(() => {
    if (isEqualizerModalOpen) setHasOpenedEqualizerModal(true);
  }, [isEqualizerModalOpen]);

  useEffect(() => {
    if (isShortcutsOpen) setHasOpenedShortcuts(true);
  }, [isShortcutsOpen]);

  useEffect(() => {
    if (isCommandSearchOpen) setHasOpenedSearch(true);
  }, [isCommandSearchOpen]);

  useEffect(() => {
    if (isSongAssistantModalOpen) setHasOpenedAssistant(true);
  }, [isSongAssistantModalOpen]);

  useEffect(() => {
    if (isAddToPlaylistModalOpen) setHasOpenedAddToPlaylist(true);
  }, [isAddToPlaylistModalOpen]);

  useEffect(() => {
    if (isRemoveFromPlaylistsModalOpen) setHasOpenedRemoveFromPlaylists(true);
  }, [isRemoveFromPlaylistsModalOpen]);

  useEffect(() => {
    if (isMediaInspectorOpen) setHasOpenedMediaHealth(true);
  }, [isMediaInspectorOpen]);

  useEffect(() => {
    if (isOutputDeviceModalOpen) setHasOpenedOutputModal(true);
  }, [isOutputDeviceModalOpen]);

  useEffect(() => {
    if (isMetadataEditorModalOpen) setHasOpenedMetadataEditor(true);
  }, [isMetadataEditorModalOpen]);

  // Idle prefetching for modal chunks after initial paint
  useEffect(() => {
    const prefetchIdle = () => {
      import('@/components/player/FullScreenPlayer');
      import('@/components/modals/CommandSearchModal');
      import('@/components/modals/KeyboardShortcutsModal');
      import('@/components/modals/SmartSongAssistantModal');
      import('@/components/modals/AddToPlaylistModal');
      import('@/components/modals/RemoveFromPlaylistsModal');
      import('@/components/modals/MediaHealthModal');
      import('@/components/modals/AudioOutputModal');
      import('@/components/modals/ManualMetadataModal');
    };

    if (typeof window !== 'undefined') {
      if ('requestIdleCallback' in window) {
        (window as any).requestIdleCallback(prefetchIdle, { timeout: 3000 });
      } else {
        setTimeout(prefetchIdle, 2000);
      }
    }
  }, []);

  // One-time store initialization on client mount
  useEffect(() => {
    actions.initFromStorage();
  }, [actions]);

  // Prevent lingering focus boxes & Spacebar re-clicks on pointer-clicked controls while preserving Tab navigation
  useEffect(() => {
    const handlePointerClickCleanup = (e: MouseEvent) => {
      if (e.detail <= 0) return;
      const target = e.target as HTMLElement | null;
      const clickedControl = target?.closest?.(
        'button, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], [role="slider"], input[type="range"]'
      ) as HTMLElement | null;
      if (!clickedControl) return;

      requestAnimationFrame(() => {
        if (document.activeElement === clickedControl) {
          clickedControl.blur();
        }
      });
    };

    window.addEventListener('click', handlePointerClickCleanup, true);
    return () => {
      window.removeEventListener('click', handlePointerClickCleanup, true);
    };
  }, []);

  // Global keyboard shortcuts and search trigger (capture phase ensures instant response over any focused button)
  useEffect(() => {
    const handleOpenSearchEvent = () => {
      setIsCommandSearchOpen(true);
      setHasOpenedSearch(true);
    };
    const handleOpenShortcutsEvent = () => {
      setIsShortcutsOpen(true);
      setHasOpenedShortcuts(true);
    };
    const handleOpenDuplicateManagerEvent = () => {
      setIsDuplicateManagerOpen(true);
    };

    let resolvedMap = getResolvedKeymap();
    const syncKeymap = () => {
      resolvedMap = getResolvedKeymap();
    };

    window.addEventListener('open-command-search', handleOpenSearchEvent);
    window.addEventListener('open-keyboard-shortcuts', handleOpenShortcutsEvent);
    window.addEventListener('open-duplicate-manager', handleOpenDuplicateManagerEvent);
    window.addEventListener(KEYMAP_UPDATED_EVENT, syncKeymap);

    const isTextEditingTarget = (el: HTMLElement | null): boolean => {
      if (!el) return false;
      if (el.isContentEditable) return true;
      if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
      if (el.tagName === 'INPUT') {
        const inputType = ((el as HTMLInputElement).type || 'text').toLowerCase();
        return !['range', 'button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'color', 'image'].includes(
          inputType
        );
      }
      return Boolean(
        el.closest?.('[contenteditable="true"], textarea, select, [role="textbox"], [role="combobox"]')
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isBackgroundMode) {
        if (!e.repeat && (matchesShortcut(e, resolvedMap.toggle_background) || e.key === 'Escape')) {
          e.preventDefault();
          e.stopPropagation();
          actions.toggleBackgroundMode(false);
        } else if (!e.repeat && matchesShortcut(e, resolvedMap.play_pause)) {
          e.preventDefault();
          e.stopPropagation();
          actions.togglePlayPause();
        } else if (!e.repeat && matchesShortcut(e, resolvedMap.toggle_mute)) {
          e.preventDefault();
          e.stopPropagation();
          actions.toggleMute();
        }
        return;
      }

      if (!e.repeat && matchesShortcut(e, resolvedMap.command_search)) {
        e.preventDefault();
        e.stopPropagation();
        setIsCommandSearchOpen((prev) => {
          if (!prev) setHasOpenedSearch(true);
          return !prev;
        });
        return;
      }

      const targetEl = e.target as HTMLElement | null;
      const isTextTarget = isTextEditingTarget(targetEl);
      const isSliderControl = Boolean(targetEl?.closest?.('input[type="range"], [role="slider"]'));

      if (isTextTarget) {
        if (e.key === 'Escape' && !isShortcutsOpen && !isFullPlayerOpen) {
          targetEl?.blur();
          setIsCommandSearchOpen(false);
        }
        return;
      }

      if (isSliderControl && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        return;
      }

      if (!e.repeat && matchesShortcut(e, resolvedMap.open_equalizer)) {
        const hasBlockingModal =
          isCommandSearchOpen ||
          isShortcutsOpen ||
          isMetadataEditorModalOpen ||
          Boolean(
            document.querySelector(
              '[role="dialog"]:not([data-fullscreen-player="true"]), [aria-modal="true"]:not([data-fullscreen-player="true"]), dialog[open], [role="menu"], [role="listbox"]'
            )
          );

        if (!isEqualizerModalOpen && !hasBlockingModal) {
          e.preventDefault();
          e.stopPropagation();
          setHasOpenedEqualizerModal(true);
          actions.toggleEqualizerModal(true);
        }
        return;
      }

      const hasActiveModal =
        isCommandSearchOpen ||
        isShortcutsOpen ||
        isFullPlayerOpen ||
        isEqualizerModalOpen ||
        isMetadataEditorModalOpen ||
        Boolean(
          document.querySelector('[aria-modal="true"], dialog[open], [data-modal-open="true"], [role="listbox"]')
        );

      if (hasActiveModal) {
        if (e.key === 'Escape' && !isShortcutsOpen && !isFullPlayerOpen && !isMetadataEditorModalOpen) {
          targetEl?.blur();
          setIsCommandSearchOpen(false);
        }
        return;
      }

      if (!e.repeat && matchesShortcut(e, resolvedMap.open_shortcuts)) {
        e.preventDefault();
        e.stopPropagation();
        setIsShortcutsOpen((prev) => {
          if (!prev) setHasOpenedShortcuts(true);
          return !prev;
        });
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsShortcutsOpen(false);
        setIsCommandSearchOpen(false);
        actions.toggleFullPlayer(false);
        actions.toggleLyrics(false);
        actions.toggleBackgroundMode(false);
        return;
      }

      if (!e.repeat && matchesShortcut(e, resolvedMap.play_pause)) {
        e.preventDefault();
        e.stopPropagation();
        actions.togglePlayPause();
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.next_track)) {
        e.preventDefault();
        e.stopPropagation();
        actions.nextTrack();
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.prev_track)) {
        e.preventDefault();
        e.stopPropagation();
        actions.prevTrack();
      } else if (matchesShortcut(e, resolvedMap.seek_forward)) {
        e.preventDefault();
        e.stopPropagation();
        const state = usePlayerStore.getState();
        actions.seekTo(Math.min(state.duration || 0, (state.currentTime || 0) + 5));
      } else if (matchesShortcut(e, resolvedMap.seek_backward)) {
        e.preventDefault();
        e.stopPropagation();
        const state = usePlayerStore.getState();
        actions.seekTo(Math.max(0, (state.currentTime || 0) - 5));
      } else if (matchesShortcut(e, resolvedMap.volume_up)) {
        e.preventDefault();
        e.stopPropagation();
        const state = usePlayerStore.getState();
        actions.setVolume(Math.min(1, (state.volume ?? 1) + 0.05));
      } else if (matchesShortcut(e, resolvedMap.volume_down)) {
        e.preventDefault();
        e.stopPropagation();
        const state = usePlayerStore.getState();
        actions.setVolume(Math.max(0, (state.volume ?? 1) - 0.05));
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.toggle_mute)) {
        e.preventDefault();
        e.stopPropagation();
        actions.toggleMute();
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.toggle_fullscreen)) {
        e.preventDefault();
        e.stopPropagation();
        actions.toggleFullPlayer(!isFullPlayerOpen);
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.minimize_player)) {
        e.preventDefault();
        e.stopPropagation();
        actions.toggleFullPlayer(false);
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.toggle_pip)) {
        e.preventDefault();
        e.stopPropagation();
        actions.toggleCompactMode();
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.toggle_lyrics)) {
        e.preventDefault();
        e.stopPropagation();
        actions.toggleRightPanelTab('lyrics');
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.toggle_queue)) {
        e.preventDefault();
        e.stopPropagation();
        actions.toggleRightPanelTab('queue');
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.toggle_track_info)) {
        e.preventDefault();
        e.stopPropagation();
        actions.toggleRightPanelTab('now_playing');
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.toggle_karaoke)) {
        e.preventDefault();
        e.stopPropagation();
        const state = usePlayerStore.getState();
        actions.toggleKaraoke(!state.audioSettings.karaokeVocalSuppressor);
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.toggle_background)) {
        e.preventDefault();
        e.stopPropagation();
        actions.toggleBackgroundMode();
      } else if (
        !e.repeat &&
        (matchesShortcut(e, resolvedMap.toggle_left_sidebar) ||
          ((e.key === 'b' || e.key === 'B') && (e.metaKey || e.ctrlKey)))
      ) {
        e.preventDefault();
        e.stopPropagation();
        actions.toggleLeftSidebar();
      } else if (
        !e.repeat &&
        (matchesShortcut(e, resolvedMap.toggle_right_panel) ||
          ((e.key === 'r' || e.key === 'R') && (e.metaKey || e.ctrlKey) && e.shiftKey))
      ) {
        e.preventDefault();
        e.stopPropagation();
        actions.toggleRightPanel();
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.ai_enrich)) {
        e.preventDefault();
        e.stopPropagation();
        const cur = currentTrackRef.current;
        if (cur) actions.runAiFingerprint(cur);
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.edit_metadata)) {
        e.preventDefault();
        e.stopPropagation();
        const cur = currentTrackRef.current;
        if (cur) actions.openMetadataEditor(cur);
      } else if (!e.repeat && matchesShortcut(e, resolvedMap.download_offline)) {
        e.preventDefault();
        e.stopPropagation();
        const cur = currentTrackRef.current;
        if (cur) {
          import('@/lib/audio/tagParser')
            .then(({ downloadTrackWithCoverArt }) => downloadTrackWithCoverArt(cur))
            .catch(() => {});
        }
      } else if (!e.repeat) {
        const tabKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
        for (const numKey of tabKeys) {
          const shortcutId = `tab_${numKey}` as const;
          if (matchesShortcut(e, resolvedMap[shortcutId])) {
            const targetTab = KEYBOARD_NAV_SHORTCUTS[numKey];
            if (targetTab) {
              e.preventDefault();
              e.stopPropagation();
              actions.setActiveTab(targetTab);
            }
            break;
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('open-command-search', handleOpenSearchEvent);
      window.removeEventListener('open-keyboard-shortcuts', handleOpenShortcutsEvent);
      window.removeEventListener('open-duplicate-manager', handleOpenDuplicateManagerEvent);
      window.removeEventListener(KEYMAP_UPDATED_EVENT, syncKeymap);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [
    actions,
    isCommandSearchOpen,
    isShortcutsOpen,
    isFullPlayerOpen,
    isEqualizerModalOpen,
    isBackgroundMode,
    isMetadataEditorModalOpen,
  ]);

  useEffect(() => {
    if (activeTab === 'media_inspector') {
      actions.openMediaInspector();
      actions.setActiveTab('home');
    }
  }, [activeTab, actions]);

  const renderViewByKey = (key: string) => {
    switch (key) {
      case 'home':
        return <HomeView />;
      case 'library':
        return <LibraryView />;
      case 'artists':
        return <ArtistsView />;
      case 'playlists':
        return <PlaylistsView />;
      case 'ai_magic':
        return <AiMagicView />;
      case 'tagging':
        return <TaggingQueueView />;
      case 'drives':
        return <RemoteDrivesView />;
      case 'equalizer':
        return <EqualizerView />;
      case 'keys':
        return <ApiKeyManagerView />;
      case 'offline':
        return <HomeView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <HomeView />;
    }
  };

  const bottomStackHeightMobile = currentTrack
    ? 'calc(8.5rem + env(safe-area-inset-bottom, 0px))'
    : 'calc(4rem + env(safe-area-inset-bottom, 0px))';

  const bottomStackHeightDesktop = currentTrack ? '6rem' : '0px';

  // Background Mode ('Z'): unmount entire workspace DOM to minimize RAM & GPU footprint
  if (isBackgroundMode) {
    return <OLEDZenPlayer />;
  }

  return (
    <div
      id="app-shell"
      className="relative flex h-screen h-[100dvh] w-screen max-w-[100vw] flex-col overflow-hidden bg-slate-950 text-slate-100 selection:bg-orange-500 selection:text-white"
      style={
        {
          '--bottom-stack-mobile': bottomStackHeightMobile,
          '--bottom-stack-desktop': bottomStackHeightDesktop,
          '--bottom-stack': 'var(--bottom-stack-mobile)',
        } as React.CSSProperties
      }
    >
      {/* Skip to Main Content Accessibility Landmark */}
      <a href="#center-workspace-scroll" className="skip-to-content">
        Skip to main content
      </a>

      {/* Dynamic Ambient Lighting Glow */}
      <DynamicAmbientGlow />

      {/* Universal Desktop Context Menu */}
      <UniversalContextMenu />

      {/* Top App Header */}
      <Header />

      {/* Main Responsive 3-Pane Body */}
      <div
        className={`relative z-10 flex flex-1 min-h-0 overflow-hidden transition-[padding] duration-200 ${
          currentTrack
            ? 'pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))] md:pb-24'
            : 'pb-[calc(4rem+env(safe-area-inset-bottom,0px))] md:pb-0'
        }`}
      >
        {/* Left Pane */}
        <NavigationSidebar />

        {/* Center Workspace */}
        <main
          id="center-workspace-scroll"
          role="main"
          tabIndex={-1}
          className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden p-3 sm:p-5 lg:p-6 max-w-full scrollbar-spotify focus:outline-none"
        >
          <div className="w-full">
            <KineticRefreshTrigger />
            <WorkspaceViewTransition viewKey={activeTab} renderView={renderViewByKey} />
          </div>
        </main>

        {/* Right Pane */}
        <RightContextPanel />
      </div>

      {/* Shared Floating Bottom-Right Overlay Stack */}
      <div className="fixed bottom-24 sm:bottom-22 right-3 sm:right-6 z-40 flex flex-col items-end gap-3 pointer-events-none w-[calc(100vw-1.5rem)] sm:w-auto max-w-md">
        <BackgroundTagTaskStatus />
        <BackgroundFolderScanStatus />
        <ResumeLeftOffBanner />
      </div>

      {/* Persistent Mini-Player */}
      <MiniPlayer />

      {/* Mobile Bottom Navigation */}
      <MobileNavBar />

      {/* Full-Screen Player Canvas */}
      {hasOpenedFullPlayer && <FullScreenPlayer />}

      {/* Modals mounted on demand */}
      {hasOpenedShortcuts && (
        <KeyboardShortcutsModal
          isOpen={isShortcutsOpen}
          onClose={() => setIsShortcutsOpen(false)}
        />
      )}

      {hasOpenedEqualizerModal && (
        <EqualizerModal
          isOpen={isEqualizerModalOpen}
          onClose={() => actions.toggleEqualizerModal(false)}
        />
      )}

      {hasOpenedSearch && (
        <CommandSearchModal
          isOpen={isCommandSearchOpen}
          onClose={() => setIsCommandSearchOpen(false)}
        />
      )}

      {hasOpenedAssistant && <SmartSongAssistantModal />}
      {hasOpenedAddToPlaylist && <AddToPlaylistModal />}
      {hasOpenedRemoveFromPlaylists && <RemoveFromPlaylistsModal />}
      {hasOpenedMediaHealth && <MediaHealthModal />}
      {hasOpenedOutputModal && <AudioOutputModal />}
      {hasOpenedMetadataEditor && <ManualMetadataModal />}
      {isDuplicateManagerOpen && (
        <DuplicateManagerModal
          isOpen={isDuplicateManagerOpen}
          onClose={() => setIsDuplicateManagerOpen(false)}
        />
      )}

      {/* Desktop PiP Mini-Dock */}
      <CompactMiniDock />

      {/* Bootloader & Startup Sequence */}
      <SiteBootTransition />
    </div>
  );
}
