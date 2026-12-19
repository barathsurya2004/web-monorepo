import { BookEntry, ReadingStatus, ShelfDataSnapshot } from '../types';
import { cleanIsbn, getOpenLibraryCoverUrl, isbn10To13 } from '../utils/isbn';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * RFC-4180 compliant CSV parser (handles quoted commas and escaped quotes).
 */
function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function cleanGoodreadsIsbn(raw?: string): string | undefined {
  if (!raw) return undefined;
  // Goodreads wraps ISBNs like ="0143127748"
  const stripped = raw.replace(/^="?/, '').replace(/"?$/, '').trim();
  const cleaned = cleanIsbn(stripped);
  return cleaned.length >= 10 ? cleaned : undefined;
}

function parseGoodreadsDate(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  // Goodreads exports YYYY/MM/DD
  const match = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (!match) return undefined;
  return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
}

function mapGoodreadsShelf(shelfRaw?: string): ReadingStatus {
  const s = (shelfRaw || '').toLowerCase().trim();
  if (s === 'read') return 'finished';
  if (s === 'currently-reading') return 'currently_reading';
  if (s === 'dnf' || s === 'did-not-finish') return 'dnf';
  if (s === 'paused') return 'paused';
  return 'want_to_read';
}

export function parseGoodreadsCsv(csvText: string): BookEntry[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => headers.indexOf(name.toLowerCase());

  const titleIdx = col('title');
  const authorIdx = col('author');
  const addAuthorsIdx = col('additional authors');
  const isbnIdx = col('isbn');
  const isbn13Idx = col('isbn13');
  const ratingIdx = col('my rating');
  const publisherIdx = col('publisher');
  const pagesIdx = col('number of pages');
  const yearIdx = col('original publication year') >= 0 ? col('original publication year') : col('year published');
  const dateReadIdx = col('date read');
  const dateAddedIdx = col('date added');
  const shelfIdx = col('exclusive shelf');
  const bookshelvesIdx = col('bookshelves');
  const reviewIdx = col('my review');
  const ownedIdx = col('owned copies');

  if (titleIdx < 0) return [];

  const nowIso = new Date().toISOString();
  const imported: BookEntry[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const title = (r[titleIdx] || '').trim();
    if (!title) continue;

    const authors: string[] = [];
    if (authorIdx >= 0 && r[authorIdx]?.trim()) authors.push(r[authorIdx].trim());
    if (addAuthorsIdx >= 0 && r[addAuthorsIdx]?.trim()) {
      r[addAuthorsIdx]
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean)
        .forEach((a) => authors.push(a));
    }
    if (authors.length === 0) authors.push('Unknown Author');

    const isbn10 = isbnIdx >= 0 ? cleanGoodreadsIsbn(r[isbnIdx]) : undefined;
    const rawIsbn13 = isbn13Idx >= 0 ? cleanGoodreadsIsbn(r[isbn13Idx]) : undefined;
    const isbn13 = rawIsbn13 || (isbn10 ? isbn10To13(isbn10) || undefined : undefined);

    const status = mapGoodreadsShelf(shelfIdx >= 0 ? r[shelfIdx] : '');
    const ratingVal = ratingIdx >= 0 ? Number(r[ratingIdx]) : 0;
    const rating = ratingVal > 0 && ratingVal <= 5 ? ratingVal : undefined;
    const pageCount = pagesIdx >= 0 ? Number(r[pagesIdx]) || undefined : undefined;
    const publishedYear = yearIdx >= 0 ? Number(r[yearIdx]) || undefined : undefined;
    const dateRead = dateReadIdx >= 0 ? parseGoodreadsDate(r[dateReadIdx]) : undefined;
    const dateAdded = dateAddedIdx >= 0 ? parseGoodreadsDate(r[dateAddedIdx]) : undefined;
    const review = reviewIdx >= 0 ? (r[reviewIdx] || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim() : undefined;
    const owned = ownedIdx >= 0 ? Number(r[ownedIdx]) > 0 : false;

    const genres: string[] = [];
    if (bookshelvesIdx >= 0 && r[bookshelvesIdx]) {
      r[bookshelvesIdx]
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s && !['read', 'to-read', 'currently-reading'].includes(s.toLowerCase()))
        .slice(0, 4)
        .forEach((s) => genres.push(s.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())));
    }

    const readCycles =
      status === 'finished'
        ? [
            {
              id: generateId('cyc'),
              finishedAt: dateRead || dateAdded || nowIso.slice(0, 10),
              format: 'physical' as const,
              rating,
            },
          ]
        : [];

    imported.push({
      id: generateId('bk'),
      title,
      authors,
      isbn10,
      isbn13,
      coverUrl: isbn13 ? getOpenLibraryCoverUrl(isbn13, 'L') : undefined,
      pageCount,
      publishedYear,
      publisher: publisherIdx >= 0 ? r[publisherIdx]?.trim() || undefined : undefined,
      genres,
      status,
      format: 'physical',
      owned,
      currentPage: status === 'finished' ? pageCount || 0 : 0,
      progressPercent: status === 'finished' ? 100 : 0,
      rating,
      moodTags: [],
      review: review || undefined,
      favorite: rating === 5,
      readCycles,
      listIds: [],
      addedAt: dateAdded ? `${dateAdded}T12:00:00.000Z` : nowIso,
      updatedAt: nowIso,
    });
  }

  return imported;
}

export function downloadJsonBackup(snapshot: ShelfDataSnapshot): void {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `shelf-backup-${dateStr}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
