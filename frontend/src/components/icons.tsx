import type { ReactNode } from 'react'

// Inline Lucide icons. See ../../LUCIDE-LICENSE.
const glyphs = {
  dashboard: <><rect width="7" height="9" x="3" y="3" rx="1" /><rect width="7" height="5" x="14" y="3" rx="1" /><rect width="7" height="9" x="14" y="12" rx="1" /><rect width="7" height="5" x="3" y="16" rx="1" /></>,
  dumbbell: <><path d="m6.5 6.5 11 11M21 21l-1-1M3 3l1 1m14-2 4 4m-6 0 4 4M2 18l4 4m0-6 4 4" /><path d="m16 6 3-3 2 2-3 3M6 16l-3 3 2 2 3-3" /></>,
  flag: <path d="M5 22V3c5-4 9 4 15 0v11c-6 4-10-4-15 0" />,
  utensils: <><path d="M3 2v7c0 1.1.9 2 2 2h4c1.1 0 2-.9 2-2V2M7 2v20M21 2v20m0-20a5 5 0 0 0-5 5v5h5" /></>,
  wine: <><path d="M8 22h8m-4-7v7M7 8h10M5.8 10a6 6 0 0 0 12.4 0L17 3H7z" /></>,
  ticket: <path d="M4 6h16a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V8a2 2 0 0 1 2-2ZM13 6v2m0 3v2m0 3v2" />,
  chevron: <path d="m9 18 6-6-6-6" />,
  check: <path d="m20 6-11 11-5-5" />,
  x: <path d="m18 6-12 12M6 6l12 12" />,
  arrow: <path d="M5 12h14m-7-7 7 7-7 7" />,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof glyphs

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg aria-hidden="true" className={className} width="24" height="24" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      {glyphs[name]}
    </svg>
  )
}
