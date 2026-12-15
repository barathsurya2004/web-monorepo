// Variables used by Scriptable.
// These must be at the top of the file to be recognized by Scriptable.
// icon-color: purple; icon-glyph: chart-pie;

/**
 * Penne Budget Widget v3 (iOS Scriptable — Small & Medium)
 * Connects directly to Google Sheets via Apps Script v4 (no custom backend / ngrok).
 * Glass-safe: hierarchy by brightness, size, and glyphs (not hue alone).
 *
 * First-time Setup:
 * 1. Paste this script into Scriptable and tap Run (▶) inside the app.
 * 2. Enter your Apps Script Web App URL (/exec) and Access Key (API_KEY) when prompted.
 *    Both are stored securely in your iOS Keychain (never hardcoded in the script).
 * 3. Add a Small or Medium Scriptable widget to your Home Screen and select this script.
 *
 * Optional Widget Parameter (JSON):
 * - { "mode": "monthly_setting" }  -> Use Settings.MONTHLY_BUDGET_INR instead of sum of envelope budgets
 * - { "dashboardUrl": "https://..." } -> Tap widget to open your deployed Penne dashboard
 * - "reset" -> Clear saved Keychain credentials on next in-app run
 */

// ==========================================
// CONFIG & KEYCHAIN KEYS
// ==========================================
const KEYCHAIN_URL_KEY = "PENNE_APPS_SCRIPT_URL";
const KEYCHAIN_API_KEY = "PENNE_API_KEY";
const CACHE_FILE = "penne_budget_widget_v3_cache.json";
const REFRESH_MINUTES = 15;

// Text brightness tiers survive iOS clear/tinted widget modes
const THEME = {
  bgTop: "#221E45",
  bgBottom: "#0D0B20",
  white: "#FFFFFF",
  mint: "#A8E6CF",
  coral: "#FFB5A7",
  peach: "#FBD8B3",
  lavender: "#C8B6FF"
};
const ALPHA = { primary: 1, secondary: 0.72, tertiary: 0.55 };

// ==========================================
// CACHE & KEYCHAIN HELPERS
// ==========================================
function getCachePath() {
  const fm = FileManager.local();
  return fm.joinPath(fm.documentsDirectory(), CACHE_FILE);
}

function saveCache(data) {
  try {
    FileManager.local().writeString(getCachePath(), JSON.stringify(data));
  } catch (err) {
    console.warn("cache write: " + err);
  }
}

function readCache() {
  try {
    const fm = FileManager.local();
    const path = getCachePath();
    if (fm.fileExists(path)) return JSON.parse(fm.readString(path));
  } catch (err) {
    console.warn("cache read: " + err);
  }
  return null;
}

function getKeychainValue(key) {
  try {
    if (Keychain.contains(key)) {
      const v = Keychain.get(key);
      return v && v.trim() ? v.trim() : null;
    }
  } catch (err) {
    console.warn("keychain read: " + err);
  }
  return null;
}

async function resolveCredentials(paramObj) {
  if (paramObj.reset) {
    try { Keychain.remove(KEYCHAIN_URL_KEY); } catch (_e) {}
    try { Keychain.remove(KEYCHAIN_API_KEY); } catch (_e) {}
  }

  let url = paramObj.url || getKeychainValue(KEYCHAIN_URL_KEY);
  let apiKey = paramObj.key || getKeychainValue(KEYCHAIN_API_KEY);

  // Prompt interactively if running inside Scriptable app and credentials aren't saved yet
  if ((!url || !apiKey) && !config.runsInWidget) {
    const alert = new Alert();
    alert.title = "Penne Vault Setup";
    alert.message = "Enter your Google Apps Script Web App URL (/exec) and Access Key. Saved securely in iOS Keychain.";
    alert.addTextField("https://script.google.com/macros/s/.../exec", url || "");
    alert.addSecureTextField("Access Key (API_KEY)", apiKey || "");
    alert.addAction("Save");
    alert.addCancelAction("Cancel");

    const idx = await alert.presentAlert();
    if (idx === 0) {
      url = (alert.textFieldValue(0) || "").trim();
      apiKey = (alert.textFieldValue(1) || "").trim();
      if (url) Keychain.set(KEYCHAIN_URL_KEY, url);
      if (apiKey) Keychain.set(KEYCHAIN_API_KEY, apiKey);
    }
  }

  return { url, apiKey };
}

