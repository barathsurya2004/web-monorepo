import {
  User,
  Transaction,
  EnvelopeGroup,
  Envelope,
  Allocation,
  AuthSession,
  ActiveCategory,
  DashboardSummary,
  amountToE5,
  e5ToAmount,
  Subscription,
  SubscriptionCycle,
  SubscriptionStatus,
  SubscriptionSummary,
  MonthlyInsightsReport,
  DailyAllowanceSummary,
  DailyMicroSaveState,
  SavingsSummary,
  SavingsPot,
  PersonalInflationReport,
} from '@packages/types';

// Google Sheets (Apps Script v3 — Read + Write) Configuration
// Access key is NEVER read from env/bundle — stored only in this browser's localStorage after unlocking.
const APPS_SCRIPT_URL = (import.meta.env?.VITE_APPS_SCRIPT_URL || '').trim();
const GOOGLE_SHEET_ID = (import.meta.env?.VITE_GOOGLE_SHEET_ID || '1i0Irv3-uAM9Hxu9G0aQvL6vcBJJRJbG_7qKukBcWhM4').trim();
const SINGLE_USER_NAME = (import.meta.env?.VITE_USER_NAME || 'Barath').trim();
const ACCESS_KEY_STORAGE_KEY = 'penne_sheets_access_key';
const PAGINATION_STORAGE_KEY = 'penne_sheets_pagination';

