/*
 * Check media health for the project.
 * Exercise a focused behavior with assertions and local fixtures.
 * Invoked by an npm script or developer command.
 */

// Run: node scripts/test-media-health.cjs
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const track = { id: 'song', title: 'Song', artist: 'Artist', album: 'Album', format: 'm4a', filePath: '/music/Song.m4a', url: 'asset:old', duration: 120, localFolderId: 'folder', tagsDirty: true };
const state = { tracks: [track], queue: [track, track], history: [track], currentTrack: track, currentTime: 30, activeTab: 'library', localFolders: [{ id: 'folder', path: '/music' }] };
let probe, probeError, ffprobeError, ffprobeResult = { audioCodec: 'aac', duration: 120, audioStreams: 1, videoStreams: 1 }, conversionError, conversionCalls = 0, saved, queueSaved, native = true;
const bridge = {
  probeLocalFile: async () => { if (probeError) throw probeError; return probe; },
  diagnoseLocalFileWithFfprobe: async () => { if (ffprobeError) throw ffprobeError; return ffprobeResult; },
  repairLocalFileWithFfmpeg: async () => { conversionCalls++; if (conversionError) throw conversionError; return { sourcePath: track.filePath, outputPath: '/music/Song repaired.flac', warnings: ['Cover art omitted.'] }; },
};
const imports = {
  '@/lib/native/desktopBridge': { desktopBridge: bridge, isTauri: () => native },
  '@tauri-apps/api/core': { convertFileSrc: (path) => `asset:${path}` },
  '@/lib/storage/indexedDb': { audioStorage: { updateTrack: async (t) => { saved = t; }, saveQueueState: async (q) => { queueSaved = q; }, getCachedTrackAudioEntry: async () => ({ blob: new Blob([new Uint8Array(2000)], { type: 'audio/mp4' }) }) } },
  '@/lib/store/core': { globalState: state, updateState: (patch) => Object.assign(state, patch) },
  '@/lib/audio/tagParser': { parseLrcLyrics: () => [], extractAudioMetadata: () => ({}) },
  '@/lib/audio/playbackDiagnostics': { playbackDiagnostics: { log() {} } },
  '@/lib/utils/safeUri': { safeEncodeURIComponent: encodeURIComponent },
};
const file = path.join(__dirname, '../lib/audio/mediaInspector.ts');
const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const loaded = { exports: {} };
vm.runInNewContext(compiled, { module: loaded, exports: loaded.exports, require: (name) => imports[name] || {}, console, Blob, ArrayBuffer, Uint8Array, TextDecoder, DataView, window: {}, fetch: async () => ({ ok: false, text: async () => 'Unavailable' }) });
const { diagnoseTrackHealth, autoFixTrackAudio } = loaded.exports;
(async () => {
  probe = { exists: true, readable: true, fileSize: 5000, format: 'm4a', nativeDecodable: false, decodeError: 'unsupported stream', duration: 100 };
  let diagnosed = await diagnoseTrackHealth(track);
  assert.equal(diagnosed.health, 'unsupported'); assert.equal(diagnosed.codec, 'aac'); assert.equal(diagnosed.canNativeTranscode, true);
  probeError = new Error('unknown command probe_audio_file'); ffprobeError = 'ffprobe missing';
  diagnosed = await diagnoseTrackHealth(track);
  assert(diagnosed.technicalDetails.includes('unknown command probe_audio_file')); assert(diagnosed.technicalDetails.includes('ffprobe missing'));
  let repaired = await autoFixTrackAudio(track);
  assert.equal(repaired.outcome, 'unchanged'); assert.equal(conversionCalls, 0); assert.equal(diagnosed.nativeStatus, 'inspectionUnavailable'); assert.equal(diagnosed.canNativeTranscode, false);
  ffprobeError = undefined;
  diagnosed = await diagnoseTrackHealth(track);
  assert.equal(diagnosed.nativeStatus, 'inspectionUnavailable'); assert.equal(diagnosed.canNativeTranscode, false, 'FFprobe audio alone does not prove a native decoder limitation when the native tool failed');
  probeError = undefined;
  probe.nativeDecodable = true;
  const firstRepair = autoFixTrackAudio(track);
  const simultaneous = await autoFixTrackAudio(track, { nativeTranscode: true });
  assert.equal(simultaneous.outcome, 'unchanged'); assert(simultaneous.message.includes('already being processed')); assert.equal(conversionCalls, 0);
  await firstRepair;
  repaired = await autoFixTrackAudio(track);
  assert.equal(repaired.outcome, 'metadata_updated'); assert(repaired.message.includes('Audio bytes were not repaired')); assert.equal(conversionCalls, 0);
  const normalProbe = { ...probe, nativeDecodable: false };
  for (const [patch, status] of [
    [{ exists: false, readable: false }, 'missing'],
    [{ readable: false }, 'unreadable'],
    [{ payloadStatus: 'tagsOnly', fileSize: 104000 }, 'tagsOnly'],
    [{ payloadStatus: 'truncatedTag' }, 'truncatedTag'],
    [{ payloadStatus: 'empty', fileSize: 0 }, 'empty'],
  ]) {
    probe = { ...normalProbe, ...patch };
    diagnosed = await diagnoseTrackHealth(track);
    assert.equal(diagnosed.nativeStatus, status); assert.equal(diagnosed.canAutoFix, false); assert.equal(diagnosed.canNativeTranscode, false);
    repaired = await autoFixTrackAudio(track, { nativeTranscode: true });
    assert.equal(repaired.outcome, 'unchanged'); assert.equal(conversionCalls, 0);
  }
  probe = { ...normalProbe, fileSize: 500 };
  diagnosed = await diagnoseTrackHealth(track);
  assert.equal(diagnosed.nativeStatus, 'unsupported'); assert.equal(diagnosed.canNativeTranscode, true, 'small audio file must not be classified by size');
  ffprobeResult = { audioStreams: 0, audioCodec: '', videoStreams: 1 };
  diagnosed = await diagnoseTrackHealth(track);
  assert.equal(diagnosed.nativeStatus, 'noAudio'); assert.equal(diagnosed.canNativeTranscode, false);
  ffprobeError = 'FFprobe is not installed';
  diagnosed = await diagnoseTrackHealth(track);
  assert.equal(diagnosed.nativeStatus, 'inspectionUnavailable'); assert.equal(diagnosed.health, 'warning'); assert.equal(diagnosed.canNativeTranscode, false);
  ffprobeError = undefined;
  ffprobeResult = { audioStreams: 1, audioCodec: 'aac', duration: 120 };
  probe = { ...normalProbe, duration: 120 };

  repaired = await autoFixTrackAudio(track, { nativeTranscode: true });
  assert.equal(repaired.outcome, 'repaired'); assert.equal(conversionCalls, 1); assert.equal(repaired.repairedTrack.id, track.id);
  assert.equal(saved.format, 'flac'); assert.equal(saved.tagsDirty, true); assert.equal(saved.remotePath, 'Song repaired.flac');
  assert.equal(state.queue.length, 2); assert.equal(state.queue[0].filePath, saved.filePath); assert.equal(state.history[0].filePath, saved.filePath);
  assert.equal(state.currentTime, 30); assert.equal(queueSaved.currentTime, 30); assert.equal(repaired.warnings[0], 'Cover art omitted.');
  conversionError = 'FFmpeg is not installed';
  repaired = await autoFixTrackAudio(track, { nativeTranscode: true });
  assert.equal(repaired.outcome, 'failed'); assert(repaired.message.includes('FFmpeg is not installed'));
  repaired = await autoFixTrackAudio(track, { nativeTranscode: true, signal: { aborted: true } });
  assert.equal(repaired.outcome, 'unchanged'); assert.equal(conversionCalls, 2);
  native = false;
  repaired = await autoFixTrackAudio({ ...track, filePath: undefined });
  assert.equal(repaired.outcome, 'failed'); assert(repaired.message.includes('MIME relabelling cannot repair'));
  console.log('Media health checks passed (native diagnosis/errors, metadata vs conversion, state references, cancellation, honest browser failure).');
})().catch((error) => { console.error(error); process.exitCode = 1; });