// ==========================================
// FORMATTING & MATH HELPERS
// ==========================================
function formatINR(amount) {
  if (amount === undefined || amount === null || isNaN(amount)) return "₹0";
  const neg = amount < 0;
  const abs = Math.round(Math.abs(amount));
  return `${neg ? "-" : ""}₹${abs.toLocaleString("en-IN")}`;
}

function formatShort(amount) {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 10000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return formatINR(amount);
}

function normalizeBudgetToMonthly(amount, cadence) {
  if (!amount || amount <= 0) return 0;
  const norm = String(cadence || "monthly").toLowerCase().trim();
  if (norm.startsWith("dai") || norm.startsWith("day")) return amount * 30;
  if (norm.includes("biweek") || norm.includes("fortnight")) return amount * 2;
  if (norm.startsWith("week")) return amount * 4;
  if (norm.startsWith("quarter")) return amount / 3;
  if (norm.startsWith("year") || norm.startsWith("annual")) return amount / 12;
  return amount;
}

function daysLeftInMonth() {
  const now = new Date();
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Math.max(1, lastDay - now.getDate() + 1);
}

function rounded(size, heavy) {
  if (Font.boldRoundedSystemFont) return Font.boldRoundedSystemFont(size);
  return heavy ? Font.heavySystemFont(size) : Font.boldSystemFont(size);
}

// ==========================================
// GOOGLE APPS SCRIPT API
// ==========================================
async function loadData(url, apiKey, budgetMode) {
  const cached = readCache();
  if (!url || !apiKey) {
    return cached || {
      needsSetup: true,
      income: 0,
      expense: 0,
      fixedBudget: 0,
      remainingBudget: 0,
      topEnvelopes: [],
      updatedAt: null
    };
  }

  try {
    const sep = url.includes("?") ? "&" : "?";
    const endpoint = `${url}${sep}key=${encodeURIComponent(apiKey)}&action=bootstrap&limit=1`;
    const req = new Request(endpoint);
    req.method = "GET";
    req.timeoutInterval = 15;

    const payload = await req.loadJSON();
    if (!payload || payload.error) {
      throw new Error(payload?.error || "Invalid Apps Script response");
    }

    const stats = payload.summaryStats || {};
    const settings = payload.settings || {};
    const categories = Array.isArray(payload.categories) ? payload.categories : [];

    // 1. Outflow (Apps Script v4 already excludes TRANSFER)
    const expense = (Number(stats.cardSpent) || 0) + (Number(stats.bankSpent) || 0);

    // 2. Buffered effective inflow (matches penne-dashboard)
    const prevInc = Number(stats.prevIncome) || 0;
    let currInc = Number(stats.currIncome) || 0;
    let baseInc = prevInc;
    if (baseInc === 0 && currInc > 0) {
      baseInc = currInc;
      currInc = 0;
    }
    const bufferedUsed = expense > baseInc ? Math.min(expense - baseInc, currInc) : 0;
    const income = baseInc + bufferedUsed;

    // 3. Budget envelopes + monthly-normalized total
    const spentById = stats.spentByCategoryId || {};
    const spentByName = stats.spentByCategory || {};
    const envelopes = [];
    let envelopeMonthlySum = 0;

    for (const c of categories) {
      const name = String(c.Category || "").trim();
      if (!name) continue;
      const upper = name.toUpperCase();
      if (upper === "INCOME" || upper === "TRANSFER" || upper === "UNCATEGORIZED") continue;

      const id = String(c.ID || "").trim();
      const rawLimit = Number(c["Monthly Limit (INR)"] ?? c["Monthly Limit"] ?? c.Budget) || 0;
      const cadence = String(c.Cadence || "monthly").trim().toLowerCase();
      const monthlyTarget = normalizeBudgetToMonthly(rawLimit, cadence);
      const spent =
        (id && spentById[id] !== undefined ? Number(spentById[id]) : undefined) ??
        (spentByName[upper] !== undefined ? Number(spentByName[upper]) : 0);

      if (monthlyTarget > 0) {
        envelopeMonthlySum += monthlyTarget;
        envelopes.push({
          name,
          spent,
          target: rawLimit,
          monthlyTarget,
          cadence,
          pct: monthlyTarget > 0 ? spent / monthlyTarget : 0
        });
      }
    }

    envelopes.sort((a, b) => b.pct - a.pct || b.spent - a.spent);

    const settingsMonthlyBudget = Number(settings.MONTHLY_BUDGET_INR) || 0;
    const fixedBudget =
      budgetMode === "monthly_setting"
        ? (settingsMonthlyBudget || envelopeMonthlySum)
        : (envelopeMonthlySum > 0 ? envelopeMonthlySum : settingsMonthlyBudget);

    const data = {
      needsSetup: false,
      income,
      expense,
      fixedBudget,
      remainingBudget: fixedBudget - expense,
      topEnvelopes: envelopes.slice(0, 4),
      updatedAt: payload.updatedAt || new Date().toISOString()
    };

    saveCache(data);
    return data;
  } catch (err) {
    console.warn(`fetch fail: ${err.message || err}`);
    if (cached) return cached;
    return {
      needsSetup: false,
      error: err.message || String(err),
      income: 0,
      expense: 0,
      fixedBudget: 0,
      remainingBudget: 0,
      topEnvelopes: [],
      updatedAt: null
    };
  }
}

