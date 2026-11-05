const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const apiDir = path.join(rootDir, 'app', 'api');
const backupDir = path.join(rootDir, 'api_routes_backup');
const outDir = path.join(rootDir, 'out');

function sleep(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) {}
  }
}

function safeMoveDir(source, target, maxAttempts = 10, delayMs = 400) {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      if (fs.existsSync(target)) {
        throw new Error(`Refusing to overwrite existing directory: ${target}`);
      }
      fs.renameSync(source, target);
      return;
    } catch (err) {
      if (i === maxAttempts - 1) {
        // Fallback: Copy and remove
        try {
          if (fs.existsSync(target)) throw err;
          fs.cpSync(source, target, { recursive: true, errorOnExist: true });
          fs.rmSync(source, { recursive: true, force: true });
          return;
        } catch (copyErr) {
          throw err;
        }
      }
      sleep(delayMs);
    }
  }
}

let moved = false;

try {
  // Clean previous out directory to prevent stale caches
  if (fs.existsSync(outDir)) {
    console.log('[Tauri Build] Cleaning previous static out directory...');
    fs.rmSync(outDir, { recursive: true, force: true });
  }

  if (fs.existsSync(apiDir)) {
    console.log('[Tauri Build] Temporarily isolating server API routes for static export...');
    safeMoveDir(apiDir, backupDir);
    moved = true;
  }

  console.log('[Tauri Build] Generating Next.js static export for desktop application...');
  const cmd = process.platform === 'win32' ? 'npm.cmd run build' : 'npm run build';
  
  execSync(cmd, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      NEXT_EXPORT: 'true',
    },
  });

  const indexHtmlPath = path.join(outDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    console.log('[Tauri Build] Static export successfully verified at ' + indexHtmlPath);
  } else {
    throw new Error('Static export index.html was not generated in out/ folder.');
  }
} catch (err) {
  console.error('[Tauri Build] Build error:', err.message);
  process.exitCode = 1;
} finally {
  if (moved && fs.existsSync(backupDir)) {
    console.log('[Tauri Build] Restoring server API routes...');
    safeMoveDir(backupDir, apiDir);
    console.log('[Tauri Build] API routes restored successfully.');
  }
}
