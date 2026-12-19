import { BookSearchResult, SEARCH_LANGUAGE_OPTIONS } from '../types';
import { cleanIsbn, detectIsbnQuery, getOpenLibraryCoverUrl, isbn10To13 } from '../utils/isbn';

const GOOGLE_BOOKS_API_KEY = (import.meta.env?.VITE_GOOGLE_BOOKS_API_KEY || '').trim();

const OL_TO_ISO2: Record<string, string> = {
  eng: 'en',
  tam: 'ta',
  hin: 'hi',
  jpn: 'ja',
  spa: 'es',
  fre: 'fr',
  fra: 'fr',
  ger: 'de',
  deu: 'de',
  kor: 'ko',
  ita: 'it',
  por: 'pt',
};

function normalizeLangCode(raw?: string): string | undefined {
  if (!raw) return undefined;
  const lower = raw.toLowerCase().trim().split(/[-_]/)[0];
  return OL_TO_ISO2[lower] || lower;
}

function getOpenLibraryLangCode(iso2: string): string | undefined {
  return SEARCH_LANGUAGE_OPTIONS.find((l) => l.code === iso2)?.olCode;
}

interface GoogleVolumeInfo {
  title?: string;
  subtitle?: string;
  authors?: string[];
  publisher?: string;
  publishedDate?: string;
  description?: string;
  pageCount?: number;
  categories?: string[];
  language?: string;
  industryIdentifiers?: Array<{ type: string; identifier: string }>;
  imageLinks?: {
    smallThumbnail?: string;
    thumbnail?: string;
    small?: string;
    medium?: string;
    large?: string;
  };
}

interface GoogleBookItem {
  id: string;
  volumeInfo?: GoogleVolumeInfo;
}

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  subtitle?: string;
  author_name?: string[];
  first_publish_year?: number;
  publisher?: string[];
  number_of_pages_median?: number;
  isbn?: string[];
  cover_i?: number;
  subject?: string[];
  language?: string[];
}

