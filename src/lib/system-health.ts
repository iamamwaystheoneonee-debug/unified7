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

  // 2. Inspect both independent database files. File presence is not proof
  // that the runtime filesystem survives a redeploy or instance replacement.
  const primaryDbConfigured = String(process.env.SOVEREIGN_DB_FILE_PATH || '').trim();
  const primaryDbPath = path.resolve(
    process.cwd(),
    primaryDbConfigured || path.join('src', 'db', 'database.json')
  );
  const transactionalDbConfigured = String(process.env.LEDGER_DB_PATH || '').trim();
  const transactionalDbPath = path.resolve(
    process.cwd(),
    transactionalDbConfigured || 'ledger_atomic.sqlite'
  );

  const inspectDatabaseFile = (dbPath: string): string => {
    if (!fs.existsSync(dbPath)) return 'MISSING';
    try {
      const stat = fs.statSync(dbPath);
      if (!stat.isFile() || stat.size === 0) return 'INVALID';
      fs.accessSync(dbPath, fs.constants.R_OK);
      fs.accessSync(path.dirname(dbPath), fs.constants.W_OK);
      return 'PRESENT_DURABILITY_UNVERIFIED';
    } catch {
      return 'NOT_READ_WRITE';
    }
  };

  const primaryDbStatus = inspectDatabaseFile(primaryDbPath);
  const transactionalDbStatus = inspectDatabaseFile(transactionalDbPath);
  healthReport.modules.persistentStorage.status =
    `PRIMARY_DB_${primaryDbStatus};TRANSACTIONAL_DB_${transactionalDbStatus};RESTART_DURABILITY_UNVERIFIED`;

  if (primaryDbStatus === 'INVALID' || primaryDbStatus === 'NOT_READ_WRITE' ||
      transactionalDbStatus === 'INVALID' || transactionalDbStatus === 'NOT_READ_WRITE') {
    healthReport.status = 'CRITICAL';
  } else {
    // A missing file or an unverified restart-persistence mechanism is degraded,
    // never reported as a mounted persistent volume.
    if (healthReport.status !== 'CRITICAL') healthReport.status = 'DEGRADED';
  }

  // 3. Verify public key verification cache file structure
  if (
    fs.existsSync('src/db/wise-public-key.pem') ||
    fs.existsSync('./wise-public-key.pem') ||
    fs.existsSync('config/wise-public-key.pem')
  ) {
    healthReport.modules.cryptoCertificates.status = 'PUBLIC_KEY_FILE_PRESENT_UNVALIDATED';
  } else {
    if (healthReport.status !== 'CRITICAL') {
      healthReport.status = 'DEGRADED';
    }
    healthReport.modules.cryptoCertificates.status = 'PUBLIC_KEY_FILE_MISSING';
  }

  const httpStatus = healthReport.status === 'CRITICAL' ? 500 : 200;
  return res.status(httpStatus).json(healthReport);
}
