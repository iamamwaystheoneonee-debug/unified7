import React, { useState, useEffect, useCallback } from 'react';

export interface EmailRecord {
  id: string;
  to: string;
  subject: string;
  category: string;
  status: 'SENT' | 'QUEUED' | 'FAILED';
  timestamp: string;
}

export interface EmailServerStatus {
  online: boolean;
  provider: string;
  dailyQuotaRemaining: number;
}

interface EmailDispatchViewProps {
  showToast: (message: string, type: 'success' | 'error' | 'info') => void;
  defaultRecipient?: string;
}

export const EmailDispatchView: React.FC<EmailDispatchViewProps> = ({
  showToast,
  defaultRecipient = '',
}) => {
  const [serverStatus, setServerStatus] = useState<EmailServerStatus | null>(null);
  const [history, setHistory] = useState<EmailRecord[]>([]);
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);
  const [activeDispatchType, setActiveDispatchType] = useState<string | null>(null);

  const [recipientMode, setRecipientMode] = useState<'default' | 'custom'>('default');
  const [customRecipient, setCustomRecipient] = useState(defaultRecipient);
  const [subject, setSubject] = useState('Sovereign Treasury Institutional Notification');
  const [bodyText, setBodyText] = useState(
    'Real-time clearing notice: All financial rails, zero-drift balance invariants, and double-entry accounting records are 100% verified.'
  );
  const [category, setCategory] = useState<'SECURITY_ALERT' | 'PIPELINE' | 'RECEIPT' | 'DIGEST'>('SECURITY_ALERT');

  const fetchEmailTelemetry = useCallback(async () => {
    setIsLoadingStatus(true);
    try {
      const [statusRes, historyRes] = await Promise.all([
        fetch('/api/v1/email/status'),
        fetch('/api/v1/email/history'),
      ]);

      if (statusRes.ok) {
        const statusJson = await statusRes.json();
        if (statusJson.success) setServerStatus(statusJson.data);
      }

      if (historyRes.ok) {
        const historyJson = await historyRes.json();
        if (historyJson.success && Array.isArray(historyJson.data)) {
          setHistory(historyJson.data);
        }
      }
    } catch {
      showToast('Failed to load email server status', 'error');
    } finally {
      setIsLoadingStatus(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchEmailTelemetry();
    const interval = setInterval(fetchEmailTelemetry, 10000);
    return () => clearInterval(interval);
  }, [fetchEmailTelemetry]);

  const dispatchNotification = async (dispatchType: string) => {
    setActiveDispatchType(dispatchType);
    const targetEmail = recipientMode === 'custom' ? customRecipient : defaultRecipient;

    if (!targetEmail) {
      showToast('Please specify a valid recipient email address', 'error');
      setActiveDispatchType(null);
      return;
    }

    let endpoint = '/api/v1/email/send-test';
    let payload: Record<string, unknown> = { to: targetEmail };

    switch (dispatchType) {
      case 'pipeline':
        endpoint = '/api/v1/email/send-pipeline-alert';
        payload = {
          to: targetEmail,
          stage: '6 - RECONCILIATION',
          state: 'RECONCILED',
          assetSymbol: 'USD',
          amount: '1,000,000.00',
          txId: `tx-pipe-${Date.now()}`,
        };
        break;
      case 'price':
        endpoint = '/api/v1/email/send-price-alert';
        payload = {
          to: targetEmail,
          symbol: 'BTC',
          targetPrice: '65,000.00',
          currentPrice: '68,450.00',
          direction: 'ABOVE',
        };
        break;
      case 'security':
        endpoint = '/api/v1/email/send-security-alert';
        payload = {
          to: targetEmail,
          alertType: 'Hardware Enclave Authorization Verified',
          details: 'Cryptographic signing request authenticated via FIDO2/WebAuthn.',
        };
        break;
      case 'custom':
        endpoint = '/api/v1/email/send';
        payload = {
          to: targetEmail,
          subject,
          category,
          text: bodyText,
        };
        break;
      default:
        break;
    }

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();

      if (response.ok && result.success) {
        showToast(`Dispatched ${dispatchType} notification to ${targetEmail}`, 'success');
        await fetchEmailTelemetry();
      } else {
        showToast(result.error || 'Dispatch failed', 'error');
      }
    } catch {
      showToast('Network error while dispatching email', 'error');
    } finally {
      setActiveDispatchType(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between bg-white p-5 rounded-2xl border border-slate-200">
        <div>
          <h3 className="text-base font-bold text-slate-900">Institutional Notification & Alert Dispatch</h3>
          <p className="text-xs text-slate-500">
            Serverless SMTP / API relay status: {serverStatus?.online ? 'Connected' : 'Checking...'}
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500">
          {isLoadingStatus ? 'Syncing...' : `${history.length} Logged Events`}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        {(['pipeline', 'price', 'security', 'test'] as const).map((type) => (
          <button
            key={type}
            type="button"
            disabled={activeDispatchType !== null}
            onClick={() => dispatchNotification(type)}
            className="px-4 py-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl capitalize transition-colors disabled:opacity-50 cursor-pointer"
          >
            {activeDispatchType === type ? 'Sending...' : `Trigger ${type} Alert`}
          </button>
        ))}
      </div>

      <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
        <h4 className="text-sm font-bold text-slate-900">Custom Sovereign Dispatch</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Recipient</label>
            <input
              type="email"
              value={customRecipient}
              onChange={(e) => {
                setRecipientMode('custom');
                setCustomRecipient(e.target.value);
              }}
              placeholder="recipient@domain.com"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as typeof category)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
            >
              <option value="SECURITY_ALERT">SECURITY_ALERT</option>
              <option value="PIPELINE">PIPELINE</option>
              <option value="RECEIPT">RECEIPT</option>
              <option value="DIGEST">DIGEST</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Payload Message</label>
          <textarea
            rows={3}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl"
          />
        </div>
        <button
          type="button"
          disabled={activeDispatchType !== null}
          onClick={() => dispatchNotification('custom')}
          className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
        >
          Send Custom Notification
        </button>
      </div>
    </div>
  );
};
