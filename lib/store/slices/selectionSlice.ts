/*
 * Update shared state for selection actions.
 * Keep feature state changes in the central store instead of screen-local copies.
 * Connects to `lib/store/core.ts` and `lib/store/playerStore.ts`.
 */

import { globalState, updateState, triggerHaptic } from '../core';

export const selectionActions = {
  selectionEnter(scope: string, id: string, index: number) {
    triggerHaptic(30);
    updateState({
      selection: {
        scope,
        ids: [id],
        anchorIndex: index,
      },
    });
  },

  selectionToggle(scope: string, id: string, index?: number) {
    triggerHaptic(20);
    const cur = globalState.selection;
    if (cur.scope !== scope) {
      updateState({
        selection: {
          scope,
          ids: [id],
          anchorIndex: index !== undefined ? index : 0,
        },
      });
      return;
    }

    const exists = cur.ids.includes(id);
    const nextIds = exists ? cur.ids.filter((i) => i !== id) : [...cur.ids, id];
    updateState({
      selection: {
        scope: nextIds.length > 0 ? scope : null,
        ids: nextIds,
        anchorIndex: index !== undefined ? index : cur.anchorIndex,
      },
    });
  },

  selectionRangeTo(scope: string, index: number, orderedIds: readonly string[]) {
    const cur = globalState.selection;
    const anchor = cur.scope === scope && cur.anchorIndex !== null ? cur.anchorIndex : 0;
    const start = Math.min(anchor, index);
    const end = Math.max(anchor, index);
    const rangeIds = orderedIds.slice(start, end + 1);

    const existing = cur.scope === scope ? cur.ids : [];
    const merged = Array.from(new Set([...existing, ...rangeIds]));
    updateState({
      selection: {
        scope,
        ids: merged,
        anchorIndex: anchor,
      },
    });
  },

  selectionSelectAll(scope: string, ids: readonly string[]) {
    updateState({
      selection: {
        scope,
        ids: Array.from(ids),
        anchorIndex: 0,
      },
    });
  },

  selectionClear() {
    if (globalState.selection.ids.length > 0 || globalState.selection.scope !== null) {
      updateState({
        selection: {
          scope: null,
          ids: [],
          anchorIndex: null,
        },
      });
    }
  },
};

// Global escape key handler to clear active selection
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const activeModal = document.querySelector('[role="dialog"], dialog[open], [data-modal-open="true"]');
      if (!activeModal && globalState.selection && globalState.selection.ids.length > 0) {
        selectionActions.selectionClear();
      }
    }
  });
}
