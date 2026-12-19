import { useCallback, useEffect, useRef, useState } from 'react'
import {
  accountStorageKey, adjustRestTimer, clearRestTimer, loadRestDuration, loadRestTimer, restPreferenceKey, restTimerKey,
  saveRestDuration, saveRestTimer, settleRestTimer, startRestTimer,
} from '@/lib/rest-timer'
import { useAccount } from '@/features/account/account-context'
import type { RestDuration, RestTimer } from '@/lib/rest-timer'

export function useRestTimer(workoutId: number, active: boolean) {
  const { user_id: userId } = useAccount()
  const [duration, setDuration] = useState(() => loadRestDuration(userId))
  const preferred = useRef(duration)
  const [timer, setTimer] = useState(() => active ? loadRestTimer(workoutId, userId) : null)
  const current = useRef(timer)

  const update = useCallback((next: RestTimer | null) => {
    current.current = next
    setTimer(next)
  }, [])

  const persist = useCallback((next: RestTimer) => {
    saveRestTimer(next, userId)
    update(next)
  }, [update, userId])

  const dismiss = useCallback(() => {
    clearRestTimer(workoutId, userId)
    update(null)
  }, [workoutId, update, userId])

  useEffect(() => {
    if (!active) {
      dismiss()
      return
    }

    const stored = loadRestTimer(undefined, userId)
    if (stored && stored.workoutId !== workoutId) clearRestTimer(stored.workoutId, userId)

    function sync(event: StorageEvent) {
      if (event.key === accountStorageKey(userId, restTimerKey) || event.key === null) update(loadRestTimer(workoutId, userId))
      if (event.key === accountStorageKey(userId, restPreferenceKey) || event.key === null) {
        preferred.current = loadRestDuration(userId)
        setDuration(preferred.current)
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [active, workoutId, dismiss, update, userId])

  const complete = useCallback((expected: RestTimer) => {
    if (current.current !== expected) return
    const completed = settleRestTimer(expected)
    if (completed !== expected) persist(completed)
  }, [persist])

  return {
    timer: active ? timer : null,
    duration,
    chooseDuration(next: RestDuration) {
      preferred.current = next
      saveRestDuration(next, userId)
      setDuration(next)
    },
    start() {
      persist(startRestTimer(workoutId, preferred.current))
    },
    adjust(seconds: 30 | -15) {
      if (current.current) persist(adjustRestTimer(current.current, seconds))
    },
    complete,
    dismiss,
  }
}
