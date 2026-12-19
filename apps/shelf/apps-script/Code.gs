/**
 * Shelf — Personal Reading Library Google Apps Script v2
 * Single-user, 2-way Google Sheets backend + External AI Recommender Agent API.
 *
 * Setup / Upgrade Steps:
 * 1. Open Extensions -> Apps Script -> paste this file into Code.gs -> Save.
 * 2. Ensure Project Settings -> Script Properties has `API_KEY`.
 * 3. Select `setupSheetSchema` and click Run once (safely adds `Recommendations` tab + 2027 challenge).
 * 4. Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy.
 *
 * External Curator Agent Endpoints:
 *   GET  ?action=agent_context&key=API_KEY
 *        -> Compact LLM-ready reading history, ratings, preferences, active goals & past picks.
 *   POST { key, action: "replace_month_recommendations", payload: { month: "2027-01", recommendations: [...] } }
 *        -> Publishes monthly recommendations directly into the `Recommendations` tab.
 */

const CACHE_TTL_SECONDS = 300; // 5 minutes versioned cache

const BOOKS_HEADERS = [
  'ID',
  'Title',
  'Subtitle',
  'Authors',
  'ISBN10',
  'ISBN13',
  'OpenLibrary Key',
  'GoogleBooks ID',
  'Cover URL',
  'Description',
  'Page Count',
  'Duration Minutes',
  'Published Year',
  'Publisher',
  'Genres',
  'Language',
  'Status',
  'Format',
  'Owned',
  'Current Page',
  'Progress Percent',
  'Rating',
  'Sub Ratings JSON',
  'Mood Tags',
  'Review',
  'Source Note',
  'Favorite',
  'Read Cycles JSON',
  'List IDs',
  'Added At',
  'Updated At',
];

const LISTS_HEADERS = [
  'ID',
  'Name',
  'Description',
  'Icon',
  'Ranked',
  'Book IDs',
  'Created At',
  'Updated At',
];

const SESSIONS_HEADERS = [
  'ID',
  'Book ID',
  'Date',
  'Pages Read',
  'Minutes Read',
  'Start Page',
  'End Page',
  'Note',
  'Created At',
];

const QUOTES_HEADERS = [
  'ID',
  'Book ID',
  'Text',
  'Page',
  'Chapter',
  'Reflection',
  'Created At',
];

const CHALLENGES_HEADERS = [
  'ID',
  'Year',
  'Target Books',
  'Target Pages',
  'Daily Pages Goal',
  'Daily Minutes Goal',
  'Updated At',
];

const GOALS_HEADERS = [
  'ID',
  'Year',
  'Title',
  'Description',
  'Type',
  'Rule JSON',
  'Prompts JSON',
  'Created At',
  'Updated At',
];

const SETTINGS_HEADERS = ['Key', 'Value'];

const RECOMMENDATIONS_HEADERS = [
  'ID',
  'Month',
  'Title',
  'Subtitle',
  'Authors',
  'ISBN13',
  'Cover URL',
  'Page Count',
  'Published Year',
  'Genres',
  'Mood Tags',
  'Pitch',
  'Match Reason',
  'Matched Challenge',
  'Priority',
  'Status',
  'Source Agent',
  'Book ID',
  'Created At',
  'Updated At',
];

// ============================================================================
// ONE-CLICK SCHEMA SETUP (Run once from Apps Script Editor)
// ============================================================================

