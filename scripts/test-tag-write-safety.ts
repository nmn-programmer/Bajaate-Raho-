/*
 * Check tag write safety for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

import assert from 'node:assert/strict';
import { writeId3v2TagsToAudio } from '../lib/audio/tagParser';

const audio = Uint8Array.from([0xff, 0xfb, 0x90, 0x00, 0x12, 0x34, 0x56, 0x78]);
const buffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
const tagged = new Uint8Array(writeId3v2TagsToAudio(buffer(audio), { title: 'Test' }));
assert.deepEqual(tagged.slice(-audio.length), audio, 'audio bytes remain unchanged');
const taggedAgain = new Uint8Array(writeId3v2TagsToAudio(buffer(tagged), { title: 'Updated' }));
assert.deepEqual(taggedAgain.slice(-audio.length), audio, 'rewriting preserves payload');
const broken = Uint8Array.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 100, ...audio]);
assert.throws(() => writeId3v2TagsToAudio(buffer(broken), { title: 'No' }), /audio|MP3|ID3/i);
const consumed = Uint8Array.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 8, ...audio]);
assert.throws(() => writeId3v2TagsToAudio(buffer(consumed), { title: 'No' }), /audio|MP3|ID3/i);
assert.throws(() => writeId3v2TagsToAudio(buffer(Uint8Array.from([102, 76, 97, 67, 0, 0, 0, 0])), { title: 'No' }), /MP3/i);
console.log('Tag writer safety tests passed');
