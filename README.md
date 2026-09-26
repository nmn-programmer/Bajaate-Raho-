# 🎵 Bajaate Raho (v5.1.0 - Production Release)

> Ultra power-efficient, high-fidelity desktop & web music player, 10-band DSP equalizer, acoustic fingerprinting, and tagging studio built with Next.js, Tailwind CSS, and Tauri (Rust). Designed for zero-lag playback, minimal RAM footprint, and 100% feature parity across **Windows 10/11**, **CachyOS / Arch Linux**, and **Modern Browsers/PWA**.

---

## ⚡ Cross-Platform Capabilities

| Feature | Windows 10/11 | CachyOS / Arch Linux |
| :--- | :--- | :--- |
| **Audio Engine** | WASAPI Hardware Pipeline via `rodio` / `cpal` | PipeWire / PulseAudio / ALSA via `rodio` / `cpal` |
| **RAM Footprint Compaction** | Win32 `EmptyWorkingSet` memory trimming | glibc `malloc_trim(0)` heap compaction |
| **Local Folder Scanning** | Fast native scan with ID3v1/v2 & FLAC metadata | Case-preserving POSIX filesystem traversal |
| **File Manager Reveal** | Windows Explorer (`/select,<path>`) | Desktop file manager via `xdg-open` (Dolphin, Nautilus, Thunar) |
| **Rendering Backend** | Microsoft WebView2 | WebKitGTK 4.1 with Wayland & X11 compositing |
| **Equalizer & DSP** | 10-Band Studio Graphic EQ + Bass Boost | 10-Band Studio Graphic EQ + Bass Boost |
| **Lyrics & Visualizer** | Synced LRC lyrics + zero-overhead wave telemetry | Synced LRC lyrics + zero-overhead wave telemetry |

---

## 🪟 Windows Installation Guide

### Option 1: Double-Click Installer (`.exe`)
1. Download the installer: `Bajaate Raho_3.0.0_x64-setup.exe` from releases.
2. Double-click the installer and follow the prompt.
3. Launch **Bajaate Raho** from your Start Menu or Desktop shortcut.

### Option 2: Build from Source on Windows
**Prerequisites**:
- [Node.js](https://nodejs.org/) (v18 or newer)
- [Rust & Cargo](https://rustup.rs/)
- Microsoft Visual Studio C++ Build Tools
- WebView2 Runtime (pre-installed on Windows 10 & 11)

```powershell
# 1. Clone or navigate to the repository
cd bajaate-raho

# 2. Install JavaScript dependencies
npm install

# 3. Build the desktop app & NSIS installer
npm run tauri:build
```
The output installer will be located in:
`src-tauri/target/release/bundle/nsis/Bajaate Raho_3.0.0_x64-setup.exe`

---

## 🐧 CachyOS & Arch Linux Installation Guide

CachyOS is an Arch Linux distribution optimized for low-latency scheduling and modern CPU microarchitectures (`x86-64-v3`/`v4`). Bajaate Raho runs natively with PipeWire audio and zero overhead.

### Method A: Standalone `.AppImage` (Zero-Install, Easiest)
1. Download `Bajaate Raho_3.0.0_amd64.AppImage`.
2. Grant execution permission:
   ```bash
   chmod +x "Bajaate Raho_3.0.0_amd64.AppImage"
   ```
3. Run the application:
   ```bash
   ./"Bajaate Raho_3.0.0_amd64.AppImage"
   ```
*(Tip: You can integrate it into your app launcher using AppImageLauncher or by dropping it in `~/.local/bin/`)*.

---

### Method B: Native Arch / CachyOS Package (`PKGBUILD`)
Install natively as a system package managed by `pacman`:

1. Open a terminal in the project directory:
   ```bash
   cd packaging
   ```
2. Build and install the package with `makepkg`:
   ```bash
   makepkg -si
   ```
This automatically resolves dependencies, compiles the binary with your native CPU flags, installs the desktop entry to `/usr/share/applications/`, and places the executable in `/usr/bin/bajaate-raho`.

---

### Method C: Compile from Source on CachyOS / Arch

#### 1. Install System Dependencies:
```bash
sudo pacman -S --needed \
    base-devel \
    webkit2gtk-4.1 \
    libsoup3 \
    openssl \
    alsa-lib \
    pipewire-pulse \
    libayatana-appindicator \
    nodejs \
    npm \
    rustup
```

Ensure the Rust toolchain is active:
```bash
rustup default stable
```

#### 2. Build with CachyOS Native CPU Optimization:
Take full advantage of CachyOS's tuned CPU instructions (AVX2, AVX-512, BORE scheduler):
```bash
# Set CachyOS native CPU compilation flags
export RUSTFLAGS="-C target-cpu=native -C opt-level=3"

# Install dependencies
npm install

# Build static frontend and Tauri Linux bundle
npm run tauri:build
```

The compiled Linux artifacts will be in:
- **Standalone ELF Binary**: `src-tauri/target/release/bajaate-raho`
- **Portable AppImage**: `src-tauri/target/release/bundle/appimage/`
- **Debian Package (if needed)**: `src-tauri/target/release/bundle/deb/`

---

## 💻 Local Web Development (Preview Mode)

To run the application in browser development mode without compiling native desktop binaries:

1. Clone or open the repository:
   ```bash
   npm install
   ```
2. Start the development server:
   ```bash
   npm run dev
   ```
3. Open `http://localhost:3000` in your browser.

---

## 🔧 Environment Variables (Optional)

If using AI playlist generation, harmonic key auto-detection, or voiceover features:
1. Create a `.env.local` file in the root directory:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```
2. All audio playback, EQ controls, local tagging, and playlist management function 100% offline without requiring any API keys.

---

## 🛡️ Audio Performance & Troubleshooting

- **PipeWire / PulseAudio on CachyOS**: If audio does not output, verify your user is in the `audio` group or that `pipewire-pulse.service` is active (`systemctl --user status pipewire-pulse`).
- **Wayland Hardware Acceleration**: On CachyOS running Hyprland, Sway, or KDE Wayland, WebKitGTK compositing is automatically initialized. If you experience GPU flickering on proprietary drivers, launch with `WEBKIT_DISABLE_COMPOSITING_MODE=1 bajaate-raho`.
- **Windows SmartScreen**: When running a newly self-compiled NSIS `.exe` on Windows, click *More info* -> *Run anyway*.
