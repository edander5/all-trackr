import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'

type Props = { title: string; className?: string; busy: boolean; onClose: () => void; children: ReactNode }

export function Dialog({ title, className, busy, onClose, children }: Props) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const element = dialog.current
    const opener = document.activeElement
    element?.showModal()
    return () => {
      element?.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [])

  return (
    <dialog
      ref={dialog}
      className={className ? `tracker-dialog ${className}` : "tracker-dialog"}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  )
}
