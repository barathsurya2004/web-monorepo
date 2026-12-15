// Shared TypeScript models matching penne-server Go API definitions

export interface User {
  uuid: string;
  name: string;
  created_at?: string;
  CreatedAt?: string;
  updated_at?: string;
  UpdatedAt?: string;
}

export type PaymentMethod = 'bank_card' | 'bank_account' | 'back_account';

export type TxnType = 'credit' | 'debit' | 'transfer' | string;

export interface Transaction {
  id: string;
  user_id: string;
  envelope_id?: string | null; // Nullable if uncategorized yet
  amount_e5: number;
  txn_type: 'credit' | 'debit' | 'transfer' | string;
  payment_method: PaymentMethod | string;
  country_iso2: string;
  created_at?: string;
  CreatedAt?: string;
  description?: string;
  wishlist_item_id?: string;
}

export interface EnvelopeGroup {
  id: string;
  user_uuid: string;
  name: string;
  is_system: boolean;
  created_at?: string;
  CreatedAt?: string;
  updated_at?: string;
  UpdatedAt?: string;
}

export interface Envelope {
  id: string;
  user_uuid: string;
  envelope_group_id: string;
  name?: string;
  target_amount_e5: number;
  cadence: string;
  country_iso2: string;
  is_system: boolean;
  created_at?: string;
  CreatedAt?: string;
  updated_at?: string;
  UpdatedAt?: string;
}

export interface Allocation {
  id: string;
  envelope_id: string;
  allocated_amount_e5: number;
  spent_amount_e5?: number;
  start_date?: string;
  end_date?: string;
  created_at?: string;
  CreatedAt?: string;
  updated_at?: string;
  UpdatedAt?: string;
}

export interface AuthResponse {
  user_auth_token: string;
}

export interface AuthSession {
  token: string;
  name: string;
  user_uuid: string;
  lastUsed: string;
}

export interface ActiveCategory {
  name: string;
  allocated_amount_e5: number;
  spent_amount_e5?: number;
  is_system: boolean;
  currency: string;
  cadence: string;
  envelope_id: string;
  allocation_id?: string;
}

export interface DashboardSummary {
  total_income_e5: number;
  base_income_e5?: number;
  buffered_income_e5?: number;
  buffered_used_e5?: number;
  buffered_remaining_e5?: number;
  total_expense_e5: number;
  locked_savings_e5?: number;
  total_remaining_e5: number;
  card_spent_e5: number;
  card_limit_e5: number;
  bank_spent_e5: number;
  bank_limit_e5: number;
}


// E5 Helpers (penne-server uses E5 format where 1 unit = 100,000 E5)
export const E5_FACTOR = 100000;

export function e5ToAmount(e5: number): number {
  return e5 / E5_FACTOR;
}

export function amountToE5(amount: number): number {
  return Math.round(amount * E5_FACTOR);
}

