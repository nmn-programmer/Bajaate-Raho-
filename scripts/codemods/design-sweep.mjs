#!/usr/bin/env node

/**
 * Design System Mechanical Adoption Codemod (P15 / T15.9)
 *
 * Usage:
 *   node scripts/codemods/design-sweep.mjs --dry-run
 *   node scripts/codemods/design-sweep.mjs --write
 */

import fs from 'node:fs';
import path from 'node:path';

const isWrite = process.argv.includes('--write');
const isDryRun = !isWrite || process.argv.includes('--dry-run');

const TARGET_DIRS = ['components', 'app', 'lib'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.css']);

// Whitelist files where specific low-level constructs are legitimately required
const EXCLUSIONS = new Set([
  'components/ui/Button.tsx', // icon-xs uses rounded-md
  'app/globals.css',          // defines token variables
  'lib/ui/tokens.ts',         // defines token values
  'scripts/check-design.mjs',
  'scripts/codemods/design-sweep.mjs',
]);

const stats = {
  scannedFiles: 0,
  modifiedFiles: 0,
  hexReplacements: 0,
  radiiReplacements: 0,
  subPixelTextReplacements: 0,
};

function walkDir(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.next' && entry.name !== '.git') {
        walkDir(fullPath, fileList);
      }
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name);
      if (EXTENSIONS.has(ext)) {
        fileList.push(fullPath);
      }
    }
  }
  return fileList;
}

function processFile(filePath) {
  const relPath = path.relative(process.cwd(), filePath).replace(/\\/g, '/');
  if (EXCLUSIONS.has(relPath)) return;

  stats.scannedFiles++;
  const original = fs.readFileSync(filePath, 'utf-8');
  let content = original;

  // 1. Replace hardcoded accent hex in non-canvas/non-SVG code with CSS variable or theme utilities
  if (!relPath.includes('visualizer') && !relPath.includes('canvas')) {
    content = content.replace(/#f97316/gi, (match) => {
      stats.hexReplacements++;
      return 'var(--accent, #f97316)';
    });
    content = content.replace(/#fb923c/gi, (match) => {
      stats.hexReplacements++;
      return 'var(--accent-strong, #fb923c)';
    });
  }

  // 2. Radii hierarchy: convert rounded-md to rounded-lg outside of button icon-xs
  content = content.replace(/\brounded-md\b/g, (match) => {
    stats.radiiReplacements++;
    return 'rounded-lg';
  });

  // 3. Sub-11px text minimum enforcement (text-[8px], text-[9px], text-[10px] -> text-2xs / text-[11px])
  content = content.replace(/\btext-\[(8|9|10)px\]/g, (match) => {
    stats.subPixelTextReplacements++;
    return 'text-[11px]';
  });

  if (content !== original) {
    stats.modifiedFiles++;
    console.log(`[${isWrite ? 'MODIFIED' : 'DRY-RUN'}] ${relPath}`);
    if (isWrite) {
      fs.writeFileSync(filePath, content, 'utf-8');
    }
  }
}

console.log(`=== Bajaate Raho! Design System Codemod (T15.9) ===`);
console.log(`Mode: ${isWrite ? 'WRITE (applying modifications)' : 'DRY-RUN (preview only)'}\n`);

const files = TARGET_DIRS.flatMap((dir) => walkDir(path.resolve(process.cwd(), dir)));
for (const file of files) {
  processFile(file);
}

console.log('\n--- Sweep Summary ---');
console.log(`Scanned files:              ${stats.scannedFiles}`);
console.log(`Modified files:             ${stats.modifiedFiles}`);
console.log(`Hex replacements:           ${stats.hexReplacements}`);
console.log(`Radii (rounded-md -> lg):   ${stats.radiiReplacements}`);
console.log(`Sub-pixel text fixes:       ${stats.subPixelTextReplacements}`);
console.log('---------------------\n');
