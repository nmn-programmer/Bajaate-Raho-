/**
 * Purpose: Build the static Next.js frontend used by the Tauri desktop app.
 * Responsibilities: Temporarily hide server API routes, run the export, and
 * restore those routes even when the export fails.
 * Connections: Called by `npm run build:tauri` before Tauri packages `out/`.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const apiDir = path.join(rootDir, 'app', 'api');
const backupDir = path.join(rootDir, 'api_routes_backup');
const outDir = path.join(rootDir, 'out');

/**
 * Wait briefly between Windows rename retries when antivirus or indexing holds
 * a directory handle. The sleep is only used during the packaging step.
 */
function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Move a directory without ever replacing an existing destination. */
function safeMoveDir(source, target, maxAttempts = 10, delayMs = 400) {
  if (fs.existsSync(target)) {
    throw new Error(`Refusing to overwrite existing directory: ${target}`);
  }

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      fs.renameSync(source, target);
      return;
    } catch (error) {
      if (attempt === maxAttempts - 1) throw error;
      sleep(delayMs);
    }
  }
}

/** Recover the source route folder if an earlier build was interrupted. */
function recoverInterruptedMove() {
  const hasApi = fs.existsSync(apiDir);
  const hasBackup = fs.existsSync(backupDir);

  if (hasApi && hasBackup) {
    throw new Error(
      'Both app/api and api_routes_backup exist. Resolve this safely before building; neither folder was changed.'
    );
  }

  if (!hasApi && hasBackup) {
    console.warn('[Tauri Build] Recovering API routes from an interrupted earlier build...');
    safeMoveDir(backupDir, apiDir);
  }
}

recoverInterruptedMove();

let routesTemporarilyMoved = false;
let buildFailed = false;

try {
  if (fs.existsSync(apiDir)) {
    console.log('[Tauri Build] Temporarily isolating server API routes for static export...');
    safeMoveDir(apiDir, backupDir);
    routesTemporarilyMoved = true;
  }

  // Clear generated output only after route recovery and staging are safe.
  if (fs.existsSync(outDir)) {
    console.log('[Tauri Build] Cleaning previous static out directory...');
    fs.rmSync(outDir, { recursive: true, force: true });
  }

  console.log('[Tauri Build] Generating Next.js static export for desktop application...');
  const command = process.platform === 'win32' ? 'npm.cmd run build' : 'npm run build';

  execSync(command, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      NEXT_EXPORT: 'true',
    },
  });

  const indexHtmlPath = path.join(outDir, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error('Static export index.html was not generated in out/ folder.');
  }

  console.log('[Tauri Build] Static export successfully verified at ' + indexHtmlPath);
} catch (error) {
  buildFailed = true;
  console.error('[Tauri Build] Build error:', error.message);
} finally {
  if (routesTemporarilyMoved) {
    try {
      console.log('[Tauri Build] Restoring server API routes...');
      safeMoveDir(backupDir, apiDir);
      console.log('[Tauri Build] API routes restored successfully.');
    } catch (error) {
      buildFailed = true;
      console.error(
        '[Tauri Build] Could not restore API routes. They remain in api_routes_backup for recovery on the next run:',
        error.message
      );
    }
  }
}

if (buildFailed) process.exitCode = 1;
