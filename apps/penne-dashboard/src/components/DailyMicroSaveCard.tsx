import React, { useState, useMemo, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DailyMicroSaveState, SavingsSummary } from '@packages/types';
import { savingsApi, WishlistForecastSummary } from '../services/api';
import { QUERY_KEYS } from '../hooks/useDashboardData';
import { useToast } from './AlertBanner';
import { Flame, PiggyBank, Sparkles, Loader2, History } from 'lucide-react';

interface DailyMicroSaveCardProps {
  microSave: DailyMicroSaveState | null;
  savingsSummary: SavingsSummary | null;
  wishlistForecast: WishlistForecastSummary | null | undefined;
}

const formatINR = (val: number) => `₹${Math.round(Math.abs(val)).toLocaleString('en-IN')}`;

const getLocalDateKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export const DailyMicroSaveCard: React.FC<DailyMicroSaveCardProps> = ({
  microSave,
  savingsSummary,
  wishlistForecast,
}) => {
  const queryClient = useQueryClient();
  const { addToast } = useToast();
  const [destType, setDestType] = useState<'savings' | 'wishlist'>('savings');
  const [selectedId, setSelectedId] = useState<string>('');
  const [claiming, setClaiming] = useState<boolean>(false);
  const [claimingYesterday, setClaimingYesterday] = useState<boolean>(false);
  const [localDateKey, setLocalDateKey] = useState<string>(() => getLocalDateKey());

  // Automatically reset & refetch at 12:00 AM local time so the card reappears the next day
  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
    const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());

    const timer = setTimeout(() => {
      setLocalDateKey(getLocalDateKey());
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyMicroSave });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyAllowance });
    }, msUntilMidnight);

    return () => clearTimeout(timer);
  }, [localDateKey, queryClient]);

  // If cached data is from an older date (e.g. reopened after midnight), refresh immediately
  useEffect(() => {
    if (microSave?.today_date && microSave.today_date !== localDateKey) {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyMicroSave });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyAllowance });
    }
  }, [microSave?.today_date, localDateKey, queryClient]);

  const pots = useMemo(() => (savingsSummary?.pots || []).filter((p) => p.status !== 'archived'), [savingsSummary]);
  const activeWishlist = useMemo(
    () => (wishlistForecast?.items || []).filter((w) => w.remaining_amount_e5 > 0),
    [wishlistForecast]
  );

  const effectiveDestId = useMemo(() => {
    if (destType === 'wishlist') {
      if (selectedId && activeWishlist.some((w) => w.item_id === selectedId)) return selectedId;
      return activeWishlist[0]?.item_id || '';
    }
    if (selectedId && pots.some((p) => p.id === selectedId)) return selectedId;
    return microSave?.default_savings_pot_id || pots[0]?.id || '';
  }, [destType, selectedId, activeWishlist, pots, microSave]);

  if (!microSave) return null;

  const invalidateAfterClaim = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyMicroSave }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dailyAllowance }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.savings }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboardSummary }),
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wishlist }),
    ]);
  };

  const handleClaim = async (isYesterday: boolean = false) => {
    const targetAmt = isYesterday
      ? microSave.unclaimed_yesterday?.suggested_amount_inr || 0
      : microSave.suggested_amount_inr;
    const targetDate = isYesterday ? microSave.unclaimed_yesterday?.date : microSave.today_date;
    const targetLabel = isYesterday
      ? microSave.unclaimed_yesterday?.tier_label || 'Yesterday micro-save'
      : microSave.tier_label;

    if (targetAmt <= 0) return;

    const finalDestType = destType === 'wishlist' && effectiveDestId ? 'wishlist' : 'savings';

    if (isYesterday) setClaimingYesterday(true);
    else setClaiming(true);

    try {
      await savingsApi.claimDailySave({
        date: targetDate,
        amount_inr: targetAmt,
        destination_type: finalDestType,
        destination_id: effectiveDestId,
        note: `${targetLabel} (${targetDate})`,
      });
      await invalidateAfterClaim();
      const targetName =
        finalDestType === 'wishlist'
          ? activeWishlist.find((w) => w.item_id === effectiveDestId)?.item_title || 'Wishlist'
          : pots.find((p) => p.id === effectiveDestId)?.name || 'Savings Vault';
      addToast({
        type: 'success',
        statusCode: 'SAVED',
        title: `Locked ${formatINR(targetAmt)}!`,
        message: `Banked into ${targetName} (${isYesterday ? 'Yesterday catch-up' : 'Daily Micro-Save'})`,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        statusCode: 'ERR',
        title: 'Micro-Save Failed',
        message: err?.message || 'Could not lock micro-save right now.',
      });
    } finally {
      if (isYesterday) setClaimingYesterday(false);
      else setClaiming(false);
    }
  };

  // Hide completely once today's micro-save is locked; reappears next day at 12:00 AM
  if (microSave.claimed_today && microSave.today_date === localDateKey) {
    return null;
  }

  return (
    <div className="velvet-card p-4 space-y-3 border border-[#FBD8B3]/25 shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#232044] border border-[#FBD8B3]/40 flex items-center justify-center text-[#FBD8B3] shrink-0">
            <PiggyBank className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold block leading-none">
              Daily Micro-Save ({formatINR(microSave.min_inr)}–{formatINR(microSave.max_inr)})
            </span>
            <p className="text-xs font-extrabold text-white truncate mt-0.5 flex items-center gap-1.5">
              <span>{microSave.tier_label}</span>
              <span className="text-[#FBD8B3] font-mono">• {formatINR(microSave.suggested_amount_inr)}</span>
            </p>
          </div>
        </div>

        <span className="px-2.5 py-1 rounded-full bg-[#232044] border border-white/10 text-[10px] font-mono font-bold text-[#FBD8B3] flex items-center gap-1 shrink-0">
          <Flame className="w-3 h-3" />
          <span>{microSave.current_streak_days}d streak</span>
        </span>
      </div>

      {/* Destination Type Switcher + Target Dropdown + Full-width CTA */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="flex items-center p-0.5 rounded-xl bg-[#1A1835] border border-white/10 shrink-0 text-[10px] font-mono">
            <button
              type="button"
              onClick={() => {
                setDestType('savings');
                setSelectedId('');
              }}
              className={`px-2.5 py-2 rounded-lg font-bold transition-all cursor-pointer ${
                destType === 'savings' ? 'bg-[#A8E6CF] text-[#1A1835]' : 'text-slate-400 hover:text-white'
              }`}
            >
              Savings
            </button>
            <button
              type="button"
              disabled={activeWishlist.length === 0}
              onClick={() => {
                setDestType('wishlist');
                setSelectedId('');
              }}
              className={`px-2.5 py-2 rounded-lg font-bold transition-all cursor-pointer disabled:opacity-40 ${
                destType === 'wishlist' ? 'bg-[#C8B6FF] text-[#1A1835]' : 'text-slate-400 hover:text-white'
              }`}
            >
              Wishlist
            </button>
          </div>

          <select
            value={effectiveDestId}
            onChange={(e) => setSelectedId(e.target.value)}
            aria-label="Micro-save destination"
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#1A1835] border border-white/10 text-xs font-mono text-slate-200 focus:outline-none focus:border-[#FBD8B3] min-h-[38px]"
          >
            {destType === 'savings' ? (
              pots.length > 0 ? (
                pots.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatINR(p.current_balance_inr)})
                  </option>
                ))
              ) : (
                <option value="">Emergency Fund (Auto-create)</option>
              )
            ) : (
              activeWishlist.map((w) => (
                <option key={w.item_id} value={w.item_id}>
                  {w.item_title} ({w.progress_percentage}%)
                </option>
              ))
            )}
          </select>
        </div>

        <button
          type="button"
          disabled={claiming}
          onClick={() => handleClaim(false)}
          className="w-full py-2.5 px-4 rounded-xl bg-[#FBD8B3] hover:bg-[#f7c495] text-[#1A1835] font-black font-mono text-xs shadow-sm active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[42px]"
        >
          {claiming ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          <span>Lock {formatINR(microSave.suggested_amount_inr)} Today</span>
        </button>
      </div>

      {/* Yesterday Catch-Up Grace Bar */}
      {microSave.unclaimed_yesterday && (
        <div className="pt-2 border-t border-white/5 flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span className="flex items-center gap-1.5">
            <History className="w-3 h-3 text-slate-400" />
            Missed yesterday ({formatINR(microSave.unclaimed_yesterday.spent_inr)} spent)?
          </span>
          <button
            type="button"
            disabled={claimingYesterday}
            onClick={() => handleClaim(true)}
            className="text-[#FBD8B3] hover:underline font-bold cursor-pointer disabled:opacity-50"
          >
            {claimingYesterday
              ? 'Locking...'
              : `Bank yesterday's ${formatINR(microSave.unclaimed_yesterday.suggested_amount_inr)}`}
          </button>
        </div>
      )}
    </div>
  );
};
