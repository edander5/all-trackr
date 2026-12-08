import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { RecordMark } from '@/lib/workout-stats'

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
export const format = (value: number | null, unit = '') =>
  value == null ? '—' : [number.format(value), unit].filter(Boolean).join(' ')
export const duration = (seconds: number | null) => format(seconds == null ? null : seconds / 60, 'min')
export const recordLabels: Record<string, string> = {
  weight: 'Heaviest set', weight_5: 'Heaviest 5-rep set', weight_8: 'Heaviest 8-rep set',
  weight_10: 'Heaviest 10-rep set', estimated_1rm: 'Estimated 1RM', volume: 'Highest workout volume',
  max_reps: 'Most reps in a set', total_reps: 'Most reps in a workout',
}

export function Metrics({ values }: { values: [string, ReactNode][] }) {
  return <dl className="stats-metrics">
    {values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>
}

export function MarkList({ items, showExercise = true }: { items: RecordMark[]; showExercise?: boolean }) {
  return <ul className="stats-list">{items.map((item) => <li key={`${item.workout_id}-${item.exercise_id}-${item.record_type}`}>
    <div><strong>{recordLabels[item.record_type]}</strong>{showExercise && <p>{item.exercise_name}</p>}
      <p className="workout-meta">
        {item.weight != null ? `${format(item.weight, 'lb')} × ${item.reps} reps`
          : `${item.reps} reps across ${item.set_count} sets`}
      </p>
    </div>
    <div className="stats-mark-value"><strong>{format(item.value, item.unit)}</strong>
      <p><Link to={`/workouts/${item.workout_id}`}>{item.date}</Link>{item.baseline && ' · Baseline'}</p>
    </div>
  </li>)}</ul>
}

export function StatsStatus({ pending, error, retry }: { pending: boolean; error: Error | null; retry: () => void }) {
  if (pending) return <p role="status">Loading statistics…</p>
  if (error) return <div className="workout-between">
    <p role="alert">{error.message}</p><button className="button secondary" onClick={retry}>Retry</button>
  </div>
  return null
}