function setupSheetSchema() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  ensureSheetWithHeaders(ss, 'Books', BOOKS_HEADERS);
  const listsSheet = ensureSheetWithHeaders(ss, 'Lists', LISTS_HEADERS);
  ensureSheetWithHeaders(ss, 'Sessions', SESSIONS_HEADERS);
  ensureSheetWithHeaders(ss, 'Quotes', QUOTES_HEADERS);
  const challengesSheet = ensureSheetWithHeaders(ss, 'Challenges', CHALLENGES_HEADERS);
  ensureSheetWithHeaders(ss, 'Goals', GOALS_HEADERS);
  ensureSheetWithHeaders(ss, 'Recommendations', RECOMMENDATIONS_HEADERS);
  const settingsSheet = ensureSheetWithHeaders(ss, 'Settings', SETTINGS_HEADERS);

  // Upsert default settings without overwriting existing user preferences
  const defaultSettings = [
    ['USER_NAME', 'Barath'],
    ['THEME', 'light'],
    ['DEFAULT_FORMAT', 'physical'],
    ['SHOW_SUB_RATINGS', 'TRUE'],
    ['SEARCH_LANGUAGE', 'en'],
  ];
  const sHeaders = getHeaders(settingsSheet, Math.max(2, settingsSheet.getLastColumn()));
  defaultSettings.forEach(function (pair) {
    if (!findRowByColumn(settingsSheet, sHeaders, 'Key', pair[0])) {
      settingsSheet.appendRow(pair);
    }
  });

  // Seed current year & next year (e.g. 2026 & 2027) challenges if missing
  const nowYear = new Date().getFullYear();
  const cHeaders = getHeaders(challengesSheet, Math.max(CHALLENGES_HEADERS.length, challengesSheet.getLastColumn()));
  [nowYear, nowYear + 1].forEach(function (yr) {
    const id = 'chal-' + yr;
    if (!findRowByColumn(challengesSheet, cHeaders, 'ID', id)) {
      challengesSheet.appendRow([id, yr, 24, 8000, 25, 30, new Date().toISOString()]);
    }
  });

  // Seed one starter list if Lists sheet is empty
  if (listsSheet.getLastRow() < 2) {
    const nowIso = new Date().toISOString();
    listsSheet.appendRow([
      'list-favorites',
      'All-Time Favorites',
      'Books that stayed with me long after the final page',
      'sparkles',
      'TRUE',
      '[]',
      nowIso,
      nowIso,
    ]);
  }

  bumpCacheVersion();
  Logger.log('Shelf Google Sheet schema setup completed.');
}

// ============================================================================
// HTTP GET (VERSIONED CACHING)
// ============================================================================

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (!isAuthorized(params.key)) {
      return jsonResponse({ error: 'Unauthorized' });
    }

    const action = params.action || 'bootstrap';
    const forceRefresh = params.refresh === '1' || params.refresh === 'true';

    const cache = CacheService.getScriptCache();
    const cacheVer = getCacheVersion();
    const cacheKey = 'shelf_v' + cacheVer + '_' + action;

    if (!forceRefresh) {
      const cached = cache.get(cacheKey);
      if (cached) {
        return ContentService.createTextOutput(cached).setMimeType(ContentService.MimeType.JSON);
      }
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let result;
    if (action === 'ping') {
      result = { ok: true, spreadsheetName: ss.getName(), updatedAt: new Date().toISOString() };
    } else if (action === 'agent_context') {
      result = buildAgentContext(ss);
    } else {
      result = getBootstrapData(ss);
    }

    const json = JSON.stringify(result);
    if (json.length < 95000) {
      cache.put(cacheKey, json, CACHE_TTL_SECONDS);
    }
    return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return jsonResponse({ error: err && err.message ? err.message : String(err) });
  }
}

// ============================================================================
// HTTP POST (LOCKED WRITES + CACHE INVALIDATION)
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
      case 'upsert_book':
        result = handleUpsertBook(ss, payload);
        break;
      case 'delete_book':
        result = handleDeleteById(ss, 'Books', payload.id);
        break;
      case 'upsert_list':
        result = handleUpsertList(ss, payload);
        break;
      case 'delete_list':
        result = handleDeleteById(ss, 'Lists', payload.id);
        break;
      case 'create_session':
        result = handleUpsertSession(ss, payload);
        break;
      case 'delete_session':
        result = handleDeleteById(ss, 'Sessions', payload.id);
        break;
      case 'upsert_quote':
        result = handleUpsertQuote(ss, payload);
        break;
      case 'delete_quote':
        result = handleDeleteById(ss, 'Quotes', payload.id);
        break;
      case 'upsert_challenge':
        result = handleUpsertChallenge(ss, payload);
        break;
      case 'upsert_goal':
        result = handleUpsertGoal(ss, payload);
        break;
      case 'delete_goal':
        result = handleDeleteById(ss, 'Goals', payload.id);
        break;
      case 'upsert_recommendation':
        result = handleUpsertRecommendation(ss, payload);
        break;
      case 'delete_recommendation':
        result = handleDeleteById(ss, 'Recommendations', payload.id);
        break;
      case 'replace_month_recommendations':
        result = handleReplaceMonthRecommendations(ss, payload);
        break;
      case 'update_settings':
        result = handleUpdateSettings(ss, payload);
        break;
      case 'bulk_import':
        result = handleBulkImport(ss, payload);
        break;
      default:
        return jsonResponse({ error: 'Unknown action: ' + action });
    }

    bumpCacheVersion();
    return jsonResponse({ ok: true, result: result, updatedAt: new Date().toISOString() });
  } catch (err) {
    return jsonResponse({ error: err && err.message ? err.message : String(err) });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {}
  }
}

