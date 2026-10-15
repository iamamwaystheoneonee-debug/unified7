import fs from 'fs';
import path from 'path';

const assetsDir = path.join(process.cwd(), 'dist', 'assets');
const files = fs.readdirSync(assetsDir).filter(f => f.startsWith('index-') && f.endsWith('.js'));

console.log('Inspecting JS bundle files in dist/assets:', files);

for (const file of files) {
  const filePath = path.join(assetsDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');
  console.log(`File: ${file}, Total lines: ${lines.length}`);

  if (lines.length >= 369) {
    const line369 = lines[368];
    console.log(`Line 369 length: ${line369.length}`);
    const offset = 84771;
    const start = Math.max(0, offset - 200);
    const end = Math.min(line369.length, offset + 200);
    console.log(`Snippet around offset ${offset} in ${file}:\n`);
    console.log(line369.substring(start, end));
  }
}
