import fs from 'fs';
import path from 'path';

const assetsDir = path.join(process.cwd(), 'dist', 'assets');
const files = fs.readdirSync(assetsDir).filter(f => f.startsWith('index-') && f.endsWith('.js'));

console.log('Inspecting JS bundle files for line 377:', files);

for (const file of files) {
  const filePath = path.join(assetsDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');
  console.log(`File: ${file}, Total lines: ${lines.length}`);

  if (lines.length >= 377) {
    const line377 = lines[376];
    console.log(`Line 377 length: ${line377.length}`);
    const matches = [...line377.matchAll(/watch/gi)];
    console.log('Watch matches count on line 377:', matches.length);
    for (const match of matches) {
      const idx = match.index || 0;
      console.log(`Snippet around index ${idx}:`, line377.substring(Math.max(0, idx - 100), Math.min(line377.length, idx + 100)));
    }
  }
}