export const SINGLE_USER_UUID = 'penne-single-user';
export const GOOGLE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/edit`;
export const DEFAULT_PAGE_SIZE = 40;

const SINGLE_USER: User = {
  uuid: SINGLE_USER_UUID,
  name: SINGLE_USER_NAME,
  created_at: new Date().toISOString(),
};

// Raw Google Sheet row shapes returned by Apps Script v3
interface RawTransactionRow {
  _row?: number;
  ID?: string;
  'Date & Time'?: string;
  'Amount (INR)'?: number | string;
  Type?: string;
  'Account Type'?: string;
  Category?: string;
  'Category ID'?: string;
  'Merchant / Sender'?: string;
  'Wishlist Item ID'?: string;
}

interface RawCategoryRow {
  ID?: string;
  Category?: string;
  Description?: string;
  Group?: string;
  'Monthly Limit (INR)'?: number | string;
  'Monthly Limit'?: number | string;
  Budget?: number | string;
  Cadence?: string;
}

interface RawSubscriptionRow {
  ID?: string;
  Name?: string;
  'Amount (INR)'?: number | string;
  'Billing Cycle'?: string;
  'Next Billing Date'?: string;
  'Account Type'?: string;
  Category?: string;
  'Category ID'?: string;
  Status?: string;
  'Auto Renew'?: boolean | string;
  'Merchant Pattern'?: string;
  Notes?: string;
  'Created At'?: string;
  'Updated At'?: string;
}

interface RawWishlistRow {
  ID?: string;
  Title?: string;
  'Target Amount (INR)'?: number | string;
  'Saved Amount (INR)'?: number | string;
  Priority?: number | string;
  Urgency?: number | string;
  Type?: string;
  Status?: string;
  'Target Date'?: string;
  Notes?: string;
  'Created At'?: string;
  'Updated At'?: string;
}

export interface SheetSettings {
  CARD_LIMIT_INR: number;
  BANK_LIMIT_INR: number;
  MONTHLY_BUDGET_INR: number;
  SALARY_DAY: number;
  [key: string]: number | string;
}

interface SummaryStats {
  prevIncome: number;
  currIncome: number;
  cardSpent: number;
  bankSpent: number;
  lockedSavingsCycle?: number;
  spentByCategory: Record<string, number>;
  spentByCategoryId?: Record<string, number>;
}

interface BootstrapResponse {
  spreadsheetName?: string;
  updatedAt?: string;
  error?: string;
  categories?: RawCategoryRow[];
  transactions?: RawTransactionRow[];
  nextCursor?: number | null;
  hasMore?: boolean;
  totalCount?: number;
  summaryStats?: SummaryStats;
  settings?: Partial<SheetSettings>;
  subscriptions?: RawSubscriptionRow[];
  wishlist?: RawWishlistRow[];
  dailyAllowance?: DailyAllowanceSummary | null;
  dailyMicroSave?: DailyMicroSaveState | null;
  savingsSummary?: SavingsSummary | null;
}

interface TransactionsPageResponse {
  error?: string;
  transactions?: RawTransactionRow[];
  nextCursor?: number | null;
  hasMore?: boolean;
  totalCount?: number;
}

interface MonthResponse {
  error?: string;
  year?: number;
  month?: number;
  transactions?: RawTransactionRow[];
}

interface PostResponse<T = any> {
  ok?: boolean;
  error?: string;
  data?: T;
}

export interface TransactionPageResult {
  transactions: Transaction[];
  nextCursor: number | null;
  hasMore: boolean;
  totalCount: number;
}

interface SheetSnapshot {
  spreadsheetName: string;
  updatedAt: string;
  fetchedAt: number;
  groups: EnvelopeGroup[];
  envelopes: Envelope[];
  transactions: Transaction[];
  activeCategories: ActiveCategory[];
  summaryStats: SummaryStats | null;
  settings: SheetSettings;
  subscriptions: Subscription[];
  wishlistItems: WishlistItem[];
  dailyAllowance: DailyAllowanceSummary | null;
  dailyMicroSave: DailyMicroSaveState | null;
  savingsSummary: SavingsSummary | null;
  nextCursor: number | null;
  hasMore: boolean;
  totalCount: number;
}

export interface ApiEventListenerPayload {
  endpoint: string;
  method: string;
  statusCode?: string | number;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
  isMock?: boolean;
}

export type ApiEventListener = (event: ApiEventListenerPayload) => void;

function slugifyCategory(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'uncategorized';
}

function toCategoryCode(raw: string): string {
  return slugifyCategory(raw).toUpperCase();
}

function formatCategoryName(raw: string): string {
  const clean = raw.trim();
  if (!clean) return 'Uncategorized';
  // If already mixed-case (user renamed it in the UI, e.g. "Dining Out"), preserve casing
  if (clean !== clean.toUpperCase() && !clean.includes('_')) {
    return clean;
  }
  return clean
    .toLowerCase()
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function normalizeTxnType(raw?: string): 'credit' | 'debit' | 'transfer' {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'CREDIT') return 'credit';
  if (upper === 'TRANSFER') return 'transfer';
  return 'debit';
}

function normalizePaymentMethod(raw?: string): 'bank_card' | 'bank_account' {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'BANK_CARD' || upper === 'CARD' || upper === 'CREDIT_CARD') {
    return 'bank_card';
  }
  return 'bank_account';
}

function parseAmountNumber(raw?: number | string): number {
  if (typeof raw === 'number') return isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  const cleaned = String(raw).replace(/[^0-9.-]/g, '');
  const parsed = Number(cleaned);
  return isFinite(parsed) ? parsed : 0;
}

function normalizeDateIso(raw?: string): string {
  if (!raw) return new Date().toISOString();
  const parsed = new Date(raw);
  if (isNaN(parsed.getTime())) return new Date().toISOString();
  return parsed.toISOString();
}

function normalizeDateYmd(raw?: string): string {
  if (!raw) return new Date().toISOString().split('T')[0];
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (isNaN(parsed.getTime())) return new Date().toISOString().split('T')[0];
  return parsed.toISOString().split('T')[0];
}

function envelopeIdToCategoryCode(envelopeId?: string | null): string {
  if (!envelopeId) return 'UNCATEGORIZED';
  return toCategoryCode(envelopeId.replace(/^(env-|cat-)/, ''));
}

export class PenneApiClient {
  private apiListeners: Set<ApiEventListener> = new Set();
  private snapshotCache: SheetSnapshot | null = null;
  private inFlightPromise: Promise<SheetSnapshot> | null = null;
  private monthCache: Map<string, { fetchedAt: number; transactions: Transaction[] }> = new Map();
  private forceNextRefresh: boolean = false;
  private readonly CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes in-memory dedupe

  public onApiResult(listener: ApiEventListener): () => void {
    this.apiListeners.add(listener);
    return () => {
      this.apiListeners.delete(listener);
    };
  }

  public notifyApiResult(event: ApiEventListenerPayload) {
    this.apiListeners.forEach((listener) => {
      try {
        listener(event);
      } catch (err) {
        console.error('Error executing API result listener', err);
      }
    });
  }

  public clearEnvelopeCache(bustRemoteCache: boolean = false) {
    this.snapshotCache = null;
    this.monthCache.clear();
    if (bustRemoteCache) {
      this.forceNextRefresh = true;
    }
  }

  public getSheetUrl(): string {
    return GOOGLE_SHEET_URL;
  }

  public getLastSyncedAt(): string | null {
    return this.snapshotCache?.updatedAt || null;
  }

  public getSpreadsheetName(): string {
    return this.snapshotCache?.spreadsheetName || 'Bank Transactions Tracker';
  }

  public getPaginationState(): { nextCursor: number | null; hasMore: boolean; totalCount: number } {
    if (this.snapshotCache) {
      return {
        nextCursor: this.snapshotCache.nextCursor,
        hasMore: this.snapshotCache.hasMore,
        totalCount: this.snapshotCache.totalCount,
      };
    }
    try {
      const raw = localStorage.getItem(PAGINATION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          nextCursor: typeof parsed.nextCursor === 'number' ? parsed.nextCursor : null,
          hasMore: Boolean(parsed.hasMore),
          totalCount: Number(parsed.totalCount) || 0,
        };
      }
    } catch {
      // ignore
    }
    return { nextCursor: null, hasMore: false, totalCount: 0 };
  }

  private savePaginationState(nextCursor: number | null, hasMore: boolean, totalCount: number) {
    try {
      localStorage.setItem(PAGINATION_STORAGE_KEY, JSON.stringify({ nextCursor, hasMore, totalCount }));
    } catch {
      // ignore
    }
  }

  public getAccessKey(): string | null {
    try {
      const key = localStorage.getItem(ACCESS_KEY_STORAGE_KEY);
      return key && key.trim() ? key.trim() : null;
    } catch {
      return null;
    }
  }

  public hasAccessKey(): boolean {
    return Boolean(this.getAccessKey());
  }

  public async unlockWithKey(rawKey: string): Promise<void> {
    const trimmed = rawKey.trim();
    if (!trimmed) {
      throw new Error('Please enter your access key');
    }

    const payload = await this.fetchAppsScript<BootstrapResponse>(
      { action: 'bootstrap', limit: DEFAULT_PAGE_SIZE },
      trimmed
    );

    const snapshot = this.transformBootstrapPayload(payload);
    this.snapshotCache = snapshot;
    try {
      localStorage.setItem(ACCESS_KEY_STORAGE_KEY, trimmed);
    } catch {
      // ignore storage quota errors
    }
  }

  public lockVault() {
    this.clearEnvelopeCache();
    try {
      localStorage.removeItem(ACCESS_KEY_STORAGE_KEY);
      localStorage.removeItem(PAGINATION_STORAGE_KEY);
      localStorage.removeItem('PENNE_QUERY_CACHE_V1');
    } catch {
      // ignore
    }
  }

  public getToken(): string | null {
    return this.getAccessKey();
  }

  public getSystemEnvelopeId(): string {
    const sys = this.snapshotCache?.envelopes.find((e) => e.is_system);
    return sys?.id || 'cat-sys-uncategorized';
  }

  public resolveEnvelopeName(envelopeId?: string | null): string {
    if (!envelopeId) return 'UNCATEGORIZED';
    const found = this.snapshotCache?.envelopes.find((e) => e.id === envelopeId);
    return found?.name || 'UNCATEGORIZED';
  }

  public getUserUUID(): string {
    return SINGLE_USER_UUID;
  }

  public setUseMock(_useMock: boolean) {
    // No-op in Google Sheets mode
  }

  public isUsingMock(): boolean {
    return false;
  }

  public isUnauthorizedError(err: any): boolean {
    if (!err) return false;
    const msg = String(err.message || err || '').toLowerCase();
    return msg.includes('unauthorized') || msg.includes('missing access key');
  }

  public getCachedSessions(): AuthSession[] {
    return [];
  }

  public logout() {
    this.lockVault();
  }

  // --- LOW-LEVEL APPS SCRIPT GET & POST ---

  private async fetchAppsScript<T extends { error?: string }>(
    params: Record<string, string | number | undefined>,
    explicitKey?: string
  ): Promise<T> {
    if (!APPS_SCRIPT_URL) {
      const err = new Error('Missing VITE_APPS_SCRIPT_URL in apps/penne-dashboard/.env');
      this.notifyApiResult({
        endpoint: 'Google Sheets',
        method: 'GET',
        statusCode: 'CONFIG ERR',
        type: 'error',
        title: 'Sheets URL Not Configured',
        message: err.message,
      });
      throw err;
    }

    const keyToUse = explicitKey !== undefined ? explicitKey : this.getAccessKey();
    if (!keyToUse) {
      throw new Error('Unauthorized: Missing access key');
    }

    const url = new URL(APPS_SCRIPT_URL);
    url.searchParams.set('key', keyToUse);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20_000);

    let res: Response;
    try {
      res = await fetch(url.toString(), {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch (networkErr: any) {
      clearTimeout(timeoutId);
      const isTimeout = networkErr?.name === 'AbortError' || controller.signal.aborted;
      const message = isTimeout
        ? 'Google Sheets request timed out after 20 seconds.'
        : 'Could not reach Google Sheets Apps Script endpoint.';

      this.notifyApiResult({
        endpoint: 'Google Sheets',
        method: 'GET',
        statusCode: isTimeout ? 'TIMEOUT' : 'NETWORK ERR',
        type: 'warning',
        title: isTimeout ? 'Sheets Sync Timed Out' : 'Google Sheets Unreachable',
        message,
      });
      throw new Error(message);
    } finally {
      clearTimeout(timeoutId);
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const message = errText || `Apps Script returned HTTP ${res.status}`;
      this.notifyApiResult({
        endpoint: 'Google Sheets',
        method: 'GET',
        statusCode: res.status,
        type: 'error',
        title: `Sheets Sync Failed (${res.status})`,
        message,
      });
      throw new Error(message);
    }

    const payload = (await res.json()) as T;
    if (payload.error) {
      this.notifyApiResult({
        endpoint: 'Google Sheets',
        method: 'GET',
        statusCode: 'ERROR',
        type: 'error',
        title: 'Apps Script Error',
        message: payload.error,
      });
      throw new Error(payload.error);
    }

    return payload;
  }

  /**
   * CORS-safe POST to Apps Script (uses text/plain so browsers skip OPTIONS preflight).
   */
  public async postAppsScript<T = any>(
    action: string,
    payload: Record<string, any> = {},
    silent: boolean = false
  ): Promise<T> {
    if (!APPS_SCRIPT_URL) {
      throw new Error('Missing VITE_APPS_SCRIPT_URL in apps/penne-dashboard/.env');
    }
    const keyToUse = this.getAccessKey();
    if (!keyToUse) {
      throw new Error('Unauthorized: Missing access key');
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25_000);

    let res: Response;
    try {
      res = await fetch(APPS_SCRIPT_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify({
          key: keyToUse,
          action,
          payload,
        }),
        signal: controller.signal,
      });
    } catch (networkErr: any) {
      clearTimeout(timeoutId);
      const isTimeout = networkErr?.name === 'AbortError' || controller.signal.aborted;
      const message = isTimeout
        ? 'Write request to Google Sheets timed out.'
        : 'Could not reach Google Sheets to save changes.';
      this.notifyApiResult({
        endpoint: action,
        method: 'POST',
        statusCode: isTimeout ? 'TIMEOUT' : 'NETWORK ERR',
        type: 'error',
        title: 'Save Failed',
        message,
      });
      throw new Error(message);
    } finally {
      clearTimeout(timeoutId);
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const message = errText || `Apps Script POST failed (${res.status})`;
      this.notifyApiResult({
        endpoint: action,
        method: 'POST',
        statusCode: res.status,
        type: 'error',
        title: 'Save Failed',
        message,
      });
      throw new Error(message);
    }

    const json = (await res.json()) as PostResponse<T>;
    if (json.error) {
      this.notifyApiResult({
        endpoint: action,
        method: 'POST',
        statusCode: 'ERROR',
        type: 'error',
        title: 'Google Sheets Error',
        message: json.error,
      });
      throw new Error(json.error);
    }

    // Invalidate local snapshot cache so subsequent reads reflect the write
    this.clearEnvelopeCache(false);

    if (!silent) {
      this.notifyApiResult({
        endpoint: action,
        method: 'POST',
        statusCode: 'SAVED',
        type: 'success',
        title: 'Saved to Google Sheets',
        message: `Synced ${action.replace(/_/g, ' ')}`,
      });
    }

    return json.data as T;
  }

  // --- ROW MAPPERS ---

  private mapRawTransaction(
    row: RawTransactionRow,
    idx: number,
    resolveEnvelopeId?: (rawCategoryId?: string, rawCategoryName?: string) => string,
    transferCategoryId?: string | null
  ): Transaction {
    const amountNum = parseAmountNumber(row['Amount (INR)']);
    const rawCatId = row['Category ID'] ? String(row['Category ID']).trim() : '';
    const rawCategory = String(row.Category || 'UNCATEGORIZED').trim() || 'UNCATEGORIZED';
    const envId = resolveEnvelopeId
      ? resolveEnvelopeId(rawCatId, rawCategory)
      : rawCatId || `cat-${slugifyCategory(rawCategory)}`;
    const merchantRaw = String(row['Merchant / Sender'] || '').trim();
    const description = merchantRaw && merchantRaw.toUpperCase() !== 'N/A' ? merchantRaw : undefined;
    const createdAt = normalizeDateIso(row['Date & Time']);
    const explicitId = row.ID && String(row.ID).trim() ? String(row.ID).trim() : null;
    const rowId = explicitId || (row._row ? `sheet-row-${row._row}` : `sheet-row-${idx + 2}`);
    const wishlistItemId = row['Wishlist Item ID'] && String(row['Wishlist Item ID']).trim()
      ? String(row['Wishlist Item ID']).trim()
      : undefined;

    const isTransferCategory =
      rawCategory.toUpperCase() === 'TRANSFER' ||
      Boolean(transferCategoryId && envId === transferCategoryId);
    const txnType = isTransferCategory ? 'transfer' : normalizeTxnType(row.Type);

    return {
      id: rowId,
      user_id: SINGLE_USER_UUID,
      envelope_id: envId,
      amount_e5: amountToE5(Math.abs(amountNum)),
      txn_type: txnType,
      payment_method: normalizePaymentMethod(row['Account Type']),
      country_iso2: 'IN',
      created_at: createdAt,
      description,
      wishlist_item_id: wishlistItemId,
    };
  }

  private mapRawTransactions(
    rawRows: RawTransactionRow[],
    resolveEnvelopeId?: (rawCategoryId?: string, rawCategoryName?: string) => string,
    transferCategoryId?: string | null
  ): Transaction[] {
    return rawRows
      .map((row, idx) => this.mapRawTransaction(row, idx, resolveEnvelopeId, transferCategoryId))
      .filter((t) => t.amount_e5 > 0);
  }

  private mapRawSubscription(
    row: RawSubscriptionRow,
    idx: number,
    resolveEnvelopeId?: (rawCategoryId?: string, rawCategoryName?: string) => string
  ): Subscription {
    const cycleRaw = String(row['Billing Cycle'] || 'monthly').trim().toLowerCase();
    const validCycles: SubscriptionCycle[] = ['weekly', 'monthly', 'quarterly', 'yearly'];
    const billing_cycle: SubscriptionCycle = validCycles.includes(cycleRaw as SubscriptionCycle)
      ? (cycleRaw as SubscriptionCycle)
      : 'monthly';

    const statusRaw = String(row.Status || 'active').trim().toLowerCase();
    const validStatuses: SubscriptionStatus[] = ['active', 'paused', 'cancelled'];
    const status: SubscriptionStatus = validStatuses.includes(statusRaw as SubscriptionStatus)
      ? (statusRaw as SubscriptionStatus)
      : 'active';

    const autoRenewRaw = row['Auto Renew'];
    const auto_renew =
      typeof autoRenewRaw === 'boolean'
        ? autoRenewRaw
        : String(autoRenewRaw || 'TRUE').toUpperCase() !== 'FALSE';

    const rawCatId = row['Category ID'] ? String(row['Category ID']).trim() : '';
    const rawCat = String(row.Category || '').trim();
    const envelope_id = resolveEnvelopeId
      ? (rawCatId || rawCat ? resolveEnvelopeId(rawCatId, rawCat) : null)
      : rawCatId || (rawCat ? `cat-${slugifyCategory(rawCat)}` : null);

    return {
      id: String(row.ID || `sub-${idx + 1}`).trim(),
      user_uuid: SINGLE_USER_UUID,
      envelope_id,
      name: String(row.Name || 'Untitled Subscription').trim(),
      amount_e5: amountToE5(Math.abs(parseAmountNumber(row['Amount (INR)']))),
      billing_cycle,
      next_billing_date: normalizeDateYmd(row['Next Billing Date']),
      payment_method: normalizePaymentMethod(row['Account Type']),
      status,
      auto_renew,
      merchant_pattern: row['Merchant Pattern'] ? String(row['Merchant Pattern']).trim() : undefined,
      notes: row.Notes ? String(row.Notes).trim() : '',
      created_at: row['Created At'] ? normalizeDateIso(row['Created At']) : undefined,
      updated_at: row['Updated At'] ? normalizeDateIso(row['Updated At']) : undefined,
    };
  }

  private mapRawWishlistItem(row: RawWishlistRow, idx: number): WishlistItem {
    const nowIso = new Date().toISOString();
    return {
      id: String(row.ID || `wish-${idx + 1}`).trim(),
      user_uuid: SINGLE_USER_UUID,
      title: String(row.Title || 'Untitled Goal').trim(),
      target_amount_e5: amountToE5(Math.max(0, parseAmountNumber(row['Target Amount (INR)']))),
      saved_amount_e5: amountToE5(Math.max(0, parseAmountNumber(row['Saved Amount (INR)']))),
      priority: Math.min(5, Math.max(1, Number(row.Priority) || 3)),
      urgency: Math.min(5, Math.max(1, Number(row.Urgency) || 3)),
      item_type: String(row.Type || 'want').trim().toLowerCase(),
      status: String(row.Status || 'active').trim().toLowerCase(),
      target_date: row['Target Date'] ? String(row['Target Date']).trim() : undefined,
      notes: row.Notes ? String(row.Notes).trim() : undefined,
      created_at: row['Created At'] ? normalizeDateIso(row['Created At']) : nowIso,
      updated_at: row['Updated At'] ? normalizeDateIso(row['Updated At']) : nowIso,
    };
  }

  // --- BOOTSTRAP SNAPSHOT ---

  public async fetchSheetSnapshot(forceRefresh: boolean = false): Promise<SheetSnapshot> {
    const shouldBust = forceRefresh || this.forceNextRefresh;
    const now = Date.now();

    if (!shouldBust && this.snapshotCache && now - this.snapshotCache.fetchedAt < this.CACHE_TTL_MS) {
      return this.snapshotCache;
    }

    if (this.inFlightPromise) {
      return this.inFlightPromise;
    }

    this.forceNextRefresh = false;

    this.inFlightPromise = this.fetchAppsScript<BootstrapResponse>({
      action: 'bootstrap',
      limit: DEFAULT_PAGE_SIZE,
      refresh: shouldBust ? '1' : undefined,
    })
      .then((payload) => {
        const snapshot = this.transformBootstrapPayload(payload);
        this.snapshotCache = snapshot;
        return snapshot;
      })
      .finally(() => {
        this.inFlightPromise = null;
      });

    return this.inFlightPromise;
  }

  private transformBootstrapPayload(payload: BootstrapResponse): SheetSnapshot {
    const nowIso = new Date().toISOString();
    const rawCategories = Array.isArray(payload.categories) ? payload.categories : [];
    const rawTransactions = Array.isArray(payload.transactions) ? payload.transactions : [];
    const rawSubscriptions = Array.isArray(payload.subscriptions) ? payload.subscriptions : [];
    const rawWishlist = Array.isArray(payload.wishlist) ? payload.wishlist : [];

    // 1. Settings (sync Sheet values into localStorage for reactive components)
    const settings: SheetSettings = {
      CARD_LIMIT_INR: Number(payload.settings?.CARD_LIMIT_INR) || Number(localStorage.getItem('penne_limit_bank_card') || 25000),
      BANK_LIMIT_INR: Number(payload.settings?.BANK_LIMIT_INR) || Number(localStorage.getItem('penne_limit_bank_account') || 10000),
      MONTHLY_BUDGET_INR: Number(payload.settings?.MONTHLY_BUDGET_INR) || 100000,
      SALARY_DAY: Number(payload.settings?.SALARY_DAY) || 25,
    };
    try {
      localStorage.setItem('penne_limit_bank_card', String(settings.CARD_LIMIT_INR));
      localStorage.setItem('penne_limit_bank_account', String(settings.BANK_LIMIT_INR));
    } catch {
      // ignore
    }

    // 2. Envelope Groups
    const groupMap = new Map<string, EnvelopeGroup>();
    const sysGroup: EnvelopeGroup = {
      id: 'group-sys',
      user_uuid: SINGLE_USER_UUID,
      name: 'Unallocated Budget',
      is_system: true,
      created_at: nowIso,
    };
    const defaultGroup: EnvelopeGroup = {
      id: 'group-spending_categories',
      user_uuid: SINGLE_USER_UUID,
      name: 'Spending Categories',
      is_system: false,
      created_at: nowIso,
    };
    groupMap.set(sysGroup.id, sysGroup);
    groupMap.set(defaultGroup.id, defaultGroup);

    // 3. Envelopes from Categories tab (keyed by immutable Category ID)
    const envelopeById = new Map<string, Envelope>();
    const idBySlug = new Map<string, string>();

    const registerEnvelope = (rawName: string, row?: RawCategoryRow): Envelope => {
      const slug = slugifyCategory(rawName);
      const explicitId = row?.ID && String(row.ID).trim() ? String(row.ID).trim() : '';
      const stableId = explicitId || idBySlug.get(slug) || `cat-${slug}`;

      const existing = envelopeById.get(stableId);
      if (existing) return existing;

      // Uncategorized, Income, and Transfer are non-budget system classifications
      const isSystem =
        stableId === 'cat-sys-uncategorized' ||
        stableId === 'cat-uncategorized' ||
        slug === 'uncategorized' ||
        slug === 'default' ||
        slug === 'income' ||
        slug === 'transfer';
      let groupId = isSystem ? sysGroup.id : defaultGroup.id;

      if (!isSystem && row?.Group && String(row.Group).trim()) {
        const customGroupName = String(row.Group).trim();
        const customGroupId = `group-${slugifyCategory(customGroupName)}`;
        if (!groupMap.has(customGroupId)) {
          groupMap.set(customGroupId, {
            id: customGroupId,
            user_uuid: SINGLE_USER_UUID,
            name: customGroupName,
            is_system: false,
            created_at: nowIso,
          });
        }
        groupId = customGroupId;
      }

      const limitRaw = row?.['Monthly Limit (INR)'] ?? row?.['Monthly Limit'] ?? row?.Budget;
      const targetAmountE5 = limitRaw !== undefined && limitRaw !== ''
        ? amountToE5(Math.max(0, parseAmountNumber(limitRaw)))
        : 0;

      const cadence = row?.Cadence && String(row.Cadence).trim()
        ? String(row.Cadence).trim().toLowerCase()
        : 'monthly';

      const env: Envelope = {
        id: stableId,
        user_uuid: SINGLE_USER_UUID,
        envelope_group_id: groupId,
        name: formatCategoryName(rawName),
        target_amount_e5: targetAmountE5,
        cadence,
        country_iso2: 'IN',
        is_system: isSystem,
        created_at: nowIso,
      };
      envelopeById.set(stableId, env);
      idBySlug.set(slug, stableId);
      return env;
    };

    // Seed from Categories tab first so immutable IDs win
    for (const catRow of rawCategories) {
      const catName = String(catRow.Category || '').trim();
      if (!catName) continue;
      registerEnvelope(catName, catRow);
    }
    const existingSystemEnv = Array.from(envelopeById.values()).find((e) => e.is_system);
    const systemEnvId = existingSystemEnv
      ? existingSystemEnv.id
      : registerEnvelope('UNCATEGORIZED', { ID: 'cat-sys-uncategorized', Category: 'UNCATEGORIZED' }).id;

    const resolveEnvelopeId = (rawCatId?: string, rawCatName?: string): string => {
      if (rawCatId && envelopeById.has(rawCatId)) return rawCatId;
      if (rawCatId) {
        if (rawCatName) {
          const byName = idBySlug.get(slugifyCategory(rawCatName));
          if (byName) return byName;
        }
        return systemEnvId;
      }
      const name = rawCatName || 'UNCATEGORIZED';
      const existingId = idBySlug.get(slugifyCategory(name));
      if (existingId) return existingId;
      return registerEnvelope(name).id;
    };

    // 4. Transactions (normalize TRANSFER category rows to txn_type='transfer')
    const transferCategoryId = idBySlug.get('transfer') || null;
    const transactions = this.mapRawTransactions(rawTransactions, resolveEnvelopeId, transferCategoryId);

    // 5. Active Categories with exact current-month spend (keyed by immutable Category ID)
    const spentByEnvId = new Map<string, number>();
    if (payload.summaryStats?.spentByCategoryId && Object.keys(payload.summaryStats.spentByCategoryId).length > 0) {
      for (const [catId, amt] of Object.entries(payload.summaryStats.spentByCategoryId)) {
        const resolvedId = resolveEnvelopeId(catId, undefined);
        spentByEnvId.set(resolvedId, (spentByEnvId.get(resolvedId) || 0) + amountToE5(Math.abs(Number(amt) || 0)));
      }
    } else if (payload.summaryStats?.spentByCategory) {
      for (const [rawCat, amt] of Object.entries(payload.summaryStats.spentByCategory)) {
        const resolvedId = resolveEnvelopeId(undefined, rawCat);
        spentByEnvId.set(resolvedId, (spentByEnvId.get(resolvedId) || 0) + amountToE5(Math.abs(Number(amt) || 0)));
      }
    }

    const envelopes = Array.from(envelopeById.values());
    const activeCategories: ActiveCategory[] = envelopes.map((env) => ({
      name: env.name || 'Uncategorized',
      allocated_amount_e5: env.target_amount_e5,
      spent_amount_e5: spentByEnvId.get(env.id) || 0,
      is_system: env.is_system,
      currency: env.country_iso2 || 'IN',
      cadence: env.cadence || 'monthly',
      envelope_id: env.id,
      allocation_id: `alloc-${env.id}`,
    }));

    // 6. Subscriptions & Wishlist
    const subscriptions = rawSubscriptions.map((r, i) => this.mapRawSubscription(r, i, resolveEnvelopeId));
    const wishlistItems = rawWishlist.map((r, i) => this.mapRawWishlistItem(r, i));

    const nextCursor = payload.nextCursor ?? null;
    const hasMore = Boolean(payload.hasMore);
    const totalCount = payload.totalCount ?? transactions.length;
    this.savePaginationState(nextCursor, hasMore, totalCount);

    return {
      spreadsheetName: payload.spreadsheetName || 'Bank Transactions Tracker',
      updatedAt: payload.updatedAt || nowIso,
      fetchedAt: Date.now(),
      groups: Array.from(groupMap.values()),
      envelopes,
      transactions,
      activeCategories,
      summaryStats: payload.summaryStats || null,
      settings,
      subscriptions,
      wishlistItems,
      dailyAllowance: payload.dailyAllowance || null,
      dailyMicroSave: payload.dailyMicroSave || null,
      savingsSummary: payload.savingsSummary || null,
      nextCursor,
      hasMore,
      totalCount,
    };
  }

  // --- READ METHODS ---

  async getUser(): Promise<User> {
    return SINGLE_USER;
  }

  async getSettings(): Promise<SheetSettings> {
    const snap = await this.fetchSheetSnapshot();
    return snap.settings;
  }

  async updateSettings(partial: Partial<SheetSettings>): Promise<SheetSettings> {
    const updated = await this.postAppsScript<SheetSettings>('update_settings', partial, true);
    if (updated?.CARD_LIMIT_INR !== undefined) {
      localStorage.setItem('penne_limit_bank_card', String(updated.CARD_LIMIT_INR));
    }
    if (updated?.BANK_LIMIT_INR !== undefined) {
      localStorage.setItem('penne_limit_bank_account', String(updated.BANK_LIMIT_INR));
    }
    return updated;
  }

  async getEnvelopeGroups(): Promise<EnvelopeGroup[]> {
    const snap = await this.fetchSheetSnapshot();
    return snap.groups;
  }

  async getEnvelopes(): Promise<Envelope[]> {
    const snap = await this.fetchSheetSnapshot();
    return snap.envelopes;
  }

  async getTransactions(): Promise<Transaction[]> {
    const snap = await this.fetchSheetSnapshot();
    return snap.transactions;
  }

  async getTransactionsPage(
    limit: number = DEFAULT_PAGE_SIZE,
    cursor?: number | null
  ): Promise<TransactionPageResult> {
    const payload = await this.fetchAppsScript<TransactionsPageResponse>({
      action: 'transactions',
      limit,
      cursor: cursor ?? undefined,
    });

    const transferEnv = this.snapshotCache?.envelopes.find((e) => e.name?.toLowerCase() === 'transfer');
    const transactions = this.mapRawTransactions(payload.transactions || [], undefined, transferEnv?.id || null);
    const nextCursor = payload.nextCursor ?? null;
    const hasMore = Boolean(payload.hasMore);
    const totalCount = payload.totalCount ?? transactions.length;

    if (this.snapshotCache) {
      this.snapshotCache.nextCursor = nextCursor;
      this.snapshotCache.hasMore = hasMore;
      this.snapshotCache.totalCount = totalCount;
    }
    this.savePaginationState(nextCursor, hasMore, totalCount);

    return { transactions, nextCursor, hasMore, totalCount };
  }

  async getActiveAllocations(): Promise<Allocation[]> {
    const snap = await this.fetchSheetSnapshot();
    return snap.envelopes.map((env) => ({
      id: `alloc-${env.id}`,
      envelope_id: env.id,
      allocated_amount_e5: env.target_amount_e5,
      created_at: env.created_at,
    }));
  }

  async getActiveCategories(): Promise<ActiveCategory[]> {
    const snap = await this.fetchSheetSnapshot();
    return snap.activeCategories;
  }

  private buildBufferedSummaryFromStats(
    stats: SummaryStats,
    cardLimit: number,
    bankLimit: number
  ): DashboardSummary {
    const prevIncomeE5 = amountToE5(Math.max(0, stats.prevIncome || 0));
    let currIncomeE5 = amountToE5(Math.max(0, stats.currIncome || 0));
    const cardSpentE5 = amountToE5(Math.max(0, stats.cardSpent || 0));
    const bankSpentE5 = amountToE5(Math.max(0, stats.bankSpent || 0));
    const lockedSavingsE5 = amountToE5(Math.max(0, stats.lockedSavingsCycle || 0));
    const totalExpenseE5 = cardSpentE5 + bankSpentE5;
    const totalCommittedOutflowE5 = totalExpenseE5 + lockedSavingsE5;

    let baseIncomeE5 = prevIncomeE5;
    if (baseIncomeE5 === 0 && currIncomeE5 > 0) {
      baseIncomeE5 = currIncomeE5;
      currIncomeE5 = 0;
    }

    let bufferedUsedE5 = 0;
    let totalRemainingE5 = 0;

    if (totalCommittedOutflowE5 <= baseIncomeE5) {
      totalRemainingE5 = baseIncomeE5 - totalCommittedOutflowE5;
      bufferedUsedE5 = 0;
    } else {
      const deficit = totalCommittedOutflowE5 - baseIncomeE5;
      if (deficit <= currIncomeE5) {
        bufferedUsedE5 = deficit;
        totalRemainingE5 = 0;
      } else {
        bufferedUsedE5 = currIncomeE5;
        totalRemainingE5 = -(deficit - currIncomeE5);
      }
    }

    const bufferedRemainingE5 = currIncomeE5 - bufferedUsedE5;
    const effectiveIncomeE5 = baseIncomeE5 + bufferedUsedE5;

    return {
      total_income_e5: effectiveIncomeE5,
      base_income_e5: baseIncomeE5,
      buffered_income_e5: currIncomeE5,
      buffered_used_e5: bufferedUsedE5,
      buffered_remaining_e5: bufferedRemainingE5,
      total_expense_e5: totalExpenseE5,
      locked_savings_e5: lockedSavingsE5,
      total_remaining_e5: totalRemainingE5,
      card_spent_e5: cardSpentE5,
      card_limit_e5: amountToE5(cardLimit),
      bank_spent_e5: bankSpentE5,
      bank_limit_e5: amountToE5(bankLimit),
    };
  }

  async getDashboardSummary(): Promise<DashboardSummary> {
    const snap = await this.fetchSheetSnapshot();
    const cardLimit = snap.settings.CARD_LIMIT_INR || Number(localStorage.getItem('penne_limit_bank_card') || 25000);
    const bankLimit = snap.settings.BANK_LIMIT_INR || Number(localStorage.getItem('penne_limit_bank_account') || 10000);

    if (snap.summaryStats) {
      return this.buildBufferedSummaryFromStats(snap.summaryStats, cardLimit, bankLimit);
    }

    return this.buildBufferedSummaryFromStats(
      { prevIncome: 0, currIncome: 0, cardSpent: 0, bankSpent: 0, spentByCategory: {} },
      cardLimit,
      bankLimit
    );
  }

  async getDailyAllowance(): Promise<DailyAllowanceSummary | null> {
    const snap = await this.fetchSheetSnapshot();
    return snap.dailyAllowance;
  }

  async getDailyMicroSave(): Promise<DailyMicroSaveState | null> {
    const snap = await this.fetchSheetSnapshot();
    return snap.dailyMicroSave;
  }

  async getPersonalInflation(): Promise<PersonalInflationReport> {
    return await this.fetchAppsScript<PersonalInflationReport & { error?: string }>({
      action: 'inflation',
    });
  }

  async getMonthlyInsights(year: number, month: number): Promise<MonthlyInsightsReport> {
    const snap = await this.fetchSheetSnapshot();
    const key = `${year}-${month}`;
    const cached = this.monthCache.get(key);
    let monthTxns: Transaction[];

    if (cached && Date.now() - cached.fetchedAt < this.CACHE_TTL_MS) {
      monthTxns = cached.transactions;
    } else {
      const payload = await this.fetchAppsScript<MonthResponse>({
        action: 'month',
        year,
        month,
      });
      const transferEnv = snap.envelopes.find((e) => e.name?.toLowerCase() === 'transfer');
      monthTxns = this.mapRawTransactions(payload.transactions || [], undefined, transferEnv?.id || null);
      this.monthCache.set(key, { fetchedAt: Date.now(), transactions: monthTxns });
    }

    const { computeMonthlyInsights } = await import('../utils/insightsCalculator');
    return computeMonthlyInsights(
      monthTxns,
      snap.envelopes,
      snap.groups,
      snap.subscriptions,
      year,
      month
    );
  }

  // --- WRITE METHODS (GOOGLE SHEETS VIA APPS SCRIPT POST) ---

  private resolveGroupName(groupId?: string): string {
    if (!groupId || groupId === 'group-spending_categories' || groupId === 'group-sys') return '';
    const groups = this.snapshotCache?.groups || [];
    const found = groups.find((g) => g.id === groupId);
    if (found) {
      if (['spending categories', 'unallocated budget'].includes(found.name.toLowerCase())) return '';
      return found.name;
    }
    return formatCategoryName(groupId.replace(/^group-/, ''));
  }

  async createEnvelopeGroup(name: string): Promise<EnvelopeGroup> {
    const clean = name.trim();
    return {
      id: `group-${slugifyCategory(clean)}`,
      user_uuid: SINGLE_USER_UUID,
      name: clean,
      is_system: false,
      created_at: new Date().toISOString(),
    };
  }

  async updateEnvelopeGroup(id: string, name: string): Promise<EnvelopeGroup> {
    const oldName = this.resolveGroupName(id);
    await this.postAppsScript('rename_group', { old_name: oldName, new_name: name.trim() });
    return {
      id: `group-${slugifyCategory(name)}`,
      user_uuid: SINGLE_USER_UUID,
      name: name.trim(),
      is_system: false,
      created_at: new Date().toISOString(),
    };
  }

  async deleteEnvelopeGroup(id: string): Promise<void> {
    const groupName = this.resolveGroupName(id);
    await this.postAppsScript('delete_group', { name: groupName });
  }

  async createEnvelope(
    envelopeGroupId: string,
    targetAmountE5: number,
    cadence: string = 'monthly',
    name?: string
  ): Promise<Envelope> {
    const cleanName = (name || 'Custom Category').trim();
    const groupName = this.resolveGroupName(envelopeGroupId);
    const limitInr = Math.round(e5ToAmount(targetAmountE5));

    const created = await this.postAppsScript<RawCategoryRow>('create_category', {
      name: cleanName,
      category: cleanName,
      group: groupName,
      monthly_limit_inr: limitInr,
      cadence,
    });

    const stableId = created?.ID ? String(created.ID).trim() : `cat-${slugifyCategory(cleanName)}`;
    return {
      id: stableId,
      user_uuid: SINGLE_USER_UUID,
      envelope_group_id: `group-${slugifyCategory(groupName)}`,
      name: formatCategoryName(cleanName),
      target_amount_e5: amountToE5(limitInr),
      cadence,
      country_iso2: 'IN',
      is_system: false,
      created_at: new Date().toISOString(),
    };
  }

  async createCategory(
    envelopeGroupId: string,
    categoryName: string,
    targetAmountE5: number,
    cadence: string = 'monthly'
  ): Promise<{ envelope: Envelope; allocation: Allocation }> {
    const envelope = await this.createEnvelope(envelopeGroupId, targetAmountE5, cadence, categoryName);
    const allocation: Allocation = {
      id: `alloc-${envelope.id}`,
      envelope_id: envelope.id,
      allocated_amount_e5: envelope.target_amount_e5,
      created_at: envelope.created_at,
    };
    return { envelope, allocation };
  }

  async updateEnvelope(
    id: string,
    name: string,
    targetAmountE5: number,
    cadence: string = 'monthly',
    envelopeGroupId?: string
  ): Promise<Envelope> {
    const groupName = envelopeGroupId ? this.resolveGroupName(envelopeGroupId) : undefined;
    const limitInr = Math.round(e5ToAmount(targetAmountE5));

    const updated = await this.postAppsScript<RawCategoryRow>('update_category', {
      id,
      original_category: envelopeIdToCategoryCode(id),
      name: name.trim(),
      category: name.trim(),
      group: groupName,
      monthly_limit_inr: limitInr,
      cadence,
    });

    const stableId = updated?.ID ? String(updated.ID).trim() : id;
    return {
      id: stableId,
      user_uuid: SINGLE_USER_UUID,
      envelope_group_id: groupName ? `group-${slugifyCategory(groupName)}` : 'group-spending_categories',
      name: formatCategoryName(name),
      target_amount_e5: amountToE5(limitInr),
      cadence,
      country_iso2: 'IN',
      is_system: stableId === this.getSystemEnvelopeId(),
      created_at: new Date().toISOString(),
    };
  }

  async deleteEnvelope(id: string): Promise<void> {
    await this.postAppsScript('delete_category', {
      id,
      category: this.resolveEnvelopeName(id),
    });
  }

  async createTransaction(
    amountE5: number,
    txnType: string,
    paymentMethod: string,
    envelopeId?: string | null,
    createdAt?: string,
    description?: string
  ): Promise<Transaction> {
    const amountInr = Math.round(e5ToAmount(amountE5) * 100) / 100;
    const categoryId = envelopeId || this.getSystemEnvelopeId();
    const category = this.resolveEnvelopeName(categoryId);
    const created = await this.postAppsScript<RawTransactionRow>('create_txn', {
      amount_inr: amountInr,
      txn_type: txnType.toUpperCase(),
      payment_method: paymentMethod.toUpperCase(),
      category_id: categoryId,
      category,
      created_at: createdAt || new Date().toISOString(),
      description: description || 'N/A',
    });

    return this.mapRawTransaction(created || {
      'Amount (INR)': amountInr,
      Type: txnType.toUpperCase(),
      'Account Type': paymentMethod.toUpperCase(),
      'Category ID': categoryId,
      Category: category,
      'Date & Time': createdAt || new Date().toISOString(),
      'Merchant / Sender': description || 'N/A',
    }, 0);
  }

  async updateTransaction(
    id: string,
    amountE5: number,
    txnType: string,
    paymentMethod: string,
    envelopeId?: string | null,
    existingCreatedAt?: string,
    description?: string,
    wishlistItemId?: string | null
  ): Promise<Transaction> {
    const amountInr = Math.round(e5ToAmount(amountE5) * 100) / 100;
    const categoryId = envelopeId || this.getSystemEnvelopeId();
    const category = this.resolveEnvelopeName(categoryId);
    const updated = await this.postAppsScript<RawTransactionRow>('update_txn', {
      id,
      amount_inr: amountInr,
      txn_type: txnType.toUpperCase(),
      payment_method: paymentMethod.toUpperCase(),
      category_id: categoryId,
      category,
      created_at: existingCreatedAt,
      description,
      wishlist_item_id: wishlistItemId,
    });

    return this.mapRawTransaction(updated || {
      ID: id,
      'Amount (INR)': amountInr,
      Type: txnType.toUpperCase(),
      'Account Type': paymentMethod.toUpperCase(),
      'Category ID': categoryId,
      Category: category,
      'Date & Time': existingCreatedAt || new Date().toISOString(),
      'Merchant / Sender': description || 'N/A',
      'Wishlist Item ID': wishlistItemId || '',
    }, 0);
  }

  async deleteTransaction(id: string): Promise<void> {
    await this.postAppsScript('delete_txn', { id });
  }

  async createAllocation(envelopeId: string, allocatedAmountE5: number): Promise<Allocation> {
    const limitInr = Math.round(e5ToAmount(allocatedAmountE5));
    await this.postAppsScript('update_category', {
      id: envelopeId,
      original_category: envelopeIdToCategoryCode(envelopeId),
      monthly_limit_inr: limitInr,
    }, true);
    return {
      id: `alloc-${envelopeId}`,
      envelope_id: envelopeId,
      allocated_amount_e5: amountToE5(limitInr),
      created_at: new Date().toISOString(),
    };
  }

  async updateAllocation(allocation: Allocation): Promise<Allocation> {
    return this.createAllocation(allocation.envelope_id, allocation.allocated_amount_e5);
  }

  async signup(): Promise<{ token: string; user: User }> {
    return { token: this.getAccessKey() || '', user: SINGLE_USER };
  }

  async login(): Promise<{ token: string; user: User }> {
    return { token: this.getAccessKey() || '', user: SINGLE_USER };
  }

  async loginWithToken(token: string): Promise<User> {
    await this.unlockWithKey(token);
    return SINGLE_USER;
  }
}

export const api = new PenneApiClient();

// ─────────────────────────────────────────────────────────────────────────────
// Wishlist API Types & Google Sheets Implementation
// ─────────────────────────────────────────────────────────────────────────────

export interface WishlistItem {
  id: string;
  user_uuid: string;
  title: string;
  target_amount_e5: number;
  saved_amount_e5: number;
  priority: number;
  urgency: number;
  item_type: string;
  status: string;
  target_date?: string;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface ItemForecast {
  item_id: string;
  item_title: string;
  target_amount_e5: number;
  saved_amount_e5: number;
  remaining_amount_e5: number;
  priority: number;
  urgency: number;
  weight: number;
  monthly_contribution_e5: number;
  estimated_months: number;
  estimated_date?: string;
  progress_percentage: number;
}

export interface WishlistForecastSummary {
  cycle_start_date: string;
  cycle_end_date: string;
  monthly_budget_e5: number;
  cycle_expenses_e5: number;
  projected_surplus_e5: number;
  savings_rate_percent: number;
  items: ItemForecast[];
}

export interface ItemAllocationSimulation {
  item_id: string;
  item_title: string;
  allocated_e5: number;
  previous_saved_e5: number;
  new_saved_e5: number;
  target_amount_e5: number;
  is_fulfilled: boolean;
  weight: number;
}

export interface CreateWishlistItemPayload {
  title: string;
  target_amount_e5: number;
  priority: number;
  urgency: number;
  item_type: string;
  notes?: string;
  target_date?: string;
}

export interface UpdateWishlistItemPayload extends Partial<CreateWishlistItemPayload> {
  id: string;
  status?: string;
}

function buildWishlistForecast(
  items: WishlistItem[],
  monthlyBudgetE5: number,
  cycleExpensesE5: number
): WishlistForecastSummary {
  const projectedSurplusE5 = Math.max(0, monthlyBudgetE5 - cycleExpensesE5);
  const savingsRate = monthlyBudgetE5 > 0 ? Math.round((projectedSurplusE5 / monthlyBudgetE5) * 100) : 0;

  const activeItems = items.filter((i) => i.status !== 'fulfilled' && i.target_amount_e5 - i.saved_amount_e5 > 0);
  const totalWeight = activeItems.reduce((acc, i) => acc + i.priority * i.urgency, 0) || 1;

  const itemForecasts: ItemForecast[] = items.map((item) => {
    const remaining = Math.max(0, item.target_amount_e5 - item.saved_amount_e5);
    const weight = item.priority * item.urgency;
    const share = remaining > 0 ? weight / totalWeight : 0;
    const monthlyContribution = Math.round(projectedSurplusE5 * share);
    const months = monthlyContribution > 0 ? remaining / monthlyContribution : 0;
    const progress = item.target_amount_e5 > 0 ? (item.saved_amount_e5 / item.target_amount_e5) * 100 : 0;

    return {
      item_id: item.id,
      item_title: item.title,
      target_amount_e5: item.target_amount_e5,
      saved_amount_e5: item.saved_amount_e5,
      remaining_amount_e5: remaining,
      priority: item.priority,
      urgency: item.urgency,
      weight,
      monthly_contribution_e5: monthlyContribution,
      estimated_months: Math.round(months * 10) / 10,
      progress_percentage: Math.min(100, Math.round(progress)),
    };
  });

  const now = new Date();
  return {
    cycle_start_date: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
    cycle_end_date: new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString(),
    monthly_budget_e5: monthlyBudgetE5,
    cycle_expenses_e5: cycleExpensesE5,
    projected_surplus_e5: projectedSurplusE5,
    savings_rate_percent: savingsRate,
    items: itemForecasts,
  };
}

export const wishlistApi = {
  async getWishlists(): Promise<WishlistForecastSummary> {
    const snap = await api.fetchSheetSnapshot();
    const monthlyBudgetE5 = amountToE5(snap.settings.MONTHLY_BUDGET_INR || 100000);
    const cycleExpensesE5 = amountToE5((snap.summaryStats?.cardSpent || 0) + (snap.summaryStats?.bankSpent || 0));
    return buildWishlistForecast(snap.wishlistItems, monthlyBudgetE5, cycleExpensesE5);
  },

  async getForecast(): Promise<WishlistForecastSummary> {
    return this.getWishlists();
  },

  async createItem(payload: CreateWishlistItemPayload): Promise<WishlistItem> {
    const created = await api.postAppsScript<RawWishlistRow>('create_wishlist', {
      title: payload.title,
      target_amount_inr: Math.round(e5ToAmount(payload.target_amount_e5)),
      priority: payload.priority,
      urgency: payload.urgency,
      item_type: payload.item_type,
      notes: payload.notes || '',
      target_date: payload.target_date || '',
    });
    const nowIso = new Date().toISOString();
    return {
      id: String(created?.ID || `wish-${Date.now()}`),
      user_uuid: SINGLE_USER_UUID,
      title: payload.title,
      target_amount_e5: payload.target_amount_e5,
      saved_amount_e5: 0,
      priority: payload.priority,
      urgency: payload.urgency,
      item_type: payload.item_type,
      status: 'active',
      notes: payload.notes,
      target_date: payload.target_date,
      created_at: nowIso,
      updated_at: nowIso,
    };
  },

  async updateItem(payload: UpdateWishlistItemPayload): Promise<{ message: string }> {
    await api.postAppsScript('update_wishlist', {
      id: payload.id,
      title: payload.title,
      target_amount_inr:
        payload.target_amount_e5 !== undefined ? Math.round(e5ToAmount(payload.target_amount_e5)) : undefined,
      priority: payload.priority,
      urgency: payload.urgency,
      item_type: payload.item_type,
      status: payload.status,
      notes: payload.notes,
      target_date: payload.target_date,
    });
    return { message: 'Wishlist item updated' };
  },

  async deleteItem(itemId: string): Promise<{ message: string }> {
    await api.postAppsScript('delete_wishlist', { id: itemId });
    return { message: 'Wishlist item deleted' };
  },

  async distributeSurplus(): Promise<{ message: string; allocations: ItemAllocationSimulation[] }> {
    const res = await api.postAppsScript<{ allocations: any[] }>('distribute_surplus', {});
    const allocations: ItemAllocationSimulation[] = (res?.allocations || []).map((a) => ({
      item_id: a.item_id,
      item_title: a.item_title,
      allocated_e5: amountToE5(a.allocated_inr || 0),
      previous_saved_e5: amountToE5(a.previous_saved_inr || 0),
      new_saved_e5: amountToE5(a.new_saved_inr || 0),
      target_amount_e5: amountToE5(a.target_amount_inr || 0),
      is_fulfilled: Boolean(a.is_fulfilled),
      weight: Number(a.weight) || 1,
    }));
    return { message: 'Surplus distributed across wishlist goals', allocations };
  },

  async allocateMoney(
    itemId: string,
    amountE5?: number,
    paymentMethod: string = 'bank_account'
  ): Promise<{ message: string; allocation: ItemAllocationSimulation }> {
    const res = await api.postAppsScript<any>('allocate_wishlist', {
      item_id: itemId,
      amount_inr: amountE5 ? Math.round(e5ToAmount(amountE5)) : undefined,
      payment_method: paymentMethod.toUpperCase(),
    });
    const allocation: ItemAllocationSimulation = {
      item_id: res?.item_id || itemId,
      item_title: res?.item_title || '',
      allocated_e5: amountToE5(res?.allocated_inr || 0),
      previous_saved_e5: amountToE5(res?.previous_saved_inr || 0),
      new_saved_e5: amountToE5(res?.new_saved_inr || 0),
      target_amount_e5: amountToE5(res?.target_amount_inr || 0),
      is_fulfilled: Boolean(res?.is_fulfilled),
      weight: Number(res?.weight) || 1,
    };
    return { message: 'Funds allocated to wishlist item', allocation };
  },

  async updateBudgetSettings(monthlyBudgetE5: number, salaryDay: number): Promise<{ message: string }> {
    await api.updateSettings({
      MONTHLY_BUDGET_INR: Math.round(e5ToAmount(monthlyBudgetE5)),
      SALARY_DAY: salaryDay,
    });
    return { message: 'Budget settings saved to Google Sheets' };
  },
};

export function e5ToINR(e5: number): string {
  const amount = e5 / 100000;
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)}L`;
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}K`;
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function inrToE5(inr: number): number {
  return Math.round(inr * 100000);
}

export function formatWishlistMonths(months: number): string {
  if (months <= 0) return 'Fulfilled';
  if (months < 1) return `~${Math.round(months * 30)}d`;
  if (months < 12) return `~${Math.ceil(months)}mo`;
  const yrs = Math.floor(months / 12);
  const mo = Math.ceil(months % 12);
  return mo > 0 ? `~${yrs}y ${mo}mo` : `~${yrs}y`;
}

export const PRIORITY_LABELS: Record<number, string> = {
  1: 'Very Low',
  2: 'Low',
  3: 'Medium',
  4: 'High',
  5: 'Critical',
};

export const URGENCY_LABELS: Record<number, string> = {
  1: 'Whenever',
  2: 'Eventually',
  3: 'This Year',
  4: 'This Quarter',
  5: 'This Month',
};

// ─────────────────────────────────────────────────────────────────────────────
// Subscriptions API (Google Sheets Implementation)
// ─────────────────────────────────────────────────────────────────────────────

function calculateSubscriptionSummary(subs: Subscription[]): SubscriptionSummary {
  let totalMonthlyCommitmentE5 = 0;
  let activeCount = 0;
  let pausedCount = 0;
  let nextUpcoming: Subscription | null = null;
  const nowStr = new Date().toISOString().split('T')[0];

  for (const s of subs) {
    if (s.status === 'active') {
      activeCount++;
      let monthly = s.amount_e5;
      if (s.billing_cycle === 'yearly') monthly = Math.round(s.amount_e5 / 12);
      else if (s.billing_cycle === 'quarterly') monthly = Math.round(s.amount_e5 / 3);
      else if (s.billing_cycle === 'weekly') monthly = Math.round((s.amount_e5 * 52) / 12);
      totalMonthlyCommitmentE5 += monthly;

      if (!nextUpcoming) {
        nextUpcoming = s;
      } else if (s.next_billing_date >= nowStr && s.next_billing_date < nextUpcoming.next_billing_date) {
        nextUpcoming = s;
      }
    } else if (s.status === 'paused') {
      pausedCount++;
    }
  }

  return {
    total_monthly_commitment_e5: totalMonthlyCommitmentE5,
    active_count: activeCount,
    paused_count: pausedCount,
    next_upcoming: nextUpcoming,
    subscriptions: subs,
  };
}

export const subscriptionsApi = {
  async getSubscriptions(): Promise<SubscriptionSummary> {
    const snap = await api.fetchSheetSnapshot();
    return calculateSubscriptionSummary(snap.subscriptions);
  },

  async createSubscription(sub: Partial<Subscription>): Promise<Subscription> {
    const created = await api.postAppsScript<RawSubscriptionRow>('create_subscription', {
      name: sub.name || 'Untitled Subscription',
      amount_inr: Math.round(e5ToAmount(sub.amount_e5 || 0) * 100) / 100,
      billing_cycle: sub.billing_cycle || 'monthly',
      next_billing_date: sub.next_billing_date || new Date().toISOString().split('T')[0],
      payment_method: String(sub.payment_method || 'bank_card').toUpperCase(),
      category_id: sub.envelope_id || api.getSystemEnvelopeId(),
      category: api.resolveEnvelopeName(sub.envelope_id),
      status: sub.status || 'active',
      auto_renew: sub.auto_renew !== false,
      merchant_pattern: sub.merchant_pattern || '',
      notes: sub.notes || '',
    });

    return {
      id: String(created?.ID || `sub-${Date.now()}`),
      user_uuid: SINGLE_USER_UUID,
      name: sub.name || 'Untitled Subscription',
      amount_e5: sub.amount_e5 || 0,
      billing_cycle: sub.billing_cycle || 'monthly',
      next_billing_date: sub.next_billing_date || new Date().toISOString().split('T')[0],
      payment_method: sub.payment_method || 'bank_card',
      envelope_id: sub.envelope_id || null,
      status: sub.status || 'active',
      auto_renew: sub.auto_renew !== false,
      notes: sub.notes || '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  },

  async updateSubscription(sub: Partial<Subscription> & { id: string }): Promise<Subscription> {
    await api.postAppsScript('update_subscription', {
      id: sub.id,
      name: sub.name,
      amount_inr: sub.amount_e5 !== undefined ? Math.round(e5ToAmount(sub.amount_e5) * 100) / 100 : undefined,
      billing_cycle: sub.billing_cycle,
      next_billing_date: sub.next_billing_date,
      payment_method: sub.payment_method ? String(sub.payment_method).toUpperCase() : undefined,
      category_id: sub.envelope_id !== undefined ? sub.envelope_id || api.getSystemEnvelopeId() : undefined,
      category: sub.envelope_id !== undefined ? api.resolveEnvelopeName(sub.envelope_id) : undefined,
      status: sub.status,
      auto_renew: sub.auto_renew,
      merchant_pattern: sub.merchant_pattern,
      notes: sub.notes,
    });

    return {
      id: sub.id,
      user_uuid: SINGLE_USER_UUID,
      name: sub.name || '',
      amount_e5: sub.amount_e5 || 0,
      billing_cycle: sub.billing_cycle || 'monthly',
      next_billing_date: sub.next_billing_date || new Date().toISOString().split('T')[0],
      payment_method: sub.payment_method || 'bank_card',
      envelope_id: sub.envelope_id || null,
      status: sub.status || 'active',
      auto_renew: sub.auto_renew !== false,
      notes: sub.notes || '',
      updated_at: new Date().toISOString(),
    };
  },

  async deleteSubscription(id: string): Promise<{ message: string }> {
    await api.postAppsScript('delete_subscription', { id });
    return { message: 'Subscription deleted' };
  },

  async renewSubscription(id: string): Promise<{ message: string; transaction?: any }> {
    const res = await api.postAppsScript<any>('renew_subscription', { id });
    return { message: 'Subscription renewed & logged to Transactions', transaction: res?.transaction };
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Savings Vaults & Daily Micro-Save API (BE-Computed in Apps Script v5)
// ─────────────────────────────────────────────────────────────────────────────

export interface CreateSavingsPotPayload {
  name: string;
  pot_type: string;
  target_amount_inr: number;
  current_balance_inr?: number;
  is_default?: boolean;
  notes?: string;
}

export interface UpdateSavingsPotPayload extends Partial<CreateSavingsPotPayload> {
  id: string;
  status?: string;
}

export interface ClaimDailySavePayload {
  date?: string;
  amount_inr: number;
  destination_type: 'savings' | 'wishlist';
  destination_id: string;
  note?: string;
}

export const savingsApi = {
  async getSavingsSummary(): Promise<SavingsSummary> {
    const snap = await api.fetchSheetSnapshot();
    return (
      snap.savingsSummary || {
        total_saved_inr: 0,
        month_deposited_inr: 0,
        month_withdrawn_inr: 0,
        lockedThisCycleInr: 0,
        lockedBeforeTodayInr: 0,
        lockedTodayInr: 0,
        default_pot_id: null,
        pots: [],
        recent_entries: [],
      }
    );
  },

  async createPot(payload: CreateSavingsPotPayload): Promise<SavingsPot> {
    const created = await api.postAppsScript<any>('create_savings_pot', payload);
    return {
      id: String(created?.ID || `sav-${Date.now()}`),
      name: payload.name,
      pot_type: payload.pot_type,
      target_amount_inr: payload.target_amount_inr || 0,
      current_balance_inr: payload.current_balance_inr || 0,
      progress_pct:
        payload.target_amount_inr > 0
          ? Math.min(100, Math.round(((payload.current_balance_inr || 0) / payload.target_amount_inr) * 100))
          : 0,
      remaining_to_target_inr: Math.max(0, (payload.target_amount_inr || 0) - (payload.current_balance_inr || 0)),
      is_default: Boolean(payload.is_default),
      status: 'active',
      notes: payload.notes,
    };
  },

  async updatePot(payload: UpdateSavingsPotPayload): Promise<{ message: string }> {
    await api.postAppsScript('update_savings_pot', payload);
    return { message: 'Savings vault updated' };
  },

  async deletePot(id: string): Promise<{ message: string }> {
    await api.postAppsScript('delete_savings_pot', { id });
    return { message: 'Savings vault deleted' };
  },

  async transfer(
    potId: string,
    amountInr: number,
    direction: 'deposit' | 'withdraw',
    note?: string
  ): Promise<any> {
    return await api.postAppsScript('savings_transfer', {
      pot_id: potId,
      amount_inr: amountInr,
      direction,
      source: 'manual',
      note,
    });
  },

  async claimDailySave(payload: ClaimDailySavePayload): Promise<any> {
    return await api.postAppsScript('claim_daily_save', payload);
  },
};
