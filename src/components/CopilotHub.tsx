import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { Coin, Holding, Transaction } from '../types';
import { buildApiUrl } from '../lib/api-client';

interface CopilotHubProps {
  coins: Coin[];
  holdings: Holding[];
  usdBalance: number;
  transactions: Transaction[];
  onUpdateHoldings?: (holdings: Holding[]) => void;
  onUpdateUsdBalance?: (balance: number) => void;
  onAddTransaction?: (tx: Transaction) => void;
  showToast: (message: string, type: 'success' | 'info' | 'error') => void;
  onNavigateTab: (tab: string) => void;
}

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const STARTER_PROMPTS = [
  'Explain how to review a portfolio without making a trade',
  'What should I verify before a crypto transfer?',
  'Summarize crypto market risk in plain language',
  'How does MFA protect my UNIFIED7 account?'
];

export default function CopilotHub({
  usdBalance,
  transactions,
  showToast,
  onNavigateTab
}: CopilotHubProps) {
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'UNIFIED7 AI is a provider-backed assistant for education and app guidance. It cannot execute trades, move funds, change account settings, or claim live provider data.'
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [providerStatus, setProviderStatus] = useState<'unchecked' | 'available' | 'unavailable'>('unchecked');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (text = input) => {
    const message = text.trim();
    if (!message || loading) return;

    const userEntry: ChatEntry = { id: `user-${Date.now()}`, role: 'user', content: message };
    const nextMessages = [...messages, userEntry];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    try {
      const response = await fetch(buildApiUrl('/api/v1/ai/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          message,
          history: nextMessages.map(({ role, content }) => ({ role, content }))
        })
      });
      const data = await response.json();
      if (!response.ok || data?.success !== true || typeof data?.reply !== 'string') {
        setProviderStatus('unavailable');
        throw new Error(data?.error === 'MFA_REQUIRED'
          ? 'MFA verification is required.'
          : data?.error === 'UNAUTHORIZED_ACCESS'
            ? 'Sign in is required.'
            : 'The configured AI provider is unavailable.');
      }

      setProviderStatus('available');
      setMessages((current) => [
        ...current,
        { id: `assistant-${Date.now()}`, role: 'assistant', content: data.reply.trim() }
      ]);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'The configured AI provider is unavailable.';
      showToast(detail, 'error');
      setMessages((current) => [
        ...current,
        { id: `unavailable-${Date.now()}`, role: 'assistant', content: `${detail} No response was generated.` }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const clearConversation = () => {
    setMessages([{
      id: 'welcome',
      role: 'assistant',
      content: 'Conversation cleared. UNIFIED7 AI remains informational and cannot execute financial operations.'
    }]);
  };

  return (
    <div className="space-y-6 animate-fade-in pb-16 max-w-7xl mx-auto">
      <section className="relative overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 p-6 sm:p-8 text-white shadow-2xl">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blue-500/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/30 bg-blue-500/15 px-3 py-1 text-xs font-bold text-blue-200">
                <Sparkles className="h-3.5 w-3.5" />
                UNIFIED7 INTELLIGENCE
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5" />
                Protected AI endpoint
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight sm:text-4xl">Provider-backed AI workspace</h1>
            <p className="max-w-xl text-sm leading-relaxed text-slate-300">
              Ask for educational explanations and app guidance. Responses are provider-backed only and are not live market, trade, or execution data.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <span className="block text-slate-400">Cash context</span>
              <span className="mt-1 block font-mono text-sm font-bold">${usdBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <span className="block text-slate-400">Local records</span>
              <span className="mt-1 block font-mono text-sm font-bold">{transactions.length}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#0052FF]">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-black text-gray-900">Assistant conversation</h2>
              <p className="text-xs text-gray-500">
                Provider: {providerStatus === 'available' ? 'response received' : providerStatus === 'unavailable' ? 'not available' : 'not checked'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => onNavigateTab('integrations')} className="rounded-xl border border-gray-200 px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50">
              Integrations
            </button>
            <button type="button" onClick={clearConversation} className="rounded-xl border border-gray-200 p-2 text-gray-500 hover:bg-gray-50" title="Clear conversation">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="h-[420px] space-y-4 overflow-y-auto bg-slate-50/60 p-4 sm:p-6">
          {messages.map((entry) => (
            <div key={entry.id} className={`flex ${entry.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                entry.role === 'user'
                  ? 'rounded-br-md bg-[#0052FF] text-white'
                  : 'rounded-bl-md border border-gray-200 bg-white text-gray-800'
              }`}>
                {entry.content}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <span className="h-2 w-2 animate-bounce rounded-full bg-blue-500" />
              Waiting for a verified provider response
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="border-t border-gray-100 p-4 sm:p-6">
          <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
            {STARTER_PROMPTS.map((prompt) => (
              <button key={prompt} type="button" onClick={() => sendMessage(prompt)} disabled={loading}
                className="shrink-0 rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:border-blue-200 hover:text-blue-700 disabled:opacity-50">
                {prompt}
              </button>
            ))}
          </div>
          <form onSubmit={(event) => { event.preventDefault(); sendMessage(); }} className="flex gap-2">
            <input value={input} onChange={(event) => setInput(event.target.value)}
              placeholder="Ask for an explanation or app guidance..."
              className="min-w-0 flex-1 rounded-xl border border-gray-200 px-4 py-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/15" />
            <button type="submit" disabled={!input.trim() || loading}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0052FF] text-white disabled:opacity-40">
              <Send className="h-4 w-4" />
            </button>
          </form>
          <p className="mt-2 text-center text-[11px] text-gray-400">
            Informational only. No financial action is taken from this interface.
          </p>
        </div>
      </section>
    </div>
  );
}
