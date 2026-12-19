import React, { useState } from 'react';

interface BookCoverProps {
  title: string;
  author?: string;
  coverUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const COVER_PALETTES = [
  'from-[#8C3F2B] to-[#5E281B] text-[#FAF2E8]', // Terracotta cloth
  'from-[#2F5242] to-[#1D352B] text-[#F1F6F3]', // Forest linen
  'from-[#7B5B32] to-[#4F391D] text-[#FCF6EA]', // Burnished ochre
  'from-[#3B4258] to-[#232736] text-[#F2F4F8]', // Slate navy
  'from-[#6B3B4E] to-[#432230] text-[#FBF2F5]', // Mulberry wine
  'from-[#52463A] to-[#332B23] text-[#F7F1E9]', // Espresso cloth
];

function hashTitle(title: string): number {
  let h = 0;
  for (let i = 0; i < title.length; i++) {
    h = (h * 31 + title.charCodeAt(i)) >>> 0;
  }
  return h;
}

const SIZE_CLASSES: Record<NonNullable<BookCoverProps['size']>, string> = {
  xs: 'w-10 h-14 rounded-md',
  sm: 'w-14 h-20 rounded-lg',
  md: 'w-24 h-36 rounded-xl',
  lg: 'w-32 h-48 rounded-xl',
  xl: 'w-40 h-60 rounded-2xl',
};

export const BookCover: React.FC<BookCoverProps> = ({
  title,
  author,
  coverUrl,
  size = 'md',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);
  const palette = COVER_PALETTES[hashTitle(title || 'Book') % COVER_PALETTES.length];
  const sizeClass = SIZE_CLASSES[size];

  const showFallback = !coverUrl || imgError;

  return (
    <div
      className={`book-spine-effect relative overflow-hidden shrink-0 shadow-book select-none bg-parchment-200 dark:bg-espresso-800 ${sizeClass} ${className}`}
    >
      {!showFallback ? (
        <img
          src={coverUrl}
          alt={title}
          loading="lazy"
          onError={() => setImgError(true)}
          onLoad={(e) => {
            // Open Library returns a 1x1 gif if default=false isn't honored
            const img = e.currentTarget;
            if (img.naturalWidth <= 2 || img.naturalHeight <= 2) {
              setImgError(true);
            }
          }}
          className="w-full h-full object-cover"
        />
      ) : (
        <div
          className={`w-full h-full bg-gradient-to-br ${palette} p-2.5 flex flex-col justify-between`}
        >
          <div className="border-t border-b border-current/25 py-1">
            <p
              className={`font-serif font-semibold leading-tight line-clamp-3 ${
                size === 'xs'
                  ? 'text-[7px]'
                  : size === 'sm'
                  ? 'text-[9px]'
                  : size === 'md'
                  ? 'text-xs'
                  : 'text-sm'
              }`}
            >
              {title}
            </p>
          </div>
          {author && size !== 'xs' && (
            <p
              className={`opacity-80 truncate font-sans ${
                size === 'sm' ? 'text-[8px]' : 'text-[10px]'
              }`}
            >
              {author}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
