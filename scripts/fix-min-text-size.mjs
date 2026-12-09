/*
 * Run fix min text size for the project.
 * Provide a focused verification, build, packaging, or maintenance task.
 * Invoked by an npm script or developer command.
 */

import fs from 'node:fs';
import path from 'node:path';

const SRC_DIRS = ['components', 'app', 'lib'];
const EXTENSIONS = ['.tsx', '.jsx', '.ts', '.js'];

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

const allFiles = SRC_DIRS.flatMap((dir) => walkDir(dir));
let totalReplacements = 0;

for (const file of allFiles) {
  let content = fs.readFileSync(file, 'utf-8');
  const original = content;

  // Replace text-[8px], text-[9px], text-[10px] with text-2xs
  content = content.replace(/text-\[(?:8|9|10)px\]/g, 'text-2xs');

  if (content !== original) {
    fs.writeFileSync(file, content, 'utf-8');
    const count = (original.match(/text-\[(?:8|9|10)px\]/g) || []).length;
    totalReplacements += count;
  }
}

console.log(`Replaced ${totalReplacements} sub-11px font sizes with text-2xs.`);
