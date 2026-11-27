import type { SumiPackEmblem } from '../lib/brushShare';

interface BrandIconProps {
  className?: string;
}

/**
 * Unified paintbrush + musical eighth-note mark:
 * - Bottom-left: ink-loaded brush bristle tuft forming the notehead
 * - Middle: ferrule collar + tapered brush handle forming the stem
 * - Top-right: sweeping ink brushstroke forming the note flag
 */
export function BrandIcon({ className = 'h-6 w-6' }: BrandIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M15.1 4.2C15.9 4.2 16.4 4.8 16.7 5.6C18 8.2 23.8 10.2 23.8 15.9C23.8 18.4 22.4 20.6 20.6 21.6C21.6 19.5 21.8 17.2 20.7 15.1C19.8 13.4 18.1 12.2 16.5 11.4V17.5H13.9L14.5 5.3C14.6 4.6 14.8 4.2 15.1 4.2Z"
        fill="currentColor"
      />
      <path
        d="M13.6 17.8H16.8L17.2 21.1H13.2L13.6 17.8Z"
        fill="#FFFFFF"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M13.3 21C10.4 21.1 8.7 23.4 7 25.9C9.8 27.2 13.8 26.9 15.8 24.7C16.9 23.5 17.2 22 16.9 21H13.3Z"
        fill="currentColor"
      />
      <path
        d="M12.1 22.4C11 23.2 10.3 24.1 9.6 24.9"
        stroke="#FFFFFF"
        strokeWidth="1"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface PackEmblemIconProps {
  emblem: SumiPackEmblem;
  className?: string;
}

export function PackEmblemIcon({ emblem, className = 'h-5 w-5' }: PackEmblemIconProps) {
  if (emblem === 'nota-pincel') {
    return <BrandIcon className={className} />;
  }
  if (emblem === 'gota') {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        <path
          d="M12 2.8C12 2.8 5.5 10.6 5.5 15.1C5.5 18.8 8.4 21.5 12 21.5C15.6 21.5 18.5 18.8 18.5 15.1C18.5 10.6 12 2.8 12 2.8Z"
          fill="currentColor"
        />
        <path
          d="M9.3 15.6C9.3 17.2 10.4 18.4 11.9 18.6"
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (emblem === 'pluma') {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        <path
          d="M19.5 4.5C14.2 4.8 9.5 8 7.5 13L5 19.5L11.5 17C16.5 15 19.2 9.8 19.5 4.5Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M5 19.5L13 11.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (emblem === 'onda') {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
        <path
          d="M3 12H6.5L9 6.5L12 17.5L15 8.5L17.5 12H21"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle cx="8" cy="17.5" r="3" fill="currentColor" />
      <circle cx="17" cy="15.5" r="3" fill="currentColor" />
      <path
        d="M10.5 17.5V6.5L19.5 4.5V15.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
