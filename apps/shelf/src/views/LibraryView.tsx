import React, { useMemo, useState } from 'react';
import {
  BookPlus,
  Bookmark,
  FolderPlus,
  Heart,
  LayoutGrid,
  List as ListIcon,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  BookEntry,
  BookFormat,
  CustomList,
  FORMAT_LABELS,
  ReadingStatus,
  STATUS_LABELS,
} from '../types';
import { BookCover } from '../components/BookCover';
import { StarRating } from '../components/StarRating';

interface LibraryViewProps {
  books: BookEntry[];
  lists: CustomList[];
  onSelectBook: (book: BookEntry) => void;
  onOpenSearch: () => void;
  onUpsertList: (list: CustomList) => void;
  onDeleteList: (listId: string) => void;
}

type ShelfFilter = 'all' | ReadingStatus | 'favorites' | 'owned' | `list:${string}`;
type SortOption = 'updated' | 'rating_desc' | 'title_asc' | 'pages_desc' | 'added_desc';

export const LibraryView: React.FC<LibraryViewProps> = ({
  books,
  lists,
  onSelectBook,
  onOpenSearch,
  onUpsertList,
  onDeleteList,
}) => {
  const [activeFilter, setActiveFilter] = useState<ShelfFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<BookFormat | 'all'>('all');
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('updated');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Create List Modal
  const [listModalOpen, setListModalOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListDesc, setNewListDesc] = useState('');
  const [newListRanked, setNewListRanked] = useState(false);

  const allGenres = useMemo(() => {
    const set = new Set<string>();
    books.forEach((b) => b.genres.forEach((g) => set.add(g)));
    return Array.from(set).sort();
  }, [books]);

  const activeCustomList = activeFilter.startsWith('list:')
    ? lists.find((l) => l.id === activeFilter.slice(5))
    : undefined;

  const filteredBooks = useMemo(() => {
    let result = [...books];

    if (activeFilter === 'favorites') {
      result = result.filter((b) => b.favorite);
    } else if (activeFilter === 'owned') {
      result = result.filter((b) => b.owned);
    } else if (activeFilter.startsWith('list:')) {
      const listId = activeFilter.slice(5);
      const list = lists.find((l) => l.id === listId);
      if (list) {
        const orderMap = new Map(list.bookIds.map((id, idx) => [id, idx]));
        result = result.filter((b) => orderMap.has(b.id) || b.listIds.includes(listId));
        if (list.ranked) {
          result.sort((a, b) => (orderMap.get(a.id) ?? 999) - (orderMap.get(b.id) ?? 999));
        }
      }
    } else if (activeFilter !== 'all') {
      result = result.filter((b) => b.status === activeFilter);
    }

    if (formatFilter !== 'all') {
      result = result.filter((b) => b.format === formatFilter);
    }

    if (genreFilter !== 'all') {
      result = result.filter((b) => b.genres.includes(genreFilter));
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (b) =>
          b.title.toLowerCase().includes(q) ||
          b.authors.some((a) => a.toLowerCase().includes(q)) ||
          b.genres.some((g) => g.toLowerCase().includes(q)) ||
          b.moodTags.some((m) => m.toLowerCase().includes(q)) ||
          (b.isbn13 && b.isbn13.includes(q))
      );
    }

    if (!(activeCustomList && activeCustomList.ranked)) {
      result.sort((a, b) => {
        switch (sortBy) {
          case 'rating_desc':
            return (b.rating || 0) - (a.rating || 0);
          case 'title_asc':
            return a.title.localeCompare(b.title);
          case 'pages_desc':
            return (b.pageCount || 0) - (a.pageCount || 0);
          case 'added_desc':
            return b.addedAt.localeCompare(a.addedAt);
          default:
            return b.updatedAt.localeCompare(a.updatedAt);
        }
      });
    }

    return result;
  }, [books, lists, activeFilter, activeCustomList, formatFilter, genreFilter, searchQuery, sortBy]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {
      all: books.length,
      currently_reading: 0,
      want_to_read: 0,
      finished: 0,
      paused: 0,
      dnf: 0,
      favorites: 0,
      owned: 0,
    };
    books.forEach((b) => {
      c[b.status] = (c[b.status] || 0) + 1;
      if (b.favorite) c.favorites++;
      if (b.owned) c.owned++;
    });
    return c;
  }, [books]);

  const handleCreateList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    const nowIso = new Date().toISOString();
    const list: CustomList = {
      id: `list-${Date.now().toString(36)}`,
      name: newListName.trim(),
      description: newListDesc.trim() || undefined,
      icon: 'bookmark',
      ranked: newListRanked,
      bookIds: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    onUpsertList(list);
    setNewListName('');
    setNewListDesc('');
    setNewListRanked(false);
    setListModalOpen(false);
    setActiveFilter(`list:${list.id}`);
  };

  return (
    <div className="space-y-5 animate-fadeUp">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-terracotta dark:text-terracotta-light font-semibold">
            Personal Collection
          </p>
          <h1 className="font-serif text-3xl font-bold tracking-tight">Library & Lists</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setListModalOpen(true)}
            className="shelf-btn-secondary text-xs"
          >
            <FolderPlus className="w-4 h-4" />
            <span>New List</span>
          </button>
          <button type="button" onClick={onOpenSearch} className="shelf-btn-primary text-xs">
            <BookPlus className="w-4 h-4" />
            <span>Add Book</span>
          </button>
        </div>
      </div>

      {/* Shelves & Custom Lists Pills */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['all', 'All Books'],
              ['currently_reading', 'Reading'],
              ['want_to_read', 'Want to Read'],
              ['finished', 'Finished'],
              ['paused', 'Paused'],
              ['dnf', 'DNF'],
              ['favorites', 'Favorites'],
              ['owned', 'Owned'],
            ] as Array<[ShelfFilter, string]>
          ).map(([key, label]) => {
            const active = activeFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveFilter(key)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all border ${
                  active
                    ? 'bg-espresso-900 dark:bg-[#F5EDE2] text-white dark:text-espresso-950 border-transparent shadow-sm'
                    : 'bg-parchment-50 dark:bg-espresso-900 text-ink-muted dark:text-[#B9AA9A] border-parchment-300 dark:border-espresso-700 hover:border-terracotta/50'
                }`}
              >
                {label}{' '}
                <span className="font-mono opacity-75 ml-1">{counts[key] || 0}</span>
              </button>
            );
          })}
        </div>

        {/* Custom Lists Row */}
        {lists.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-ink-soft mr-1">
              Lists:
            </span>
            {lists.map((list) => {
              const key: ShelfFilter = `list:${list.id}`;
              const active = activeFilter === key;
              return (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => setActiveFilter(key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all border ${
                    active
                      ? 'bg-terracotta text-white border-terracotta shadow-sm'
                      : 'bg-terracotta-soft/45 dark:bg-terracotta/15 text-terracotta dark:text-terracotta-light border-terracotta/25 hover:bg-terracotta-soft/80'
                  }`}
                >
                  <Bookmark className="w-3 h-3" />
                  <span>{list.name}</span>
                  <span className="font-mono text-[10px] opacity-80">{list.bookIds.length}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Custom List Banner */}
      {activeCustomList && (
        <div className="shelf-card p-4 flex items-center justify-between gap-3 bg-terracotta-soft/25 dark:bg-terracotta/10 border-terracotta/30">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-serif text-lg font-bold">{activeCustomList.name}</h3>
              {activeCustomList.ranked && (
                <span className="shelf-pill bg-amberbook-soft dark:bg-amberbook/20 text-amberbook dark:text-amberbook-light font-mono text-[10px]">
                  Ranked List
                </span>
              )}
            </div>
            {activeCustomList.description && (
              <p className="text-xs text-ink-muted dark:text-[#C5B7A7] mt-0.5">
                {activeCustomList.description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              if (confirm(`Delete list "${activeCustomList.name}"? Books stay in your library.`)) {
                onDeleteList(activeCustomList.id);
                setActiveFilter('all');
              }
            }}
            className="p-2 rounded-lg text-ink-soft hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
            title="Delete list"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search, Filters & View Mode Bar */}
      <div className="shelf-card p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter your books by title, author, genre, mood..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-parchment-100 dark:bg-espresso-850 text-xs focus:outline-none focus:ring-2 focus:ring-terracotta/25"
          />
        </div>

        <select
          value={formatFilter}
          onChange={(e) => setFormatFilter(e.target.value as BookFormat | 'all')}
          className="px-2.5 py-2 rounded-xl bg-parchment-100 dark:bg-espresso-850 text-xs font-medium"
        >
          <option value="all">All Formats</option>
          {(Object.keys(FORMAT_LABELS) as BookFormat[]).map((f) => (
            <option key={f} value={f}>
              {FORMAT_LABELS[f]}
            </option>
          ))}
        </select>

        {allGenres.length > 0 && (
          <select
            value={genreFilter}
            onChange={(e) => setGenreFilter(e.target.value)}
            className="px-2.5 py-2 rounded-xl bg-parchment-100 dark:bg-espresso-850 text-xs font-medium max-w-[150px]"
          >
            <option value="all">All Genres</option>
            {allGenres.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        )}

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortOption)}
          className="px-2.5 py-2 rounded-xl bg-parchment-100 dark:bg-espresso-850 text-xs font-medium"
        >
          <option value="updated">Recently Updated</option>
          <option value="rating_desc">Highest Rated</option>
          <option value="added_desc">Recently Added</option>
          <option value="title_asc">Title (A–Z)</option>
          <option value="pages_desc">Longest First</option>
        </select>

        <div className="flex p-0.5 rounded-xl bg-parchment-200 dark:bg-espresso-800 ml-auto">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`p-1.5 rounded-lg ${
              viewMode === 'grid'
                ? 'bg-parchment-50 dark:bg-espresso-900 text-terracotta shadow-sm'
                : 'text-ink-soft'
            }`}
            title="Cover grid view"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`p-1.5 rounded-lg ${
              viewMode === 'table'
                ? 'bg-parchment-50 dark:bg-espresso-900 text-terracotta shadow-sm'
                : 'text-ink-soft'
            }`}
            title="Compact table view"
          >
            <ListIcon className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Books Display */}
      {filteredBooks.length === 0 ? (
        <div className="shelf-card p-12 text-center space-y-3">
          <p className="font-serif text-xl font-semibold text-ink-muted dark:text-[#C5B7A7]">
            No books match this shelf yet
          </p>
          <p className="text-xs text-ink-soft">
            {books.length === 0
              ? 'Start building your personal library by searching any title or ISBN.'
              : 'Try clearing a filter or add a book to this list from its detail drawer.'}
          </p>
          <button type="button" onClick={onOpenSearch} className="shelf-btn-primary text-xs">
            <BookPlus className="w-4 h-4" /> Add a Book
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
          {filteredBooks.map((book, idx) => (
            <button
              key={book.id}
              type="button"
              onClick={() => onSelectBook(book)}
              className="shelf-card p-3 text-left flex flex-col gap-2.5 group hover:-translate-y-1 hover:border-terracotta/40 transition-all relative"
            >
              {activeCustomList?.ranked && (
                <span className="absolute top-2 left-2 z-10 w-6 h-6 rounded-full bg-espresso-900/90 text-amberbook-light font-mono text-xs font-bold flex items-center justify-center shadow">
                  {idx + 1}
                </span>
              )}
              {book.favorite && (
                <span className="absolute top-2 right-2 z-10 p-1 rounded-full bg-parchment-50/90 dark:bg-espresso-900/90 text-terracotta shadow-sm">
                  <Heart className="w-3.5 h-3.5 fill-current" />
                </span>
              )}
              <div className="flex justify-center pt-1">
                <BookCover
                  title={book.title}
                  author={book.authors[0]}
                  coverUrl={book.coverUrl}
                  size="lg"
                />
              </div>
              <div className="space-y-1 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-serif font-bold text-sm leading-snug line-clamp-2 group-hover:text-terracotta dark:group-hover:text-terracotta-light">
                    {book.title}
                  </h3>
                  <p className="text-[11px] text-ink-muted dark:text-[#A89989] truncate">
                    {book.authors.join(', ')}
                  </p>
                </div>
                <div className="pt-1 flex items-center justify-between gap-1">
                  {book.rating ? (
                    <StarRating value={book.rating} readonly size="xs" showNumeric />
                  ) : (
                    <span className="text-[10px] font-mono text-ink-soft">
                      {STATUS_LABELS[book.status]}
                    </span>
                  )}
                  {book.status === 'currently_reading' && (
                    <span className="text-[10px] font-mono font-semibold text-terracotta dark:text-terracotta-light">
                      {book.progressPercent}%
                    </span>
                  )}
                </div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="shelf-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-parchment-200/70 dark:bg-espresso-850 text-ink-soft font-mono uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-4 py-3">Book</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Format</th>
                  <th className="px-3 py-3">Rating</th>
                  <th className="px-3 py-3 text-right">Pages</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-parchment-300/60 dark:divide-espresso-700/60">
                {filteredBooks.map((book) => (
                  <tr
                    key={book.id}
                    onClick={() => onSelectBook(book)}
                    className="hover:bg-parchment-200/40 dark:hover:bg-espresso-850 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <BookCover
                          title={book.title}
                          author={book.authors[0]}
                          coverUrl={book.coverUrl}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <p className="font-serif font-semibold text-sm truncate max-w-[260px]">
                            {book.title}
                          </p>
                          <p className="text-[11px] text-ink-soft truncate max-w-[240px]">
                            {book.authors.join(', ')}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className="shelf-pill bg-parchment-200 dark:bg-espresso-800 text-ink-muted dark:text-[#C5B7A7]">
                        {STATUS_LABELS[book.status]}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-ink-muted dark:text-[#A89989]">
                      {FORMAT_LABELS[book.format]}
                    </td>
                    <td className="px-3 py-3">
                      {book.rating ? (
                        <StarRating value={book.rating} readonly size="xs" showNumeric />
                      ) : (
                        <span className="text-ink-soft font-mono">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-ink-muted dark:text-[#A89989]">
                      {book.pageCount || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* New Custom List Modal */}
      {listModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso-950/60 backdrop-blur-sm p-4 animate-fadeIn"
          onClick={() => setListModalOpen(false)}
        >
          <form
            onSubmit={handleCreateList}
            onClick={(e) => e.stopPropagation()}
            className="shelf-card w-full max-w-md p-6 space-y-4 shadow-2xl animate-fadeUp"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-bold">Create Custom List</h3>
              <button
                type="button"
                onClick={() => setListModalOpen(false)}
                className="p-1.5 rounded-lg text-ink-soft hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">List Name *</label>
              <input
                required
                autoFocus
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="e.g. Cozy Autumn Reads, Best Sci-Fi, Re-read Someday"
                className="shelf-input"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">Description</label>
              <input
                value={newListDesc}
                onChange={(e) => setNewListDesc(e.target.value)}
                placeholder="What connects the books in this collection?"
                className="shelf-input"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={newListRanked}
                onChange={(e) => setNewListRanked(e.target.checked)}
                className="rounded accent-terracotta"
              />
              <span>Ranked list (numbered #1, #2, #3...)</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setListModalOpen(false)}
                className="shelf-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="shelf-btn-primary">
                Create List
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
