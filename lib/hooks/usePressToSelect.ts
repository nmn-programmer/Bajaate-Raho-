'use client';

/*
 * Provide use press to select logic for hooks.
 * Keep this hooks behavior reusable across the app.
 * Uses `lib/store/playerStore.ts`, `lib/store/core.ts`.
 */

import React, { useRef, useState, useCallback, useEffect } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { triggerHaptic } from '@/lib/store/core';

export interface UsePressToSelectOptions {
  scope: string;
  id: string;
  index: number;
  orderedIds?: readonly string[];
  disabled?: boolean;
  pressDelayMs?: number;
  moveThresholdPx?: number;
  onClickDefault?: (e: React.MouseEvent) => void;
  onLongPress?: () => void;
}

export function usePressToSelect({
  scope,
  id,
  index,
  orderedIds,
  disabled = false,
  pressDelayMs = 450,
  moveThresholdPx = 8,
  onClickDefault,
  onLongPress,
}: UsePressToSelectOptions) {
  const [selection, actions] = usePlayerStore((s) => s.selection);
  const [isPressing, setIsPressing] = useState(false);

  const timerRef = useRef<ReturnType<typeof setTimeout>>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef(false);

  const isSelectionActive = selection.scope === scope && selection.ids.length > 0;
  const isSelected = isSelectionActive && selection.ids.includes(id);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsPressing(false);
    startPosRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (disabled) return;
      // Only primary mouse button or touch
      if (e.button !== 0) return;

      longPressFiredRef.current = false;
      startPosRef.current = { x: e.clientX, y: e.clientY };
      setIsPressing(true);

      timerRef.current = setTimeout(() => {
        longPressFiredRef.current = true;
        setIsPressing(false);
        triggerHaptic(35);

        if (selection.scope === scope && selection.ids.length > 0) {
          actions.selectionToggle(scope, id, index);
        } else {
          actions.selectionEnter(scope, id, index);
        }

        if (onLongPress) {
          onLongPress();
        }
      }, pressDelayMs);
    },
    [disabled, pressDelayMs, selection.scope, selection.ids, scope, id, index, actions, onLongPress]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!startPosRef.current) return;
      const dx = e.clientX - startPosRef.current.x;
      const dy = e.clientY - startPosRef.current.y;
      const distSq = dx * dx + dy * dy;

      if (distSq > moveThresholdPx * moveThresholdPx) {
        clearTimer();
      }
    },
    [moveThresholdPx, clearTimer]
  );

  const handlePointerUp = useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  const handlePointerCancel = useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  const handleContextMenu = useCallback((_e?: React.MouseEvent) => {
    clearTimer();
  }, [clearTimer]);

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      // If long press triggered selection, discard standard click
      if (longPressFiredRef.current) {
        e.preventDefault();
        e.stopPropagation();
        longPressFiredRef.current = false;
        return;
      }

      // Keyboard modifiers
      const isRange = e.shiftKey;
      const isToggle = e.ctrlKey || e.metaKey;

      if (isRange && orderedIds) {
        e.preventDefault();
        actions.selectionRangeTo(scope, index, orderedIds);
        return;
      }

      if (isToggle) {
        e.preventDefault();
        actions.selectionToggle(scope, id, index);
        return;
      }

      // If in selection mode, regular click toggles selection
      if (isSelectionActive) {
        e.preventDefault();
        actions.selectionToggle(scope, id, index);
        return;
      }

      // Default click action (e.g. play track)
      if (onClickDefault) {
        onClickDefault(e);
      }
    },
    [orderedIds, isSelectionActive, actions, scope, index, id, onClickDefault]
  );

  return {
    isSelected,
    isSelectionActive,
    isPressing,
    bindProps: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
      onContextMenu: handleContextMenu,
      onClick: handleClick,
    },
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handleContextMenu,
    handleClick,
  };
}

export default usePressToSelect;
