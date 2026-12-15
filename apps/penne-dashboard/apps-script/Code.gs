/**
 * Penne Dashboard — Google Apps Script v5
 * BE-First Computation Engine: Self-Healing Daily Allowance, Personal Inflation Index,
 * Daily ₹10–₹50 Micro-Savings, First-Class Savings Pots, Bidirectional ±5m Intents,
 * Immutable Category ID Foreign Keys, Versioned Cache & Cursor Pagination.
 *
 * Setup Steps:
 * 1. Open your Google Sheet -> Extensions -> Apps Script -> paste this into Code.gs -> Save.
 * 2. Run `setupSheetSchema` once (adds Savings & Savings Ledger tabs + new Settings keys safely).
 * 3. Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy.
 */

const CACHE_TTL_SECONDS = 300; // 5 minutes for bootstrap/pages
const INFLATION_CACHE_TTL_SECONDS = 21600; // 6 hours for historical Personal CPI
const APP_TIMEZONE = 'Asia/Kolkata';
const INTENT_WINDOW_MS = 5 * 60 * 1000; // ±5 minutes bidirectional matching window

const SAVINGS_HEADERS = [
  'ID',
  'Name',
  'Type',
  'Target Amount (INR)',
  'Current Balance (INR)',
  'Is Default',
  'Status',
  'Notes',
  'Created At',
  'Updated At',
];

const SAVINGS_LEDGER_HEADERS = [
  'ID',
  'Date',
  'Timestamp',
  'Destination Type',
  'Destination ID',
  'Destination Name',
  'Amount (INR)',
  'Direction',
  'Source',
  'Note',
];

const INTENT_HEADERS = [
  'ID',
  'Created At',
  'Category ID',
  'Category',
  'Latitude',
  'Longitude',
  'Status',
  'Matched Txn ID',
];

const TXN_HEADERS_REQUIRED = [
  'Date & Time',
  'Amount (INR)',
  'Type',
  'Account Type',
  'Category',
  'Merchant / Sender',
  'ID',
  'Wishlist Item ID',
  'Category ID',
];

const CAT_HEADERS_REQUIRED = [
  'Category',
  'Description',
  'Group',
  'Monthly Limit (INR)',
  'Cadence',
  'ID',
];

const SETTINGS_HEADERS = ['Key', 'Value'];

const SUBSCRIPTION_HEADERS = [
  'ID',
  'Name',
  'Amount (INR)',
  'Billing Cycle',
  'Next Billing Date',
  'Account Type',
  'Category',
  'Status',
  'Auto Renew',
  'Merchant Pattern',
  'Notes',
  'Created At',
  'Updated At',
  'Category ID',
];

const WISHLIST_HEADERS = [
  'ID',
  'Title',
  'Target Amount (INR)',
  'Saved Amount (INR)',
  'Priority',
  'Urgency',
  'Type',
  'Status',
  'Target Date',
  'Notes',
  'Created At',
  'Updated At',
];

// ============================================================================
// ONE-CLICK SCHEMA SETUP & FOREIGN-KEY BACKFILL (Run once from Apps Script Editor)
// ============================================================================

function setupSheetSchema() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Ensure all tabs & columns exist (appending new columns to the right)
  const txnSheet = ensureSheetWithHeaders(ss, 'Transactions', TXN_HEADERS_REQUIRED);
  const catSheet = ensureSheetWithHeaders(ss, 'Categories', CAT_HEADERS_REQUIRED);
  const settingsSheet = ensureSheetWithHeaders(ss, 'Settings', SETTINGS_HEADERS);
  const subSheet = ensureSheetWithHeaders(ss, 'Subscriptions', SUBSCRIPTION_HEADERS);
  ensureSheetWithHeaders(ss, 'Wishlist', WISHLIST_HEADERS);
  ensureSheetWithHeaders(ss, 'Intents', INTENT_HEADERS);
  const savingsSheet = ensureSheetWithHeaders(ss, 'Savings', SAVINGS_HEADERS);
  ensureSheetWithHeaders(ss, 'Savings Ledger', SAVINGS_LEDGER_HEADERS);

  // Upsert default Settings keys if missing (never overwrites user values)
  const defaultSettingsRows = [
    ['CARD_LIMIT_INR', 25000],
    ['BANK_LIMIT_INR', 10000],
    ['MONTHLY_BUDGET_INR', 100000],
    ['SALARY_DAY', 25],
    ['ALLOWANCE_SOURCE', 'monthly_budget'],
    ['MICRO_SAVE_MODE', 'reward_low_spend'],
    ['MICRO_SAVE_MIN_INR', 10],
    ['MICRO_SAVE_MAX_INR', 50],
    ['HEADLINE_CPI_PCT', 5.0],
  ];
  const sHeaders = getHeaders(settingsSheet, Math.max(2, settingsSheet.getLastColumn()));
  defaultSettingsRows.forEach(function (pair) {
    const existing = findRowByColumn(settingsSheet, sHeaders, 'Key', pair[0], false);
    if (!existing) {
      settingsSheet.appendRow(pair);
    }
  });

  // Seed one default Savings pot if Savings tab is empty
  if (savingsSheet.getLastRow() < 2) {
    const nowIso = new Date().toISOString();
    savingsSheet.appendRow([
      generateUuidId('sav'),
      'Emergency Fund',
      'emergency',
      100000,
      0,
      'TRUE',
      'active',
      'Core safety net & daily micro-savings vault',
      nowIso,
      nowIso,
    ]);
  }

  // 2. Backfill immutable `ID` on every Categories row (e.g. cat-food, cat-uncategorized)
  const catNameToId = backfillCategoryIds(catSheet);

  // 3. Backfill `Category ID` foreign key on Transactions & Subscriptions rows
  backfillCategoryForeignKey(txnSheet, catNameToId);
  backfillCategoryForeignKey(subSheet, catNameToId);

  bumpCacheVersion();
  Logger.log('Penne Sheet schema & Category ID foreign-key backfill completed.');
}

function backfillCategoryIds(catSheet) {
  const nameToId = {};
  const lastRow = catSheet.getLastRow();
  if (lastRow < 2) return nameToId;

  const lastCol = catSheet.getLastColumn();
  const headers = getHeaders(catSheet, lastCol);
  const nameIdx = headers.indexOf('Category');
  const idIdx = headers.indexOf('ID');
  if (nameIdx < 0 || idIdx < 0) return nameToId;

  const range = catSheet.getRange(2, 1, lastRow - 1, lastCol);
  const values = range.getValues();
  let modified = false;

  for (let i = 0; i < values.length; i++) {
    const rawName = String(values[i][nameIdx] || '').trim();
    if (!rawName) continue;
    const isUncat = rawName.toUpperCase() === 'UNCATEGORIZED';
    let id = String(values[i][idIdx] || '').trim();
    if (!id) {
      id = isUncat ? 'cat-sys-uncategorized' : generateUuidId('cat');
      values[i][idIdx] = id;
      modified = true;
    }
    nameToId[rawName.toUpperCase()] = id;
    nameToId[slugify(rawName).toUpperCase()] = id;
  }

  if (modified) {
    range.setValues(values);
  }
  return nameToId;
}

function backfillCategoryForeignKey(sheet, catNameToId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const lastCol = sheet.getLastColumn();
  const headers = getHeaders(sheet, lastCol);
  const catIdx = headers.indexOf('Category');
  const catIdIdx = headers.indexOf('Category ID');
  if (catIdx < 0 || catIdIdx < 0) return;

  const range = sheet.getRange(2, 1, lastRow - 1, lastCol);
  const values = range.getValues();
  const fallbackUncatId = catNameToId['UNCATEGORIZED'] || 'cat-sys-uncategorized';
  let modified = false;

  for (let i = 0; i < values.length; i++) {
    const existingId = String(values[i][catIdIdx] || '').trim();
    if (existingId) continue;

    const rawCat = String(values[i][catIdx] || 'UNCATEGORIZED').trim() || 'UNCATEGORIZED';
    const upper = rawCat.toUpperCase();
    const matchedId = catNameToId[upper] || catNameToId[slugify(rawCat).toUpperCase()] || fallbackUncatId;
    values[i][catIdIdx] = matchedId;
    modified = true;
  }

  if (modified) {
    range.setValues(values);
  }
}

function ensureSheetWithHeaders(ss, sheetName, requiredHeaders) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.getRange(1, 1, 1, requiredHeaders.length).setValues([requiredHeaders]);
    sheet.setFrozenRows(1);
    return sheet;
  }

  const lastCol = Math.max(1, sheet.getLastColumn());
  const existingHeaders = sheet
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map(function (h) {
      return String(h || '').trim();
    });

  if (existingHeaders.every(function (h) { return h === ''; })) {
    sheet.getRange(1, 1, 1, requiredHeaders.length).setValues([requiredHeaders]);
    sheet.setFrozenRows(1);
    return sheet;
  }

  let nextCol = existingHeaders.length;
  while (nextCol > 0 && existingHeaders[nextCol - 1] === '') {
    nextCol--;
  }

  requiredHeaders.forEach(function (header) {
    if (existingHeaders.indexOf(header) === -1) {
      nextCol++;
      sheet.getRange(1, nextCol).setValue(header);
      existingHeaders.push(header);
    }
  });

  return sheet;
}

// ============================================================================
// HTTP GET (CACHED READS + CURSOR PAGINATION)
// ============================================================================

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (!isAuthorized(params.key)) {
      return jsonResponse({ error: 'Unauthorized' });
    }

    const action = params.action || 'bootstrap';
    const forceRefresh = params.refresh === '1' || params.refresh === 'true';
    const limit = Math.min(200, Math.max(1, Number(params.limit) || 40));
    const cursor = params.cursor ? Number(params.cursor) : null;

    const cache = CacheService.getScriptCache();
    const cacheVer = getCacheVersion();
    const cacheKey =
      'penne_v' +
      cacheVer +
      '_' +
      action +
      '_' +
      limit +
      '_' +
      (cursor || 'head') +
      '_' +
      (params.year || '') +
      '_' +
      (params.month || '');

    if (!forceRefresh) {
      const cached = cache.get(cacheKey);
      if (cached) {
        return ContentService.createTextOutput(cached).setMimeType(ContentService.MimeType.JSON);
      }
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let result;

    if (action === 'transactions') {
      result = getTransactionsPage(ss, limit, cursor);
    } else if (action === 'month') {
      const year = Number(params.year) || new Date().getFullYear();
      const month = Number(params.month) || new Date().getMonth() + 1;
      result = getMonthTransactions(ss, year, month);
    } else if (action === 'inflation') {
      const settings = readSettingsMap(ss);
      result = computePersonalInflation(ss, settings);
    } else {
      result = getBootstrapData(ss, limit);
    }

    const json = JSON.stringify(result);
    if (json.length < 95000) {
      const ttl = action === 'inflation' ? INFLATION_CACHE_TTL_SECONDS : CACHE_TTL_SECONDS;
      cache.put(cacheKey, json, ttl);
    }
    return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return jsonResponse({ error: err.message });
  }
}

// ============================================================================
// HTTP POST (LOCKED WRITES + AUTOMATIC CACHE INVALIDATION)
// ============================================================================

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(rawBody);

    if (!isAuthorized(body.key)) {
      return jsonResponse({ error: 'Unauthorized' });
    }

    const action = String(body.action || '').trim();
    const payload = body.payload || {};
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    let result;
    switch (action) {
      // Transactions
      case 'create_txn':
        result = handleCreateTxn(ss, payload);
        break;
      case 'update_txn':
        result = handleUpdateTxn(ss, payload);
        break;
      case 'delete_txn':
        result = handleDeleteTxn(ss, payload);
        break;

      // Categories / Envelopes / Groups (linked via immutable Category ID)
      case 'create_category':
        result = handleCreateCategory(ss, payload);
        break;
      case 'update_category':
        result = handleUpdateCategory(ss, payload);
        break;
      case 'delete_category':
        result = handleDeleteCategory(ss, payload);
        break;
      case 'rename_group':
        result = handleRenameGroup(ss, payload);
        break;
      case 'delete_group':
        result = handleDeleteGroup(ss, payload);
        break;

      // Subscriptions
      case 'create_subscription':
        result = handleCreateSubscription(ss, payload);
        break;
      case 'update_subscription':
        result = handleUpdateSubscription(ss, payload);
        break;
      case 'delete_subscription':
        result = handleDeleteSubscription(ss, payload);
        break;
      case 'renew_subscription':
        result = handleRenewSubscription(ss, payload);
        break;

      // Wishlist
      case 'create_wishlist':
        result = handleCreateWishlist(ss, payload);
        break;
      case 'update_wishlist':
        result = handleUpdateWishlist(ss, payload);
        break;
      case 'delete_wishlist':
        result = handleDeleteWishlist(ss, payload);
        break;
      case 'allocate_wishlist':
        result = handleAllocateWishlist(ss, payload);
        break;
      case 'distribute_surplus':
        result = handleDistributeSurplus(ss, payload);
        break;

      // Settings
      case 'update_settings':
        result = handleUpdateSettings(ss, payload);
        break;

      // Shortcut Intents (Bidirectional ±5m Matching)
      case 'create_intent':
        result = handleCreateIntent(ss, payload);
        break;

      // Savings Vaults & Daily Micro-Save
      case 'create_savings_pot':
        result = handleCreateSavingsPot(ss, payload);
        break;
      case 'update_savings_pot':
        result = handleUpdateSavingsPot(ss, payload);
        break;
      case 'delete_savings_pot':
        result = handleDeleteSavingsPot(ss, payload);
        break;
      case 'savings_transfer':
        result = handleSavingsTransfer(ss, payload);
        break;
      case 'claim_daily_save':
        result = handleClaimDailySave(ss, payload);
        break;

      default:
        return jsonResponse({ error: 'Unknown action: ' + action });
    }

    bumpCacheVersion();
    return jsonResponse({ ok: true, data: result });
  } catch (err) {
    return jsonResponse({ error: err.message });
  } finally {
    try {
      lock.releaseLock();
    } catch (_e) {
      // ignore
    }
  }
}

