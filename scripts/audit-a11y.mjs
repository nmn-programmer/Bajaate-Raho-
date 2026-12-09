/*
 * Run audit a11y for the project.
 * Provide a focused verification, build, packaging, or maintenance task.
 * Invoked by an npm script or developer command.
 */

import fs from 'node:fs';
import path from 'node:path';

const SRC_DIRS = ['components', 'app', 'lib'];
const EXTENSIONS = ['.tsx', '.jsx', '.ts', '.js'];

const hits = {
  unlabeledButtons: [],
  clickableWithoutRole: [],
  imgWithoutAlt: [],
  rawIndexKeys: [],
};

function walkDir(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.next' && entry.name !== 'dist') {
        walkDir(fullPath, fileList);
      }
    } else if (EXTENSIONS.includes(path.extname(entry.name))) {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

function auditFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');

  lines.forEach((line, index) => {
    const lineNum = index + 1;

    // Check raw index keys: key={index} or key={idx} or key={i}
    if (/key=\{(index|idx|i)\}/.test(line)) {
      hits.rawIndexKeys.push({ file: filePath, line: lineNum, text: line.trim() });
    }

    // Check img without alt
    if (/<img\b/i.test(line) && !/alt=/.test(line)) {
      hits.imgWithoutAlt.push({ file: filePath, line: lineNum, text: line.trim() });
    }

    // Check clickable div/span without role
    if (/<(div|span)\b[^>]*onClick/i.test(line)) {
      if (!/role=/i.test(line) && !/tabIndex=/i.test(line)) {
        hits.clickableWithoutRole.push({ file: filePath, line: lineNum, text: line.trim() });
      }
    }
  });

  // Multiline button check
  const buttonRegex = /<(button|Button|motion\.button)\b([^>]*?)>(.*?)<\/\1>/gis;
  let match;
  while ((match = buttonRegex.exec(content)) !== null) {
    const attrs = match[2];
    const inner = match[3].trim();
    const hasAriaLabel = /aria-label=/i.test(attrs) || /title=/i.test(attrs);
    const hasVisibleText = />\s*[\w\d\$\{\#]/i.test(match[0]) && !/^\s*<svg/i.test(inner);

    // If icon-only (e.g. only contains <svg, <Icon, <Panel, etc.) and no aria-label/title
    if (!hasAriaLabel && !hasVisibleText && (inner.includes('<') || inner.length === 0)) {
      const lineNum = content.substring(0, match.index).split('\n').length;
      hits.unlabeledButtons.push({ file: filePath, line: lineNum, text: match[0].slice(0, 80).replace(/\n/g, ' ') });
    }
  }
}

const allFiles = SRC_DIRS.flatMap((dir) => walkDir(dir));
allFiles.forEach(auditFile);

let report = `# Accessibility & Quality Audit Report\n\n`;
report += `Generated at: ${new Date().toISOString()}\n\n`;
report += `## Summary\n`;
report += `- Unlabeled Buttons: ${hits.unlabeledButtons.length}\n`;
report += `- Clickable Non-Interactive Elements without Role: ${hits.clickableWithoutRole.length}\n`;
report += `- Img tags without alt: ${hits.imgWithoutAlt.length}\n`;
report += `- Raw Index Keys (key={index}): ${hits.rawIndexKeys.length}\n\n`;

report += `## Unlabeled Buttons\n`;
if (hits.unlabeledButtons.length === 0) {
  report += `*None found!*\n\n`;
} else {
  hits.unlabeledButtons.forEach((h) => {
    report += `- \`${h.file}:${h.line}\`: \`${h.text}\`\n`;
  });
  report += `\n`;
}

report += `## Clickable Elements without Role\n`;
if (hits.clickableWithoutRole.length === 0) {
  report += `*None found!*\n\n`;
} else {
  hits.clickableWithoutRole.forEach((h) => {
    report += `- \`${h.file}:${h.line}\`: \`${h.text}\`\n`;
  });
  report += `\n`;
}

report += `## Raw Index Keys\n`;
if (hits.rawIndexKeys.length === 0) {
  report += `*None found!*\n\n`;
} else {
  hits.rawIndexKeys.forEach((h) => {
    report += `- \`${h.file}:${h.line}\`: \`${h.text}\`\n`;
  });
  report += `\n`;
}

if (!fs.existsSync('docs')) {
  fs.mkdirSync('docs', { recursive: true });
}
fs.writeFileSync('docs/A11Y_AUDIT.md', report, 'utf-8');

console.log(`Audit complete: ${hits.unlabeledButtons.length} unlabeled buttons, ${hits.clickableWithoutRole.length} clickable divs/spans, ${hits.rawIndexKeys.length} raw index keys.`);
console.log(`Saved report to docs/A11Y_AUDIT.md`);
