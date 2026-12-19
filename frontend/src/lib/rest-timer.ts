export const restPresets = [60, 90, 120] as const
export type RestDuration = typeof restPresets[number]

export type RestTimer = {
  workoutId: number
  expiresAt: number
  duration: RestDuration
  status: 'running' | 'completed'
}

export const restTimerKey = 'tracker.workout.rest-timer'
export const restPreferenceKey = 'tracker.workout.rest-duration'

export function accountStorageKey(userId: number | undefined, key: string) {
  return userId === undefined ? key : `tracker.account.${userId}.${key}`
}

function isDuration(value: unknown): value is RestDuration {
  return value === 60 || value === 90 || value === 120
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch {
    // The current page can still use the timer without storage.
  }
}

export function loadRestDuration(userId?: number): RestDuration {
  const value = Number(read(accountStorageKey(userId, restPreferenceKey)))
  return isDuration(value) ? value : 90
}

export function saveRestDuration(duration: RestDuration, userId?: number) {
  write(accountStorageKey(userId, restPreferenceKey), String(duration))
}

export function loadRestTimer(workoutId?: number, userId?: number): RestTimer | null {
  try {
    const raw = read(accountStorageKey(userId, restTimerKey))
    if (!raw) return null
    const timer = JSON.parse(raw)
    if (!timer || !Number.isSafeInteger(timer.workoutId) || timer.workoutId <= 0 ||
      !Number.isSafeInteger(timer.expiresAt) || timer.expiresAt < 0 || !isDuration(timer.duration) ||
      (timer.status !== 'running' && timer.status !== 'completed')) return null
    if (workoutId !== undefined && timer.workoutId !== workoutId) return null
    return timer
  } catch {
    return null
  }
}

export function saveRestTimer(timer: RestTimer, userId?: number) {
  write(accountStorageKey(userId, restTimerKey), JSON.stringify(timer))
}

export function clearRestTimer(workoutId: number, userId?: number) {
  if (loadRestTimer(workoutId, userId)) write(accountStorageKey(userId, restTimerKey), null)
}

export function startRestTimer(workoutId: number, duration: RestDuration, now = Date.now()): RestTimer {
  return { workoutId, duration, expiresAt: now + duration * 1000, status: 'running' }
}

export function remainingRestSeconds(timer: RestTimer, now = Date.now()) {
  return timer.status === 'completed' ? 0 : Math.max(0, Math.ceil((timer.expiresAt - now) / 1000))
}

export function settleRestTimer(timer: RestTimer, now = Date.now()): RestTimer {
  return timer.status === 'running' && remainingRestSeconds(timer, now) === 0
    ? { ...timer, status: 'completed' }
    : timer
}

export function adjustRestTimer(timer: RestTimer, seconds: 30 | -15, now = Date.now()): RestTimer {
  const current = settleRestTimer(timer, now)
  if (current.status === 'completed') return current
  return settleRestTimer({ ...current, expiresAt: Math.max(now, current.expiresAt + seconds * 1000) }, now)
}
