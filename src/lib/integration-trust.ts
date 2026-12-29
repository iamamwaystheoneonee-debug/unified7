import { createHash, createPrivateKey, createPublicKey, randomUUID, sign } from 'node:crypto';
import { INTEGRATION_API_SCOPES } from './integration-api-keys.js';

export interface IntegrationTrustGrant {
  id: string;
  userId: string;
  name: string;
  scopes: string[];
  audienceOrigin?: string;
  expiresAt: string;
  revokedAt: string | null;
}

function canonicalOrigin(value: string): string {
  const parsed = new URL(value);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('TRUST_AUDIENCE_NOT_APPROVED');
  }
  return parsed.origin;
}

function keyInfo(privateKeyPem: string) {
  try {
    const privateKey = createPrivateKey(privateKeyPem);
    if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('unsupported');
    const publicKey = createPublicKey(privateKey);
    const jwk = publicKey.export({ format: 'jwk' });
    const thumbprint = createHash('sha256').update(JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x })).digest('base64url');
    return { privateKey, jwk, thumbprint };
  } catch {
    throw new Error('TRUST_SIGNING_KEY_INVALID');
  }
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function createIntegrationTrustReceipt(input: {
  privateKeyPem: string;
  issuer: string;
  grant: IntegrationTrustGrant;
  now?: number;
}): { token: string; keyId: string; expiresAt: string } {
  const now = input.now ?? Date.now();
  let issuer: string;
  try { issuer = canonicalOrigin(input.issuer); } catch { throw new Error('TRUST_ISSUER_MUST_USE_HTTPS'); }
  if (!input.grant.audienceOrigin) throw new Error('TRUST_AUDIENCE_NOT_APPROVED');
  const audience = canonicalOrigin(input.grant.audienceOrigin);
  const expiresAtMs = Date.parse(input.grant.expiresAt);
  if (input.grant.revokedAt || !Number.isFinite(expiresAtMs) || expiresAtMs <= now) throw new Error('TRUST_GRANT_INACTIVE');
  if (!input.grant.scopes.length || input.grant.scopes.some(scope => !(INTEGRATION_API_SCOPES as readonly string[]).includes(scope))) {
    throw new Error('API_SCOPE_NOT_ALLOWED');
  }
  const { privateKey, thumbprint } = keyInfo(input.privateKeyPem);
  const keyId = thumbprint;
  const header = encode({ alg: 'EdDSA', typ: 'JWT', kid: keyId });
  const iat = Math.floor(now / 1000);
  const payload = encode({
    iss: issuer,
    sub: createHash('sha256').update(`${audience}\0${input.grant.userId}`).digest('base64url'),
    aud: audience,
    client_id: input.grant.id,
    scope: [...new Set(input.grant.scopes)].sort(),
    iat,
    exp: iat + 300,
    jti: randomUUID()
  });
  const unsigned = `${header}.${payload}`;
  const signature = sign(null, Buffer.from(unsigned), privateKey).toString('base64url');
  return { token: `${unsigned}.${signature}`, keyId, expiresAt: new Date((iat + 300) * 1000).toISOString() };
}

export function getIntegrationTrustJwks(privateKeyPem: string): { keys: Array<Record<string, string>> } {
  const { jwk, thumbprint } = keyInfo(privateKeyPem);
  return { keys: [{ kty: jwk.kty!, crv: jwk.crv!, x: jwk.x!, use: 'sig', alg: 'EdDSA', kid: thumbprint }] };
}
