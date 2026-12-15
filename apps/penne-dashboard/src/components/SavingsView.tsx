import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { SavingsPot, SavingsSummary, DailyMicroSaveState } from '@packages/types';
import { savingsApi } from '../services/api';
import { QUERY_KEYS } from '../hooks/useDashboardData';
import {
  PiggyBank,
  Plus,
  Star,
  ArrowUpRight,
  ArrowDownLeft,
  Pencil,
  Trash2,
  Lock,
  Flame,
  Shield,
  TrendingUp,
  Wallet,
  Target,
  X,
  History,
  ChevronDown,
} from 'lucide-react';

interface SavingsViewProps {
  savingsSummary: SavingsSummary | null;
  microSave: DailyMicroSaveState | null;
  isLoading?: boolean;
}

const formatINR = (val: number) => `₹${Math.round(Math.abs(val)).toLocaleString('en-IN')}`;

const POT_TYPES = [
  { id: 'emergency', label: 'Emergency', icon: Shield, color: 'text-[#A8E6CF]' },
  { id: 'investment', label: 'Investment / SIP', icon: TrendingUp, color: 'text-[#C8B6FF]' },
  { id: 'cash_reserve', label: 'Cash Reserve', icon: Wallet, color: 'text-[#FBD8B3]' },
  { id: 'goal', label: 'Savings Goal', icon: Target, color: 'text-[#64D2FF]' },
];

