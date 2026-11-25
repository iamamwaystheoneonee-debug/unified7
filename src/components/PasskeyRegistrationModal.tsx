import React, { useState } from 'react';
import { X, ShieldCheck, Fingerprint, CheckCircle2, Lock } from 'lucide-react';

export interface PasskeyRegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const PasskeyRegistrationModal: React.FC<PasskeyRegistrationModalProps> = ({
  isOpen,
  onClose,
  showToast
}) => {
  const [isRegistering, setIsRegistering] = useState(false);
  const [registered, setRegistered] = useState(false);

  if (!isOpen) return null;

  const handleRegisterPasskey = async () => {
    setIsRegistering(true);
    setRegistered(false);
    try {
      const response = await fetch('/api/auth/passkeys/register/options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include'
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.publicKey) {
        throw new Error(data?.message || 'Server-side WebAuthn registration challenge is unavailable. No passkey was registered.');
      }
      const credential = await navigator.credentials.create({ publicKey: data.publicKey });
      if (!credential) throw new Error('The authenticator did not create a credential.');
      const verify = await fetch('/api/auth/passkeys/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ credential, challengeId: data.challengeId })
      });
      const result = await verify.json().catch(() => ({}));
      if (!verify.ok || result?.verified !== true) {
        throw new Error(result?.message || 'The server did not verify the passkey attestation. Registration was not completed.');
      }
      setRegistered(true);
      showToast('Passkey registration verified by the server.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Passkey registration failed. No local success was recorded.', 'error');
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 sm:p-8 space-y-6 shadow-2xl text-white relative">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-full transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center space-x-3 border-b border-slate-800 pb-4">
          <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-2xl text-purple-400">
            <Fingerprint className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white tracking-tight">Register Hardware Biometric Passkey</h3>
            <p className="text-xs text-slate-400">Touch ID, Face ID & YubiKey WebAuthn Integration</p>
          </div>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3 text-xs text-slate-300">
          <p>
            Secure your Sovereign Wealth Master Vault with hardware-backed WebAuthn passkeys. Bypasses standard passwords for 1-second instant authentication.
          </p>
          <div className="flex items-center space-x-2 text-emerald-400 font-mono text-[11px]">
            <CheckCircle2 className="w-4 h-4" />
            <span>FIDO2 / W3C Hardware Standard</span>
          </div>
        </div>

        {registered ? (
          <div className="p-4 bg-emerald-950/40 border border-emerald-500/30 rounded-2xl text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-emerald-400 mx-auto" />
            <h4 className="text-sm font-bold text-white">Passkey Active & Verified</h4>
            <p className="text-xs text-slate-400">Your device biometrics are successfully linked to account #1815740.</p>
          </div>
        ) : (
          <button
            onClick={handleRegisterPasskey}
            disabled={isRegistering}
            className="w-full py-3.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-extrabold text-xs rounded-xl shadow-lg flex items-center justify-center space-x-2 transition cursor-pointer"
          >
            <Lock className={`w-4 h-4 ${isRegistering ? 'animate-spin' : ''}`} />
            <span>{isRegistering ? 'Waiting for Hardware Sensor...' : 'Register Biometric Passkey'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
