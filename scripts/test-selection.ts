/*
 * Check selection for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

import assert from 'node:assert/strict';
import { globalState } from '../lib/store/core';
import { selectionActions } from '../lib/store/slices/selectionSlice';

async function runSelectionTests() {
  console.log('Testing Selection System Pure Logic...');

  // 1. Initial State
  selectionActions.selectionClear();
  assert.equal(globalState.selection.scope, null);
  assert.deepEqual(globalState.selection.ids, []);
  assert.equal(globalState.selection.anchorIndex, null);

  // 2. selectionEnter
  selectionActions.selectionEnter('library', 'track-1', 0);
  assert.equal(globalState.selection.scope, 'library');
  assert.deepEqual(globalState.selection.ids, ['track-1']);
  assert.equal(globalState.selection.anchorIndex, 0);

  // 3. selectionToggle within same scope
  selectionActions.selectionToggle('library', 'track-2', 1);
  assert.equal(globalState.selection.scope, 'library');
  assert.deepEqual(globalState.selection.ids, ['track-1', 'track-2']);

  // Untoggle track-1
  selectionActions.selectionToggle('library', 'track-1', 0);
  assert.deepEqual(globalState.selection.ids, ['track-2']);

  // 4. Scope replacement when scope changes
  selectionActions.selectionToggle('playlist:pl-123', 'track-99', 4);
  assert.equal(globalState.selection.scope, 'playlist:pl-123');
  assert.deepEqual(globalState.selection.ids, ['track-99']);
  assert.equal(globalState.selection.anchorIndex, 4);

  // 5. selectionRangeTo
  const orderedIds = ['t-0', 't-1', 't-2', 't-3', 't-4', 't-5'];
  selectionActions.selectionEnter('library', 't-1', 1);
  assert.equal(globalState.selection.anchorIndex, 1);

  // Range from index 1 to 4
  selectionActions.selectionRangeTo('library', 4, orderedIds);
  assert.equal(globalState.selection.scope, 'library');
  assert.deepEqual(globalState.selection.ids, ['t-1', 't-2', 't-3', 't-4']);
  assert.equal(globalState.selection.anchorIndex, 1); // Anchor preserved

  // Range backward from 1 to 0
  selectionActions.selectionRangeTo('library', 0, orderedIds);
  assert.ok((globalState.selection.ids as string[]).includes('t-0'));
  assert.ok((globalState.selection.ids as string[]).includes('t-1'));

  // 6. selectionSelectAll
  selectionActions.selectionSelectAll('library', orderedIds);
  assert.equal(globalState.selection.ids.length, 6);
  assert.deepEqual(globalState.selection.ids, orderedIds);

  // 7. selectionClear
  selectionActions.selectionClear();
  assert.equal(globalState.selection.scope, null);
  assert.deepEqual(globalState.selection.ids, []);
  assert.equal(globalState.selection.anchorIndex, null);

  console.log('✓ All selection logic tests passed successfully!');
}

runSelectionTests().catch((err) => {
  console.error('Selection test failed:', err);
  process.exit(1);
});
