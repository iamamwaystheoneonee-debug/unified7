import { buildApiUrl } from './api-client';

function getSessionHeaders(): Record<string, string> {
  const token = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token') || '';
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

async function readJson(response: Response): Promise<any> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || body.error || `Request failed (${response.status}).`);
  return body;
}

export async function postWithTransactionMfa(
  path: string,
  intent: Record<string, unknown>,
  code: string
): Promise<Response> {
  const grantResponse = await fetch(buildApiUrl('/api/auth/mfa/transaction-authorization'), {
    method: 'POST',
    headers: getSessionHeaders(),
    credentials: 'include',
    body: JSON.stringify({ method: 'POST', path, intent, code })
  });
  const grant = await readJson(grantResponse);

  return fetch(buildApiUrl(path), {
    method: 'POST',
    headers: {
      ...getSessionHeaders(),
      'X-Transaction-Authorization': String(grant.authorization || '')
    },
    credentials: 'include',
    body: JSON.stringify(intent)
  });
}
