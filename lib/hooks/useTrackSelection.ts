'use client';

/*
 * Provide use track selection logic for hooks.
 * Keep this hooks behavior reusable across the app.
 * Uses `lib/store/playerStore.ts`.
 */

import { useMemo, useCallback } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';

export function useTrackSelection(scope: string, orderedIds: readonly string[]) {
  const [selection, actions] = usePlayerStore((s) => s.selection);

  const isInScope = selection.scope === scope;
  const ids = useMemo(() => (isInScope ? selection.ids : []), [isInScope, selection.ids]);
  const isSelecting = ids.length > 0;
  const count = ids.length;

  const idSet = useMemo(() => new Set(ids), [ids]);
  const isSelected = useCallback((id: string) => idSet.has(id), [idSet]);

  const toggle = useCallback(
    (id: string, index?: number, options?: { range?: boolean }) => {
      if (options?.range && index !== undefined) {
        actions.selectionRangeTo(scope, index, orderedIds);
      } else {
        actions.selectionToggle(scope, id, index);
      }
    },
    [actions, scope, orderedIds]
  );

  const enter = useCallback(
    (id: string, index: number) => {
      actions.selectionEnter(scope, id, index);
    },
    [actions, scope]
  );

  const selectAll = useCallback(() => {
    actions.selectionSelectAll(scope, orderedIds);
  }, [actions, scope, orderedIds]);

  const clear = useCallback(() => {
    actions.selectionClear();
  }, [actions]);

  const isAllSelected = orderedIds.length > 0 && count === orderedIds.length;

  return {
    isSelecting,
    count,
    ids,
    isSelected,
    toggle,
    enter,
    selectAll,
    clear,
    isAllSelected,
  };
}
