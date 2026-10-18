import { useState, useEffect } from 'react';

export interface TelemetryFrame {
  timestamp: string;
  network: string;
  status: string;
  clearingRail?: {
    originatingBank: string;
    intermediaryBank: string;
    beneficiaryBank: string;
    beneficiaryName: string;
  };
  activeLynxSettlements?: Array<{
    txId: string;
    amountCad: number;
    amountUsd: number;
    clearingRef: string;
    lynxPcrn: string;
    swiftUetr: string;
    manulifeConfirmId: string;
    settledAt: string;
    status: string;
  }>;
}

export function useRealtimeTelemetry() {
  const [telemetry, setTelemetry] = useState<TelemetryFrame | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let eventSource: EventSource | null = null;

    try {
      eventSource = new EventSource('/api/sovereign/realtime-interbank-telemetry');

      eventSource.onopen = () => {
        setIsConnected(true);
        setError(null);
      };

      eventSource.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          setTelemetry(parsed);
        } catch {
          // Ignore JSON parse errors
        }
      };

      eventSource.onerror = () => {
        setIsConnected(false);
        setError('Real-time telemetry stream standby.');
      };
    } catch (err: any) {
      setIsConnected(false);
      setError(err?.message || 'Telemetry connection error');
    }

    return () => {
      if (eventSource) {
        eventSource.close();
      }
    };
  }, []);

  return { telemetry, isConnected, error };
}
