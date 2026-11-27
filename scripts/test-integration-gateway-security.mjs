import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const gateway = await readFile(new URL("../api/integration-gateway.ts", import.meta.url), "utf8");
const server = await readFile(new URL("../server.ts", import.meta.url), "utf8");

assert.match(gateway, /integrationGatewayRouter\.use\(authenticateSession\)/, "gateway must authenticate sessions");
assert.match(gateway, /integrationGatewayRouter\.get\('\/api\/integrations\/coinbase\/accounts'/, 'Coinbase accounts route must be GET only');
assert.match(gateway, /COINBASE_OWNER_BINDING_REQUIRED/, 'Coinbase must require owner binding');
assert.match(gateway, /COINBASE_CDP_ES256_CREDENTIALS_REQUIRED/, 'Coinbase must reject legacy HMAC keys in gateway');
assert.match(gateway, /path: '\/api\/v3\/brokerage\/accounts'/, 'Coinbase adapter must use the read-only accounts endpoint');
assert.match(gateway, /externalAccountsVerified:\\s*true/, 'successful Coinbase account response must be explicitly marked');
assert.match(gateway, /moneyMovementEnabled:\\s*false/, 'Coinbase adapter must not enable money movement');
assert.match(gateway, /if \(!req\.user\?\.id\)/, "gateway must reject unauthenticated requests");
assert.match(gateway, /integrationGatewayRouter\.get\('\/api\/integrations\/registry'/, "registry must be read-only GET");
assert.match(gateway, /adapterId:\s*'wise-readonly-balances'/, "Wise read-only adapter must be listed");
assert.match(gateway, /adapterId:\s*'coinbase-readonly-accounts'/, "Coinbase read-only adapter must be listed");
assert.match(gateway, /Only the Wise and Coinbase read-only adapters are registered/, "registry must not overstate adapter coverage");
assert.match(gateway, /permission:\s*'R1'/, "Wise adapter must be read-only");
assert.match(gateway, /WISE_OWNER_BINDING_REQUIRED/, "Wise balances must require explicit owner binding");
assert.match(gateway, /WISE_CREDENTIALS_NOT_CONFIGURED/, "Wise balances must fail closed without server credentials");
assert.match(gateway, /fetchWiseLiveBalances\(\)/, "Wise adapter must use the existing server-side provider client");
assert.match(gateway, /integrationGatewayRouter\.get\('\/api\/integrations\/wise\/balances'/, "Wise balance route must be GET only");
assert.match(gateway, /executionAvailable:\s*false/, "provider execution must remain disabled");
assert.match(gateway, /defaultPermission:\s*'DENY'/, "default adapter permission must deny");
assert.match(gateway, /secretsReturned:\s*false/, "secrets must never be returned");
assert.match(gateway, /arbitraryProviderUrlsAccepted:\s*false/, "arbitrary provider URLs must not be accepted");
assert.match(gateway, /status\(501\)\.json/, "unregistered operations must fail closed");
assert.match(gateway, /executed:\s*false/, "denied operation must explicitly report not executed");
assert.doesNotMatch(gateway, /fetch\s*\(|axios\.|https?:\/\//, "gateway must not perform arbitrary outbound provider requests");
assert.match(server, /import \{ integrationGatewayRouter \} from '\.\/api\/integration-gateway\.js';/, "server must import gateway");
assert.match(server, /app\.use\(integrationGatewayRouter\)/, "server must mount gateway");

console.log("PASS: authenticated integration gateway and owner-bound Wise read-only invariants");
