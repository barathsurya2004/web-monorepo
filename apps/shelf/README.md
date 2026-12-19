# Shelf — Personal Reading Library

A personal, warm-editorial alternative to Goodreads inside `web-monorepo` with free hybrid book search (Google Books + Open Library), custom lists, half-star ratings, margin quotes, annual & custom challenges, and optional 2-way Google Sheets sync.

## Running Locally

```bash
pnpm dev:shelf
```

Opens on **http://localhost:5178**.

It works immediately in **Local-First Mode** (stored in browser `localStorage`) — no API keys or backend setup required.

---

## Connecting 2-Way Google Sheets Sync (Same Pattern as `penne-dashboard`)

1. Create a private Google Sheet (e.g., **Shelf Reading Library**).
2. Open **Extensions → Apps Script**, paste the contents of [apps-script/Code.gs](./apps-script/Code.gs) into `Code.gs`, and click **Save**.
3. Go to **Project Settings → Script Properties → Add script property**:
   - **Property:** `API_KEY`
   - **Value:** `shelf_your_secret_key`
4. In the Apps Script editor toolbar, select **`setupSheetSchema`** and click **Run** once.
   - This safely creates all 8 tabs (`Books`, `Lists`, `Sessions`, `Quotes`, `Challenges`, `Goals`, `Recommendations`, `Settings`) with headers and seeds both the current year and next year's reading challenge (e.g. `2026` & `2027`).
5. Click **Deploy → New deployment → Web app** (or **Manage deployments → Edit → New version** when updating `Code.gs`):
   - **Execute as:** Me
   - **Who has access:** Anyone
   - Copy the **Web App URL** (ends with `/exec`).
6. Connect Shelf in either of two ways:
   - **In the UI:** Open **Insights → Sync & Settings**, paste your Apps Script URL, optional Sheet ID, and `API_KEY`, then click **Connect & Sync Google Sheet**.
   - **Via `.env`:** Copy `.env.example` to `apps/shelf/.env` and set `VITE_APPS_SCRIPT_URL` and `VITE_GOOGLE_SHEET_ID` (never put `API_KEY` in `.env` — enter it once per device on the Vault Lock Screen).

---

## Connecting an External AI Recommender Agent

Another AI agent can read your full reading history, ratings, mood tags, quotes, and active challenges and publish monthly book suggestions directly into Shelf:

1. **Read your profile:** `GET <WEB_APP_URL>?action=agent_context&key=<API_KEY>`
2. **Publish monthly picks:** `POST <WEB_APP_URL>` (`Content-Type: text/plain;charset=utf-8`):
   ```json
   {
     "key": "<API_KEY>",
     "action": "replace_month_recommendations",
     "payload": {
       "month": "2027-01",
       "recommendations": [
         {
           "title": "Piranesi",
           "authors": ["Susanna Clarke"],
           "isbn13": "9781635575637",
           "pageCount": 272,
           "publishedYear": 2020,
           "genres": ["Fantasy", "Mystery"],
           "moodTags": ["Atmospheric", "Mind-bending"],
           "pitch": "A labyrinthine house of infinite halls and tides hides a quiet mystery.",
           "matchReason": "Matches your high ratings for clever, atmospheric speculative fiction.",
           "matchedChallenge": "2027 Reading Challenge",
           "sourceAgent": "Shelf Curator Agent"
         }
       ]
     }
   }
   ```
   Or append rows directly into the `Recommendations` tab in Google Sheets — covers auto-resolve via Open Library from `ISBN13`.

## Optional: Higher Google Books Quota

Open Library + keyless Google Books work out of the box. For higher Google Books daily quotas (~1,000 req/day), enable the free **Books API** in Google Cloud Console and add `VITE_GOOGLE_BOOKS_API_KEY=...` to `apps/shelf/.env`.
