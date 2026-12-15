// Variables used by Scriptable.
// These must be at the top of the file to be recognized by Scriptable.
// icon-color: purple; icon-glyph: chart-pie;

/**
 * Penne Budget & Daily Allowance Widget v4 (iOS Scriptable — Small & Medium)
 * Thin display client: consumes BE-computed `dailyAllowance`, `dailyMicroSave`, and `summaryStats`
 * directly from Apps Script v5 (zero duplicated math).
 *
 * First-time Setup:
 * 1. Paste this script into Scriptable and tap Run (▶) inside the app.
 * 2. Enter your Access Key (API_KEY) when prompted — stored securely in iOS Keychain.
 * 3. Add a Small or Medium Scriptable widget to your Home Screen and select this script.
 *
 * Optional Widget Parameter (JSON):
 * - { "view": "daily" }   -> Show Today's Self-Healing Daily Allowance + Tomorrow delta + Streak (default!)
 * - { "view": "monthly" } -> Show Monthly Left-to-Spend hero
 * - { "dashboardUrl": "https://..." } -> Tap widget to open your Penne web app
 * - "reset" -> Clear saved Keychain key on next in-app run
 */

// ==========================================
// CONFIG & KEYCHAIN
// ==========================================
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwyg1XlUL6_hM60DO7iw8ptdU4GAKqkkpq8AL3kuvvXQdhyITLvGJGOBb5Ufc-MQdfK/exec";
const KEYCHAIN_API_KEY = "PENNE_API_KEY";
const CACHE_FILE = "penne_budget_widget_v4_cache.json";
const REFRESH_MINUTES = 15;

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
    try { Keychain.remove(KEYCHAIN_API_KEY); } catch (_e) {}
  }

  const url = paramObj.url || APPS_SCRIPT_URL;
  let apiKey = paramObj.key || getKeychainValue(KEYCHAIN_API_KEY);

  if (!apiKey && !config.runsInWidget) {
    const alert = new Alert();
    alert.title = "Penne Vault Setup";
    alert.message = "Enter your Penne Access Key (API_KEY). Saved securely in iOS Keychain.";
    alert.addSecureTextField("Access Key (API_KEY)", "");
    alert.addAction("Save");
    alert.addCancelAction("Cancel");

    const idx = await alert.presentAlert();
    if (idx === 0) {
      apiKey = (alert.textFieldValue(0) || "").trim();
      if (apiKey) Keychain.set(KEYCHAIN_API_KEY, apiKey);
    }
  }

  return { url, apiKey };
}

// ==========================================
// FORMATTING HELPERS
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

function rounded(size, heavy) {
  if (Font.boldRoundedSystemFont) return Font.boldRoundedSystemFont(size);
  return heavy ? Font.heavySystemFont(size) : Font.boldSystemFont(size);
}

