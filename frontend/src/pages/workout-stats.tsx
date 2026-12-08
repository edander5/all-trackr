import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '@/components/ui/card'
import { WorkoutNavigation } from '@/components/workouts/workout-navigation'
import { duration, format, MarkList, Metrics, recordLabels, StatsStatus } from '@/components/workouts/stats-display'
import { fetchExercises } from '@/lib/exercises'
import { useWorkoutStats, type Activity, type ExerciseStats, type Metric, type Muscle, type Overview, type RecordMark } from '@/lib/workout-stats'
import '@/components/workouts/workout-stats.css'

const sections = { overview: 'Overview', records: 'Personal Records', exercise: 'Exercise Performance', activity: 'Activity' }
const ranges = { '7d': 'Last 7 days', '30d': 'Last 30 days', '90d': 'Last 90 days', all: 'All time', custom: 'Custom dates' }
const metrics: Record<Metric, [string, string]> = {
  max_weight: ['Max weight', 'lb'], avg_weight: ['Average weight', 'lb'],
  max_reps: ['Max reps in one set', 'reps'], avg_reps: ['Average reps per set', 'reps'],
  total_reps: ['Total reps', 'reps'], volume: ['Exercise volume', 'lb × reps'],
  estimated_1rm: ['Estimated 1RM', 'lb'],
}
const chartColor = '#60a5fa'
const tooltipStyle = { background: '#111c30', borderColor: '#475569', color: '#e2e8f0' }

