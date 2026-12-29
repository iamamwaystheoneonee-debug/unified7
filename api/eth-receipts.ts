import { Pool } from 'pg';
import { JsonRpcProvider } from 'ethers';
import type { Router } from 'express';
import { db } from '../src/db/ledger.js';

let pool: Pool | undefined;
function storage() {
  if (!process.env.DATABASE_URL) throw new Error('Postgres unavailable');
  return pool ??= new Pool({connectionString: process.env.DATABASE_URL, max: 3,
    connectionTimeoutMillis: 5000, statement_timeout: 5000});
}

// Account observations only. No signing, balance credits or settlement authority.
export function mountEthReceipts(router: Router) {
  const path = '/api/assets/eth-receipts';
  router.get(path, async (req: any, res) => {
    res.setHeader('Cache-Control','private, no-store');
    if (!req.user?.id) return res.sendStatus(401);
    try {
      const result = await storage().query(
        'SELECT tx_hash AS hash, block_number AS block FROM unified7_eth_receipts WHERE owner_id=$1 ORDER BY block_number DESC LIMIT 20',
        [String(req.user.id)]);
      return res.json({receipts:result.rows});
    } catch { return res.sendStatus(503); }
  });
  router.post(path, async (req: any, res) => {
    res.setHeader('Cache-Control','no-store');
    if (!req.user?.id) return res.sendStatus(401);
    const hash = req.body?.hash;
    if (typeof hash !== 'string' || !/^0x[a-f0-9]{64}$/.test(hash)) return res.sendStatus(400);
    const owner = String(req.user.id);
    const rpc = new JsonRpcProvider(process.env.EVM_RPC_URL_1 || 'https://ethereum-rpc.publicnode.com', 1);
    try {
      if ((await rpc.getNetwork()).chainId !== 1n) return res.sendStatus(503);
      const receipt = await rpc.getTransactionReceipt(hash);
      if (!receipt || receipt.hash !== hash || receipt.status !== 1) return res.sendStatus(409);
      const wallets = db.execute('SELECT * FROM wallets WHERE user_id = ?', [owner]);
      if (!Array.isArray(wallets) || !wallets.some((w:any) =>
        String(w.publicAddressEthereum || w.public_address_ethereum || '').toLowerCase() === receipt.from.toLowerCase()
      )) return res.sendStatus(403);
      const finalized = await rpc.getBlock('finalized');
      if (!finalized || finalized.number < receipt.blockNumber ||
          (await rpc.getBlock(receipt.blockNumber))?.hash !== receipt.blockHash) return res.sendStatus(409);
      await storage().query('INSERT INTO unified7_eth_receipts(owner_id,tx_hash,block_number) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        [owner, hash, receipt.blockNumber]);
      return res.json({hash});
    } catch { return res.sendStatus(503); }
    finally { rpc.destroy(); }
  });
}
