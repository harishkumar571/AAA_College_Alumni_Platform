import { Send, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Avatar from '../ui/Avatar.jsx'
import RoleBadge from '../ui/RoleBadge.jsx'

function MobileCommentsSheet({
  open,
  onClose,
  comments,
  loadingComments,
  commentCount,
  currentUser,
  commentText,
  onCommentTextChange,
  onSubmitComment,
  sending,
}) {
  const [dragOffset, setDragOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [keyboardInset, setKeyboardInset] = useState(0)
  const startYRef = useRef(0)
  const listRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)

    const vv = window.visualViewport
    function syncViewport() {
      if (!vv) return
      const offset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      setKeyboardInset(offset)
    }
    const rafId = requestAnimationFrame(syncViewport)
    vv?.addEventListener('resize', syncViewport)
    vv?.addEventListener('scroll', syncViewport)

    return () => {
      cancelAnimationFrame(rafId)
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
      vv?.removeEventListener('resize', syncViewport)
      vv?.removeEventListener('scroll', syncViewport)
    }
  }, [open, onClose])

  useEffect(() => {
    if (open && listRef.current && comments?.length) {
      listRef.current.scrollTop = listRef.current.scrollHeight
    }
  }, [open, comments?.length])

  if (!open) return null

  function handleHandlePointerDown(event) {
    event.currentTarget.setPointerCapture?.(event.pointerId)
    startYRef.current = event.clientY
    setDragging(true)
    setDragOffset(0)
  }

  function handleHandlePointerMove(event) {
    if (!dragging) return
    const delta = Math.max(0, event.clientY - startYRef.current)
    setDragOffset(delta)
  }

  function handleHandlePointerUp() {
    if (!dragging) return
    setDragging(false)
    if (dragOffset > 90) {
      setDragOffset(0)
      onClose()
      return
    }
    setDragOffset(0)
  }

  return createPortal(
    <div
      className="mobile-comments-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Comments"
      onClick={onClose}
    >
      <div
        className={`mobile-comments-sheet${dragging ? ' mobile-comments-sheet--dragging' : ''}`}
        style={{
          bottom: `${keyboardInset}px`,
          transform: dragOffset > 0 ? `translateY(${dragOffset}px)` : undefined,
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="mobile-comments-sheet__drag-area"
          onPointerDown={handleHandlePointerDown}
          onPointerMove={handleHandlePointerMove}
          onPointerUp={handleHandlePointerUp}
          onPointerCancel={handleHandlePointerUp}
        >
          <span className="mobile-comments-sheet__handle" aria-hidden="true" />
          <div className="mobile-comments-sheet__header">
            <h3>
              Comments <span>{commentCount}</span>
            </h3>
            <button
              type="button"
              className="icon-button mobile-comments-sheet__close"
              aria-label="Close comments"
              onClick={onClose}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="mobile-comments-sheet__list" ref={listRef}>
          {loadingComments ? (
            <div className="mobile-comments-sheet__status" role="status">
              <span className="button-spinner" aria-hidden="true" />
              <span>Loading comments…</span>
            </div>
          ) : !comments || comments.length === 0 ? (
            <p className="mobile-comments-sheet__empty">
              No comments yet. Start a thoughtful conversation.
            </p>
          ) : (
            comments.map((comment) => (
              <div className="comment-item" key={comment.id}>
                <Avatar name={comment.author.name} src={comment.author.profileImageUrl} size="small" />
                <div>
                  <strong className="comment-item__author">
                    <span>{comment.author.name}</span>
                    <RoleBadge role={comment.author.role} />
                  </strong>
                  <p>{comment.body}</p>
                  <small>
                    {new Intl.DateTimeFormat(undefined, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(comment.createdAt))}
                  </small>
                </div>
              </div>
            ))
          )}
        </div>

        <form className="mobile-comments-sheet__composer" onSubmit={onSubmitComment}>
          <Avatar name={currentUser.name} src={currentUser.profileImageUrl} size="small" />
          <input
            ref={inputRef}
            aria-label="Add a comment"
            placeholder={`Comment as ${currentUser.name.split(' ')[0]}...`}
            maxLength={2000}
            value={commentText}
            onChange={(event) => onCommentTextChange(event.target.value)}
            onFocus={() => {
              setTimeout(() => inputRef.current?.scrollIntoView({ block: 'nearest' }), 180)
            }}
          />
          <button
            type="submit"
            disabled={sending || !commentText.trim()}
            aria-label="Send comment"
          >
            {sending ? <span className="button-spinner" aria-hidden="true" /> : <Send size={17} />}
          </button>
        </form>
      </div>
    </div>,
    document.body,
  )
}

export default MobileCommentsSheet
