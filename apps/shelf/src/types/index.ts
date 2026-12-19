export type ReadingStatus =
  | 'currently_reading'
  | 'want_to_read'
  | 'finished'
  | 'paused'
  | 'dnf';

export type BookFormat = 'physical' | 'ebook' | 'audiobook';

export type ThemePreference = 'light' | 'dark' | 'system';

export type ActiveTab = 'home' | 'library' | 'challenges' | 'quotes' | 'insights';

export interface SubRatings {
  enjoyment?: number; // 0.5 - 5.0
  writing?: number;
  pacing?: number;
  depth?: number;
}

export interface ReadCycle {
  id: string;
  startedAt?: string; // YYYY-MM-DD
  finishedAt?: string; // YYYY-MM-DD
  format: BookFormat;
  rating?: number; // 0.5 - 5.0
  notes?: string;
}

export interface BookEntry {
  id: string;
  title: string;
  subtitle?: string;
  authors: string[];
  isbn10?: string;
  isbn13?: string;
  openLibraryKey?: string;
  googleBooksId?: string;
  coverUrl?: string;
  description?: string;
  pageCount?: number;
  durationMinutes?: number; // for audiobooks
  publishedYear?: number;
  publisher?: string;
  genres: string[];
  language?: string;

  // Personal state
  status: ReadingStatus;
  format: BookFormat;
  owned: boolean;
  currentPage: number;
  progressPercent: number;
  rating?: number; // 0.5 - 5.0
  subRatings?: SubRatings;
  moodTags: string[];
  review?: string;
  sourceNote?: string; // e.g., "Recommended by Priya"
  favorite: boolean;
  readCycles: ReadCycle[];
  listIds: string[];
  addedAt: string; // ISO string
  updatedAt: string; // ISO string
}

export interface BookSearchResult {
  key: string; // unique dedupe key
  source: 'google_books' | 'open_library' | 'hybrid';
  title: string;
  subtitle?: string;
  authors: string[];
  isbn10?: string;
  isbn13?: string;
  openLibraryKey?: string;
  googleBooksId?: string;
  coverUrl?: string;
  description?: string;
  pageCount?: number;
  publishedYear?: number;
  publisher?: string;
  genres: string[];
  language?: string;
}

export interface ReadingSession {
  id: string;
  bookId: string;
  date: string; // YYYY-MM-DD
  pagesRead: number;
  minutesRead?: number;
  startPage?: number;
  endPage?: number;
  note?: string;
  createdAt: string;
}

export interface BookQuote {
  id: string;
  bookId: string;
  text: string;
  page?: number;
  chapter?: string;
  reflection?: string;
  createdAt: string;
}

export interface CustomList {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  ranked: boolean;
  bookIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AnnualChallenge {
  id: string;
  year: number;
  targetBooks: number;
  targetPages?: number;
  dailyPagesGoal?: number;
  dailyMinutesGoal?: number;
  updatedAt: string;
}

export interface CustomChallengeRule {
  targetCount: number;
  genreIncludes?: string;
  moodIncludes?: string;
  minPages?: number;
  maxPages?: number;
  maxPublishedYear?: number;
  minPublishedYear?: number;
  format?: BookFormat;
  ownedOnly?: boolean;
}

export interface ChallengePromptSlot {
  id: string;
  label: string;
  bookId?: string;
}

export interface CustomChallenge {
  id: string;
  year: number;
  title: string;
  description?: string;
  type: 'rule' | 'prompts';
  rule?: CustomChallengeRule;
  prompts?: ChallengePromptSlot[];
  createdAt: string;
  updatedAt: string;
}

export interface ShelfSettings {
  userName: string;
  theme: ThemePreference;
  defaultFormat: BookFormat;
  showSubRatings: boolean;
}

export interface ShelfDataSnapshot {
  books: BookEntry[];
  lists: CustomList[];
  sessions: ReadingSession[];
  quotes: BookQuote[];
  challenges: AnnualChallenge[];
  goals: CustomChallenge[];
  settings: ShelfSettings;
  updatedAt: string;
}

export const STATUS_LABELS: Record<ReadingStatus, string> = {
  currently_reading: 'Currently Reading',
  want_to_read: 'Want to Read',
  finished: 'Finished',
  paused: 'Paused',
  dnf: 'Did Not Finish',
};

export const FORMAT_LABELS: Record<BookFormat, string> = {
  physical: 'Physical',
  ebook: 'Ebook / Kindle',
  audiobook: 'Audiobook',
};

export const PRESET_MOOD_TAGS = [
  'Page-turner',
  'Cozy',
  'Thought-provoking',
  'Emotional',
  'Mind-bending',
  'Atmospheric',
  'Funny',
  'Dark',
  'Inspiring',
  'Slow-burn',
  'Practical',
  'Re-readable',
];

export const PRESET_GENRES = [
  'Fiction',
  'Non-Fiction',
  'Sci-Fi',
  'Fantasy',
  'Mystery & Thriller',
  'Biography & Memoir',
  'History',
  'Philosophy',
  'Psychology',
  'Self-Growth',
  'Business & Tech',
  'Classics',
  'Literary Fiction',
  'Essays',
  'Poetry',
];
