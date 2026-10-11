import React, { useState, useEffect } from 'react';
import { BuyerLead, DealConfig, TabType } from '../types';
import { INITIAL_BUYER_LEADS } from '../data/dealData';
import { 
  Users, 
  Search, 
  Filter, 
  Mail, 
  FileCheck2, 
  Star, 
  ExternalLink, 
  ShieldCheck, 
  ArrowUpRight,
  Sparkles,
  Building2,
  Plus,
  Download,
  Zap,
  CheckCircle2,
  ArrowRight,
  Trash2,
  X
} from 'lucide-react';

interface BuyerPipelineViewProps {
  config: DealConfig;
  onSelectLeadForEmail?: (lead: BuyerLead) => void;
  onNavigateToTab?: (tab: any) => void;
  onShowToast?: (type: 'success' | 'info' | 'error', title: string, message?: string) => void;
  onCopy?: (txt: string, title: string) => void;
  isDealExecuted?: boolean;
  onOpenExecutionModal?: () => void;
}

const STORAGE_LEADS_KEY = 'sovereignty_buyer_leads_v1';

export const BuyerPipelineView: React.FC<BuyerPipelineViewProps> = ({
  config,
  onSelectLeadForEmail,
  onNavigateToTab,
  onShowToast,
  isDealExecuted,
  onOpenExecutionModal,
}) => {
  const [leads, setLeads] = useState<BuyerLead[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_LEADS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_BUYER_LEADS;
  });

  const [filterCategory, setFilterCategory] = useState<string>('All');
  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // New Lead Form State
  const [newCompany, setNewCompany] = useState('');
  const [newCategory, setNewCategory] = useState<BuyerLead['category']>('Investment Bank / Advisor');
  const [newContact, setNewContact] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newFitScore, setNewFitScore] = useState(90);
  const [newNotes, setNewNotes] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LEADS_KEY, JSON.stringify(leads));
    } catch {
      // ignore
    }
  }, [leads]);

  const categories = ['All', 'Investment Bank / Advisor', 'Fintech Platform', 'ATM Network', 'Crypto Custody', 'Tier-1 Bank / Rail'];
  const statuses = ['All', 'Targeted', 'Outreach Ready', 'Email Sent', 'NDA Executed', 'Dossier Under Review', 'Term Sheet Stage'];

  const filteredLeads = leads.filter((lead) => {
    const matchesCat = filterCategory === 'All' || lead.category === filterCategory;
    const matchesStatus = filterStatus === 'All' || lead.status === filterStatus;
    const matchesSearch = 
      lead.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      lead.company.toLowerCase().includes(searchQuery.toLowerCase()) ||
      lead.contactPerson.toLowerCase().includes(searchQuery.toLowerCase()) ||
      lead.notes.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesStatus && matchesSearch;
  });

  const handleStatusChange = (id: string, newStatus: any) => {
    setLeads((prev) =>
      prev.map((lead) => (lead.id === id ? { ...lead, status: newStatus } : lead))
    );
    if (onShowToast) onShowToast('info', 'Status Updated', `Lead status updated to ${newStatus}`);
  };

  const handleDeleteLead = (id: string, name: string) => {
    setLeads((prev) => prev.filter((l) => l.id !== id));
    if (onShowToast) onShowToast('info', 'Lead Removed', `Removed ${name} from pipeline`);
  };

  const handleCreateLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompany.trim() || !newContact.trim() || !newEmail.trim()) {
      if (onShowToast) onShowToast('error', 'Missing Information', 'Please provide company name, contact person, and email');
      return;
    }

    const created: BuyerLead = {
      id: `lead-custom-${Date.now()}`,
      name: newCompany,
      company: newCompany,
      category: newCategory,
      contactPerson: newContact,
      role: newRole || 'Corporate Development / M&A Lead',
      email: newEmail,
      status: 'Outreach Ready',
      fitScore: Number(newFitScore),
      notes: newNotes || 'Added via Sovereignty Deal Room pipeline tracker.',
      lastContactDate: new Date().toISOString().split('T')[0],
    };

    setLeads([created, ...leads]);
    setIsAddModalOpen(false);
    setNewCompany('');
    setNewContact('');
    setNewRole('');
    setNewEmail('');
    setNewNotes('');

    if (onShowToast) onShowToast('success', 'Acquisition Target Added', `Added ${created.company} to pipeline CRM`);
  };

  const handleExportCSV = () => {
    const headers = ['ID,Company,Category,Contact Person,Role,Email,Status,Fit Score,Notes,Last Contact'];
    const rows = leads.map((l) => 
      `"${l.id}","${l.company.replace(/"/g, '""')}","${l.category}","${l.contactPerson}","${l.role}","${l.email}","${l.status}",${l.fitScore},"${(l.notes || '').replace(/"/g, '""')}","${l.lastContactDate || ''}"`
    );
    const csvContent = [headers, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sovereignty-buyer-pipeline-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    if (onShowToast) onShowToast('success', 'Pipeline Exported', 'Downloaded full buyer universe CSV');
  };

  const ftPartnersLead = leads.find((l) => l.id === 'lead-1') || leads[0];

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200">
      {/* Top Action Ribbon */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-blue-100 text-blue-800 border border-blue-200">
              Module 07 / Buyer Universe CRM
            </span>
            <span className="text-xs text-slate-500">M&amp;A Pipeline &bull; Steve McLaughlin (FT Partners) Priority</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
            Buyer Pipeline &amp; M&amp;A Universe Tracker
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Institutional tracking for fintech investment banks, retail ATM networks, and payment aggregators
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl bg-slate-900 hover:bg-slate-800 text-white shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Target Lead</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 shadow-sm transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            <span>Export CSV</span>
          </button>

          <div className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            <span>{leads.length} Targets Active</span>
          </div>
        </div>
      </div>

      {/* Primary Mandate Spotlight: Steve McLaughlin / FT Partners */}
      <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-950 to-blue-950 border border-blue-500/40 text-white shadow-lg space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-2xl bg-blue-500/20 border border-blue-400/40 text-blue-300 shrink-0">
              <Zap className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-blue-500/30 text-blue-300 border border-blue-400/40">
                  Lead M&amp;A Mandate Advisor
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  {ftPartnersLead.status}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-white tracking-tight mt-1">
                Financial Technology Partners &bull; Steve McLaughlin
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 max-w-2xl leading-relaxed">
                World #1 FinTech Investment Bank with direct channels to Stripe, Shift4, NCR Voyix, and Tier-1 PE buyers. Fast-track acquisition and $25M valuation anchor active.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {isDealExecuted && onOpenExecutionModal && (
              <button
                onClick={onOpenExecutionModal}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 text-slate-950" />
                <span>⚡ Deal Executed &bull; View Protocol</span>
              </button>
            )}

            <button
              onClick={() => onSelectLeadForEmail(ftPartnersLead)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md transition-all cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>⚡ Fast-Track Outreach</span>
            </button>

            {onNavigateToTab && (
              <button
                onClick={() => onNavigateToTab('term-sheet-loi')}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold text-xs transition-colors cursor-pointer"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>Review $25M Term Sheet</span>
              </button>
            )}
          </div>
        </div>

        {/* Lead Details Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
            <span className="block text-[10px] uppercase font-bold text-slate-400">Direct Contact</span>
            <strong className="text-white font-medium">{ftPartnersLead.contactPerson}</strong>
            <span className="block text-[11px] text-blue-300 font-mono truncate">{ftPartnersLead.email}</span>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
            <span className="block text-[10px] uppercase font-bold text-slate-400">Strategic Fit Score</span>
            <strong className="text-emerald-400 font-mono text-base font-bold">{ftPartnersLead.fitScore} / 100</strong>
            <span className="block text-[10px] text-slate-400">Highest Category Fit</span>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
            <span className="block text-[10px] uppercase font-bold text-slate-400">Target Valuation</span>
            <strong className="text-white font-bold">${config.targetValuation}M USD</strong>
            <span className="block text-[10px] text-slate-400">$18.75M Cash at Close</span>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
            <span className="block text-[10px] uppercase font-bold text-slate-400">Pipeline Action</span>
            <select
              value={ftPartnersLead.status}
              onChange={(e) => handleStatusChange('lead-1', e.target.value)}
              className="mt-1 w-full p-1 rounded-md bg-slate-800 border border-slate-700 text-white text-xs font-semibold focus:ring-1 focus:ring-emerald-400"
            >
              <option value="Targeted">Targeted</option>
              <option value="Outreach Ready">Outreach Ready</option>
              <option value="Email Sent">Email Sent</option>
              <option value="NDA Executed">NDA Executed</option>
              <option value="Dossier Under Review">Dossier Under Review</option>
              <option value="Term Sheet Stage">Term Sheet Stage</option>
              <option value="LOI Executed">LOI Executed</option>
              <option value="Executed / Closed">⚡ Executed / Closed</option>
            </select>
          </div>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by institution, executive, or notes (e.g. FT Partners, Stripe, ATM, Moelis)..."
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Filter Status:</span>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
            >
              {statuses.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Categories Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 no-scrollbar text-xs">
          <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0 mr-1" />
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setFilterCategory(cat)}
              className={`px-3 py-1 rounded-lg font-semibold shrink-0 transition-colors cursor-pointer ${
                filterCategory === cat
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Leads Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              <tr>
                <th className="py-3.5 px-4 sm:px-6">Target Institution</th>
                <th className="py-3.5 px-4">Executive Contact</th>
                <th className="py-3.5 px-4">Fit Score</th>
                <th className="py-3.5 px-4">Pipeline Status</th>
                <th className="py-3.5 px-4 sm:px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredLeads.map((lead) => (
                <tr key={lead.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-4 px-4 sm:px-6">
                    <div>
                      <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                        <span>{lead.company}</span>
                        {lead.id === 'lead-1' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-blue-100 text-blue-800 font-bold border border-blue-200">
                            Lead M&amp;A Advisor
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{lead.category}</div>
                      <p className="text-xs text-slate-600 mt-1 max-w-md line-clamp-2">
                        {lead.notes}
                      </p>
                    </div>
                  </td>

                  <td className="py-4 px-4">
                    <div className="font-semibold text-slate-900">{lead.contactPerson}</div>
                    <div className="text-xs text-slate-500">{lead.role}</div>
                    <div className="text-xs font-mono text-blue-600 mt-0.5">{lead.email}</div>
                  </td>

                  <td className="py-4 px-4">
                    <div className="flex items-center gap-1.5">
                      <div className="w-9 h-9 rounded-xl bg-slate-900 text-emerald-400 flex items-center justify-center font-black text-xs">
                        {lead.fitScore}
                      </div>
                      <span className="text-[11px] text-slate-500 font-medium">/ 100</span>
                    </div>
                  </td>

                  <td className="py-4 px-4">
                    <select
                      value={lead.status}
                      onChange={(e) => handleStatusChange(lead.id, e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium bg-white text-slate-800 focus:ring-1 focus:ring-slate-900"
                    >
                      <option value="Targeted">Targeted</option>
                      <option value="Outreach Ready">Outreach Ready</option>
                      <option value="Email Sent">Email Sent</option>
                      <option value="NDA Executed">NDA Executed</option>
                      <option value="Dossier Under Review">Dossier Under Review</option>
                      <option value="Term Sheet Stage">Term Sheet Stage</option>
                      <option value="LOI Executed">LOI Executed</option>
                      <option value="Executed / Closed">⚡ Executed / Closed</option>
                    </select>
                  </td>

                  <td className="py-4 px-4 sm:px-6 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => onSelectLeadForEmail(lead)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Email</span>
                      </button>

                      {lead.id.startsWith('lead-custom') && (
                        <button
                          onClick={() => handleDeleteLead(lead.id, lead.company)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Remove custom lead"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Lead Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-slate-700" />
                <h3 className="font-bold text-slate-900 text-base">Add New Acquisition Target</h3>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateLead} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Company / Institution Name *</label>
                <input
                  type="text"
                  required
                  value={newCompany}
                  onChange={(e) => setNewCompany(e.target.value)}
                  placeholder="e.g. Shift4 Payments, Brink's Inc, Silvergate Capital"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="Investment Bank / Advisor">Investment Bank / Advisor</option>
                    <option value="Fintech Platform">Fintech Platform</option>
                    <option value="ATM Network">ATM Network</option>
                    <option value="Crypto Custody">Crypto Custody</option>
                    <option value="Tier-1 Bank / Rail">Tier-1 Bank / Rail</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fit Score (1-100)</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={newFitScore}
                    onChange={(e) => setNewFitScore(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Executive Contact Name *</label>
                  <input
                    type="text"
                    required
                    value={newContact}
                    onChange={(e) => setNewContact(e.target.value)}
                    placeholder="e.g. Sarah Jenkins"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Executive Role</label>
                  <input
                    type="text"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value)}
                    placeholder="e.g. VP of Corporate Development"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Direct Email Address *</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="e.g. sjenkins@corpdev.com"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Strategic Notes / M&amp;A Synergies</label>
                <textarea
                  rows={2}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Rationale for acquisition, synergy with ATM network or clearinghouse rails..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-bold hover:bg-slate-800 cursor-pointer"
                >
                  Save Target Lead
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
