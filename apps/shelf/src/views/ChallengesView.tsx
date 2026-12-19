import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Edit3,
  Plus,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  AnnualChallenge,
  BookEntry,
  BookFormat,
  BookQuote,
  CustomChallenge,
  FORMAT_LABELS,
  MonthlyRecommendation,
  ReadingSession,
  ReadingStatus,
  RecommendationStatus,
} from '../types';
import {
  computeChallengePace,
  evaluateCustomChallenge,
  getFinishedReadsForYear,
} from '../utils/analytics';
import { BookCover } from '../components/BookCover';
import { RecommendationsSection } from '../components/RecommendationsSection';

interface ChallengesViewProps {
  books: BookEntry[];
  sessions: ReadingSession[];
  quotes: BookQuote[];
  challenges: AnnualChallenge[];
  goals: CustomChallenge[];
  recommendations: MonthlyRecommendation[];
  onUpsertAnnualChallenge: (challenge: Omit<AnnualChallenge, 'id' | 'updatedAt'>) => void;
  onUpsertCustomChallenge: (goal: CustomChallenge) => void;
  onDeleteCustomChallenge: (goalId: string) => void;
  onAcceptRecommendation: (rec: MonthlyRecommendation, status: ReadingStatus) => BookEntry;
  onUpdateRecommendationStatus: (recId: string, status: RecommendationStatus) => void;
  onDeleteRecommendation: (recId: string) => void;
  onImportRecommendations: (incoming: MonthlyRecommendation[], replaceMonth?: string) => number;
  onSelectBook: (book: BookEntry) => void;
}

