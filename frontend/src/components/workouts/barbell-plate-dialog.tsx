import { useState } from 'react'
import { Dialog } from '@/components/ui/dialog'

const plateWeights = [45, 35, 25, 10, 5]
const barWeight = 45

type Props = { maxWeight: number; onApply: (weight: number) => void; onClose: () => void }

export function BarbellPlateDialog({ maxWeight, onApply, onClose }: Props) {
  const [counts, setCounts] = useState<Record<number, number>>({})
  const total = barWeight + 2 * plateWeights.reduce((sum, plate) => sum + plate * (counts[plate] ?? 0), 0)

  return (
    <Dialog title="Plate Calculator" busy={false} onClose={onClose}>
      <div className="workout-stack">
        <p className="workout-meta">Plates per side · 45 lb bar</p>
        {plateWeights.map((plate) => {
          const count = counts[plate] ?? 0
          return (
            <div className="workout-between" key={plate}>
              <span>{plate} lb</span>
              <div className="workout-stepper workout-plate-stepper">
                <button type="button" className="button secondary" aria-label={`Remove a ${plate} lb plate per side`}
                  disabled={count === 0} onClick={() => setCounts({ ...counts, [plate]: count - 1 })}>−</button>
                <span>{count}</span>
                <button type="button" className="button secondary" aria-label={`Add a ${plate} lb plate per side`}
                  disabled={total + 2 * plate > maxWeight} onClick={() => setCounts({ ...counts, [plate]: count + 1 })}>+</button>
              </div>
            </div>
          )
        })}
        <p role="status">Total weight: {total} lbs</p>
        <div className="exercise-actions">
          <button type="button" className="button secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="button" onClick={() => onApply(total)}>Use Weight</button>
        </div>
      </div>
    </Dialog>
  )
}
