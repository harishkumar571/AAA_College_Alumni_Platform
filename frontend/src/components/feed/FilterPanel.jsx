import { Check, Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Button from '../ui/Button.jsx'
import Modal from '../ui/Modal.jsx'
import { STANDARD_DEPARTMENTS, STANDARD_WORKING_FIELDS } from './filterPresets.js'
import api from '../../services/api.js'

export function ActiveFilterChips({ departments = [], workingFields = [], onRemoveDepartment, onRemoveWorkingField, onClearAll }) {
  if (departments.length === 0 && workingFields.length === 0) return null

  return (
    <div className="filter-chips-bar" aria-label="Active filters">
      {departments.map((dept) => (
        <button
          key={`dept-${dept}`}
          type="button"
          className="filter-chip"
          onClick={() => onRemoveDepartment(dept)}
          title={`Remove ${dept} filter`}
        >
          <span>Dept: {dept}</span>
          <X size={13} aria-hidden="true" />
        </button>
      ))}
      {workingFields.map((field) => (
        <button
          key={`field-${field}`}
          type="button"
          className="filter-chip"
          onClick={() => onRemoveWorkingField(field)}
          title={`Remove ${field} filter`}
        >
          <span>Field: {field}</span>
          <X size={13} aria-hidden="true" />
        </button>
      ))}
      <button type="button" className="filter-chip filter-chip--clear" onClick={onClearAll}>
        Clear all
      </button>
    </div>
  )
}

function FilterBody({
  departmentOptions,
  workingFieldOptions,
  draftDepartments,
  draftWorkingFields,
  onToggleDepartment,
  onToggleWorkingField,
  deptQuery,
  setDeptQuery,
  fieldQuery,
  setFieldQuery,
}) {
  const visibleDepartments = useMemo(() => {
    const q = deptQuery.trim().toLowerCase()
    return q ? departmentOptions.filter((d) => d.toLowerCase().includes(q)) : departmentOptions
  }, [departmentOptions, deptQuery])

  const visibleFields = useMemo(() => {
    const q = fieldQuery.trim().toLowerCase()
    return q ? workingFieldOptions.filter((f) => f.toLowerCase().includes(q)) : workingFieldOptions
  }, [workingFieldOptions, fieldQuery])

  return (
    <div className="filter-panel-sections">
      <section className="filter-group" aria-label="Filter by Department">
        <div className="filter-group__head">
          <h4>Department</h4>
          {draftDepartments.length > 0 && <span>{draftDepartments.length} selected</span>}
        </div>
        <div className="filter-group__search">
          <Search size={14} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search departments"
            placeholder="Search departments..."
            value={deptQuery}
            onChange={(e) => setDeptQuery(e.target.value)}
          />
        </div>
        <div className="filter-options-grid">
          {visibleDepartments.map((dept) => {
            const checked = draftDepartments.includes(dept)
            return (
              <label key={dept} className={`filter-option${checked ? ' filter-option--checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleDepartment(dept)}
                />
                <span className="filter-option__box" aria-hidden="true">{checked && <Check size={12} />}</span>
                <span>{dept}</span>
              </label>
            )
          })}
          {visibleDepartments.length === 0 && <p className="filter-group__empty">No matching departments</p>}
        </div>
      </section>

      <section className="filter-group" aria-label="Filter by Working Field">
        <div className="filter-group__head">
          <h4>Working Field</h4>
          {draftWorkingFields.length > 0 && <span>{draftWorkingFields.length} selected</span>}
        </div>
        <div className="filter-group__search">
          <Search size={14} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search working fields"
            placeholder="Search working fields..."
            value={fieldQuery}
            onChange={(e) => setFieldQuery(e.target.value)}
          />
        </div>
        <div className="filter-options-grid">
          {visibleFields.map((field) => {
            const checked = draftWorkingFields.includes(field)
            return (
              <label key={field} className={`filter-option${checked ? ' filter-option--checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleWorkingField(field)}
                />
                <span className="filter-option__box" aria-hidden="true">{checked && <Check size={12} />}</span>
                <span>{field}</span>
              </label>
            )
          })}
          {visibleFields.length === 0 && <p className="filter-group__empty">No matching working fields</p>}
        </div>
      </section>
    </div>
  )
}

function FilterPanel({
  open,
  onClose,
  selectedDepartments = [],
  selectedWorkingFields = [],
  onApply,
  authenticated = true,
  roleScope,
}) {
  const [departmentOptions, setDepartmentOptions] = useState(STANDARD_DEPARTMENTS)
  const [workingFieldOptions, setWorkingFieldOptions] = useState(STANDARD_WORKING_FIELDS)
  const [draftDepartments, setDraftDepartments] = useState(selectedDepartments)
  const [draftWorkingFields, setDraftWorkingFields] = useState(selectedWorkingFields)
  const [deptQuery, setDeptQuery] = useState('')
  const [fieldQuery, setFieldQuery] = useState('')
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 768px)').matches : false,
  )
  const [keyboardInset, setKeyboardInset] = useState(0)
  const [dragOffset, setDragOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const startYRef = useRef(0)

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const mq = window.matchMedia('(max-width: 768px)')
    const onChange = (event) => setIsMobile(event.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!open) return undefined
    let active = true
    Promise.resolve().then(() => {
      if (!active) return
      setDraftDepartments(selectedDepartments)
      setDraftWorkingFields(selectedWorkingFields)
      setDeptQuery('')
      setFieldQuery('')
      const endpoint = authenticated ? '/network/filter-options' : '/public/filter-options'
      api.get(endpoint, { params: roleScope ? { role: roleScope } : undefined })
        .then(({ data }) => {
          if (!active || !data?.data) return
          if (Array.isArray(data.data.departments) && data.data.departments.length) {
            setDepartmentOptions(data.data.departments)
          }
          if (Array.isArray(data.data.workingFields) && data.data.workingFields.length) {
            setWorkingFieldOptions(data.data.workingFields)
          }
        })
        .catch(() => {})
    })
    return () => { active = false }
  }, [open, authenticated, roleScope, selectedDepartments, selectedWorkingFields])

  useEffect(() => {
    if (!open || !isMobile) return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const vv = window.visualViewport
    function syncViewport() {
      if (!vv) return
      setKeyboardInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop))
    }
    const rafId = requestAnimationFrame(syncViewport)
    vv?.addEventListener('resize', syncViewport)
    return () => {
      cancelAnimationFrame(rafId)
      document.body.style.overflow = prevOverflow
      vv?.removeEventListener('resize', syncViewport)
    }
  }, [open, isMobile])

  function toggleDepartment(dept) {
    setDraftDepartments((curr) =>
      curr.includes(dept) ? curr.filter((item) => item !== dept) : [...curr, dept],
    )
  }

  function toggleWorkingField(field) {
    setDraftWorkingFields((curr) =>
      curr.includes(field) ? curr.filter((item) => item !== field) : [...curr, field],
    )
  }

  function handleClearAll() {
    setDraftDepartments([])
    setDraftWorkingFields([])
  }

  function handleApply() {
    onApply({ departments: draftDepartments, workingFields: draftWorkingFields })
    onClose()
  }

  const bodyNode = (
    <FilterBody
      departmentOptions={departmentOptions}
      workingFieldOptions={workingFieldOptions}
      draftDepartments={draftDepartments}
      draftWorkingFields={draftWorkingFields}
      onToggleDepartment={toggleDepartment}
      onToggleWorkingField={toggleWorkingField}
      deptQuery={deptQuery}
      setDeptQuery={setDeptQuery}
      fieldQuery={fieldQuery}
      setFieldQuery={setFieldQuery}
    />
  )

  const footerNode = (
    <div className="filter-panel__footer">
      <Button type="button" variant="secondary" size="small" onClick={handleClearAll}>
        Clear All
      </Button>
      <Button type="button" size="small" onClick={handleApply}>
        <SlidersHorizontal size={14} /> Apply Filters
        {draftDepartments.length + draftWorkingFields.length > 0
          ? ` (${draftDepartments.length + draftWorkingFields.length})`
          : ''}
      </Button>
    </div>
  )

  if (!open) return null

  if (isMobile) {
    return createPortal(
      <div className="mobile-comments-backdrop" role="dialog" aria-modal="true" aria-label="Filter options" onClick={onClose}>
        <div
          className={`mobile-comments-sheet mobile-filter-sheet${dragging ? ' mobile-comments-sheet--dragging' : ''}`}
          style={{
            bottom: `${keyboardInset}px`,
            transform: dragOffset > 0 ? `translateY(${dragOffset}px)` : undefined,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="mobile-comments-sheet__drag-area"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId)
              startYRef.current = e.clientY
              setDragging(true)
              setDragOffset(0)
            }}
            onPointerMove={(e) => {
              if (!dragging) return
              setDragOffset(Math.max(0, e.clientY - startYRef.current))
            }}
            onPointerUp={() => {
              if (!dragging) return
              setDragging(false)
              if (dragOffset > 90) {
                setDragOffset(0)
                onClose()
                return
              }
              setDragOffset(0)
            }}
          >
            <span className="mobile-comments-sheet__handle" aria-hidden="true" />
            <div className="mobile-comments-sheet__header">
              <h3>Filters</h3>
              <button type="button" className="icon-button" aria-label="Close filters" onClick={onClose}>
                <X size={20} />
              </button>
            </div>
          </div>
          <div className="mobile-filter-sheet__body">{bodyNode}</div>
          <div className="mobile-filter-sheet__footer">{footerNode}</div>
        </div>
      </div>,
      document.body,
    )
  }

  return (
    <Modal open={open} onClose={onClose} title="Filter by Department & Working Field">
      <div className="filter-modal-wrap">
        {bodyNode}
        {footerNode}
      </div>
    </Modal>
  )
}

export default FilterPanel
