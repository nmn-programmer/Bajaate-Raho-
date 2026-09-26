#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');

console.log('\n======================================================');
console.log(' [Bajaate Raho] Multi-Target Desktop Bundler');
console.log('======================================================\n');

// 1. Run Tauri build with configured targets (AppImage, Deb, NSIS)
try {
  console.log('[Desktop Build] Initiating Tauri release build...');
  execSync('npx tauri build', {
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
  } else {
    console.log('[Desktop Build] Generating CachyOS / Arch pacman package alongside AppImage & Deb...');
  }

  try {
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
console.log('   - appimage/ (.AppImage universal portable Linux binary)');
console.log('   - deb/      (.deb for Debian & Ubuntu)');
console.log('======================================================\n');
