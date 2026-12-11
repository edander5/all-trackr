import { Icon } from '@/components/icons'
import { Card } from '@/components/ui/card'
import { duration, format, Metrics, StatsStatus } from './stats-display'
import { useWorkoutStats, type WorkoutStats } from '@/lib/workout-stats'
import './workout-stats.css'

export function CompletedWorkoutStats({ workoutId }: { workoutId: number }) {
  const query = useWorkoutStats<WorkoutStats>(`workouts/${workoutId}`)
  const stats = query.data
  const weightRecords = stats?.records.filter((record) => record.record_type === 'weight') ?? []
  return <Card className="workout-panel workout-stack">
    <details className="workout-disclosure">
      <summary><h2 className="workout-heading">Workout Summary</h2><Icon name="chevron" className="size-4" /></summary>
      <div className="workout-stack">
        <StatsStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
        {stats && <>
          <Metrics values={[
            ['Duration', duration(stats.duration_seconds)],
            ['Exercises', stats.exercise_count],
            ['Reps per set', format(stats.avg_reps)],
          ]} />
          {weightRecords.length > 0 ? <>
            <h3>Weight PRs</h3>
            <ul className="stats-list">
              {weightRecords.map((record) => <li key={record.exercise_id}>
                <div>
                  <strong>{record.exercise_name}</strong>
                  {record.baseline && <p className="workout-meta">Baseline</p>}
                </div>
                <div className="stats-mark-value">
                  <strong>{format(record.value, 'lb')}</strong>
                  <p className="workout-meta">{format(record.avg_reps_at_weight)} avg reps</p>
                </div>
              </li>)}
            </ul>
          </> : <p className="workout-meta">No new weight PRs.</p>}
          {stats.muscle_groups.length > 0 && <p>Muscle groups · {stats.muscle_groups.join(', ')}</p>}
        </>}
      </div>
    </details>
  </Card>
}

export function CompletedExerciseStats({ workoutId, entryId }: { workoutId: number; entryId: number }) {
  const { data } = useWorkoutStats<WorkoutStats>(`workouts/${workoutId}`)
  const point = data?.exercises.find((entry) => entry.workout_exercise_id === entryId)
  if (!point) return null
  const hitPR = data?.records.some((mark) => mark.exercise_id === point.exercise_id)
  return <>
    <Metrics values={[
      ['Sets', point.set_count], ['Reps per set', format(point.avg_reps)], ['Total reps', point.total_reps],
      ['Max weight', format(point.max_weight, 'lb')], ['Avg weight', format(point.avg_weight, 'lb')],
    ]} />
    {hitPR && <p>PR hit</p>}
  </>
}