// ==========================================
// UI COMPONENTS
// ==========================================
function progressBar(width, height, pct, hex) {
  const ctx = new DrawContext();
  ctx.size = new Size(width, height);
  ctx.opaque = false;
  ctx.respectScreenScale = true;

  const r = height / 2;
  const track = new Path();
  track.addRoundedRect(new Rect(0, 0, width, height), r, r);
  ctx.addPath(track);
  ctx.setFillColor(new Color(THEME.white, 0.22));
  ctx.fillPath();

  if (pct > 0) {
    const w = Math.max(height, width * Math.min(pct, 1));
    const fill = new Path();
    fill.addRoundedRect(new Rect(0, 0, w, height), r, r);
    ctx.addPath(fill);
    ctx.setFillColor(new Color(hex));
    ctx.fillPath();
  }
  return ctx.getImage();
}

function addPill(parent, glyph, label, value, hex) {
  const pill = parent.addStack();
  pill.layoutVertically();
  pill.spacing = 1;
  pill.setPadding(6, 8, 6, 8);
  pill.cornerRadius = 12;
  pill.backgroundColor = new Color(THEME.white, 0.1);

  const row = pill.addStack();
  row.centerAlignContent();
  const g = row.addText(glyph);
  g.font = Font.heavySystemFont(8);
  g.textColor = new Color(hex);
  row.addSpacer(2);
  const l = row.addText(label);
  l.font = Font.boldSystemFont(8);
  l.textColor = new Color(THEME.white, ALPHA.secondary);

  const v = pill.addText(formatShort(value));
  v.font = rounded(13, false);
  v.textColor = new Color(THEME.white, ALPHA.primary);
  v.minimumScaleFactor = 0.7;
  v.lineLimit = 1;
}

function buildHeroColumn(container, data, barDisplayWidth) {
  const budget = data.fixedBudget || 0;
  const remaining = data.remainingBudget || 0;
  const over = remaining < 0;
  const low = !over && budget > 0 && remaining <= budget * 0.2;
  const pctSpent = budget > 0 ? data.expense / budget : 0;

  let accent = THEME.mint;
  let status = "LEFT TO SPEND";
  if (over) { accent = THEME.coral; status = "▲ OVER BUDGET"; }
  else if (low) { accent = THEME.peach; status = "● RUNNING LOW"; }

  // Header
  const head = container.addStack();
  head.centerAlignContent();
  const title = head.addText("PENNE");
  title.font = Font.heavySystemFont(10);
  title.textColor = new Color(THEME.white, ALPHA.secondary);
  head.addSpacer();
  const left = daysLeftInMonth();
  const tag = head.addText(left === 1 ? "1d left" : `${left}d left`);
  tag.font = Font.semiboldSystemFont(9);
  tag.textColor = new Color(THEME.white, ALPHA.secondary);

  container.addSpacer(8);

  // Hero status & amount
  const cap = container.addText(status);
  cap.font = Font.boldSystemFont(8);
  cap.textColor = new Color(THEME.white, ALPHA.secondary);

  container.addSpacer(1);

  const hero = container.addText(formatINR(remaining));
  hero.font = rounded(28, true);
  hero.textColor = new Color(accent);
  hero.minimumScaleFactor = 0.5;
  hero.lineLimit = 1;

  container.addSpacer(5);

  if (budget > 0) {
    const bar = container.addImage(progressBar(barDisplayWidth * 2, 10, pctSpent, accent));
    bar.imageSize = new Size(barDisplayWidth, 5);
    container.addSpacer(3);
    const sub = container.addText(
      `${Math.round(pctSpent * 100)}% of ${formatShort(budget)} used`
    );
    sub.font = Font.mediumSystemFont(8);
    sub.textColor = new Color(THEME.white, ALPHA.tertiary);
    sub.lineLimit = 1;
    sub.minimumScaleFactor = 0.8;
  }

  container.addSpacer();

  // Footer pills
  const foot = container.addStack();
  foot.layoutHorizontally();
  foot.spacing = 6;
  addPill(foot, "↓", "IN", data.income, THEME.mint);
  addPill(foot, "↑", "OUT", data.expense, THEME.coral);
}