// ============================================================================
// BOOTSTRAP READ
// ============================================================================

function getBootstrapData(ss) {
  return {
    spreadsheetName: ss.getName(),
    updatedAt: new Date().toISOString(),
    books: readSheetAsObjects(ss, 'Books').map(deserializeBookRow),
    lists: readSheetAsObjects(ss, 'Lists').map(deserializeListRow),
    sessions: readSheetAsObjects(ss, 'Sessions').map(deserializeSessionRow),
    quotes: readSheetAsObjects(ss, 'Quotes').map(deserializeQuoteRow),
    challenges: readSheetAsObjects(ss, 'Challenges').map(deserializeChallengeRow),
    goals: readSheetAsObjects(ss, 'Goals').map(deserializeGoalRow),
    recommendations: readSheetAsObjects(ss, 'Recommendations').map(deserializeRecommendationRow),
    settings: readSettingsMap(ss),
  };
}

/**
 * Compact LLM-ready context payload for an external recommendation agent.
 * Call: GET <WEB_APP_URL>?action=agent_context&key=<API_KEY>
 */
function buildAgentContext(ss) {
  const data = getBootstrapData(ss);
  const now = new Date();
  const currentMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');

  const genreCounts = {};
  const moodCounts = {};
  const lovedBooks = [];
  const dislikedBooks = [];
  const currentlyReading = [];
  const wantToRead = [];
  const finishedHistory = [];

  data.books.forEach(function (b) {
    const compact = {
      title: b.title,
      authors: b.authors,
      isbn13: b.isbn13,
      rating: b.rating,
      genres: b.genres,
      moodTags: b.moodTags,
      pageCount: b.pageCount,
      publishedYear: b.publishedYear,
      format: b.format,
      owned: b.owned,
      review: b.review,
    };

    if (b.status === 'currently_reading') currentlyReading.push(compact);
    else if (b.status === 'want_to_read') wantToRead.push(compact);
    else if (b.status === 'finished') finishedHistory.push(compact);

    if (b.rating && b.rating >= 4) {
      lovedBooks.push(compact);
      (b.genres || []).forEach(function (g) { genreCounts[g] = (genreCounts[g] || 0) + 1; });
      (b.moodTags || []).forEach(function (m) { moodCounts[m] = (moodCounts[m] || 0) + 1; });
    } else if ((b.rating && b.rating <= 2.5) || b.status === 'dnf') {
      dislikedBooks.push(compact);
    }
  });

  return {
    generatedAt: now.toISOString(),
    userName: data.settings.userName || 'Barath',
    currentMonth: currentMonth,
    instructions:
      'Use this reading history and active challenges to suggest 3-6 personalized books for the target month. Avoid repeating books already in finishedHistory, currentlyReading, wantToRead, or dismissed recommendations. Write back via POST action "replace_month_recommendations" or append to the Recommendations sheet tab.',
    tasteProfile: {
      topGenres: Object.keys(genreCounts).sort(function (a, b) { return genreCounts[b] - genreCounts[a]; }).slice(0, 8),
      topMoods: Object.keys(moodCounts).sort(function (a, b) { return moodCounts[b] - moodCounts[a]; }).slice(0, 8),
      lovedBooks: lovedBooks,
      dislikedOrDnf: dislikedBooks,
    },
    currentlyReading: currentlyReading,
    wantToRead: wantToRead,
    finishedHistory: finishedHistory,
    lists: data.lists.map(function (l) { return { name: l.name, description: l.description, count: (l.bookIds || []).length }; }),
    challenges: data.challenges,
    goals: data.goals,
    recentQuotes: data.quotes.slice(0, 10).map(function (q) { return { text: q.text, reflection: q.reflection }; }),
    pastRecommendations: data.recommendations.map(function (r) {
      return { month: r.month, title: r.title, authors: r.authors, status: r.status };
    }),
  };
}

// ============================================================================
// WRITE HANDLERS
// ============================================================================

