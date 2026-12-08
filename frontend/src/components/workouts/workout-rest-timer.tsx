import { useEffect, useState } from 'react'
import { remainingRestSeconds, restPresets } from '@/lib/rest-timer'
import type { RestDuration, RestTimer } from '@/lib/rest-timer'

export function RestPresets({ duration, onSelect }: { duration: RestDuration; onSelect: (value: RestDuration) => void }) {
  return (
    <div className="rest-presets" role="group" aria-label="Default rest duration">
      <span>Rest default</span>
      {restPresets.map((value) => (
        <button key={value} type="button" className="button secondary" aria-pressed={value === duration}
          onClick={() => onSelect(value)}>{value}s</button>
      ))}
    </div>
  )
}

type Props = {
  timer: RestTimer
  onComplete: (timer: RestTimer) => void
  onAdjust: (seconds: 30 | -15) => void
  onDismiss: () => void
}

export function WorkoutRestTimer({ timer, onComplete, onAdjust, onDismiss }: Props) {
  const [, setNow] = useState(Date.now)

  useEffect(() => {
    if (timer.status === 'completed') return
    function tick() {
      const time = Date.now()
      setNow(time)
      if (remainingRestSeconds(timer, time) === 0) onComplete(timer)
    }
    tick()
    const interval = window.setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('pageshow', tick)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('pageshow', tick)
    }
  }, [timer, onComplete])

  const seconds = remainingRestSeconds(timer)
  const countdown = [Math.floor(seconds / 60), seconds % 60].map((part) => String(part).padStart(2, '0')).join(':')
  return (
    <section className="workout-rest-timer" aria-label="Workout rest timer">
      {seconds > 0 ? (
        <>
          <div className="rest-timer-header">
            <span>Rest Timer</span>
            {/* <button type="button" className="button secondary" onClick={onDismiss}>Skip</button> */}
          </div>
          <div className="rest-timer-adjustments">
            <button type="button" className="button secondary" aria-label="Subtract 15 seconds" onClick={() => onAdjust(-15)}>−15s</button>
            <span role="timer" aria-label="Rest remaining">{countdown}</span>
            <button type="button" className="button secondary" aria-label="Add 30 seconds" onClick={() => onAdjust(30)}>+30s</button>
          </div>
        </>
      ) : (
        <><strong role="status">Rest Complete</strong>
          <button type="button" className="button secondary" onClick={onDismiss}>Dismiss</button></>
      )}
    </section>
  )
}
