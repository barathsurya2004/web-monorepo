import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DailyAllowanceSummary } from '@packages/types';
import { api } from '../services/api';
import { QUERY_KEYS } from '../hooks/useDashboardData';
import { Flame, TrendingUp, TrendingDown, Lock, CalendarClock, Sparkles, Pencil, Check, X } from 'lucide-react';

interface DailyAllowanceCardProps {
  allowance: DailyAllowanceSummary | null;
  isLoading?: boolean;
}

const formatINR = (val: number) => {
  const neg = val < 0;
  return `${neg ? '-' : ''}₹${Math.round(Math.abs(val)).toLocaleString('en-IN')}`;
};

export const DailyAllowanceCard: React.FC<DailyAllowanceCardProps> = ({ allowance, isLoading }) => {
  const queryClient = useQueryClient();
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState('');
  const [savingBudget, setSavingBudget] = useState(false);

  if (isLoading && !allowance) {
    return (
      <div className="velvet-card p-4 space-y-3 animate-pulse">
        <div className="h-3 w-36 bg-white/10 rounded" />
        <div className="h-8 w-44 bg-white/10 rounded" />
        <div className="h-2.5 w-full bg-white/10 rounded-full" />
      </div>
    );
  }

  if (!allowance || allowance.cycle_budget_inr <= 0) return null;

  const isOverCycle = allowance.status === 'over_cycle';
  const isHealing = allowance.status === 'healing';
  const isThriving = allowance.status === 'thriving';

  const usedToday = allowance.spent_today_inr + allowance.locked_savings_today_inr;
  const pctUsed =
    allowance.today_allowance_inr > 0
      ? Math.min(100, Math.round((usedToday / allowance.today_allowance_inr) * 100))
      : 100;

  const statusMeta = isOverCycle
    ? { label: 'Cycle Exhausted', badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40', bar: 'bg-[#FFB5A7]' }
    : isHealing
    ? { label: 'Self-Healing', badge: 'bg-amber-500/20 text-amber-200 border-amber-500/40', bar: 'bg-[#FBD8B3]' }
    : isThriving
    ? { label: 'Zero-Spend Today', badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', bar: 'bg-[#A8E6CF]' }
    : { label: 'On Track', badge: 'bg-[#A8E6CF]/20 text-[#A8E6CF] border-[#A8E6CF]/35', bar: 'bg-[#A8E6CF]' };

  const tomorrowUp = allowance.tomorrow_delta_inr >= 0;

  const handleSaveInlineBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Math.round(Number(budgetDraft));
    if (!num || num <= 0) return;
    setSavingBudget(true);
    try {
      await api.updateSettings({ MONTHLY_BUDGET_INR: num, ALLOWANCE_SOURCE: 'monthly_budget' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyAllowance }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyMicroSave }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wishlist }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.settings }),
      ]);
      setEditingBudget(false);
    } finally {
      setSavingBudget(false);
    }
  };

  return (
    <div className="velvet-card p-4 space-y-3 border border-white/10 shadow-xl relative overflow-hidden">
      <div className="absolute -right-8 -top-8 w-28 h-28 bg-[#A8E6CF]/10 rounded-full blur-2xl pointer-events-none" />

      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-xl bg-[#232044] border border-[#A8E6CF]/30 flex items-center justify-center text-[#A8E6CF] shrink-0">
            {isThriving ? <Sparkles className="w-3.5 h-3.5" /> : <Flame className="w-3.5 h-3.5" />}
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold block leading-none">
              Today&apos;s Safe Limit
            </span>
            <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400 mt-0.5">
              <span>
                {formatINR(allowance.cycle_budget_inr)}/mo • {allowance.days_remaining}d left
              </span>
              {!editingBudget && (
                <button
                  type="button"
                  onClick={() => {
                    setBudgetDraft(String(allowance.cycle_budget_inr));
                    setEditingBudget(true);
                  }}
                  className="text-[#FBD8B3] hover:text-white p-0.5 rounded cursor-pointer"
                  title="Edit Monthly Budget"
                >
                  <Pencil className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          </div>
        </div>
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border shrink-0 ${statusMeta.badge}`}>
          {statusMeta.label}
        </span>
      </div>

      {/* Inline Monthly Budget Quick Editor */}
      {editingBudget && (
        <form
          onSubmit={handleSaveInlineBudget}
          className="flex items-center gap-2 p-2 rounded-xl bg-[#1A1835] border border-[#FBD8B3]/35 font-mono text-xs"
        >
          <span className="text-slate-400 text-[10px] shrink-0">Budget ₹</span>
          <input
            type="number"
            min="100"
            step="500"
            autoFocus
            value={budgetDraft}
            onChange={(e) => setBudgetDraft(e.target.value)}
            className="flex-1 min-w-0 bg-transparent text-white font-bold focus:outline-none"
          />
          <button
            type="submit"
            disabled={savingBudget}
            className="p-1.5 rounded-lg bg-[#A8E6CF] text-[#1A1835] cursor-pointer disabled:opacity-50"
            title="Save Monthly Budget"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setEditingBudget(false)}
            className="p-1.5 rounded-lg bg-white/10 text-slate-300 cursor-pointer"
            title="Cancel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      {/* Main Stamina Number */}
      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="flex items-baseline gap-2">
            <span
              className={`text-2xl sm:text-3xl font-black font-mono tracking-tight ${
                allowance.today_remaining_inr < 0 ? 'text-[#FFB5A7]' : 'text-white'
              }`}
            >
              {formatINR(allowance.today_remaining_inr)}
            </span>
            <span className="text-[11px] font-mono text-slate-400">
              left of {formatINR(allowance.today_allowance_inr)}/day
            </span>
          </div>
          <p className="text-[10px] font-mono text-slate-400 mt-0.5">
            Spent today: <span className="text-slate-200 font-semibold">{formatINR(allowance.spent_today_inr)}</span>
            {allowance.locked_savings_today_inr > 0 && (
              <>
                {' '}• Locked: <span className="text-[#A8E6CF] font-semibold">{formatINR(allowance.locked_savings_today_inr)}</span>
              </>
            )}
          </p>
        </div>

        {/* Tomorrow Self-Healing Delta Pill */}
        {allowance.days_remaining > 1 && (
          <div
            className={`px-2.5 py-1.5 rounded-xl border text-right font-mono shrink-0 ${
              tomorrowUp
                ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-950/40 border-amber-500/30 text-amber-200'
            }`}
            title="Unused budget today rolls forward; overspending spreads across remaining days"
          >
            <span className="text-[9px] uppercase tracking-wider text-slate-400 block leading-none mb-0.5">
              Tomorrow&apos;s Limit
            </span>
            <span className="text-xs font-black flex items-center justify-end gap-1">
              {tomorrowUp ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
              {formatINR(allowance.tomorrow_projected_inr)}
            </span>
            <span className="text-[9px] opacity-85 block">
              {allowance.tomorrow_delta_inr >= 0 ? '+' : ''}
              {formatINR(allowance.tomorrow_delta_inr)}/d
            </span>
          </div>
        )}
      </div>

      {/* Stamina Bar */}
      <div className="space-y-1">
        <div className="relative h-2.5 w-full bg-[#1A1835] rounded-full overflow-hidden p-0.5 border border-white/5">
          <div
            className={`h-full rounded-full transition-all duration-500 ${statusMeta.bar}`}
            style={{ width: `${Math.max(0, Math.min(100, 100 - pctUsed))}%` }}
          />
        </div>
      </div>

      {/* Footer: Pace / Zero-Day Forecast & Locked Savings */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5 text-[10px] font-mono flex-wrap">
        <span className="text-slate-300 flex items-center gap-1.5">
          <CalendarClock className="w-3.5 h-3.5 text-[#FBD8B3]" />
          {allowance.projected_zero_date ? (
            <span className="text-[#FFB5A7]">
              At {formatINR(allowance.trailing_7d_avg_inr)}/d pace: runs out {allowance.projected_zero_date}
            </span>
          ) : (
            <span className="text-[#A8E6CF]">
              At {formatINR(allowance.trailing_7d_avg_inr)}/d pace: +{formatINR(Math.max(0, allowance.projected_surplus_inr))} left by month-end
            </span>
          )}
        </span>

        {allowance.locked_savings_cycle_inr > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#A8E6CF]/15 text-[#A8E6CF] border border-[#A8E6CF]/30 font-bold">
            <Lock className="w-2.5 h-2.5" />
            <span>{formatINR(allowance.locked_savings_cycle_inr)} locked</span>
          </span>
        )}
      </div>
    </div>
  );
};
