import React, { useState } from 'react';
import { Star } from 'lucide-react';

interface StarRatingProps {
  value?: number; // 0 to 5 in 0.5 increments
  onChange?: (val: number | undefined) => void;
  readonly?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showNumeric?: boolean;
}

const ICON_SIZES = {
  xs: 'w-3 h-3',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
};

export const StarRating: React.FC<StarRatingProps> = ({
  value = 0,
  onChange,
  readonly = false,
  size = 'md',
  showNumeric = false,
}) => {
  const [hoverVal, setHoverVal] = useState<number | null>(null);
  const displayVal = hoverVal !== null ? hoverVal : value || 0;
  const iconCls = ICON_SIZES[size];

  const handleStarInteraction = (
    e: React.MouseEvent<HTMLButtonElement>,
    starIndex: number,
    isClick: boolean
  ) => {
    if (readonly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const isLeftHalf = e.clientX - rect.left < rect.width / 2;
    const nextVal = starIndex - (isLeftHalf ? 0.5 : 0);
    if (isClick) {
      if (onChange) {
        onChange(value === nextVal ? undefined : nextVal);
      }
    } else {
      setHoverVal(nextVal);
    }
  };

  return (
    <div
      className="inline-flex items-center gap-0.5"
      onMouseLeave={() => setHoverVal(null)}
    >
      {[1, 2, 3, 4, 5].map((starIdx) => {
        const isFull = displayVal >= starIdx;
        const isHalf = !isFull && displayVal >= starIdx - 0.5;

        return (
          <button
            key={starIdx}
            type="button"
            disabled={readonly}
            onMouseMove={(e) => handleStarInteraction(e, starIdx, false)}
            onClick={(e) => handleStarInteraction(e, starIdx, true)}
            aria-label={`Rate ${starIdx} stars`}
            className={`relative p-0.5 ${
              readonly ? 'cursor-default' : 'cursor-pointer hover:scale-110 transition-transform'
            }`}
          >
            {/* Empty base star */}
            <Star
              className={`${iconCls} text-parchment-400 dark:text-espresso-600`}
              strokeWidth={1.75}
            />
            {/* Full or Half gold overlay */}
            {(isFull || isHalf) && (
              <span
                className="absolute inset-0 p-0.5 overflow-hidden pointer-events-none"
                style={{ width: isHalf ? '50%' : '100%' }}
              >
                <Star
                  className={`${iconCls} text-amberbook dark:text-amberbook-light fill-amberbook dark:fill-amberbook-light`}
                  strokeWidth={1.75}
                />
              </span>
            )}
          </button>
        );
      })}
      {showNumeric && (value || 0) > 0 && (
        <span className="ml-1.5 font-mono text-xs font-semibold text-ink-muted dark:text-[#C5B7A7]">
          {Number(value).toFixed(value % 1 === 0 ? 1 : 1)}
        </span>
      )}
    </div>
  );
};
