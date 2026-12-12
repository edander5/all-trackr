export type Settings = { work: number; rest: number; rounds: number; weight: string; sound: boolean }
export type Run = Settings & { id: string; start: number; paused?: number; stopped?: boolean }

export function progress(run: Run, now: number) {
  const { work, rest, rounds } = run
  const cycle = work + rest
  const total = cycle * rounds
  const time = Math.min(total, Math.floor(((run.paused ?? now) - run.start) / 1000))
  const elapsed = Math.max(0, time)
  const position = elapsed % cycle
  const done = run.stopped || time === total
  const phase = done ? 'Complete' : time < 0 ? 'Get ready' : position < work ? 'Work' : 'Rest'
  return {
    phase, elapsed, done, remaining: total - elapsed,
    completed: Math.floor((elapsed + rest) / cycle),
    round: Math.min(rounds, Math.floor(elapsed / cycle) + 1),
    seconds: time < 0 ? -time : (position < work ? work : cycle) - position,
  }
}

export function resume(run: Run, now: number) {
  return { ...run, start: run.start + (now - (run.paused ?? now)), paused: undefined }
}

export const clock = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