function handleUpsertBook(ss, book) {
  const sheet = ensureSheetWithHeaders(ss, 'Books', BOOKS_HEADERS);
  const rowValues = [
    book.id,
    book.title || '',
    book.subtitle || '',
    JSON.stringify(book.authors || []),
    book.isbn10 || '',
    book.isbn13 || '',
    book.openLibraryKey || '',
    book.googleBooksId || '',
    book.coverUrl || '',
    book.description || '',
    book.pageCount != null ? Number(book.pageCount) : '',
    book.durationMinutes != null ? Number(book.durationMinutes) : '',
    book.publishedYear != null ? Number(book.publishedYear) : '',
    book.publisher || '',
    JSON.stringify(book.genres || []),
    book.language || '',
    book.status || 'want_to_read',
    book.format || 'physical',
    book.owned ? 'TRUE' : 'FALSE',
    Number(book.currentPage) || 0,
    Number(book.progressPercent) || 0,
    book.rating != null ? Number(book.rating) : '',
    book.subRatings ? JSON.stringify(book.subRatings) : '',
    JSON.stringify(book.moodTags || []),
    book.review || '',
    book.sourceNote || '',
    book.favorite ? 'TRUE' : 'FALSE',
    JSON.stringify(book.readCycles || []),
    JSON.stringify(book.listIds || []),
    book.addedAt || new Date().toISOString(),
    book.updatedAt || new Date().toISOString(),
  ];
  upsertRowById(sheet, BOOKS_HEADERS, book.id, rowValues);
  return { id: book.id };
}

function handleUpsertList(ss, list) {
  const sheet = ensureSheetWithHeaders(ss, 'Lists', LISTS_HEADERS);
  const rowValues = [
    list.id,
    list.name || '',
    list.description || '',
    list.icon || 'bookmark',
    list.ranked ? 'TRUE' : 'FALSE',
    JSON.stringify(list.bookIds || []),
    list.createdAt || new Date().toISOString(),
    list.updatedAt || new Date().toISOString(),
  ];
  upsertRowById(sheet, LISTS_HEADERS, list.id, rowValues);
  return { id: list.id };
}

function handleUpsertSession(ss, session) {
  const sheet = ensureSheetWithHeaders(ss, 'Sessions', SESSIONS_HEADERS);
  const dateStr = session.date ? String(session.date).slice(0, 10) : '';
  const rowValues = [
    session.id,
    session.bookId || '',
    dateStr ? "'" + dateStr : '',
    Number(session.pagesRead) || 0,
    session.minutesRead != null ? Number(session.minutesRead) : '',
    session.startPage != null ? Number(session.startPage) : '',
    session.endPage != null ? Number(session.endPage) : '',
    session.note || '',
    session.createdAt || new Date().toISOString(),
  ];
  upsertRowById(sheet, SESSIONS_HEADERS, session.id, rowValues);
  return { id: session.id };
}

function handleUpsertQuote(ss, quote) {
  const sheet = ensureSheetWithHeaders(ss, 'Quotes', QUOTES_HEADERS);
  const rowValues = [
    quote.id,
    quote.bookId || '',
    quote.text || '',
    quote.page != null ? Number(quote.page) : '',
    quote.chapter || '',
    quote.reflection || '',
    quote.createdAt || new Date().toISOString(),
  ];
  upsertRowById(sheet, QUOTES_HEADERS, quote.id, rowValues);
  return { id: quote.id };
}

function handleUpsertChallenge(ss, challenge) {
  const sheet = ensureSheetWithHeaders(ss, 'Challenges', CHALLENGES_HEADERS);
  const id = challenge.id || 'chal-' + challenge.year;
  const rowValues = [
    id,
    Number(challenge.year),
    Number(challenge.targetBooks) || 12,
    challenge.targetPages != null ? Number(challenge.targetPages) : '',
    challenge.dailyPagesGoal != null ? Number(challenge.dailyPagesGoal) : '',
    challenge.dailyMinutesGoal != null ? Number(challenge.dailyMinutesGoal) : '',
    challenge.updatedAt || new Date().toISOString(),
  ];
  upsertRowById(sheet, CHALLENGES_HEADERS, id, rowValues);
  return { id: id };
}

function handleUpsertGoal(ss, goal) {
  const sheet = ensureSheetWithHeaders(ss, 'Goals', GOALS_HEADERS);
  const rowValues = [
    goal.id,
    Number(goal.year),
    goal.title || '',
    goal.description || '',
    goal.type || 'rule',
    goal.rule ? JSON.stringify(goal.rule) : '',
    goal.prompts ? JSON.stringify(goal.prompts) : '',
    goal.createdAt || new Date().toISOString(),
    goal.updatedAt || new Date().toISOString(),
  ];
  upsertRowById(sheet, GOALS_HEADERS, goal.id, rowValues);
  return { id: goal.id };
}

