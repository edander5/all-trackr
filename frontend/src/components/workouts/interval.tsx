import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { apiRequest } from '@/lib/api'
import { clock, progress, resume, type Run, type Settings } from '@/lib/intervals'
import type { WorkoutExercise } from '@/lib/workouts'
import { useAccount } from '@/features/account/account-context'
import { accountStorageKey } from '@/lib/rest-timer'
import './interval.css'

const defaults: Settings = { work: 10, rest: 20, rounds: 10, weight: '', sound: true }

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback }
  catch { return fallback }
}

function write(key: string, value: unknown) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value))
    else localStorage.removeItem(key)
    return true
  } catch { return false }
}

type Props = {
  workout: number
  entry: WorkoutExercise
  editable: boolean
  blocked: boolean
  dismissRest: () => void
  refresh: () => Promise<unknown>
}

export function Intervals({ workout, entry, editable, blocked, dismissRest, refresh }: Props) {
  const { user_id: userId } = useAccount()
  const pref = accountStorageKey(userId, 'interval-settings-' + entry.exercise_id)
  const key = accountStorageKey(userId, 'interval-run-' + workout + '-' + entry.id)
  const path = '/api/workouts/' + workout + '/exercises/' + entry.id + '/intervals'
  const [settings, configure] = useState(() => read(pref, defaults))
  const [run, setRun] = useState(() => read<Run | null>(key, null))
  const [setup, showSetup] = useState(false)
  const [warning, warn] = useState(false)
  const audio = useRef<AudioContext | null>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const [now, tick] = useState(Date.now)
  const state = run && progress(run, now)
  const running = !!run && !run.paused && !state?.done
  const open = editable && (setup || !!run)

  function update(next: Run | null) {
    warn(!write(key, next))
    tick(Date.now())
    setRun(next)
  }

  function start(config: Settings) {
    const { work, rest, rounds, weight, sound } = config
    const values = { work, rest, rounds, weight, sound }
    if (sound) {
      try {
        audio.current ??= new AudioContext()
        void audio.current.resume().catch(() => {})
      } catch { /* Visual cues remain available. */ }
    }
    dismissRest()
    write(pref, values)
    update({ ...values, start: Date.now() + 5000, id: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-') })
  }

  const save = useMutation({
    mutationFn: async (action: number | 'finish' | 'repeat') => {
      if (typeof action === 'number') {
        await apiRequest(path + '/' + action, { method: 'DELETE' })
      } else if (run && state) {
        await apiRequest(path + '?finish=' + (action === 'finish'), { method: 'POST', body: {
          client_run_id: run.id, work_seconds: run.work, rest_seconds: run.rest,
          planned_rounds: run.rounds, completed_rounds: state.completed,
          elapsed_seconds: state.elapsed, weight: run.weight || null,
        } })
        if (action === 'repeat') start(run)
        else { update(null); showSetup(false) }
      }
      await refresh()
    },
  })

  useEffect(() => {
    const dialog = modal.current
    if (open) dialog?.showModal()
    return () => dialog?.close()
  }, [open])
  useEffect(() => {
    if (!editable) { write(key, null); setRun(null); showSetup(false) }
    function sync(event: StorageEvent) {
      if (event.key === key) { setRun(read(key, null)); showSetup(false); tick(Date.now()) }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key, editable])
  useEffect(() => () => { void audio.current?.close(); audio.current = null }, [])
  useEffect(() => {
    if (!running || !editable) return
    let lock: WakeLockSentinel | undefined
    let disposed = false
    async function wake() {
      tick(Date.now())
      if (document.hidden || !navigator.wakeLock || (lock && !lock.released)) return
      try {
        lock = await navigator.wakeLock.request('screen')
        if (disposed) void lock.release()
      } catch { /* Browser may deny wake lock. */ }
    }
    void wake()
    const timer = window.setInterval(() => tick(Date.now()), 150)
    document.addEventListener('visibilitychange', wake)
    return () => {
      disposed = true
      void lock?.release()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [running, editable])

  const phase = state?.phase
  const seconds = state?.seconds
  const prior = useRef('')
  useEffect(() => {
    const changed = prior.current !== phase
    prior.current = phase ?? ''
    const ctx = audio.current
    if (!ctx || !run?.sound || run.paused || !phase || (!changed && Number(seconds) > 3)) return
    const tone = ctx.createOscillator()
    const gain = ctx.createGain()
    tone.frequency.value = !changed ? 520 : phase === 'Complete' ? 1200 : phase === 'Work' ? 900 : 350
    gain.gain.value = 0.2
    tone.connect(gain).connect(ctx.destination)
    tone.start()
    tone.stop(ctx.currentTime + (changed ? 0.35 : 0.1))
  }, [phase, seconds, run])

  function close() {
    if (save.isPending || (run && !confirm('Discard this timer and any unsaved rounds?'))) return
    update(null)
    showSetup(false)
    save.reset()
  }

  const total = (settings.work + settings.rest) * settings.rounds
  const error = save.error && <p role="alert">{save.error.message}</p>
  return <>
    {entry.intervals.map(row => <div key={row.id} className="interval-row">
      <span>{row.completed_rounds} rounds · {row.work_seconds}s work / {row.rest_seconds}s rest
        <br />{clock(row.completed_rounds * row.work_seconds)} active {row.weight && '· ' + Number(row.weight) + ' lbs'}</span>
      {editable && <button className="button secondary" disabled={blocked || save.isPending}
        onClick={() => confirm('Remove these timed rounds?') && save.mutate(row.id)}>Remove</button>}
    </div>)}
    {!open && error}
    {editable && <button className="button secondary" disabled={blocked || save.isPending}
      onClick={() => { save.reset(); showSetup(true) }}>Intervals</button>}
    <dialog ref={modal} className="interval-screen" aria-label="Exercise intervals"
      onCancel={e => { e.preventDefault(); if (!run) close() }}>
      <div className="interval-content">
        <h2>{entry.exercise.name}</h2>
        {run && state ? <>
          {state.done ? <>
            <h3>{run.stopped ? 'Stopped' : 'Intervals complete'}</h3>
            <strong>{state.completed} of {run.rounds} rounds</strong>
            <p>{run.work}s work / {run.rest}s rest</p>
            <p>{clock(state.completed * run.work)} completed work · {clock(state.elapsed)} elapsed</p>
            {state.completed > 0 && <>
              <button className="button" disabled={save.isPending} onClick={() => save.mutate('finish')}>Save &amp; Finish</button>
              <button className="button secondary" disabled={save.isPending} onClick={() => save.mutate('repeat')}>Save &amp; Repeat</button>
            </>}
            <button className="button secondary" disabled={save.isPending} onClick={close}>Discard</button>
          </> : <>
            <p>Round {state.round} / {run.rounds}</p>
            <div style={{color: phase === 'Work' ? '#52e6aa' : '#78baff'}}>
              <h3 aria-live="polite">{run.paused ? 'Paused · ' : ''}{phase}</h3>
              <strong className="interval-time">{clock(state.seconds)}</strong>
              <progress max={phase === 'Work' ? run.work : phase === 'Rest' ? run.rest : 5} value={state.seconds}/>
            </div>
            <p>Next · {phase === 'Work' ? 'Rest ' + run.rest + 's' : state.round === run.rounds && phase === 'Rest' ? 'Finish' : 'Work ' + run.work + 's'}</p>
            <p>{clock(state.remaining)} remaining</p>
            <button className="button" onClick={() => {
              if (run.paused && run.sound && !audio.current) {
                try { audio.current = new AudioContext() } catch { /* optional */ }
              }
              update(run.paused ? resume(run, Date.now()) : {...run, paused: Date.now()})
            }}>{run.paused ? 'Resume' : 'Pause'}</button>
            <button className="button secondary" onClick={() => update({...run, paused: run.paused ?? Date.now(), stopped:true})}>Stop</button>
          </>}
        </> : <>
          {(['work','rest','rounds'] as const).map(field => {
            const max = field === 'rounds' ? 999 : 3600
            const change = (value: number) => configure({...settings, [field]: Math.max(1, Math.min(max, Math.round(value)))})
            return <div className="interval-row" key={field}>
              <label htmlFor={key+field}>{field}{field !== 'rounds' && ' (s)'}</label>
              <button className="button secondary" aria-label={'Decrease '+field} onClick={() => change(settings[field]-1)}>−</button>
              <input id={key+field} type="number" inputMode="numeric" value={settings[field]} onFocus={e => e.target.select()} onChange={e => change(+e.target.value)}/>
              <button className="button secondary" aria-label={'Increase '+field} onClick={() => change(settings[field]+1)}>+</button>
            </div>
          })}
          <label>Weight (lbs, optional) <input type="number" inputMode="decimal" value={settings.weight}
            onChange={e => configure({...settings, weight:e.target.value})}/></label>
          <label><input type="checkbox" checked={settings.sound} onChange={e => configure({...settings,sound:e.target.checked})}/> Sound cues</label>
          <p>{clock(total)} total · {clock(settings.work * settings.rounds)} active</p>
          <button className="button" disabled={blocked || !!settings.weight && !/^\d{1,7}(\.\d{1,2})?$/.test(settings.weight)}
            onClick={() => start(settings)}>Start Intervals</button>
          <button className="button secondary" onClick={close}>Cancel</button>
        </>}
        {warning && <p role="alert">Storage unavailable. Keep this page open.</p>}
        {error}
      </div>
    </dialog>
  </>
}
