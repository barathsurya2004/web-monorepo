# Agents Memory & Project Notes

## `penne-dashboard` Architecture (Single-User, 2-Way Google Sheets Mode)
- **Database**: Private Google Sheet (`Bank Transactions Tracker`) used as the single source of truth for both reads and writes.
  - **Sheet ID**: `1i0Irv3-uAM9Hxu9G0aQvL6vcBJJRJbG_7qKukBcWhM4`
- **Data Access Layer**: Google Apps Script Web App v3 (`apps/penne-dashboard/apps-script/Code.gs`) deployed as *Execute as: Me*, *Who has access: Anyone*, protected by `API_KEY` stored in Apps Script **Project Settings → Script Properties**.
  - **Caching**: 5-minute versioned server cache (`CacheService.getScriptCache()` with `CACHE_VER` auto-bumped on every `doPost` write, or bypassed with `&refresh=1`) + 5-minute client cache persisted in `localStorage` via TanStack Query (`PENNE_QUERY_CACHE_V1`, `buster: v2.0.0-sheets`).
  - **Concurrency**: All `doPost` writes acquire `LockService.getScriptLock()`.
  - **CORS-safe POST**: Frontend sends `Content-Type: text/plain;charset=utf-8` with JSON body `{ key, action, payload }`.
  - **GET Endpoints**:
    - `?action=bootstrap&limit=40` → `categories`, latest 40 `transactions`, `nextCursor`/`hasMore`, `summaryStats`, `settings`, `subscriptions`, `wishlist`.
    - `?action=transactions&limit=40&cursor=<row>` → Cursor-based older transaction pages for Ledger "Load More".
    - `?action=month&year=YYYY&month=M` → On-demand monthly transactions for `InsightsPage` (cached per month).
  - **POST Actions**: `create_txn`, `update_txn`, `delete_txn`, `create_category`, `update_category`, `delete_category`, `rename_group`, `delete_group`, `create_subscription`, `update_subscription`, `delete_subscription`, `renew_subscription`, `create_wishlist`, `update_wishlist`, `delete_wishlist`, `allocate_wishlist`, `distribute_surplus`, `update_settings`.
- **Secrets & Local Config**:
  - `apps/penne-dashboard/.env` (gitignored) stores only non-secret config: `VITE_GOOGLE_SHEET_ID`, `VITE_APPS_SCRIPT_URL`, optional `VITE_USER_NAME`.
  - **Access Key Security**: `API_KEY` is **never** in `.env` or bundled in JS. Users enter it once per device on `VaultLockScreen.tsx`, which validates it against Apps Script and stores it only in that browser's `localStorage` (`penne_sheets_access_key`). `AccountView.tsx` has a **Lock Vault** button that wipes both the key and cached data.

---

## Google Sheet Schema (Created & Backfilled via `setupSheetSchema()` in `Code.gs` v4)
1. **`Transactions`**: `Date & Time | Amount (INR) | Type | Account Type | Category | Merchant / Sender | ID | Wishlist Item ID | Category ID`
   - Columns A–F stay compatible with automated bank imports; `Category ID` is the immutable foreign key linking to `Categories.ID` (auto-backfilled by `setupSheetSchema()`, with name fallback for newly imported rows).
2. **`Categories`**: `Category | Description | Group | Monthly Limit (INR) | Cadence | ID`
   - `ID` (e.g. `cat-food`, `cat-...`) is immutable so renaming `Category` instantly updates the display name everywhere without touching `Transactions`.
3. **`Settings`**: `Key | Value` (`CARD_LIMIT_INR`, `BANK_LIMIT_INR`, `MONTHLY_BUDGET_INR`, `SALARY_DAY`)
4. **`Subscriptions`**: `ID | Name | Amount (INR) | Billing Cycle | Next Billing Date | Account Type | Category | Status | Auto Renew | Merchant Pattern | Notes | Created At | Updated At | Category ID`
5. **`Wishlist`**: `ID | Title | Target Amount (INR) | Saved Amount (INR) | Priority | Urgency | Type | Status | Target Date | Notes | Created At | Updated At`

---

## Removed vs. Active Features
- **Removed (no longer needed)**:
  - Custom Go backend (`penne-server`) REST calls & `Live / Demo` mode toggle.
  - Multi-user `LoginPage` / `SignupPage` / bearer token sessions (replaced by single-user `VaultLockScreen`).
- **Active (Full 2-Way Google Sheets Sync)**:
  - Overview, Ledger (cursor-paginated + Add/Edit/Delete txns), Budgets (Categories/Limits/Groups CRUD + Subscriptions CRUD & Renew), Wishlist (Goals CRUD + Allocate Money + Distribute Surplus + Budget Settings), Insights (on-demand monthly heatmap & breakdown), Settings & Vault (Card/Bank rail limits synced to `Settings` tab + Lock Vault).
