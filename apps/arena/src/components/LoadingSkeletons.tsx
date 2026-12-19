export function LoadingSkeletons() {
  return (
    <div className="space-y-8">
      {/* Broadcast Hero skeleton */}
      <div className="h-72 w-full rounded-xl border border-white/[0.06] bg-obsidian-900 skeleton-shimmer" />

      {/* Section bar skeleton */}
      <div className="flex items-center justify-between">
        <div className="h-5 w-32 rounded bg-white/[0.05] skeleton-shimmer" />
        <div className="h-7 w-44 rounded-md bg-white/[0.04] skeleton-shimmer" />
      </div>

      {/* 16:9 Broadcast Grid skeleton */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="overflow-hidden rounded-lg border border-white/[0.06] bg-obsidian-900"
          >
            <div className="aspect-[16/9] w-full skeleton-shimmer" />
            <div className="space-y-2 p-3.5">
              <div className="h-2.5 w-20 rounded bg-white/[0.05] skeleton-shimmer" />
              <div className="h-3.5 w-3/4 rounded bg-white/[0.06] skeleton-shimmer" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
