# Import and playback maintenance (5.2.1)

## Boundaries and invariants

- `src-tauri/src/native_decoder.rs` owns file decoder construction for both health inspection and playback. Pass a `File` to Rodio's `TryFrom` implementation: it supplies the byte length and seeking capability. Rodio 0.20's generic wrapper reported seekability without a length, causing MP4 initialization to panic. Migration reference: https://github.com/RustAudio/rodio/blob/master/UPGRADE.md (0.20 to 0.21.1).
- Native scans run on blocking workers. Traversal errors fail the scan rather than silently presenting a partial directory as complete. Per-file metadata/playlist failures return warnings and leave valid audio discoverable. Playlist text is limited to 2 MiB and supports UTF-8 and BOM-marked UTF-16. Duplicate archives are excluded.
- `lib/native/localImportIdentity.ts` owns identity and reconciliation. IDs depend on paths, never directory iteration order. Native rescans preserve existing IDs for saved playlist/history references. Browser identity includes the persisted directory ID; equal folder names on different disks are not the same folder. Unsaved tags, favorites, play counts, and added dates survive rescans.
- `lib/playlists/importResolver.ts` is the shared resolver for folder and standalone playlist imports. Match exact paths first, then unique filenames; ambiguous or absent matches remain unresolved. Preserve playlist order and repeated entries. Never fill an unmatched playlist with arbitrary songs. Invalid JSON is an error, not a text playlist.
- `AudioStorageDB.saveLocalFolderImport` commits tracks, playlists, and folder configuration in one IndexedDB transaction. Publish UI changes only after commit. Blob persistence must reject quota/abort failures; retrying must retain permanent-file protection.
- `lib/audio/coverIdentity.ts` hashes complete supplied artwork instead of album labels, byte counts, or truncated prefixes. Legacy keys remain readable. Reconciliation invalidates stale cached-art keys when disk artwork changes; dirty user artwork is retained.
- `autoFixTrackAudio` guards concurrent repairs across panels. Metadata refresh and audio conversion are separate outcomes. Native conversion creates a new FLAC, retains originals, verifies the output codec, and attempts to preserve JPEG/PNG art and lyrics. Unsupported artwork or copy failures are reported. FFmpeg and FFprobe must be available on PATH. Conversion cannot reconstruct missing audio or guarantee recovery of damaged streams.
- Diagnostics UI guards stale scan results and reports individual failures. Browser codec capability labels describe the browser engine, not native playback support.

## Regression checks

```sh
npm run test:imports
npx tsc --noEmit --incremental false
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

`test:imports` covers path identity, legacy references, dirty edits, ambiguous playlists, Unicode artwork keys, storage quota/abort behavior, and native repair dispatch/concurrency. Rust fixtures cover AAC with trailing MP4 metadata and ALAC with fast-start metadata, including seeking and malformed-input rejection.

For optional real-file integration checks, set `BAJAATE_TEST_M4A` to an M4A with embedded artwork and `BAJAATE_TEST_OPUS` to an Opus file before running Rust tests. The M4A inspection is read-only; conversion tests copy inputs into temporary directories, verify originals remain identical, and remove their outputs afterward. Artwork cache entries may be created.

## Manual acceptance checks

Live preview/browser testing is left to the project owner. After restarting the updated desktop app:

1. Play and seek in a previously failing M4A; check its artwork.
2. Rescan the connected folder, then reconnect it. Existing songs, favorites, edited tags, and playlists should retain their identities.
3. Import an M3U/PLS containing nested paths, repeated entries, and an unmatched filename. Only matching songs should appear in order.
4. Try conversion from Playback Logs for a format needing conversion. Verify the new FLAC, original file, and reported result. Repeated clicks must not start parallel conversions.
5. Close/reopen the inspector during a scan; old results must not replace the new scan.

## Deliberate limits

Native decoding does not support every codec. The browser fallback depends on installed system codecs; explicit conversion is available for readable inputs supported by FFmpeg. Scans retain previously imported records when files disappear; they do not automatically delete user library entries. Existing non-empty imported playlists retain user edits rather than being overwritten from disk. Legacy non-UTF playlist encodings report an export-as-UTF warning. No claim is made that every unrelated feature has been audited.

## Folder sync and recovery in 5.2.2

Five seconds after the saved library loads, the app scans connected folders one at a time. The status strip below the header shows the active folder, files discovered, and completion or access problems. Browser startup scans use existing read permission. Manual rescan can request access when a drive is reconnected. Scans retain library references for missing files and stop a stale result from replacing concurrent edits. Imported M3U and PLS membership follows the source file while its last imported membership still matches the library. Local edits take precedence. Older playlists adopt a baseline when their saved membership agrees with disk.

The inspector distinguishes a missing path, denied access, a tags-only file, an incomplete ID3 tag, and an unsupported decoder. **Choose replacement audio** verifies the selected recording and keeps the library ID used by favorites and playlists. Source and replacement files are left on disk. FLAC conversion is offered when FFprobe finds an audio stream that the native decoder cannot open. A recording containing zero audio bytes requires another copy.

Desktop metadata writes currently support MP3 and FLAC, and verify staged audio payloads before replacing the file. Browser disk tagging supports MP3. Other containers can be imported and inspected; attempting unsupported in-place tagging reports a failure. The background scan does not write tags, convert audio, or archive duplicates.
