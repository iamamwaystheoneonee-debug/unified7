import React, { useState } from 'react';
import { Landmark, Mail, Send, Copy, Check, X, ShieldCheck, DollarSign, ExternalLink } from 'lucide-react';

interface InteracPaymentRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export default function InteracPaymentRequestModal({ isOpen, onClose, showToast }: InteracPaymentRequestModalProps) {
  const [clientName, setClientName] = useState('Acme Corporation Canada');
  const [clientEmail, setClientEmail] = useState('billing@acmecorp.ca');
  const [amountCad, setAmountCad] = useState('1250.00');
  const [invoiceRef, setInvoiceRef] = useState(`INV-2026-${Math.floor(100 + Math.random() * 900)}`);
  const [note, setNote] = useState('Professional consulting & technical settlement services');
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const depositEmail = 'mlaframboisemm@gmail.com';
  const amountVal = parseFloat(amountCad || '0').toFixed(2);

  const subject = `Payment Request: $${amountVal} CAD via Interac e-Transfer (${invoiceRef})`;
  const emailBody = `Hi ${clientName},

Please find the payment request details for your invoice below:

• Reference / Invoice #: ${invoiceRef}
• Amount Due: $${amountVal} CAD
• Description: ${note}

Payment Instructions via Interac e-Transfer:
1. Log into your Canadian financial institution online banking or mobile app.
2. Select "Send Money via Interac e-Transfer".
3. Send payment to: ${depositEmail}
   (Auto-Deposit Enabled — Manulife Bank *5740 / Wise CAD Clearing)
4. Enter invoice reference "${invoiceRef}" in the transfer message box.

Direct Interbank Clearing Details:
• Financial Institution: Manulife Bank of Canada (Inst #540 / Transit #05012)
• Account Number: 1815740

Thank you for your prompt payment!

Best regards,
MARCEL WILLIAM JOEY LAFRAMBOISE
Sovereign Wealth Hub`;

  const handleCopyTemplate = () => {
    const fullText = `Subject: ${subject}\n\n${emailBody}`;
    navigator.clipboard.writeText(fullText);
    setCopied(true);
    showToast('Interac payment request email template copied to clipboard', 'info');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenEmailClient = () => {
    const mailtoUrl = `mailto:${encodeURIComponent(clientEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(emailBody)}`;
    window.open(mailtoUrl, '_blank');
    showToast(`Opening email client for ${clientEmail}...`, 'success');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-emerald-500/30 rounded-3xl max-w-lg w-full p-6 text-white shadow-2xl space-y-5 relative overflow-hidden animate-fadeIn">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white">Interac e-Transfer® Payment Request</h3>
              <p className="text-xs text-slate-400 font-mono">Auto-Deposit to Manulife Bank (*5740)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form className="space-y-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Client / Payer Name</label>
              <input
                type="text"
                required
                value={clientName}
                onChange={e => setClientName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-semibold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Client Email Address</label>
              <input
                type="email"
                required
                value={clientEmail}
                onChange={e => setClientEmail(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Requested Amount ($ CAD)</label>
              <input
                type="number"
                required
                value={amountCad}
                onChange={e => setAmountCad(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Invoice / Reference #</label>
              <input
                type="text"
                required
                value={invoiceRef}
                onChange={e => setInvoiceRef(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">Payment Note / Description</label>
            <input
              type="text"
              value={note}
              onChange={e => setNote(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="p-3 bg-slate-950 border border-slate-800 rounded-2xl space-y-1 font-mono text-[11px]">
            <span className="text-slate-400 block font-bold">Auto-Deposit Email Target:</span>
            <span className="text-emerald-400 font-bold block">{depositEmail}</span>
            <span className="text-slate-500 text-[10px] block">Direct Clearing: Manulife Bank of Canada (Transit 05012 / Inst 540 / Acct 1815740)</span>
          </div>

          <div className="pt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyTemplate}
              className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              <span>Copy Email Request</span>
            </button>

            <button
              type="button"
              onClick={handleOpenEmailClient}
              className="flex-1 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-xs rounded-xl shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <Send className="h-4 w-4" />
              <span>Send via Email Client</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
