import type { ReactNode } from 'react';

export function InkStrokeRule({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 420 10"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`h-2.5 w-full text-[#171513] ${className}`}
      fill="none"
    >
      <path
        d="M2 5.4 C 74 3.2, 146 6.8, 224 4.8 C 296 3.1, 364 6.1, 418 4.4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeOpacity="0.32"
        strokeLinecap="round"
      />
      <path
        d="M12 6.3 C 102 4.6, 206 5.9, 320 4.9"
        stroke="currentColor"
        strokeWidth="0.7"
        strokeOpacity="0.16"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function InkBrushUnderline({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 180 12"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`block h-2.5 w-full text-[#171513] ${className}`}
      fill="none"
    >
      <path
        d="M3 7.8 Q 48 2.8, 96 6.5 T 177 5.2"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function InkCheckbox({
  checked,
  className = '',
}: {
  checked: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`h-5 w-5 shrink-0 text-[#171513] ${className}`}
      fill="none"
    >
      <path
        d="M4.2 5.1 C 8.4 4.1, 14.5 4.4, 19.2 4.8 C 19.8 9.2, 19.5 14.8, 19.0 19.4 C 13.8 19.8, 8.2 19.5, 4.4 19.1 C 3.9 14.2, 4.1 9.1, 4.2 5.1 Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={checked ? 'rgba(23, 21, 19, 0.06)' : 'none'}
      />
      {checked && (
        <path
          d="M6.8 12.2 L 10.6 16.4 C 13.4 12.1, 17.5 7.4, 21.6 3.6"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export function InkChoiceButton({
  active,
  onClick,
  children,
  className = '',
  title,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`relative inline-flex items-center justify-center px-2.5 py-1 text-sm leading-tight cursor-pointer transition-colors whitespace-nowrap ${
        active
          ? 'font-bold text-[#171513]'
          : 'text-[#57524C] hover:text-[#171513]'
      } ${className}`}
    >
      {active && (
        <svg
          viewBox="0 0 100 40"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full text-[#171513]"
          fill="none"
        >
          <path
            d="M8 21 C 6 8, 28 3, 52 4 C 79 4, 95 10, 94 21 C 94 31, 76 37, 49 36 C 21 36, 5 30, 8 18 C 9 13, 18 8, 28 6"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      )}
      <span className="relative z-10">{children}</span>
    </button>
  );
}

export function InkSealStamp({
  text,
  subtext,
  className = '',
}: {
  text: string;
  subtext?: string;
  className?: string;
}) {
  const defaultColor = /\btext-\[|\btext-(?!xs\b|sm\b|base\b|lg\b|xl\b|2xl\b|3xl\b|4xl\b|left\b|center\b|right\b)/.test(
    className
  )
    ? ''
    : 'text-[#171513]';
  const isCompact = /\bh-(?:9|10|11)\b/.test(className);
  return (
    <div
      className={`relative inline-flex flex-col items-center justify-center px-2.5 py-1.5 ${defaultColor} ${className}`}
    >
      <svg
        viewBox="0 0 80 80"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        fill="none"
      >
        <path
          d="M12 10 C 30 7, 52 9, 70 11 C 72 30, 71 51, 69 70 C 49 72, 29 70, 10 68 C 9 48, 10 29, 12 10 Z"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M16 15 C 32 13, 49 14, 65 15 C 66 31, 65 49, 64 65 C 47 66, 31 65, 15 64 C 14 47, 15 31, 16 15 Z"
          stroke="currentColor"
          strokeWidth="1"
          strokeOpacity="0.45"
          strokeDasharray="4 3"
        />
      </svg>
      <span
        className={`relative font-display leading-none font-bold ${
          isCompact ? 'text-lg' : 'text-2xl'
        }`}
      >
        {text}
      </span>
      {subtext && (
        <span className="relative mt-0.5 text-[10px] leading-none font-semibold opacity-85">
          {subtext}
        </span>
      )}
    </div>
  );
}

export function InkCompassDoodle({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 80"
      aria-hidden="true"
      className={`text-[#171513] ${className}`}
      fill="none"
    >
      <path
        d="M40 12 C 56 12, 68 24, 67 40 C 66 56, 54 68, 39 67 C 24 67, 12 55, 13 39 C 14 23, 26 11, 43 13"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="4 4"
        strokeLinecap="round"
      />
      <path
        d="M40 6 L40 74 M6 40 L74 40 M18 18 L62 62 M62 18 L18 62"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.35"
        strokeLinecap="round"
      />
      <circle cx="40" cy="40" r="3" fill="currentColor" />
      <path
        d="M17 55 C 27 48, 32 25, 49 27 C 56 28, 60 32, 64 21"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M57 22 L65 19 L64 28"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function InkBrushNibDoodle({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 76 64"
      aria-hidden="true"
      className={`text-[#171513] ${className}`}
      fill="none"
    >
      <path
        d="M10 50 C 20 34, 34 45, 46 28 C 52 20, 58 26, 65 14"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M54 10 L68 6 L63 20 C 59 18, 56 15, 54 10 Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="61" cy="13" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function InkMetronomeDoodle({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className={`text-[#171513] ${className}`}
      fill="none"
    >
      <path
        d="M22 54 L28 12 L36 12 L42 54 Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M18 54 L46 54"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M32 47 L49 17"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="44" cy="26" r="3" fill="currentColor" />
    </svg>
  );
}
