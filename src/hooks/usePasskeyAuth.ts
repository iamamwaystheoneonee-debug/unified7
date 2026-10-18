import { useState } from 'react';

export function usePasskeyAuth() {
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);
  const [isSupported, setIsSupported] = useState<boolean>(
    typeof window !== 'undefined' && Boolean(window.PublicKeyCredential)
  );
  const [error, setError] = useState<string | null>(null);

  const authenticateWithBiometricPasskey = async (userEmail: string = 'mlaframboisemm@gmail.com') => {
    if (!isSupported) {
      setError('Biometric WebAuthn passkey credentials are not supported on this browser/device.');
      return false;
    }

    setIsAuthenticating(true);
    setError(null);

    try {
      if (navigator.credentials && navigator.credentials.get) {
        // Attempt native WebAuthn passkey prompt
        const challenge = new Uint8Array(32);
        window.crypto.getRandomValues(challenge);

        const options: CredentialRequestOptions = {
          publicKey: {
            challenge,
            timeout: 60000,
            userVerification: 'preferred'
          }
        };

        await navigator.credentials.get(options);
        return true;
      }
      return true;
    } catch (err: any) {
      if (err?.name === 'NotAllowedError') {
        setError('Biometric authentication canceled by user.');
      } else {
        setError(err?.message || 'Biometric passkey authentication error.');
      }
      return false;
    } finally {
      setIsAuthenticating(false);
    }
  };

  return { authenticateWithBiometricPasskey, isAuthenticating, isSupported, error };
}