export const ChallengesView: React.FC<ChallengesViewProps> = ({
  books,
  sessions,
  quotes,
  challenges,
  goals,
  recommendations,
  onUpsertAnnualChallenge,
  onUpsertCustomChallenge,
  onDeleteCustomChallenge,
  onAcceptRecommendation,
  onUpdateRecommendationStatus,
  onDeleteRecommendation,
  onImportRecommendations,
  onSelectBook,
}) => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const nextYear = currentYear + 1;
  // In December, default straight to next year's challenge (2027!) so it's ready to plan & start
  const [selectedYear, setSelectedYear] = useState<number>(
    now.getMonth() === 11 ? nextYear : currentYear
  );
  const [editingAnnual, setEditingAnnual] = useState(false);

  const activeChallenge: AnnualChallenge = useMemo(() => {
    return (
      challenges.find((c) => c.year === selectedYear) || {
        id: `chal-${selectedYear}`,
        year: selectedYear,
        targetBooks: 24,
        targetPages: 8000,
        dailyPagesGoal: 25,
        dailyMinutesGoal: 30,
        updatedAt: new Date().toISOString(),
      }
    );
  }, [challenges, selectedYear]);

  // Edit annual challenge fields
  const [targetBooks, setTargetBooks] = useState(String(activeChallenge.targetBooks));
  const [targetPages, setTargetPages] = useState(String(activeChallenge.targetPages || ''));
  const [dailyPages, setDailyPages] = useState(String(activeChallenge.dailyPagesGoal || '25'));
  const [dailyMinutes, setDailyMinutes] = useState(String(activeChallenge.dailyMinutesGoal || '30'));

  // Create custom challenge modal
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalType, setGoalType] = useState<'rule' | 'prompts'>('rule');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalDesc, setGoalDesc] = useState('');
  const [ruleTarget, setRuleTarget] = useState('5');
  const [ruleGenre, setRuleGenre] = useState('');
  const [ruleMinPages, setRuleMinPages] = useState('');
  const [ruleMaxYear, setRuleMaxYear] = useState('');
  const [ruleFormat, setRuleFormat] = useState<BookFormat | ''>('');
  const [ruleOwnedOnly, setRuleOwnedOnly] = useState(false);
  const [promptsText, setPromptsText] = useState(
    'A translated novel\nA book published before 1970\nA debut author\nA book set in another continent\nA non-fiction deep dive'
  );

  const pace = computeChallengePace(books, sessions, activeChallenge);
  const finishedInYear = getFinishedReadsForYear(books, selectedYear);
  const yearGoals = goals.filter((g) => g.year === selectedYear);

  const availableYears = useMemo(() => {
    const set = new Set<number>([nextYear, currentYear, currentYear - 1]);
    challenges.forEach((c) => set.add(c.year));
    books.forEach((b) =>
      b.readCycles.forEach((c) => {
        if (c.finishedAt) set.add(Number(c.finishedAt.slice(0, 4)));
      })
    );
    return Array.from(set)
      .filter((y) => y > 1990)
      .sort((a, b) => b - a);
  }, [books, challenges, currentYear, nextYear]);

  const openEditAnnual = () => {
    setTargetBooks(String(activeChallenge.targetBooks));
    setTargetPages(String(activeChallenge.targetPages || ''));
    setDailyPages(String(activeChallenge.dailyPagesGoal || 25));
    setDailyMinutes(String(activeChallenge.dailyMinutesGoal || 30));
    setEditingAnnual(true);
  };

  const handleSaveAnnual = (e: React.FormEvent) => {
    e.preventDefault();
    onUpsertAnnualChallenge({
      year: selectedYear,
      targetBooks: Math.max(1, Number(targetBooks) || 12),
      targetPages: targetPages ? Number(targetPages) : undefined,
      dailyPagesGoal: dailyPages ? Number(dailyPages) : undefined,
      dailyMinutesGoal: dailyMinutes ? Number(dailyMinutes) : undefined,
    });
    setEditingAnnual(false);
  };

  const handleCreateGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    const nowIso = new Date().toISOString();

    const newGoal: CustomChallenge = {
      id: `goal-${Date.now().toString(36)}`,
      year: selectedYear,
      title: goalTitle.trim(),
      description: goalDesc.trim() || undefined,
      type: goalType,
      rule:
        goalType === 'rule'
          ? {
              targetCount: Math.max(1, Number(ruleTarget) || 5),
              genreIncludes: ruleGenre.trim() || undefined,
              minPages: ruleMinPages ? Number(ruleMinPages) : undefined,
              maxPublishedYear: ruleMaxYear ? Number(ruleMaxYear) : undefined,
              format: ruleFormat || undefined,
              ownedOnly: ruleOwnedOnly || undefined,
            }
          : undefined,
      prompts:
        goalType === 'prompts'
          ? promptsText
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean)
              .map((label, i) => ({ id: `pr-${Date.now().toString(36)}-${i}`, label }))
          : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    onUpsertCustomChallenge(newGoal);
    setGoalTitle('');
    setGoalDesc('');
    setRuleGenre('');
    setRuleMinPages('');
    setRuleMaxYear('');
    setRuleFormat('');
    setRuleOwnedOnly(false);
    setGoalModalOpen(false);
  };

  const addQuickTemplate = (template: 'owned_tbr' | 'nonfiction' | 'classics' | 'bingo') => {
    const nowIso = new Date().toISOString();
    if (template === 'owned_tbr') {
      onUpsertCustomChallenge({
        id: `goal-${Date.now().toString(36)}`,
        year: selectedYear,
        title: 'Owned Shelf Clear-Out',
        description: 'Finish books you already own before buying more',
        type: 'rule',
        rule: { targetCount: 10, ownedOnly: true },
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    } else if (template === 'nonfiction') {
      onUpsertCustomChallenge({
        id: `goal-${Date.now().toString(36)}`,
        year: selectedYear,
        title: 'Non-Fiction Deep Dives',
        description: 'Read 6 Non-Fiction titles this year',
        type: 'rule',
        rule: { targetCount: 6, genreIncludes: 'Non-Fiction' },
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    } else if (template === 'classics') {
      onUpsertCustomChallenge({
        id: `goal-${Date.now().toString(36)}`,
        year: selectedYear,
        title: 'Timeless Classics',
        description: 'Finish 4 books published before 1975',
        type: 'rule',
        rule: { targetCount: 4, maxPublishedYear: 1975 },
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    } else {
      onUpsertCustomChallenge({
        id: `goal-${Date.now().toString(36)}`,
        year: selectedYear,
        title: `${selectedYear} Reading Bingo`,
        description: 'Stretch your reading comfort zone with 6 curated prompts',
        type: 'prompts',
        prompts: [
          { id: 'p1', label: 'A translated novel' },
          { id: 'p2', label: 'A book over 500 pages' },
          { id: 'p3', label: 'A book recommended by a friend' },
          { id: 'p4', label: 'A biography or memoir' },
          { id: 'p5', label: 'A classic published before 1970' },
          { id: 'p6', label: 'A re-read of an old favorite' },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  };

  const assignBookToPrompt = (goal: CustomChallenge, promptId: string, bookId: string) => {
    const updatedPrompts = (goal.prompts || []).map((p) =>
      p.id === promptId ? { ...p, bookId: bookId || undefined } : p
    );
    onUpsertCustomChallenge({ ...goal, prompts: updatedPrompts });
  };

  const pagesPct =
    activeChallenge.targetPages && activeChallenge.targetPages > 0
      ? Math.min(100, Math.round((pace.pagesReadThisYear / activeChallenge.targetPages) * 100))
      : 0;

  return (
    <div className="space-y-6 animate-fadeUp">
      {/* Header + Year Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-terracotta dark:text-terracotta-light font-semibold">
            Milestones, Habits & Curated Picks
          </p>
          <h1 className="font-serif text-3xl font-bold tracking-tight">Challenges & Recommendations</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 rounded-xl bg-parchment-200 dark:bg-espresso-800 gap-1">
            {availableYears.slice(0, 4).map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => setSelectedYear(y)}
                className={`px-3 py-1 rounded-lg font-mono text-xs font-semibold transition-all ${
                  selectedYear === y
                    ? 'bg-parchment-50 dark:bg-espresso-900 text-terracotta dark:text-terracotta-light shadow-sm'
                    : 'text-ink-soft hover:text-ink dark:hover:text-white'
                }`}
              >
                {y}
                {y > currentYear ? ' ✦' : ''}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setGoalModalOpen(true)}
            className="shelf-btn-primary text-xs"
          >
            <Plus className="w-4 h-4" /> New Custom Challenge
          </button>
        </div>
      </div>

      {/* Annual Reading Challenge Hero Card */}
      <section className="shelf-card p-6 space-y-5 bg-gradient-to-br from-parchment-50 to-parchment-200/40 dark:from-espresso-900 dark:to-espresso-850">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Target className="w-5 h-5 text-terracotta dark:text-terracotta-light" />
              <h2 className="font-serif text-2xl font-bold">{selectedYear} Reading Challenge</h2>
              {pace.paceStatus === 'upcoming' && (
                <span className="shelf-pill bg-amberbook-soft dark:bg-amberbook/20 text-amberbook dark:text-amberbook-light font-mono text-[11px] font-semibold">
                  Starts in {pace.daysUntilStart} {pace.daysUntilStart === 1 ? 'day' : 'days'}
                </span>
              )}
            </div>
            <p className="text-xs text-ink-muted dark:text-[#A89989]">
              {pace.paceStatus === 'upcoming'
                ? `Your ${selectedYear} Reading Challenge is queued up! Target: ${pace.targetBooks} books (${pace.booksPerMonthNeeded} books/month). Line up your side-quests and monthly picks now.`
                : pace.paceStatus === 'completed'
                ? `Congratulations! You reached your ${pace.targetBooks}-book goal for ${selectedYear}.`
                : pace.paceStatus === 'ahead'
                ? `You're ${Math.abs(pace.deltaBooks)} books ahead of pace. Keep the rhythm going!`
                : pace.paceStatus === 'behind'
                ? `You're ${Math.abs(pace.deltaBooks)} books behind linear pace — about ${pace.booksPerMonthNeeded} books/month to finish strong.`
                : `Right on pace! Aim for ${pace.booksPerMonthNeeded} books/month to hit your target.`}
            </p>
          </div>
          <button
            type="button"
            onClick={openEditAnnual}
            className="shelf-btn-secondary text-xs py-2"
          >
            <Edit3 className="w-3.5 h-3.5" /> Edit {selectedYear} Goals
          </button>
        </div>

        {/* Dual Progress Bars: Books & Pages */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-parchment-50/90 dark:bg-espresso-900 border border-parchment-300/70 dark:border-espresso-700/70 space-y-2.5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-mono uppercase tracking-wider text-ink-soft font-semibold">
                Books Goal
              </span>
              <span className="font-serif text-2xl font-bold">
                {pace.booksCompleted}{' '}
                <span className="text-sm font-normal text-ink-soft">/ {pace.targetBooks}</span>
              </span>
            </div>
            <div className="h-3 rounded-full bg-parchment-200 dark:bg-espresso-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-terracotta to-amberbook transition-all duration-500"
                style={{ width: `${pace.percentComplete}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono text-ink-soft">
              <span>{pace.percentComplete}% complete</span>
              <span>{pace.remainingBooks} remaining</span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-parchment-50/90 dark:bg-espresso-900 border border-parchment-300/70 dark:border-espresso-700/70 space-y-2.5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-mono uppercase tracking-wider text-ink-soft font-semibold">
                Pages Goal
              </span>
              <span className="font-serif text-2xl font-bold">
                {pace.pagesReadThisYear.toLocaleString()}
                {activeChallenge.targetPages ? (
                  <span className="text-sm font-normal text-ink-soft">
                    {' '}
                    / {activeChallenge.targetPages.toLocaleString()}
                  </span>
                ) : null}
              </span>
            </div>
            <div className="h-3 rounded-full bg-parchment-200 dark:bg-espresso-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sage to-amberbook transition-all duration-500"
                style={{ width: `${pagesPct}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono text-ink-soft">
              <span>
                Daily habit: {activeChallenge.dailyPagesGoal || 25}p /{' '}
                {activeChallenge.dailyMinutesGoal || 30}m
              </span>
              {activeChallenge.targetPages && <span>{pagesPct}% complete</span>}
            </div>
          </div>
        </div>

        {/* Cover Wall of Finished Books */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-mono uppercase tracking-wider font-semibold text-ink-soft">
            {selectedYear} Finished Books Wall ({finishedInYear.length})
          </h3>
          {finishedInYear.length === 0 ? (
            <p className="text-xs text-ink-soft py-2">
              Finished books from {selectedYear} will form your visual cover wall here.
            </p>
          ) : (
            <div className="flex flex-wrap gap-3">
              {finishedInYear.map((item, idx) => (
                <button
                  key={`${item.book.id}-${idx}`}
                  type="button"
                  onClick={() => onSelectBook(item.book)}
                  className="group hover:-translate-y-1 transition-transform"
                  title={`${item.book.title} — finished ${item.finishedAt}`}
                >
                  <BookCover
                    title={item.book.title}
                    author={item.book.authors[0]}
                    coverUrl={item.book.coverUrl}
                    size="sm"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Monthly Agent Recommendations */}
      <RecommendationsSection
        books={books}
        quotes={quotes}
        challenges={challenges}
        goals={goals}
        recommendations={recommendations}
        onAccept={onAcceptRecommendation}
        onUpdateStatus={onUpdateRecommendationStatus}
        onDelete={onDeleteRecommendation}
        onImportBatch={onImportRecommendations}
        onSelectBook={onSelectBook}
      />

      {/* Custom Personal Challenges */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-amberbook dark:text-amberbook-light" />
            <h2 className="font-serif text-xl font-bold">Personal Side-Quests & Bingo</h2>
          </div>
        </div>

        {/* Quick Starter Templates if few goals exist */}
        {yearGoals.length === 0 && (
          <div className="shelf-card p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="w-4 h-4 text-amberbook" />
              <span>Start a personalised reading challenge in one click</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(
                [
                  ['owned_tbr', 'Owned Shelf Clear-Out', 'Auto-tracks owned books you finish'],
                  ['nonfiction', 'Non-Fiction Focus', 'Auto-tracks 6 Non-Fiction reads'],
                  ['classics', 'Pre-1975 Classics', 'Auto-tracks 4 classic titles'],
                  ['bingo', 'Reading Bingo (6 Prompts)', 'Assign books to fun curated prompts'],
                ] as const
              ).map(([key, title, desc]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => addQuickTemplate(key)}
                  className="p-4 rounded-xl text-left bg-parchment-100/80 dark:bg-espresso-850 hover:border-terracotta/50 border border-parchment-300 dark:border-espresso-700 transition-all space-y-1"
                >
                  <p className="font-serif font-bold text-sm">{title}</p>
                  <p className="text-[11px] text-ink-soft">{desc}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {yearGoals.map((goal) => {
            const evalRes = evaluateCustomChallenge(goal, books);
            return (
              <div key={goal.id} className="shelf-card p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-serif text-lg font-bold">{goal.title}</h3>
                      <span className="shelf-pill bg-parchment-200 dark:bg-espresso-800 text-[10px] font-mono uppercase">
                        {goal.type === 'rule' ? 'Auto-Tracked' : 'Prompts'}
                      </span>
                    </div>
                    {goal.description && (
                      <p className="text-xs text-ink-muted dark:text-[#A89989] mt-0.5">
                        {goal.description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteCustomChallenge(goal.id)}
                    className="p-1.5 rounded-lg text-ink-soft hover:text-red-500"
                    title="Delete challenge"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="font-semibold text-terracotta dark:text-terracotta-light">
                      {evalRes.completed} / {evalRes.target}
                    </span>
                    <span className="text-ink-soft">{evalRes.percent}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-parchment-200 dark:bg-espresso-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-sage dark:bg-sage-light transition-all"
                      style={{ width: `${evalRes.percent}%` }}
                    />
                  </div>
                </div>

                {goal.type === 'rule' ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-mono text-ink-soft">
                      {goal.rule?.genreIncludes && (
                        <span className="shelf-pill bg-parchment-200/70 dark:bg-espresso-800">
                          Genre: {goal.rule.genreIncludes}
                        </span>
                      )}
                      {goal.rule?.minPages && (
                        <span className="shelf-pill bg-parchment-200/70 dark:bg-espresso-800">
                          ≥ {goal.rule.minPages} pages
                        </span>
                      )}
                      {goal.rule?.maxPublishedYear && (
                        <span className="shelf-pill bg-parchment-200/70 dark:bg-espresso-800">
                          Published ≤ {goal.rule.maxPublishedYear}
                        </span>
                      )}
                      {goal.rule?.format && (
                        <span className="shelf-pill bg-parchment-200/70 dark:bg-espresso-800">
                          {FORMAT_LABELS[goal.rule.format]}
                        </span>
                      )}
                      {goal.rule?.ownedOnly && (
                        <span className="shelf-pill bg-parchment-200/70 dark:bg-espresso-800">
                          Owned copies only
                        </span>
                      )}
                    </div>
                    {evalRes.matchingBooks.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {evalRes.matchingBooks.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => onSelectBook(b)}
                            title={b.title}
                          >
                            <BookCover
                              title={b.title}
                              author={b.authors[0]}
                              coverUrl={b.coverUrl}
                              size="xs"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(goal.prompts || []).map((slot) => (
                      <div
                        key={slot.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-parchment-100/80 dark:bg-espresso-850 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${
                              slot.bookId
                                ? 'text-sage dark:text-sage-light'
                                : 'text-parchment-400 dark:text-espresso-600'
                            }`}
                          />
                          <span
                            className={
                              slot.bookId ? 'line-through text-ink-soft' : 'font-medium'
                            }
                          >
                            {slot.label}
                          </span>
                        </div>
                        <select
                          value={slot.bookId || ''}
                          onChange={(e) => assignBookToPrompt(goal, slot.id, e.target.value)}
                          className="px-2 py-1 rounded-lg bg-parchment-50 dark:bg-espresso-900 border border-parchment-300 dark:border-espresso-700 text-[11px] max-w-[180px]"
                        >
                          <option value="">Assign book...</option>
                          {books.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Edit Annual Challenge Modal */}
      {editingAnnual && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso-950/60 backdrop-blur-sm p-4"
          onClick={() => setEditingAnnual(false)}
        >
          <form
            onSubmit={handleSaveAnnual}
            onClick={(e) => e.stopPropagation()}
            className="shelf-card w-full max-w-md p-6 space-y-4 shadow-2xl animate-fadeUp"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-bold">{selectedYear} Reading Goals</h3>
              <button type="button" onClick={() => setEditingAnnual(false)}>
                <X className="w-4 h-4 text-ink-soft" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">Target Books *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={targetBooks}
                  onChange={(e) => setTargetBooks(e.target.value)}
                  className="shelf-input font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">Target Pages</label>
                <input
                  type="number"
                  min={0}
                  value={targetPages}
                  onChange={(e) => setTargetPages(e.target.value)}
                  placeholder="e.g. 8000"
                  className="shelf-input font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">Daily Pages Habit</label>
                <input
                  type="number"
                  min={1}
                  value={dailyPages}
                  onChange={(e) => setDailyPages(e.target.value)}
                  className="shelf-input font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">Daily Minutes Habit</label>
                <input
                  type="number"
                  min={1}
                  value={dailyMinutes}
                  onChange={(e) => setDailyMinutes(e.target.value)}
                  className="shelf-input font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingAnnual(false)}
                className="shelf-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="shelf-btn-primary">
                Save Goals
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Custom Challenge Modal */}
      {goalModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso-950/60 backdrop-blur-sm p-4"
          onClick={() => setGoalModalOpen(false)}
        >
          <form
            onSubmit={handleCreateGoal}
            onClick={(e) => e.stopPropagation()}
            className="shelf-card w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl animate-fadeUp"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-bold">New {selectedYear} Custom Challenge</h3>
              <button type="button" onClick={() => setGoalModalOpen(false)}>
                <X className="w-4 h-4 text-ink-soft" />
              </button>
            </div>

            <div className="flex p-1 rounded-xl bg-parchment-200 dark:bg-espresso-800 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setGoalType('rule')}
                className={`flex-1 py-1.5 rounded-lg ${
                  goalType === 'rule'
                    ? 'bg-parchment-50 dark:bg-espresso-900 shadow-sm'
                    : 'text-ink-soft'
                }`}
              >
                Auto-Tracked Rule
              </button>
              <button
                type="button"
                onClick={() => setGoalType('prompts')}
                className={`flex-1 py-1.5 rounded-lg ${
                  goalType === 'prompts'
                    ? 'bg-parchment-50 dark:bg-espresso-900 shadow-sm'
                    : 'text-ink-soft'
                }`}
              >
                Prompt / Bingo List
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">Challenge Title *</label>
              <input
                required
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                placeholder={
                  goalType === 'rule'
                    ? 'e.g. Read 5 Sci-Fi Books'
                    : 'e.g. Around the World Reading Bingo'
                }
                className="shelf-input"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">Description</label>
              <input
                value={goalDesc}
                onChange={(e) => setGoalDesc(e.target.value)}
                placeholder="Optional personal motivation..."
                className="shelf-input"
              />
            </div>

            {goalType === 'rule' ? (
              <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-parchment-100 dark:bg-espresso-850">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">Target Count *</label>
                  <input
                    type="number"
                    min={1}
                    value={ruleTarget}
                    onChange={(e) => setRuleTarget(e.target.value)}
                    className="shelf-input font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">Genre Contains</label>
                  <input
                    value={ruleGenre}
                    onChange={(e) => setRuleGenre(e.target.value)}
                    placeholder="e.g. Sci-Fi, History"
                    className="shelf-input"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">Min Pages</label>
                  <input
                    type="number"
                    value={ruleMinPages}
                    onChange={(e) => setRuleMinPages(e.target.value)}
                    placeholder="e.g. 500"
                    className="shelf-input font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">Published Before Year</label>
                  <input
                    type="number"
                    value={ruleMaxYear}
                    onChange={(e) => setRuleMaxYear(e.target.value)}
                    placeholder="e.g. 1975"
                    className="shelf-input font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">Format</label>
                  <select
                    value={ruleFormat}
                    onChange={(e) => setRuleFormat(e.target.value as BookFormat | '')}
                    className="shelf-input text-xs"
                  >
                    <option value="">Any format</option>
                    {(Object.keys(FORMAT_LABELS) as BookFormat[]).map((f) => (
                      <option key={f} value={f}>
                        {FORMAT_LABELS[f]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ruleOwnedOnly}
                      onChange={(e) => setRuleOwnedOnly(e.target.checked)}
                      className="rounded accent-terracotta"
                    />
                    <span>Owned copies only</span>
                  </label>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">
                  Prompts (one per line)
                </label>
                <textarea
                  rows={6}
                  value={promptsText}
                  onChange={(e) => setPromptsText(e.target.value)}
                  className="shelf-input text-xs"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                className="shelf-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="shelf-btn-primary">
                Create Challenge
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
