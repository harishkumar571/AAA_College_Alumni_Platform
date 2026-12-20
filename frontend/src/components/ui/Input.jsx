import { useId } from 'react'

function Input({ label, error, hint, className = '', id, ...props }) {
  const generatedId = useId()
  const inputId = id || generatedId
  const describedBy = [hint && !error && `${inputId}-hint`, error && `${inputId}-error`].filter(Boolean).join(' ') || undefined

  return (
    <div className={`field ${className}`.trim()}>
      {label && <label className="field__label" htmlFor={inputId}>{label}</label>}
      <input className={`field__control${error ? ' field__control--error' : ''}`} id={inputId} aria-invalid={Boolean(error)} aria-describedby={describedBy} {...props} />
      {hint && !error && <span className="field__hint" id={`${inputId}-hint`}>{hint}</span>}
      {error && <span className="field__error" id={`${inputId}-error`} role="alert">{error}</span>}
    </div>
  )
}

export default Input