function normalizeGoogleCover(imageLinks?: GoogleVolumeInfo['imageLinks']): string | undefined {
  const raw =
    imageLinks?.medium ||
    imageLinks?.large ||
    imageLinks?.small ||
    imageLinks?.thumbnail ||
    imageLinks?.smallThumbnail;
  if (!raw) return undefined;
  return raw
    .replace(/^http:\/\//i, 'https://')
    .replace(/&edge=curl/gi, '')
    .replace(/zoom=1/i, 'zoom=2');
}

function parseYear(raw?: string | number): number | undefined {
  if (typeof raw === 'number' && raw > 0) return raw;
  if (typeof raw !== 'string') return undefined;
  const match = raw.match(/\d{4}/);
  return match ? Number(match[0]) : undefined;
}

function normalizeGenres(raw?: string[]): string[] {
  if (!raw || raw.length === 0) return [];
  const cleaned = new Set<string>();
  for (const item of raw) {
    const parts = item
      .split(/[/,&>]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3 && s.length <= 28 && !/^general$/i.test(s));
    for (const p of parts) {
      cleaned.add(p);
      if (cleaned.size >= 5) break;
    }
    if (cleaned.size >= 5) break;
  }
  return Array.from(cleaned);
}

function mapGoogleBook(item: GoogleBookItem): BookSearchResult | null {
  const info = item.volumeInfo;
  if (!info?.title) return null;

  const ids = info.industryIdentifiers || [];
  const rawIsbn13 = ids.find((x) => x.type === 'ISBN_13')?.identifier;
  const rawIsbn10 = ids.find((x) => x.type === 'ISBN_10')?.identifier;
  const isbn13 = rawIsbn13 ? cleanIsbn(rawIsbn13) : rawIsbn10 ? isbn10To13(rawIsbn10) || undefined : undefined;
  const isbn10 = rawIsbn10 ? cleanIsbn(rawIsbn10) : undefined;

  const coverUrl =
    normalizeGoogleCover(info.imageLinks) ||
    (isbn13 ? getOpenLibraryCoverUrl(isbn13, 'L') : undefined);

  return {
    key: isbn13 || `gb:${item.id}`,
    source: 'google_books',
    title: info.title.trim(),
    subtitle: info.subtitle?.trim(),
    authors: info.authors && info.authors.length > 0 ? info.authors : ['Unknown Author'],
    isbn10,
    isbn13,
    googleBooksId: item.id,
    coverUrl,
    description: info.description?.replace(/<[^>]+>/g, '').trim(),
    pageCount: info.pageCount && info.pageCount > 0 ? info.pageCount : undefined,
    publishedYear: parseYear(info.publishedDate),
    publisher: info.publisher?.trim(),
    genres: normalizeGenres(info.categories),
    language: normalizeLangCode(info.language),
  };
}

function mapOpenLibraryDoc(doc: OpenLibraryDoc, preferredLang?: string): BookSearchResult | null {
  if (!doc.title) return null;
  const isbns = (doc.isbn || []).map(cleanIsbn);
  const isbn13 = isbns.find((i) => i.length === 13);
  const isbn10 = isbns.find((i) => i.length === 10);
  const resolvedIsbn13 = isbn13 || (isbn10 ? isbn10To13(isbn10) || undefined : undefined);

  const coverUrl = doc.cover_i
    ? getOpenLibraryCoverUrl(doc.cover_i, 'L')
    : resolvedIsbn13
    ? getOpenLibraryCoverUrl(resolvedIsbn13, 'L')
    : undefined;

  const normalizedLangs = (doc.language || [])
    .map((l) => normalizeLangCode(l))
    .filter((l): l is string => Boolean(l));

  // If a preferred language is active and this OL work lists that language, preserve it as primary
  const resolvedLang =
    preferredLang && preferredLang !== 'all' && normalizedLangs.includes(preferredLang)
      ? preferredLang
      : normalizedLangs[0];

  return {
    key: resolvedIsbn13 || `ol:${doc.key || doc.title}`,
    source: 'open_library',
    title: doc.title.trim(),
    subtitle: doc.subtitle?.trim(),
    authors: doc.author_name && doc.author_name.length > 0 ? doc.author_name.slice(0, 3) : ['Unknown Author'],
    isbn10,
    isbn13: resolvedIsbn13,
    openLibraryKey: doc.key,
    coverUrl,
    pageCount:
      doc.number_of_pages_median && doc.number_of_pages_median > 0
        ? doc.number_of_pages_median
        : undefined,
    publishedYear: parseYear(doc.first_publish_year),
    publisher: doc.publisher?.[0]?.trim(),
    genres: normalizeGenres(doc.subject?.slice(0, 6)),
    language: resolvedLang,
  };
}

async function searchGoogleBooks(
  query: string,
  isIsbn: boolean,
  language: string,
  signal?: AbortSignal
): Promise<BookSearchResult[]> {
  const qParam = isIsbn ? `isbn:${query}` : query;
  const params = new URLSearchParams({
    q: qParam,
    maxResults: isIsbn ? '5' : '15',
    printType: 'books',
  });
  if (!isIsbn && language && language !== 'all') {
    params.set('langRestrict', language);
  }
  if (GOOGLE_BOOKS_API_KEY) {
    params.set('key', GOOGLE_BOOKS_API_KEY);
  }

  const res = await fetch(`https://www.googleapis.com/books/v1/volumes?${params.toString()}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`Google Books error (${res.status})`);
  }
  const data = await res.json();
  const items: GoogleBookItem[] = Array.isArray(data?.items) ? data.items : [];
  const mapped = items.map(mapGoogleBook).filter((b): b is BookSearchResult => b !== null);

  // Guard against occasional Google Books results that ignore langRestrict
  if (!isIsbn && language && language !== 'all') {
    return mapped.filter((b) => !b.language || b.language === language);
  }
  return mapped;
}

async function searchOpenLibrary(
  query: string,
  isIsbn: boolean,
  language: string,
  signal?: AbortSignal
): Promise<BookSearchResult[]> {
  const params = new URLSearchParams({
    limit: isIsbn ? '5' : '15',
    fields:
      'key,title,subtitle,author_name,first_publish_year,publisher,number_of_pages_median,isbn,cover_i,subject,language',
  });
  if (isIsbn) {
    params.set('isbn', query);
  } else {
    const olLang = language && language !== 'all' ? getOpenLibraryLangCode(language) : undefined;
    params.set('q', query);
    if (olLang) {
      params.set('language', olLang);
    }
  }

  const res = await fetch(`https://openlibrary.org/search.json?${params.toString()}`, {
    signal,
  });
  if (!res.ok) {
    throw new Error(`Open Library error (${res.status})`);
  }
  const data = await res.json();
  const docs: OpenLibraryDoc[] = Array.isArray(data?.docs) ? data.docs : [];
  const mapped = docs
    .map((d) => mapOpenLibraryDoc(d, language))
    .filter((b): b is BookSearchResult => b !== null);

  if (!isIsbn && language && language !== 'all') {
    return mapped.filter((b) => !b.language || b.language === language);
  }
  return mapped;
}

