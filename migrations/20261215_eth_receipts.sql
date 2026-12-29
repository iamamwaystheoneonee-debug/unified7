-- Observations only. Never credits the financial ledger.
CREATE TABLE IF NOT EXISTS unified7_eth_receipts (
  owner_id text NOT NULL,
  tx_hash text NOT NULL CHECK (tx_hash ~ '^0x[0-9a-f]{64}$'),
  block_number bigint NOT NULL CHECK (block_number > 0),
  PRIMARY KEY (owner_id, tx_hash)
);
CREATE INDEX IF NOT EXISTS unified7_eth_latest ON unified7_eth_receipts(owner_id, block_number DESC);
