/*
 * Check cover identity for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

import assert from 'node:assert/strict';
import { coverKeyFor } from '../lib/audio/coverIdentity';

async function main() {
  const sameAlbum = { album: 'Compilation', artist: 'Various artists' };
  const first = new Uint8Array([1, 2, 3, 4]);
  const second = new Uint8Array([4, 3, 2, 1]);
  assert.notEqual(await coverKeyFor(sameAlbum, first), await coverKeyFor(sameAlbum, second));
  assert.notEqual(await coverKeyFor(sameAlbum, new Blob([first])), await coverKeyFor(sameAlbum, new Blob([second])));
  assert.equal(await coverKeyFor(sameAlbum, first), await coverKeyFor({ album: 'Different label' }, first));
  assert.notEqual(await coverKeyFor({ album: 'संगीत' }), await coverKeyFor({ album: 'भजन' }));
  const prefix = 'data:image/jpeg;base64,' + 'A'.repeat(2048);
  assert.notEqual(await coverKeyFor({}, prefix + 'B'), await coverKeyFor({}, prefix + 'C'));
  assert.equal(await coverKeyFor({}, new Uint8Array([99, 1, 2, 3, 4, 99]).subarray(1, 5)), await coverKeyFor({}, first));
  console.log('Cover identity checks passed: full content, same-size blobs, Unicode labels, typed-array slices.');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
