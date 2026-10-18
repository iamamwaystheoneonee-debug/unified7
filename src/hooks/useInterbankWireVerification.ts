import { useState } from 'react';
import { generateIso20022Pacs008Xml, Iso20022Pacs008Payload } from '../lib/iso20022-generator.js';

export interface WireVerificationResult {
  isValid: boolean;
  computedSeal: string;
  signaturePayload: string;
  status: string;
}

export function useInterbankWireVerification() {
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [verificationResult, setVerificationResult] = useState<WireVerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const verifyHmacSeal = async (payload: {
    txId: string;
    clearingRef: string;
    lynxPcrn?: string;
    swiftUetr?: string;
    amountCad: number;
    timestamp: string;
    providedSeal?: string;
  }): Promise<WireVerificationResult | null> => {
    setIsVerifying(true);
    setError(null);

    try {
      const res = await fetch('/api/sovereign/audit/verify-hmac', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (data.success) {
        const result: WireVerificationResult = {
          isValid: Boolean(data.isValid),
          computedSeal: data.computedSeal,
          signaturePayload: data.signaturePayload,
          status: data.status
        };
        setVerificationResult(result);
        return result;
      } else {
        setError('HMAC verification failed');
        return null;
      }
    } catch (err: any) {
      setError(err?.message || 'Verification network error');
      return null;
    } finally {
      setIsVerifying(false);
    }
  };

  const exportIso20022Xml = (payload: Iso20022Pacs008Payload) => {
    const xml = generateIso20022Pacs008Xml(payload);
    const blob = new Blob([xml], { type: 'text/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ISO20022_pacs008_${payload.msgId}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return { verifyHmacSeal, exportIso20022Xml, isVerifying, verificationResult, error };
}
