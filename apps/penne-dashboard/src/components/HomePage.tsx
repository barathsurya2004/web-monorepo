import React, { useMemo } from 'react';
import {
  Transaction,
  Envelope,
  EnvelopeGroup,
  DashboardSummary,
  ActiveCategory,
  DailyAllowanceSummary,
  DailyMicroSaveState,
  SavingsSummary,
  e5ToAmount,
  parseUtcDate,
} from '@packages/types';
import { WishlistForecastSummary } from '../services/api';
import { DailyAllowanceCard } from './DailyAllowanceCard';
import { DailyMicroSaveCard } from './DailyMicroSaveCard';
import { Button } from '@packages/ui';
import {
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  CreditCard,
  Landmark,
  WifiOff,
  RefreshCw,
  ChevronRight,
  Sparkles,
  PiggyBank,
  Flame
} from 'lucide-react';
import { StatCardsSkeleton, PaymentLimitsSkeleton, TransactionListSkeleton } from './Skeleton';
import { PageTagHeader } from './PageTagHeader';

interface HomePageProps {
  transactions: Transaction[];
  envelopes?: Envelope[];
  envelopeGroups?: EnvelopeGroup[];
  categories?: ActiveCategory[];
  wishlistItemsMap?: Map<string, any>;
  wishlistForecast?: WishlistForecastSummary | null;
  dashboardSummary?: DashboardSummary | null;
  dailyAllowance?: DailyAllowanceSummary | null;
  dailyMicroSave?: DailyMicroSaveState | null;
  savingsSummary?: SavingsSummary | null;
  isLoadingDailyAllowance?: boolean;
  isServerOffline?: boolean;
  isMockMode?: boolean;
  onRetryConnection?: () => void;
  onToggleMock?: () => void;
  onOpenNewTxnModal?: () => void;
  onOpenNewCategoryModal?: () => void;
  onSelectTxnForEdit?: (txn: Transaction) => void;
  onNavigateToTransactions?: () => void;
  onNavigateToSavings?: () => void;
  isLoadingTransactions?: boolean;
  isLoadingEnvelopes?: boolean;
  isLoadingSummary?: boolean;
}

export function formatTransactionDateTime(isoString?: string): { dateStr: string; timeStr: string } {
  const d = parseUtcDate(isoString) || new Date();

  const dateStr = d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short'
  });

  const timeStr = d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  return { dateStr, timeStr };
}

const formatINR = (val: number) => {
  return `₹${Math.round(val).toLocaleString('en-IN')}`;
};

