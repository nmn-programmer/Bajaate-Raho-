#!/usr/bin/env node
/*
 * Build and package the Tauri desktop app for this host.
 * Select the platform bundle and run the native release build.
 * Calls the Tauri CLI and the static frontend staging helper.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');

console.log('\n======================================================');
console.log(' [Bajaate Raho] Multi-Target Desktop Bundler');
console.log('======================================================\n');

// Select the native Fedora package without changing the defaults on other platforms.
let isFedora = false;
if (process.platform === 'linux') {
  try {
    const osRelease = fs.readFileSync('/etc/os-release', 'utf8');
    isFedora = /^ID=fedora$/m.test(osRelease) || /^ID_LIKE=.*\bfedora\b/m.test(osRelease);
  } catch { /* Keep Tauri's platform defaults. */ }
}

// 1. Run Tauri build with distribution-appropriate targets.
try {
  console.log('[Desktop Build] Initiating Tauri release build...');
  execSync(isFedora ? 'npx tauri build --bundles rpm' : 'npx tauri build', {
    cwd: rootDir,
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
    },
  });
} catch (err) {
  console.error('[Desktop Build] Tauri build failed:', err.message);
  process.exit(1);
}

// 2. If on Linux, check if we should also produce the CachyOS/Arch native .pkg.tar.zst package
if (process.platform === 'linux') {
  const isCachyOrArch =
    fs.existsSync('/etc/cachyos-release') ||
    fs.existsSync('/etc/arch-release') ||
    (() => {
      try {
        const osRelease = fs.readFileSync('/etc/os-release', 'utf-8');
        return /cachyos|arch|manjaro|endeavouros/i.test(osRelease);
      } catch {
        return false;
      }
    })();

  console.log('\n[Desktop Build] Linux build detected.');
  if (isCachyOrArch) {
    console.log('[Desktop Build] CachyOS / Arch Linux environment detected!');
  }

  if (isCachyOrArch) try {
    execSync('node scripts/build-cachyos-package.js', {
      cwd: rootDir,
      stdio: 'inherit',
      shell: true,
    });
  } catch (err) {
    console.warn('[Desktop Build] CachyOS packager notice:', err.message);
  }
}

console.log('\n======================================================');
console.log(' [Desktop Build] Multi-Target Packaging Finished!');
console.log(' Check `src-tauri/target/release/bundle/` for:');
console.log('   - cachyos/  (.pkg.tar.zst for CachyOS & Arch pacman)');
console.log('   - rpm/      (.rpm for Fedora and other RPM distributions)');
console.log('   - appimage/ (.AppImage, when explicitly requested)');
console.log('   - deb/      (.deb for Debian & Ubuntu)');
console.log('======================================================\n');
