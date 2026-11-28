import assert from 'node:assert/strict';
import { getPostgresConfig } from '../src/db/postgres.js';

const missing = getPostgresConfig({});
assert.throws(() => getPostgresConfig({}), /PostgreSQL is not configured/);

const config = getPostgresConfig({
  UNIFIED7_DATABASE_URL: 'postgresql://unified7:example@localhost:5432/unified7',
  UNIFIED7_PG_POOL_MAX: '8',
  PGSSLMODE: 'require'
});
assert.equal(config.max, 8);
assert.equal(config.application_name, 'unified7');
assert.equal(config.ssl && typeof config.ssl, 'object');
assert.throws(() => getPostgresConfig({
  DATABASE_URL: 'postgresql://localhost/unified7',
  UNIFIED7_PG_POOL_MAX: '0'
}), /between 1 and 20/);
console.log('PostgreSQL configuration tests passed. No network connection was opened.');