// ============================================================================
// READ HELPERS
// ============================================================================

function buildCategoryLookup(ss) {
  const byId = {};
  const byName = {};
  const catSheet = ss.getSheetByName('Categories');
  if (!catSheet || catSheet.getLastRow() < 2) return { byId: byId, byName: byName };

  const rows = sheetToObjects(catSheet);
  rows.forEach(function (r) {
    const name = String(r.Category || '').trim();
    if (!name) return;
    const id = String(r.ID || '').trim() || 'cat-' + slugify(name);
    byId[id] = name;
    byName[name.toUpperCase()] = id;
    byName[slugify(name).toUpperCase()] = id;
  });
  return { byId: byId, byName: byName };
}

function getBootstrapData(ss, limit) {
  const catSheet = ss.getSheetByName('Categories');
  const subSheet = ss.getSheetByName('Subscriptions');
  const wishSheet = ss.getSheetByName('Wishlist');
  const savingsSheet = ss.getSheetByName('Savings');
  const savingsLedgerSheet = ss.getSheetByName('Savings Ledger');

  const categories = catSheet ? sheetToObjects(catSheet) : [];
  const subscriptions = subSheet ? sheetToObjects(subSheet) : [];
  const wishlist = wishSheet ? sheetToObjects(wishSheet) : [];
  const savingsPots = savingsSheet ? sheetToObjects(savingsSheet) : [];
  const savingsLedger = savingsLedgerSheet ? sheetToObjects(savingsLedgerSheet) : [];
  const settings = readSettingsMap(ss);
  const page = getTransactionsPage(ss, limit, null);
  const summaryStats = computeMonthWindowStats(ss);

  const savingsSummary = computeSavingsSummary(savingsPots, savingsLedger);
  const dailyAllowance = computeDailyAllowance(categories, subscriptions, settings, summaryStats, savingsSummary);
  const dailyMicroSave = computeDailyMicroSave(dailyAllowance, summaryStats, settings, savingsLedger, savingsSummary);

  // Include locked savings in summaryStats so DashboardSummary deducts it from available balance
  summaryStats.lockedSavingsCycle = savingsSummary.lockedThisCycleInr;

  return {
    spreadsheetName: ss.getName(),
    updatedAt: new Date().toISOString(),
    categories: categories,
    transactions: page.transactions,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
    totalCount: page.totalCount,
    summaryStats: summaryStats,
    settings: settings,
    subscriptions: subscriptions,
    wishlist: wishlist,
    dailyAllowance: dailyAllowance,
    dailyMicroSave: dailyMicroSave,
    savingsSummary: savingsSummary,
  };
}

function getTransactionsPage(ss, limit, cursorRow) {
  const sheet = ss.getSheetByName('Transactions');
  if (!sheet) return { transactions: [], nextCursor: null, hasMore: false, totalCount: 0 };

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2) return { transactions: [], nextCursor: null, hasMore: false, totalCount: 0 };

  const headers = getHeaders(sheet, lastCol);
  const endRow = cursorRow ? Math.min(lastRow, cursorRow - 1) : lastRow;
  if (endRow < 2) {
    return { transactions: [], nextCursor: null, hasMore: false, totalCount: lastRow - 1 };
  }

  const startRow = Math.max(2, endRow - limit + 1);
  const numRows = endRow - startRow + 1;
  const values = sheet.getRange(startRow, 1, numRows, lastCol).getValues();

  const rows = [];
  for (let i = values.length - 1; i >= 0; i--) {
    const row = values[i];
    if (isRowEmpty(row)) continue;
    const obj = { _row: startRow + i };
    headers.forEach(function (h, idx) {
      if (h) obj[h] = row[idx];
    });
    rows.push(obj);
  }

  return {
    transactions: rows,
    nextCursor: startRow > 2 ? startRow : null,
    hasMore: startRow > 2,
    totalCount: lastRow - 1,
  };
}

function computeMonthWindowStats(ss) {
  const sheet = ss.getSheetByName('Transactions');
  if (!sheet || sheet.getLastRow() < 2) {
    return { prevIncome: 0, currIncome: 0, cardSpent: 0, bankSpent: 0, spentByCategory: {}, spentByCategoryId: {} };
  }

  const lookup = buildCategoryLookup(ss);
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  const headers = getHeaders(sheet, lastCol);
  const dateIdx = headers.indexOf('Date & Time');
  const amtIdx = headers.indexOf('Amount (INR)');
  const typeIdx = headers.indexOf('Type');
  const accIdx = headers.indexOf('Account Type');
  const catIdx = headers.indexOf('Category');
  const catIdIdx = headers.indexOf('Category ID');

  const now = new Date();
  const todayIst = toIstDateKey(now);
  const yesterdayIst = toIstDateKey(new Date(now.getTime() - 86400000));
  const sevenDaysAgoIst = toIstDateKey(new Date(now.getTime() - 6 * 86400000));
  const currMonthPrefix = todayIst.slice(0, 7); // YYYY-MM
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthPrefix = toIstDateKey(prevMonthDate).slice(0, 7);

  const startRow = Math.max(2, lastRow - 499);
  const values = sheet.getRange(startRow, 1, lastRow - startRow + 1, lastCol).getValues();

  let prevIncome = 0;
  let currIncome = 0;
  let cardSpent = 0;
  let bankSpent = 0;
  let spentToday = 0;
  let spentYesterday = 0;
  let spentBeforeToday = 0;
  let spentLast7d = 0;
  const spentByCategory = {};
  const spentByCategoryId = {};
  const transferCatId = lookup.byName['TRANSFER'] || '';

  for (let i = 0; i < values.length; i++) {
    const r = values[i];
    if (!r[dateIdx]) continue;
    const dObj = new Date(r[dateIdx]);
    if (isNaN(dObj.getTime())) continue;
    const ymd = toIstDateKey(dObj);
    const ym = ymd.slice(0, 7);
    if (ym !== currMonthPrefix && ym !== prevMonthPrefix && ymd < sevenDaysAgoIst) continue;

    const amt = Math.abs(Number(r[amtIdx]) || 0);
    const type = String(r[typeIdx] || '').trim().toUpperCase();
    const acc = String(r[accIdx] || '').trim().toUpperCase();
    const rawCat = catIdx >= 0 ? String(r[catIdx] || 'UNCATEGORIZED').trim() || 'UNCATEGORIZED' : '';
    const rawCatId = catIdIdx >= 0 ? String(r[catIdIdx] || '').trim() : '';
    const resolvedCatId =
      rawCatId ||
      (rawCat ? lookup.byName[rawCat.toUpperCase()] || lookup.byName[slugify(rawCat).toUpperCase()] : '') ||
      lookup.byName['UNCATEGORIZED'] ||
      'cat-sys-uncategorized';

    // Transfers (e.g. savings -> credit card) are excluded from both inflow and outflow
    if (
      type === 'TRANSFER' ||
      rawCat.toUpperCase() === 'TRANSFER' ||
      (transferCatId && resolvedCatId === transferCatId)
    ) {
      continue;
    }

    if (type === 'CREDIT') {
      if (ym === prevMonthPrefix) prevIncome += amt;
      else if (ym === currMonthPrefix) currIncome += amt;
    } else if (type === 'DEBIT') {
      if (ymd >= sevenDaysAgoIst && ymd <= todayIst) {
        spentLast7d += amt;
      }
      if (ymd === yesterdayIst) {
        spentYesterday += amt;
      }
      if (ym === currMonthPrefix) {
        if (acc === 'BANK_CARD') cardSpent += amt;
        else bankSpent += amt;
        if (ymd === todayIst) spentToday += amt;
        else if (ymd < todayIst) spentBeforeToday += amt;

        const catLabel = lookup.byId[resolvedCatId] || rawCat || 'UNCATEGORIZED';
        spentByCategory[catLabel.toUpperCase()] = (spentByCategory[catLabel.toUpperCase()] || 0) + amt;
        spentByCategoryId[resolvedCatId] = (spentByCategoryId[resolvedCatId] || 0) + amt;
      }
    }
  }

  return {
    prevIncome: prevIncome,
    currIncome: currIncome,
    cardSpent: cardSpent,
    bankSpent: bankSpent,
    spentToday: spentToday,
    spentYesterday: spentYesterday,
    spentBeforeToday: spentBeforeToday,
    spentLast7d: spentLast7d,
    todayIst: todayIst,
    yesterdayIst: yesterdayIst,
    spentByCategory: spentByCategory,
    spentByCategoryId: spentByCategoryId,
  };
}

function getMonthTransactions(ss, year, month) {
  const sheet = ss.getSheetByName('Transactions');
  if (!sheet || sheet.getLastRow() < 2) return { year: year, month: month, transactions: [] };

  const values = sheet.getDataRange().getValues();
  const headers = values[0].map(function (h) { return String(h || '').trim(); });
  const dateIdx = headers.indexOf('Date & Time');

  const startMs = new Date(year, month - 2, 1).getTime();
  const endMs = new Date(year, month, 1).getTime();

  const rows = [];
  for (let i = values.length - 1; i >= 1; i--) {
    const r = values[i];
    const d = r[dateIdx] ? new Date(r[dateIdx]).getTime() : 0;
    if (d >= startMs && d < endMs) {
      const obj = { _row: i + 1 };
      headers.forEach(function (h, idx) {
        if (h) obj[h] = r[idx];
      });
      rows.push(obj);
    }
  }
  return { year: year, month: month, transactions: rows };
}

function readSettingsMap(ss) {
  const defaults = {
    CARD_LIMIT_INR: 25000,
    BANK_LIMIT_INR: 10000,
    MONTHLY_BUDGET_INR: 100000,
    SALARY_DAY: 25,
    ALLOWANCE_SOURCE: 'monthly_budget',
    MICRO_SAVE_MODE: 'reward_low_spend',
    MICRO_SAVE_MIN_INR: 10,
    MICRO_SAVE_MAX_INR: 50,
    HEADLINE_CPI_PCT: 5.0,
  };
  const sheet = ss.getSheetByName('Settings');
  if (!sheet || sheet.getLastRow() < 2) return defaults;

  const rows = sheetToObjects(sheet);
  rows.forEach(function (r) {
    const k = String(r.Key || '').trim();
    if (k) {
      const num = Number(r.Value);
      defaults[k] = isNaN(num) || r.Value === '' ? r.Value : num;
    }
  });
  return defaults;
}

// ============================================================================
// WRITE HANDLERS — TRANSACTIONS
// ============================================================================

function handleCreateTxn(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Transactions', TXN_HEADERS_REQUIRED);
  const headers = getHeaders(sheet, sheet.getLastColumn());
  const lookup = buildCategoryLookup(ss);

  const id = p.id || generateId('txn');
  const uncatId = lookup.byName['UNCATEGORIZED'] || 'cat-sys-uncategorized';
  const catId = p.category_id || lookup.byName[String(p.category || 'UNCATEGORIZED').toUpperCase()] || uncatId;
  const catLabel = lookup.byId[catId] || String(p.category || 'UNCATEGORIZED');

  const record = {
    'Date & Time': p.created_at || new Date().toISOString(),
    'Amount (INR)': Number(p.amount_inr) || 0,
    Type: String(p.txn_type || 'DEBIT').toUpperCase(),
    'Account Type': String(p.payment_method || 'BANK_ACCOUNT').toUpperCase(),
    Category: catLabel,
    'Merchant / Sender': p.description ? String(p.description).trim() : 'N/A',
    ID: id,
    'Wishlist Item ID': p.wishlist_item_id || '',
    'Category ID': catId,
  };

  const rowValues = headers.map(function (h) {
    return record[h] !== undefined ? record[h] : '';
  });
  sheet.appendRow(rowValues);
  record._row = sheet.getLastRow();

  // If created as an uncategorized debit, check if a pending intent already arrived within ±5 min
  if (record.Type === 'DEBIT' && (!catId || catId === uncatId)) {
    const matched = matchPendingIntentForTxnRow(ss, sheet, headers, record._row, record['Date & Time'], record.ID);
    if (matched) {
      record['Category ID'] = matched.category_id;
      record.Category = matched.category;
    }
  }

  return record;
}