function handleUpsertRecommendation(ss, rec) {
  const sheet = ensureSheetWithHeaders(ss, 'Recommendations', RECOMMENDATIONS_HEADERS);
  const nowIso = new Date().toISOString();
  const id = rec.id || 'rec-' + nowIso.replace(/[^0-9]/g, '').slice(-8) + '-' + Math.floor(Math.random() * 1000);
  const month = rec.month || nowIso.slice(0, 7);
  const authorsVal = Array.isArray(rec.authors) ? JSON.stringify(rec.authors) : String(rec.authors || '');
  const genresVal = Array.isArray(rec.genres) ? JSON.stringify(rec.genres) : String(rec.genres || '');
  const moodsVal = Array.isArray(rec.moodTags) ? JSON.stringify(rec.moodTags) : String(rec.moodTags || '');

  const rowValues = [
    id,
    "'" + month, // Keep as plain text so Sheets never auto-converts YYYY-MM to a Date
    rec.title || '',
    rec.subtitle || '',
    authorsVal,
    rec.isbn13 || '',
    rec.coverUrl || '',
    rec.pageCount != null ? Number(rec.pageCount) : '',
    rec.publishedYear != null ? Number(rec.publishedYear) : '',
    genresVal,
    moodsVal,
    rec.pitch || '',
    rec.matchReason || '',
    rec.matchedChallenge || '',
    rec.priority != null ? Number(rec.priority) : 1,
    rec.status || 'suggested',
    rec.sourceAgent || 'Curator Agent',
    rec.bookId || '',
    rec.createdAt || nowIso,
    rec.updatedAt || nowIso,
  ];
  upsertRowById(sheet, RECOMMENDATIONS_HEADERS, id, rowValues);
  return { id: id, month: month };
}

function handleReplaceMonthRecommendations(ss, payload) {
  const sheet = ensureSheetWithHeaders(ss, 'Recommendations', RECOMMENDATIONS_HEADERS);
  const month = String(payload.month || new Date().toISOString().slice(0, 7)).trim();
  const incoming = Array.isArray(payload.recommendations) ? payload.recommendations : [];

  // Delete existing rows for this month (bottom-up so row indices stay valid)
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const tz = ss.getSpreadsheetTimeZone() || 'Asia/Kolkata';
    const headers = getHeaders(sheet, sheet.getLastColumn());
    const monthIdx = headers.indexOf('Month');
    if (monthIdx >= 0) {
      const monthVals = sheet.getRange(2, monthIdx + 1, lastRow - 1, 1).getValues();
      for (let i = monthVals.length - 1; i >= 0; i--) {
        const cellVal = monthVals[i][0];
        const normalizedCell =
          cellVal instanceof Date
            ? Utilities.formatDate(cellVal, tz, 'yyyy-MM')
            : String(cellVal || '').trim().slice(0, 7);
        if (normalizedCell === month) {
          sheet.deleteRow(i + 2);
        }
      }
    }
  }

  incoming.forEach(function (rec, idx) {
    handleUpsertRecommendation(ss, Object.assign({}, rec, { month: month, priority: rec.priority || idx + 1 }));
  });

  return { month: month, count: incoming.length };
}

function handleUpdateSettings(ss, settings) {
  const sheet = ensureSheetWithHeaders(ss, 'Settings', SETTINGS_HEADERS);
  const headers = getHeaders(sheet, Math.max(2, sheet.getLastColumn()));
  const pairs = [
    ['USER_NAME', settings.userName || 'Barath'],
    ['THEME', settings.theme || 'light'],
    ['DEFAULT_FORMAT', settings.defaultFormat || 'physical'],
    ['SHOW_SUB_RATINGS', settings.showSubRatings ? 'TRUE' : 'FALSE'],
    ['SEARCH_LANGUAGE', settings.searchLanguage || 'en'],
  ];

  pairs.forEach(function (pair) {
    const existingRow = findRowByColumn(sheet, headers, 'Key', pair[0]);
    if (existingRow) {
      sheet.getRange(existingRow, 2).setValue(pair[1]);
    } else {
      sheet.appendRow(pair);
    }
  });
  return { updated: true };
}

function handleDeleteById(ss, sheetName, id) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || !id) return { deleted: false };
  const headers = getHeaders(sheet, sheet.getLastColumn());
  const rowNum = findRowByColumn(sheet, headers, 'ID', String(id));
  if (rowNum) {
    sheet.deleteRow(rowNum);
    return { deleted: true, id: id };
  }
  return { deleted: false, id: id };
}

