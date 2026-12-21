import { ThumbsUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { REACTIONS, REACTION_MAP } from './reactionsConfig.js'

export function ReactionBadgeStack({ topReactions = [], totalReactions = 0 }) {
  if (!totalReactions) {
    return <span>Be the first to react</span>
  }
  const activeTypes = topReactions.length > 0 ? topReactions : [{ type: 'LIKE', count: totalReactions }]
  return (
    <span className="reaction-summary">
      <span className="reaction-summary__icons" aria-hidden="true">
        {activeTypes.slice(0, 3).map((entry) => {
          const meta = REACTION_MAP[entry.type] || REACTION_MAP.LIKE
          return (
            <span
              key={entry.type}
              className="reaction-summary__dot"
              style={{ backgroundColor: meta.bg }}
              title={`${meta.label}: ${entry.count}`}
            >
              {meta.emoji}
            </span>
          )
        })}
      </span>
      <span className="reaction-summary__count">
        {totalReactions} {totalReactions === 1 ? 'reaction' : 'reactions'}
      </span>
    </span>
  )
}

export function PostReactionControl({
  myReaction,
  disabled,
  popAnimation,
  onSelectReaction,
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [hoveredReaction, setHoveredReaction] = useState(null)
  const wrapperRef = useRef(null)
  const enterTimerRef = useRef(null)
  const leaveTimerRef = useRef(null)
  const longPressTimerRef = useRef(null)
  const longPressedRef = useRef(false)

  useEffect(() => {
    function handleOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setPickerOpen(false)
        setHoveredReaction(null)
      }
    }
    function handleEscape(event) {
      if (event.key === 'Escape') {
        setPickerOpen(false)
        setHoveredReaction(null)
      }
    }
    document.addEventListener('pointerdown', handleOutside)
    window.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('pointerdown', handleOutside)
      window.removeEventListener('keydown', handleEscape)
      clearTimeout(enterTimerRef.current)
      clearTimeout(leaveTimerRef.current)
      clearTimeout(longPressTimerRef.current)
    }
  }, [])

  function supportsHover() {
    return typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches
  }

  function handleMouseEnter() {
    if (!supportsHover() || disabled) return
    clearTimeout(leaveTimerRef.current)
    clearTimeout(enterTimerRef.current)
    enterTimerRef.current = setTimeout(() => {
      setPickerOpen(true)
    }, 110)
  }

  function handleMouseLeave() {
    if (!supportsHover()) return
    clearTimeout(enterTimerRef.current)
    clearTimeout(leaveTimerRef.current)
    leaveTimerRef.current = setTimeout(() => {
      setPickerOpen(false)
      setHoveredReaction(null)
    }, 240)
  }

  function handlePointerDown(event) {
    if (event.pointerType === 'mouse' || disabled) return
    longPressedRef.current = false
    clearTimeout(longPressTimerRef.current)
    longPressTimerRef.current = setTimeout(() => {
      longPressedRef.current = true
      setPickerOpen(true)
    }, 340)
  }

  function handlePointerUpOrCancel() {
    clearTimeout(longPressTimerRef.current)
  }

  function handleTriggerClick() {
    if (disabled) return
    if (longPressedRef.current) {
      longPressedRef.current = false
      return
    }
    // On mobile/touch devices, tapping opens the reaction picker
    if (!supportsHover()) {
      if (!pickerOpen) {
        setPickerOpen(true)
        return
      }
      setPickerOpen(false)
      onSelectReaction(myReaction || 'LIKE')
      return
    }
    // On desktop, clicking Like toggles LIKE on or removes current reaction
    setPickerOpen(false)
    onSelectReaction(myReaction || 'LIKE')
  }

  function handlePick(type) {
    clearTimeout(leaveTimerRef.current)
    setPickerOpen(false)
    setHoveredReaction(null)
    onSelectReaction(type)
  }

  const activeMeta = myReaction ? REACTION_MAP[myReaction] || REACTION_MAP.LIKE : null

  return (
    <div
      ref={wrapperRef}
      className="reaction-trigger-wrap"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {pickerOpen && (
        <div
          className="reaction-tray"
          role="toolbar"
          aria-label="Choose a reaction"
        >
          {REACTIONS.map((item, idx) => {
            const isSelected = myReaction === item.type
            const isHovered = hoveredReaction === item.type
            return (
              <button
                key={item.type}
                type="button"
                className={`reaction-option${isSelected ? ' reaction-option--selected' : ''}`}
                style={{ '--reaction-bg': item.bg, '--stagger': `${idx * 24}ms` }}
                aria-label={item.label}
                aria-pressed={isSelected}
                onMouseEnter={() => setHoveredReaction(item.type)}
                onMouseLeave={() => setHoveredReaction(null)}
                onFocus={() => setHoveredReaction(item.type)}
                onBlur={() => setHoveredReaction(null)}
                onClick={() => handlePick(item.type)}
              >
                {isHovered && <span className="reaction-tooltip">{item.label}</span>}
                <span className="reaction-option__circle" aria-hidden="true">
                  {item.emoji}
                </span>
              </button>
            )
          })}
        </div>
      )}

      <button
        type="button"
        className={`post-action reaction-trigger${activeMeta ? ' post-action--reacted' : ''}${popAnimation ? ' post-action--pop' : ''}`}
        style={
          activeMeta
            ? { '--active-reaction-color': activeMeta.color, '--active-reaction-dark': activeMeta.darkColor }
            : undefined
        }
        aria-pressed={Boolean(activeMeta)}
        aria-expanded={pickerOpen}
        disabled={disabled}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onClick={handleTriggerClick}
      >
        {activeMeta ? (
          <span
            className="post-action__reaction-badge post-action__icon"
            style={{ backgroundColor: activeMeta.bg }}
            aria-hidden="true"
          >
            {activeMeta.emoji}
          </span>
        ) : (
          <ThumbsUp size={17} className="post-action__icon" />
        )}
        <span>{activeMeta ? activeMeta.label : 'Like'}</span>
      </button>
    </div>
  )
}
