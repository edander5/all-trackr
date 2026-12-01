import { useCallback, useEffect, useRef, useState } from 'react'
import {
  adjustRestTimer, clearRestTimer, loadRestDuration, loadRestTimer, restPreferenceKey, restTimerKey,
  saveRestDuration, saveRestTimer, settleRestTimer, startRestTimer,
} from '@/lib/rest-timer'
import type { RestDuration, RestTimer } from '@/lib/rest-timer'

export function useRestTimer(workoutId: number, active: boolean) {
  const [duration, setDuration] = useState(loadRestDuration)
  const preferred = useRef(duration)
  const [timer, setTimer] = useState(() => active ? loadRestTimer(workoutId) : null)
  const current = useRef(timer)

  const update = useCallback((next: RestTimer | null) => {
    current.current = next
    setTimer(next)
  }, [])

  const persist = useCallback((next: RestTimer) => {
    saveRestTimer(next)
    update(next)
  }, [update])

  const dismiss = useCallback(() => {
    clearRestTimer(workoutId)
    update(null)
  }, [workoutId, update])

  useEffect(() => {
    if (!active) {
      dismiss()
      return
    }

    const stored = loadRestTimer()
    if (stored && stored.workoutId !== workoutId) clearRestTimer(stored.workoutId)

    function sync(event: StorageEvent) {
      if (event.key === restTimerKey || event.key === null) update(loadRestTimer(workoutId))
      if (event.key === restPreferenceKey || event.key === null) {
        preferred.current = loadRestDuration()
        setDuration(preferred.current)
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [active, workoutId, dismiss, update])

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
      saveRestDuration(next)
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
