import { runUnifiedAssetSyncOnce } from '../src/lib/unified-asset-sync-worker';

runUnifiedAssetSyncOnce()
  .then((result) => {
    console.log('[UNIFIED-ASSET-SYNC] One-shot run completed', result);
    process.exit(0);
  })
  .catch((error) => {
    console.error('[UNIFIED-ASSET-SYNC] One-shot run failed', error instanceof Error ? error.message : 'unknown');
    process.exit(1);
  });