function handleUpdateTxn(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Transactions', TXN_HEADERS_REQUIRED);
  const lastCol = sheet.getLastColumn();
  const headers = getHeaders(sheet, lastCol);
  const rowNum = findTxnRow(sheet, headers, p.id);
  if (!rowNum) throw new Error('Transaction not found: ' + p.id);

  const lookup = buildCategoryLookup(ss);
  const currentValues = sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0];
  const currentObj = rowToObject(headers, currentValues);

  const idVal = currentObj.ID || (String(p.id || '').indexOf('sheet-row-') === 0 ? generateId('txn') : p.id);
  const uncatId = lookup.byName['UNCATEGORIZED'] || 'cat-sys-uncategorized';
  const nextCatId =
    p.category_id !== undefined
      ? p.category_id
      : currentObj['Category ID'] || lookup.byName[String(currentObj.Category || 'UNCATEGORIZED').toUpperCase()] || uncatId;
  const nextCatLabel =
    p.category_id !== undefined
      ? lookup.byId[nextCatId] || String(p.category || currentObj.Category || 'UNCATEGORIZED')
      : p.category !== undefined
      ? String(p.category)
      : currentObj.Category;

  const updates = {
    'Date & Time': p.created_at !== undefined ? p.created_at : currentObj['Date & Time'],
    'Amount (INR)': p.amount_inr !== undefined ? Number(p.amount_inr) : currentObj['Amount (INR)'],
    Type: p.txn_type !== undefined ? String(p.txn_type).toUpperCase() : currentObj.Type,
    'Account Type':
      p.payment_method !== undefined ? String(p.payment_method).toUpperCase() : currentObj['Account Type'],
    Category: nextCatLabel,
    'Merchant / Sender':
      p.description !== undefined
        ? p.description
          ? String(p.description).trim()
          : 'N/A'
        : currentObj['Merchant / Sender'],
    ID: idVal,
    'Wishlist Item ID':
      p.wishlist_item_id !== undefined ? p.wishlist_item_id || '' : currentObj['Wishlist Item ID'] || '',
    'Category ID': nextCatId,
  };

  const nextValues = headers.map(function (h, idx) {
    return updates[h] !== undefined ? updates[h] : currentValues[idx];
  });
  sheet.getRange(rowNum, 1, 1, lastCol).setValues([nextValues]);
  updates._row = rowNum;
  return updates;
}

function handleDeleteTxn(ss, p) {
  const sheet = ss.getSheetByName('Transactions');
  if (!sheet) throw new Error('Transactions sheet not found');
  const headers = getHeaders(sheet, sheet.getLastColumn());
  const rowNum = findTxnRow(sheet, headers, p.id);
  if (!rowNum) throw new Error('Transaction not found: ' + p.id);
  sheet.deleteRow(rowNum);
  return { deleted: true, id: p.id };
}

function findTxnRow(sheet, headers, id) {
  if (!id) return null;
  const strId = String(id).trim();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  const idIdx = headers.indexOf('ID');
  if (idIdx >= 0) {
    const idCol = sheet.getRange(2, idIdx + 1, lastRow - 1, 1).getValues();
    for (let i = idCol.length - 1; i >= 0; i--) {
      if (String(idCol[i][0] || '').trim() === strId) {
        return i + 2;
      }
    }
  }

  if (strId.indexOf('sheet-row-') === 0) {
    const rowNum = Number(strId.replace('sheet-row-', ''));
    if (isFinite(rowNum) && rowNum >= 2 && rowNum <= lastRow) {
      return rowNum;
    }
  }
  return null;
}

// ============================================================================
// WRITE HANDLERS — CATEGORIES / BUDGETS / GROUPS (IMMUTABLE ID)
// ============================================================================

function handleCreateCategory(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Categories', CAT_HEADERS_REQUIRED);
  const headers = getHeaders(sheet, sheet.getLastColumn());

  const displayName = String(p.name || p.category || '').trim();
  if (!displayName) throw new Error('Category name is required');

  const id = p.id || generateUuidId('cat');
    const record = {
      Category: displayName,
      Description: p.description || '',
      Group: p.group || '',
      'Monthly Limit (INR)': Number(p.monthly_limit_inr) || 0,
      Cadence: p.cadence || 'monthly',
      ID: id,
    };

  sheet.appendRow(headers.map(function (h) { return record[h] !== undefined ? record[h] : ''; }));
  return record;
}

function handleUpdateCategory(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Categories', CAT_HEADERS_REQUIRED);
  const lastCol = sheet.getLastColumn();
  const headers = getHeaders(sheet, lastCol);

  // Match by immutable ID first; fall back to Category name for legacy rows
  let rowNum = p.id ? findRowByColumn(sheet, headers, 'ID', p.id, false) : null;
  if (!rowNum && (p.original_category || p.category || p.name)) {
    rowNum = findRowByColumn(sheet, headers, 'Category', p.original_category || p.category || p.name, true);
  }
  if (!rowNum) {
    return handleCreateCategory(ss, p);
  }

  const currentValues = sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0];
  const currentObj = rowToObject(headers, currentValues);
  const stableId = String(currentObj.ID || p.id || generateUuidId('cat')).trim();

  const updates = {
    Category: p.name !== undefined ? String(p.name).trim() : (p.category !== undefined ? String(p.category).trim() : currentObj.Category),
    Description: p.description !== undefined ? p.description : currentObj.Description || '',
    Group: p.group !== undefined ? p.group : currentObj.Group || '',
    'Monthly Limit (INR)':
      p.monthly_limit_inr !== undefined
        ? Number(p.monthly_limit_inr) || 0
        : Number(currentObj['Monthly Limit (INR)']) || 0,
    Cadence: p.cadence !== undefined ? p.cadence : currentObj.Cadence || 'monthly',
    ID: stableId,
  };

  const nextValues = headers.map(function (h, idx) {
    return updates[h] !== undefined ? updates[h] : currentValues[idx];
  });
  sheet.getRange(rowNum, 1, 1, lastCol).setValues([nextValues]);
  return updates;
}

function handleDeleteCategory(ss, p) {
  const sheet = ss.getSheetByName('Categories');
  if (!sheet) throw new Error('Categories sheet not found');
  const headers = getHeaders(sheet, sheet.getLastColumn());

  if (p.id === 'cat-sys-uncategorized' || String(p.category || '').toUpperCase() === 'UNCATEGORIZED') {
    throw new Error('Cannot delete system category Uncategorized');
  }

  let rowNum = p.id ? findRowByColumn(sheet, headers, 'ID', p.id, false) : null;
  if (!rowNum && (p.category || p.name)) {
    rowNum = findRowByColumn(sheet, headers, 'Category', p.category || p.name, true);
  }
  if (!rowNum) throw new Error('Category not found: ' + (p.id || p.category));
  sheet.deleteRow(rowNum);
  return { deleted: true, id: p.id };
}

function handleRenameGroup(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Categories', CAT_HEADERS_REQUIRED);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { renamed: 0 };
  const headers = getHeaders(sheet, sheet.getLastColumn());
  const grpIdx = headers.indexOf('Group');
  if (grpIdx < 0) return { renamed: 0 };

  const oldName = String(p.old_name || '').trim().toLowerCase();
  const newName = String(p.new_name || '').trim();
  if (!newName) throw new Error('New group name is required');

  const range = sheet.getRange(2, grpIdx + 1, lastRow - 1, 1);
  const vals = range.getValues();
  let count = 0;
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0] || '').trim().toLowerCase() === oldName) {
      vals[i][0] = newName;
      count++;
    }
  }
  range.setValues(vals);
  return { renamed: count, new_name: newName };
}

function handleDeleteGroup(ss, p) {
  return handleRenameGroup(ss, { old_name: p.name, new_name: '' });
}

// ============================================================================
// WRITE HANDLERS — SUBSCRIPTIONS
// ============================================================================

function handleCreateSubscription(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Subscriptions', SUBSCRIPTION_HEADERS);
  const headers = getHeaders(sheet, sheet.getLastColumn());
  const lookup = buildCategoryLookup(ss);
  const nowIso = new Date().toISOString();

  const catId = p.category_id || 'cat-uncategorized';
  const catLabel = lookup.byId[catId] || p.category || 'UNCATEGORIZED';

  const record = {
    ID: p.id || generateId('sub'),
    Name: String(p.name || 'Untitled Subscription').trim(),
    'Amount (INR)': Number(p.amount_inr) || 0,
    'Billing Cycle': p.billing_cycle || 'monthly',
    'Next Billing Date': p.next_billing_date || nowIso.split('T')[0],
    'Account Type': String(p.payment_method || 'BANK_CARD').toUpperCase(),
    Category: catLabel,
    Status: p.status || 'active',
    'Auto Renew': p.auto_renew !== false ? 'TRUE' : 'FALSE',
    'Merchant Pattern': p.merchant_pattern || '',
    Notes: p.notes || '',
    'Created At': nowIso,
    'Updated At': nowIso,
    'Category ID': catId,
  };

  sheet.appendRow(headers.map(function (h) { return record[h] !== undefined ? record[h] : ''; }));
  return record;
}

function handleUpdateSubscription(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Subscriptions', SUBSCRIPTION_HEADERS);
  const lastCol = sheet.getLastColumn();
  const headers = getHeaders(sheet, lastCol);
  const rowNum = findRowByColumn(sheet, headers, 'ID', p.id, false);
  if (!rowNum) throw new Error('Subscription not found: ' + p.id);

  const lookup = buildCategoryLookup(ss);
  const currentValues = sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0];
  const cur = rowToObject(headers, currentValues);

  const nextCatId = p.category_id !== undefined ? p.category_id : cur['Category ID'] || 'cat-uncategorized';
  const nextCatLabel = p.category_id !== undefined ? lookup.byId[nextCatId] || cur.Category : cur.Category;

  const updates = {
    Name: p.name !== undefined ? String(p.name).trim() : cur.Name,
    'Amount (INR)': p.amount_inr !== undefined ? Number(p.amount_inr) : cur['Amount (INR)'],
    'Billing Cycle': p.billing_cycle !== undefined ? p.billing_cycle : cur['Billing Cycle'],
    'Next Billing Date': p.next_billing_date !== undefined ? p.next_billing_date : cur['Next Billing Date'],
    'Account Type':
      p.payment_method !== undefined ? String(p.payment_method).toUpperCase() : cur['Account Type'],
    Category: nextCatLabel,
    Status: p.status !== undefined ? p.status : cur.Status,
    'Auto Renew':
      p.auto_renew !== undefined ? (p.auto_renew ? 'TRUE' : 'FALSE') : cur['Auto Renew'],
    'Merchant Pattern': p.merchant_pattern !== undefined ? p.merchant_pattern : cur['Merchant Pattern'],
    Notes: p.notes !== undefined ? p.notes : cur.Notes,
    'Updated At': new Date().toISOString(),
    'Category ID': nextCatId,
  };

  const nextValues = headers.map(function (h, idx) {
    return updates[h] !== undefined ? updates[h] : currentValues[idx];
  });
  sheet.getRange(rowNum, 1, 1, lastCol).setValues([nextValues]);
  return rowToObject(headers, nextValues);
}

function handleDeleteSubscription(ss, p) {
  const sheet = ss.getSheetByName('Subscriptions');
  if (!sheet) throw new Error('Subscriptions sheet not found');
  const headers = getHeaders(sheet, sheet.getLastColumn());
  const rowNum = findRowByColumn(sheet, headers, 'ID', p.id, false);
  if (!rowNum) throw new Error('Subscription not found: ' + p.id);
  sheet.deleteRow(rowNum);
  return { deleted: true, id: p.id };
}

function handleRenewSubscription(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Subscriptions', SUBSCRIPTION_HEADERS);
  const lastCol = sheet.getLastColumn();
  const headers = getHeaders(sheet, lastCol);
  const rowNum = findRowByColumn(sheet, headers, 'ID', p.id, false);
  if (!rowNum) throw new Error('Subscription not found: ' + p.id);

  const cur = rowToObject(headers, sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0]);
  const nextDate = advanceBillingDate(cur['Next Billing Date'], cur['Billing Cycle']);

  handleUpdateSubscription(ss, { id: p.id, next_billing_date: nextDate });
  const txn = handleCreateTxn(ss, {
    amount_inr: Number(cur['Amount (INR)']) || 0,
    txn_type: 'DEBIT',
    payment_method: cur['Account Type'] || 'BANK_CARD',
    category_id: cur['Category ID'] || 'cat-uncategorized',
    category: cur.Category || 'UNCATEGORIZED',
    description: 'Subscription: ' + cur.Name,
  });

  return { next_billing_date: nextDate, transaction: txn };
}