function handleBulkImport(ss, payload) {
  const books = Array.isArray(payload.books) ? payload.books : [];
  const lists = Array.isArray(payload.lists) ? payload.lists : [];
  const sessions = Array.isArray(payload.sessions) ? payload.sessions : [];
  const quotes = Array.isArray(payload.quotes) ? payload.quotes : [];
  const challenges = Array.isArray(payload.challenges) ? payload.challenges : [];
  const goals = Array.isArray(payload.goals) ? payload.goals : [];
  const recommendations = Array.isArray(payload.recommendations) ? payload.recommendations : [];

  books.forEach(function (b) { handleUpsertBook(ss, b); });
  lists.forEach(function (l) { handleUpsertList(ss, l); });
  sessions.forEach(function (s) { handleUpsertSession(ss, s); });
  quotes.forEach(function (q) { handleUpsertQuote(ss, q); });
  challenges.forEach(function (c) { handleUpsertChallenge(ss, c); });
  goals.forEach(function (g) { handleUpsertGoal(ss, g); });
  recommendations.forEach(function (r) { handleUpsertRecommendation(ss, r); });
  if (payload.settings) {
    handleUpdateSettings(ss, payload.settings);
  }

  return {
    importedBooks: books.length,
    importedLists: lists.length,
    importedSessions: sessions.length,
    importedQuotes: quotes.length,
  };
}

// ============================================================================
// DESERIALIZERS
// ============================================================================

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(String(raw));
  } catch (_) {
    return fallback;
  }
}

/**
 * Accepts either a JSON array (["Sci-Fi", "Fiction"]) OR a plain comma-separated string ("Sci-Fi, Fiction")
 * so external AI agents writing directly to Google Sheets work effortlessly.
 */
function parseFlexibleList(raw, fallback) {
  if (!raw) return fallback;
  if (Array.isArray(raw)) return raw;
  const str = String(raw).trim();
  if (!str) return fallback;
  if (str.charAt(0) === '[') {
    const parsed = parseJsonSafe(str, null);
    if (Array.isArray(parsed)) return parsed;
  }
  return str
    .split(',')
    .map(function (s) { return s.trim(); })
    .filter(Boolean);
}

function toBool(raw) {
  return raw === true || String(raw).toUpperCase() === 'TRUE';
}

function toOptionalNum(raw) {
  if (raw === '' || raw === null || raw === undefined) return undefined;
  const n = Number(raw);
  return isNaN(n) ? undefined : n;
}

function deserializeBookRow(r) {
  return {
    id: String(r['ID'] || ''),
    title: String(r['Title'] || ''),
    subtitle: r['Subtitle'] ? String(r['Subtitle']) : undefined,
    authors: parseJsonSafe(r['Authors'], ['Unknown Author']),
    isbn10: r['ISBN10'] ? String(r['ISBN10']) : undefined,
    isbn13: r['ISBN13'] ? String(r['ISBN13']) : undefined,
    openLibraryKey: r['OpenLibrary Key'] ? String(r['OpenLibrary Key']) : undefined,
    googleBooksId: r['GoogleBooks ID'] ? String(r['GoogleBooks ID']) : undefined,
    coverUrl: r['Cover URL'] ? String(r['Cover URL']) : undefined,
    description: r['Description'] ? String(r['Description']) : undefined,
    pageCount: toOptionalNum(r['Page Count']),
    durationMinutes: toOptionalNum(r['Duration Minutes']),
    publishedYear: toOptionalNum(r['Published Year']),
    publisher: r['Publisher'] ? String(r['Publisher']) : undefined,
    genres: parseJsonSafe(r['Genres'], []),
    language: r['Language'] ? String(r['Language']) : undefined,
    status: String(r['Status'] || 'want_to_read'),
    format: String(r['Format'] || 'physical'),
    owned: toBool(r['Owned']),
    currentPage: Number(r['Current Page']) || 0,
    progressPercent: Number(r['Progress Percent']) || 0,
    rating: toOptionalNum(r['Rating']),
    subRatings: parseJsonSafe(r['Sub Ratings JSON'], undefined),
    moodTags: parseJsonSafe(r['Mood Tags'], []),
    review: r['Review'] ? String(r['Review']) : undefined,
    sourceNote: r['Source Note'] ? String(r['Source Note']) : undefined,
    favorite: toBool(r['Favorite']),
    readCycles: parseJsonSafe(r['Read Cycles JSON'], []),
    listIds: parseJsonSafe(r['List IDs'], []),
    addedAt: String(r['Added At'] || new Date().toISOString()),
    updatedAt: String(r['Updated At'] || new Date().toISOString()),
  };
}

