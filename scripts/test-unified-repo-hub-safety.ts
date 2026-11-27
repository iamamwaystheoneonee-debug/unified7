import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Regression guard: imported Unified6 snapshots are historical/reference data.
// They must never be applied over the live wallet/fiat state from this UI.
const source = readFileSync(resolve(process.cwd(), 'src/components/UnifiedRepoHub.tsx'), 'utf8');

assert.equal(source.includes('GITHUB_REAL_HOLDINGS'), false,
  'UnifiedRepoHub must not import or apply static historical holdings.');
assert.equal(source.includes('GITHUB_REAL_CASH_BALANCE'), false,
  'UnifiedRepoHub must not apply static historical cash balances.');
assert.equal(source.includes('onUpdateHoldings(GITHUB_REAL_HOLDINGS)'), false,
  'Imported holdings must never overwrite the active portfolio.');
assert.equal(source.includes('onUpdateUsdBalance(GITHUB_REAL_CASH_BALANCE)'), false,
  'Imported cash must never overwrite the active fiat balance.');
assert.equal(source.includes('ms_live_'), false,
  'No provider credential-like literal may be embedded in the UI component.');
assert.equal(source.includes("sovPin: '"), false,
  'No terminal PIN literal may be embedded in the UI component.');
assert.equal(source.includes("localStorage.setItem('cb_unified_prod_credentials'"), false,
  'Credential-shaped UI state must not be persisted back to browser local storage.');
assert.match(source, /Imported Unified6 holdings are reference metadata, not verified balances/,
  'The UI must clearly distinguish imported reference data from verified live balances.');
assert.match(source, /No credentials were changed/,
  'The local credential control must not claim to configure production secrets.');

console.log('PASS: UnifiedRepoHub cannot overwrite live portfolio state with imported reference snapshots or simulate production credential activation.');
