// Run explicitly from the Avery development checkout, not production.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
if (!manifest.dependencies?.['@google/genai']) throw new Error('Run from UNIFIED7 repository root');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, ['install', '--save-exact', '--ignore-scripts', '@google/model-viewer', 'three', '@pixiv/three-vrm', '@pixiv/three-vrm-animation', 'kokoro-js@1.2.1'], {stdio:'inherit', shell:process.platform === 'win32'});
if (result.error || result.status !== 0) throw result.error ?? new Error('Dependency installation failed');
console.log('Review package-lock.json, licenses and npm audit; run build and tests before committing. Character and speech weights are separate assets.');