function advanceBillingDate(dateStr, cycle) {
  const d = dateStr ? new Date(dateStr) : new Date();
  if (isNaN(d.getTime())) return new Date().toISOString().split('T')[0];
  const c = String(cycle || 'monthly').toLowerCase();
  if (c === 'yearly') d.setFullYear(d.getFullYear() + 1);
  else if (c === 'quarterly') d.setMonth(d.getMonth() + 3);
  else if (c === 'weekly') d.setDate(d.getDate() + 7);
  else d.setMonth(d.getMonth() + 1);
  return d.toISOString().split('T')[0];
}

// ============================================================================
// WRITE HANDLERS — WISHLIST
// ============================================================================

function handleCreateWishlist(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Wishlist', WISHLIST_HEADERS);
  const headers = getHeaders(sheet, sheet.getLastColumn());
  const nowIso = new Date().toISOString();

  const record = {
    ID: p.id || generateId('wish'),
    Title: String(p.title || 'Untitled Goal').trim(),
    'Target Amount (INR)': Number(p.target_amount_inr) || 0,
    'Saved Amount (INR)': Number(p.saved_amount_inr) || 0,
    Priority: Number(p.priority) || 3,
    Urgency: Number(p.urgency) || 3,
    Type: p.item_type || 'want',
    Status: p.status || 'active',
    'Target Date': p.target_date || '',
    Notes: p.notes || '',
    'Created At': nowIso,
    'Updated At': nowIso,
  };

  sheet.appendRow(headers.map(function (h) { return record[h] !== undefined ? record[h] : ''; }));
  return record;
}

function handleUpdateWishlist(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Wishlist', WISHLIST_HEADERS);
  const lastCol = sheet.getLastColumn();
  const headers = getHeaders(sheet, lastCol);
  const rowNum = findRowByColumn(sheet, headers, 'ID', p.id, false);
  if (!rowNum) throw new Error('Wishlist item not found: ' + p.id);

  const currentValues = sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0];
  const cur = rowToObject(headers, currentValues);

  const updates = {
    Title: p.title !== undefined ? String(p.title).trim() : cur.Title,
    'Target Amount (INR)':
      p.target_amount_inr !== undefined ? Number(p.target_amount_inr) : cur['Target Amount (INR)'],
    'Saved Amount (INR)':
      p.saved_amount_inr !== undefined ? Number(p.saved_amount_inr) : cur['Saved Amount (INR)'],
    Priority: p.priority !== undefined ? Number(p.priority) : cur.Priority,
    Urgency: p.urgency !== undefined ? Number(p.urgency) : cur.Urgency,
    Type: p.item_type !== undefined ? p.item_type : cur.Type,
    Status: p.status !== undefined ? p.status : cur.Status,
    'Target Date': p.target_date !== undefined ? p.target_date : cur['Target Date'],
    Notes: p.notes !== undefined ? p.notes : cur.Notes,
    'Updated At': new Date().toISOString(),
  };

  const nextValues = headers.map(function (h, idx) {
    return updates[h] !== undefined ? updates[h] : currentValues[idx];
  });
  sheet.getRange(rowNum, 1, 1, lastCol).setValues([nextValues]);
  return rowToObject(headers, nextValues);
}

function handleDeleteWishlist(ss, p) {
  const sheet = ss.getSheetByName('Wishlist');
  if (!sheet) throw new Error('Wishlist sheet not found');
  const headers = getHeaders(sheet, sheet.getLastColumn());
  const rowNum = findRowByColumn(sheet, headers, 'ID', p.id, false);
  if (!rowNum) throw new Error('Wishlist item not found: ' + p.id);
  sheet.deleteRow(rowNum);
  return { deleted: true, id: p.id };
}

function handleAllocateWishlist(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Wishlist', WISHLIST_HEADERS);
  const lastCol = sheet.getLastColumn();
  const headers = getHeaders(sheet, lastCol);
  const rowNum = findRowByColumn(sheet, headers, 'ID', p.item_id, false);
  if (!rowNum) throw new Error('Wishlist item not found: ' + p.item_id);

  const cur = rowToObject(headers, sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0]);
  const target = Number(cur['Target Amount (INR)']) || 0;
  const prevSaved = Number(cur['Saved Amount (INR)']) || 0;
  const needed = Math.max(0, target - prevSaved);
  const alloc = p.amount_inr && Number(p.amount_inr) > 0 ? Math.min(Number(p.amount_inr), needed) : needed;
  const newSaved = prevSaved + alloc;
  const isFulfilled = newSaved >= target && target > 0;

  handleUpdateWishlist(ss, {
    id: p.item_id,
    saved_amount_inr: newSaved,
    status: isFulfilled ? 'fulfilled' : cur.Status || 'active',
  });

  if (alloc > 0) {
    const lookup = buildCategoryLookup(ss);
    const otherId = lookup.byName['OTHER'] || lookup.byName['UNCATEGORIZED'] || 'cat-sys-uncategorized';
    handleCreateTxn(ss, {
      amount_inr: alloc,
      txn_type: 'DEBIT',
      payment_method: p.payment_method || 'BANK_ACCOUNT',
      category_id: otherId,
      category: lookup.byId[otherId] || 'OTHER',
      description: 'Wishlist: ' + cur.Title,
      wishlist_item_id: p.item_id,
    });
  }

  return {
    item_id: p.item_id,
    item_title: cur.Title,
    allocated_inr: alloc,
    previous_saved_inr: prevSaved,
    new_saved_inr: newSaved,
    target_amount_inr: target,
    is_fulfilled: isFulfilled,
    weight: (Number(cur.Priority) || 3) * (Number(cur.Urgency) || 3),
  };
}

function handleDistributeSurplus(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Wishlist', WISHLIST_HEADERS);
  const items = sheetToObjects(sheet);
  const settings = readSettingsMap(ss);
  const stats = computeMonthWindowStats(ss);
  const monthlyBudget = Number(settings.MONTHLY_BUDGET_INR) || 100000;
  const cycleExpenses = (stats.cardSpent || 0) + (stats.bankSpent || 0);
  let surplus = p.surplus_inr !== undefined ? Number(p.surplus_inr) : Math.max(0, monthlyBudget - cycleExpenses);

  const active = items.filter(function (i) {
    const rem = (Number(i['Target Amount (INR)']) || 0) - (Number(i['Saved Amount (INR)']) || 0);
    return String(i.Status || 'active') !== 'fulfilled' && rem > 0;
  });

  const totalWeight = active.reduce(function (acc, i) {
    return acc + (Number(i.Priority) || 3) * (Number(i.Urgency) || 3);
  }, 0);

  if (totalWeight <= 0 || surplus <= 0) return { allocations: [] };

  const allocations = [];
  active.forEach(function (item) {
    if (surplus <= 0) return;
    const target = Number(item['Target Amount (INR)']) || 0;
    const prev = Number(item['Saved Amount (INR)']) || 0;
    const rem = Math.max(0, target - prev);
    const weight = (Number(item.Priority) || 3) * (Number(item.Urgency) || 3);
    const share = Math.round((surplus * weight) / totalWeight);
    const alloc = Math.min(surplus, rem, share);
    if (alloc <= 0) return;

    surplus -= alloc;
    const next = prev + alloc;
    const fulfilled = next >= target;

    handleUpdateWishlist(ss, {
      id: item.ID,
      saved_amount_inr: next,
      status: fulfilled ? 'fulfilled' : item.Status || 'active',
    });

    allocations.push({
      item_id: item.ID,
      item_title: item.Title,
      allocated_inr: alloc,
      previous_saved_inr: prev,
      new_saved_inr: next,
      target_amount_inr: target,
      is_fulfilled: fulfilled,
      weight: weight,
    });
  });

  return { allocations: allocations };
}

// ============================================================================
// WRITE HANDLERS — SETTINGS
// ============================================================================

function handleUpdateSettings(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Settings', SETTINGS_HEADERS);
  const headers = getHeaders(sheet, sheet.getLastColumn());

  Object.keys(p).forEach(function (k) {
    const val = p[k];
    if (val === undefined) return;
    const rowNum = findRowByColumn(sheet, headers, 'Key', k, false);
    if (rowNum) {
      sheet.getRange(rowNum, 2).setValue(val);
    } else {
      sheet.appendRow([k, val]);
    }
  });

  return readSettingsMap(ss);
}

// ============================================================================
// BIDIRECTIONAL SHORTCUT INTENT MATCHING (±5 MINUTES)
// ============================================================================

/**
 * Run once from Apps Script editor to install the lightweight onChange trigger
 * (and remove any old 24/7 1-minute timer). The 1-minute poll trigger is now
 * created dynamically ONLY while a pending intent exists, then self-deletes.
 */
function installIntentTrigger() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheetWithHeaders(ss, 'Intents', INTENT_HEADERS);

  // Remove any existing reconcilePendingIntents triggers (including legacy 24/7 clock trigger)
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'reconcilePendingIntents') {
      ScriptApp.deleteTrigger(t);
    }
  });

  // Only keep the lightweight onChange trigger (0 idle runtime)
  ScriptApp.newTrigger('reconcilePendingIntents').forSpreadsheet(ss).onChange().create();
  PropertiesService.getScriptProperties().setProperty('HAS_PENDING_INTENT', '0');

  Logger.log('Installed lightweight onChange trigger (on-demand self-deleting 1m timer enabled).');
}

function ensurePendingPollTrigger() {
  PropertiesService.getScriptProperties().setProperty('HAS_PENDING_INTENT', '1');
  const existing = ScriptApp.getProjectTriggers().some(function (t) {
    return (
      t.getHandlerFunction() === 'reconcilePendingIntents' &&
      t.getEventType() === ScriptApp.EventType.CLOCK
    );
  });
  if (!existing) {
    ScriptApp.newTrigger('reconcilePendingIntents').timeBased().everyMinutes(1).create();
  }
}

function removePendingPollTriggers() {
  PropertiesService.getScriptProperties().setProperty('HAS_PENDING_INTENT', '0');
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (
      t.getHandlerFunction() === 'reconcilePendingIntents' &&
      t.getEventType() === ScriptApp.EventType.CLOCK
    ) {
      ScriptApp.deleteTrigger(t);
    }
  });
}

/**
 * Direction 1 (Txn first -> Intent later) + Pending creation for Direction 2.
 */
function handleCreateIntent(ss, p) {
  const intentSheet = ensureSheetWithHeaders(ss, 'Intents', INTENT_HEADERS);
  const intentHeaders = getHeaders(intentSheet, intentSheet.getLastColumn());
  const lookup = buildCategoryLookup(ss);
  const uncatId = lookup.byName['UNCATEGORIZED'] || 'cat-sys-uncategorized';

  const rawName = String(p.name || p.category || '').trim();
  const resolvedCatId =
    (p.category_id && lookup.byId[p.category_id] ? String(p.category_id).trim() : '') ||
    (rawName ? lookup.byName[rawName.toUpperCase()] || lookup.byName[slugify(rawName).toUpperCase()] : '') ||
    '';

  if (!resolvedCatId || resolvedCatId === uncatId) {
    throw new Error('Unknown category for intent: ' + (rawName || p.category_id || 'empty'));
  }

  const resolvedCatName = lookup.byId[resolvedCatId] || rawName;
  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const intentId = generateUuidId('int');

  // Direction 1: Scan last 15 Transactions for an uncategorized DEBIT within ±5 minutes
  let matchedTxn = null;
  const txnSheet = ss.getSheetByName('Transactions');
  if (txnSheet && txnSheet.getLastRow() >= 2) {
    const lastRow = txnSheet.getLastRow();
    const lastCol = txnSheet.getLastColumn();
    const txnHeaders = getHeaders(txnSheet, lastCol);
    const startRow = Math.max(2, lastRow - 14);
    const values = txnSheet.getRange(startRow, 1, lastRow - startRow + 1, lastCol).getValues();

    const dateIdx = txnHeaders.indexOf('Date & Time');
    const amtIdx = txnHeaders.indexOf('Amount (INR)');
    const typeIdx = txnHeaders.indexOf('Type');
    const idIdx = txnHeaders.indexOf('ID');
    const catIdx = txnHeaders.indexOf('Category');
    const catIdIdx = txnHeaders.indexOf('Category ID');

    let bestRowOffset = -1;
    let bestDiff = INTENT_WINDOW_MS + 1;

    for (let i = values.length - 1; i >= 0; i--) {
      const r = values[i];
      if (isRowEmpty(r)) continue;
      const tType = String(r[typeIdx] || '').trim().toUpperCase();
      if (tType !== 'DEBIT') continue;

      const existingCatId = catIdIdx >= 0 ? String(r[catIdIdx] || '').trim() : '';
      const existingCat = catIdx >= 0 ? String(r[catIdx] || '').trim().toUpperCase() : '';
      const isUncategorized =
        (!existingCatId || existingCatId === uncatId) &&
        (!existingCat || existingCat === 'UNCATEGORIZED');
      if (!isUncategorized) continue;

      const tMs = r[dateIdx] ? new Date(r[dateIdx]).getTime() : 0;
      if (!tMs) continue;

      const diff = Math.abs(nowMs - tMs);
      if (diff <= INTENT_WINDOW_MS && diff < bestDiff) {
        bestDiff = diff;
        bestRowOffset = i;
      }
    }

    if (bestRowOffset >= 0) {
      const targetRowNum = startRow + bestRowOffset;
      const targetRow = values[bestRowOffset];
      if (catIdIdx >= 0) {
        txnSheet.getRange(targetRowNum, catIdIdx + 1).setValue(resolvedCatId);
      }
      if (catIdx >= 0) {
        txnSheet.getRange(targetRowNum, catIdx + 1).setValue(resolvedCatName);
      }
      matchedTxn = {
        txn_id: (idIdx >= 0 && targetRow[idIdx]) ? String(targetRow[idIdx]) : 'sheet-row-' + targetRowNum,
        amount_inr: Number(targetRow[amtIdx]) || 0,
        row: targetRowNum,
      };
    }
  }

  const record = {
    ID: intentId,
    'Created At': nowIso,
    'Category ID': resolvedCatId,
    Category: resolvedCatName,
    Latitude: Number(p.latitude) || 0,
    Longitude: Number(p.longitude) || 0,
    Status: matchedTxn ? 'matched' : 'pending',
    'Matched Txn ID': matchedTxn ? matchedTxn.txn_id : '',
  };

  intentSheet.appendRow(intentHeaders.map(function (h) { return record[h] !== undefined ? record[h] : ''; }));

  // Spin up on-demand 1-minute poll trigger ONLY when intent is pending (auto-deletes after <=5m)
  if (!matchedTxn) {
    ensurePendingPollTrigger();
  }

  return {
    id: intentId,
    status: record.Status,
    category_id: resolvedCatId,
    category: resolvedCatName,
    matched_txn_id: record['Matched Txn ID'] || null,
    matched_amount_inr: matchedTxn ? matchedTxn.amount_inr : null,
    message: matchedTxn
      ? 'Matched ₹' + Math.round(matchedTxn.amount_inr) + ' to ' + resolvedCatName
      : 'Saved ' + resolvedCatName + ' intent (waiting up to 5m for txn)',
  };
}

