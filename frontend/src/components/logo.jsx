import { Link } from 'react-router-dom'
import { cn } from '../lib/utils'

/**
 * Heritage Monogram + Wordmark Logo
 * Supports `tone="dark"` (on light ivory backgrounds) and `tone="light"` (on dark hero / midnight footer).
 */
export function Logo({ className = '', compact = false, tone = 'dark' }) {
  const isLight = tone === 'light'

  return (
    <Link to="/" className={cn('group inline-flex items-center gap-2.5 outline-none', className)}>
      <span
        className={cn(
          'relative flex size-9 shrink-0 items-center justify-center rounded-xl border transition-transform duration-300 group-hover:scale-105',
          isLight
            ? 'border-[#d4a65a]/50 bg-[#0d2430]/80 text-[#e2bd78]'
            : 'border-[#c89b52]/40 bg-[#0d2b36] text-[#e2bd78] shadow-sm'
        )}
      >
        {/* Calligraphic Lotus / Compass Monogram */}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-5 transition-transform duration-500 group-hover:rotate-6"
          aria-hidden="true"
        >
          <path d="M12 3v18" />
          <path d="M12 7c3.2-2 6 0 6 3.5S14.5 16 12 17c-2.5-1-6-3-6-6.5S8.8 5 12 7Z" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              'font-serif text-[22px] font-semibold tracking-wide',
              isLight ? 'text-[#fcfaf6]' : 'text-[#1b1917]'
            )}
          >
            YATRA <span className="text-[#c89b52] italic font-normal">AI</span>
          </span>
          <span
            className={cn(
              'mt-0.5 text-[9px] font-medium tracking-[0.22em] uppercase',
              isLight ? 'text-[#e2bd78]/85' : 'text-[#686056]'
            )}
          >
            Journeys Beyond Ordinary
          </span>
        </span>
      )}
    </Link>
  )
}
