import { Icon } from '@/components/icons'
import { Card } from '@/components/ui/card'
import { duration, format, MarkList, Metrics, recordLabels, StatsStatus } from './stats-display'
import { useWorkoutStats, type WorkoutStats } from '@/lib/workout-stats'
import './workout-stats.css'

export function CompletedWorkoutStats({ workoutId }: { workoutId: number }) {
  const query = useWorkoutStats<WorkoutStats>(`workouts/${workoutId}`)
  const stats = query.data
  return <Card className="workout-panel workout-stack">
    <details className="workout-disclosure">
      <summary><h2 className="workout-heading">Workout Summary</h2><Icon name="chevron" className="size-4" /></summary>
      <div className="workout-stack">
        <StatsStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
        {stats && <>
          <Metrics values={[
            ['Duration', duration(stats.duration_seconds)], ['Exercises', stats.exercise_count],
            ['Completed sets', stats.set_count], ['Total reps', stats.rep_count], ['Reps per set', format(stats.avg_reps)],
            ['PRs earned', stats.records.length],
          ]} />
          {stats.muscle_groups.length > 0 && <p>Muscle groups · {stats.muscle_groups.join(', ')}</p>}
          {stats.records.length > 0 && <MarkList items={stats.records} />}
        </>}
      </div>
    </details>
  </Card>
}

export function CompletedExerciseStats({ workoutId, entryId }: { workoutId: number; entryId: number }) {
  const { data } = useWorkoutStats<WorkoutStats>(`workouts/${workoutId}`)
  const point = data?.exercises.find((entry) => entry.workout_exercise_id === entryId)
  if (!point) return null
  const marks = data?.records.filter((mark) => mark.exercise_id === point.exercise_id) ?? []
  return <>
    <Metrics values={[
      ['Sets', point.set_count], ['Reps per set', format(point.avg_reps)], ['Total reps', point.total_reps],
      ['Max weight', format(point.max_weight, 'lb')], ['Avg weight', format(point.avg_weight, 'lb')],
    ]} />
    {marks.length > 0 && <p>PRs · {marks.map((mark) => recordLabels[mark.record_type]).join(', ')}</p>}
  </>
}
