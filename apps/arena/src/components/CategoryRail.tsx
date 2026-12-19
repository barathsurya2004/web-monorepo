import { getSportMeta } from '@/utils/sports';

interface CategoryRailProps {
  categories: string[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  countsByCategory: Record<string, number>;
  totalCount: number;
}

export function CategoryRail({
  categories,
  selectedCategory,
  onSelectCategory,
  countsByCategory,
  totalCount,
}: CategoryRailProps) {
  const allItems = ['all', ...categories];

  return (
    <nav
      aria-label="Sports categories"
      className="border-b border-white/[0.08]"
    >
      <div className="no-scrollbar -mb-px flex items-center gap-6 overflow-x-auto">
        {allItems.map((cat) => {
          const isActive = selectedCategory === cat;
          const meta = getSportMeta(cat);
          const count = cat === 'all' ? totalCount : countsByCategory[cat] ?? 0;

          return (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectCategory(cat)}
              className={`relative flex shrink-0 items-baseline gap-1.5 pb-3 pt-1 text-[13px] font-medium transition-colors ${
                isActive
                  ? 'text-white'
                  : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              <span>{cat === 'all' ? 'All' : meta.label}</span>
              {count > 0 && (
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    isActive ? 'text-zinc-300' : 'text-zinc-600'
                  }`}
                >
                  {count}
                </span>
              )}
              {isActive && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-white" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
