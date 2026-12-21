import { Globe, Lock } from 'lucide-react'
import { AUDIENCE_OPTIONS, DEFAULT_AUDIENCE_ROLES, summarizeAudience } from './audienceUtils.js'

function PostAudienceSelector({ value = DEFAULT_AUDIENCE_ROLES, onChange, disabled = false }) {
  const selected = DEFAULT_AUDIENCE_ROLES.filter((role) => value.includes(role))
  const allSelected = selected.length === DEFAULT_AUDIENCE_ROLES.length
  const summary = summarizeAudience(selected)

  function toggleIndividualRole(role) {
    if (disabled) return
    if (selected.includes(role)) {
      onChange(selected.filter((item) => item !== role))
    } else {
      const next = [...selected, role]
      onChange(DEFAULT_AUDIENCE_ROLES.filter((item) => next.includes(item)))
    }
  }

  function toggleAllMembers() {
    if (disabled) return
    onChange(allSelected ? [] : [...DEFAULT_AUDIENCE_ROLES])
  }

  return (
    <fieldset className="post-audience-box" disabled={disabled}>
      <div className="post-audience-box__head">
        <legend>Who can see this post?</legend>
        <span className={`post-audience-box__summary${selected.length === 0 ? ' post-audience-box__summary--warn' : ''}`}>
          {allSelected ? <Globe size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />}
          <span>{summary}</span>
        </span>
      </div>

      <div className="post-audience-box__options">
        {AUDIENCE_OPTIONS.map((option) => {
          const checked = selected.includes(option.role)
          return (
            <label
              key={option.role}
              className={`post-audience-option${checked ? ' post-audience-option--checked' : ''}`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleIndividualRole(option.role)}
              />
              <span>{option.label}</span>
            </label>
          )
        })}

        <label className={`post-audience-option${allSelected ? ' post-audience-option--checked' : ''}`}>
          <input
            type="checkbox"
            checked={allSelected}
            onChange={toggleAllMembers}
          />
          <span>All members</span>
        </label>
      </div>
    </fieldset>
  )
}

export default PostAudienceSelector
