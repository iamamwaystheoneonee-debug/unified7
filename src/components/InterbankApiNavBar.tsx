import React from 'react';
import { ExternalLink, Landmark, ShieldCheck, Activity, FileText, Code } from 'lucide-react';

export const InterbankApiNavBar: React.FC = () => {
  const apiLinks = [
    {
      label: 'Live Wire Verification Portal',
      url: 'https://unified7-wszf.onrender.com/verify-wire/AUTH_LYNX_5M_500399',
      icon: ShieldCheck,
      badge: 'Interactive'
    },
    {
      label: 'Manulife Account Status API',
      url: 'https://unified7-wszf.onrender.com/api/sovereign/manulife/account-status',
      icon: Landmark,
      badge: 'REST API'
    },
    {
      label: 'Ticket #77064986 Status API',
      url: 'https://unified7-wszf.onrender.com/api/sovereign/manulife/ticket-status',
      icon: Activity,
      badge: 'Live Poller'
    },
    {
      label: 'Lynx PCRN Lookup API',
      url: 'https://unified7-wszf.onrender.com/api/sovereign/lynx/pcrn-lookup/CA20261014LYNX9920182701',
      icon: Code,
      badge: 'Lynx RTGS'
    },
    {
      label: 'Master Vault Addresses API',
      url: 'https://unified7-wszf.onrender.com/api/sovereign/vault/addresses',
      icon: FileText,
      badge: 'Web3 Vault'
    }
  ];

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl text-white">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="flex items-center space-x-2.5">
          <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
            <ExternalLink className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white tracking-tight">Interbank REST API & Live Portal Navigation</h3>
            <p className="text-[11px] text-slate-400">Direct 1-Click Production Links & Telemetry Endpoints</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {apiLinks.map((link, idx) => {
          const Icon = link.icon;
          return (
            <a
              key={idx}
              href={link.url}
              target="_blank"
              rel="noreferrer"
              className="bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-blue-500/40 p-3.5 rounded-xl transition flex items-center justify-between group"
            >
              <div className="flex items-center space-x-3">
                <Icon className="w-4 h-4 text-blue-400 group-hover:text-blue-300 transition" />
                <div>
                  <span className="text-xs font-bold text-slate-200 block group-hover:text-white">{link.label}</span>
                  <span className="text-[10px] text-slate-500 font-mono">{link.badge}</span>
                </div>
              </div>
              <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-blue-400 transition" />
            </a>
          );
        })}
      </div>
    </div>
  );
};
