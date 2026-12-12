/**
 * Sovereign Immutable Proof Ledger
 * Generates and maintains a SHA-256 HMAC hash-chained audit ledger of all live blockchain
 * proofs, cryptographic seals, bank clearing tickets, and portfolio valuations.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface ProofRecord {
  id: string;
  timestamp: string;
  category: 'BLOCKCHAIN_RPC_PROOF' | 'BITCOIN_UTXO_PROOF' | 'BANK_WIRE_SETTLEMENT' | 'SECRETS_ENCLAVE_SEAL';
  target: string;
  proofData: Record<string, any>;
  previousHash: string;
  currentHash: string;
}

const REGISTRY_PATH = path.join(process.cwd(), 'src', 'db', 'sovereign-proof-registry.json');

export class SovereignProofLedger {
  private secretKey: string;

  constructor() {
    this.secretKey = process.env.SOVEREIGN_ENCRYPTION_KEY || 'sov_enc_key_998822110099887766554433221100';
  }

  private loadRegistry(): ProofRecord[] {
    try {
      if (fs.existsSync(REGISTRY_PATH)) {
        return JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf-8'));
      }
    } catch (e) {}
    return [];
  }

  private saveRegistry(records: ProofRecord[]): void {
    const dir = path.dirname(REGISTRY_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(REGISTRY_PATH, JSON.stringify(records, null, 2), 'utf-8');
  }

  /**
   * Appends a new tamper-evident proof record to the immutable hash chain.
   */
  appendProof(category: ProofRecord['category'], target: string, proofData: Record<string, any>): ProofRecord {
    const records = this.loadRegistry();
    const previousHash = records.length > 0 ? records[records.length - 1].currentHash : '0'.repeat(64);
    const timestamp = new Date().toISOString();
    const id = `proof_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    const rawPayload = `${id}:${timestamp}:${category}:${target}:${JSON.stringify(proofData)}:${previousHash}`;
    const currentHash = crypto.createHmac('sha256', this.secretKey).update(rawPayload).digest('hex');

    const newRecord: ProofRecord = {
      id,
      timestamp,
      category,
      target,
      proofData,
      previousHash,
      currentHash
    };

    records.push(newRecord);
    this.saveRegistry(records);
    return newRecord;
  }

  /**
   * Verifies the cryptographic integrity of the entire proof chain.
   */
  verifyChainIntegrity(): { isValid: boolean; totalRecords: number; brokenAtIndex?: number } {
    const records = this.loadRegistry();
    let expectedPrevious = '0'.repeat(64);

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      if (rec.previousHash !== expectedPrevious) {
        return { isValid: false, totalRecords: records.length, brokenAtIndex: i };
      }

      const rawPayload = `${rec.id}:${rec.timestamp}:${rec.category}:${rec.target}:${JSON.stringify(rec.proofData)}:${rec.previousHash}`;
      const computedHash = crypto.createHmac('sha256', this.secretKey).update(rawPayload).digest('hex');

      if (computedHash !== rec.currentHash) {
        return { isValid: false, totalRecords: records.length, brokenAtIndex: i };
      }

      expectedPrevious = rec.currentHash;
    }

    return { isValid: true, totalRecords: records.length };
  }
}

export const sovereignProofLedger = new SovereignProofLedger();
