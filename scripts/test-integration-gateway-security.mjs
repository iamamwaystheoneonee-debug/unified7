import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const gateway = await readFile(new URL("../api/integration-gateway.ts", import.meta.url), "utf8");
const server = await readFile(new URL("../server.ts", import.meta.url), "utf8");

assert.match(gateway, /integrationGatewayRouter\.use\(authenticateSession\)/, "gateway must authenticate sessions");
assert.match(gateway, /if \(!req\.user\?\.id\)/, "gateway must reject unauthenticated requests");
assert.match(gateway, /GET|integrationGatewayRouter\.get\('\/api\/integrations\/registry'/, "registry must be read-only GET");
assert.match(gateway, /registeredAdapters:\s*\[\]/, "no provider adapter may be implied as connected");
assert.match(gateway, /executionAvailable:\s*false/, "provider execution must remain disabled");
assert.match(gateway, /defaultPermission:\s*'DENY'/, "default adapter permission must deny");
assert.match(gateway, /secretsReturned:\s*false/, "secrets must never be returned");
assert.match(gateway, /arbitraryProviderUrlsAccepted:\s*false/, "arbitrary provider URLs must not be accepted");
assert.match(gateway, /status\(501\)\.json/, "unregistered operations must fail closed");
assert.match(gateway, /executed:\s*false/, "denied operation must explicitly report not executed");
assert.doesNotMatch(gateway, /fetch\s*\(|axios\.|https?:\/\//, "gateway must not perform outbound provider requests");
assert.match(server, /import \{ integrationGatewayRouter \} from '\.\/api\/integration-gateway\.js';/, "server must import gateway");
assert.match(server, /app\.use\(integrationGatewayRouter\)/, "server must mount gateway");

console.log("PASS: authenticated integration gateway fail-closed invariants");
