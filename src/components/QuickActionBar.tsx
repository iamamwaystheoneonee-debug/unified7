import React from 'react';
import { Landmark, CreditCard, FileText, Sparkles, Zap, ArrowUpRight } from 'lucide-react';

interface QuickActionBarProps {
  onOpenCashout: () => void;
  onOpenIssueCard: () => void;
  onOpenDocuments: () => void;
  onOpenVoiceCommands: () => void;
}

export default function QuickActionBar({
  onOpenCashout,
  onOpenIssueCard,
  onOpenDocuments,
  onOpenVoiceCommands
}: QuickActionBarProps) {
  return (
    <aside
      aria-label="Executive Quick Actions"
      className="hidden md:flex fixed bottom-6 right-6 z-40 bg-slate-900/95 backdrop-blur-md border border-slate-800 rounded-2xl p-2 shadow-2xl items-center gap-1 text-white"
    >
      <button
        type="button"
        onClick={onOpenCashout}
        className="px-3 py-2 bg-emerald-600/90 hover:bg-emerald-500 text-white font-extrabold text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-md active:scale-95"
        title="Instant Cashout to Manulife Bank (*5740)"
      >
        <Landmark className="h-4 w-4" />
        <span>Cash Out to Manulife</span>
      </button>

      <button
        type="button"
        onClick={onOpenIssueCard}
        className="px-3 py-2 bg-blue-600/90 hover:bg-blue-500 text-white font-extrabold text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-md active:scale-95"
        title="Issue Virtual Visa/Mastercard"
      >
        <CreditCard className="h-4 w-4" />
        <span>+ Virtual Card</span>
      </button>

      <button
        type="button"
        onClick={onOpenDocuments}
        className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
        title="View My PDF Documents"
      >
        <FileText className="h-4 w-4 text-blue-400" />
        <span>Documents</span>
      </button>

      <button
        type="button"
        onClick={onOpenVoiceCommands}
        className="p-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs rounded-xl transition-all cursor-pointer shadow-md active:scale-95"
        title="AI Voice Command Assistant"
      >
        <Sparkles className="h-4 w-4" />
      </button>
    </aside>
  );
}
