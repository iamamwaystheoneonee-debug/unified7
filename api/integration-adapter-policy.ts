import { timingSafeEqual } from 'node:crypto';

export const INTEGRATION_READ_ONLY_ACTIONS = new Set([
  'system.health.read',
  'provider.status.read',
  'asset.observations.read',
  'workflow.run.status.read'
]);

export type IntegrationEnvelope = {
  schema_version: '1';
  request_id: string;
  idempotency_key: string;
  actor: { type: 'service'; id: 'activepieces-adapter' };
  action: string;
  resource: { type: string; id: string };
  requested_at: string;
  parameters: Record<string, unknown>;
};

export type AdapterDecision =
  | { allowed: true; envelope: IntegrationEnvelope }
  | { allowed: false; code: 'ADAPTER_NOT_CONFIGURED' | 'UNAUTHORIZED' | 'INVALID_ENVELOPE' | 'ACTION_NOT_ALLOWED' | 'REQUEST_EXPIRED' };

function constantTimeTextEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

/**
 * Validates a bearer token without logging or returning credential material.
 * Callers must obtain expectedToken from a secret manager/environment, never a request field.
 */
export function verifyIntegrationBearerToken(authorization: unknown, expectedToken: string): boolean {
  if (typeof expectedToken !== 'string' || expectedToken.length < 32) return false;
  if (typeof authorization !== 'string') return false;
  const match = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(authorization);
  if (!match) return false;
  return constantTimeTextEqual(match[1], expectedToken);
}

export function validateIntegrationEnvelope(
  input: unknown,
  nowMs = Date.now(),
  maxAgeMs = 5 * 60 * 1000
): AdapterDecision {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { allowed: false, code: 'INVALID_ENVELOPE' };
  }
  const value = input as Record<string, unknown>;
  const actor = value.actor as Record<string, unknown> | null;
  const resource = value.resource as Record<string, unknown> | null;
  const parameters = value.parameters;

  if (
    value.schema_version !== '1' ||
    typeof value.request_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(value.request_id) ||
    typeof value.idempotency_key !== 'string' || !/^[A-Za-z0-9._:-]{16,128}$/.test(value.idempotency_key) ||
    !actor || actor.type !== 'service' || actor.id !== 'activepieces-adapter' ||
    typeof value.action !== 'string' ||
    !resource || typeof resource.type !== 'string' || resource.type.length < 1 || resource.type.length > 80 ||
    typeof resource.id !== 'string' || resource.id.length < 1 || resource.id.length > 160 ||
    typeof value.requested_at !== 'string' ||
    !parameters || typeof parameters !== 'object' || Array.isArray(parameters)
  ) {
    return { allowed: false, code: 'INVALID_ENVELOPE' };
  }

  if (!INTEGRATION_READ_ONLY_ACTIONS.has(value.action)) {
    return { allowed: false, code: 'ACTION_NOT_ALLOWED' };
  }

  const requestedAt = Date.parse(value.requested_at);
  if (!Number.isFinite(requestedAt) || requestedAt > nowMs + 30_000 || nowMs - requestedAt > maxAgeMs) {
    return { allowed: false, code: 'REQUEST_EXPIRED' };
  }

  return { allowed: true, envelope: value as unknown as IntegrationEnvelope };
}

/**
 * Stateless request gate only. Durable idempotency, resource ownership checks,
 * audit persistence, webhook signature validation and business authorization
 * must still be implemented by the API handler before any side effect.
 */
export function authorizeIntegrationRequest(args: {
  authorization: unknown;
  expectedToken: string;
  envelope: unknown;
  nowMs?: number;
}): AdapterDecision {
  if (typeof args.expectedToken !== 'string' || args.expectedToken.length < 32) {
    return { allowed: false, code: 'ADAPTER_NOT_CONFIGURED' };
  }
  if (!verifyIntegrationBearerToken(args.authorization, args.expectedToken)) {
    return { allowed: false, code: 'UNAUTHORIZED' };
  }
  return validateIntegrationEnvelope(args.envelope, args.nowMs);
}
