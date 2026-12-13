// CC0 MPFB example, https://github.com/met4citizen/TalkingHead#licenses
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const source = 'https://raw.githubusercontent.com/met4citizen/TalkingHead/1563de184c19b310de4b636664d5835e2c74dbba/avatars/mpfb.glb';
const target = new URL('../../public/models/avery.glb', import.meta.url);
const size = 36815920;
const expected = 'cd2ebbe1fe8bcbf3d5b2dfbf1262a7f76814e68f';
const existing = await readFile(target).catch(error => {
  if (error.code !== 'ENOENT') throw error;
});
async function download() {
  const response = await fetch(source, { signal: AbortSignal.timeout(90000), redirect: 'error' });
  if (!response.ok) throw Error('Avatar download failed ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}
const bytes = existing ?? await download();
const gitHash = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
if (bytes.length !== size || gitHash !== expected || bytes.toString('ascii', 0, 4) !== 'glTF' ||
    bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== size) throw Error('Unexpected model. Existing files preserved.');
const scene = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
if ([...scene.buffers, ...(scene.images ?? [])].some(asset => asset.uri) || !scene.skins?.length)
  throw Error('Expected a self-contained rigged avatar');
const names = new Set(scene.meshes.flatMap(mesh => mesh.extras?.targetNames ?? []));
if (![...names].some(name => /viseme|jawOpen/i.test(name))) throw Error('No mouth controls');
if (!existing) {
  await mkdir(new URL('.', target), { recursive: true });
  await writeFile(target, bytes, { flag: 'wx' });
}
console.log('Verified CC0 Avery model', gitHash, names.size, 'morph targets');
