import type { ComponentProps } from 'react'

// shadcn/ui Card, adapted to the tracker's spacing and theme tokens.
export function Card({ className = '', ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card"
      className={`flex flex-col rounded-xl border border-border bg-card text-card-foreground shadow-sm ${className}`}
      {...props}
    />
  )
}
