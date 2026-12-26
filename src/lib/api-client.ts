/**
 * Sovereign API Client
 * Centralizes API URL construction for Cross-Platform (Web & Android) compatibility.
 */

// The native browser's loopback application is the authority for its own PIN
// and wallet session. Capacitor's virtual https://localhost is not that server.
function localHttpOrigin(): URL | null {
  if (typeof window === 'undefined') return null;
  try {
    const origin = new URL(window.location.origin);
    return origin.protocol === 'http:' &&
      ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)
      ? origin : null;
  } catch { return null; }
}

function isLocalPinPath(path: string): boolean {
  const normalized = path.startsWith('/') ? path : '/' + path;
  return /^\/api\/auth\/pin(?:\/|[?#]|$)/.test(normalized);
}

export const getApiBase = (): string => {
  // An already opened UNIFIED7 local interface must never send its existing
  // session or wallet inventory requests to a remembered hosted backend.
  const local = localHttpOrigin();
  if (local && (local.port === '3000' || /^\/u7\/?$/.test(window.location.pathname))) {
    return local.origin;
  }

  // 1. Check localStorage for a user-provided override
  try {
    if (typeof window !== 'undefined') {
      const savedBase = localStorage.getItem('sovereign_custom_api_base');
      if (savedBase && savedBase.trim().length > 0) {
        const normalized = savedBase.trim().replace(/\/+$/, '');
        return normalized === 'https://unified6-10v1.onrender.com' ? 'https://unified7-wszf.onrender.com' : normalized;
      }
    }
  } catch {}

  // 2. Check for hardcoded environment variables
  const envBase = (import.meta as any).env?.VITE_API_BASE_URL || (import.meta as any).env?.VITE_API_BASE;
  if (envBase && envBase.trim().length > 0) return envBase.trim().replace(/\/+$/, '') === 'https://unified6-10v1.onrender.com' ? 'https://unified7-wszf.onrender.com' : envBase.trim();

  // 3. Web Auto-Detection
  if (typeof window !== 'undefined') {
    if (window.location.origin && window.location.origin !== 'null' && !window.location.origin.includes('capacitor://') && !['capacitor:', 'file:'].includes(window.location.protocol) && !(window.location.hostname === 'localhost' && window.location.protocol === 'https:')) {
       return window.location.origin;
    }
  }

  // 4. Default Fallback (Dedicated to Principal)
  return 'https://unified7-wszf.onrender.com';
};

export const API_BASE = getApiBase();

/**
 * Builds a full API URL ensuring no double slashes.
 */
export function buildApiUrl(path: string): string {
  const safePath = path.startsWith('/') ? path : `/${path}`;
  if (isLocalPinPath(safePath)) {
    const local = localHttpOrigin();
    if (!local) throw new Error('PIN authentication requires the original local UNIFIED7 interface.');
    return local.origin + safePath;
  }
  const base = getApiBase();

  // Clean the base URL (remove trailing slash)
  const cleanBase = base.endsWith('/') ? base.slice(0, -1) : base;

  // If we are native or have a base, return absolute URL
  const isNative = typeof window !== 'undefined' && (window.location.protocol.includes('capacitor') || window.location.hostname === 'localhost');

  if (isNative || base) {
    return `${cleanBase}${safePath}`;
  }

  return safePath;
}

/**
 * Perform a safe JSON fetch that handles "Unexpected Token <" (HTML error pages)
 * Includes retry logic for transient network issues (ERR_NETWORK_CHANGED, etc)
 */
export async function safeJsonFetch(path: string, options: RequestInit = {}, retryAttempt = 0): Promise<any> {
  const url = buildApiUrl(path);
  const localPin = isLocalPinPath(path);

  try {
    const response = await fetch(url, {
      ...options,
      ...(localPin ? { redirect: 'error', credentials: 'same-origin', cache: 'no-store' } : {}),
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        ...options.headers,
      }
    });

    const contentType = response.headers.get('content-type') || '';
    const text = await response.text();
    if (!text.trim()) {
      throw new Error(
        `Backend returned an empty HTTP ${response.status} response from ${url}. Check that the UNIFIED7 API server is running and that this URL points to its forwarded backend port.`
      );
    }

    let data: any;
    try {
      data = JSON.parse(text);
    } catch {
      if (text.trim().startsWith('<')) {
        throw new Error(
          `Invalid server response (HTTP ${response.status}): the backend URL returned HTML instead of JSON. Check the backend server URL and port forwarding.`
        );
      }
      throw new Error(
        `Backend returned a non-JSON HTTP ${response.status} response (${contentType || 'unknown content type'}). Check that the URL points to the UNIFIED7 API server.`
      );
    }

    if (!response.ok) {
      throw new Error(data?.message || data?.error || `Server Error (${response.status})`);
    }
    return data;
  } catch (err: any) {
    const errMessage = err.message || String(err);
    const isTransient = errMessage.includes('ERR_NETWORK_CHANGED') ||
                      errMessage.includes('Failed to fetch') ||
                      errMessage.includes('NetworkError') ||
                      err.name === 'TypeError';

    if (!localPin && isTransient && retryAttempt < 3) {
      const delay = Math.min(1000 * Math.pow(2, retryAttempt), 5000);
      await new Promise(resolve => setTimeout(resolve, delay));
      return safeJsonFetch(path, options, retryAttempt + 1);
    }

    if (err.name === 'TypeError' || err.message.includes('fetch')) {
      throw new Error(`Network Error: Phone cannot reach server at ${url}. Ensure the server is online and you have internet. (${errMessage})`);
    }
    throw err;
  }
}

/** The real PIN screen must use the same fail-closed transport as other local PIN calls. */
export type LocalPinEndpoint = '/api/auth/pin/status' | '/api/auth/pin/challenge' | '/api/auth/pin/enroll';

export async function requestLocalPin(
  endpoint: LocalPinEndpoint,
  token: string | null,
  payload?: Record<string, unknown>
): Promise<any> {
  if (!['/api/auth/pin/status', '/api/auth/pin/challenge', '/api/auth/pin/enroll'].includes(endpoint) ||
      (endpoint === '/api/auth/pin/status') !== (payload === undefined)) {
    throw new Error('Invalid local PIN request.');
  }
  return safeJsonFetch(endpoint, {
    method: payload === undefined ? 'GET' : 'POST',
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) })
  });
}