function deserializeListRow(r) {
  return {
    id: String(r['ID'] || ''),
    name: String(r['Name'] || ''),
    description: r['Description'] ? String(r['Description']) : undefined,
    icon: r['Icon'] ? String(r['Icon']) : 'bookmark',
    ranked: toBool(r['Ranked']),
    bookIds: parseJsonSafe(r['Book IDs'], []),
    createdAt: String(r['Created At'] || new Date().toISOString()),
    updatedAt: String(r['Updated At'] || new Date().toISOString()),
  };
}

function deserializeSessionRow(r) {
  return {
    id: String(r['ID'] || ''),
    bookId: String(r['Book ID'] || ''),
    date: String(r['Date'] || '').replace(/^'/, '').slice(0, 10),
    pagesRead: Number(r['Pages Read']) || 0,
    minutesRead: toOptionalNum(r['Minutes Read']),
    startPage: toOptionalNum(r['Start Page']),
    endPage: toOptionalNum(r['End Page']),
    note: r['Note'] ? String(r['Note']) : undefined,
    createdAt: String(r['Created At'] || new Date().toISOString()),
  };
}

function deserializeQuoteRow(r) {
  return {
    id: String(r['ID'] || ''),
    bookId: String(r['Book ID'] || ''),
    text: String(r['Text'] || ''),
    page: toOptionalNum(r['Page']),
    chapter: r['Chapter'] ? String(r['Chapter']) : undefined,
    reflection: r['Reflection'] ? String(r['Reflection']) : undefined,
    createdAt: String(r['Created At'] || new Date().toISOString()),
  };
}

function deserializeChallengeRow(r) {
  return {
    id: String(r['ID'] || 'chal-' + r['Year']),
    year: Number(r['Year']) || new Date().getFullYear(),
    targetBooks: Number(r['Target Books']) || 12,
    targetPages: toOptionalNum(r['Target Pages']),
    dailyPagesGoal: toOptionalNum(r['Daily Pages Goal']),
    dailyMinutesGoal: toOptionalNum(r['Daily Minutes Goal']),
    updatedAt: String(r['Updated At'] || new Date().toISOString()),
  };
}

function deserializeGoalRow(r) {
  return {
    id: String(r['ID'] || ''),
    year: Number(r['Year']) || new Date().getFullYear(),
    title: String(r['Title'] || ''),
    description: r['Description'] ? String(r['Description']) : undefined,
    type: String(r['Type'] || 'rule'),
    rule: parseJsonSafe(r['Rule JSON'], undefined),
    prompts: parseJsonSafe(r['Prompts JSON'], undefined),
    createdAt: String(r['Created At'] || new Date().toISOString()),
    updatedAt: String(r['Updated At'] || new Date().toISOString()),
  };
}

function deserializeRecommendationRow(r, idx) {
  const isbn13 = r['ISBN13'] ? String(r['ISBN13']).replace(/[^0-9X]/gi, '') : undefined;
  const rawCover = r['Cover URL'] ? String(r['Cover URL']).trim() : '';
  const coverUrl =
    rawCover || (isbn13 ? 'https://covers.openlibrary.org/b/isbn/' + isbn13 + '-L.jpg?default=false' : undefined);
  const rawMonth = r['Month'] ? String(r['Month']).replace(/^'/, '').trim().slice(0, 7) : new Date().toISOString().slice(0, 7);

  return {
    id: String(r['ID'] || 'rec-sheet-' + (idx + 1)),
    month: rawMonth,
    title: String(r['Title'] || ''),
    subtitle: r['Subtitle'] ? String(r['Subtitle']) : undefined,
    authors: parseFlexibleList(r['Authors'], ['Unknown Author']),
    isbn13: isbn13,
    coverUrl: coverUrl,
    pageCount: toOptionalNum(r['Page Count']),
    publishedYear: toOptionalNum(r['Published Year']),
    genres: parseFlexibleList(r['Genres'], []),
    moodTags: parseFlexibleList(r['Mood Tags'], []),
    pitch: r['Pitch'] ? String(r['Pitch']) : undefined,
    matchReason: r['Match Reason'] ? String(r['Match Reason']) : undefined,
    matchedChallenge: r['Matched Challenge'] ? String(r['Matched Challenge']) : undefined,
    priority: toOptionalNum(r['Priority']) || idx + 1,
    status: String(r['Status'] || 'suggested'),
    sourceAgent: r['Source Agent'] ? String(r['Source Agent']) : 'Curator Agent',
    bookId: r['Book ID'] ? String(r['Book ID']) : undefined,
    createdAt: String(r['Created At'] || new Date().toISOString()),
    updatedAt: String(r['Updated At'] || new Date().toISOString()),
  };
}

function readSettingsMap(ss) {
  const rows = readSheetAsObjects(ss, 'Settings');
  const map = {};
  rows.forEach(function (r) {
    if (r['Key']) map[String(r['Key'])] = r['Value'];
  });
  return {
    userName: String(map['USER_NAME'] || 'Barath'),
    theme: String(map['THEME'] || 'light'),
    defaultFormat: String(map['DEFAULT_FORMAT'] || 'physical'),
    showSubRatings: map['SHOW_SUB_RATINGS'] === undefined ? true : toBool(map['SHOW_SUB_RATINGS']),
    searchLanguage: String(map['SEARCH_LANGUAGE'] || 'en'),
  };
}

// ============================================================================
// SHEET & AUTH HELPERS
// ============================================================================

function isAuthorized(providedKey) {
  const expected = PropertiesService.getScriptProperties().getProperty('API_KEY');
  if (!expected) return false;
  return String(providedKey || '').trim() === String(expected).trim();
}

function getCacheVersion() {
  const props = PropertiesService.getScriptProperties();
  return props.getProperty('SHELF_CACHE_VER') || '1';
}

function bumpCacheVersion() {
  const props = PropertiesService.getScriptProperties();
  const next = String((Number(props.getProperty('SHELF_CACHE_VER')) || 1) + 1);
  props.setProperty('SHELF_CACHE_VER', next);
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function ensureSheetWithHeaders(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    return sheet;
  }

  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return sheet;
  }

  const existing = getHeaders(sheet, lastCol);
  headers.forEach(function (h) {
    if (existing.indexOf(h) === -1) {
      const nextCol = sheet.getLastColumn() + 1;
      sheet.getRange(1, nextCol).setValue(h).setFontWeight('bold');
    }
  });
  return sheet;
}

function getHeaders(sheet, lastCol) {
  if (lastCol < 1) return [];
  return sheet
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map(function (h) {
      return String(h || '').trim();
    });
}

function readSheetAsObjects(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const tz = ss.getSpreadsheetTimeZone() || 'Asia/Kolkata';
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  const headers = getHeaders(sheet, lastCol);
  const values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  const out = [];
  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const obj = {};
    let hasContent = false;
    for (let j = 0; j < headers.length; j++) {
      const key = headers[j];
      if (!key) continue;
      let val = row[j];
      if (val instanceof Date) {
        // Format date-only / month-only columns in the spreadsheet's local timezone
        // so e.g. 2026-12-01 00:00 IST never shifts to 2026-11-30T18:30Z (November!)
        if (key === 'Month') {
          val = Utilities.formatDate(val, tz, 'yyyy-MM');
        } else if (key === 'Date') {
          val = Utilities.formatDate(val, tz, 'yyyy-MM-dd');
        } else {
          val = val.toISOString();
        }
      }
      if (val !== '' && val !== null && val !== undefined) hasContent = true;
      obj[key] = val;
    }
    if (hasContent) out.push(obj);
  }
  return out;
}

function findRowByColumn(sheet, headers, colName, value) {
  const colIdx = headers.indexOf(colName);
  if (colIdx < 0 || sheet.getLastRow() < 2) return null;
  const colValues = sheet.getRange(2, colIdx + 1, sheet.getLastRow() - 1, 1).getValues();
  const target = String(value);
  for (let i = 0; i < colValues.length; i++) {
    if (String(colValues[i][0]) === target) {
      return i + 2;
    }
  }
  return null;
}

function upsertRowById(sheet, expectedHeaders, id, rowValues) {
  const headers = getHeaders(sheet, Math.max(expectedHeaders.length, sheet.getLastColumn()));
  const existingRow = findRowByColumn(sheet, headers, 'ID', String(id));
  if (existingRow) {
    sheet.getRange(existingRow, 1, 1, rowValues.length).setValues([rowValues]);
  } else {
    sheet.appendRow(rowValues);
  }
}
