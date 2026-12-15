// Variables used by Scriptable.
// These must be at the top of the file to be recognized by Scriptable.
// icon-color: green; icon-glyph: location-arrow;

/**
 * Penne Send Shortcut Intent (iOS Scriptable & Apple Shortcuts)
 * Sends a category intent (+ optional GPS) to Google Sheets via Apps Script
 * for bidirectional ±5 minute matching with incoming bank transactions.
 *
 * Uses the same iOS Keychain key (`PENNE_API_KEY`) as `budget_widget.js` and `get_envelopes.js`.
 *
 * Accepted Inputs from Apple Shortcuts:
 * - A Dictionary from "Get Envelopes" -> "Choose from List": { id: "cat-...", name: "Dining Out" }
 * - Or a plain category name string: "Dining Out"
 *
 * Output for Apple Shortcuts:
 * { status: "matched" | "pending", category, matched_txn_id, matched_amount_inr, message }
 */

// ==========================================
// CONFIG
// ==========================================
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwyg1XlUL6_hM60DO7iw8ptdU4GAKqkkpq8AL3kuvvXQdhyITLvGJGOBb5Ufc-MQdfK/exec";
const KEYCHAIN_API_KEY = "PENNE_API_KEY";

let isCompleted = false;

function finishScript(output) {
  if (isCompleted) return;
  isCompleted = true;
  console.log("Script output: " + (typeof output === "object" ? JSON.stringify(output) : output));
  try {
    Script.setShortcutOutput(output);
  } catch (e) {
    console.warn("Script.setShortcutOutput error: " + e);
  }
  Script.complete();
}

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

async function resolveApiKey(explicitKey) {
  let apiKey = explicitKey || getKeychainKey();
  if (!apiKey && !config.runsInShortcuts && !config.runsWithSiri) {
    const alert = new Alert();
    alert.title = "Penne Vault Setup";
    alert.message = "Enter your Penne Access Key (API_KEY). Shared securely in iOS Keychain.";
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
  let url = APPS_SCRIPT_URL;
  let explicitKey = null;
  let categoryId = "";
  let name = "";

  let input = args.shortcutParameter;
  if (!input && args.plainTexts && args.plainTexts.length > 0) {
    input = args.plainTexts[0];
  }

  if (input) {
    if (typeof input === "object" && input !== null) {
      if (input.id) categoryId = String(input.id).trim();
      if (input.category_id) categoryId = String(input.category_id).trim();
      if (input.name) name = String(input.name).trim();
      if (input.category) name = String(input.category).trim();
      if (input.url) url = String(input.url).trim();
      if (input.key) explicitKey = String(input.key).trim();
    } else if (typeof input === "string") {
      const trimmed = input.trim();
      try {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed === "object" && parsed !== null) {
          if (parsed.id) categoryId = String(parsed.id).trim();
          if (parsed.category_id) categoryId = String(parsed.category_id).trim();
          if (parsed.name) name = String(parsed.name).trim();
          if (parsed.category) name = String(parsed.category).trim();
          if (parsed.url) url = String(parsed.url).trim();
          if (parsed.key) explicitKey = String(parsed.key).trim();
        } else {
          name = trimmed;
        }
      } catch (_e) {
        name = trimmed;
      }
    }
  }

  const apiKey = await resolveApiKey(explicitKey);
  if (!apiKey) {
    finishScript({
      status: "failed",
      error: "Missing PENNE_API_KEY in iOS Keychain. Run once inside Scriptable to save it."
    });
    return;
  }

  if (!categoryId && !name) {
    finishScript({
      status: "failed",
      error: "No category provided from Apple Shortcuts input."
    });
    return;
  }

  // Optional GPS capture (5s timeout so it never stalls the shortcut)
  let latitude = 0.0;
  let longitude = 0.0;
  try {
    Location.setAccuracyToHundredMeters();
    const locPromise = Location.current();
    const timeoutPromise = new Promise((_, reject) => {
      Timer.schedule(5000, false, () => reject(new Error("Location timeout")));
    });
    const loc = await Promise.race([locPromise, timeoutPromise]);
    if (loc && typeof loc.latitude === "number" && typeof loc.longitude === "number") {
      latitude = loc.latitude;
      longitude = loc.longitude;
    }
  } catch (locErr) {
    console.warn(`GPS skipped: ${locErr.message || locErr}`);
  }

  try {
    const req = new Request(url);
    req.method = "POST";
    req.timeoutInterval = 20;
    req.headers = {
      "Content-Type": "text/plain;charset=utf-8"
    };
    req.body = JSON.stringify({
      key: apiKey,
      action: "create_intent",
      payload: {
        category_id: categoryId || undefined,
        name: name || undefined,
        latitude,
        longitude
      }
    });

    const res = await req.loadJSON();
    if (!res || res.error) {
      throw new Error(res?.error || "Apps Script returned an error");
    }

    finishScript(res.data || { status: "success", message: "Intent recorded" });
  } catch (err) {
    console.error(`Error sending intent: ${err.message || err}`);
    finishScript({ status: "failed", error: err.message || String(err) });
  }
}

try {
  await main();
} catch (err) {
  console.error("Unhandled error: " + (err.message || err));
  finishScript({ status: "failed", error: String(err.message || err) });
} finally {
  if (!isCompleted) {
    finishScript({ status: "completed" });
  }
}
