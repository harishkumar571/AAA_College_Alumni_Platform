import { X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'

function Modal({ open, onClose, title, children, labelledBy }) {
  const generatedId = useId()
  const titleId = labelledBy || generatedId
  const dialogRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const previousFocus = document.activeElement
    const dialog = dialogRef.current
    dialog?.showModal()
    dialog?.querySelector('button, input, select, textarea, [href]')?.focus()
    return () => {
      dialog?.close()
      previousFocus?.focus?.()
    }
  }, [open])

  if (!open) return null

  return (
    <dialog className="modal" ref={dialogRef} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose() }} onClick={(event) => { if (event.target === dialogRef.current) onClose() }}>
      <div className="modal__panel">
        <div className="modal__header">
          <h2 id={titleId}>{title}</h2>
          <button className="icon-button" type="button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button>
        </div>
        <div className="modal__body">{children}</div>
      </div>
    </dialog>
  )
}

export default Modal