/**
 * Helper called when a new uncategorized debit is created via doPost.
 */
function matchPendingIntentForTxnRow(ss, txnSheet, txnHeaders, txnRowNum, txnDateStr, txnId) {
  const intentSheet = ss.getSheetByName('Intents');
  if (!intentSheet || intentSheet.getLastRow() < 2) return null;

  const txnMs = txnDateStr ? new Date(txnDateStr).getTime() : Date.now();
  const lastRow = intentSheet.getLastRow();
  const lastCol = intentSheet.getLastColumn();
  const iHeaders = getHeaders(intentSheet, lastCol);
  const startRow = Math.max(2, lastRow - 19);
  const rows = intentSheet.getRange(startRow, 1, lastRow - startRow + 1, lastCol).getValues();

  const createdIdx = iHeaders.indexOf('Created At');
  const catIdIdx = iHeaders.indexOf('Category ID');
  const catIdx = iHeaders.indexOf('Category');
  const statusIdx = iHeaders.indexOf('Status');
  const matchedIdx = iHeaders.indexOf('Matched Txn ID');

  let bestIdx = -1;
  let bestDiff = INTENT_WINDOW_MS + 1;

  for (let i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][statusIdx] || '').trim().toLowerCase() !== 'pending') continue;
    const iMs = rows[i][createdIdx] ? new Date(rows[i][createdIdx]).getTime() : 0;
    if (!iMs) continue;
    const diff = Math.abs(txnMs - iMs);
    if (diff <= INTENT_WINDOW_MS && diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }

  if (bestIdx < 0) return null;

  const intentRowNum = startRow + bestIdx;
  const catId = String(rows[bestIdx][catIdIdx] || '').trim();
  const catName = String(rows[bestIdx][catIdx] || '').trim();

  const tCatIdIdx = txnHeaders.indexOf('Category ID');
  const tCatIdx = txnHeaders.indexOf('Category');
  if (tCatIdIdx >= 0) txnSheet.getRange(txnRowNum, tCatIdIdx + 1).setValue(catId);
  if (tCatIdx >= 0) txnSheet.getRange(txnRowNum, tCatIdx + 1).setValue(catName);

  intentSheet.getRange(intentRowNum, statusIdx + 1).setValue('matched');
  if (matchedIdx >= 0) intentSheet.getRange(intentRowNum, matchedIdx + 1).setValue(txnId || 'sheet-row-' + txnRowNum);

  return { category_id: catId, category: catName };
}

/**
 * Direction 2 Trigger Handler: reconciles any pending intents against newly arrived
 * uncategorized DEBIT transactions within ±5 minutes, and expires stale intents.
 */
function reconcilePendingIntents() {
  // Ultra-fast exit (~2ms, zero spreadsheet reads) when no pending intents exist
  if (PropertiesService.getScriptProperties().getProperty('HAS_PENDING_INTENT') !== '1') {
    removePendingPollTriggers();
    return;
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const intentSheet = ss.getSheetByName('Intents');
    if (!intentSheet || intentSheet.getLastRow() < 2) {
      removePendingPollTriggers();
      return;
    }

    const iLastRow = intentSheet.getLastRow();
    const iLastCol = intentSheet.getLastColumn();
    const iHeaders = getHeaders(intentSheet, iLastCol);
    const iStartRow = Math.max(2, iLastRow - 19);
    const intentRows = intentSheet.getRange(iStartRow, 1, iLastRow - iStartRow + 1, iLastCol).getValues();

    const iCreatedIdx = iHeaders.indexOf('Created At');
    const iCatIdIdx = iHeaders.indexOf('Category ID');
    const iCatIdx = iHeaders.indexOf('Category');
    const iStatusIdx = iHeaders.indexOf('Status');
    const iMatchedIdx = iHeaders.indexOf('Matched Txn ID');

    const pendingIndices = [];
    for (let i = 0; i < intentRows.length; i++) {
      if (String(intentRows[i][iStatusIdx] || '').trim().toLowerCase() === 'pending') {
        pendingIndices.push(i);
      }
    }
    if (pendingIndices.length === 0) {
      removePendingPollTriggers();
      return;
    }

    const txnSheet = ss.getSheetByName('Transactions');
    if (!txnSheet || txnSheet.getLastRow() < 2) return;

    const lookup = buildCategoryLookup(ss);
    const uncatId = lookup.byName['UNCATEGORIZED'] || 'cat-sys-uncategorized';

    const tLastRow = txnSheet.getLastRow();
    const tLastCol = txnSheet.getLastColumn();
    const tHeaders = getHeaders(txnSheet, tLastCol);
    const tStartRow = Math.max(2, tLastRow - 14);
    const txnRows = txnSheet.getRange(tStartRow, 1, tLastRow - tStartRow + 1, tLastCol).getValues();

    const tDateIdx = tHeaders.indexOf('Date & Time');
    const tTypeIdx = tHeaders.indexOf('Type');
    const tIdIdx = tHeaders.indexOf('ID');
    const tCatIdx = tHeaders.indexOf('Category');
    const tCatIdIdx = tHeaders.indexOf('Category ID');

    const nowMs = Date.now();
    const claimedTxnIndices = {};
    let changed = false;
    let remainingPending = 0;

    pendingIndices.forEach(function (pi) {
      const iRow = intentRows[pi];
      const iMs = iRow[iCreatedIdx] ? new Date(iRow[iCreatedIdx]).getTime() : 0;
      const intentRowNum = iStartRow + pi;

      let bestTxnIdx = -1;
      let bestDiff = INTENT_WINDOW_MS + 1;

      if (iMs) {
        for (let ti = txnRows.length - 1; ti >= 0; ti--) {
          if (claimedTxnIndices[ti]) continue;
          const tRow = txnRows[ti];
          if (isRowEmpty(tRow)) continue;
          if (String(tRow[tTypeIdx] || '').trim().toUpperCase() !== 'DEBIT') continue;

          const existingCatId = tCatIdIdx >= 0 ? String(tRow[tCatIdIdx] || '').trim() : '';
          const existingCat = tCatIdx >= 0 ? String(tRow[tCatIdx] || '').trim().toUpperCase() : '';
          const isUncat =
            (!existingCatId || existingCatId === uncatId) &&
            (!existingCat || existingCat === 'UNCATEGORIZED');
          if (!isUncat) continue;

          const tMs = tRow[tDateIdx] ? new Date(tRow[tDateIdx]).getTime() : 0;
          if (!tMs) continue;

          const diff = Math.abs(tMs - iMs);
          if (diff <= INTENT_WINDOW_MS && diff < bestDiff) {
            bestDiff = diff;
            bestTxnIdx = ti;
          }
        }
      }

      if (bestTxnIdx >= 0) {
        claimedTxnIndices[bestTxnIdx] = true;
        const targetTxnRowNum = tStartRow + bestTxnIdx;
        const catId = String(iRow[iCatIdIdx] || '').trim();
        const catName = String(iRow[iCatIdx] || '').trim();
        const txnId =
          tIdIdx >= 0 && txnRows[bestTxnIdx][tIdIdx]
            ? String(txnRows[bestTxnIdx][tIdIdx])
            : 'sheet-row-' + targetTxnRowNum;

        if (tCatIdIdx >= 0) txnSheet.getRange(targetTxnRowNum, tCatIdIdx + 1).setValue(catId);
        if (tCatIdx >= 0) txnSheet.getRange(targetTxnRowNum, tCatIdx + 1).setValue(catName);

        intentSheet.getRange(intentRowNum, iStatusIdx + 1).setValue('matched');
        if (iMatchedIdx >= 0) intentSheet.getRange(intentRowNum, iMatchedIdx + 1).setValue(txnId);
        changed = true;
      } else if (iMs && nowMs - iMs > INTENT_WINDOW_MS) {
        intentSheet.getRange(intentRowNum, iStatusIdx + 1).setValue('expired');
      } else {
        remainingPending++;
      }
    });

    if (remainingPending === 0) {
      removePendingPollTriggers();
    }

    if (changed) {
      bumpCacheVersion();
    }
  } finally {
    try {
      lock.releaseLock();
    } catch (_e) {
      // ignore
    }
  }
}

// ============================================================================
// SHARED UTILITIES
// ============================================================================

function isAuthorized(providedKey) {
  const expectedKey = PropertiesService.getScriptProperties().getProperty('API_KEY');
  if (!expectedKey) return true;
  return String(providedKey || '') === String(expectedKey);
}

function getCacheVersion() {
  return PropertiesService.getScriptProperties().getProperty('CACHE_VER') || '1';
}

function bumpCacheVersion() {
  const props = PropertiesService.getScriptProperties();
  const next = String((Number(props.getProperty('CACHE_VER')) || 1) + 1);
  props.setProperty('CACHE_VER', next);
}

function generateId(prefix) {
  return prefix + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
}

function generateUuidId(prefix) {
  return prefix + '-' + Utilities.getUuid().slice(0, 8);
}

function slugify(raw) {
  return (
    String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'uncategorized'
  );
}

function getHeaders(sheet, lastCol) {
  return sheet
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map(function (h) {
      return String(h || '').trim();
    });
}

function isRowEmpty(row) {
  return row.every(function (c) {
    return c === '' || c === null;
  });
}

function rowToObject(headers, row) {
  const obj = {};
  headers.forEach(function (h, idx) {
    if (h) obj[h] = row[idx];
  });
  return obj;
}

function sheetToObjects(sheet) {
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(function (h) {
    return String(h || '').trim();
  });
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    if (isRowEmpty(values[i])) continue;
    rows.push(rowToObject(headers, values[i]));
  }
  return rows;
}

function findRowByColumn(sheet, headers, colName, value, caseInsensitive) {
  const idx = headers.indexOf(colName);
  const lastRow = sheet.getLastRow();
  if (idx < 0 || lastRow < 2) return null;

  const target = caseInsensitive ? String(value || '').trim().toLowerCase() : String(value || '').trim();
  const colValues = sheet.getRange(2, idx + 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < colValues.length; i++) {
    const cell = caseInsensitive
      ? String(colValues[i][0] || '').trim().toLowerCase()
      : String(colValues[i][0] || '').trim();
    if (cell === target) return i + 2;
  }
  return null;
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}


// ============================================================================
// BE ENGINE 1: SAVINGS SUMMARY & LOCKED SAVINGS THIS CYCLE
// ============================================================================

