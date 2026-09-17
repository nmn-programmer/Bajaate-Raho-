const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const apiDir = path.join(rootDir, 'app', 'api');
const backupDir = path.join(rootDir, 'api_routes_backup');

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
        fs.rmSync(target, { recursive: true, force: true });
      }
      fs.renameSync(source, target);
      return;
    } catch (err) {
      if (i === maxAttempts - 1) {
        // Fallback: Copy and remove
        try {
          fs.cpSync(source, target, { recursive: true });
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

  console.log('[Tauri Build] Static export successfully generated in out/ folder.');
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
