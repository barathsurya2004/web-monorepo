# Agents Memory & Project Notes

## `penne-dashboard` Architecture (Single-User, Read-Only Google Sheets Mode)
- **Database**: Private Google Sheet (`Bank Transactions Tracker`) used as the single source of truth.
  - **Sheet ID**: `1i0Irv3-uAM9Hxu9G0aQvL6vcBJJRJbG_7qKukBcWhM4`
- **Data Access Layer**: Google Apps Script Web App v2 (`doGet` JSON API) deployed as *Execute as: Me*, *Who has access: Anyone*, protected by `API_KEY` stored in Apps Script **Project Settings → Script Properties**.
  - **Caching**: 5-minute server cache (`CacheService.getScriptCache()`, bypassed with `&refresh=1`) + 5-minute client cache persisted in `localStorage` via TanStack Query (`PENNE_QUERY_CACHE_V1`, `buster: v2.0.0-sheets`) for instant 0ms reloads.
  - **Endpoints**:
    - `?action=bootstrap&limit=40` → Categories + latest 40 transactions (bottom-up `getRange`) + `nextCursor`/`hasMore` + exact current/previous month `summaryStats`.
    - `?action=transactions&limit=40&cursor=<row>` → Cursor-based older transaction pages for Ledger "Load More".
    - `?action=month&year=YYYY&month=M` → On-demand monthly transactions for `InsightsPage` (cached per month).
- **Secrets & Local Config**:
  - `apps/penne-dashboard/.env` (gitignored) stores only non-secret config: `VITE_GOOGLE_SHEET_ID`, `VITE_APPS_SCRIPT_URL`, optional `VITE_USER_NAME`.
  - **Access Key Security**: `API_KEY` is **never** in `.env` or bundled in JS. Users enter it once per device on `VaultLockScreen.tsx`, which validates it against Apps Script and stores it only in that browser's `localStorage` (`penne_sheets_access_key`). `AccountView.tsx` has a **Lock Vault** button that wipes both the key and cached data.

---

## Current Google Sheet Schema
1. **`Transactions`** tab:
   - `Date & Time` (ISO timestamp) → `Transaction.created_at`
   - `Amount (INR)` → `Transaction.amount_e5` (`amountToE5`)
   - `Type` (`CREDIT` | `DEBIT`) → `Transaction.txn_type` (`credit` | `debit`)
   - `Account Type` (`BANK_ACCOUNT` | `BANK_CARD`) → `Transaction.payment_method` (`bank_account` | `bank_card`)
   - `Category` → `Transaction.envelope_id` (`env-<slug>`)
   - `Merchant / Sender` → `Transaction.description` (`N/A` omitted)
2. **`Categories`** tab:
   - `Category` → `Envelope.name` / `Envelope.id` (`UNCATEGORIZED` treated as system envelope)
   - `Description` → metadata (not yet displayed)

---

## Removed / Disabled Now
The following were removed or disabled when migrating from the custom Go backend to single-user read-only Google Sheets:
1. **Custom Go Backend REST Client**: Removed `/api` fetch calls, bearer token headers, and `Live / Demo` mode toggle in `api.ts`, `Header.tsx`, and `AccountView.tsx`.
2. **Multi-User Authentication & Sessions**: Replaced `LoginPage` / `SignupPage` / bearer token sessions with a single-user `VaultLockScreen` (`localStorage` device key validated against Apps Script `API_KEY`) + `Lock Vault` button in `AccountView.tsx`.
3. **All Write / Mutation UI (Read-Only Mode)**:
   - Removed the floating `+` Record Expense FAB from `BottomTabBar.tsx`.
   - Removed `Split / Record`, `+ New`, and `+ Add Envelope` action buttons from `HomePage.tsx`, `TransactionsPage.tsx`, and `BudgetPage.tsx`.
   - Removed `NewTxnModal`, `EditTxnModal`, `WishlistTxnModal`, `NewCategoryModal`, `EditCategoryModal`, and `EditGroupModal` from `App.tsx`.
   - Guarded write methods in `api.ts` to throw a read-only error if called.
4. **Wishlist Tab & Fake Demo Data**:
   - Temporarily hid the `Wishlist` tab from `BottomTabBar.tsx` and returned empty data from `wishlistApi` (no fake demo items).
   - Replaced fake demo subscriptions in `subscriptionsApi` with an empty list so real `InsightsPage` calculations are not polluted.

*(Note: Unused component files like `LoginPage.tsx`, `SignupPage.tsx`, `WishlistPage.tsx`, and `Modals.tsx` are still kept in `apps/penne-dashboard/src/components/` in case Wishlist or write support is re-enabled later.)*

---

## To Be Added Later in Google Sheets
When expanding the tracker sheet, add these columns/tabs and wire them into `transformSheetPayload()` in `apps/penne-dashboard/src/services/api.ts`:
1. **Category Budget Limits & Groups** (on existing `Categories` tab):
   - Add column `Monthly Limit` (INR) → already pre-wired in `api.ts` (`Envelope.target_amount_e5`)!
   - Add column `Group` (e.g., `Needs`, `Wants`, `Savings`) → already pre-wired in `api.ts` (`EnvelopeGroup`)!
   - Optional: `Cadence` (`monthly` | `weekly` | `yearly`).
2. **`Settings` tab** (Key / Value pairs):
   - `CARD_LIMIT_INR` (replaces `localStorage` `penne_limit_bank_card`)
   - `BANK_LIMIT_INR` (replaces `localStorage` `penne_limit_bank_account`)
   - `MONTHLY_BUDGET_INR` & `SALARY_DAY` (for budget cycle / savings rate forecasting)
3. **`Subscriptions` tab**:
   - Columns: `Name`, `Amount (INR)`, `Billing Cycle` (`monthly`/`yearly`/`quarterly`/`weekly`), `Next Billing Date`, `Account Type`, `Category`, `Status` (`active`/`paused`/`cancelled`), `Auto Renew`, `Merchant Pattern`, `Notes`.
   - Re-enable real subscription tracking in `subscriptionsApi.getSubscriptions()` and `InsightsPage`.
4. **`Wishlist` tab**:
   - Columns: `Title`, `Target Amount (INR)`, `Saved Amount (INR)`, `Priority` (1–5), `Urgency` (1–5), `Type` (`want`/`need`/`investment`), `Status` (`active`/`fulfilled`/`paused`), `Target Date`, `Notes`.
   - Re-enable the `Wishlist` tab in `BottomTabBar.tsx` and `App.tsx`.
5. **Optional Write Support (Future)**:
   - Add `doPost(e)` to Apps Script (`Code.gs`) using `Content-Type: text/plain;charset=utf-8` from the browser if editing from the dashboard is ever desired.
