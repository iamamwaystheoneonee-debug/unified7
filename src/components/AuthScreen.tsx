import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, Lock, Mail, User, Landmark, Sparkles, RefreshCw, 
  ArrowRight, ShieldAlert, Check, HelpCircle, Eye, EyeOff, Settings, Activity
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { buildApiUrl, safeJsonFetch, getApiBase } from '../lib/api-client';
import BrandMark from './BrandMark';

interface AuthScreenProps {
  onLoginSuccess: (userData: { name: string; email: string; region: 'US' | 'CA'; isNewUser: boolean; kycLevel?: number; mfaEnabled: boolean; mfaVerified: boolean }) => void;
  showToast: (message: string, type: 'success' | 'info' | 'error') => void;
  onTriggerEmail: (subject: string, sender: string, senderEmail: string, bodyHtml: string, actionType?: string, actionPayload?: any) => void;
}

let isGoogleInitialized = false;

export default function AuthScreen({
  onLoginSuccess,
  showToast,
  onTriggerEmail
}: AuthScreenProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [isResetPassword, setIsResetPassword] = useState(false);
  const [passwordResetToken, setPasswordResetToken] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = String(params.get('passwordResetToken') || '').trim();
    if (/^[a-f0-9]{64}$/i.test(token)) {
      setPasswordResetToken(token);
      setIsResetPassword(true);
    }
  }, []);

  // Server Config State
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [customServerUrl, setCustomServerUrl] = useState(getApiBase());

  // Form State
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [useAuthenticator, setUseAuthenticator] = useState(false);
  const clearVerification = () => {
    setUseAuthenticator(false);
    setEmailMfaChallengeId('');
    setMfaCode('');
  };
  const [mfaCode, setMfaCode] = useState('');
  const [emailMfaChallengeId, setEmailMfaChallengeId] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [region, setRegion] = useState<'US' | 'CA'>('US');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  
  // UI State
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState('');
  const [diagnosticInfo, setDiagnosticInfo] = useState<string | null>(null);

  const handleTestConnection = async () => {
    setLoadingStep('Testing connectivity to sovereign node...');
    setIsLoading(true);
    setDiagnosticInfo(null);
    try {
      if (customServerUrl) {
        localStorage.setItem('sovereign_custom_api_base', customServerUrl);
      }
      const res = await fetch(buildApiUrl('/api/health'));
      if (res.ok) {
        const data = await res.json();
        showToast(`Connection Successful! Server time: ${data.time}`, 'success');
      } else {
        throw new Error(`HTTP Error ${res.status}`);
      }
    } catch (e: any) {
      setDiagnosticInfo(`FAIL: ${e.message}. Target: ${buildApiUrl('/api/health')}`);
      showToast('Connection Failed. Check diagnostic log.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || (!isResetPassword || passwordResetToken) && !password) {
      showToast('Please fill out all credentials.', 'error');
      return;
    }

    // Save URL override if set
    if (customServerUrl) {
      localStorage.setItem('sovereign_custom_api_base', customServerUrl);
    }

    setIsLoading(true);
    setLoadingStep(isResetPassword ? 'Authorizing reset...' : isSignUp ? 'Provisioning vault...' : 'Verifying authority...');

    try {
      const endpoint = isResetPassword
        ? (passwordResetToken ? '/api/auth/password-recovery/confirm' : '/api/auth/password-recovery/request')
        : isSignUp
          ? '/api/auth/register'
          : '/api/auth/login';
      const payload = isResetPassword
        ? (passwordResetToken ? { token: passwordResetToken, password } : { email })
        : isSignUp
          ? { email, password, firstName, lastName, citizenship: region }
          : emailMfaChallengeId
            ? { email, password, emailMfaChallengeId, emailMfaCode: mfaCode }
            : useAuthenticator
              ? { email, password, mfaCode }
              : { email, password };

      const result = await safeJsonFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
        credentials: 'include'
      });

      if (isResetPassword) {
        if (passwordResetToken) {
          showToast('Password successfully reset! Sign in now.', 'success');
          setPasswordResetToken('');
          window.history.replaceState({}, document.title, window.location.pathname);
        } else {
          showToast('If the account exists and email delivery is configured, a recovery link has been sent.', 'info');
          setPassword('');
        }
        setIsResetPassword(false);
        return;
      }

      if (isSignUp) {
        showToast('Account created. Sign in, then enroll an authenticator before using protected financial operations.', 'success');
        setIsSignUp(false);
        setPassword('');
        return;
      }

      if (result?.emailMfaRequired && typeof result.challengeId === 'string') {
        setUseAuthenticator(false);
        setEmailMfaChallengeId(result.challengeId);
        setMfaCode('');
        showToast(result.message || 'A sign-in code was sent to your verified account email.', 'info');
        return;
      }

      if (result?.token) {
        sessionStorage.setItem('cb_auth_jwt_token', result.token);
        localStorage.setItem('cb_auth_jwt_token', result.token);
        localStorage.setItem('cb_auth_authenticated', 'true');
      }
      setEmailMfaChallengeId('');
      setMfaCode('');

      const name = result?.user?.name || email.split('@')[0];
      onLoginSuccess({
        name,
        email,
        region: result?.user?.citizenship === 'CA' ? 'CA' : 'US',
        isNewUser: false,
        kycLevel: result?.user?.kycLevel,
        mfaEnabled: Boolean(result?.user?.mfaEnabled),
        mfaVerified: Boolean(result?.user?.mfa)
      });
      showToast(
        result?.user?.mfaEnabled
          ? result?.user?.mfa ? `Welcome back, ${name}. Sign-in code verified.` : `Welcome back, ${name}. Verify MFA before financial operations.`
          : `Welcome back, ${name}. Set up an authenticator before financial operations.`,
        result?.user?.mfa ? 'success' : 'info'
      );

    } catch (err: any) {
      showToast(err.message, 'error');
      setDiagnosticInfo(`ERROR: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="u7-auth-shell min-h-screen flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden font-sans">
      
      <div className="absolute top-0 left-0 w-full h-1 bg-slate-900 shadow-sm" />
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-indigo-400/5 rounded-full blur-3xl pointer-events-none" />

      <div className="u7-auth-card w-full max-w-md bg-white rounded-3xl border border-slate-100 shadow-2xl p-8 z-10 relative">
        
        {/* Header */}
        <div className="flex flex-col items-center text-center space-y-2.5 mb-8">
          <BrandMark size="large" />
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">UNIFIED7</h2>
          <p className="text-xs text-slate-500 font-medium">Secure personal finance workspace</p>
        </div>

        {isLoading ? (
          <div className="py-16 text-center space-y-4">
            <RefreshCw className="h-10 w-10 text-indigo-600 animate-spin mx-auto" />
            <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">{loadingStep}</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignUp && (
              <div className="grid grid-cols-2 gap-3.5">
                <input
                  type="text"
                  placeholder="First Name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 px-4 py-3 rounded-xl text-xs font-bold"
                />
                <input
                  type="text"
                  placeholder="Last Name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 px-4 py-3 rounded-xl text-xs font-bold"
                />
              </div>
            )}

            <div className="space-y-4">
              <div className="relative">
                <Mail className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  placeholder="Email" autoComplete="username"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearVerification();
                  }}
                  className="w-full bg-slate-50 border border-slate-200 pl-10 pr-4 py-3 rounded-xl text-xs font-bold focus:border-slate-900"
                />
              </div>

              {(!isResetPassword || passwordResetToken) && <div className="relative">
                <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder={passwordResetToken ? 'New password (12+ characters)' : 'Password'}
                  autoComplete={isSignUp || passwordResetToken ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    clearVerification();
                  }}
                  className="w-full bg-slate-50 border border-slate-200 pl-10 pr-10 py-3 rounded-xl text-xs font-mono font-bold"
                />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-3.5">
                  {showPassword ? <EyeOff className="h-4 w-4 text-slate-400" /> : <Eye className="h-4 w-4 text-slate-400" />}
                </button>
              </div>}
              {!isSignUp && !isResetPassword && (useAuthenticator || emailMfaChallengeId) && (
                <div className="relative">
                  <ShieldCheck className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    pattern="[0-9]{6}"
                    aria-label={emailMfaChallengeId ? 'Email verification code' : 'Authenticator code'}
                    placeholder={emailMfaChallengeId ? 'Email verification code' : 'Authenticator code'}
                    value={mfaCode}
                    onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full bg-slate-50 border border-slate-200 pl-10 pr-4 py-3 rounded-xl text-xs font-mono font-bold tracking-[0.3em]"
                  />
                  {emailMfaChallengeId && <p className="mt-2 text-xs">Check your verified email for the six-digit code.</p>}
                </div>
              )}
              {!isSignUp && !isResetPassword && (
                <button
                  type="button"
                  disabled={isLoading}
                  className="text-xs font-bold text-indigo-700 hover:underline"
                  onClick={() => {
                    clearVerification();
                    setUseAuthenticator(!useAuthenticator);
                  }}
                >
                  {useAuthenticator ? 'Back to password sign-in and email verification' : 'Use an authenticator code'}
                </button>
              )}
            </div>

            <button
              type="submit"
              className="w-full py-4 bg-slate-900 hover:bg-slate-800 text-white font-black text-xs uppercase tracking-widest rounded-xl transition shadow-xl active:scale-95 flex items-center justify-center gap-2"
            >
              {isResetPassword ? 'Reset Authority' : isSignUp ? 'Create Sovereign Vault' : (emailMfaChallengeId || useAuthenticator) ? 'Verify and Sign In' : 'Sign In'}
              <ArrowRight className="w-4 h-4" />
            </button>

            {/* Diagnostic Log */}
            {diagnosticInfo && (
              <div className="bg-rose-50 border border-rose-100 p-3 rounded-xl">
                <p className="text-[10px] text-rose-700 font-mono break-all leading-relaxed">{diagnosticInfo}</p>
              </div>
            )}

            {/* Server Config */}
            <div className="mt-4 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowServerConfig(!showServerConfig)}
                className="flex items-center gap-1.5 text-[10px] text-slate-400 font-black uppercase hover:text-slate-900"
              >
                <Settings className="w-3 h-3" />
                {showServerConfig ? 'Hide Config' : 'Configure Backend Rail'}
              </button>

              {showServerConfig && (
                <div className="mt-4 space-y-3">
                  <input
                    type="text"
                    value={customServerUrl}
                    onChange={(e) => setCustomServerUrl(e.target.value)}
                    placeholder="https://your-hub.onrender.com"
                    className="w-full bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg text-[10px] font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 text-[9px] font-black uppercase rounded-lg border border-slate-200 flex items-center justify-center gap-1.5"
                  >
                    <Activity className="w-3 h-3" />
                    Test Connectivity
                  </button>
                </div>
              )}
            </div>
          </form>
        )}

        <div className="mt-6 text-center">
            {isResetPassword ? (
              <button
                type="button"
                onClick={() => { setIsResetPassword(false); setPasswordResetToken(''); }}
                className="text-[10px] font-black text-indigo-600 uppercase hover:underline"
              >
                Back to Sign In
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => { clearVerification(); setIsSignUp(!isSignUp); }}
                  className="text-[10px] font-black text-indigo-600 uppercase hover:underline"
                >
                  {isSignUp ? 'Back to Sign In' : 'Need a new Sovereign Vault? Create One'}
                </button>
                <button
                  type="button"
                  onClick={() => { clearVerification(); setIsResetPassword(true); }}
                  className="ml-3 text-[10px] font-black text-slate-500 uppercase hover:text-slate-900 hover:underline"
                >
                  Forgot Password
                </button>
              </>
            )}
        </div>

      </div>

      <div className="mt-8 flex items-center gap-2 text-[10px] text-slate-400 font-bold uppercase tracking-widest">
        <ShieldCheck className="w-4 h-4 text-emerald-500" />
        Sign in to begin a protected session
      </div>

    </div>
  );
}