function computeSavingsSummary(rawPots, rawLedger) {
  const now = new Date();
  const todayIst = toIstDateKey(now);
  const currMonthPrefix = todayIst.slice(0, 7);

  let totalSavedInr = 0;
  let defaultPotId = null;

  const pots = (rawPots || []).map(function (r) {
    const id = String(r.ID || '').trim();
    const balance = Math.max(0, Number(r['Current Balance (INR)']) || 0);
    const target = Math.max(0, Number(r['Target Amount (INR)']) || 0);
    const status = String(r.Status || 'active').trim().toLowerCase();
    const isDefault = String(r['Is Default'] || '').toUpperCase() === 'TRUE' || r['Is Default'] === true;

    if (status !== 'archived') {
      totalSavedInr += balance;
    }
    if (isDefault && !defaultPotId) {
      defaultPotId = id;
    }

    return {
      id: id,
      name: String(r.Name || 'Savings Pot').trim(),
      pot_type: String(r.Type || 'emergency').trim().toLowerCase(),
      target_amount_inr: target,
      current_balance_inr: Math.round(balance * 100) / 100,
      progress_pct: target > 0 ? Math.min(100, Math.round((balance / target) * 100)) : 0,
      remaining_to_target_inr: target > 0 ? Math.max(0, Math.round((target - balance) * 100) / 100) : 0,
      is_default: isDefault,
      status: status,
      notes: String(r.Notes || '').trim(),
      created_at: r['Created At'] ? String(r['Created At']) : '',
      updated_at: r['Updated At'] ? String(r['Updated At']) : '',
    };
  });

  if (!defaultPotId && pots.length > 0) {
    defaultPotId = pots[0].id;
  }

  let monthDepositedInr = 0;
  let monthWithdrawnInr = 0;
  let lockedBeforeTodayInr = 0;
  let lockedTodayInr = 0;

  const parsedEntries = (rawLedger || []).map(function (r) {
    const rawDate = r.Date ? normalizeYmdString(r.Date) : (r.Timestamp ? toIstDateKey(new Date(r.Timestamp)) : '');
    const amt = Math.abs(Number(r['Amount (INR)']) || 0);
    const dir = String(r.Direction || 'deposit').trim().toLowerCase();
    const signed = dir === 'withdraw' ? -amt : amt;

    if (rawDate && rawDate.slice(0, 7) === currMonthPrefix) {
      if (dir === 'withdraw') monthWithdrawnInr += amt;
      else monthDepositedInr += amt;

      if (rawDate === todayIst) lockedTodayInr += signed;
      else if (rawDate < todayIst) lockedBeforeTodayInr += signed;
    }

    return {
      id: String(r.ID || '').trim(),
      date: rawDate,
      timestamp: r.Timestamp ? String(r.Timestamp) : '',
      destination_type: String(r['Destination Type'] || 'savings').trim().toLowerCase(),
      destination_id: String(r['Destination ID'] || '').trim(),
      destination_name: String(r['Destination Name'] || '').trim(),
      amount_inr: amt,
      direction: dir,
      source: String(r.Source || 'manual').trim().toLowerCase(),
      note: String(r.Note || '').trim(),
    };
  });

  const lockedThisCycleInr = Math.max(0, Math.round((monthDepositedInr - monthWithdrawnInr) * 100) / 100);
  const recentEntries = parsedEntries.slice(-20).reverse();

  return {
    total_saved_inr: Math.round(totalSavedInr * 100) / 100,
    month_deposited_inr: Math.round(monthDepositedInr * 100) / 100,
    month_withdrawn_inr: Math.round(monthWithdrawnInr * 100) / 100,
    lockedThisCycleInr: lockedThisCycleInr,
    lockedBeforeTodayInr: Math.max(0, Math.round(lockedBeforeTodayInr * 100) / 100),
    lockedTodayInr: Math.max(0, Math.round(lockedTodayInr * 100) / 100),
    default_pot_id: defaultPotId,
    pots: pots,
    recent_entries: recentEntries,
  };
}

// ============================================================================
// BE ENGINE 2: SELF-HEALING DAILY ALLOWANCE (CALENDAR MONTH 1ST -> END)
// ============================================================================

function computeDailyAllowance(categories, subscriptions, settings, stats, savingsSummary) {
  const now = new Date();
  const todayIst = stats.todayIst || toIstDateKey(now);
  const parts = todayIst.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]); // 1-12
  const dayOfMonth = Number(parts[2]);

  const daysInCycle = new Date(year, month, 0).getDate();
  const daysRemaining = Math.max(1, daysInCycle - dayOfMonth + 1);
  const daysRemainingTomorrow = Math.max(0, daysRemaining - 1);
  const cycleStart = parts[0] + '-' + parts[1] + '-01';
  const cycleEnd = parts[0] + '-' + parts[1] + '-' + (daysInCycle < 10 ? '0' + daysInCycle : String(daysInCycle));

  // Sum of monthly-normalized envelope limits
  let envelopeMonthlySum = 0;
  (categories || []).forEach(function (c) {
    const name = String(c.Category || '').trim().toUpperCase();
    if (!name || name === 'INCOME' || name === 'TRANSFER' || name === 'UNCATEGORIZED') return;
    const rawLimit = Number(c['Monthly Limit (INR)'] || c['Monthly Limit'] || c.Budget) || 0;
    const cadence = String(c.Cadence || 'monthly').trim();
    envelopeMonthlySum += normalizeBudgetToMonthlyServer(rawLimit, cadence);
  });

  const allowanceSource = String(settings.ALLOWANCE_SOURCE || 'monthly_budget').trim().toLowerCase();
  const settingsMonthlyBudget = Number(settings.MONTHLY_BUDGET_INR) || 0;
  const effectiveIncome = (Number(stats.prevIncome) || 0) || (Number(stats.currIncome) || 0);

  let cycleBudgetInr = settingsMonthlyBudget;
  if (allowanceSource === 'envelopes' && envelopeMonthlySum > 0) {
    cycleBudgetInr = envelopeMonthlySum;
  } else if (allowanceSource === 'income' && effectiveIncome > 0) {
    cycleBudgetInr = effectiveIncome;
  } else if (cycleBudgetInr <= 0) {
    cycleBudgetInr = envelopeMonthlySum || effectiveIncome;
  }

  // Upcoming active subscriptions due later this month
  let upcomingBillsInr = 0;
  (subscriptions || []).forEach(function (s) {
    if (String(s.Status || 'active').trim().toLowerCase() !== 'active') return;
    const nextDate = normalizeYmdString(s['Next Billing Date']);
    if (nextDate && nextDate > todayIst && nextDate <= cycleEnd) {
      upcomingBillsInr += Math.abs(Number(s['Amount (INR)']) || 0);
    }
  });

  const lockedCycle = savingsSummary ? savingsSummary.lockedThisCycleInr : 0;
  const lockedBeforeToday = savingsSummary ? savingsSummary.lockedBeforeTodayInr : 0;
  const lockedToday = savingsSummary ? savingsSummary.lockedTodayInr : 0;

  const spentBeforeToday = Number(stats.spentBeforeToday) || 0;
  const spentToday = Number(stats.spentToday) || 0;
  const totalSpentCycle = spentBeforeToday + spentToday;

  const spendableBeforeBillsAndSavings = Math.max(0, cycleBudgetInr - upcomingBillsInr);
  const discretionaryPoolInr = Math.max(0, spendableBeforeBillsAndSavings - lockedCycle);
  const baselineDailyInr = daysInCycle > 0 ? Math.round(spendableBeforeBillsAndSavings / daysInCycle) : 0;

  const poolStartOfToday = Math.max(0, spendableBeforeBillsAndSavings - lockedBeforeToday - spentBeforeToday);
  const todayAllowanceInr = Math.round(poolStartOfToday / daysRemaining);
  const todayRemainingInr = Math.round(todayAllowanceInr - spentToday - lockedToday);

  const poolAfterToday = Math.max(0, discretionaryPoolInr - totalSpentCycle);
  const tomorrowProjectedInr =
    daysRemainingTomorrow > 0 ? Math.round(poolAfterToday / daysRemainingTomorrow) : 0;
  const tomorrowDeltaInr = tomorrowProjectedInr - todayAllowanceInr;

  const trailing7dAvgInr = Math.round((Number(stats.spentLast7d) || 0) / 7);

  let projectedZeroDate = null;
  let daysEarlyOrSafe = 0;
  let projectedSurplusInr = Math.round(poolAfterToday - trailing7dAvgInr * daysRemainingTomorrow);

  if (poolAfterToday <= 0) {
    projectedZeroDate = todayIst;
    daysEarlyOrSafe = -daysRemainingTomorrow;
  } else if (trailing7dAvgInr > 0) {
    const daysCanLast = Math.floor(poolAfterToday / trailing7dAvgInr);
    if (daysCanLast < daysRemainingTomorrow) {
      const zeroDateObj = new Date(now.getTime() + daysCanLast * 86400000);
      projectedZeroDate = toIstDateKey(zeroDateObj);
      daysEarlyOrSafe = -(daysRemainingTomorrow - daysCanLast);
    } else {
      daysEarlyOrSafe = daysCanLast - daysRemainingTomorrow;
    }
  }

  let status = 'on_track';
  if (discretionaryPoolInr - totalSpentCycle < 0) {
    status = 'over_cycle';
  } else if (todayRemainingInr < 0) {
    status = 'healing';
  } else if (spentToday === 0 && todayAllowanceInr > 0) {
    status = 'thriving';
  }

  return {
    cycle_start: cycleStart,
    cycle_end: cycleEnd,
    today_date: todayIst,
    days_in_cycle: daysInCycle,
    day_of_cycle: dayOfMonth,
    days_remaining: daysRemaining,
    allowance_source: allowanceSource,
    cycle_budget_inr: Math.round(cycleBudgetInr),
    upcoming_bills_inr: Math.round(upcomingBillsInr),
    locked_savings_cycle_inr: Math.round(lockedCycle),
    locked_savings_today_inr: Math.round(lockedToday),
    discretionary_pool_inr: Math.round(discretionaryPoolInr),
    spent_before_today_inr: Math.round(spentBeforeToday),
    spent_today_inr: Math.round(spentToday),
    baseline_daily_inr: baselineDailyInr,
    today_allowance_inr: todayAllowanceInr,
    today_remaining_inr: todayRemainingInr,
    tomorrow_projected_inr: tomorrowProjectedInr,
    tomorrow_delta_inr: tomorrowDeltaInr,
    trailing_7d_avg_inr: trailing7dAvgInr,
    projected_zero_date: projectedZeroDate,
    days_vs_cycle_end: daysEarlyOrSafe,
    projected_surplus_inr: projectedSurplusInr,
    status: status,
  };
}

// ============================================================================
// BE ENGINE 3: DAILY ₹10–₹50 MICRO-SAVINGS CHALLENGE (REWARD LOW SPEND)
// ============================================================================

function computeMicroSaveTier(spentInr, allowanceInr, mode, minInr, maxInr) {
  const step = Math.max(1, Math.round((maxInr - minInr) / 4));
  const t5 = maxInr;
  const t4 = Math.min(maxInr, minInr + step * 3);
  const t3 = Math.min(maxInr, minInr + step * 2);
  const t2 = Math.min(maxInr, minInr + step);
  const t1 = minInr;

  const ratio = allowanceInr > 0 ? spentInr / allowanceInr : (spentInr > 0 ? 1.5 : 0);

  if (mode === 'tax_high_spend') {
    if (spentInr <= 0) return { amount: t1, label: 'No-Spend Streak', tier: 1 };
    if (ratio <= 0.5) return { amount: t2, label: 'Light Spend Tax', tier: 2 };
    if (ratio <= 1.0) return { amount: t3, label: 'Standard Save', tier: 3 };
    if (ratio <= 1.5) return { amount: t4, label: 'Splurge Self-Tax', tier: 4 };
    return { amount: t5, label: 'Max Self-Tax', tier: 5 };
  }

  // Default: reward_low_spend
  if (spentInr <= 0) return { amount: t5, label: 'No-Spend Champion', tier: 5 };
  if (ratio <= 0.5) return { amount: t4, label: 'Light Spend Day', tier: 4 };
  if (ratio <= 1.0) return { amount: t3, label: 'On-Track Saver', tier: 3 };
  if (ratio <= 1.5) return { amount: t2, label: 'Steady Streak', tier: 2 };
  return { amount: t1, label: 'Keep Streak Alive', tier: 1 };
}

