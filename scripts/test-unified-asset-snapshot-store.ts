import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifySnapshotStorageDurability, readEncryptedUnifiedAssetSnapshot, saveEncryptedUnifiedAssetSnapshots } from '../src/lib/unified-asset-snapshot-store';

const mountedDataInfo = '42 25 0:37 / /data rw,relatime - ext4 /dev/vdb rw';
const rootOnlyInfo = '25 1 0:25 / / rw,relatime - overlay overlay rw';
assert.equal(classifySnapshotStorageDurability('/data/unified7-asset-snapshots.enc', mountedDataInfo), 'DATA_MOUNT_PRESENT_DURABILITY_UNVERIFIED');
const tmpfsDataInfo = '42 25 0:37 / /data rw,relatime - tmpfs tmpfs rw';
assert.equal(classifySnapshotStorageDurability('/data/unified7-asset-snapshots.enc', tmpfsDataInfo), 'DATA_MOUNT_PRESENT_DURABILITY_UNVERIFIED',
  'A mounted tmpfs is not evidence of durable storage.');
assert.equal(classifySnapshotStorageDurability('/data/unified7-asset-snapshots.enc', rootOnlyInfo), 'DATA_PATH_NOT_MOUNTED');
assert.equal(classifySnapshotStorageDurability('/tmp/unified7-asset-snapshots.enc', mountedDataInfo), 'EPHEMERAL_INSTANCE');

async function main() {
  const directory = await mkdtemp(join(tmpdir(), 'unified7-asset-cache-'));
  const path = join(directory, 'snapshot.enc');
  process.env.ASSET_SYNC_SNAPSHOT_PATH = path;
  process.env.SOVEREIGN_ENCRYPTION_KEY = 'test-only-key-material-that-is-not-a-production-secret';
  try {
    const payload = { generatedAt: new Date().toISOString(), users: { userA: { success: true, observations: [{ symbol: 'ETH', amount: '1.25' }] } } };
    await saveEncryptedUnifiedAssetSnapshots(payload);
    const stored = await readFile(path, 'utf8');
    assert.equal(stored.includes('userA'), false, 'Persistent file must not expose user IDs or snapshot plaintext.');
    assert.equal(stored.includes('1.25'), false, 'Persistent file must not expose balances in plaintext.');
    const userA = await readEncryptedUnifiedAssetSnapshot('userA');
    assert.equal(userA?.snapshot.success, true);
    assert.equal(userA?.snapshot.observations[0].amount, '1.25');
    assert.equal(userA?.storageDurability, 'EPHEMERAL_INSTANCE', 'A temporary test path must never be labelled persistent.');
    assert.equal(await readEncryptedUnifiedAssetSnapshot('userB'), null, 'A user must not read another user snapshot.');
    console.log('PASS: unified asset snapshots are encrypted at rest and isolated by user ID.');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
void main();
