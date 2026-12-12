import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

export const INTEGRATION_API_SCOPES = ['profile:read', 'wallets:read', 'transactions:read'] as const;
export type IntegrationApiScope = typeof INTEGRATION_API_SCOPES[number];

export interface IntegrationApiCredentialSecret {
  id: string;
  token: string;
  tokenHash: string;
}

export function createIntegrationApiKey(): IntegrationApiCredentialSecret {
  const token = 'u7_api_' + randomBytes(32).toString('base64url');
  return {
    id: randomUUID(),
    token,
    tokenHash: createHash('sha256').update(token).digest('hex')
  };
}

export function hashIntegrationApiKey(token: string): string | null {
  if (typeof token !== 'string' || !/^u7_api_[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return createHash('sha256').update(token).digest('hex');
}

export function isIntegrationApiKeyActive(
  credential: { tokenHash: string; expiresAt: string; revokedAt: string | null },
  token: string,
  now = Date.now()
): boolean {
  const candidate = hashIntegrationApiKey(token);
  if (!candidate || !/^[a-f0-9]{64}$/.test(credential.tokenHash)) return false;
  const expectedBytes = Buffer.from(credential.tokenHash, 'hex');
  const candidateBytes = Buffer.from(candidate, 'hex');
  if (!timingSafeEqual(expectedBytes, candidateBytes)) return false;
  const expiresAt = Date.parse(credential.expiresAt);
  return credential.revokedAt === null && Number.isFinite(expiresAt) && expiresAt > now;
}

export function normalizeIntegrationApiScopes(scopes: unknown): IntegrationApiScope[] {
  if (!Array.isArray(scopes) || scopes.length === 0) throw new Error('API_SCOPES_REQUIRED');
  const normalized = [...new Set(scopes.map(scope => String(scope)))].sort();
  if (normalized.some(scope => !(INTEGRATION_API_SCOPES as readonly string[]).includes(scope))) {
    throw new Error('API_SCOPE_NOT_ALLOWED');
  }
  return normalized as IntegrationApiScope[];
}
