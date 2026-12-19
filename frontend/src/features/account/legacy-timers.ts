import { apiRequest } from '@/lib/api'
import { accountStorageKey, loadRestTimer, restPreferenceKey, restTimerKey } from '@/lib/rest-timer'
import type { Run, Settings } from '@/lib/intervals'

type Eligibility = { exercise_ids: number[]; workout_id: number | null; entry_ids: number[] }
const importKey = 'legacy-timers-imported'

function legacyKeys() {
  return Object.keys(localStorage).filter(key =>
    key === restTimerKey || key === restPreferenceKey || /^interval-(settings-\d+|run-\d+-\d+)$/.test(key))
}

export function hasLegacyTimers(userId: number) {
  try { return !localStorage.getItem(accountStorageKey(userId, importKey)) && legacyKeys().length > 0 }
  catch { return false }
}

function validSettings(value: Partial<Settings>) {
  const validNumber = (number: unknown, max: number) =>
    typeof number === 'number' && Number.isInteger(number) && number >= 1 && number <= max
  return validNumber(value.work, 3600) && validNumber(value.rest, 3600)
    && validNumber(value.rounds, 999) && typeof value.sound === 'boolean'
    && typeof value.weight === 'string' && (value.weight === '' || /^\d{1,7}(\.\d{1,2})?$/.test(value.weight))
}

function validInterval(raw: string, draft: boolean) {
  try {
    const value = JSON.parse(raw) as Partial<Run> | null
    return value && validSettings(value) && (!draft || (
      typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 64
      && Number.isSafeInteger(value.start)
      && (value.paused === undefined || Number.isSafeInteger(value.paused))
      && (value.stopped === undefined || typeof value.stopped === 'boolean')
    ))
  } catch { return false }
}

export async function importLegacyTimers(userId: number) {
  const eligibility = await apiRequest<Eligibility>('/api/auth/timer-import')
  if (!hasLegacyTimers(userId)) return 0

  const exerciseKeys = new Set(eligibility.exercise_ids.map(id => `interval-settings-${id}`))
  const draftKeys = new Set(eligibility.entry_ids.map(id => `interval-run-${eligibility.workout_id}-${id}`))
  let count = 0
  for (const key of legacyKeys()) {
    const raw = localStorage.getItem(key)
    if (raw === null) continue
    const valid =
      (key === restPreferenceKey && ['60', '90', '120'].includes(raw))
      || (key === restTimerKey && eligibility.workout_id !== null && Boolean(loadRestTimer(eligibility.workout_id)))
      || (exerciseKeys.has(key) && validInterval(raw, false))
      || (draftKeys.has(key) && validInterval(raw, true))
    const destination = accountStorageKey(userId, key)
    if (valid && localStorage.getItem(destination) === null) {
      localStorage.setItem(destination, raw)
      localStorage.removeItem(key)
      count += 1
    }
  }
  localStorage.setItem(accountStorageKey(userId, importKey), 'true')
  return count
}
