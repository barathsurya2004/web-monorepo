import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { User, Transaction, DashboardSummary, e5ToAmount } from '@packages/types';
import { api } from '../services/api';
import { queryClient } from '../services/queryClient';
import { QUERY_KEYS } from '../hooks/useDashboardData';
import {
  FileSpreadsheet,
  ExternalLink,
  Lock,
  Wallet,
  TrendingUp,
  TrendingDown,
  CreditCard,
  Landmark,
  ArrowLeft,
  SlidersHorizontal,
  Save,
  Check
} from 'lucide-react';
import { Button } from '@packages/ui';
import { UserProfileSkeleton } from './Skeleton';
import { PageTagHeader } from './PageTagHeader';

interface AccountViewProps {
  user: User | null;
  transactions?: Transaction[];
  dashboardSummary?: DashboardSummary | null;
  sheetUrl?: string;
  spreadsheetName?: string;
  onLockVault?: () => void;
  isLoadingUser?: boolean;
  isLoadingTransactions?: boolean;
  isLoadingSummary?: boolean;
  onBack?: () => void;
}

const formatINR = (val: number) => {
  return `₹${Math.round(val).toLocaleString('en-IN')}`;
};

export const AccountView: React.FC<AccountViewProps> = ({
  user,
  transactions = [],
  dashboardSummary,
  sheetUrl,
  spreadsheetName = 'Bank Transactions Tracker',
  onLockVault,
  isLoadingUser,
  onBack
}) => {

  // Local storage state for spending limits
  const [cardLimit, setCardLimit] = useState<number>(() => {
    const saved = localStorage.getItem('penne_limit_bank_card');
    const val = saved ? Number(saved) : 25000;
    return Math.min(50000, Math.max(0, isNaN(val) ? 25000 : val));
  });

  const [bankLimit, setBankLimit] = useState<number>(() => {
    const saved = localStorage.getItem('penne_limit_bank_account');
    const val = saved ? Number(saved) : 10000;
    return Math.min(20000, Math.max(0, isNaN(val) ? 10000 : val));
  });

  const [cardLimitStr, setCardLimitStr] = useState<string>(() => String(cardLimit));
  const [bankLimitStr, setBankLimitStr] = useState<string>(() => String(bankLimit));
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Google Sheets Settings Form State
  const { data: sheetSettings } = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => api.getSettings(),
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
  });

  const [monthlyBudgetStr, setMonthlyBudgetStr] = useState<string>('100000');
  const [salaryDayStr, setSalaryDayStr] = useState<string>('25');
  const [allowanceSource, setAllowanceSource] = useState<string>('monthly_budget');
  const [microSaveMode, setMicroSaveMode] = useState<string>('reward_low_spend');
  const [microSaveMinStr, setMicroSaveMinStr] = useState<string>('10');
  const [microSaveMaxStr, setMicroSaveMaxStr] = useState<string>('50');
  const [headlineCpiStr, setHeadlineCpiStr] = useState<string>('5');
  const [savingSettings, setSavingSettings] = useState<boolean>(false);
  const [savedBanner, setSavedBanner] = useState<boolean>(false);

  useEffect(() => {
    if (!sheetSettings) return;
    if (sheetSettings.CARD_LIMIT_INR !== undefined) {
      const c = Number(sheetSettings.CARD_LIMIT_INR) || 25000;
      setCardLimit(c);
      setCardLimitStr(String(c));
    }
    if (sheetSettings.BANK_LIMIT_INR !== undefined) {
      const b = Number(sheetSettings.BANK_LIMIT_INR) || 10000;
      setBankLimit(b);
      setBankLimitStr(String(b));
    }
    if (sheetSettings.MONTHLY_BUDGET_INR !== undefined) {
      setMonthlyBudgetStr(String(sheetSettings.MONTHLY_BUDGET_INR));
    }
    if (sheetSettings.SALARY_DAY !== undefined) {
      setSalaryDayStr(String(sheetSettings.SALARY_DAY));
    }
    if (sheetSettings.ALLOWANCE_SOURCE) {
      setAllowanceSource(String(sheetSettings.ALLOWANCE_SOURCE));
    }
    if (sheetSettings.MICRO_SAVE_MODE) {
      setMicroSaveMode(String(sheetSettings.MICRO_SAVE_MODE));
    }
    if (sheetSettings.MICRO_SAVE_MIN_INR !== undefined) {
      setMicroSaveMinStr(String(sheetSettings.MICRO_SAVE_MIN_INR));
    }
    if (sheetSettings.MICRO_SAVE_MAX_INR !== undefined) {
      setMicroSaveMaxStr(String(sheetSettings.MICRO_SAVE_MAX_INR));
    }
    if (sheetSettings.HEADLINE_CPI_PCT !== undefined) {
      setHeadlineCpiStr(String(sheetSettings.HEADLINE_CPI_PCT));
    }
  }, [sheetSettings]);

  const handleSaveSheetSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSavedBanner(false);
    try {
      await api.updateSettings({
        MONTHLY_BUDGET_INR: Math.max(0, Math.round(Number(monthlyBudgetStr) || 0)),
        SALARY_DAY: Math.min(31, Math.max(1, Math.round(Number(salaryDayStr) || 25))),
        ALLOWANCE_SOURCE: allowanceSource,
        MICRO_SAVE_MODE: microSaveMode,
        MICRO_SAVE_MIN_INR: Math.max(1, Math.round(Number(microSaveMinStr) || 10)),
        MICRO_SAVE_MAX_INR: Math.max(1, Math.round(Number(microSaveMaxStr) || 50)),
        HEADLINE_CPI_PCT: Math.max(0, Number(headlineCpiStr) || 5),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.settings }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyAllowance }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyMicroSave }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboardSummary }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wishlist }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.personalInflation }),
      ]);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2500);
    } finally {
      setSavingSettings(false);
    }
  };

  const persistLimitsToSheet = (nextCard: number, nextBank: number) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      api
        .updateSettings({ CARD_LIMIT_INR: nextCard, BANK_LIMIT_INR: nextBank })
        .then(() => {
          queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboardSummary });
        })
        .catch(() => {
          // keep localStorage fallback if offline
        });
    }, 600);
  };

  const handleCardLimitChange = (val: number) => {
    const clamped = Math.min(50000, Math.max(0, val));
    setCardLimit(clamped);
    setCardLimitStr(String(clamped));
    localStorage.setItem('penne_limit_bank_card', String(clamped));
    persistLimitsToSheet(clamped, bankLimit);
  };

  const handleBankLimitChange = (val: number) => {
    const clamped = Math.min(20000, Math.max(0, val));
    setBankLimit(clamped);
    setBankLimitStr(String(clamped));
    localStorage.setItem('penne_limit_bank_account', String(clamped));
    persistLimitsToSheet(cardLimit, clamped);
  };

  const handleCardInputBlur = () => {
    const num = Number(cardLimitStr);
    const clamped = isNaN(num) ? 0 : Math.min(50000, Math.max(0, num));
    setCardLimit(clamped);
    setCardLimitStr(String(clamped));
    localStorage.setItem('penne_limit_bank_card', String(clamped));
    persistLimitsToSheet(clamped, bankLimit);
  };

  const handleBankInputBlur = () => {
    const num = Number(bankLimitStr);
    const clamped = isNaN(num) ? 0 : Math.min(20000, Math.max(0, num));
    setBankLimit(clamped);
    setBankLimitStr(String(clamped));
    localStorage.setItem('penne_limit_bank_account', String(clamped));
    persistLimitsToSheet(cardLimit, clamped);
  };

  const userName = user?.name || 'Barath';
  const firstLetter = userName.charAt(0).toUpperCase();

  // Live balances: derive from dashboardSummary if provided, or compute from transactions
  const safeTxns = Array.isArray(transactions) ? transactions : [];

  const {
    totalIncomeAmt,
    totalSpentAmt,
    totalRemainingAmt,
    cardSpentAmt,
    bankSpentAmt,
    effectiveCardLimit,
    effectiveBankLimit,
    cardAvailableAmt,
    bankAvailableAmt,
    bufferedRemainingAmt,
    bufferedUsedAmt,
    hasOptimisticTxn
  } = useMemo(() => {
    let incE5 = 0;
    let expE5 = 0;
    let remE5 = 0;
    let cSpentE5 = 0;
    let bSpentE5 = 0;

    if (dashboardSummary) {
      incE5 = dashboardSummary.total_income_e5;
      expE5 = dashboardSummary.total_expense_e5;
      remE5 = dashboardSummary.total_remaining_e5;
      cSpentE5 = dashboardSummary.card_spent_e5;
      bSpentE5 = dashboardSummary.bank_spent_e5;
    } else {
      incE5 = safeTxns
        .filter((t) => t && t.txn_type === 'credit')
        .reduce((acc, t) => acc + (t.amount_e5 || 0), 0);

      const debitTxns = safeTxns.filter((t) => t && t.txn_type === 'debit');

      cSpentE5 = debitTxns
        .filter((t) => t.payment_method === 'bank_card')
        .reduce((acc, t) => acc + (t.amount_e5 || 0), 0);

      bSpentE5 = debitTxns
        .filter((t) => t.payment_method !== 'bank_card')
        .reduce((acc, t) => acc + (t.amount_e5 || 0), 0);

      expE5 = cSpentE5 + bSpentE5;
      remE5 = incE5 - expE5;
    }

    const effCardLim = (dashboardSummary && dashboardSummary.card_limit_e5 > 0)
      ? e5ToAmount(dashboardSummary.card_limit_e5)
      : cardLimit;

    const effBankLim = (dashboardSummary && dashboardSummary.bank_limit_e5 > 0)
      ? e5ToAmount(dashboardSummary.bank_limit_e5)
      : bankLimit;

    const cSpent = e5ToAmount(cSpentE5);
    const bSpent = e5ToAmount(bSpentE5);

    const isOptimistic = safeTxns.some((t) => t && t.id && (t.id.startsWith('opt-') || t.id.startsWith('txn-opt')));

    return {
      totalIncomeAmt: e5ToAmount(incE5),
      totalSpentAmt: e5ToAmount(expE5),
      totalRemainingAmt: e5ToAmount(remE5),
      cardSpentAmt: cSpent,
      bankSpentAmt: bSpent,
      effectiveCardLimit: effCardLim,
      effectiveBankLimit: effBankLim,
      bufferedRemainingAmt: dashboardSummary?.buffered_remaining_e5
        ? e5ToAmount(dashboardSummary.buffered_remaining_e5)
        : 0,
      bufferedUsedAmt: dashboardSummary?.buffered_used_e5
        ? e5ToAmount(dashboardSummary.buffered_used_e5)
        : 0,
      cardAvailableAmt: Math.max(0, effCardLim - cSpent),
      bankAvailableAmt: Math.max(0, effBankLim - bSpent),
      hasOptimisticTxn: isOptimistic
    };
  }, [dashboardSummary, safeTxns, cardLimit, bankLimit]);

  return (
    <div className="w-full max-w-md mx-auto px-4 py-3 space-y-4 animate-fadeIn pb-32 overflow-x-clip">
      {/* Top Tag Header */}
      <PageTagHeader
        title="Settings & Vault"
        dotColor="#FBD8B3"
        rightContent={
          onBack ? (
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-all text-[10px] font-mono border border-white/10 active:scale-95 cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3 text-[#FBD8B3]" />
              <span>Back</span>
            </button>
          ) : (
            <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-mono text-slate-400">
              Security & Profile
            </span>
          )
        }
      />

      {/* Profile Card */}
      {isLoadingUser ? (
        <UserProfileSkeleton />
      ) : (
        <div className="velvet-card p-4 sm:p-5 flex items-center gap-4 shadow-xl">
          <div className="w-14 h-14 rounded-2xl bg-[#232044] border-2 border-[#FBD8B3] flex items-center justify-center text-[#FBD8B3] text-xl font-black shadow-md shrink-0 aspect-square font-mono">
            {firstLetter}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm sm:text-base font-extrabold text-white truncate tracking-tight">
              {userName} <span className="text-slate-400 font-normal text-xs">• Principal User</span>
            </h2>
            <p className="text-[11px] sm:text-xs font-mono text-slate-400 truncate mt-0.5">
              Source: {spreadsheetName}
            </p>
            <span className="inline-flex items-center mt-2 px-2.5 py-0.5 rounded-full bg-[#FBD8B3]/15 text-[#FBD8B3] text-[9px] font-mono font-bold border border-[#FBD8B3]/30 tracking-wider">
              SINGLE USER • 2-WAY SHEETS SYNC
            </span>
          </div>
        </div>
      )}

      {/* Real-time Account Liquidity & Balances (Optimistic Live UI) */}
      <div className="velvet-card p-5 space-y-4 shadow-xl border border-white/10 relative overflow-hidden">
        {/* Glow ambient background accent */}
        <div className="absolute -right-10 -top-10 w-32 h-32 bg-[#FBD8B3]/10 rounded-full blur-2xl pointer-events-none" />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#232044] border border-[#FBD8B3]/30 flex items-center justify-center text-[#FBD8B3]">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-slate-400 block">
                Account Balances
              </span>
              <h3 className="text-xs font-bold text-white font-mono">Net Liquid Funds</h3>
            </div>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1A1835] border border-[#FBD8B3]/20">
            <span
              className={`w-2 h-2 rounded-full ${
                hasOptimisticTxn ? 'bg-[#FBD8B3] animate-ping' : 'bg-emerald-400 animate-pulse'
              }`}
            />
            <span className="text-[10px] font-mono font-bold text-[#FBD8B3]">
              {hasOptimisticTxn ? 'Optimistic Syncing' : 'Instant Active'}
            </span>
          </div>
        </div>

        {/* Big Balance Number */}
        <div className="pt-1">
          <span className="text-xs font-mono text-slate-400 block mb-0.5">Total Available Balance</span>
          <div className="flex items-baseline gap-2">
            <h1 className="text-3xl sm:text-4xl font-black font-mono tracking-tight text-white transition-all duration-300">
              {formatINR(totalRemainingAmt)}
            </h1>
            <span className="text-xs font-mono text-slate-400">INR</span>
          </div>
        </div>

        {/* Income vs Spent Summary Badges */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <div className="bg-[#232044] p-3 rounded-xl border border-white/5 space-y-1">
            <div className="flex items-center gap-1 text-emerald-400 text-[10px] font-mono font-bold">
              <TrendingUp className="w-3 h-3" />
              <span>Total Inflow</span>
            </div>
            <p className="text-sm font-black font-mono text-emerald-300">
              +{formatINR(totalIncomeAmt)}
            </p>
          </div>

          <div className="bg-[#232044] p-3 rounded-xl border border-white/5 space-y-1">
            <div className="flex items-center gap-1 text-[#FBD8B3] text-[10px] font-mono font-bold">
              <TrendingDown className="w-3 h-3" />
              <span>Total Spent</span>
            </div>
            <p className="text-sm font-black font-mono text-[#FBD8B3]">
              -{formatINR(totalSpentAmt)}
            </p>
          </div>
        </div>

        {/* Next Cadence Buffer Section (if received or tapped) */}
        {(bufferedRemainingAmt > 0 || bufferedUsedAmt > 0) && (
          <div className="bg-[#1D1A3B] p-3.5 rounded-xl border border-indigo-500/20 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#FBD8B3] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                Next Cadence Buffer (Unlocks 1st)
              </span>
              <span className="text-xs font-mono font-bold text-emerald-300">
                +{formatINR(bufferedRemainingAmt)}
              </span>
            </div>
            {bufferedUsedAmt > 0 && (
              <p className="text-[11px] font-mono text-amber-300/90 leading-tight">
                ⚠️ {formatINR(bufferedUsedAmt)} was deducted from next month's salary buffer to cover this month's overage.
              </p>
            )}
          </div>
        )}

        {/* Payment Rails Balances Breakdown */}
        <div className="space-y-3 pt-2 border-t border-white/5 font-mono text-xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Payment Rails Breakdown
          </span>

          {/* Tap & Swipe Card Rail */}
          <div className="bg-[#1A1835] p-3 rounded-xl border border-white/5 space-y-2">
            <div className="flex justify-between items-center text-xs">
              <div className="flex items-center gap-2">
                <CreditCard className="w-3.5 h-3.5 text-[#FBD8B3]" />
                <span className="font-semibold text-slate-200">Tap &amp; Swipe (CC)</span>
              </div>
              <span className="text-[#FBD8B3] font-bold">
                {formatINR(cardAvailableAmt)} available
              </span>
            </div>
            <div className="w-full bg-[#232044] h-1.5 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#FBD8B3] to-[#F7A072] rounded-full transition-all duration-300"
                style={{
                  width: `${
                    effectiveCardLimit > 0
                      ? Math.min(100, Math.round((cardSpentAmt / effectiveCardLimit) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Spent: {formatINR(cardSpentAmt)}</span>
              <span>Limit: {formatINR(effectiveCardLimit)}</span>
            </div>
          </div>

          {/* Zap UPI / Bank Rail */}
          <div className="bg-[#1A1835] p-3 rounded-xl border border-white/5 space-y-2">
            <div className="flex justify-between items-center text-xs">
              <div className="flex items-center gap-2">
                <Landmark className="w-3.5 h-3.5 text-[#A7D7F9]" />
                <span className="font-semibold text-slate-200">Zap UPI / Bank</span>
              </div>
              <span className="text-[#A7D7F9] font-bold">
                {formatINR(bankAvailableAmt)} available
              </span>
            </div>
            <div className="w-full bg-[#232044] h-1.5 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#A7D7F9] to-[#70B4E8] rounded-full transition-all duration-300"
                style={{
                  width: `${
                    effectiveBankLimit > 0
                      ? Math.min(100, Math.round((bankSpentAmt / effectiveBankLimit) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Spent: {formatINR(bankSpentAmt)}</span>
              <span>Limit: {formatINR(effectiveBankLimit)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Payment Method Spending Limits Settings (Interactive Sliders + Type-in) */}
      <div className="velvet-card p-4 space-y-4 shadow-xl">
        <div className="flex justify-between items-center">
          <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
            Rail Burn Limits (Monthly)
          </span>
          <span className="text-[10px] font-mono text-[#FBD8B3] font-bold">Instant Reactive</span>
        </div>

        {/* Card Limit Slider & Type-in (0 - 50k) */}
        <div className="space-y-2">
          <div className="flex justify-between items-center text-xs font-mono">
            <span className="text-slate-300">Tap &amp; Swipe (CC) Limit</span>
            <div className="flex items-center gap-1 bg-[#1A1835] border border-white/10 focus-within:border-[#FBD8B3] rounded-lg px-2 py-0.5 transition-colors">
              <span className="text-[11px] font-mono text-slate-400">₹</span>
              <input
                type="number"
                min="0"
                max="50000"
                step="500"
                value={cardLimitStr}
                onChange={(e) => {
                  const raw = e.target.value;
                  setCardLimitStr(raw);
                  const num = Number(raw);
                  if (!isNaN(num) && num >= 0 && num <= 50000) {
                    setCardLimit(num);
                    localStorage.setItem('penne_limit_bank_card', String(num));
                  }
                }}
                onBlur={handleCardInputBlur}
                className="w-16 bg-transparent text-right font-mono font-bold text-xs text-[#FBD8B3] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                placeholder="0"
                aria-label="Tap & Swipe CC Limit input"
              />
            </div>
          </div>
          <input
            type="range"
            min="0"
            max="50000"
            step="1000"
            value={cardLimit}
            onChange={(e) => handleCardLimitChange(Number(e.target.value))}
            className="w-full custom-slider cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-400">
            <span>₹0</span>
            <span>₹25,000</span>
            <span>₹50,000</span>
          </div>
        </div>

        {/* Bank Limit Slider & Type-in (0 - 20k) */}
        <div className="space-y-2 pt-2 border-t border-white/5">
          <div className="flex justify-between items-center text-xs font-mono">
            <span className="text-slate-300">Zap UPI / Bank Limit</span>
            <div className="flex items-center gap-1 bg-[#1A1835] border border-white/10 focus-within:border-[#A7D7F9] rounded-lg px-2 py-0.5 transition-colors">
              <span className="text-[11px] font-mono text-slate-400">₹</span>
              <input
                type="number"
                min="0"
                max="20000"
                step="500"
                value={bankLimitStr}
                onChange={(e) => {
                  const raw = e.target.value;
                  setBankLimitStr(raw);
                  const num = Number(raw);
                  if (!num && num !== 0) return;
                  if (!isNaN(num) && num >= 0 && num <= 20000) {
                    setBankLimit(num);
                    localStorage.setItem('penne_limit_bank_account', String(num));
                  }
                }}
                onBlur={handleBankInputBlur}
                className="w-16 bg-transparent text-right font-mono font-bold text-xs text-[#A7D7F9] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                placeholder="0"
                aria-label="Zap UPI / Bank Limit input"
              />
            </div>
          </div>
          <input
            type="range"
            min="0"
            max="20000"
            step="500"
            value={bankLimit}
            onChange={(e) => handleBankLimitChange(Number(e.target.value))}
            className="w-full custom-slider cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-400">
            <span>₹0</span>
            <span>₹10,000</span>
            <span>₹20,000</span>
          </div>
        </div>
      </div>

      {/* Budget, Daily Allowance & Micro-Save Settings (Synced to Google Sheets Settings Tab) */}
      <form onSubmit={handleSaveSheetSettings} className="velvet-card p-4 space-y-3.5 shadow-xl font-mono">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#FBD8B3]" />
            <span>Engine Settings</span>
          </div>
          {savedBanner && (
            <span className="text-[10px] text-[#A8E6CF] font-bold flex items-center gap-1">
              <Check className="w-3 h-3" />
              Saved to Sheet
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">
              Monthly Budget (₹)
            </label>
            <input
              type="number"
              min="0"
              step="500"
              value={monthlyBudgetStr}
              onChange={(e) => setMonthlyBudgetStr(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#1A1835] border border-white/10 text-xs font-bold text-white focus:outline-none focus:border-[#FBD8B3]"
            />
          </div>
          <div>
            <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">
              Salary Day (1–31)
            </label>
            <input
              type="number"
              min="1"
              max="31"
              value={salaryDayStr}
              onChange={(e) => setSalaryDayStr(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#1A1835] border border-white/10 text-xs font-bold text-white focus:outline-none focus:border-[#FBD8B3]"
            />
          </div>
        </div>

        <div>
          <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">
            Daily Allowance Source
          </label>
          <select
            value={allowanceSource}
            onChange={(e) => setAllowanceSource(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-[#1A1835] border border-white/10 text-xs text-white focus:outline-none focus:border-[#FBD8B3]"
          >
            <option value="monthly_budget">Monthly Budget (Setting above)</option>
            <option value="envelopes">Sum of Envelope Budgets</option>
            <option value="income">Last Month Income</option>
          </select>
        </div>

        <div>
          <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">
            Daily Micro-Save Rule
          </label>
          <select
            value={microSaveMode}
            onChange={(e) => setMicroSaveMode(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-[#1A1835] border border-white/10 text-xs text-white focus:outline-none focus:border-[#FBD8B3]"
          >
            <option value="reward_low_spend">Reward Low Spend (₹0 → Max, Splurge → Min)</option>
            <option value="tax_high_spend">Tax High Spend (Splurge → Max, ₹0 → Min)</option>
          </select>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">
              Min Save (₹)
            </label>
            <input
              type="number"
              min="1"
              value={microSaveMinStr}
              onChange={(e) => setMicroSaveMinStr(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl bg-[#1A1835] border border-white/10 text-xs font-bold text-white focus:outline-none focus:border-[#FBD8B3]"
            />
          </div>
          <div>
            <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">
              Max Save (₹)
            </label>
            <input
              type="number"
              min="1"
              value={microSaveMaxStr}
              onChange={(e) => setMicroSaveMaxStr(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl bg-[#1A1835] border border-white/10 text-xs font-bold text-white focus:outline-none focus:border-[#FBD8B3]"
            />
          </div>
          <div>
            <label className="text-[10px] text-slate-400 uppercase font-bold block mb-1">
              CPI Bench (%)
            </label>
            <input
              type="number"
              min="0"
              step="0.1"
              value={headlineCpiStr}
              onChange={(e) => setHeadlineCpiStr(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl bg-[#1A1835] border border-white/10 text-xs font-bold text-white focus:outline-none focus:border-[#FBD8B3]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={savingSettings}
          className="w-full py-2.5 px-4 rounded-xl bg-[#FBD8B3] hover:bg-[#f7c495] text-[#1A1835] font-black text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{savingSettings ? 'Saving to Google Sheet...' : 'Save Settings'}</span>
        </button>
      </form>

      {/* Google Sheets Data Source */}
      <div className="velvet-card p-4 space-y-3 shadow-xl">
        <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider font-mono">
          <FileSpreadsheet className="w-3.5 h-3.5 text-[#FBD8B3]" />
          <span>Google Sheets Database</span>
        </div>
        <div className="p-3 bg-[#232044] rounded-2xl border border-white/5 flex items-center justify-between text-xs gap-2">
          <div className="min-w-0 pr-2">
            <p className="font-semibold text-slate-200 truncate">
              {spreadsheetName}
            </p>
            <p className="text-[10px] font-mono text-slate-400 truncate">
              2-way sync via Apps Script • Cached & cursor paginated
            </p>
          </div>
          {sheetUrl && (
            <a
              href={sheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-1.5 rounded-xl bg-[#FBD8B3] hover:bg-[#f7c495] text-[#1A1835] font-black font-mono text-[11px] shadow-sm hover:scale-105 active:scale-95 transition-all cursor-pointer shrink-0 inline-flex items-center gap-1"
            >
              <span>Open</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>
      {/* Lock Vault Button */}
      {onLockVault && (
        <div className="pt-2">
          <Button
            variant="danger"
            size="lg"
            onClick={onLockVault}
            className="w-full gap-2 font-black shadow-lg font-mono text-xs cursor-pointer py-3 hover:scale-[1.01] active:scale-98 transition-all"
          >
            <Lock className="w-4 h-4" />
            <span>Lock Vault & Clear Device Key</span>
          </Button>
        </div>
      )}
    </div>
  );
};
