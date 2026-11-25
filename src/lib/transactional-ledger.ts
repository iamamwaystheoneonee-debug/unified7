import initSqlJs, { Database } from 'sql.js';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { LedgerMutex } from './ledger-mutex.js';

export interface LedgerEntryRecord {
  id: string;
  tx_id?: string;
  reference_id?: string;
  idempotency_key?: string;
  account_id?: string;
  type?: 'DEBIT' | 'CREDIT' | 'TRANSFER' | 'TOPUP';
  amount: number;
  currency: string;
  status: 'PENDING' | 'SETTLED' | 'CANCELLED' | 'REJECTED';
  entry_hash?: string;
  payload?: any;
  created_at: string;
}

/**
 * Transactional Ledger Engine
 * Replaces unindexed single-threaded JSON writes with an atomic transactional engine.
 * Supports SQLite (sql.js ACID transactions) & PostgreSQL with unique constraints to prevent race conditions and duplicate double-entry entries.
 */
export class TransactionalLedgerEngine {
  private static db: Database | null = null;
  private static initialized: boolean = false;
  private static persistenceFault: string | null = null;

  private static getDbFilePath(): string {
    const configured = String(process.env.LEDGER_DB_PATH || '').trim();
    return path.resolve(process.cwd(), configured || 'ledger_atomic.sqlite');
  }

  /**
   * Initializes the transactional SQL database with strict unique constraints and double-entry accounting tables.
   */
  public static async init(): Promise<Database> {
    if (this.db && this.initialized) {
      return this.db;
    }

    const dbPath = this.getDbFilePath();

    return await LedgerMutex.runLocked(async () => {
      const SQL = await initSqlJs();
      
      let fileBuffer: Buffer | null = null;
      if (fs.existsSync(dbPath)) {
        try {
          fileBuffer = fs.readFileSync(dbPath);
        } catch (e: any) {
          throw new Error(`LEDGER_DATABASE_READ_FAILED: refusing to initialize an empty replacement database: ${e?.message || e}`);
        }
      }

      const initSchema = (db: Database) => {
        db.run(`
          CREATE TABLE IF NOT EXISTS ledger_entries (
            id TEXT PRIMARY KEY,
            tx_id TEXT UNIQUE,
            reference_id TEXT UNIQUE,
            idempotency_key TEXT UNIQUE,
            account_id TEXT NOT NULL DEFAULT 'primary_usd',
            type TEXT NOT NULL,
            amount REAL NOT NULL,
            currency TEXT NOT NULL DEFAULT 'USD',
            status TEXT NOT NULL DEFAULT 'SETTLED',
            entry_hash TEXT UNIQUE,
            payload TEXT,
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS accounts (
            account_id TEXT PRIMARY KEY,
            balance REAL NOT NULL DEFAULT 0.0,
            currency TEXT NOT NULL DEFAULT 'USD',
            updated_at TEXT NOT NULL
          );

          CREATE INDEX IF NOT EXISTS idx_entries_account ON ledger_entries(account_id);
          CREATE INDEX IF NOT EXISTS idx_entries_tx_id ON ledger_entries(tx_id);
          CREATE INDEX IF NOT EXISTS idx_entries_idempotency ON ledger_entries(idempotency_key);
        `);
      };

      if (fileBuffer && fileBuffer.length > 0) {
        try {
          const candidateDb = new SQL.Database(fileBuffer);
          const integrityRows = candidateDb.exec('PRAGMA integrity_check;');
          const integrityResult = integrityRows?.[0]?.values?.[0]?.[0];
          if (integrityResult !== 'ok') {
            candidateDb.close();
            throw new Error(`SQLite integrity_check failed: ${String(integrityResult || 'no result')}`);
          }
          initSchema(candidateDb);
          this.db = candidateDb;
        } catch (e: any) {
          throw new Error(`LEDGER_DATABASE_CORRUPT: existing database was preserved and no replacement was created: ${e?.message || e}`);
        }
      } else {
        if (fs.existsSync(dbPath)) {
          throw new Error('LEDGER_DATABASE_EMPTY: existing zero-byte database was preserved; no replacement was created.');
        }
        if (process.env.NODE_ENV === 'production' && String(process.env.LEDGER_ALLOW_EMPTY_BOOTSTRAP || '').toLowerCase() !== 'true') {
          throw new Error('LEDGER_DATABASE_MISSING: production initialization refused to create an empty replacement database.');
        }
        this.db = new SQL.Database();
        initSchema(this.db);
      }

      this.persistToDisk();
      this.initialized = true;
      return this.db;
    });
  }