function computeDailyMicroSave(dailyAllowance, stats, settings, rawLedger, savingsSummary) {
  const mode = String(settings.MICRO_SAVE_MODE || 'reward_low_spend').trim().toLowerCase();
  const minInr = Math.max(1, Number(settings.MICRO_SAVE_MIN_INR) || 10);
  const maxInr = Math.max(minInr, Number(settings.MICRO_SAVE_MAX_INR) || 50);

  const todayIst = dailyAllowance.today_date;
  const yesterdayIst = stats.yesterdayIst || toIstDateKey(new Date(Date.now() - 86400000));
  const currMonthPrefix = todayIst.slice(0, 7);

  const todayTier = computeMicroSaveTier(
    dailyAllowance.spent_today_inr,
    dailyAllowance.today_allowance_inr || dailyAllowance.baseline_daily_inr,
    mode,
    minInr,
    maxInr
  );

  const yesterdayTier = computeMicroSaveTier(
    Number(stats.spentYesterday) || 0,
    dailyAllowance.baseline_daily_inr || dailyAllowance.today_allowance_inr,
    mode,
    minInr,
    maxInr
  );

  // Inspect Savings Ledger for daily_micro_save entries
  const claimedDatesSet = {};
  let claimedTodayRow = null;
  let monthMicroSavedInr = 0;
  let allTimeMicroSavedInr = 0;

  (rawLedger || []).forEach(function (r) {
    if (String(r.Source || '').trim().toLowerCase() !== 'daily_micro_save') return;
    if (String(r.Direction || 'deposit').trim().toLowerCase() === 'withdraw') return;
    const d = r.Date ? normalizeYmdString(r.Date) : (r.Timestamp ? toIstDateKey(new Date(r.Timestamp)) : '');
    const amt = Math.abs(Number(r['Amount (INR)']) || 0);
    if (!d) return;

    claimedDatesSet[d] = true;
    allTimeMicroSavedInr += amt;
    if (d.slice(0, 7) === currMonthPrefix) {
      monthMicroSavedInr += amt;
    }
    if (d === todayIst) {
      claimedTodayRow = {
        amount_inr: amt,
        destination_type: String(r['Destination Type'] || 'savings').trim().toLowerCase(),
        destination_id: String(r['Destination ID'] || '').trim(),
        destination_name: String(r['Destination Name'] || '').trim(),
      };
    }
  });

  // Calculate current streak & longest streak
  const sortedDates = Object.keys(claimedDatesSet).sort();
  let longestStreak = 0;
  let running = 0;
  for (let i = 0; i < sortedDates.length; i++) {
    if (i === 0) {
      running = 1;
    } else {
      const prevMs = new Date(sortedDates[i - 1] + 'T00:00:00Z').getTime();
      const currMs = new Date(sortedDates[i] + 'T00:00:00Z').getTime();
      if (Math.round((currMs - prevMs) / 86400000) === 1) {
        running++;
      } else {
        running = 1;
      }
    }
    if (running > longestStreak) longestStreak = running;
  }

  let currentStreak = 0;
  let cursorDate = claimedDatesSet[todayIst] ? todayIst : (claimedDatesSet[yesterdayIst] ? yesterdayIst : null);
  while (cursorDate && claimedDatesSet[cursorDate]) {
    currentStreak++;
    const prevObj = new Date(new Date(cursorDate + 'T00:00:00Z').getTime() - 86400000);
    cursorDate = prevObj.toISOString().split('T')[0];
  }

  const unclaimedYesterday = !claimedDatesSet[yesterdayIst]
    ? {
        date: yesterdayIst,
        spent_inr: Math.round(Number(stats.spentYesterday) || 0),
        suggested_amount_inr: yesterdayTier.amount,
        tier_label: yesterdayTier.label,
      }
    : null;

  return {
    today_date: todayIst,
    mode: mode,
    min_inr: minInr,
    max_inr: maxInr,
    spent_today_inr: dailyAllowance.spent_today_inr,
    suggested_amount_inr: todayTier.amount,
    tier_label: todayTier.label,
    tier_level: todayTier.tier,
    claimed_today: Boolean(claimedTodayRow),
    claimed_today_amount_inr: claimedTodayRow ? claimedTodayRow.amount_inr : 0,
    claimed_today_target_name: claimedTodayRow ? claimedTodayRow.destination_name : null,
    unclaimed_yesterday: unclaimedYesterday,
    current_streak_days: currentStreak,
    longest_streak_days: longestStreak,
    month_saved_inr: Math.round(monthMicroSavedInr),
    all_time_saved_inr: Math.round(allTimeMicroSavedInr),
    default_savings_pot_id: savingsSummary ? savingsSummary.default_pot_id : null,
  };
}

// ============================================================================
// BE ENGINE 4: PERSONAL INFLATION INDEX (PERSONAL CPI)
// ============================================================================

function computePersonalInflation(ss, settings) {
  const headlineCpiPct = Number(settings.HEADLINE_CPI_PCT) || 5.0;
  const txnSheet = ss.getSheetByName('Transactions');
  if (!txnSheet || txnSheet.getLastRow() < 2) {
    return {
      has_enough_data: false,
      window_days: 60,
      overall_personal_cpi_pct: 0,
      headline_cpi_pct: headlineCpiPct,
      delta_vs_headline_pct: -headlineCpiPct,
      verdict: 'Add at least 2 months of transactions to compute your Personal CPI.',
      categories: [],
      merchants: [],
      computed_at: new Date().toISOString(),
    };
  }

  const lookup = buildCategoryLookup(ss);
  const transferCatId = lookup.byName['TRANSFER'] || '';
  const uncatId = lookup.byName['UNCATEGORIZED'] || 'cat-sys-uncategorized';

  const values = txnSheet.getDataRange().getValues();
  const headers = values[0].map(function (h) { return String(h || '').trim(); });
  const dateIdx = headers.indexOf('Date & Time');
  const amtIdx = headers.indexOf('Amount (INR)');
  const typeIdx = headers.indexOf('Type');
  const catIdx = headers.indexOf('Category');
  const catIdIdx = headers.indexOf('Category ID');
  const merchIdx = headers.indexOf('Merchant / Sender');

  // Collect all valid non-transfer DEBIT rows with timestamps
  const debits = [];
  let minMs = Infinity;
  let maxMs = 0;

  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (isRowEmpty(r)) continue;
    if (String(r[typeIdx] || '').trim().toUpperCase() !== 'DEBIT') continue;
    if (!r[dateIdx]) continue;
    const dMs = new Date(r[dateIdx]).getTime();
    if (isNaN(dMs)) continue;

    const amt = Math.abs(Number(r[amtIdx]) || 0);
    if (amt <= 0) continue;

    const rawCat = catIdx >= 0 ? String(r[catIdx] || '').trim() : '';
    const rawCatId = catIdIdx >= 0 ? String(r[catIdIdx] || '').trim() : '';
    const resolvedCatId =
      rawCatId ||
      (rawCat ? lookup.byName[rawCat.toUpperCase()] || lookup.byName[slugify(rawCat).toUpperCase()] : '') ||
      uncatId;

    if (
      rawCat.toUpperCase() === 'TRANSFER' ||
      (transferCatId && resolvedCatId === transferCatId)
    ) {
      continue;
    }

    const merchantRaw = merchIdx >= 0 ? String(r[merchIdx] || '').trim() : '';
    const merchant = merchantRaw && merchantRaw.toUpperCase() !== 'N/A' ? merchantRaw : '';

    if (dMs < minMs) minMs = dMs;
    if (dMs > maxMs) maxMs = dMs;

    debits.push({
      ms: dMs,
      amt: amt,
      catId: resolvedCatId,
      catName: lookup.byId[resolvedCatId] || rawCat || 'Other',
      merchant: merchant,
    });
  }

  const spanDays = maxMs > minMs ? Math.floor((maxMs - minMs) / 86400000) : 0;
  if (debits.length < 10 || spanDays < 40) {
    return {
      has_enough_data: false,
      window_days: 60,
      overall_personal_cpi_pct: 0,
      headline_cpi_pct: headlineCpiPct,
      delta_vs_headline_pct: -headlineCpiPct,
      verdict: 'Need at least 40+ days of history to compare baseline vs recent prices.',
      categories: [],
      merchants: [],
      computed_at: new Date().toISOString(),
    };
  }

  // Adaptive window: 60 days if >=110d history, else split history in half
  const windowDays = spanDays >= 110 ? 60 : Math.floor(spanDays / 2);
  const windowMs = windowDays * 86400000;
  const recentStart = maxMs - windowMs;
  const baselineStart = recentStart - windowMs;
  const monthsInWindow = windowDays / 30;

  const catBuckets = {};
  const merchBuckets = {};

  debits.forEach(function (d) {
    const isRecent = d.ms >= recentStart && d.ms <= maxMs;
    const isBaseline = d.ms >= baselineStart && d.ms < recentStart;
    if (!isRecent && !isBaseline) return;

    const cKey = d.catId === uncatId ? 'other' : d.catId;
    const cLabel = d.catId === uncatId ? 'Other' : d.catName;
    if (!catBuckets[cKey]) {
      catBuckets[cKey] = { id: cKey, name: cLabel, baseline: [], recent: [] };
    }
    if (isRecent) catBuckets[cKey].recent.push(d.amt);
    else catBuckets[cKey].baseline.push(d.amt);

    if (d.merchant && d.merchant.length >= 3) {
      const mKey = d.merchant.toLowerCase();
      if (!merchBuckets[mKey]) {
        merchBuckets[mKey] = { name: d.merchant, baseline: [], recent: [] };
      }
      if (isRecent) merchBuckets[mKey].recent.push(d.amt);
      else merchBuckets[mKey].baseline.push(d.amt);
    }
  });

  const categoriesOut = [];
  let weightedInflationSum = 0;
  let totalRecentWeight = 0;

  Object.keys(catBuckets).forEach(function (k) {
    const b = catBuckets[k];
    if (b.baseline.length < 2 || b.recent.length < 2) return;

    const baseAvg = trimmedMean(b.baseline);
    const recAvg = trimmedMean(b.recent);
    if (baseAvg <= 0) return;

    const priceInflationPct = Math.round(((recAvg - baseAvg) / baseAvg) * 1000) / 10;
    const baseFreq = Math.round((b.baseline.length / monthsInWindow) * 10) / 10;
    const recFreq = Math.round((b.recent.length / monthsInWindow) * 10) / 10;
    const freqChangePct = baseFreq > 0 ? Math.round(((recFreq - baseFreq) / baseFreq) * 1000) / 10 : 0;

    const baseMonthlySpend = Math.round(sumArray(b.baseline) / monthsInWindow);
    const recMonthlySpend = Math.round(sumArray(b.recent) / monthsInWindow);
    const totalCreepPct =
      baseMonthlySpend > 0 ? Math.round(((recMonthlySpend - baseMonthlySpend) / baseMonthlySpend) * 1000) / 10 : 0;

    // Exclude "Other" from weighted overall CPI if real categories exist
    const weight = sumArray(b.recent);
    if (k !== 'other') {
      weightedInflationSum += priceInflationPct * weight;
      totalRecentWeight += weight;
    }

    categoriesOut.push({
      category_id: b.id,
      category_name: b.name,
      baseline_avg_ticket_inr: Math.round(baseAvg),
      recent_avg_ticket_inr: Math.round(recAvg),
      price_inflation_pct: priceInflationPct,
      baseline_monthly_freq: baseFreq,
      recent_monthly_freq: recFreq,
      frequency_change_pct: freqChangePct,
      baseline_monthly_spend_inr: baseMonthlySpend,
      recent_monthly_spend_inr: recMonthlySpend,
      total_creep_pct: totalCreepPct,
      sample_count: b.baseline.length + b.recent.length,
    });
  });

  // Fallback to include Other if no named categories had enough samples
  if (totalRecentWeight === 0 && categoriesOut.length > 0) {
    categoriesOut.forEach(function (c) {
      weightedInflationSum += c.price_inflation_pct * c.recent_monthly_spend_inr;
      totalRecentWeight += c.recent_monthly_spend_inr;
    });
  }

  categoriesOut.sort(function (a, b) {
    return Math.abs(b.price_inflation_pct) - Math.abs(a.price_inflation_pct);
  });

  const merchantsOut = [];
  Object.keys(merchBuckets).forEach(function (k) {
    const m = merchBuckets[k];
    if (m.baseline.length < 2 || m.recent.length < 2) return;
    const baseAvg = trimmedMean(m.baseline);
    const recAvg = trimmedMean(m.recent);
    if (baseAvg <= 0) return;
    const changePct = Math.round(((recAvg - baseAvg) / baseAvg) * 1000) / 10;
    merchantsOut.push({
      merchant: m.name,
      baseline_avg_inr: Math.round(baseAvg),
      recent_avg_inr: Math.round(recAvg),
      change_pct: changePct,
      count: m.baseline.length + m.recent.length,
    });
  });
  merchantsOut.sort(function (a, b) { return Math.abs(b.change_pct) - Math.abs(a.change_pct); });

  const overallCpiPct =
    totalRecentWeight > 0 ? Math.round((weightedInflationSum / totalRecentWeight) * 10) / 10 : 0;
  const deltaVsHeadlinePct = Math.round((overallCpiPct - headlineCpiPct) * 10) / 10;

  let verdict = 'Your average ticket prices are stable vs baseline.';
  if (overallCpiPct > headlineCpiPct + 2) {
    const mult = Math.round((overallCpiPct / Math.max(0.5, headlineCpiPct)) * 10) / 10;
    verdict = 'Your personal prices rose +' + overallCpiPct + '% (' + mult + 'x headline CPI).';
  } else if (overallCpiPct < 0) {
    verdict = 'Great control — your average spend per purchase dropped ' + overallCpiPct + '%.';
  } else {
    verdict = 'Your personal inflation (+' + overallCpiPct + '%) is tracking close to headline CPI (' + headlineCpiPct + '%).';
  }

  return {
    has_enough_data: categoriesOut.length > 0,
    window_days: windowDays,
    baseline_start: toIstDateKey(new Date(baselineStart)),
    recent_start: toIstDateKey(new Date(recentStart)),
    recent_end: toIstDateKey(new Date(maxMs)),
    overall_personal_cpi_pct: overallCpiPct,
    headline_cpi_pct: headlineCpiPct,
    delta_vs_headline_pct: deltaVsHeadlinePct,
    verdict: verdict,
    categories: categoriesOut.slice(0, 8),
    merchants: merchantsOut.slice(0, 5),
    computed_at: new Date().toISOString(),
  };
}

