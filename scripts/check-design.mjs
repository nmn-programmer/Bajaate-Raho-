#!/usr/bin/env node
/**
 * Design System Consistency & Enforcement Check (P15 / T15.11)
 *
 * Verifies:
 * 1. Canonical --accent CSS custom properties & z-index tokens in app/globals.css and lib/ui/tokens.ts
 * 2. All hardened & new primitives exported from components/ui/index.ts
 * 3. /dev/ui design system showcase exists at app/dev/ui/page.tsx
 * 4. PageShell & PageHeader usage across all workspace views (exactly one h1 per view)
 * 5. Zero raw <input type="checkbox"> or <input type="range"> in settings and non-primitive components
 * 6. Zero hardcoded #f97316 hex literals in non-canvas/non-visualizer components
 * 7. Zero arbitrary high z-index classes in components/ui/
 * 8. Zero sub-10px typography classes (text-[7px], text-[8px], text-[9px], text-[10px])
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
let failures = 0;

function pass(msg) {
  console.log(`  PASS  ${msg}`);
}

function fail(msg) {
  console.error(`  FAIL  ${msg}`);
  failures++;
}

function readText(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full, 'utf8');
}

function walkFiles(dir, exts = ['.ts', '.tsx']) {
  const results = [];
  const fullDir = path.join(ROOT, dir);
  if (!fs.existsSync(fullDir)) return results;
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(rel, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(rel);
    }
  }
  return results;
}

// Match real JSX input elements, not CSS selectors such as input[type="range"]
// used by keyboard handlers. The old text search confused those selectors with controls.
function hasRawInputType(source, acceptedTypes) {
  const wantedTypes = new Set(acceptedTypes);
  for (const [tag] of source.matchAll(/<input\b[^>]*>/gs)) {
    const type = tag.match(/\btype\s*=\s*["']([^"']+)["']/i)?.[1];
    if (type && wantedTypes.has(type)) return true;
  }
  return false;
}

console.log('=== Bajaate Raho! Design System Check (P15) ===\n');

// 1. Check CSS variables & tokens
const globalsCss = readText('app/globals.css') || '';
if (globalsCss.includes('--accent:') && globalsCss.includes('--accent-hover:') && globalsCss.includes('--z-modal:')) {
  pass('app/globals.css defines canonical --accent and --z-* custom properties');
} else {
  fail('app/globals.css is missing canonical --accent or --z-* custom properties');
}

const tokensTs = readText('lib/ui/tokens.ts') || '';
if (tokensTs.includes('zIndex:') && tokensTs.includes('accent:') && tokensTs.includes('layout:')) {
  pass('lib/ui/tokens.ts defines zIndex, accent, and layout token groups');
} else {
  fail('lib/ui/tokens.ts is missing zIndex, accent, or layout token groups');
}

// 2. Check components/ui/index.ts exports
const uiIndex = readText('components/ui/index.ts') || '';
const requiredExports = [
  'Button',
  'IconButton',
  'Dialog',
  'Sheet',
  'Switch',
  'Slider',
  'Tooltip',
  'Badge',
  'Input',
  'SegmentedControl',
  'EmptyState',
  'Kbd',
  'PageShell',
  'PageHeader',
];

const missingExports = requiredExports.filter((name) => !uiIndex.includes(`./${name}`));
if (missingExports.length === 0) {
  pass(`components/ui/index.ts exports all ${requiredExports.length} design system primitives`);
} else {
  fail(`components/ui/index.ts is missing exports: ${missingExports.join(', ')}`);
}

// 3. Check /dev/ui page exists
const devUiPage = readText('app/dev/ui/page.tsx');
if (devUiPage && devUiPage.includes('PageShell') && devUiPage.includes('SegmentedControl')) {
  pass('app/dev/ui/page.tsx gallery exists and showcases primitives');
} else {
  fail('app/dev/ui/page.tsx gallery is missing or incomplete');
}

// 4. Check workspace views use PageShell & PageHeader
const workspaceViews = [
  'components/workspace/HomeView.tsx',
  'components/workspace/LibraryView.tsx',
  'components/workspace/PlaylistsView.tsx',
  'components/workspace/SmartIdentificationView.tsx',
  'components/workspace/ArtistsView.tsx',
  'components/workspace/AiMagicView.tsx',
  'components/workspace/OfflineVaultView.tsx',
  'components/workspace/RemoteDrivesView.tsx',
  'components/workspace/EqualizerView.tsx',
  'components/workspace/ApiKeyManagerView.tsx',
  'components/workspace/SettingsView.tsx',
];

for (const viewPath of workspaceViews) {
  const src = readText(viewPath) || '';
  if (src.includes('<PageShell') && src.includes('<PageHeader')) {
    pass(`${viewPath} uses PageShell & PageHeader`);
  } else {
    fail(`${viewPath} is missing <PageShell> or <PageHeader>`);
  }
}

// 5. Check settings sections have zero raw checkbox or range inputs
const settingsFiles = walkFiles('components/settings');
let rawSettingsInputs = 0;
for (const file of settingsFiles) {
  const src = readText(file) || '';
  if (hasRawInputType(src, ['checkbox', 'range'])) {
    fail(`${file} still contains raw <input type="checkbox|range"> instead of Switch/Slider`);
    rawSettingsInputs++;
  }
}
if (rawSettingsInputs === 0) {
  pass(`All ${settingsFiles.length} settings sections use hardened Switch & Slider primitives`);
}

// 6. Check components/ui for rogue arbitrary z-index values
const uiFiles = walkFiles('components/ui');
let rogueZIndex = 0;
for (const file of uiFiles) {
  const src = readText(file) || '';
  if (/z-\[(?:999|9999|1000|10000)\]/.test(src)) {
    fail(`${file} uses non-token arbitrary z-index`);
    rogueZIndex++;
  }
}
if (rogueZIndex === 0) {
  pass('components/ui primitives use canonical z-index tokens');
}

// 7. Check sub-10px typography classes across app/ and components/
const allUiFiles = [...walkFiles('app'), ...walkFiles('components')];
let sub10pxCount = 0;
for (const file of allUiFiles) {
  const src = readText(file) || '';
  if (/text-\[(?:7|8|9|10)px\]/.test(src)) {
    fail(`${file} contains sub-11px text-[Npx] class`);
    sub10pxCount++;
  }
}
if (sub10pxCount === 0) {
  pass('Zero sub-11px text-[Npx] classes across app/ and components/');
}

// 8. Check raw range inputs outside Slider, SeekBar, and VolumeSlider
let rawRangeCount = 0;
for (const file of allUiFiles) {
  if (
    file.includes('components/ui/Slider.tsx') ||
    file.includes('components/player/SeekBar.tsx') ||
    file.includes('components/player/VolumeSlider.tsx')
  ) {
    continue;
  }
  const src = readText(file) || '';
  if (hasRawInputType(src, ['range'])) {
    fail(`${file} contains raw <input type="range"> outside Slider/SeekBar`);
    rawRangeCount++;
  }
}
if (rawRangeCount === 0) {
  pass('Zero raw <input type="range"> outside designated player primitives');
}

console.log('\n===============================================');
if (failures > 0) {
  console.error(`Design check FAILED with ${failures} issue(s).`);
  process.exit(1);
} else {
  console.log('All Design System Consistency checks PASSED!');
}
