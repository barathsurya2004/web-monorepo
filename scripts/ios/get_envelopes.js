// Variables used by Scriptable.
// These must be at the top of the file to be recognized by Scriptable.
// icon-color: blue; icon-glyph: wallet;

/**
 * Penne Get Categories (iOS Scriptable & Apple Shortcuts)
 * Fetches active budget categories from Google Sheets via Apps Script.
 * Uses the same iOS Keychain key (`PENNE_API_KEY`) as `budget_widget.js`.
 *
 * Output for Apple Shortcuts:
 * Array of category objects: [{ id, name, group, monthly_limit_inr, cadence, display_label }]
 * Feed directly into "Choose from List" in Apple Shortcuts -> pass selected item to "Send Shortcut Intent".
 */

// ==========================================
// CONFIG
// ==========================================
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwyg1XlUL6_hM60DO7iw8ptdU4GAKqkkpq8AL3kuvvXQdhyITLvGJGOBb5Ufc-MQdfK/exec";
const KEYCHAIN_API_KEY = "PENNE_API_KEY";

function getKeychainKey() {
  try {
    if (Keychain.contains(KEYCHAIN_API_KEY)) {
      const v = Keychain.get(KEYCHAIN_API_KEY);
      return v && v.trim() ? v.trim() : null;
    }
  } catch (e) {
    console.warn("Keychain read error: " + e);
  }
  return null;
}

async function resolveApiKey(paramObj) {
  let apiKey = paramObj.key || getKeychainKey();
  if (!apiKey && !config.runsInShortcuts && !config.runsWithSiri) {
    const alert = new Alert();
    alert.title = "Penne Vault Setup";
    alert.message = "Enter your Penne Access Key (API_KEY). Shared securely in iOS Keychain with your Penne widget & shortcuts.";
    alert.addSecureTextField("Access Key (API_KEY)", "");
    alert.addAction("Save");
    alert.addCancelAction("Cancel");
    const idx = await alert.presentAlert();
    if (idx === 0) {
      apiKey = (alert.textFieldValue(0) || "").trim();
      if (apiKey) Keychain.set(KEYCHAIN_API_KEY, apiKey);
    }
  }
  return apiKey;
}

// ==========================================
// MAIN EXECUTION
// ==========================================
async function main() {
  let paramObj = {};
  if (args.shortcutParameter) {
    try {
      paramObj = typeof args.shortcutParameter === "string"
        ? JSON.parse(args.shortcutParameter)
        : args.shortcutParameter;
    } catch (_e) {
      paramObj = {};
    }
  }

  const url = paramObj.url || APPS_SCRIPT_URL;
  const apiKey = await resolveApiKey(paramObj);

  if (!apiKey) {
    const err = { error: "Missing PENNE_API_KEY in iOS Keychain. Run this script once in Scriptable to save it." };
    console.error(err.error);
    if (config.runsInShortcuts || config.runsWithSiri) Script.setShortcutOutput(err);
    Script.complete();
    return;
  }

  const sep = url.includes("?") ? "&" : "?";
  const endpoint = `${url}${sep}key=${encodeURIComponent(apiKey)}&action=bootstrap&limit=1`;

  try {
    const req = new Request(endpoint);
    req.method = "GET";
    req.timeoutInterval = 15;
    const response = await req.loadJSON();

    if (!response || response.error) {
      throw new Error(response?.error || "Invalid response from Apps Script");
    }

    const categories = Array.isArray(response.categories) ? response.categories : [];
    const list = categories
      .filter((c) => {
        const name = String(c.Category || "").trim();
        if (!name) return false;
        const upper = name.toUpperCase();
        return upper !== "INCOME" && upper !== "TRANSFER" && upper !== "UNCATEGORIZED";
      })
      .map((c) => {
        const name = String(c.Category || "").trim();
        const id = String(c.ID || "").trim();
        const limit = Number(c["Monthly Limit (INR)"] ?? c["Monthly Limit"] ?? c.Budget) || 0;
        const cadence = String(c.Cadence || "monthly").trim().toLowerCase();
        return {
          id,
          name,
          group: String(c.Group || "").trim(),
          monthly_limit_inr: limit,
          cadence,
          display_label: name
        };
      });

    console.log(`Retrieved ${list.length} categories.`);
    if (config.runsInShortcuts || config.runsWithSiri) {
      Script.setShortcutOutput(list);
    } else {
      console.log(JSON.stringify(list, null, 2));
    }
  } catch (err) {
    console.error(`Error fetching categories: ${err.message || err}`);
    if (config.runsInShortcuts || config.runsWithSiri) {
      Script.setShortcutOutput({ error: err.message || String(err) });
    }
  }

  Script.complete();
}

await main();
