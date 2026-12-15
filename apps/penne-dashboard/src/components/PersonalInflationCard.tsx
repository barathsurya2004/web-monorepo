import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { PersonalInflationReport } from '@packages/types';
import { api } from '../services/api';
import { QUERY_KEYS } from '../hooks/useDashboardData';
import { TrendingUp, TrendingDown, Flame, Store, Activity } from 'lucide-react';

const formatINR = (val: number) => `₹${Math.round(Math.abs(val)).toLocaleString('en-IN')}`;

export const PersonalInflationCard: React.FC = () => {
  const { data: report, isLoading, isError } = useQuery<PersonalInflationReport>({
    queryKey: QUERY_KEYS.personalInflation,
    queryFn: () => api.getPersonalInflation(),
    staleTime: 1000 * 60 * 60 * 6, // 6 hours — matches Apps Script BE cache
    refetchOnWindowFocus: false,
    retry: 1,
  });

  if (isLoading) {
    return (
      <div className="velvet-card p-4 space-y-3 animate-pulse border border-white/10">
        <div className="h-3 w-40 bg-white/10 rounded" />
        <div className="h-7 w-28 bg-white/10 rounded" />
        <div className="h-16 w-full bg-white/5 rounded-xl" />
      </div>
    );
  }

  if (isError || !report) return null;

  const isHigherThanHeadline = report.delta_vs_headline_pct > 0;
  const isDeflating = report.overall_personal_cpi_pct < 0;

  return (
    <div className="velvet-card p-4 space-y-4 border border-white/10 shadow-xl">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#232044] border border-[#FBD8B3]/30 flex items-center justify-center text-[#FBD8B3]">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold block leading-none">
              Personal Inflation Index
            </span>
            <span className="text-[10px] font-mono text-slate-400">
              Last {report.window_days}d vs prior {report.window_days}d
            </span>
          </div>
        </div>

        <span
          className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
            isDeflating
              ? 'bg-[#A8E6CF]/20 text-[#A8E6CF] border-[#A8E6CF]/35'
              : isHigherThanHeadline
              ? 'bg-[#FFB5A7]/20 text-[#FFB5A7] border-[#FFB5A7]/35'
              : 'bg-[#FBD8B3]/20 text-[#FBD8B3] border-[#FBD8B3]/35'
          }`}
        >
          vs {report.headline_cpi_pct}% CPI
        </span>
      </div>

      {!report.has_enough_data ? (
        <p className="text-xs font-mono text-slate-400 py-2">{report.verdict}</p>
      ) : (
        <>
          {/* Headline Metric */}
          <div className="p-3.5 rounded-2xl bg-[#1A1835] border border-white/5 space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span
                  className={`text-2xl sm:text-3xl font-black font-mono ${
                    isDeflating
                      ? 'text-[#A8E6CF]'
                      : isHigherThanHeadline
                      ? 'text-[#FFB5A7]'
                      : 'text-[#FBD8B3]'
                  }`}
                >
                  {report.overall_personal_cpi_pct >= 0 ? '+' : ''}
                  {report.overall_personal_cpi_pct}%
                </span>
                <span className="text-[11px] font-mono text-slate-400">personal CPI</span>
              </div>

              <span
                className={`text-[11px] font-mono font-bold flex items-center gap-1 ${
                  isHigherThanHeadline ? 'text-[#FFB5A7]' : 'text-[#A8E6CF]'
                }`}
              >
                {isHigherThanHeadline ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                {report.delta_vs_headline_pct >= 0 ? '+' : ''}
                {report.delta_vs_headline_pct}% vs avg
              </span>
            </div>
            <p className="text-[11px] font-mono text-slate-300 leading-relaxed">{report.verdict}</p>
          </div>

          {/* Category Price vs Frequency Creep */}
          {report.categories.length > 0 && (
            <div className="space-y-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Flame className="w-3 h-3 text-[#FBD8B3]" />
                Price Hike vs Order Frequency
              </span>

              <div className="space-y-2">
                {report.categories.slice(0, 6).map((cat) => {
                  const up = cat.price_inflation_pct > 0;
                  return (
                    <div
                      key={cat.category_id}
                      className="p-2.5 rounded-xl bg-white/[0.03] border border-white/5 flex items-center justify-between gap-2 font-mono text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">{cat.category_name}</p>
                        <p className="text-[10px] text-slate-400 truncate">
                          Avg ticket {formatINR(cat.baseline_avg_ticket_inr)} →{' '}
                          <span className="text-slate-200 font-semibold">{formatINR(cat.recent_avg_ticket_inr)}</span>
                          {' '}• {cat.baseline_monthly_freq}→{cat.recent_monthly_freq}/mo
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`text-xs font-black block ${
                            up ? 'text-[#FFB5A7]' : 'text-[#A8E6CF]'
                          }`}
                        >
                          {up ? '+' : ''}
                          {cat.price_inflation_pct}%
                        </span>
                        <span className="text-[9px] text-slate-400 block">
                          freq {cat.frequency_change_pct >= 0 ? '+' : ''}
                          {cat.frequency_change_pct}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Repeat Merchant Price Watch */}
          {report.merchants.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-white/5">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Store className="w-3 h-3 text-[#C8B6FF]" />
                Repeat Merchant Price Watch
              </span>
              <div className="grid grid-cols-1 gap-1.5">
                {report.merchants.map((m) => {
                  const up = m.change_pct > 0;
                  return (
                    <div
                      key={m.merchant}
                      className="px-2.5 py-2 rounded-xl bg-white/[0.02] border border-white/5 flex items-center justify-between text-[11px] font-mono"
                    >
                      <span className="text-slate-200 font-semibold truncate pr-2">{m.merchant}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-slate-400 text-[10px]">
                          {formatINR(m.baseline_avg_inr)} → {formatINR(m.recent_avg_inr)}
                        </span>
                        <span className={`font-black ${up ? 'text-[#FFB5A7]' : 'text-[#A8E6CF]'}`}>
                          {up ? '+' : ''}
                          {m.change_pct}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
