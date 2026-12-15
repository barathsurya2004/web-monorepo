/**
 * Penne Dashboard — Google Apps Script v4 (Immutable Category ID Foreign Keys + Read/Write + Cache + Cursor Pagination)
 *
 * Setup Steps:
 * 1. Open your Google Sheet -> Extensions -> Apps Script -> paste this into Code.gs -> Save.
 * 2. In the top toolbar dropdown, select `setupSheetSchema` and click Run
 *    (adds `ID` to Categories, `Category ID` to Transactions & Subscriptions, and backfills existing rows safely).
 * 3. Project Settings -> Script Properties -> ensure `API_KEY` is set.
 * 4. Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy.
 */

const CACHE_TTL_SECONDS = 300; // 5 minutes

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

  if (settingsSheet.getLastRow() < 2) {
    settingsSheet.getRange(2, 1, 4, 2).setValues([
      ['CARD_LIMIT_INR', 25000],
      ['BANK_LIMIT_INR', 10000],
      ['MONTHLY_BUDGET_INR', 100000],
      ['SALARY_DAY', 25],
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
    } else {
      result = getBootstrapData(ss, limit);
    }

    const json = JSON.stringify(result);
    if (json.length < 95000) {
      cache.put(cacheKey, json, CACHE_TTL_SECONDS);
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

  const categories = catSheet ? sheetToObjects(catSheet) : [];
  const subscriptions = subSheet ? sheetToObjects(subSheet) : [];
  const wishlist = wishSheet ? sheetToObjects(wishSheet) : [];
  const settings = readSettingsMap(ss);
  const page = getTransactionsPage(ss, limit, null);
  const summaryStats = computeMonthWindowStats(ss);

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
  const currStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const currEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();

  const startRow = Math.max(2, lastRow - 499);
  const values = sheet.getRange(startRow, 1, lastRow - startRow + 1, lastCol).getValues();

  let prevIncome = 0;
  let currIncome = 0;
  let cardSpent = 0;
  let bankSpent = 0;
  const spentByCategory = {};
  const spentByCategoryId = {};
  const transferCatId = lookup.byName['TRANSFER'] || '';

  for (let i = 0; i < values.length; i++) {
    const r = values[i];
    const d = r[dateIdx] ? new Date(r[dateIdx]).getTime() : 0;
    if (!d || d < prevStart) continue;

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
      if (d >= prevStart && d < currStart) prevIncome += amt;
      else if (d >= currStart && d < currEnd) currIncome += amt;
    } else if (type === 'DEBIT' && d >= currStart && d < currEnd) {
      if (acc === 'BANK_CARD') cardSpent += amt;
      else bankSpent += amt;
      const catLabel = lookup.byId[resolvedCatId] || rawCat || 'UNCATEGORIZED';
      spentByCategory[catLabel.toUpperCase()] = (spentByCategory[catLabel.toUpperCase()] || 0) + amt;
      spentByCategoryId[resolvedCatId] = (spentByCategoryId[resolvedCatId] || 0) + amt;
    }
  }

  return {
    prevIncome: prevIncome,
    currIncome: currIncome,
    cardSpent: cardSpent,
    bankSpent: bankSpent,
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
