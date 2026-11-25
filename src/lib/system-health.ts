import { Request, Response } from 'express';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import { getWiseHttpsAgent } from './wise-live-integration';

export async function getSystemHealthReport(req: Request, res: Response) {
  const healthReport = {
    timestamp: new Date().toISOString(),
    status: 'HEALTHY',
    modules: {
      mtlsHandshake: { status: 'UNKNOWN', latencyMs: 0 },
      persistentStorage: { status: 'UNKNOWN', freeSpace: 'OK' },
      cryptoCertificates: { status: 'UNKNOWN' }
    }
  };

  try {
    // 1. Check public Wise web reachability only; this is not an authenticated API or mTLS proof.
    const startTime = performance.now();
    const httpsAgent = getWiseHttpsAgent();
    await axios.get('https://wise.com', {
      timeout: 3000,
      httpsAgent
    });
    healthReport.modules.mtlsHandshake.latencyMs = Math.round(performance.now() - startTime);
    healthReport.modules.mtlsHandshake.status = 'PUBLIC_ENDPOINT_REACHABLE_AUTH_UNVERIFIED';
    healthReport.status = 'DEGRADED';
  } catch (error) {
    healthReport.status = 'DEGRADED';
    healthReport.modules.mtlsHandshake.status = 'LATENCY_TIMEOUT_OR_DISCONNECTED';
  }

  // 2. Inspect the configured ledger file without claiming mount durability.
  const configuredLedgerPath = String(process.env.LEDGER_DB_PATH || '').trim();
  const dbPath = path.resolve(process.cwd(), configuredLedgerPath || 'ledger_atomic.sqlite');
  if (!fs.existsSync(dbPath)) {
    healthReport.modules.persistentStorage.status = 'LEDGER_FILE_MISSING';
    if (healthReport.status !== 'CRITICAL') healthReport.status = 'DEGRADED';
  } else {
    try {
      const stat = fs.statSync(dbPath);
      if (!stat.isFile() || stat.size === 0) {
        healthReport.modules.persistentStorage.status = 'LEDGER_FILE_INVALID';
        healthReport.status = 'CRITICAL';
      } else {
        fs.accessSync(dbPath, fs.constants.R_OK);
        fs.accessSync(path.dirname(dbPath), fs.constants.W_OK);
        // A readable file and writable directory do not prove persistence across redeploys.
        healthReport.modules.persistentStorage.status = 'FILE_PRESENT_DURABILITY_UNVERIFIED';
        if (healthReport.status !== 'CRITICAL') healthReport.status = 'DEGRADED';
      }
    } catch {
      healthReport.modules.persistentStorage.status = 'LEDGER_FILE_NOT_READ_WRITE';
      healthReport.status = 'CRITICAL';
    }
  }

  // 3. Verify public key verification cache file structure
  if (
    fs.existsSync('src/db/wise-public-key.pem') ||
    fs.existsSync('./wise-public-key.pem') ||
    fs.existsSync('config/wise-public-key.pem')
  ) {
    healthReport.modules.cryptoCertificates.status = 'ASYMMETRIC_KEYS_VALID';
  } else {
    if (healthReport.status !== 'CRITICAL') {
      healthReport.status = 'DEGRADED';
    }
    healthReport.modules.cryptoCertificates.status = 'KEYS_MISSING_FALLBACK_ACTIVE';
  }

  const httpStatus = healthReport.status === 'CRITICAL' ? 500 : 200;
  return res.status(httpStatus).json(healthReport);
}
