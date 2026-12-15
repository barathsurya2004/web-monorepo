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
  Subscription,
  SubscriptionSummary,
  MonthlyInsightsReport,
} from '@packages/types';

// Google Sheets (Apps Script v2) Configuration
// Access key is NEVER read from env/bundle — stored only in this browser's localStorage after unlocking.
const APPS_SCRIPT_URL = (import.meta.env?.VITE_APPS_SCRIPT_URL || '').trim();
const GOOGLE_SHEET_ID = (import.meta.env?.VITE_GOOGLE_SHEET_ID || '1i0Irv3-uAM9Hxu9G0aQvL6vcBJJRJbG_7qKukBcWhM4').trim();
const SINGLE_USER_NAME = (import.meta.env?.VITE_USER_NAME || 'Barath').trim();
const ACCESS_KEY_STORAGE_KEY = 'penne_sheets_access_key';

export const SINGLE_USER_UUID = 'penne-single-user';
export const GOOGLE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/edit`;
export const DEFAULT_PAGE_SIZE = 40;

const SINGLE_USER: User = {
  uuid: SINGLE_USER_UUID,
  name: SINGLE_USER_NAME,
  created_at: new Date().toISOString(),
};

// Raw Google Sheet row shapes returned by Apps Script v2
interface RawTransactionRow {
  _row?: number;
  'Date & Time'?: string;
  'Amount (INR)'?: number | string;
  Type?: string;
  'Account Type'?: string;
  Category?: string;
  'Merchant / Sender'?: string;
}

interface RawCategoryRow {
  Category?: string;
  Description?: string;
  'Monthly Limit'?: number | string;
  Budget?: number | string;
  Group?: string;
}

interface SummaryStats {
  prevIncome: number;
  currIncome: number;
  cardSpent: number;
  bankSpent: number;
  spentByCategory: Record<string, number>;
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

function formatCategoryName(raw: string): string {
  const clean = raw.trim();
  if (!clean) return 'Uncategorized';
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

const READ_ONLY_ERROR = 'Dashboard is in read-only mode. Please edit entries directly in Google Sheets.';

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
    return {
      nextCursor: this.snapshotCache?.nextCursor ?? null,
      hasMore: this.snapshotCache?.hasMore ?? false,
      totalCount: this.snapshotCache?.totalCount ?? 0,
    };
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

    // Validate against Apps Script bootstrap and prime snapshot cache in one call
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
      localStorage.removeItem('PENNE_QUERY_CACHE_V1');
    } catch {
      // ignore
    }
  }

  public getToken(): string | null {
    return this.getAccessKey();
  }

  public getUserUUID(): string {
    return SINGLE_USER_UUID;
  }

  public setUseMock(_useMock: boolean) {
    // No-op in Google Sheets read-only mode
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

  // --- LOW-LEVEL APPS SCRIPT FETCHER ---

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
        : 'Could not reach Google Sheets Apps Script endpoint. Check your internet connection or deployment URL.';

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

  private mapRawTransactions(
    rawRows: RawTransactionRow[],
    ensureEnvelope?: (rawCategory: string) => Envelope
  ): Transaction[] {
    return rawRows
      .map((row, idx) => {
        const amountNum = parseAmountNumber(row['Amount (INR)']);
        const rawCategory = String(row.Category || 'UNCATEGORIZED').trim() || 'UNCATEGORIZED';
        const envId = ensureEnvelope
          ? ensureEnvelope(rawCategory).id
          : `env-${slugifyCategory(rawCategory)}`;
        const merchantRaw = String(row['Merchant / Sender'] || '').trim();
        const description = merchantRaw && merchantRaw.toUpperCase() !== 'N/A' ? merchantRaw : undefined;
        const createdAt = normalizeDateIso(row['Date & Time']);
        const rowId = row._row ? `sheet-row-${row._row}` : `sheet-row-${idx + 2}`;

        const txn: Transaction = {
          id: rowId,
          user_id: SINGLE_USER_UUID,
          envelope_id: envId,
          amount_e5: amountToE5(Math.abs(amountNum)),
          txn_type: normalizeTxnType(row.Type),
          payment_method: normalizePaymentMethod(row['Account Type']),
          country_iso2: 'IN',
          created_at: createdAt,
          description,
        };
        return txn;
      })
      .filter((t) => t.amount_e5 > 0);
  }

  // --- BOOTSTRAP SNAPSHOT (CATEGORIES + LATEST 40 TXNS + SUMMARY STATS) ---

  private async fetchSheetSnapshot(forceRefresh: boolean = false): Promise<SheetSnapshot> {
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

    // 1. Build Envelope Groups
    const groupMap = new Map<string, EnvelopeGroup>();
    const sysGroup: EnvelopeGroup = {
      id: 'group-sys',
      user_uuid: SINGLE_USER_UUID,
      name: 'Unallocated Budget',
      is_system: true,
      created_at: nowIso,
    };
    const defaultGroup: EnvelopeGroup = {
      id: 'group-sheet-categories',
      user_uuid: SINGLE_USER_UUID,
      name: 'Spending Categories',
      is_system: false,
      created_at: nowIso,
    };
    groupMap.set(sysGroup.id, sysGroup);
    groupMap.set(defaultGroup.id, defaultGroup);

    // 2. Build Envelopes from Categories tab
    const envelopeBySlug = new Map<string, Envelope>();

    const ensureEnvelope = (rawName: string, row?: RawCategoryRow): Envelope => {
      const slug = slugifyCategory(rawName);
      const existing = envelopeBySlug.get(slug);
      if (existing) return existing;

      const isSystem = slug === 'uncategorized' || slug === 'default';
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

      const limitRaw = row?.['Monthly Limit'] ?? row?.Budget;
      const targetAmountE5 = limitRaw !== undefined && limitRaw !== ''
        ? amountToE5(Math.max(0, parseAmountNumber(limitRaw)))
        : 0;

      const env: Envelope = {
        id: `env-${slug}`,
        user_uuid: SINGLE_USER_UUID,
        envelope_group_id: groupId,
        name: isSystem ? 'Uncategorized' : formatCategoryName(rawName),
        target_amount_e5: targetAmountE5,
        cadence: 'monthly',
        country_iso2: 'IN',
        is_system: isSystem,
        created_at: nowIso,
      };
      envelopeBySlug.set(slug, env);
      return env;
    };

    ensureEnvelope('UNCATEGORIZED');
    for (const catRow of rawCategories) {
      const catName = String(catRow.Category || '').trim();
      if (!catName) continue;
      ensureEnvelope(catName, catRow);
    }

    // 3. Map latest N transactions (already newest-first from Apps Script)
    const transactions = this.mapRawTransactions(rawTransactions, ensureEnvelope);

    // 4. Build Active Categories using server-computed current-month spend (exact across full month)
    const spentBySlug = new Map<string, number>();
    if (payload.summaryStats?.spentByCategory) {
      for (const [rawCat, amt] of Object.entries(payload.summaryStats.spentByCategory)) {
        const slug = slugifyCategory(rawCat);
        ensureEnvelope(rawCat);
        spentBySlug.set(slug, (spentBySlug.get(slug) || 0) + amountToE5(Math.abs(Number(amt) || 0)));
      }
    }

    const envelopes = Array.from(envelopeBySlug.values());
    const activeCategories: ActiveCategory[] = envelopes.map((env) => {
      const slug = env.id.replace(/^env-/, '');
      return {
        name: env.name || 'Uncategorized',
        allocated_amount_e5: env.target_amount_e5,
        spent_amount_e5: spentBySlug.get(slug) || 0,
        is_system: env.is_system,
        currency: env.country_iso2 || 'IN',
        cadence: env.cadence || 'monthly',
        envelope_id: env.id,
      };
    });

    return {
      spreadsheetName: payload.spreadsheetName || 'Bank Transactions Tracker',
      updatedAt: payload.updatedAt || nowIso,
      fetchedAt: Date.now(),
      groups: Array.from(groupMap.values()),
      envelopes,
      transactions,
      activeCategories,
      summaryStats: payload.summaryStats || null,
      nextCursor: payload.nextCursor ?? null,
      hasMore: Boolean(payload.hasMore),
      totalCount: payload.totalCount ?? transactions.length,
    };
  }

  // --- READ METHODS ---

  async getUser(): Promise<User> {
    return SINGLE_USER;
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

  /**
   * Cursor-based pagination for older transactions on the Ledger page.
   */
  async getTransactionsPage(
    limit: number = DEFAULT_PAGE_SIZE,
    cursor?: number | null
  ): Promise<TransactionPageResult> {
    const payload = await this.fetchAppsScript<TransactionsPageResponse>({
      action: 'transactions',
      limit,
      cursor: cursor ?? undefined,
    });

    const transactions = this.mapRawTransactions(payload.transactions || []);
    const nextCursor = payload.nextCursor ?? null;
    const hasMore = Boolean(payload.hasMore);
    const totalCount = payload.totalCount ?? transactions.length;

    if (this.snapshotCache) {
      this.snapshotCache.nextCursor = nextCursor;
      this.snapshotCache.hasMore = hasMore;
      this.snapshotCache.totalCount = totalCount;
    }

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
    const totalExpenseE5 = cardSpentE5 + bankSpentE5;

    let baseIncomeE5 = prevIncomeE5;
    if (baseIncomeE5 === 0 && currIncomeE5 > 0) {
      baseIncomeE5 = currIncomeE5;
      currIncomeE5 = 0;
    }

    let bufferedUsedE5 = 0;
    let totalRemainingE5 = 0;

    if (totalExpenseE5 <= baseIncomeE5) {
      totalRemainingE5 = baseIncomeE5 - totalExpenseE5;
      bufferedUsedE5 = 0;
    } else {
      const deficit = totalExpenseE5 - baseIncomeE5;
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
      total_remaining_e5: totalRemainingE5,
      card_spent_e5: cardSpentE5,
      card_limit_e5: amountToE5(cardLimit),
      bank_spent_e5: bankSpentE5,
      bank_limit_e5: amountToE5(bankLimit),
    };
  }

  async getDashboardSummary(): Promise<DashboardSummary> {
    const cardLimit = Number(localStorage.getItem('penne_limit_bank_card') || 25000);
    const bankLimit = Number(localStorage.getItem('penne_limit_bank_account') || 10000);
    const snap = await this.fetchSheetSnapshot();

    if (snap.summaryStats) {
      return this.buildBufferedSummaryFromStats(snap.summaryStats, cardLimit, bankLimit);
    }

    return this.buildBufferedSummaryFromStats(
      { prevIncome: 0, currIncome: 0, cardSpent: 0, bankSpent: 0, spentByCategory: {} },
      cardLimit,
      bankLimit
    );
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
      monthTxns = this.mapRawTransactions(payload.transactions || []);
      this.monthCache.set(key, { fetchedAt: Date.now(), transactions: monthTxns });
    }

    const { computeMonthlyInsights } = await import('../utils/insightsCalculator');
    const subSummary = await subscriptionsApi.getSubscriptions();
    return computeMonthlyInsights(
      monthTxns,
      snap.envelopes,
      snap.groups,
      subSummary.subscriptions,
      year,
      month
    );
  }

  // --- READ-ONLY GUARDED WRITE STUBS ---

  async signup(): Promise<{ token: string; user: User }> {
    return { token: 'sheets-single-user', user: SINGLE_USER };
  }

  async login(): Promise<{ token: string; user: User }> {
    return { token: 'sheets-single-user', user: SINGLE_USER };
  }

  async loginWithToken(): Promise<User> {
    return SINGLE_USER;
  }

  async createEnvelopeGroup(_name: string): Promise<EnvelopeGroup> {
    throw new Error(READ_ONLY_ERROR);
  }

  async updateEnvelopeGroup(_id: string, _name: string): Promise<EnvelopeGroup> {
    throw new Error(READ_ONLY_ERROR);
  }

  async deleteEnvelopeGroup(_id: string): Promise<void> {
    throw new Error(READ_ONLY_ERROR);
  }

  async createEnvelope(
    _envelopeGroupId: string,
    _targetAmountE5: number,
    _cadence?: string,
    _name?: string
  ): Promise<Envelope> {
    throw new Error(READ_ONLY_ERROR);
  }

  async updateEnvelope(
    _id: string,
    _name: string,
    _targetAmountE5: number,
    _cadence?: string,
    _envelopeGroupId?: string
  ): Promise<Envelope> {
    throw new Error(READ_ONLY_ERROR);
  }

  async deleteEnvelope(_id: string): Promise<void> {
    throw new Error(READ_ONLY_ERROR);
  }

  async createCategory(
    _envelopeGroupId: string,
    _categoryName: string,
    _targetAmountE5: number,
    _cadence?: string
  ): Promise<{ envelope: Envelope; allocation: Allocation }> {
    throw new Error(READ_ONLY_ERROR);
  }

  async createTransaction(
    _amountE5: number,
    _txnType: string,
    _paymentMethod: string,
    _envelopeId?: string | null,
    _createdAt?: string
  ): Promise<Transaction> {
    throw new Error(READ_ONLY_ERROR);
  }

  async updateTransaction(
    _id: string,
    _amountE5: number,
    _txnType: string,
    _paymentMethod: string,
    _envelopeId?: string | null,
    _existingCreatedAt?: string,
    _description?: string,
    _wishlistItemId?: string | null
  ): Promise<Transaction> {
    throw new Error(READ_ONLY_ERROR);
  }

  async deleteTransaction(_id: string): Promise<void> {
    throw new Error(READ_ONLY_ERROR);
  }

  async createAllocation(_envelopeId: string, _allocatedAmountE5: number): Promise<Allocation> {
    throw new Error(READ_ONLY_ERROR);
  }

  async updateAllocation(_allocation: Allocation): Promise<Allocation> {
    throw new Error(READ_ONLY_ERROR);
  }
}

export const api = new PenneApiClient();

// ─────────────────────────────────────────────────────────────────────────────
// Wishlist API Types & Empty Read-Only Stub (until Wishlist tab is added to Sheet)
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

function emptyWishlistSummary(): WishlistForecastSummary {
  const now = new Date();
  return {
    cycle_start_date: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
    cycle_end_date: new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString(),
    monthly_budget_e5: 0,
    cycle_expenses_e5: 0,
    projected_surplus_e5: 0,
    savings_rate_percent: 0,
    items: [],
  };
}

export const wishlistApi = {
  async getWishlists(): Promise<WishlistForecastSummary> {
    return emptyWishlistSummary();
  },
  async getForecast(): Promise<WishlistForecastSummary> {
    return emptyWishlistSummary();
  },
  async createItem(_payload: CreateWishlistItemPayload): Promise<WishlistItem> {
    throw new Error(READ_ONLY_ERROR);
  },
  async updateItem(_payload: UpdateWishlistItemPayload): Promise<{ message: string }> {
    throw new Error(READ_ONLY_ERROR);
  },
  async deleteItem(_itemId: string): Promise<{ message: string }> {
    throw new Error(READ_ONLY_ERROR);
  },
  async distributeSurplus(): Promise<{ message: string; allocations: ItemAllocationSimulation[] }> {
    throw new Error(READ_ONLY_ERROR);
  },
  async allocateMoney(
    _itemId: string,
    _amountE5?: number,
    _paymentMethod?: string
  ): Promise<{ message: string; allocation: ItemAllocationSimulation }> {
    throw new Error(READ_ONLY_ERROR);
  },
  async updateBudgetSettings(_monthlyBudgetE5: number, _salaryDay: number): Promise<{ message: string }> {
    throw new Error(READ_ONLY_ERROR);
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
// Subscriptions API (Empty until Subscriptions tab is added to Sheet)
// ─────────────────────────────────────────────────────────────────────────────

export const subscriptionsApi = {
  async getSubscriptions(): Promise<SubscriptionSummary> {
    return {
      total_monthly_commitment_e5: 0,
      active_count: 0,
      paused_count: 0,
      next_upcoming: null,
      subscriptions: [],
    };
  },
  async createSubscription(_sub: Partial<Subscription>): Promise<Subscription> {
    throw new Error(READ_ONLY_ERROR);
  },
  async updateSubscription(_sub: Partial<Subscription> & { id: string }): Promise<Subscription> {
    throw new Error(READ_ONLY_ERROR);
  },
  async deleteSubscription(_id: string): Promise<{ message: string }> {
    throw new Error(READ_ONLY_ERROR);
  },
  async renewSubscription(_id: string): Promise<{ message: string; transaction?: any }> {
    throw new Error(READ_ONLY_ERROR);
  },
};