function buildEnvelopesColumn(container, envelopes) {
  const head = container.addText("TOP BUDGETS");
  head.font = Font.heavySystemFont(9);
  head.textColor = new Color(THEME.white, ALPHA.secondary);
  container.addSpacer(6);

  if (!envelopes || envelopes.length === 0) {
    const empty = container.addText("Set limits in Budgets tab");
    empty.font = Font.mediumSystemFont(10);
    empty.textColor = new Color(THEME.white, ALPHA.tertiary);
    container.addSpacer();
    return;
  }

  envelopes.slice(0, 4).forEach((env, idx) => {
    const row = container.addStack();
    row.centerAlignContent();

    const name = row.addText(env.name);
    name.font = Font.boldSystemFont(10);
    name.textColor = new Color(THEME.white, ALPHA.primary);
    name.lineLimit = 1;
    name.minimumScaleFactor = 0.8;

    row.addSpacer();

    const amt = row.addText(`${formatShort(env.spent)}/${formatShort(env.monthlyTarget)}`);
    amt.font = Font.semiboldSystemFont(9);
    amt.textColor = new Color(THEME.white, ALPHA.secondary);
    amt.lineLimit = 1;

    container.addSpacer(3);

    const barColor = env.pct > 1 ? THEME.coral : env.pct >= 0.8 ? THEME.peach : THEME.mint;
    const bar = container.addImage(progressBar(240, 8, env.pct, barColor));
    bar.imageSize = new Size(120, 4);

    if (idx < Math.min(envelopes.length, 4) - 1) {
      container.addSpacer(7);
    }
  });

  container.addSpacer();
}

function createWidget(data, isMedium, dashboardUrl) {
  const widget = new ListWidget();
  widget.setPadding(14, 15, 13, 15);
  if (dashboardUrl) widget.url = dashboardUrl;

  const g = new LinearGradient();
  g.colors = [new Color(THEME.bgTop), new Color(THEME.bgBottom)];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  widget.backgroundGradient = g;

  widget.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);

  if (data.needsSetup) {
    const title = widget.addText("PENNE VAULT");
    title.font = Font.heavySystemFont(11);
    title.textColor = new Color(THEME.peach);
    widget.addSpacer(6);
    const msg = widget.addText("Open in Scriptable app and tap ▶ Run once to save your Apps Script URL & Access Key.");
    msg.font = Font.mediumSystemFont(11);
    msg.textColor = new Color(THEME.white, ALPHA.secondary);
    return widget;
  }

  if (isMedium) {
    const root = widget.addStack();
    root.layoutHorizontally();
    root.spacing = 12;

    const leftCol = root.addStack();
    leftCol.layoutVertically();
    buildHeroColumn(leftCol, data, 136);

    const rightCol = root.addStack();
    rightCol.layoutVertically();
    buildEnvelopesColumn(rightCol, data.topEnvelopes);
  } else {
    buildHeroColumn(widget, data, 126);
  }

  return widget;
}

// ==========================================
// MAIN
// ==========================================
async function main() {
  let paramObj = {};
  const rawParam = args.widgetParameter || args.shortcutParameter;
  if (rawParam) {
    if (typeof rawParam === "string") {
      const trimmed = rawParam.trim();
      if (trimmed.toLowerCase() === "reset") {
        paramObj = { reset: true };
      } else {
        try {
          paramObj = JSON.parse(trimmed);
        } catch (_e) {
          console.log("Widget parameter not JSON, ignoring.");
        }
      }
    } else if (typeof rawParam === "object") {
      paramObj = rawParam;
    }
  }

  const { url, apiKey } = await resolveCredentials(paramObj);
  const data = await loadData(url, apiKey, paramObj.mode || "envelopes");
  const isMedium = config.widgetFamily === "medium";
  const widget = createWidget(data, isMedium, paramObj.dashboardUrl || null);

  if (config.runsInWidget) {
    Script.setWidget(widget);
  } else {
    await widget.presentSmall();
  }

  Script.complete();
}

await main();