export const HomePage: React.FC<HomePageProps> = ({
  transactions,
  envelopes = [],
  categories = [],
  wishlistItemsMap,
  wishlistForecast,
  dashboardSummary,
  dailyAllowance = null,
  dailyMicroSave = null,
  savingsSummary = null,
  isLoadingDailyAllowance,
  isServerOffline,
  isMockMode,
  onRetryConnection,
  onToggleMock,
  onOpenNewTxnModal,
  onSelectTxnForEdit,
  onNavigateToTransactions,
  onNavigateToSavings,
  isLoadingTransactions,
  isLoadingSummary
}) => {
  const envelopeMap = useMemo(() => {
    const map = new Map<string, { id: string; name?: string }>();
    (envelopes || []).forEach((e) => {
      if (e && e.id) map.set(e.id, e);
    });
    (categories || []).forEach((c) => {
      if (c && c.envelope_id) {
        const existing = map.get(c.envelope_id);
        if (existing) {
          if (!existing.name && c.name) existing.name = c.name;
        } else {
          map.set(c.envelope_id, { id: c.envelope_id, name: c.name });
        }
      }
    });
    return map;
  }, [envelopes, categories]);

  const fallbackCardLimit = useMemo(() => {
    const saved = localStorage.getItem('penne_limit_bank_card');
    const val = saved ? Number(saved) : 25000;
    return Math.min(50000, Math.max(0, isNaN(val) ? 25000 : val));
  }, []);

  const fallbackBankLimit = useMemo(() => {
    const saved = localStorage.getItem('penne_limit_bank_account');
    const val = saved ? Number(saved) : 10000;
    return Math.min(20000, Math.max(0, isNaN(val) ? 10000 : val));
  }, []);

  const cardLimit = (dashboardSummary && dashboardSummary.card_limit_e5 > 0)
    ? e5ToAmount(dashboardSummary.card_limit_e5)
    : fallbackCardLimit;

  const bankLimit = (dashboardSummary && dashboardSummary.bank_limit_e5 > 0)
    ? e5ToAmount(dashboardSummary.bank_limit_e5)
    : fallbackBankLimit;

  const safeTxns = Array.isArray(transactions) ? transactions : [];

  // Sort newest transactions first
  const sortedTxns = [...safeTxns].sort((a, b) => {
    const timeA = parseUtcDate(a.created_at || a.CreatedAt)?.getTime() || 0;
    const timeB = parseUtcDate(b.created_at || b.CreatedAt)?.getTime() || 0;
    return timeB - timeA;
  });

  const recentTxns = sortedTxns.slice(0, 5);

  let totalIncomeE5 = 0;
  let totalSpentE5 = 0;
  let totalRemainingE5 = 0;
  let cardSpentE5 = 0;
  let bankSpentE5 = 0;

  if (dashboardSummary) {
    totalIncomeE5 = dashboardSummary.total_income_e5;
    totalSpentE5 = dashboardSummary.total_expense_e5;
    totalRemainingE5 = dashboardSummary.total_remaining_e5;
    cardSpentE5 = dashboardSummary.card_spent_e5;
    bankSpentE5 = dashboardSummary.bank_spent_e5;
  } else {
    totalIncomeE5 = sortedTxns
      .filter((t) => t && t.txn_type === 'credit')
      .reduce((acc, t) => acc + (t.amount_e5 || 0), 0);

    const debitTxns = sortedTxns.filter((t) => t && t.txn_type === 'debit');

    cardSpentE5 = debitTxns
      .filter((t) => t.payment_method === 'bank_card')
      .reduce((acc, t) => acc + (t.amount_e5 || 0), 0);

    bankSpentE5 = debitTxns
      .filter((t) => t.payment_method !== 'bank_card')
      .reduce((acc, t) => acc + (t.amount_e5 || 0), 0);

    totalSpentE5 = cardSpentE5 + bankSpentE5;
    totalRemainingE5 = totalIncomeE5 - totalSpentE5;
  }

  const cardSpentAmount = e5ToAmount(cardSpentE5);
  const bankSpentAmount = e5ToAmount(bankSpentE5);
  const totalRemainingAmount = e5ToAmount(totalRemainingE5);
  const totalIncomeAmount = e5ToAmount(totalIncomeE5);
  const totalSpentAmount = e5ToAmount(totalSpentE5);

  // Monthly budget set by user (strictly used for budget progress, safe daily spend & hero card color)
  const monthlyBudgetAmount =
    (dailyAllowance && dailyAllowance.cycle_budget_inr > 0
      ? dailyAllowance.cycle_budget_inr
      : 0) ||
    (wishlistForecast && wishlistForecast.monthly_budget_e5 > 0
      ? e5ToAmount(wishlistForecast.monthly_budget_e5)
      : 0);

  const hasBudgetSet = monthlyBudgetAmount > 0;
  const budgetRemainingAmount = hasBudgetSet ? monthlyBudgetAmount - totalSpentAmount : 0;
  const budgetUsedPct = hasBudgetSet ? Math.round((totalSpentAmount / monthlyBudgetAmount) * 100) : 0;

  // Hero card tone reacts strictly to budget utilization (<75% Mint, 75-100% Apricot, >100% Coral)
  const heroCardClass = !hasBudgetSet
    ? 'hero-apricot-card'
    : budgetUsedPct > 100
    ? 'hero-coral-card'
    : budgetUsedPct >= 75
    ? 'hero-apricot-card'
    : 'hero-mint-card';

  const cardPct = cardLimit > 0 ? Math.min(Math.round((cardSpentAmount / cardLimit) * 100), 100) : 0;
  const bankPct = bankLimit > 0 ? Math.min(Math.round((bankSpentAmount / bankLimit) * 100), 100) : 0;

  return (
    <div className="w-full max-w-md mx-auto px-4 py-3 space-y-4 animate-fadeIn pb-32 overflow-x-clip">
      {/* Top Tag Header */}
      <PageTagHeader
        title="Overview & Pulse"
        dotColor="#A8E6CF"
        badgeText="Live Balances"
      />

      {/* Explicit Server Offline Banner */}
      {isServerOffline && !isMockMode && (
        <div className="velvet-card p-4 space-y-3 text-left border-rose-500/30 bg-rose-950/30">
          <div className="flex items-center gap-2 text-rose-300">
            <WifiOff className="w-5 h-5 shrink-0" />
            <h3 className="font-extrabold text-sm text-white">Google Sheets Unreachable</h3>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed font-mono">
            Could not sync with your Google Sheets Apps Script endpoint. Check your connection and try again.
          </p>
          <div className="flex items-center gap-2 pt-1">
            {onRetryConnection && (
              <Button size="sm" variant="pastelRose" onClick={onRetryConnection} className="gap-1.5 font-bold text-xs">
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Connection</span>
              </Button>
            )}
            {onToggleMock && (
              <Button size="sm" variant="secondary" onClick={onToggleMock} className="text-xs">
                Switch to Demo Mode
              </Button>
            )}
          </div>
        </div>
      )}

      {/* BUDGET-REACTIVE HERO CARD */}
      {isLoadingSummary ? (
        <StatCardsSkeleton />
      ) : (
        <div className={`${heroCardClass} p-5 relative overflow-hidden group transition-colors duration-300 space-y-4`}>
          {/* Top Row: Total Spend (Left) + Savings Vaults Mini-Card (Right) */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono font-bold tracking-wider uppercase text-indigo-950/70">
                  Total Spend
                </span>
                {hasBudgetSet && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[9px] font-mono font-black uppercase tracking-wider ${
                      budgetUsedPct > 100
                        ? 'bg-rose-950/20 text-rose-950'
                        : budgetUsedPct >= 75
                        ? 'bg-amber-950/15 text-amber-950'
                        : 'bg-emerald-950/15 text-emerald-950'
                    }`}
                  >
                    {budgetUsedPct}% of budget
                  </span>
                )}
              </div>

              <div className="flex items-baseline gap-1.5 flex-wrap">
                <div className="text-3xl sm:text-4xl font-black tracking-tight text-indigo-950 font-mono leading-none">
                  {formatINR(totalSpentAmount)}
                </div>
                {hasBudgetSet && (
                  <span className="text-xs font-mono font-bold text-indigo-950/65">
                    / {formatINR(monthlyBudgetAmount)}
                  </span>
                )}
              </div>
            </div>

            {/* Savings Vaults Corner Mini-Card */}
            <button
              type="button"
              onClick={onNavigateToSavings}
              className="bg-[#1A1835]/90 hover:bg-[#1A1835] text-white rounded-2xl px-3 py-2.5 shadow-[0_8px_20px_rgba(26,24,53,0.28)] border border-white/10 active:scale-95 transition-all text-right shrink-0 cursor-pointer"
              title="Open Savings Vaults"
            >
              <div className="flex items-center justify-end gap-1 text-[9px] font-mono font-bold uppercase tracking-wider text-slate-300 leading-none">
                <PiggyBank className="w-3 h-3 text-[#A8E6CF]" />
                <span>Vaults</span>
              </div>
              <div className="text-sm font-black font-mono text-white mt-1 leading-none">
                {formatINR(savingsSummary?.total_saved_inr || 0)}
              </div>
              <div className="flex items-center justify-end gap-1 text-[9px] font-mono font-bold text-[#FBD8B3] mt-1 leading-none">
                <Flame className="w-2.5 h-2.5 shrink-0" />
                <span>{dailyMicroSave?.current_streak_days || 0}d streak</span>
              </div>
            </button>
          </div>

          {/* Full-Width Budget Progress Bar & Split/Record CTA */}
          <div className="space-y-2.5">
            {hasBudgetSet && (
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-indigo-950/15 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      budgetUsedPct > 100 ? 'bg-rose-900' : 'bg-indigo-950'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, budgetUsedPct))}%` }}
                  />
                </div>
                <p className="text-[10px] font-mono font-semibold text-indigo-950/75">
                  {budgetRemainingAmount >= 0
                    ? `${formatINR(budgetRemainingAmount)} left in budget`
                    : `${formatINR(Math.abs(budgetRemainingAmount))} over monthly budget`}
                </p>
              </div>
            )}

            {onOpenNewTxnModal && (
              <div>
                <button
                  onClick={onOpenNewTxnModal}
                  className="px-4 py-2 rounded-xl bg-[#232044] hover:bg-[#2C2856] text-white font-bold text-xs shadow-md active:scale-95 transition-all duration-200 flex items-center gap-1.5 cursor-pointer hover:shadow-lg"
                >
                  <span>Split / Record</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#FBD8B3]" />
                </button>
              </div>
            )}
          </div>

          {/* Salary Inflow vs Net Remaining (Savings Pool) at bottom of card */}
          <div className="pt-3.5 border-t border-indigo-950/15 grid grid-cols-2 gap-3 text-indigo-950">
            <div>
              <span className="text-[9px] font-mono uppercase text-indigo-950/65 block font-bold">
                Salary / Inflow
              </span>
              <span className="text-xs sm:text-sm font-bold font-mono text-emerald-950 flex items-center gap-1">
                <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                {formatINR(totalIncomeAmount)}
              </span>
              <span className="text-[9px] font-mono text-indigo-950/55 block">
                Cash received
              </span>
            </div>
            <div>
              <span className="text-[9px] font-mono uppercase text-indigo-950/65 block font-bold">
                Net Remaining
              </span>
              <span
                className={`text-xs sm:text-sm font-bold font-mono flex items-center gap-1 ${
                  totalRemainingAmount >= 0 ? 'text-indigo-950 font-black' : 'text-rose-950 font-black'
                }`}
              >
                {totalRemainingAmount >= 0 ? (
                  <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                ) : (
                  <ArrowUpRight className="w-3.5 h-3.5 text-rose-800 shrink-0" />
                )}
                {formatINR(totalRemainingAmount)}
              </span>
              <span className="text-[9px] font-mono text-indigo-950/55 block">
                {totalRemainingAmount >= 0 ? 'Available for savings' : 'Exceeds inflow'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* BE-Computed Self-Healing Daily Allowance */}
      <DailyAllowanceCard allowance={dailyAllowance} isLoading={isLoadingDailyAllowance} />

      {/* BE-Computed Daily ₹10–₹50 Micro-Savings Challenge */}
      <DailyMicroSaveCard
        microSave={dailyMicroSave}
        savingsSummary={savingsSummary}
        wishlistForecast={wishlistForecast}
      />

      {/* Alert if current expenses borrowed from next month's salary */}
      {dashboardSummary?.buffered_used_e5 && dashboardSummary.buffered_used_e5 > 0 ? (
        <div className="velvet-card p-3.5 border-amber-500/40 bg-amber-950/20 flex items-start gap-2.5 text-xs text-amber-200">
          <div className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0 mt-0.5 font-bold font-mono text-[10px]">
            !
          </div>
          <div className="space-y-0.5">
            <p className="font-bold text-amber-100">
              Dipping into Next Month's Salary
            </p>
            <p className="text-[11px] text-amber-200/80 leading-relaxed font-mono">
              Last month's budget ran out. <span className="font-bold text-amber-100">{formatINR(e5ToAmount(dashboardSummary.buffered_used_e5))}</span> was deducted from your incoming salary buffer to keep spending funded.
            </p>
          </div>
        </div>
      ) : null}

      {/* Next Cadence Buffered Paycheck Card */}
      {dashboardSummary?.buffered_remaining_e5 && dashboardSummary.buffered_remaining_e5 > 0 ? (
        <div className="velvet-card p-3.5 border-indigo-500/30 bg-[#1D1A3B] flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-xl bg-[#232044] border border-[#FBD8B3]/30 flex items-center justify-center text-[#FBD8B3] shrink-0 font-bold text-xs">
              ₹
            </div>
            <div>
              <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400 block font-bold">
                Next Month Buffer
              </span>
              <span className="text-xs sm:text-sm font-bold font-mono text-emerald-300">
                +{formatINR(e5ToAmount(dashboardSummary.buffered_remaining_e5))}
              </span>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-[#FBD8B3]/10 text-[#FBD8B3] text-[9px] font-mono font-bold border border-[#FBD8B3]/20">
            Unlocks on 1st
          </span>
        </div>
      ) : null}

      {/* PAYMENT RAILS VELOCITY WITH DOTTED SLIDERS & CREAM KNOBS */}
      {isLoadingSummary ? (
        <PaymentLimitsSkeleton />
      ) : (
        <div className="velvet-card p-4 space-y-4">
          <div className="flex justify-between items-center text-xs">
            <span className="font-bold text-white uppercase tracking-wider flex items-center gap-1.5 font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-[#FBD8B3]"></span>
              Payment Rails Velocity
            </span>
            <span className="text-[10px] font-mono text-slate-400">Monthly Burn</span>
          </div>

          {/* Rail 1: Bank Card */}
          <div className="velvet-card-subtle p-3 space-y-2">
            <div className="flex justify-between items-center text-xs">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-xl bg-[#C8B6FF]/25 text-[#C8B6FF] flex items-center justify-center text-xs font-mono font-bold shadow-sm">
                  CC
                </div>
                <div>
                  <span className="font-bold text-slate-100 block text-xs">Future Me (CC)</span>
                  <span className="text-[10px] font-mono text-slate-400">Credit Card Limit</span>
                </div>
              </div>
              <div className="text-right font-mono">
                <span className="text-slate-100 font-bold text-xs">{formatINR(cardSpentAmount)}</span>
                <span className="text-slate-400 text-[10px]"> / {formatINR(cardLimit)}</span>
              </div>
            </div>

            {/* Slider Track with Dotted Snap Markers */}
            <div className="relative h-4 w-full bg-[#1A1835]/90 rounded-full p-0.5 flex items-center overflow-hidden border border-white/5 track-dots">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#C8B6FF] to-[#A7D7F9] transition-all duration-500 shadow-sm"
                style={{ width: `${cardPct}%` }}
              />
              <div
                className="absolute w-4 h-4 rounded-full bg-[#FDE2B8] border-2 border-[#2C2856] shadow-md -ml-2 pointer-events-none transition-all duration-300"
                style={{ left: `${Math.max(4, Math.min(96, cardPct))}%` }}
              />
            </div>

            <div className="flex justify-between text-[10px] font-mono text-slate-400">
              <span>{cardPct}% consumed</span>
              <span className="text-[#FBD8B3] font-medium">{formatINR(Math.max(0, cardLimit - cardSpentAmount))} headroom</span>
            </div>
          </div>

          {/* Rail 2: Bank Account Liquid Vault */}
          <div className="velvet-card-subtle p-3 space-y-2">
            <div className="flex justify-between items-center text-xs">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-xl bg-[#A7D7F9]/25 text-[#A7D7F9] flex items-center justify-center text-xs font-mono font-bold shadow-sm">
                  UPI
                </div>
                <div>
                  <span className="font-bold text-slate-100 block text-xs">Real Money (UPI)</span>
                  <span className="text-[10px] font-mono text-slate-400">Direct Bank &amp; UPI Rail</span>
                </div>
              </div>
              <div className="text-right font-mono">
                <span className="text-slate-100 font-bold text-xs">{formatINR(bankSpentAmount)}</span>
                <span className="text-slate-400 text-[10px]"> / {formatINR(bankLimit)}</span>
              </div>
            </div>

            {/* Slider Track */}
            <div className="relative h-4 w-full bg-[#1A1835]/90 rounded-full p-0.5 flex items-center overflow-hidden border border-white/5 track-dots">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#A7D7F9] to-[#A8E6CF] transition-all duration-500 shadow-sm"
                style={{ width: `${bankPct}%` }}
              />
              <div
                className="absolute w-4 h-4 rounded-full bg-[#FDE2B8] border-2 border-[#2C2856] shadow-md -ml-2 pointer-events-none transition-all duration-300"
                style={{ left: `${Math.max(4, Math.min(96, bankPct))}%` }}
              />
            </div>

            <div className="flex justify-between text-[10px] font-mono text-slate-400">
              <span>{bankPct}% consumed</span>
              <span className="text-[#FBD8B3] font-medium">{formatINR(Math.max(0, bankLimit - bankSpentAmount))} headroom</span>
            </div>
          </div>
        </div>
      )}

      {/* RECENT TRANSACTIONS FEED */}
      <div className="velvet-card p-4 space-y-3">
        <div className="flex justify-between items-center">
          <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5 font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-[#FBD8B3]"></span>
            Recently Recorded
          </span>
          {onNavigateToTransactions && (
            <button
              onClick={onNavigateToTransactions}
              className="text-xs font-mono text-[#FBD8B3] hover:underline flex items-center gap-0.5 cursor-pointer transition-colors"
            >
              <span>View All ({safeTxns.length})</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {isLoadingTransactions ? (
          <TransactionListSkeleton count={4} />
        ) : recentTxns.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-xs font-mono">
            No transactions recorded yet. Tap '+ New Expense' to get started!
          </div>
        ) : (
          <div className="divide-y divide-white/[0.05]">
            {recentTxns.map((tx) => {
              const isCredit = tx.txn_type === 'credit';
              const isTransfer = tx.txn_type === 'transfer';
              const isWishlist = !!(tx.wishlist_item_id || (tx.description && tx.description.toLowerCase().startsWith('wishlist')));
              const { dateStr, timeStr } = formatTransactionDateTime(tx.created_at || tx.CreatedAt);
              const assignedEnv = tx.envelope_id ? envelopeMap.get(tx.envelope_id) : null;
              const rawEnvName = assignedEnv?.name;
              const envDisplayName =
                !rawEnvName || rawEnvName.toLowerCase() === 'default' || rawEnvName.toLowerCase() === 'uncategorized'
                  ? undefined
                  : rawEnvName;
              let heading = envDisplayName || (isCredit
                ? 'Income'
                : isTransfer
                ? 'Transfer'
                : 'Other');

              if (isWishlist) {
                let targetTitle = '';
                if (tx.wishlist_item_id && wishlistItemsMap?.has(tx.wishlist_item_id)) {
                  targetTitle = wishlistItemsMap.get(tx.wishlist_item_id)?.title || '';
                } else if (tx.description) {
                  targetTitle = tx.description.replace(/^wishlist:\s*/i, '').trim();
                }
                heading = targetTitle ? `Funding: ${targetTitle}` : 'Wishlist Funding';
              }

              return (
                <div
                  key={tx.id}
                  onClick={() => onSelectTxnForEdit?.(tx)}
                  className="py-2.5 flex items-center justify-between cursor-pointer hover:bg-white/[0.04] hover:translate-x-1 -mx-2 px-2 rounded-xl transition-all duration-200 group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
                        isCredit
                          ? 'bg-[#A8E6CF]/20 text-[#A8E6CF] border border-[#A8E6CF]/30'
                          : isTransfer
                          ? 'bg-[#FBD8B3]/20 text-[#FBD8B3] border border-[#FBD8B3]/30'
                          : isWishlist
                          ? 'bg-[#A8E6CF]/20 text-[#A8E6CF] border border-[#A8E6CF]/40 shadow-sm shadow-[#A8E6CF]/10'
                          : tx.payment_method === 'bank_card'
                          ? 'bg-[#C8B6FF]/20 text-[#C8B6FF] border border-[#C8B6FF]/35'
                          : 'bg-[#64D2FF]/20 text-[#64D2FF] border border-[#64D2FF]/35'
                      }`}
                    >
                      {isCredit ? (
                        <ArrowDownLeft className="w-4 h-4 text-[#A8E6CF]" />
                      ) : isTransfer ? (
                        <ArrowLeftRight className="w-4 h-4 text-[#FBD8B3]" />
                      ) : isWishlist ? (
                        <Sparkles className="w-4 h-4 text-[#A8E6CF]" />
                      ) : tx.payment_method === 'bank_card' ? (
                        <CreditCard className="w-4 h-4 text-[#C8B6FF]" />
                      ) : (
                        <Landmark className="w-4 h-4 text-[#64D2FF]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <p className="text-xs font-bold text-slate-100 truncate group-hover:text-[#FBD8B3] transition-colors">
                          {heading}
                        </p>
                        {isWishlist && (
                          <span
                            className="px-1.5 py-0.5 rounded text-[9px] font-mono font-black shrink-0 tracking-wider uppercase leading-none shadow-sm bg-[#A8E6CF]/20 text-[#A8E6CF] border border-[#A8E6CF]/40"
                            title="Wishlist Allocation"
                          >
                            WISH
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-black shrink-0 tracking-wider uppercase leading-none shadow-sm ${
                            tx.payment_method === 'bank_card'
                              ? 'bg-[#C8B6FF]/25 text-[#E2D8FF] border border-[#C8B6FF]/55'
                              : 'bg-[#64D2FF]/20 text-[#64D2FF] border border-[#64D2FF]/50'
                          }`}
                          title={tx.payment_method === 'bank_card' ? 'Future Me (CC)' : 'Real Money (UPI)'}
                        >
                          {tx.payment_method === 'bank_card' ? 'CC' : 'BA'}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        {dateStr} • {timeStr}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0 pl-2 font-mono">
                    <span
                      className={`text-xs font-bold ${
                        isCredit ? 'text-[#A8E6CF]' : 'text-slate-100'
                      }`}
                    >
                      {isCredit ? '+' : '-'}{formatINR(e5ToAmount(tx.amount_e5))}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
