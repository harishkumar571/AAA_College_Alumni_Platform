import { useEffect, useId, useMemo, useState } from 'react'
import { CURATED_CUSTOM_CATEGORIES } from './filterPresets.js'
import api from '../../services/api.js'

function CustomCategoryInput({ value, onChange, disabled = false }) {
  const [suggestions, setSuggestions] = useState(CURATED_CUSTOM_CATEGORIES)
  const [focused, setFocused] = useState(false)
  const inputId = useId()
  const listId = useId()

  useEffect(() => {
    let active = true
    api.get('/posts/custom-categories')
      .then(({ data }) => {
        if (!active) return
        if (Array.isArray(data?.data?.suggestions) && data.data.suggestions.length) {
          setSuggestions(data.data.suggestions)
        }
      })
      .catch(() => {})
    return () => { active = false }
  }, [])

  const matchingSuggestions = useMemo(() => {
    const q = (value || '').trim().toLowerCase()
    if (!q) return suggestions.slice(0, 9)
    return suggestions.filter((item) => item.toLowerCase().includes(q)).slice(0, 8)
  }, [suggestions, value])

  return (
    <div className="custom-category-field">
      <label className="field__label" htmlFor={inputId}>
        Category name
      </label>
      <div className="custom-category-field__input-wrap">
        <input
          id={inputId}
          list={listId}
          type="text"
          className="field__control"
          placeholder="e.g. Hackathon, Workshop, Seminar, Achievement..."
          minLength={2}
          maxLength={50}
          required
          disabled={disabled}
          value={value}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 140)}
          onChange={(event) => onChange(event.target.value)}
        />
        <datalist id={listId}>
          {suggestions.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>

        {focused && matchingSuggestions.length > 0 && (
          <div className="custom-category-dropdown" role="listbox" aria-label="Category suggestions">
            {matchingSuggestions.map((item) => (
              <button
                key={item}
                type="button"
                role="option"
                aria-selected={value.trim().toLowerCase() === item.toLowerCase()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(item)
                  setFocused(false)
                }}
              >
                {item}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="custom-category-pills" aria-label="Popular category names">
        {CURATED_CUSTOM_CATEGORIES.slice(0, 6).map((example) => {
          const active = value.trim().toLowerCase() === example.toLowerCase()
          return (
            <button
              key={example}
              type="button"
              disabled={disabled}
              className={`custom-category-pill${active ? ' custom-category-pill--active' : ''}`}
              onClick={() => onChange(example)}
            >
              {example}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default CustomCategoryInput