export const SavingsView: React.FC<SavingsViewProps> = ({ savingsSummary, microSave, isLoading }) => {
  const queryClient = useQueryClient();

  const [isPotModalOpen, setIsPotModalOpen] = useState(false);
  const [editingPot, setEditingPot] = useState<SavingsPot | null>(null);
  const [potName, setPotName] = useState('');
  const [potType, setPotType] = useState('emergency');
  const [potTarget, setPotTarget] = useState('');
  const [potInitialBalance, setPotInitialBalance] = useState('');
  const [potNotes, setPotNotes] = useState('');
  const [potIsDefault, setPotIsDefault] = useState(false);
  const [savingPot, setSavingPot] = useState(false);

  const [transferPot, setTransferPot] = useState<SavingsPot | null>(null);
  const [transferDir, setTransferDir] = useState<'deposit' | 'withdraw'>('deposit');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  const [showLedger, setShowLedger] = useState(true);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.savings }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyAllowance }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyMicroSave }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboardSummary }),
    ]);
  };

  const openNewPot = () => {
    setEditingPot(null);
    setPotName('');
    setPotType('emergency');
    setPotTarget('');
    setPotInitialBalance('0');
    setPotNotes('');
    setPotIsDefault((savingsSummary?.pots?.length || 0) === 0);
    setIsPotModalOpen(true);
  };

  const openEditPot = (pot: SavingsPot) => {
    setEditingPot(pot);
    setPotName(pot.name);
    setPotType(pot.pot_type || 'emergency');
    setPotTarget(pot.target_amount_inr > 0 ? String(pot.target_amount_inr) : '');
    setPotInitialBalance(String(pot.current_balance_inr));
    setPotNotes(pot.notes || '');
    setPotIsDefault(pot.is_default);
    setIsPotModalOpen(true);
  };

  const handleSavePot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!potName.trim()) return;
    setSavingPot(true);
    try {
      const targetNum = Math.max(0, Number(potTarget) || 0);
      const balNum = Math.max(0, Number(potInitialBalance) || 0);
      if (editingPot) {
        await savingsApi.updatePot({
          id: editingPot.id,
          name: potName.trim(),
          pot_type: potType,
          target_amount_inr: targetNum,
          current_balance_inr: balNum,
          is_default: potIsDefault,
          notes: potNotes.trim(),
        });
      } else {
        await savingsApi.createPot({
          name: potName.trim(),
          pot_type: potType,
          target_amount_inr: targetNum,
          current_balance_inr: balNum,
          is_default: potIsDefault,
          notes: potNotes.trim(),
        });
      }
      await invalidateAll();
      setIsPotModalOpen(false);
    } finally {
      setSavingPot(false);
    }
  };

  const handleDeletePot = async (id: string) => {
    await savingsApi.deletePot(id);
    await invalidateAll();
    setIsPotModalOpen(false);
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferPot) return;
    const amt = Math.abs(Number(transferAmount) || 0);
    if (amt <= 0) return;

    setSubmittingTransfer(true);
    try {
      await savingsApi.transfer(transferPot.id, amt, transferDir, transferNote.trim() || undefined);
      await invalidateAll();
      setTransferPot(null);
      setTransferAmount('');
      setTransferNote('');
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const pots = savingsSummary?.pots || [];
  const entries = savingsSummary?.recent_entries || [];

  return (
    <div className="space-y-4">
      {/* Total Savings Hero Card */}
      <div className="velvet-card p-5 space-y-4 border border-[#A8E6CF]/25 relative overflow-hidden shadow-2xl">
        <div className="absolute -right-10 -top-10 w-36 h-36 bg-[#A8E6CF]/15 rounded-full blur-3xl pointer-events-none" />

        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold block">
              Total Vault Savings
            </span>
            <div className="text-3xl font-black text-white font-mono mt-0.5">
              {formatINR(savingsSummary?.total_saved_inr || 0)}
            </div>
          </div>

          <button
            type="button"
            onClick={openNewPot}
            className="px-3.5 py-1.5 rounded-xl bg-[#A8E6CF] hover:bg-[#93dfc2] text-[#1A1835] font-black text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>Vault</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/10 font-mono text-xs">
          <div>
            <span className="text-[9px] text-slate-400 block uppercase font-bold">Locked / Mo</span>
            <span className="text-[#A8E6CF] font-bold flex items-center gap-1 mt-0.5">
              <Lock className="w-3 h-3" />
              {formatINR(savingsSummary?.lockedThisCycleInr || 0)}
            </span>
          </div>
          <div>
            <span className="text-[9px] text-slate-400 block uppercase font-bold">Micro-Save</span>
            <span className="text-[#FBD8B3] font-bold mt-0.5 block">
              {formatINR(microSave?.month_saved_inr || 0)}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[9px] text-slate-400 block uppercase font-bold">Streak</span>
            <span className="text-white font-bold inline-flex items-center gap-1 mt-0.5">
              <Flame className="w-3 h-3 text-[#FBD8B3]" />
              {microSave?.current_streak_days || 0}d
            </span>
          </div>
        </div>
      </div>

      {/* Savings Pots List */}
      {isLoading && pots.length === 0 ? (
        <div className="velvet-card p-6 text-center text-xs font-mono text-slate-400 animate-pulse">
          Loading savings vaults...
        </div>
      ) : pots.length === 0 ? (
        <div className="velvet-card p-6 text-center space-y-2">
          <PiggyBank className="w-8 h-8 text-[#A8E6CF] mx-auto opacity-80" />
          <p className="text-xs font-mono text-slate-300">No savings vaults yet.</p>
          <p className="text-[11px] font-mono text-slate-400">
            Create an Emergency Fund or Investment vault to lock away daily micro-savings out of reach.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {pots.map((pot) => {
            const typeMeta = POT_TYPES.find((t) => t.id === pot.pot_type) || POT_TYPES[0];
            const Icon = typeMeta.icon;
            return (
              <div key={pot.id} className="velvet-card p-4 space-y-3 shadow-xl border border-white/10">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-xl bg-[#232044] border border-white/10 flex items-center justify-center shrink-0 ${typeMeta.color}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-extrabold text-white truncate">{pot.name}</h3>
                        {pot.is_default && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#FBD8B3]/15 text-[#FBD8B3] border border-[#FBD8B3]/30 text-[9px] font-mono font-bold flex items-center gap-0.5 shrink-0">
                            <Star className="w-2.5 h-2.5 fill-current" />
                            Default
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-slate-400">{typeMeta.label}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openEditPot(pot)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
                    title="Edit Vault"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Balance & Progress */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between font-mono">
                    <span className="text-xl font-black text-white">{formatINR(pot.current_balance_inr)}</span>
                    {pot.target_amount_inr > 0 && (
                      <span className="text-[11px] text-slate-400">
                        of {formatINR(pot.target_amount_inr)} ({pot.progress_pct}%)
                      </span>
                    )}
                  </div>
                  {pot.target_amount_inr > 0 && (
                    <div className="h-2 w-full bg-[#1A1835] rounded-full overflow-hidden border border-white/5">
                      <div
                        className="h-full bg-gradient-to-r from-[#A8E6CF] to-[#64D2FF] rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, pot.progress_pct)}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Quick Deposit / Withdraw Actions */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTransferPot(pot);
                      setTransferDir('deposit');
                      setTransferAmount('');
                      setTransferNote('');
                    }}
                    className="py-2 px-3 rounded-xl bg-[#A8E6CF]/15 hover:bg-[#A8E6CF]/25 text-[#A8E6CF] border border-[#A8E6CF]/30 font-mono font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>Lock Money</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTransferPot(pot);
                      setTransferDir('withdraw');
                      setTransferAmount('');
                      setTransferNote('');
                    }}
                    className="py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 font-mono font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>Withdraw</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent Savings Ledger */}
      {entries.length > 0 && (
        <div className="velvet-card p-4 space-y-3 border border-white/10">
          <button
            type="button"
            onClick={() => setShowLedger((prev) => !prev)}
            className="w-full flex items-center justify-between text-xs font-mono font-bold text-slate-200 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <History className="w-3.5 h-3.5 text-[#A8E6CF]" />
              <span>Savings Activity ({entries.length})</span>
            </span>
            <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${showLedger ? 'rotate-180' : ''}`} />
          </button>

          {showLedger && (
            <div className="divide-y divide-white/5">
              {entries.slice(0, 10).map((e) => {
                const isWithdraw = e.direction === 'withdraw';
                return (
                  <div key={e.id} className="py-2 flex items-center justify-between text-xs font-mono">
                    <div className="min-w-0 pr-2">
                      <p className="font-bold text-slate-100 truncate">
                        {e.destination_name || 'Savings'}
                        {e.source === 'daily_micro_save' && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#FBD8B3]/15 text-[#FBD8B3] text-[9px]">
                            DAILY
                          </span>
                        )}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {e.date} {e.note ? `• ${e.note}` : ''}
                      </p>
                    </div>
                    <span className={`font-black shrink-0 ${isWithdraw ? 'text-[#FFB5A7]' : 'text-[#A8E6CF]'}`}>
                      {isWithdraw ? '-' : '+'}
                      {formatINR(e.amount_inr)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Vault Modal */}
      {isPotModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md velvet-card p-5 space-y-4 border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white font-mono uppercase tracking-wider">
                {editingPot ? 'Edit Savings Vault' : 'New Savings Vault'}
              </h3>
              <button
                type="button"
                onClick={() => setIsPotModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePot} className="space-y-3 font-mono">
              <div>
                <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">Vault Name</label>
                <input
                  type="text"
                  required
                  value={potName}
                  onChange={(e) => setPotName(e.target.value)}
                  placeholder="e.g. Emergency Fund, Index Fund SIP"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#1A1835] border border-white/10 text-xs text-white focus:outline-none focus:border-[#A8E6CF]"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">Type</label>
                <select
                  value={potType}
                  onChange={(e) => setPotType(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#1A1835] border border-white/10 text-xs text-white focus:outline-none focus:border-[#A8E6CF]"
                >
                  {POT_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">Target (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={potTarget}
                    onChange={(e) => setPotTarget(e.target.value)}
                    placeholder="100000"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#1A1835] border border-white/10 text-xs text-white focus:outline-none focus:border-[#A8E6CF]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">Current Balance (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={potInitialBalance}
                    onChange={(e) => setPotInitialBalance(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#1A1835] border border-white/10 text-xs text-white focus:outline-none focus:border-[#A8E6CF]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={potIsDefault}
                  onChange={(e) => setPotIsDefault(e.target.checked)}
                  className="rounded"
                />
                <span>Use as default destination for Daily Micro-Save</span>
              </label>

              <div className="flex items-center justify-between pt-3 border-t border-white/10">
                {editingPot ? (
                  <button
                    type="button"
                    onClick={() => handleDeletePot(editingPot.id)}
                    className="text-xs text-[#FFB5A7] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPotModalOpen(false)}
                    className="px-3 py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingPot}
                    className="px-4 py-2 rounded-xl bg-[#A8E6CF] text-[#1A1835] font-black text-xs cursor-pointer disabled:opacity-50"
                  >
                    {savingPot ? 'Saving...' : editingPot ? 'Save Changes' : 'Create Vault'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lock Money / Withdraw Transfer Modal */}
      {transferPot && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md velvet-card p-5 space-y-4 border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white font-mono">
                {transferDir === 'deposit' ? `Lock Money into ${transferPot.name}` : `Withdraw from ${transferPot.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setTransferPot(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleTransferSubmit} className="space-y-3 font-mono">
              <div>
                <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">Amount (₹)</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  autoFocus
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  placeholder="e.g. 500"
                  className="w-full px-3.5 py-3 rounded-xl bg-[#1A1835] border border-white/15 text-xl font-black text-white focus:outline-none focus:border-[#A8E6CF]"
                />
              </div>

              <div>
                <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">Note (Optional)</label>
                <input
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder={transferDir === 'deposit' ? 'Monthly savings lock' : 'Emergency withdrawal'}
                  className="w-full px-3 py-2 rounded-xl bg-[#1A1835] border border-white/10 text-xs text-white focus:outline-none focus:border-[#A8E6CF]"
                />
              </div>

              <p className="text-[10px] text-slate-400">
                {transferDir === 'deposit'
                  ? 'Locks this amount out of your Available Balance & Daily Allowance without counting it as an expense.'
                  : 'Returns this amount back into your spendable pool.'}
              </p>

              <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setTransferPot(null)}
                  className="px-3 py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingTransfer}
                  className={`px-4 py-2 rounded-xl font-black text-xs cursor-pointer disabled:opacity-50 ${
                    transferDir === 'deposit'
                      ? 'bg-[#A8E6CF] text-[#1A1835]'
                      : 'bg-[#FFB5A7] text-[#1A1835]'
                  }`}
                >
                  {submittingTransfer ? 'Updating...' : transferDir === 'deposit' ? 'Lock Away' : 'Withdraw'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
