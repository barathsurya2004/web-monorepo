import { useState } from 'react';
import { getInitials } from '@/utils/sports';

interface TeamLogoProps {
  name: string;
  logo?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  bare?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-5 h-5 text-[9px]',
  sm: 'w-7 h-7 text-[10px]',
  md: 'w-10 h-10 text-xs',
  lg: 'w-14 h-14 text-sm',
  xl: 'w-16 h-16 sm:w-20 sm:h-20 text-base',
};

export function TeamLogo({
  name,
  logo,
  size = 'md',
  bare = false,
  className = '',
}: TeamLogoProps) {
  const [failed, setFailed] = useState(false);
  const boxClass = SIZE_MAP[size];

  if (!logo || failed) {
    return (
      <div
        className={`${boxClass} shrink-0 rounded-md bg-white/[0.06] border border-white/[0.08] flex items-center justify-center font-display font-bold tracking-wider text-zinc-300 select-none ${className}`}
        aria-hidden="true"
      >
        {getInitials(name)}
      </div>
    );
  }

  if (bare) {
    return (
      <img
        src={logo}
        alt={name}
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${boxClass} shrink-0 object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)] ${className}`}
      />
    );
  }

  return (
    <div
      className={`${boxClass} shrink-0 flex items-center justify-center overflow-hidden ${className}`}
    >
      <img
        src={logo}
        alt={name}
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain drop-shadow-[0_4px_14px_rgba(0,0,0,0.6)]"
      />
    </div>
  );
}