// ============================================================================
// WRITE HANDLERS — SAVINGS VAULTS & DAILY MICRO-SAVE
// ============================================================================

function handleCreateSavingsPot(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Savings', SAVINGS_HEADERS);
  const headers = getHeaders(sheet, sheet.getLastColumn());
  const nowIso = new Date().toISOString();

  const isDefault = Boolean(p.is_default);
  if (isDefault) clearDefaultSavingsFlag(sheet, headers);

  const record = {
    ID: p.id || generateUuidId('sav'),
    Name: String(p.name || 'Savings Vault').trim(),
    Type: String(p.pot_type || 'emergency').trim().toLowerCase(),
    'Target Amount (INR)': Math.max(0, Number(p.target_amount_inr) || 0),
    'Current Balance (INR)': Math.max(0, Number(p.current_balance_inr) || 0),
    'Is Default': isDefault ? 'TRUE' : 'FALSE',
    Status: p.status || 'active',
    Notes: p.notes || '',
    'Created At': nowIso,
    'Updated At': nowIso,
  };

  sheet.appendRow(headers.map(function (h) { return record[h] !== undefined ? record[h] : ''; }));
  return record;
}

function handleUpdateSavingsPot(ss, p) {
  const sheet = ensureSheetWithHeaders(ss, 'Savings', SAVINGS_HEADERS);
  const lastCol = sheet.getLastColumn();
  const headers = getHeaders(sheet, lastCol);
  const rowNum = findRowByColumn(sheet, headers, 'ID', p.id, false);
  if (!rowNum) throw new Error('Savings pot not found: ' + p.id);

  if (p.is_default === true) {
    clearDefaultSavingsFlag(sheet, headers);
  }

  const currentValues = sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0];
  const cur = rowToObject(headers, currentValues);

  const updates = {
    Name: p.name !== undefined ? String(p.name).trim() : cur.Name,
    Type: p.pot_type !== undefined ? String(p.pot_type).trim().toLowerCase() : cur.Type,
    'Target Amount (INR)':
      p.target_amount_inr !== undefined ? Math.max(0, Number(p.target_amount_inr) || 0) : cur['Target Amount (INR)'],
    'Current Balance (INR)':
      p.current_balance_inr !== undefined ? Math.max(0, Number(p.current_balance_inr) || 0) : cur['Current Balance (INR)'],
    'Is Default':
      p.is_default !== undefined ? (p.is_default ? 'TRUE' : 'FALSE') : cur['Is Default'],
    Status: p.status !== undefined ? p.status : cur.Status,
    Notes: p.notes !== undefined ? p.notes : cur.Notes,
    'Updated At': new Date().toISOString(),
  };

  const nextValues = headers.map(function (h, idx) {
    return updates[h] !== undefined ? updates[h] : currentValues[idx];
  });
  sheet.getRange(rowNum, 1, 1, lastCol).setValues([nextValues]);
  return rowToObject(headers, nextValues);
}

function handleDeleteSavingsPot(ss, p) {
  const sheet = ss.getSheetByName('Savings');
  if (!sheet) throw new Error('Savings sheet not found');
  const headers = getHeaders(sheet, sheet.getLastColumn());
  const rowNum = findRowByColumn(sheet, headers, 'ID', p.id, false);
  if (!rowNum) throw new Error('Savings pot not found: ' + p.id);
  sheet.deleteRow(rowNum);
  return { deleted: true, id: p.id };
}

function clearDefaultSavingsFlag(sheet, headers) {
  const defIdx = headers.indexOf('Is Default');
  const lastRow = sheet.getLastRow();
  if (defIdx < 0 || lastRow < 2) return;
  const range = sheet.getRange(2, defIdx + 1, lastRow - 1, 1);
  const vals = range.getValues().map(function () { return ['FALSE']; });
  range.setValues(vals);
}

function handleSavingsTransfer(ss, p) {
  const amount = Math.abs(Number(p.amount_inr) || 0);
  if (amount <= 0) throw new Error('Amount must be greater than 0');

  const direction = String(p.direction || 'deposit').trim().toLowerCase() === 'withdraw' ? 'withdraw' : 'deposit';
  const sheet = ensureSheetWithHeaders(ss, 'Savings', SAVINGS_HEADERS);
  const lastCol = sheet.getLastColumn();
  const headers = getHeaders(sheet, lastCol);
  const rowNum = findRowByColumn(sheet, headers, 'ID', p.pot_id, false);
  if (!rowNum) throw new Error('Savings pot not found: ' + p.pot_id);

  const cur = rowToObject(headers, sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0]);
  const prevBal = Math.max(0, Number(cur['Current Balance (INR)']) || 0);
  const nextBal = direction === 'withdraw' ? Math.max(0, prevBal - amount) : prevBal + amount;

  handleUpdateSavingsPot(ss, { id: p.pot_id, current_balance_inr: nextBal });

  const ledgerEntry = appendSavingsLedgerRow(ss, {
    date: p.date ? normalizeYmdString(p.date) : toIstDateKey(new Date()),
    destination_type: 'savings',
    destination_id: p.pot_id,
    destination_name: cur.Name,
    amount_inr: amount,
    direction: direction,
    source: p.source || 'manual',
    note: p.note || (direction === 'deposit' ? 'Manual deposit' : 'Manual withdrawal'),
  });

  return {
    pot_id: p.pot_id,
    pot_name: cur.Name,
    previous_balance_inr: prevBal,
    new_balance_inr: nextBal,
    entry: ledgerEntry,
  };
}

function handleClaimDailySave(ss, p) {
  const amount = Math.abs(Number(p.amount_inr) || 0);
  if (amount <= 0) throw new Error('Save amount must be greater than 0');

  const targetDate = p.date ? normalizeYmdString(p.date) : toIstDateKey(new Date());
  const destType = String(p.destination_type || 'savings').trim().toLowerCase();
  const destId = String(p.destination_id || '').trim();

  // Idempotency check: prevent duplicate daily_micro_save for the same IST date
  const ledgerSheet = ensureSheetWithHeaders(ss, 'Savings Ledger', SAVINGS_LEDGER_HEADERS);
  const existingLedger = sheetToObjects(ledgerSheet);
  for (let i = existingLedger.length - 1; i >= 0; i--) {
    const r = existingLedger[i];
    if (
      String(r.Source || '').trim().toLowerCase() === 'daily_micro_save' &&
      normalizeYmdString(r.Date) === targetDate
    ) {
      throw new Error('Daily micro-save already claimed for ' + targetDate);
    }
  }

  let destName = '';
  let resolvedDestId = destId;

  if (destType === 'wishlist') {
    const wishSheet = ensureSheetWithHeaders(ss, 'Wishlist', WISHLIST_HEADERS);
    const wLastCol = wishSheet.getLastColumn();
    const wHeaders = getHeaders(wishSheet, wLastCol);
    const wRowNum = findRowByColumn(wishSheet, wHeaders, 'ID', destId, false);
    if (!wRowNum) throw new Error('Wishlist item not found: ' + destId);

    const curWish = rowToObject(wHeaders, wishSheet.getRange(wRowNum, 1, 1, wLastCol).getValues()[0]);
    const target = Number(curWish['Target Amount (INR)']) || 0;
    const prevSaved = Number(curWish['Saved Amount (INR)']) || 0;
    const nextSaved = prevSaved + amount;
    const isFulfilled = target > 0 && nextSaved >= target;

    handleUpdateWishlist(ss, {
      id: destId,
      saved_amount_inr: nextSaved,
      status: isFulfilled ? 'fulfilled' : curWish.Status || 'active',
    });
    destName = String(curWish.Title || 'Wishlist Goal').trim();
  } else {
    const savSheet = ensureSheetWithHeaders(ss, 'Savings', SAVINGS_HEADERS);
    const sLastCol = savSheet.getLastColumn();
    const sHeaders = getHeaders(savSheet, sLastCol);
    let sRowNum = destId ? findRowByColumn(savSheet, sHeaders, 'ID', destId, false) : null;

    if (!sRowNum && savSheet.getLastRow() >= 2) {
      // Fallback to first pot if none specified
      sRowNum = 2;
    }
    if (!sRowNum) {
      const created = handleCreateSavingsPot(ss, { name: 'Emergency Fund', pot_type: 'emergency', is_default: true });
      resolvedDestId = created.ID;
      sRowNum = savSheet.getLastRow();
    }

    const curPot = rowToObject(sHeaders, savSheet.getRange(sRowNum, 1, 1, sLastCol).getValues()[0]);
    resolvedDestId = String(curPot.ID || resolvedDestId).trim();
    const prevBal = Math.max(0, Number(curPot['Current Balance (INR)']) || 0);
    handleUpdateSavingsPot(ss, { id: resolvedDestId, current_balance_inr: prevBal + amount });
    destName = String(curPot.Name || 'Savings Vault').trim();
  }

  const entry = appendSavingsLedgerRow(ss, {
    date: targetDate,
    destination_type: destType === 'wishlist' ? 'wishlist' : 'savings',
    destination_id: resolvedDestId,
    destination_name: destName,
    amount_inr: amount,
    direction: 'deposit',
    source: 'daily_micro_save',
    note: p.note || 'Daily micro-save (' + targetDate + ')',
  });

  return {
    date: targetDate,
    amount_inr: amount,
    destination_type: destType === 'wishlist' ? 'wishlist' : 'savings',
    destination_id: resolvedDestId,
    destination_name: destName,
    entry: entry,
  };
}

function appendSavingsLedgerRow(ss, item) {
  const sheet = ensureSheetWithHeaders(ss, 'Savings Ledger', SAVINGS_LEDGER_HEADERS);
  const headers = getHeaders(sheet, sheet.getLastColumn());
  const nowIso = new Date().toISOString();

  const record = {
    ID: generateUuidId('sled'),
    Date: item.date || toIstDateKey(new Date()),
    Timestamp: nowIso,
    'Destination Type': item.destination_type || 'savings',
    'Destination ID': item.destination_id || '',
    'Destination Name': item.destination_name || '',
    'Amount (INR)': Number(item.amount_inr) || 0,
    Direction: item.direction || 'deposit',
    Source: item.source || 'manual',
    Note: item.note || '',
  };

  sheet.appendRow(headers.map(function (h) { return record[h] !== undefined ? record[h] : ''; }));
  return record;
}

// ============================================================================
// DATE, MATH & STATISTICS UTILITIES (BE-ONLY)
// ============================================================================

function toIstDateKey(dateObj) {
  return Utilities.formatDate(dateObj || new Date(), APP_TIMEZONE, 'yyyy-MM-dd');
}

function normalizeYmdString(raw) {
  if (!raw) return '';
  if (Object.prototype.toString.call(raw) === '[object Date]' && !isNaN(raw.getTime())) {
    return toIstDateKey(raw);
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? '' : toIstDateKey(parsed);
}

function normalizeBudgetToMonthlyServer(amount, cadence) {
  if (!amount || amount <= 0) return 0;
  const norm = String(cadence || 'monthly').toLowerCase().trim();
  if (norm.indexOf('dai') === 0 || norm.indexOf('day') === 0) return amount * 30;
  if (norm.indexOf('biweek') >= 0 || norm.indexOf('fortnight') >= 0) return amount * 2;
  if (norm.indexOf('week') === 0) return amount * 4;
  if (norm.indexOf('quarter') === 0) return amount / 3;
  if (norm.indexOf('year') === 0 || norm.indexOf('annual') === 0) return amount / 12;
  return amount;
}

function sumArray(arr) {
  let total = 0;
  for (let i = 0; i < arr.length; i++) total += arr[i];
  return total;
}

function trimmedMean(arr) {
  if (!arr || arr.length === 0) return 0;
  const sorted = arr.slice().sort(function (a, b) { return a - b; });
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const cap = median > 0 ? median * 3 : Infinity;
  const filtered = sorted.filter(function (v) { return v <= cap; });
  const pool = filtered.length > 0 ? filtered : sorted;
  return sumArray(pool) / pool.length;
}