/**
 * Fetches rich description from Open Library Work endpoint when missing.
 */
export async function fetchOpenLibraryDescription(workKey?: string): Promise<string | undefined> {
  if (!workKey || !workKey.startsWith('/works/')) return undefined;
  try {
    const res = await fetch(`https://openlibrary.org${workKey}.json`);
    if (!res.ok) return undefined;
    const data = await res.json();
    if (typeof data?.description === 'string') return data.description.trim();
    if (typeof data?.description?.value === 'string') return data.description.value.trim();
  } catch {
    return undefined;
  }
  return undefined;
}

function mergeResults(primary: BookSearchResult, secondary: BookSearchResult): BookSearchResult {
  return {
    ...primary,
    source: 'hybrid',
    subtitle: primary.subtitle || secondary.subtitle,
    isbn10: primary.isbn10 || secondary.isbn10,
    isbn13: primary.isbn13 || secondary.isbn13,
    openLibraryKey: primary.openLibraryKey || secondary.openLibraryKey,
    googleBooksId: primary.googleBooksId || secondary.googleBooksId,
    coverUrl: primary.coverUrl || secondary.coverUrl,
    description: primary.description || secondary.description,
    pageCount: primary.pageCount || secondary.pageCount,
    publishedYear: primary.publishedYear || secondary.publishedYear,
    publisher: primary.publisher || secondary.publisher,
    genres: primary.genres.length > 0 ? primary.genres : secondary.genres,
    language: primary.language || secondary.language,
  };
}

function dedupeSignature(book: BookSearchResult): string {
  if (book.isbn13) return `isbn:${book.isbn13}`;
  const titleNorm = book.title.toLowerCase().replace(/[^a-z0-9]/g, '');
  const authorNorm = (book.authors[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return `ta:${titleNorm}:${authorNorm}`;
}

export interface SearchBooksResponse {
  results: BookSearchResult[];
  detectedIsbn: string | null;
  sourcesUsed: string[];
  warnings: string[];
}

/**
 * Hybrid search across Google Books & Open Library.
 * Auto-detects ISBN-10/13, merges overlapping records for richer covers + descriptions + page counts,
 * and degrades gracefully if either API rate-limits or fails.
 */
export async function searchBooksHybrid(
  rawQuery: string,
  options?: { language?: string; signal?: AbortSignal }
): Promise<SearchBooksResponse> {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return { results: [], detectedIsbn: null, sourcesUsed: [], warnings: [] };
  }

  const language = options?.language || 'en';
  const signal = options?.signal;
  const detectedIsbn = detectIsbnQuery(trimmed);
  const query = detectedIsbn || trimmed;
  const isIsbn = Boolean(detectedIsbn);

  const [gbOutcome, olOutcome] = await Promise.allSettled([
    searchGoogleBooks(query, isIsbn, language, signal),
    searchOpenLibrary(query, isIsbn, language, signal),
  ]);

  const sourcesUsed: string[] = [];
  const warnings: string[] = [];
  const combined: BookSearchResult[] = [];

  const gbResults = gbOutcome.status === 'fulfilled' ? gbOutcome.value : [];
  const olResults = olOutcome.status === 'fulfilled' ? olOutcome.value : [];

  if (gbOutcome.status === 'fulfilled') {
    sourcesUsed.push('Google Books');
  } else if (!signal?.aborted) {
    warnings.push('Google Books unavailable — showing Open Library results');
  }

  if (olOutcome.status === 'fulfilled') {
    sourcesUsed.push('Open Library');
  } else if (!signal?.aborted) {
    warnings.push('Open Library unavailable — showing Google Books results');
  }

  // Prefer Google Books first for rich synopses & page counts, then merge/append Open Library
  const bySig = new Map<string, BookSearchResult>();

  for (const item of [...gbResults, ...olResults]) {
    const sig = dedupeSignature(item);
    const existing = bySig.get(sig);
    if (existing) {
      bySig.set(sig, mergeResults(existing, item));
    } else {
      bySig.set(sig, item);
    }
  }

  combined.push(...bySig.values());

  return {
    results: combined.slice(0, 18),
    detectedIsbn,
    sourcesUsed,
    warnings,
  };
}
