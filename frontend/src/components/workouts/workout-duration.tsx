import { useEffect, useState } from 'react'

export function WorkoutDuration({ startedAt, completedAt }: { startedAt: string; completedAt?: string | null }) {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    if (completedAt) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [completedAt])

  const end = completedAt ? Date.parse(completedAt) : now
  const seconds = Math.max(0, Math.floor((end - Date.parse(startedAt)) / 1000))
  return <span>{[Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':')}</span>
}