export function formatCurrency(e5: number, symbol: string = '₹'): string {
  const amount = e5ToAmount(e5);
  return `${symbol}${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Centralized UTC Date Parser (Handles missing, null, undefined, Go zero-time '0001-01-01T00:00:00Z', SQL space 'YYYY-MM-DD HH:MM:SS', and un-suffixed ISO strings)
export function parseUtcDate(dateVal?: string | Date | null): Date | null {
  if (!dateVal) return null;
  if (dateVal instanceof Date) {
    return isNaN(dateVal.getTime()) ? null : dateVal;
  }
  try {
    let normalized = String(dateVal).trim();
    if (!normalized || normalized.startsWith('0001-01-01')) return null;

    if (normalized.includes(' ') && !normalized.includes('T')) {
      normalized = normalized.replace(' ', 'T');
    }
    // If ISO timestamp string has no timezone offset or Z suffix, append Z so JavaScript parses as UTC ISO-8601
    if (!normalized.endsWith('Z') && !/[+-]\d{2}(:\d{2})?$/.test(normalized)) {
      normalized += 'Z';
    }

    const d = new Date(normalized);
    if (isNaN(d.getTime()) || d.getFullYear() <= 1 || d.getFullYear() < 2000) {
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

// Robust Date Formatting Helper
export function formatDate(dateVal?: string | Date | null): string {
  const d = parseUtcDate(dateVal);
  if (!d) return 'Today';
  try {
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return 'Today';
  }
}

// Subscription Types
export type SubscriptionCycle = 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';

export interface Subscription {
  id: string;
  user_uuid: string;
  envelope_id?: string | null;
  name: string;
  amount_e5: number;
  billing_cycle: SubscriptionCycle;
  next_billing_date: string;
  payment_method: 'bank_card' | 'bank_account' | 'upi' | string;
  status: SubscriptionStatus;
  auto_renew: boolean;
  notes?: string;
  last_charged_at?: string | null;
  last_transaction_id?: string | null;
  merchant_pattern?: string;
  charge_window_hours?: number;
  occurrence_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface SubscriptionSummary {
  total_monthly_commitment_e5: number;
  active_count: number;
  paused_count: number;
  next_upcoming?: Subscription | null;
  subscriptions: Subscription[];
}

// Monthly Insights & Analytics Models
export interface CategorySpendSplit {
  envelope_id: string;
  envelope_name: string;
  group_name: string;
  spent_e5: number;
  percentage: number;
  transaction_count: number;
}

export interface PeakSpendDayInfo {
  date: string; // YYYY-MM-DD
  day_name: string; // "Saturday"
  total_spent_e5: number;
  transaction_count: number;
  top_transactions: Array<{
    id: string;
    description: string;
    amount_e5: number;
    payment_method?: string;
    category?: string;
    envelope_name?: string;
  }>;
}

export interface DailySpendingHeatmapItem {
  date: string; // YYYY-MM-DD
  day: number; // 1 - 31
  day_of_week: number; // 0 - 6 (0 = Sun)
  day_name: string; // "Saturday"
  total_spent_e5: number;
  transaction_count: number;
  intensity_level: 0 | 1 | 2 | 3 | 4;
  is_future: boolean;
  transactions?: Array<{
    id: string;
    description: string;
    amount_e5: number;
    payment_method?: string;
    category?: string;
    envelope_name?: string;
  }>;
}

export interface MonthlyInsightsReport {
  year: number;
  month: number; // 1-12
  month_label: string; // e.g. "October 2026"
  days_in_month: number;
  days_elapsed: number;

  // Executive Totals
  total_income_e5: number;
  total_expense_e5: number;
  net_savings_e5: number;
  savings_rate_pct: number;

  // Subscriptions vs Discretionary
  subscription_expense_e5: number;
  discretionary_expense_e5: number;
  subscription_count: number;

  // Peak Day (Excluding Subscriptions)
  peak_day?: PeakSpendDayInfo | null;

  // Daily Spending Heatmap (All days in month)
  daily_heatmap: DailySpendingHeatmapItem[];
  first_day_offset: number; // 0 = Sun, 1 = Mon ...
  max_daily_spend_e5: number;

  // Category Breakdown
  category_splits: CategorySpendSplit[];

  // Habits & Extremes
  no_spend_days_count: number;
  daily_average_e5: number;
  largest_transaction?: {
    id: string;
    description: string;
    amount_e5: number;
    date: string;
    category?: string;
    envelope_name?: string;
  } | null;

  // Payment Method Breakdown
  payment_method_splits: Array<{
    method: string;
    label: string;
    spent_e5: number;
    count: number;
  }>;

  // Month-over-Month Delta (vs previous month)
  previous_month?: {
    total_expense_e5: number;
    delta_pct: number;
    is_lower: boolean;
  } | null;
}

// ============================================================================
// BE-Computed Models: Daily Allowance, Daily Micro-Save, Savings, Personal CPI
// ============================================================================

export type DailyAllowanceStatus = 'thriving' | 'on_track' | 'healing' | 'over_cycle';

export interface DailyAllowanceSummary {
  cycle_start: string;
  cycle_end: string;
  today_date: string;
  days_in_cycle: number;
  day_of_cycle: number;
  days_remaining: number;
  allowance_source: string;
  cycle_budget_inr: number;
  upcoming_bills_inr: number;
  locked_savings_cycle_inr: number;
  locked_savings_today_inr: number;
  discretionary_pool_inr: number;
  spent_before_today_inr: number;
  spent_today_inr: number;
  baseline_daily_inr: number;
  today_allowance_inr: number;
  today_remaining_inr: number;
  tomorrow_projected_inr: number;
  tomorrow_delta_inr: number;
  trailing_7d_avg_inr: number;
  projected_zero_date: string | null;
  days_vs_cycle_end: number;
  projected_surplus_inr: number;
  status: DailyAllowanceStatus;
}

export interface UnclaimedMicroSaveDay {
  date: string;
  spent_inr: number;
  suggested_amount_inr: number;
  tier_label: string;
}

export interface DailyMicroSaveState {
  today_date: string;
  mode: 'reward_low_spend' | 'tax_high_spend' | string;
  min_inr: number;
  max_inr: number;
  spent_today_inr: number;
  suggested_amount_inr: number;
  tier_label: string;
  tier_level: number;
  claimed_today: boolean;
  claimed_today_amount_inr: number;
  claimed_today_target_name: string | null;
  unclaimed_yesterday: UnclaimedMicroSaveDay | null;
  current_streak_days: number;
  longest_streak_days: number;
  month_saved_inr: number;
  all_time_saved_inr: number;
  default_savings_pot_id: string | null;
}

export type SavingsPotType = 'emergency' | 'investment' | 'cash_reserve' | 'goal' | string;

export interface SavingsPot {
  id: string;
  name: string;
  pot_type: SavingsPotType;
  target_amount_inr: number;
  current_balance_inr: number;
  progress_pct: number;
  remaining_to_target_inr: number;
  is_default: boolean;
  status: string;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface SavingsLedgerEntry {
  id: string;
  date: string;
  timestamp?: string;
  destination_type: 'savings' | 'wishlist' | string;
  destination_id: string;
  destination_name: string;
  amount_inr: number;
  direction: 'deposit' | 'withdraw' | string;
  source: 'daily_micro_save' | 'manual' | 'surplus_sweep' | string;
  note?: string;
}

export interface SavingsSummary {
  total_saved_inr: number;
  month_deposited_inr: number;
  month_withdrawn_inr: number;
  lockedThisCycleInr: number;
  lockedBeforeTodayInr: number;
  lockedTodayInr: number;
  default_pot_id: string | null;
  pots: SavingsPot[];
  recent_entries: SavingsLedgerEntry[];
}

export interface CategoryInflationItem {
  category_id: string;
  category_name: string;
  baseline_avg_ticket_inr: number;
  recent_avg_ticket_inr: number;
  price_inflation_pct: number;
  baseline_monthly_freq: number;
  recent_monthly_freq: number;
  frequency_change_pct: number;
  baseline_monthly_spend_inr: number;
  recent_monthly_spend_inr: number;
  total_creep_pct: number;
  sample_count: number;
}

export interface MerchantPriceWatchItem {
  merchant: string;
  baseline_avg_inr: number;
  recent_avg_inr: number;
  change_pct: number;
  count: number;
}

export interface PersonalInflationReport {
  has_enough_data: boolean;
  window_days: number;
  baseline_start?: string;
  recent_start?: string;
  recent_end?: string;
  overall_personal_cpi_pct: number;
  headline_cpi_pct: number;
  delta_vs_headline_pct: number;
  verdict: string;
  categories: CategoryInflationItem[];
  merchants: MerchantPriceWatchItem[];
  computed_at: string;
}




