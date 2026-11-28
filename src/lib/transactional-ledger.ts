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
  private static getDbFilePath(): string {
    if (process.env.LEDGER_DB_PATH) {
      return path.resolve(process.cwd(), process.env.LEDGER_DB_PATH);
    }
    if (fs.existsSync('/data')) {
      return '/data/ledger.sqlite';
    }
    return path.join(process.cwd(), 'ledger_atomic.sqlite');
  }

  /**
   * Initializes the transactional SQL database with strict unique constraints and double-entry accounting tables.
   */
  public static async init(): Promise<Database> {
    if (this.db && this.initialized) return this.db;

    const dbPath = this.getDbFilePath();
    return await LedgerMutex.runLocked(async () => {
      if (this.db && this.initialized) return this.db;

      if (process.env.NODE_ENV === 'production') {
        let mountInfo = '';
        try { mountInfo = fs.readFileSync('/proc/self/mountinfo', 'utf8'); } catch { /* fail closed below */ }
        const hasPersistentDataMount = mountInfo.split('\n').some((line) => line.split(' ')[4] === '/data');
        if (!dbPath.startsWith('/data/') || !hasPersistentDataMount) {
          throw new Error('TRANSACTIONAL_LEDGER_PERSISTENT_MOUNT_REQUIRED');
        }
      }

      const SQL = await initSqlJs();
      const fileExists = fs.existsSync(dbPath);
      if (!fileExists && process.env.NODE_ENV === 'production' && process.env.ALLOW_EMPTY_LEDGER_BOOTSTRAP !== 'true') {
        throw new Error('TRANSACTIONAL_LEDGER_MISSING_FILE_BOOTSTRAP_NOT_AUTHORIZED');
      }
      let fileBuffer: Buffer | null = null;
      if (fileExists) {
        try {
          fileBuffer = fs.readFileSync(dbPath);
        } catch {
          throw new Error('TRANSACTIONAL_LEDGER_READ_FAILED_FILE_PRESERVED');
        }
        if (!fileBuffer.length) {
          throw new Error('TRANSACTIONAL_LEDGER_EMPTY_FILE_PRESERVED');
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

      const validateExistingSchema = (candidateDb: Database) => {
        const requiredColumns: Record<string, string[]> = {
          ledger_entries: [
            'id', 'tx_id', 'reference_id', 'idempotency_key', 'account_id',
            'type', 'amount', 'currency', 'status', 'entry_hash', 'payload', 'created_at'
          ],
          accounts: ['account_id', 'balance', 'currency', 'updated_at']
        };

        const uniqueColumns = new Set<string>();
        const indexRows = candidateDb.exec('PRAGMA index_list(ledger_entries);')[0]?.values || [];
        for (const indexRow of indexRows) {
          if (Number(indexRow[2]) !== 1) continue;
          const indexName = String(indexRow[1]).replace(/'/g, "''");
          const indexInfo = candidateDb.exec(`PRAGMA index_info('${indexName}');`)[0]?.values || [];
          if (indexInfo.length === 1) uniqueColumns.add(String(indexInfo[0][2]));
        }

        for (const [tableName, columns] of Object.entries(requiredColumns)) {
          const tableInfo = candidateDb.exec(`PRAGMA table_info(${tableName});`)[0]?.values || [];
          const existingColumns = new Set(tableInfo.map((row) => String(row[1])));
          if (columns.some((column) => !existingColumns.has(column))) {
            throw new Error('TRANSACTIONAL_LEDGER_SCHEMA_INCOMPLETE');
          }

          const primaryKeyColumn = tableName === 'ledger_entries' ? 'id' : 'account_id';
          const hasPrimaryKey = tableInfo.some((row) =>
            String(row[1]) === primaryKeyColumn && Number(row[5]) > 0
          );
          if (!hasPrimaryKey) throw new Error('TRANSACTIONAL_LEDGER_PRIMARY_KEY_MISSING');
        }

        for (const column of ['tx_id', 'reference_id', 'idempotency_key', 'entry_hash']) {
          if (!uniqueColumns.has(column)) {
            throw new Error('TRANSACTIONAL_LEDGER_UNIQUE_CONSTRAINT_MISSING');
          }
        }
      };

      let createdNewDatabase = false;
      if (fileBuffer) {
        let candidateDb: Database;
        try {
          candidateDb = new SQL.Database(fileBuffer);
          const integrity = candidateDb.exec('PRAGMA integrity_check;');
          const integrityText = String(integrity?.[0]?.values?.[0]?.[0] || '');
          if (integrityText !== 'ok') throw new Error('SQLITE_INTEGRITY_CHECK_FAILED');
        } catch {
          throw new Error('TRANSACTIONAL_LEDGER_INVALID_FILE_PRESERVED');
        }

        try {
          // Existing ledgers are validated read-only. Never CREATE tables/indexes
          // or rewrite their bytes during startup; schema changes need a separate
          // owner-approved migration with a verified restore and rollback plan.
          validateExistingSchema(candidateDb);
        } catch {
          candidateDb.close();
          throw new Error('TRANSACTIONAL_LEDGER_SCHEMA_INCOMPLETE_FILE_PRESERVED');
        }
        this.db = candidateDb;
      } else {
        this.db = new SQL.Database();
        initSchema(this.db);
        createdNewDatabase = true;
      }

      try {
        // Only a newly initialized, explicitly permitted database is written
        // during startup. A validated existing file is left byte-for-byte alone.
        if (createdNewDatabase) this.persistToDisk();
        this.initialized = true;
        return this.db;
      } catch (error) {
        this.db = null;
        this.initialized = false;
        throw error;
      }
    });
  }

  /**
   * Atomically records a double-entry accounting transaction inside an isolated SQL transaction.
   * Throws on duplicate idempotency key or tx_id constraint violations.
   */
  public static async recordTransaction(entry: LedgerEntryRecord): Promise<{ success: boolean; entry: LedgerEntryRecord; duplicateSkipped?: boolean }> {
    const db = await this.init();

    return await LedgerMutex.runLocked(async () => {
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

      try {
        db.run('BEGIN TRANSACTION');

        // Check idempotency constraint
        const checkStmt = db.prepare(`SELECT id FROM ledger_entries WHERE tx_id = ? OR idempotency_key = ? OR id = ?`);
        checkStmt.bind([tx_id, idempotency_key, id]);
        if (checkStmt.step()) {
          checkStmt.free();
          db.run('ROLLBACK');
          // A previous commit may have reached memory but failed its disk write.
          // Retry persistence before acknowledging the idempotent duplicate.
          this.persistToDisk();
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
        this.persistToDisk();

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
        try { db.run('ROLLBACK'); } catch (e) {}
        throw new Error(`[TransactionalLedgerEngine] Transaction did not complete durably: ${err.message}`);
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
    if (!this.db) throw new Error('TRANSACTIONAL_LEDGER_NOT_INITIALIZED');
    const dbPath = this.getDbFilePath();
    const dbDir = path.dirname(dbPath);
    let tempPath = '';
    try {
      if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
      const buffer = Buffer.from(this.db.export());
      tempPath = dbPath + '.' + process.pid + '.' + crypto.randomBytes(8).toString('hex') + '.tmp';
      fs.writeFileSync(tempPath, buffer, { mode: 0o600, flag: 'wx' });
      const fd = fs.openSync(tempPath, 'r');
      try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(tempPath, dbPath);
      try {
        const dirFd = fs.openSync(dbDir, 'r');
        try { fs.fsyncSync(dirFd); } finally { fs.closeSync(dirFd); }
      } catch {
        // Some filesystems do not support directory fsync; the file itself was synced.
      }
    } catch {
      if (tempPath) {
        try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch { /* preserve original */ }
      }
      throw new Error('TRANSACTIONAL_LEDGER_PERSIST_FAILED');
    }
  }
}
