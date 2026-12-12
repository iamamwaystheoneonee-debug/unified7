import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Copy, QrCode, RefreshCw, ShieldCheck } from 'lucide-react';
import QRCode from 'qrcode';
import { buildApiUrl } from '../lib/api-client';

interface MfaEnrollmentPanelProps {
  showToast: (message: string, type: 'success' | 'info' | 'error') => void;
}

interface MfaStatus {
  enabled: boolean;
  enrollmentPending: boolean;
  sessionVerified: boolean;
}

function authHeaders(): Record<string, string> {
  const token = sessionStorage.getItem('cb_auth_jwt_token') || localStorage.getItem('cb_auth_jwt_token') || '';
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

async function readJsonResponse(response: Response): Promise<any> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || body.error || `Request failed (${response.status}).`);
  return body;
}

export default function MfaEnrollmentPanel({ showToast }: MfaEnrollmentPanelProps) {
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [statusError, setStatusError] = useState('');
  const [setupKey, setSetupKey] = useState('');
  const [otpauthUrl, setOtpauthUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [code, setCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [hasCopied, setHasCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(buildApiUrl('/api/auth/mfa/status'), {
      headers: authHeaders(),
      credentials: 'include'
    })
      .then(readJsonResponse)
      .then((result: MfaStatus) => {
        if (active) {
          setStatus(result);
          setStatusError('');
        }
      })
      .catch((error: Error) => {
        if (active) setStatusError(error.message || 'MFA status could not be verified.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!otpauthUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(otpauthUrl, { errorCorrectionLevel: 'M', margin: 1, width: 220 })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setStatusError('The authenticator QR code could not be generated locally.');
      });
    return () => {
      active = false;
    };
  }, [otpauthUrl]);

  const startEnrollment = async () => {
    setIsLoading(true);
    setStatusError('');
    try {
      const response = await fetch(buildApiUrl('/api/auth/mfa/enroll/start'), {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({})
      });
      const result = await readJsonResponse(response);
      setSetupKey(String(result.secret || ''));
      setOtpauthUrl(String(result.otpauthUrl || ''));
      setCode('');
    } catch (error: any) {
      setStatusError(error.message || 'Authenticator setup could not be started.');
    } finally {
      setIsLoading(false);
    }
  };

  const confirmEnrollment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setStatusError('Enter the current 6-digit code from your authenticator app.');
      return;
    }

    setIsConfirming(true);
    setStatusError('');
    try {
      const response = await fetch(buildApiUrl('/api/auth/mfa/enroll/confirm'), {
        method: 'POST',
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({ code })
      });
      const result = await readJsonResponse(response);
      if (result.token) {
        sessionStorage.setItem('cb_auth_jwt_token', result.token);
        localStorage.setItem('cb_auth_jwt_token', result.token);
      }
      setStatus({ enabled: true, enrollmentPending: false, sessionVerified: true });
      setSetupKey('');
      setOtpauthUrl('');
      setCode('');
      showToast('Authenticator enabled. Financial operations remain individually protected.', 'success');
    } catch (error: any) {
      setStatusError(error.message || 'The authenticator code was not accepted.');
    } finally {
      setIsConfirming(false);
    }
  };

  const copySetupKey = async () => {
    try {
      await navigator.clipboard.writeText(setupKey);
      setHasCopied(true);
      setTimeout(() => setHasCopied(false), 1500);
    } catch {
      setStatusError('Could not copy the setup key. Select and copy it manually.');
    }
  };

  return (
    <section className="mx-4 mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:mx-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-slate-900 p-2 text-amber-400">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">UNIFIED7 authenticator security</h2>
            <p className="mt-1 text-xs text-slate-600">
              {status?.enabled
                ? 'Authenticator enabled. Each protected transaction also requires a fresh, intent-bound authorization.'
                : 'Sign-in remains available, but money movement stays blocked until authenticator setup is confirmed.'}
            </p>
          </div>
        </div>
        {status && !setupKey && (
          <button
            type="button"
            onClick={startEnrollment}
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60"
          >
            {isLoading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            {status.enabled ? 'Change authenticator' : 'Set up authenticator'}
          </button>
        )}
      </div>

      {statusError && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{statusError}</span>
        </div>
      )}

      {setupKey && (
        <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-[240px_1fr]">
          <div className="flex min-h-[220px] items-center justify-center rounded-xl border border-slate-200 bg-white p-3">
            {qrDataUrl
              ? <img src={qrDataUrl} alt="Locally generated UNIFIED7 authenticator QR code" className="h-[220px] w-[220px]" />
              : <QrCode className="h-10 w-10 text-slate-400" />}
          </div>
          <div>
            <p className="text-xs font-bold text-slate-900">Scan with Google Authenticator, Microsoft Authenticator, or another TOTP app.</p>
            <p className="mt-1 text-[11px] leading-5 text-slate-600">The QR is generated in this browser. The setup key is shown once; store it only in your authenticator.</p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <code className="min-w-0 flex-1 break-all font-mono text-xs font-bold tracking-wider text-slate-900">{setupKey}</code>
              <button type="button" onClick={copySetupKey} className="rounded-lg p-2 text-slate-500 hover:bg-white" aria-label="Copy authenticator setup key">
                {hasCopied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
            <form onSubmit={confirmEnrollment} className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit code"
                aria-label="Authenticator verification code"
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm tracking-[0.3em]"
              />
              <button type="submit" disabled={isConfirming || code.length !== 6} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">
                {isConfirming && <RefreshCw className="h-4 w-4 animate-spin" />}
                Confirm and enable
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
