# Bajaate Raho!

Bajaate Raho is an open-source music player and library built with Next.js 15, React 19, Tailwind CSS 4, and Tauri 2. It runs in modern desktop and mobile browsers, and as a native desktop app with local file access and Rust audio support.

---

## Highlights

- **Dual Playback Architecture**: Hardware-accelerated native audio output via Rust (`rodio`) on desktop, paired with a Web Audio API engine in browser environments. Seamless fallback handles corrupt audio frames and stream interruptions without stopping playback.
- **Dynamic Device Routing**: Mid-song audio device selection for Bluetooth headphones and external DACs, with an automatic pause safeguard when an active output device disconnects.
- **Real-Time DSP & Equalizer**: 10-band graphic equalizer with customizable gain curves, bass boost processing, center-channel vocal suppression for karaoke mode, and persistent presets.
- **Multi-Source Library**: Direct playback from local device folders, remote storage drives (WebDAV, Amazon S3, HTTP endpoints), and synchronized playlist imports (`.m3u`, `.m3u8`, `.pls`, `.json`).
- **Non-Destructive Library Sorting**: 16 customizable sorting criteria across tracks and playlists (Title, Artist, Album, Release Year, Track Number, Date Added, Play Count, Duration, BPM, Energy, Musical Key, Audio Format, and Favorites).
- **Customizable Keybind Studio**: Centralized shortcut manager with interactive key recording, conflict resolution, and global command palette integration (`Cmd+K` / `Ctrl+K`).
- **Synchronized Lyrics**: Precision LRC timestamp rendering, interactive line-by-line sync mode, and single-click text copying.
- **Low Resource Mode**: Dedicated efficiency preset that disables canvas visualizers, ambient glows, and heavy compositing to maximize battery life on portable devices.

## Screenshots

- Desktop library: screenshot placeholder; add a current application screenshot here.
- Mobile layout: screenshot placeholder; add a current narrow-screen screenshot here.

---

## Project Structure

```text
├── app/                  # Next.js App Router (pages, layouts, and server routes)
│   ├── api/              # Server-side proxy and transcode endpoints
│   ├── layout.tsx        # Application root layout, metadata, and service worker init
│   └── page.tsx          # Main workspace coordinator and keyboard listener
├── components/           # Modular UI and domain components
│   ├── ai/               # AI playlist generators and model selector modal
│   ├── artists/          # Artist discography and tracks view components
│   ├── lyrics/           # Synced lyrics display and timing editor
│   ├── modals/           # Dialog flows (Keybinds, Audio Output, Playlist management)
│   ├── player/           # MiniPlayer bar and FullScreenPlayer stage
│   ├── queue/            # Interactive queue drawer with drag reordering
│   ├── search/           # Spotlight command search palette
│   ├── settings/         # Tabbed configuration panels
│   ├── ui/               # Reusable design system primitives
│   └── workspace/        # Primary views (Home, Library, Artists, Playlists, Equalizer)
├── docs/                 # Architectural and technical documentation
│   ├── ARCHITECTURE.md   # System overview and component lifecycle
│   ├── IMPORT_RELIABILITY.md # Audio import validation and storage integrity
│   └── DESIGN_SYSTEM.md  # Design tokens and UI guidelines
├── e2e/                  # Playwright browser flows
├── hooks/                # Shared React hooks
├── lib/                  # Core application logic and utilities
│   ├── audio/            # Web Audio engine, DSP nodes, and visualizers
│   ├── native/           # Tauri IPC bridge and platform integration
│   ├── playlists/        # Playlist format parsers and folder sync logic
│   ├── shortcuts/        # Keymap definitions and key combination matchers
│   ├── storage/          # IndexedDB persistence layer and atomic transactions
│   └── store/            # Unified state management slices
├── packaging/            # Desktop packaging configurations (PKGBUILD, .desktop)
├── public/               # Static assets, Web App Manifest, and Service Worker
├── scripts/              # Automated verification, testing, and packaging scripts
├── src-tauri/            # Tauri native Rust backend (audio engine, tray, native dialogs)
└── types/                # TypeScript interface declarations
```

---

## Getting Started

### Prerequisites

- **Node.js**: Version 20.x or 22.x LTS
- **Package Manager**: `npm`
- **Rust Toolchain** *(Desktop build only)*: Stable `cargo` and `rustc`