export default function WorkoutStatsPage() {
  const [params, setParams] = useSearchParams()
  const section = params.get('section') ?? 'overview'
  const range = params.get('range') ?? '30d'
  const exercise = params.get('exercise') ?? ''
  const start = params.get('start_date') ?? ''
  const end = params.get('end_date') ?? ''
  const valid = range !== 'custom' || (!!start && !!end && start <= end)
  const filter = new URLSearchParams({ range })
  if (range === 'custom') {
    filter.set('start_date', start)
    filter.set('end_date', end)
  }
  const search = filter.toString()
  function update(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
  }

  return <div className="workout-stack stats-page">
    <header className="page-header"><h1>Workout Stats<span aria-hidden="true">.</span></h1></header>
    <WorkoutNavigation />
    <nav className="stats-sections" aria-label="Stats sections">
      {Object.entries(sections).map(([key, label]) => {
        const next = new URLSearchParams(params)
        next.set('section', key)
        return <Link key={key} className="button secondary" aria-current={key === section ? 'page' : undefined}
          to={`?${next}`}>{label}</Link>
      })}
    </nav>
    <div className="stats-controls">
      <label>Date range<select value={range} onChange={(event) => update('range', event.target.value)}>
        {Object.entries(ranges).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
      </select></label>
      {range === 'custom' && <>
        <label>Start date<input type="date" value={start} onChange={(event) => update('start_date', event.target.value)} /></label>
        <label>End date<input type="date" value={end} min={start || undefined} onChange={(event) => update('end_date', event.target.value)} /></label>
      </>}
    </div>
    {!valid ? <p role="status">Choose a start and end date in order.</p> : section === 'exercise' ?
      <><ExercisePicker value={exercise} onChange={(value) => update('exercise', value)} />
        {exercise ? <ExercisePanel key={exercise} exercise={exercise} search={search} /> : <p>Select an exercise to see its performance.</p>}</>
      : section === 'records' ?
        <><ExercisePicker value={exercise} onChange={(value) => update('exercise', value)} all />
          <RecordsPanel key={`${exercise}:${search}`} exercise={exercise} search={search} /></>
      : section === 'activity' ? <ActivityPanel key={search} search={search} />
      : <OverviewPanel search={search} range={range} />}
  </div>
}

function ExercisePicker({ value, onChange, all }: { value: string; onChange: (value: string) => void; all?: boolean }) {
  const [search, setSearch] = useState('')
  const list = useQuery({
    queryKey: ['exercises', '', ''],
    queryFn: ({ signal }) => fetchExercises({ search: '', muscleGroup: '' }, signal),
  })
  const options = list.data?.filter((item) => String(item.id) === value || item.name.toLowerCase().includes(search.trim().toLowerCase()))
  return <div className="stats-controls">
    <label>Search exercises<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
    <label>Exercise<select value={value} onChange={(event) => onChange(event.target.value)} disabled={!list.data}>
      <option value="">{all ? 'All exercises' : 'Select an exercise'}</option>
      {options?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    {list.data && !options?.length && <p>No matching exercises.</p>}
    <StatsStatus pending={list.isPending} error={list.error} retry={() => void list.refetch()} />
  </div>
}

function MuscleGroups({ groups, recency = false }: { groups: Muscle[]; recency?: boolean }) {
  return <Card className="workout-panel workout-stack">
    <h2 className="workout-heading">Muscle Groups</h2>
    {groups.length ? <ul className="stats-list">{groups.map((group) => <li key={group.muscle_group}>
      <strong>{group.muscle_group}</strong>
      <div className="stats-mark-value"><p>{group.workout_count} workouts · {format(group.workouts_per_week)}/wk</p>
        {recency && <p className="workout-meta">{group.days_since === 0 ? 'Trained on range end date' : `Last trained ${group.days_since} days before range end`} · {group.last_trained}</p>}
      </div>
    </li>)}</ul> : <p>No muscle groups trained in this range.</p>}
  </Card>
}

function OverviewPanel({ search, range }: { search: string; range: string }) {
  const query = useWorkoutStats<Overview>('overview', search)
  const data = query.data
  if (!data) return <StatsStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
  if (!data.workout_count) return <p>{range === 'all' ? 'No completed workouts yet.' : 'No completed workouts in this range.'}</p>
  return <>
    <Card className="workout-panel workout-stack"><h2 className="workout-heading">Workout Overview</h2><Metrics values={[
      ['Completed workouts', data.workout_count], ['Workouts per week', format(data.workouts_per_week)],
      ['Average duration', duration(data.avg_duration_seconds)], ['PRs earned', data.pr_count],
    ]} /></Card>
    <Card className="workout-panel workout-stack"><h2 className="workout-heading">Typical Workout</h2><Metrics values={[
      ['Exercises per workout', format(data.avg_exercises_per_workout)], ['Sets per workout', format(data.avg_sets_per_workout)],
      ['Reps per set', format(data.avg_reps_per_set)], ['Reps per workout', format(data.avg_reps_per_workout)],
      ['Sets per exercise', format(data.avg_sets_per_exercise)],
    ]} /></Card>
    <MuscleGroups groups={data.muscle_groups} />
  </>
}

function RecordsPanel({ exercise, search, historyOnly = false }: { exercise: string; search: string; historyOnly?: boolean }) {
  const [view, setView] = useState(historyOnly ? 'history' : 'best')
  const [kind, setKind] = useState('')
  const [page, setPage] = useState(0)
  const params = new URLSearchParams(search)
  params.set('view', view)
  params.set('offset', String(page * 50))
  if (exercise) params.set('exercise_id', exercise)
  if (kind) params.set('record_type', kind)
  const query = useWorkoutStats<{ items: RecordMark[]; total: number }>('records', params.toString())
  const items = query.data?.items
  return <Card className="workout-panel workout-stack">
    <h2 className="workout-heading">{historyOnly ? 'Exercise PR History' : 'Personal Records'}</h2>
    <div className="stats-controls">
      {!historyOnly && <label>View<select value={view} onChange={(event) => { setView(event.target.value); setPage(0) }}>
        <option value="best">Best through range end</option><option value="history">History in range</option>
      </select></label>}
      <label>Record type<select value={kind} onChange={(event) => { setKind(event.target.value); setPage(0) }}>
        <option value="">All records</option>
        {Object.entries(recordLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
    </div>
    <StatsStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
    {items && (items.length ? <MarkList items={items} showExercise={!exercise} /> : <p>No matching records.</p>)}
    {query.data && (page > 0 || query.data.total > 50) && <div className="workout-between">
      <button className="button secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page + 1}</span>
      <button className="button secondary" disabled={(page + 1) * 50 >= query.data.total} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </Card>
}

function ExercisePanel({ exercise, search }: { exercise: string; search: string }) {
  const query = useWorkoutStats<ExerciseStats>(`exercises/${exercise}`, search)
  const [selected, setSelected] = useState<Metric>()
  const data = query.data
  if (!data) return <StatsStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
  const summary = data.summary
  const repFirst = data.equipment === 'Bodyweight' || !summary.max_weight
  const options = (Object.keys(metrics) as Metric[]).filter((key) => {
    if (key === 'estimated_1rm') return summary.estimated_1rm != null
    return summary.max_weight || ['max_reps', 'avg_reps', 'total_reps'].includes(key)
  })
  if (repFirst) options.sort((a, b) => Number(!a.includes('reps')) - Number(!b.includes('reps')))
  const metric = selected && options.includes(selected) ? selected : repFirst ? 'max_reps' : 'max_weight'
  const [label, unit] = metrics[metric]
  const points = data.performances.map((entry) => ({ ...entry, timestamp: Date.parse(entry.date) }))
  const change = data.change[metric]
  return <>
    <Card className="workout-panel workout-stack">
      <h2 className="workout-heading">{data.exercise_name}</h2>
      {summary.workout_count ? <Metrics values={[
        ['Workouts', summary.workout_count], ['Last performed', summary.last_performed],
        ['Average reps per set', format(summary.avg_reps)], ['Average reps per workout', format(summary.avg_reps_per_workout)],
        ['Average sets per workout', format(summary.avg_sets_per_workout)],
        ...(summary.max_weight ? [
          ['Max weight', format(summary.max_weight, 'lb')], ['Average weight per set', format(summary.avg_weight, 'lb')],
          ['Average workout volume', format(summary.avg_volume_per_workout, 'lb × reps')],
          ...(summary.estimated_1rm == null ? [] : [['Best estimated 1RM', format(summary.estimated_1rm, 'lb')]]),
        ] as [string, string][] : []),
      ]} /> : <p>No completed sets for this exercise in the selected range.</p>}
    </Card>
    {points.length > 0 && <Card className="workout-panel workout-stack">
      <h2 className="workout-heading">Progress</h2>
      <div className="stats-controls"><label>Metric<select value={metric} onChange={(event) => setSelected(event.target.value as Metric)}>
        {options.map((key) => <option key={key} value={key}>{metrics[key][0]}</option>)}
      </select></label></div>
      <div className="stats-chart"><ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} accessibilityLayer title={label}>
          <CartesianGrid stroke="#334155" vertical={false} />
          <XAxis dataKey="timestamp" type="number" domain={['dataMin', 'dataMax']} tickFormatter={shortDate} stroke="#94a3b8" />
          <YAxis width={51} stroke="#94a3b8" />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(value) => typeof value === 'number' ? shortDate(value) : value} formatter={(value) => format(Number(value), unit)} />
          <Line dataKey={metric} name={label} stroke={chartColor} strokeWidth={2} dot={points.length <= 20} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer></div>
      <p>{change == null ? 'At least two comparable workouts are needed to show change.' :
        `First to latest: ${change > 0 ? '+' : ''}${format(change, unit)}`}</p>
      <h3>Recent Workouts</h3>
      <ul className="stats-list">{points.slice(-5).reverse().map((point) => <li key={point.workout_id}>
        <div><Link to={`/workouts/${point.workout_id}`}>{point.workout_name}</Link><p className="workout-meta">{point.date}</p></div>
        <div className="stats-mark-value">{format(point[metric], unit)}<p className="workout-meta">{point.set_count} sets · {point.total_reps} reps</p></div>
      </li>)}</ul>
    </Card>}
    <RecordsPanel key={search} search={search} exercise={exercise} historyOnly />
  </>
}

function shortDate(value: number | string) {
  const date = new Date(typeof value === 'number' ? value : `${value}T00:00:00Z`)
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function ActivityPanel({ search }: { search: string }) {
  const query = useWorkoutStats<Activity>('activity', search)
  const [period, setPeriod] = useState<'weeks' | 'months'>('weeks')
  const [metric, setMetric] = useState<'workouts' | 'minutes'>('workouts')
  const data = query.data
  if (!data) return <StatsStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
  const buckets = data[period].map((row) => ({
    ...row, workouts: row.workout_count,
    minutes: row.avg_duration_seconds == null ? null : row.avg_duration_seconds / 60,
  }))
  return <>
    <Card className="workout-panel workout-stack">
      <h2 className="workout-heading">Consistency</h2>
      <Metrics values={[
        ['Workouts per week', format(data.workouts_per_week)], ['Current weekly streak', format(data.current_streak, 'wk')],
        ['Longest streak in range', format(data.longest_streak, 'wk')],
      ]} />
      {!Object.keys(data.active_days).length && <p>No completed workouts in this range.</p>}
    </Card>
    {buckets.length > 0 && <Card className="workout-panel workout-stack">
      <h2 className="workout-heading">Workout Activity</h2>
      <div className="stats-controls">
        <label>Group by<select value={period} onChange={(event) => setPeriod(event.target.value as typeof period)}>
          <option value="weeks">Week</option><option value="months">Month</option>
        </select></label>
        <label>Metric<select value={metric} onChange={(event) => setMetric(event.target.value as typeof metric)}>
          <option value="workouts">Completed workouts</option><option value="minutes">Average duration</option>
        </select></label>
      </div>
      <div className="stats-chart"><ResponsiveContainer width="100%" height="100%">
        <BarChart data={buckets} accessibilityLayer title={metric === 'workouts' ? 'Completed workouts' : 'Average duration'}>
          <CartesianGrid stroke="#334155" vertical={false} />
          <XAxis dataKey="start_date" tickFormatter={shortDate} stroke="#94a3b8" />
          <YAxis width={44} allowDecimals={metric === 'minutes'} stroke="#94a3b8" />
          <Tooltip contentStyle={tooltipStyle} formatter={(value) => format(Number(value), metric === 'minutes' ? 'min' : 'workouts')} />
          <Bar dataKey={metric} fill={chartColor} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer></div>
      <details><summary>Recent {period}</summary><ul className="stats-list">{buckets.slice(-6).reverse().map((bucket) =>
        <li key={bucket.start_date}><span>{bucket.start_date}</span><span>{format(bucket[metric], metric === 'minutes' ? 'min' : 'workouts')}</span></li>
      )}</ul></details>
    </Card>}
    {data.window.start_date && <Heatmap data={data} start={data.window.start_date} />}
    <MuscleGroups groups={data.muscle_groups} recency />
  </>
}

function Heatmap({ data, start }: { data: Activity; start: string }) {
  const end = data.window.end_date
  const firstYear = Number(start.slice(0, 4))
  const lastYear = Number(end.slice(0, 4))
  const [year, setYear] = useState(lastYear)
  const [selection, setSelection] = useState('')
  const cursor = new Date(`${year === firstYear ? start : `${year}-01-01`}T00:00:00Z`)
  const cells: string[] = []
  const leading = (cursor.getUTCDay() + 6) % 7
  while (cursor.getUTCFullYear() === year && cursor.toISOString().slice(0, 10) <= end) {
    cells.push(cursor.toISOString().slice(0, 10))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  const active = selection || cells.find((day) => day >= start && day <= end)
  function move(offset: number) {
    setYear(year + offset)
    setSelection('')
  }
  return <Card className="workout-panel workout-stack">
    <div className="workout-between"><h2 className="workout-heading">Workout Calendar</h2>
      <div className="stats-sections">
        <button className="button secondary" disabled={year <= firstYear} onClick={() => move(-1)} aria-label="Previous year">‹</button>
        <span>{year}</span>
        <button className="button secondary" disabled={year >= lastYear} onClick={() => move(1)} aria-label="Next year">›</button>
      </div>
    </div>
    <div className="stats-heatmap-scroll">
      <div className="stats-heatmap">
        {Array.from({ length: leading }, (_, index) => <span key={index} />)}
        {cells.map((day, index) => {
          const count = data.active_days[day] ?? 0
          const text = `${day}: ${count} ${count === 1 ? 'workout' : 'workouts'}`
          if (day < start || day > end) return <span key={day} />
          return <button key={day} type="button" data-count={Math.min(count, 3)}
            aria-label={text} title={text} aria-pressed={day === active} tabIndex={day === active ? 0 : -1}
            onClick={() => setSelection(day)} onFocus={() => setSelection(day)}
            onKeyDown={(event) => {
              const offset = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key]
              if (offset == null) return
              event.preventDefault()
              const target = cells[index + offset]
              if (target && target >= start && target <= end) event.currentTarget.parentElement
                ?.querySelector<HTMLButtonElement>(`[data-day="${target}"]`)?.focus()
            }} data-day={day} />
        })}
      </div>
    </div>
    {active && <p role="status">{active} · {data.active_days[active] ?? 0} completed workouts</p>}
  </Card>
}
