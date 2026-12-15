# Scripts Directory

This directory hosts iOS Scriptable widgets and Apple Shortcuts scripts that connect directly to your Google Sheets Apps Script endpoint (zero custom backend / ngrok).

All scripts share the same encrypted iOS Keychain key (`PENNE_API_KEY`) — enter it **once** in any script and all others work automatically.

## Structure

```
scripts/
├── README.md
└── ios/
    ├── budget_widget.js        # iOS Home Screen Widget (Small & Medium)
    ├── get_envelopes.js        # Fetch active categories for Apple Shortcuts
    └── send_shortcut_intent.js # Bidirectional ±5m category intent matching (+ GPS)
```

---

## 1. Penne Budget Widget (`scripts/ios/budget_widget.js`)

Supports **Small** (Hero Left-to-Spend + progress bar + IN/OUT pills) and **Medium** (Hero + Top 4 Budget Envelopes with progress bars).

1. Open **Scriptable** on iPhone → `+` → paste `scripts/ios/budget_widget.js` → name it **`Penne Budget`**.
2. Tap **▶ Run** once inside Scriptable and enter your Access Key (`API_KEY`) when prompted (saved in iOS Keychain).
3. Add a **Small** or **Medium** Scriptable widget to your Home Screen → **Edit Widget** → select **`Penne Budget`**.

**Optional Widget Parameters (JSON):**
- `{ "mode": "monthly_setting" }` — Use `Settings.MONTHLY_BUDGET_INR` instead of summing envelope monthly limits.
- `{ "dashboardUrl": "https://your-penne-url" }` — Open your deployed Penne dashboard on tap.
- `reset` — Clear saved Keychain key on next in-app run.

---

## 2. Bidirectional Payment Category Shortcut (±5 Minutes)

Tag any payment right before or after paying — whether the bank alert arrives **before** or **after** your shortcut, Google Sheets matches them within **±5 minutes**.

### One-Time Apps Script Setup
1. Paste the latest `apps/penne-dashboard/apps-script/Code.gs` into Apps Script and save.
2. Run **`setupSheetSchema`** (creates the `Intents` tab).
3. Run **`installIntentTrigger`** (installs `onChange` + 1-minute triggers for Direction 2 matching).
4. **Deploy → Manage deployments → Edit (✏️) → Version: New version → Deploy**.

### Scriptable Setup
1. Create **`Get Envelopes`** from `scripts/ios/get_envelopes.js`.
2. Create **`Send Shortcut Intent`** from `scripts/ios/send_shortcut_intent.js`.
3. *(If you already ran `Penne Budget`, `PENNE_API_KEY` is already in Keychain — no extra setup needed!)*

### Apple Shortcuts Workflow
1. Create a New Shortcut (e.g. **"Tag Expense"** — great on Action Button or Back Tap).
2. Add **Scriptable → Run Script**: select **`Get Envelopes`**.
3. Add **Choose from List**: input = output of `Get Envelopes`.
4. Add **Scriptable → Run Script**: select **`Send Shortcut Intent`**, Parameter = **Chosen Item**.
5. *(Optional)* Add **Show Notification**: body = `message` from `Send Shortcut Intent` output (`"Matched ₹250 to Dining Out"` or `"Saved Dining Out intent (waiting up to 5m for txn)"`).
