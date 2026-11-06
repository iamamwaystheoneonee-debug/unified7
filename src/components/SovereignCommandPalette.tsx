import React, { useState, useEffect } from 'react';
import { Search, Landmark, ShieldCheck, Zap, Globe, FileText, X, ArrowRight } from 'lucide-react';

export interface SovereignCommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (tabId: string) => void;
}

export const SovereignCommandPalette: React.FC<SovereignCommandPaletteProps> = ({
  isOpen,
  onClose,
  onNavigate
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        // Toggle palette
      } else if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const commands = [
    { id: 'banking', label: 'Manulife Bank & Direct Banking Hub', icon: Landmark, category: 'Banking' },
    { id: 'channels', label: 'Real-Time Payment Rails Telemetry', icon: Zap, category: 'Operations' },
    { id: 'history', label: 'Wire Receipt & Verification Hub', icon: ShieldCheck, category: 'Compliance' },
    { id: 'analytics', label: 'Treasury Yield Projections & Analytics', icon: Globe, category: 'Treasury' },
    { id: 'documents', label: 'Master PDF Documents & Void Cheques', icon: FileText, category: 'Documents' }
  ];

  const filtered = commands.filter(c => c.label.toLowerCase().includes(query.toLowerCase()) || c.category.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-slate-950/80 backdrop-blur-md p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-xl w-full p-4 shadow-2xl text-white space-y-3 relative">
        <div className="flex items-center space-x-3 border-b border-slate-800 pb-3 px-2">
          <Search className="w-5 h-5 text-blue-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Type a command or search platform features..."
            className="w-full bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none font-mono"
          />
          <button onClick={onClose} className="p-1 hover:bg-slate-800 rounded-lg text-slate-400 transition">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1 max-h-80 overflow-y-auto">
          {filtered.map(cmd => {
            const Icon = cmd.icon;
            return (
              <button
                key={cmd.id}
                onClick={() => {
                  onNavigate(cmd.id);
                  onClose();
                }}
                className="w-full p-3 hover:bg-slate-800/80 rounded-xl transition flex items-center justify-between text-left cursor-pointer group"
              >
                <div className="flex items-center space-x-3">
                  <div className="p-2 bg-slate-800 rounded-lg text-blue-400 group-hover:bg-blue-600 group-hover:text-white transition">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-white block">{cmd.label}</span>
                    <span className="text-[10px] text-slate-500 font-mono uppercase tracking-wider">{cmd.category}</span>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-600 group-hover:text-blue-400 transition" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