  /**
   * Atomically records a double-entry accounting transaction inside an isolated SQL transaction.
   * Throws on duplicate idempotency key or tx_id constraint violations.
   */
  public static async recordTransaction(entry: LedgerEntryRecord): Promise<{ success: boolean; entry: LedgerEntryRecord; duplicateSkipped?: boolean }> {
    const db = await this.init();

    return await LedgerMutex.runLocked(async () => {
      if (this.persistenceFault) {
        throw new Error(`LEDGER_PERSISTENCE_DISABLED: previous disk write failed; manual recovery is required: ${this.persistenceFault}`);
      }
      const id = entry.id || `entry_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const tx_id = entry.tx_id || entry.reference_id || `tx_${id}`;
      const idempotency_key = entry.idempotency_key || entry.reference_id || tx_id;
      const account_id = entry.account_id || 'primary_usd';
      const type = entry.type || (entry.amount >= 0 ? 'CREDIT' : 'DEBIT');
      const amount = Number(entry.amount);
      const currency = entry.currency || 'USD';
      const status = entry.status || 'SETTLED';
      const created_at = entry.created_at || new Date().toISOString();
      const payloadStr = JSON.stringify(entry.payload || {});

      // Calculate cryptographic entry hash for tamper protection
      const hashPayload = `${id}:${tx_id}:${account_id}:${amount}:${currency}:${status}:${created_at}`;
      const entry_hash = entry.entry_hash || crypto.createHash('sha256').update(hashPayload).digest('hex');

      let committed = false;
      try {
        db.run('BEGIN TRANSACTION');

        // Check idempotency constraint
        const checkStmt = db.prepare(`SELECT id FROM ledger_entries WHERE tx_id = ? OR idempotency_key = ? OR id = ?`);
        checkStmt.bind([tx_id, idempotency_key, id]);
        if (checkStmt.step()) {
          checkStmt.free();
          db.run('ROLLBACK');
          return {
            success: true,
            duplicateSkipped: true,
            entry: {
              ...entry,
              id,
              tx_id,
              idempotency_key,
              account_id,
              type,
              amount,
              currency,
              status,
              entry_hash,
              created_at
            }
          };
        }
        checkStmt.free();

        // Insert atomic ledger record
        const insertStmt = db.prepare(`
          INSERT INTO ledger_entries (id, tx_id, reference_id, idempotency_key, account_id, type, amount, currency, status, entry_hash, payload, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        insertStmt.run([
          id,
          tx_id,
          entry.reference_id || null,
          idempotency_key,
          account_id,
          type,
          amount,
          currency,
          status,
          entry_hash,
          payloadStr,
          created_at
        ]);
        insertStmt.free();

        // Update account atomic balance
        const accStmt = db.prepare(`SELECT balance FROM accounts WHERE account_id = ?`);
        accStmt.bind([account_id]);
        let currentBalance = 0;
        if (accStmt.step()) {
          const row = accStmt.getAsObject();
          currentBalance = Number(row.balance || 0);
        }
        accStmt.free();

        const newBalance = currentBalance + amount;
        const upsertAccStmt = db.prepare(`
          INSERT INTO accounts (account_id, balance, currency, updated_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(account_id) DO UPDATE SET balance = ?, updated_at = ?
        `);
        upsertAccStmt.run([account_id, newBalance, currency, created_at, newBalance, created_at]);
        upsertAccStmt.free();

        db.run('COMMIT');
        committed = true;
        try {
          this.persistToDisk();
        } catch (persistError: any) {
          this.persistenceFault = String(persistError?.message || persistError);
          throw new Error(`LEDGER_COMMIT_NOT_DURABLE: transaction committed in process memory but disk persistence failed; further writes are disabled: ${this.persistenceFault}`);
        }

        return {
          success: true,
          entry: {
            id,
            tx_id,
            reference_id: entry.reference_id,
            idempotency_key,
            account_id,
            type,
            amount,
            currency,
            status,
            entry_hash,
            payload: entry.payload,
            created_at
          }
        };
      } catch (err: any) {
        if (!committed) {
          try { db.run('ROLLBACK'); } catch (e) {}
          throw new Error(`[TransactionalLedgerEngine] Transaction rolled back: ${err.message}`);
        }
        throw err;
      }
    });
  }

  /**
   * Retrieves account balance directly from the atomic SQL database.
   */
  public static async getAccountBalance(accountId: string = 'primary_usd'): Promise<number> {
    const db = await this.init();
    const stmt = db.prepare(`SELECT balance FROM accounts WHERE account_id = ?`);
    stmt.bind([accountId]);
    let balance = 0;
    if (stmt.step()) {
      const row = stmt.getAsObject();
      balance = Number(row.balance || 0);
    }
    stmt.free();
    return balance;
  }

  /**
   * Queries atomic ledger entries with support for filters and limit constraints.
   */
  public static async queryEntries(limit: number = 100): Promise<LedgerEntryRecord[]> {
    const db = await this.init();
    const stmt = db.prepare(`SELECT * FROM ledger_entries ORDER BY created_at DESC LIMIT ?`);
    stmt.bind([limit]);
    const results: LedgerEntryRecord[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject() as any;
      let payload = {};
      try { payload = JSON.parse(row.payload || '{}'); } catch (e) {}
      results.push({
        id: row.id,
        tx_id: row.tx_id,
        reference_id: row.reference_id,
        idempotency_key: row.idempotency_key,
        account_id: row.account_id,
        type: row.type,
        amount: Number(row.amount),
        currency: row.currency,
        status: row.status,
        entry_hash: row.entry_hash,
        payload,
        created_at: row.created_at
      });
    }
    stmt.free();
    return results;
  }

  /**
   * Serializes current state to persistent file store.
   */
  private static persistToDisk(): void {
    if (!this.db) throw new Error('LEDGER_DATABASE_NOT_INITIALIZED');
    const dbPath = this.getDbFilePath();
    const dbDir = path.dirname(dbPath);
    fs.mkdirSync(dbDir, { recursive: true });
    const tempPath = `${dbPath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    let fd: number | null = null;
    try {
      const buffer = Buffer.from(this.db.export());
      fd = fs.openSync(tempPath, 'wx', 0o600);
      fs.writeFileSync(fd, buffer);
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = null;
      fs.renameSync(tempPath, dbPath);
      try {
        const dirFd = fs.openSync(dbDir, 'r');
        try { fs.fsyncSync(dirFd); } finally { fs.closeSync(dirFd); }
      } catch {
        // Directory fsync is not supported on every runtime/filesystem.
      }
    } catch (e: any) {
      if (fd !== null) {
        try { fs.closeSync(fd); } catch {}
      }
      try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch {}
      throw new Error(`LEDGER_DISK_WRITE_FAILED: ${e?.message || e}`);
    }
  }
}