// ==========================================
// THIN API FETCHER (BE COMPUTES ALL METRICS)
// ==========================================
async function loadData(url, apiKey) {
  const cached = readCache();
  if (!url || !apiKey) {
    return cached || { needsSetup: true };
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
    const allowance = payload.dailyAllowance || null;
    const microSave = payload.dailyMicroSave || null;
    const categories = Array.isArray(payload.categories) ? payload.categories : [];

    // Lightweight display mapping for Medium widget Top Budgets column
    const spentById = stats.spentByCategoryId || {};
    const topEnvelopes = categories
      .filter((c) => {
        const u = String(c.Category || "").trim().toUpperCase();
        return u && u !== "INCOME" && u !== "TRANSFER" && u !== "UNCATEGORIZED";
      })
      .map((c) => {
        const limit = Number(c["Monthly Limit (INR)"] ?? c["Monthly Limit"] ?? c.Budget) || 0;
        const cadence = String(c.Cadence || "monthly").toLowerCase();
        let monthlyTarget = limit;
        if (cadence.startsWith("week")) monthlyTarget = limit * 4;
        else if (cadence.startsWith("year")) monthlyTarget = limit / 12;
        const id = String(c.ID || "").trim();
        const spent = id && spentById[id] !== undefined ? Number(spentById[id]) : 0;
        return {
          name: String(c.Category || "").trim(),
          spent,
          monthlyTarget,
          pct: monthlyTarget > 0 ? spent / monthlyTarget : 0
        };
      })
      .filter((e) => e.monthlyTarget > 0)
      .sort((a, b) => b.pct - a.pct || b.spent - a.spent)
      .slice(0, 4);

    const data = {
      needsSetup: false,
      allowance,
      microSave,
      expense: (Number(stats.cardSpent) || 0) + (Number(stats.bankSpent) || 0),
      income: (Number(stats.prevIncome) || 0) || (Number(stats.currIncome) || 0),
      topEnvelopes,
      updatedAt: payload.updatedAt || new Date().toISOString()
    };

    saveCache(data);
    return data;
  } catch (err) {
    console.warn(`fetch fail: ${err.message || err}`);
    return cached || { needsSetup: false, error: err.message || String(err) };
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

function addPill(parent, glyph, label, valueText, hex) {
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

  const v = pill.addText(valueText);
  v.font = rounded(13, false);
  v.textColor = new Color(THEME.white, ALPHA.primary);
  v.minimumScaleFactor = 0.7;
  v.lineLimit = 1;
}

function buildDailyHero(container, data, barDisplayWidth) {
  const a = data.allowance || {};
  const m = data.microSave || {};

  const remaining = a.today_remaining_inr ?? 0;
  const todayLimit = a.today_allowance_inr ?? 0;
  const used = (a.spent_today_inr ?? 0) + (a.locked_savings_today_inr ?? 0);
  const pctLeft = todayLimit > 0 ? Math.max(0, 1 - used / todayLimit) : 0;

  let accent = THEME.mint;
  let status = "TODAY'S ALLOWANCE";
  if (a.status === "over_cycle") { accent = THEME.coral; status = "▲ CYCLE OVER"; }
  else if (remaining < 0) { accent = THEME.peach; status = "● SELF-HEALING"; }

  const head = container.addStack();
  head.centerAlignContent();
  const title = head.addText("PENNE");
  title.font = Font.heavySystemFont(10);
  title.textColor = new Color(THEME.white, ALPHA.secondary);
  head.addSpacer();
  const tag = head.addText(`${a.days_remaining || 1}d left`);
  tag.font = Font.semiboldSystemFont(9);
  tag.textColor = new Color(THEME.white, ALPHA.secondary);

  container.addSpacer(8);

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

  const bar = container.addImage(progressBar(barDisplayWidth * 2, 10, pctLeft, accent));
  bar.imageSize = new Size(barDisplayWidth, 5);
  container.addSpacer(3);

  const delta = a.tomorrow_delta_inr || 0;
  const sub = container.addText(
    `Tmrw ${formatShort(a.tomorrow_projected_inr || 0)} (${delta >= 0 ? "+" : ""}${formatShort(delta)})`
  );
  sub.font = Font.mediumSystemFont(8);
  sub.textColor = new Color(THEME.white, ALPHA.tertiary);
  sub.lineLimit = 1;
  sub.minimumScaleFactor = 0.8;

  container.addSpacer();

  const foot = container.addStack();
  foot.layoutHorizontally();
  foot.spacing = 6;
  addPill(foot, "↑", "TODAY", formatShort(a.spent_today_inr || 0), THEME.coral);
  addPill(
    foot,
    m.claimed_today ? "✓" : "★",
    m.claimed_today ? `${m.current_streak_days || 0}D` : "SAVE",
    m.claimed_today ? formatShort(m.claimed_today_amount_inr || 0) : formatShort(m.suggested_amount_inr || 0),
    THEME.mint
  );
}

function buildMonthlyHero(container, data, barDisplayWidth) {
  const a = data.allowance || {};
  const pool = a.discretionary_pool_inr || 0;
  const expense = data.expense || 0;
  const remaining = pool - expense;
  const pctSpent = pool > 0 ? expense / pool : 0;

  let accent = THEME.mint;
  let status = "LEFT TO SPEND";
  if (remaining < 0) { accent = THEME.coral; status = "▲ OVER BUDGET"; }
  else if (pool > 0 && remaining <= pool * 0.2) { accent = THEME.peach; status = "● RUNNING LOW"; }

  const head = container.addStack();
  head.centerAlignContent();
  const title = head.addText("PENNE");
  title.font = Font.heavySystemFont(10);
  title.textColor = new Color(THEME.white, ALPHA.secondary);
  head.addSpacer();
  const tag = head.addText(`${a.days_remaining || 1}d left`);
  tag.font = Font.semiboldSystemFont(9);
  tag.textColor = new Color(THEME.white, ALPHA.secondary);

  container.addSpacer(8);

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

  if (pool > 0) {
    const bar = container.addImage(progressBar(barDisplayWidth * 2, 10, pctSpent, accent));
    bar.imageSize = new Size(barDisplayWidth, 5);
    container.addSpacer(3);
    const sub = container.addText(`${Math.round(pctSpent * 100)}% of ${formatShort(pool)} used`);
    sub.font = Font.mediumSystemFont(8);
    sub.textColor = new Color(THEME.white, ALPHA.tertiary);
    sub.lineLimit = 1;
  }

  container.addSpacer();

  const foot = container.addStack();
  foot.layoutHorizontally();
  foot.spacing = 6;
  addPill(foot, "↓", "IN", formatShort(data.income || 0), THEME.mint);
  addPill(foot, "↑", "OUT", formatShort(expense), THEME.coral);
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
    if (idx < Math.min(envelopes.length, 4) - 1) container.addSpacer(7);
  });

  container.addSpacer();
}

function createWidget(data, isMedium, viewMode, dashboardUrl) {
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
    const msg = widget.addText("Open in Scriptable app and tap ▶ Run once to save your Access Key.");
    msg.font = Font.mediumSystemFont(11);
    msg.textColor = new Color(THEME.white, ALPHA.secondary);
    return widget;
  }

  const renderHero = viewMode === "monthly" ? buildMonthlyHero : buildDailyHero;

  if (isMedium) {
    const root = widget.addStack();
    root.layoutHorizontally();
    root.spacing = 12;

    const leftCol = root.addStack();
    leftCol.layoutVertically();
    renderHero(leftCol, data, 136);

    const rightCol = root.addStack();
    rightCol.layoutVertically();
    buildEnvelopesColumn(rightCol, data.topEnvelopes);
  } else {
    renderHero(widget, data, 126);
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
      if (trimmed.toLowerCase() === "reset") paramObj = { reset: true };
      else {
        try { paramObj = JSON.parse(trimmed); } catch (_e) {}
      }
    } else if (typeof rawParam === "object") {
      paramObj = rawParam;
    }
  }

  const { url, apiKey } = await resolveCredentials(paramObj);
  const data = await loadData(url, apiKey);
  const isMedium = config.widgetFamily === "medium";
  const viewMode = paramObj.view || "daily";
  const widget = createWidget(data, isMedium, viewMode, paramObj.dashboardUrl || null);

  if (config.runsInWidget) {
    Script.setWidget(widget);
  } else {
    await widget.presentSmall();
  }

  Script.complete();
}

await main();
