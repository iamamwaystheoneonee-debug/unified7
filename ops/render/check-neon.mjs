// Read-only provisioning check. Uses only explicitly supplied PG settings.
// Run from the target network before routing the service or importing any data.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

function check() {
  const { PGHOST, PGDATABASE, PGUSER, PGPASSWORD, PGPORT = '5432',
    PGSSLROOTCERT = '/etc/ssl/certs/ca-certificates.crt' } = process.env;
  if (!/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(PGHOST || '') ||
      PGHOST.includes('-pooler.') || PGPORT !== '5432' ||
      !/^[a-zA-Z0-9_-]+$/.test(PGDATABASE || '') || !PGUSER || !PGPASSWORD ||
      !existsSync(PGSSLROOTCERT)) return 'TARGET_CONFIGURATION_REQUIRED';
  const result = spawnSync('psql', ['-XqAtw', '-v', 'ON_ERROR_STOP=1'], {
    encoding: 'utf8', timeout: 25000, maxBuffer: 8192,
    env: { PATH: process.env.PATH, PGHOST, PGDATABASE, PGUSER, PGPASSWORD, PGPORT,
      PGSSLROOTCERT, PGSSLMODE: 'verify-full', PGCONNECT_TIMEOUT: '12',
      PGOPTIONS: '-c default_transaction_read_only=on -c statement_timeout=8000' },
    input: `BEGIN READ ONLY;
      SELECT CASE WHEN pg_is_in_recovery() THEN 'REPLICA'
        WHEN NOT has_schema_privilege(current_user,'public','USAGE') THEN 'NO_SCHEMA_ACCESS'
        WHEN EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_'
          AND c.relkind IN ('r','p','v','m','f','S')) THEN 'EXISTING_OBJECTS_STOP'
        WHEN NOT has_schema_privilege(current_user,'public','CREATE') THEN 'PROVISIONING_ROLE_REQUIRED'
        ELSE 'TLS_VERIFIED_NO_USER_RELATIONS' END;
      ROLLBACK;`
  });
  if (result.status !== 0) return 'PRIVATE_CONNECTION_CHECK_FAILED';
  const response = result.stdout.trim();
  if (response === 'TLS_VERIFIED_NO_USER_RELATIONS') return null;
  return ['REPLICA','NO_SCHEMA_ACCESS','EXISTING_OBJECTS_STOP','PROVISIONING_ROLE_REQUIRED'].includes(response)
    ? response : 'UNEXPECTED_RESPONSE';
}

try {
  const error = check();
  if (error) { console.error(error); process.exitCode = 1; }
  else console.log('TLS verified. No user relations detected. Verify project identity and backup policy independently.');
} catch { console.error('PRIVATE_CONNECTION_CHECK_FAILED'); process.exitCode = 1; }
