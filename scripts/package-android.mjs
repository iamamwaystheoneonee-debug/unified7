import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = process.cwd();
const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const capacitorConfig = JSON.parse(readFileSync(path.join(root, 'capacitor.config.json'), 'utf8'));
if (capacitorConfig.server?.url && new URL(capacitorConfig.server.url).protocol !== 'https:') {
  throw new Error('The configured Capacitor server URL must use HTTPS.');
}
const buildType = process.env.ANDROID_BUILD_TYPE || 'release';
if (buildType !== 'release' && buildType !== 'debug') {
  throw new Error('ANDROID_BUILD_TYPE must be either release or debug.');
}

function run(command, args, cwd = root, env = process.env) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32'
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited with ${result.status}`);
}

const releaseKeys = ['RELEASE_STORE_FILE', 'RELEASE_STORE_PASSWORD', 'RELEASE_KEY_ALIAS', 'RELEASE_KEY_PASSWORD'];
const releaseMode = buildType === 'release';

if (releaseMode) {
  const missing = releaseKeys.filter(key => !process.env[key]);
  if (missing.length) {
    throw new Error(`Release signing is not configured; missing ${missing.join(', ')}. Set ANDROID_BUILD_TYPE=debug only for development builds.`);
  }
}

run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build']);
run(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['cap', 'sync', 'android']);
run(gradlew, [releaseMode ? 'bundleRelease' : 'assembleDebug'], path.join(root, 'android'));
console.log(releaseMode
  ? 'Android release bundle built using the configured endpoints and signing key. Verify its signature and digest before distribution.'
  : 'Android debug APK build completed. This build is for development only and is not a signed store release.');
