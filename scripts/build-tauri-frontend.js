const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const apiDir = path.join(rootDir, 'app', 'api');
const backupDir = path.join(rootDir, 'api_routes_backup');

let moved = false;

try {
  if (fs.existsSync(apiDir)) {
    console.log('[Tauri Build] Temporarily isolating server API routes for static export...');
    fs.renameSync(apiDir, backupDir);
    moved = true;
  }

  console.log('[Tauri Build] Generating Next.js static export for desktop application...');
  const cmd = process.platform === 'win32' ? 'npm.cmd run build' : 'npm run build';
  
  execSync(cmd, {
    cwd: rootDir,
    stdio: 'inherit',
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
    if (fs.existsSync(apiDir)) {
      // If apiDir was somehow recreated, remove it before rename
      fs.rmSync(apiDir, { recursive: true, force: true });
    }
    fs.renameSync(backupDir, apiDir);
    console.log('[Tauri Build] API routes restored successfully.');
  }
}
