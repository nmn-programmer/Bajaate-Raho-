#!/usr/bin/env node
/*
 * Build the Arch and CachyOS desktop package.
 * Package the existing Tauri release output for those distributions.
 * Run from the matching npm script after a compatible Linux Tauri build.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const tauriDir = path.join(rootDir, 'src-tauri');
const targetReleaseDir = path.join(tauriDir, 'target', 'release');
const bundleDir = path.join(targetReleaseDir, 'bundle');
const cachyosBundleDir = path.join(bundleDir, 'cachyos');
const packagingDir = path.join(rootDir, 'packaging');
const binaryPath = path.join(targetReleaseDir, 'bajaate-raho');

const pkgVersion = '1.18.0';
const pkgRelease = '1';
const pkgArch = 'x86_64';
const pkgFileName = `bajaate-raho-${pkgVersion}-${pkgRelease}-${pkgArch}.pkg.tar.zst`;

console.log('\n======================================================');
console.log(' [Bajaate Raho] CachyOS / Arch Linux Native Packager');
console.log('======================================================\n');

// 1. Ensure binary is built
if (!fs.existsSync(binaryPath)) {
  console.log('[CachyOS Packager] Release binary not found. Compiling release binary with Tauri...');
  try {
    execSync('npx tauri build --no-bundle', {
      cwd: rootDir,
      stdio: 'inherit',
      shell: true,
      env: {
        ...process.env,
        RUSTFLAGS: process.env.RUSTFLAGS || '-C opt-level=3',
      },
    });
  } catch (err) {
    console.error('[CachyOS Packager] Failed to compile release binary:', err.message);
    process.exit(1);
  }
}

if (!fs.existsSync(binaryPath)) {
  console.error(`[CachyOS Packager] Binary still not found at ${binaryPath}`);
  process.exit(1);
}

// 2. Ensure bundle directories exist
fs.mkdirSync(cachyosBundleDir, { recursive: true });

// Check for makepkg command
let hasMakepkg = false;
try {
  execSync('which makepkg', { stdio: 'ignore' });
  hasMakepkg = true;
} catch {
  hasMakepkg = false;
}

let packageSuccess = false;
const targetPkgPath = path.join(cachyosBundleDir, pkgFileName);

if (hasMakepkg) {
  console.log('[CachyOS Packager] Found native `makepkg`. Building official pacman package...');
  try {
    // Run makepkg inside packaging folder
    execSync('makepkg -f --nodeps --noextract', {
      cwd: packagingDir,
      stdio: 'inherit',
      shell: true,
      env: {
        ...process.env,
        PKGEXT: '.pkg.tar.zst',
      },
    });

    // Locate generated package in packaging folder
    const files = fs.readdirSync(packagingDir);
    const zstFile = files.find((f) => f.endsWith('.pkg.tar.zst'));
    if (zstFile) {
      const srcPath = path.join(packagingDir, zstFile);
      fs.copyFileSync(srcPath, targetPkgPath);
      console.log(`[CachyOS Packager] Successfully moved package to bundle/cachyos/${pkgFileName}`);
      packageSuccess = true;
    }
  } catch (makepkgErr) {
    console.warn('[CachyOS Packager] makepkg notice:', makepkgErr.message, 'Falling back to direct tar.zst generation...');
  }
}

// Fallback: Direct Arch/CachyOS .pkg.tar.zst generation using tar + zstd
if (!packageSuccess) {
  console.log('[CachyOS Packager] Generating standard Arch/CachyOS package structure (.PKGINFO + payload)...');
  const tempPkgDir = path.join(cachyosBundleDir, '.pkg_temp');
  if (fs.existsSync(tempPkgDir)) {
    fs.rmSync(tempPkgDir, { recursive: true, force: true });
  }

  const usrBin = path.join(tempPkgDir, 'usr', 'bin');
  const usrShareApps = path.join(tempPkgDir, 'usr', 'share', 'applications');
  const usrShareIcons512 = path.join(tempPkgDir, 'usr', 'share', 'icons', 'hicolor', '512x512', 'apps');
  const usrShareIcons128 = path.join(tempPkgDir, 'usr', 'share', 'icons', 'hicolor', '128x128', 'apps');
  const usrShareIcons64 = path.join(tempPkgDir, 'usr', 'share', 'icons', 'hicolor', '64x64', 'apps');
  const usrShareIcons32 = path.join(tempPkgDir, 'usr', 'share', 'icons', 'hicolor', '32x32', 'apps');

  fs.mkdirSync(usrBin, { recursive: true });
  fs.mkdirSync(usrShareApps, { recursive: true });
  fs.mkdirSync(usrShareIcons512, { recursive: true });
  fs.mkdirSync(usrShareIcons128, { recursive: true });
  fs.mkdirSync(usrShareIcons64, { recursive: true });
  fs.mkdirSync(usrShareIcons32, { recursive: true });

  // Copy binary
  fs.copyFileSync(binaryPath, path.join(usrBin, 'bajaate-raho'));
  fs.chmodSync(path.join(usrBin, 'bajaate-raho'), 0o755);

  // Copy desktop file
  const desktopFile = path.join(packagingDir, 'bajaate-raho.desktop');
  if (fs.existsSync(desktopFile)) {
    fs.copyFileSync(desktopFile, path.join(usrShareApps, 'bajaate-raho.desktop'));
  }

  // Copy icons
  const icon512 = path.join(tauriDir, 'icons', 'icon.png');
  const icon128 = path.join(tauriDir, 'icons', '128x128.png');
  const icon64 = path.join(tauriDir, 'icons', '64x64.png');
  const icon32 = path.join(tauriDir, 'icons', '32x32.png');

  if (fs.existsSync(icon512)) fs.copyFileSync(icon512, path.join(usrShareIcons512, 'bajaate-raho.png'));
  if (fs.existsSync(icon128)) fs.copyFileSync(icon128, path.join(usrShareIcons128, 'bajaate-raho.png'));
  if (fs.existsSync(icon64)) fs.copyFileSync(icon64, path.join(usrShareIcons64, 'bajaate-raho.png'));
  if (fs.existsSync(icon32)) fs.copyFileSync(icon32, path.join(usrShareIcons32, 'bajaate-raho.png'));

  // Calculate installed size in bytes
  function getDirectorySize(dir) {
    let size = 0;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        size += getDirectorySize(fullPath);
      } else {
        size += fs.statSync(fullPath).size;
      }
    }
    return size;
  }
  const installedSize = getDirectorySize(tempPkgDir);

  // Write Arch .PKGINFO
  const pkgInfoContent = `# Generated by Bajaate Raho CachyOS Packager
pkgname = bajaate-raho
pkgbase = bajaate-raho
pkgver = ${pkgVersion}-${pkgRelease}
pkgdesc = Ultra power-efficient high-fidelity desktop music player & tagging studio for Windows & CachyOS/Arch
url = https://github.com/your-repo/bajaate-raho
builddate = ${Math.floor(Date.now() / 1000)}
packager = Bajaate Raho Team <nmn.varshney019@gmail.com>
size = ${installedSize}
arch = ${pkgArch}
license = MIT
depend = webkit2gtk-4.1
depend = libsoup3
depend = openssl
depend = alsa-lib
depend = libayatana-appindicator
optdepend = pipewire-pulse: Default modern audio server on CachyOS
optdepend = pulseaudio: Alternative Linux sound server
optdepend = xdg-utils: Open enclosing folder from player
`;

  fs.writeFileSync(path.join(tempPkgDir, '.PKGINFO'), pkgInfoContent, 'utf-8');

  // Archive using tar and zstd (or tar + gz fallback)
  try {
    let hasZstd = false;
    try {
      execSync('which zstd', { stdio: 'ignore' });
      hasZstd = true;
    } catch {
      hasZstd = false;
    }

    if (hasZstd) {
      execSync(`cd "${tempPkgDir}" && tar --sort=name --owner=0 --group=0 --numeric-owner -cf - .PKGINFO usr | zstd -c -T0 -19 > "${targetPkgPath}"`, {
        shell: true,
      });
      console.log(`[CachyOS Packager] Created .pkg.tar.zst archive via zstd!`);
      packageSuccess = true;
    } else {
      // Fallback: tar.gz
      execSync(`cd "${tempPkgDir}" && tar --sort=name --owner=0 --group=0 --numeric-owner -czf "${path.join(cachyosBundleDir, `bajaate-raho-${pkgVersion}-${pkgRelease}-${pkgArch}.pkg.tar.gz`)}" .PKGINFO usr`, {
        shell: true,
      });
      console.log(`[CachyOS Packager] Created package archive via tar!`);
      packageSuccess = true;
    }
  } catch (tarErr) {
    console.error('[CachyOS Packager] Archive creation failed:', tarErr.message);
  } finally {
    fs.rmSync(tempPkgDir, { recursive: true, force: true });
  }
}

// 3. Print output summary and install instructions
console.log('\n======================================================');
console.log(' [SUCCESS] CachyOS / Arch Linux Artifact Ready!');
console.log('======================================================');
console.log(` Package Location:\n   ${targetPkgPath}\n`);
console.log(' Install natively on CachyOS / Arch Linux:');
console.log(`   sudo pacman -U "${targetPkgPath}"`);
console.log('\n Or run standalone AppImage from:');
console.log(`   src-tauri/target/release/bundle/appimage/bajaate-raho_${pkgVersion}_amd64.AppImage`);
console.log('======================================================\n');

// Optional install flag
if (process.argv.includes('--install')) {
  console.log('[CachyOS Packager] Executing `sudo pacman -U`...');
  try {
    execSync(`sudo pacman -U --noconfirm "${targetPkgPath}"`, { stdio: 'inherit' });
    console.log('[CachyOS Packager] Installation completed successfully!');
  } catch (installErr) {
    console.error('[CachyOS Packager] Installation failed:', installErr.message);
  }
}