### Quick Start (Web App)

1. Clone the repository:
   ```bash
   git clone https://github.com/nmn-programmer/Bajaate-Raho-.git
   cd Bajaate-Raho-
   ```

2. Install the locked dependencies:
   ```bash
   npm ci
   ```

3. Launch the development server:
   ```bash
   npm run dev
   ```

4. Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Desktop Application (Tauri)

The checked-in Tauri bundle targets currently produce Windows NSIS and Linux AppImage/DEB packages. The build runs on the current host; each operating system needs its own native build environment. See [AGENTS.md](AGENTS.md) for the complete platform and recovery notes.

### Linux System Prerequisites

On Linux distributions, install the required development libraries:

**Fedora / RHEL:**
```bash
sudo dnf install nodejs npm cargo rust gcc gcc-c++ pkgconf-pkg-config \
  gtk3-devel webkit2gtk4.1-devel libsoup3-devel openssl-devel \
  librsvg2-devel alsa-lib-devel rpm-build patchelf
```

**Debian / Ubuntu:**
```bash
sudo apt-get install libgtk-3-dev libwebkit2gtk-4.1-dev libappindicator3-dev \
  librsvg2-dev patchelf libasound2-dev libssl-dev
```

**Arch Linux / CachyOS:**
```bash
sudo pacman -S webkit2gtk-4.1 gtk3 alsa-lib openssl
```

### Running Desktop in Development

```bash
npm run tauri:dev
```

### Packaging Desktop Releases

```bash
# Platform default package
npm run tauri:build

# Specific distribution formats
npm run tauri:build:fedora    # Generates RPM bundle
npm run tauri:build:deb       # Generates Debian package
npm run tauri:build:appimage  # Generates AppImage executable
npm run tauri:build:cachyos   # Generates Arch / CachyOS package
```

Generated packages are placed under `src-tauri/target/release/bundle/`.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `←` / `→` | Seek backward / forward 5 seconds |
| `Mod + ←` / `Mod + →` | Previous / Next track |
| `↑` / `↓` | Increase / Decrease volume by 5% |
| `M` | Toggle mute |
| `Q` | Open / Close Queue drawer |
| `L` | Toggle Lyrics panel |
| `T` | Toggle Track information tab |
| `K` | Toggle Karaoke vocal suppression |
| `F` | Toggle Full-Screen player view |
| `Mod + K` | Open Spotlight search palette |
| `?` | Open Keyboard Shortcuts Studio |
| `1` – `9` | Navigate core tabs |
| `Z` | Toggle Low Resource / OLED background mode |

*(Note: `Mod` corresponds to `Cmd` on macOS and `Ctrl` on Windows and Linux.)*

---

## Quality & Test Automation

The repository includes a comprehensive verification suite:

```bash
# Run complete verification (TypeScript, Lint, Design checks, Tests, and Build)
npm run verify

# Check production and development dependencies for known advisories
npm audit

# Focused test suites
npx tsc --noEmit           # Type checking
npm run lint              # ESLint checks
npm run check:design      # Design tokens and style rule validation
npm run test:imports      # Audio storage, atomic transactions, and playlist parsing
npm run test:ai           # AI core models and prompt generation verification
npm run test:media-controls  # Headphone, speaker, and OS play/pause action routing
npx playwright install chromium
npm run test:e2e          # Browser playback, metadata, and queue flows
```

`npm run verify` runs type checking, lint, design checks, AI and media-control tests, and the web build. Run `npm run test:imports` and `npm run test:e2e` separately for storage and browser-flow coverage.

---

## Environment Variables

Copy `.env.example` to `.env.local` when you need the optional playlist evaluation or to configure the server-side LAN sync route:

```env
# Optional key used only by the playlist evaluation script (not required to run the app)
GEMINI_API_KEY=

# Set to true only when the hosted Next.js sync route should access private LAN hosts
ALLOW_LAN_DRIVES=false
```

The web app's AI features use keys entered by the user in Settings and send them with requests to the same-origin Next.js API route that handles the task. The project does not provide a server-held Gemini key. Server API routes are available when running the Next.js server. Tauri uses a static frontend export, so server API routes are intentionally omitted from desktop bundles; desktop integrations must use the native bridge or direct client flows.

---

## License

This project is licensed under the [MIT License](LICENSE).
