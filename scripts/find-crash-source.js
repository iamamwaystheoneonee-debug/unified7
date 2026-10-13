import fs from 'fs';
import path from 'path';

const assetsDir = path.join(process.cwd(), 'dist', 'assets');
const files = fs.readdirSync(assetsDir).filter(f => f.startsWith('index-') && f.endsWith('.js'));

console.log('Inspecting JS bundle files:', files);

for (const file of files) {
  const filePath = path.join(assetsDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');
  console.log(`File: ${file}, Total lines: ${lines.length}`);

  if (lines.length >= 360) {
    console.log(`Line 362 sample:`, lines[361]?.substring(0, 300));
    console.log(`Line 369 sample:`, lines[368]?.substring(0, 300));
  }
}
