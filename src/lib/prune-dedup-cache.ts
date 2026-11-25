
function getSqliteDbClass(): any {
  // Never replace persistent webhook idempotency storage with a no-op mock.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const sqlite3 = require('sqlite3');
  if (!sqlite3?.Database) throw new Error('Native sqlite3 Database implementation unavailable.');
  return sqlite3.Database;
}

export async function pruneWebhookDeduplicationCache(dbPath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const DbClass = getSqliteDbClass();
    if (!DbClass) return reject(new Error('Native SQLite driver unavailable; pruning was not run.'));
    // Open the persistent database safely on your Render /data volume
    const db = new DbClass(dbPath);

    db.serialize(() => {
      // Ensure table exists so pruning executes smoothly
      db.run(`CREATE TABLE IF NOT EXISTS wise_processed_events (
        event_id TEXT PRIMARY KEY,
        event_type TEXT,
        received_at TEXT NOT NULL DEFAULT (datetime('now'))
      );`);

      // Begin an isolated transaction block
      db.run('BEGIN TRANSACTION;');

      // Delete only the tracking tokens older than 30 days
      db.run(
        `DELETE FROM wise_processed_events 
         WHERE received_at < datetime('now', '-30 days');`,
        function (this: any, err: Error | null) {
          if (err) {
            db.run('ROLLBACK;');
            db.close();
            return reject(err);
          }

          const rowsDeleted = this.changes || 0;
          db.run('COMMIT;', (commitErr: Error | null) => {
            db.close();
            if (commitErr) return reject(commitErr);
            resolve(rowsDeleted);
          });
        }
      );
    });
  });
}
