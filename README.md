# Bajaate Raho

A music player built with Next.js and Tauri. The web app runs in a browser; the desktop app adds native folder scanning, file tagging, and local audio playback.

## Development

Use Node.js 20 or 22, npm, and a current stable Rust toolchain. Run `npm ci`, then `npm run dev` for the web app or `npm run tauri:dev` for the desktop app. On Linux, Tauri also needs GTK 3, WebKitGTK 4.1, libsoup 3, OpenSSL, ALSA and their development packages.

On Fedora, install the build prerequisites with:

```sh
sudo dnf install nodejs npm cargo rust gcc gcc-c++ pkgconf-pkg-config \
  gtk3-devel webkit2gtk4.1-devel libsoup3-devel openssl-devel \
  librsvg2-devel alsa-lib-devel rpm-build patchelf
```

Run `npm run tauri:build` for the platform-default package; on Fedora it creates an RPM under `src-tauri/target/release/bundle/rpm/`. `npm run tauri:build:fedora` explicitly selects RPM on any Linux host. Install a generated RPM with `sudo dnf install ./src-tauri/target/release/bundle/rpm/<package>.rpm`. For Debian and AppImage builds, use `npm run tauri:build:deb` or `npm run tauri:build:appimage` on a compatible build host.

## Checks

Run `npx tsc --noEmit`, `npm run lint`, and `npm run build:tauri` for frontend changes. Relevant focused checks include `npx tsx scripts/test-folder-playlist.ts`, `npx tsx scripts/test-scanned-playlists.mjs`, `npx tsx scripts/test-dedup-actions.ts`, `npx tsx scripts/test-selection.ts`, and `node scripts/test-device-save.cjs`. Run `cargo test --manifest-path src-tauri/Cargo.toml` for native changes. Some media operations need manual testing with disposable copies of audio files, including a read-only folder and a file with existing artwork and lyrics.

## Code map

- `app/` contains Next.js routes and the main app shell. The desktop static export temporarily moves `app/api` out of the build; the build script restores it afterward. If a build is forcibly interrupted, check `api_routes_backup` before retrying.
- `components/workspace/` contains library and identification views; `components/settings/` contains settings and duplicate management.
- `lib/native/desktopBridge.ts` connects folder selection, scanning, and Tauri commands to the UI. Browser folder access depends on File System Access API support and the user's permission.
- `lib/audio/deviceSyncEngine.ts` coordinates file write-back and export. `lib/store/slices/` maintains library and dirty-tag state.
- `src-tauri/src/main.rs` implements native scanning, tag writing, audio playback, and file operations. `src-tauri/capabilities/` defines Tauri plugin permissions.
- `docs/ARCHITECTURE.md` contains broader architecture conventions.

Never test file-writing features against the only copy of a music library. Keep existing library data and uncommitted changes intact when developing, and report a failed disk write as unsaved. Native and browser capabilities differ; check the relevant implementation before promising support for a file format.

## Media diagnostics and repair

The media inspector keeps playback logs inside the dialog and reports metadata refreshes separately from audio conversion. Native files that Rodio cannot decode can be explicitly converted to a new sibling FLAC with FFmpeg; the source is retained. `ffmpeg` and `ffprobe` must be on PATH. Conversion uses the first audio stream and attempts to preserve JPEG/PNG artwork and lyrics; it can require additional disk space. Unsupported artwork and metadata-copy failures are reported. Sidecar files remain at the original path. Missing tools, invalid files and timeouts are reported per track; batch cancellation stops before the next conversion.

`node scripts/test-media-health.cjs` checks repair outcomes and library reference updates. Native tests include process timeouts; optional real-file tests use `BAJAATE_TEST_M4A` and `BAJAATE_TEST_OPUS` and only convert temporary copies. Artwork assets under the application’s hidden Unix cache directory require explicit asset scope entries in `src-tauri/tauri.conf.json`.

Offline Vault is no longer a navigation destination or file action. Existing stored audio blobs remain available for browser imports and recovery.

## Import reliability (5.2.1)

See [the import and playback maintenance guide](docs/IMPORT_RELIABILITY.md) for identity rules, atomic storage, decoder configuration, regression checks, and manual acceptance steps. Run `npm run test:imports` for the focused import, artwork, playlist, storage, and repair suite.
