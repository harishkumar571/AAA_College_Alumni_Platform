import { Check, FileText, Search, Send, UsersRound } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import Avatar from '../ui/Avatar.jsx'
import Button from '../ui/Button.jsx'
import Modal from '../ui/Modal.jsx'
import RoleBadge from '../ui/RoleBadge.jsx'
import { DEFAULT_AUDIENCE_ROLES } from './audienceUtils.js'
import api from '../../services/api.js'

function SharePostModal({ open, onClose, post }) {
  const [contacts, setContacts] = useState([])
  const [loadingContacts, setLoadingContacts] = useState(false)
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState([])
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!open) return undefined
    let active = true
    Promise.resolve().then(() => {
      if (!active) return
      setLoadingContacts(true)
      setSearch('')
      setSelectedIds([])
      setNote('')
      Promise.all([
        api.get('/network/conversations'),
        api.get('/network/connections', { params: { status: 'ACCEPTED' } }),
      ])
        .then(([convRes, connRes]) => {
          if (!active) return
          const merged = new Map()
          for (const item of convRes.data?.data ?? []) {
            if (item.peer?.id) merged.set(item.peer.id, item.peer)
          }
          for (const conn of connRes.data?.data ?? []) {
            if (conn.peer?.id && !merged.has(conn.peer.id)) {
              merged.set(conn.peer.id, conn.peer)
            }
          }
          setContacts([...merged.values()])
        })
        .catch(() => {
          if (active) {
            setContacts([])
            toast.error('Could not load your connections.')
          }
        })
        .finally(() => {
          if (active) setLoadingContacts(false)
        })
    })
    return () => {
      active = false
    }
  }, [open])

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return contacts
    return contacts.filter((person) =>
      [person.name, person.headline, person.department, person.company].some((field) =>
        field?.toLowerCase().includes(q),
      ),
    )
  }, [contacts, search])

  const allowedRoles = useMemo(
    () => new Set(Array.isArray(post.visibleToRoles) && post.visibleToRoles.length > 0 ? post.visibleToRoles : DEFAULT_AUDIENCE_ROLES),
    [post.visibleToRoles],
  )

  function toggleRecipient(id, eligible) {
    if (!eligible) return
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )
  }

  async function handleSend(event) {
    event.preventDefault()
    if (!selectedIds.length || sending) return
    setSending(true)
    try {
      await api.get('/auth/csrf')
      await api.post('/network/messages/share-post', {
        postId: post.id,
        recipientIds: selectedIds,
        message: note.trim(),
      })
      toast.success('Post sent successfully')
      onClose()
    } catch (error) {
      toast.error(error.response?.data?.error || 'Could not send post.')
    } finally {
      setSending(false)
    }
  }

  const firstMedia = (post.media || [])[0]
  const thumbUrl = firstMedia
    ? firstMedia.type === 'VIDEO'
      ? firstMedia.posterUrl || null
      : firstMedia.url
    : null

  return (
    <Modal open={open} onClose={() => !sending && onClose()} title="Send in message">
      <form className="share-modal-form" onSubmit={handleSend}>
        <div className="share-modal-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search connections"
            placeholder="Search connections by name or department..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <div className="share-modal-list" role="group" aria-label="Select recipients">
          {loadingContacts ? (
            <div className="nav-search-status" role="status">
              <span className="button-spinner" aria-hidden="true" />
              <span>Loading your connections…</span>
            </div>
          ) : contacts.length === 0 ? (
            <div className="share-modal-empty">
              <UsersRound size={22} aria-hidden="true" />
              <p>Connect with students, alumni, or staff first to send posts directly in chat.</p>
              <Link className="text-link" to="/alumni" onClick={onClose}>
                Find members to connect →
              </Link>
            </div>
          ) : filteredContacts.length === 0 ? (
            <p className="share-modal-empty-text">No matching connections found.</p>
          ) : (
            filteredContacts.map((person) => {
              const eligible = allowedRoles.has(person.role) || person.id === post.authorId
              const checked = eligible && selectedIds.includes(person.id)
              return (
                <button
                  key={person.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  disabled={!eligible}
                  className={`share-recipient${checked ? ' share-recipient--selected' : ''}${!eligible ? ' share-recipient--disabled' : ''}`}
                  onClick={() => toggleRecipient(person.id, eligible)}
                >
                  <Avatar name={person.name} src={person.profileImageUrl} size="small" />
                  <span className="share-recipient__info">
                    <span className="share-recipient__head">
                      <strong>{person.name}</strong>
                      <RoleBadge role={person.role} />
                    </span>
                    <small>
                      {eligible
                        ? person.headline || person.department || 'College community connection'
                        : 'Not in post audience'}
                    </small>
                  </span>
                  <span className="share-recipient__check" aria-hidden="true">
                    {checked && <Check size={14} />}
                  </span>
                </button>
              )
            })
          )}
        </div>

        <div className="share-post-preview">
          {thumbUrl ? (
            <img src={thumbUrl} alt="" className="share-post-preview__thumb" />
          ) : (
            <span className="share-post-preview__icon" aria-hidden="true">
              <FileText size={16} />
            </span>
          )}
          <div className="share-post-preview__body">
            <strong>{post.author?.name}</strong>
            <p>{post.title || (post.body || '').slice(0, 110) || 'Community post'}</p>
          </div>
        </div>

        <textarea
          className="share-modal-note"
          aria-label="Optional message"
          placeholder="Write a message (optional)..."
          rows={2}
          maxLength={2000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />

        <div className="share-modal-footer">
          <span>
            {selectedIds.length
              ? `${selectedIds.length} ${selectedIds.length === 1 ? 'recipient' : 'recipients'} selected`
              : 'Select at least one connection'}
          </span>
          <div className="share-modal-footer__actions">
            <Button type="button" variant="secondary" size="small" disabled={sending} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="small" disabled={sending || selectedIds.length === 0}>
              {sending ? 'Sending…' : <><Send size={14} /> Send{selectedIds.length > 1 ? ` (${selectedIds.length})` : ''}</>}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  )
}

export default SharePostModal
