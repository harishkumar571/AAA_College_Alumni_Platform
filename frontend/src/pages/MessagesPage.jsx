import { ArrowLeft, ArrowUpRight, FileText, MessageCircle, Play, RefreshCw, Search, Send, UserCheck, UsersRound } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Link, useSearchParams } from 'react-router-dom'
import Avatar from '../components/ui/Avatar.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import RoleBadge from '../components/ui/RoleBadge.jsx'
import Skeleton from '../components/ui/Skeleton.jsx'
import { useAuth } from '../hooks/useAuth.js'
import api from '../services/api.js'

function formatMessageDateLabel(isoDate) {
  const date = new Date(isoDate)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return 'Today'
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function formatShortTime(isoDate) {
  if (!isoDate) return ''
  const date = new Date(isoDate)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

function MessagesPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedId = searchParams.get('userId')
  const [conversations, setConversations] = useState([])
  const [search, setSearch] = useState('')
  const [selectedPeer, setSelectedPeer] = useState(null)
  const [messages, setMessages] = useState([])
  const [hasMore, setHasMore] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [consentRequired, setConsentRequired] = useState(false)
  const [requestNote, setRequestNote] = useState('')
  const [requestingConnect, setRequestingConnect] = useState(false)
  const [body, setBody] = useState('')
  const [sendError, setSendError] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadingThread, setLoadingThread] = useState(false)
  const [sending, setSending] = useState(false)
  const [mobileShellHeight, setMobileShellHeight] = useState(null)
  const bottomRef = useRef(null)

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const mq = window.matchMedia('(max-width: 768px)')
    const vv = window.visualViewport
    function syncHeight() {
      if (!mq.matches || !selectedId || !vv) {
        setMobileShellHeight(null)
        return
      }
      // 52px fixed top mobile header + safe area top
      const topBarOffset = 52
      setMobileShellHeight(Math.max(260, Math.round(vv.height - topBarOffset)))
    }
    const rafId = requestAnimationFrame(syncHeight)
    mq.addEventListener('change', syncHeight)
    vv?.addEventListener('resize', syncHeight)
    return () => {
      cancelAnimationFrame(rafId)
      mq.removeEventListener('change', syncHeight)
      vv?.removeEventListener('resize', syncHeight)
    }
  }, [selectedId])

  const active = conversations.find((conversation) => conversation.peer.id === selectedId)
  const activePeer = active?.peer ?? (selectedPeer?.id === selectedId ? selectedPeer : null)

  const loadConversations = useCallback(async () => {
    const { data } = await api.get('/network/conversations', {
      params: search.trim() ? { search: search.trim() } : {},
    })
    setConversations(data.data ?? [])
  }, [search])

  const loadMessages = useCallback(async (peerId, silent = false) => {
    if (!peerId) {
      setMessages([])
      setHasMore(false)
      setConsentRequired(false)
      setSendError('')
      return
    }
    if (!silent) setLoadingThread(true)
    try {
      const { data } = await api.get(`/network/conversations/${peerId}`)
      setMessages(data.data ?? [])
      setHasMore(Boolean(data.hasMore))
      setConsentRequired(false)
      if (data.peer) setSelectedPeer(data.peer)
    } catch (error) {
      const status = error.response?.status
      if (status === 403) {
        setConsentRequired(true)
        setMessages([])
      } else if (!silent) {
        toast.error(error.response?.data?.error || 'This conversation could not be loaded.')
      }
    } finally {
      if (!silent) setLoadingThread(false)
    }
  }, [])

  useEffect(() => {
    let activeEffect = true
    const timer = setTimeout(() => {
      loadConversations()
        .catch(() => toast.error('Conversations could not be loaded.'))
        .finally(() => { if (activeEffect) setLoading(false) })
    }, search ? 200 : 0)
    return () => { activeEffect = false; clearTimeout(timer) }
  }, [loadConversations, search])

  useEffect(() => {
    if (selectedId) {
      Promise.resolve().then(() => loadMessages(selectedId))
      api.get(`/profiles/${selectedId}`).then(({ data }) => setSelectedPeer(data.data)).catch(() => {})
    }
    const timer = selectedId
      ? setInterval(() => {
          if (document.visibilityState === 'visible') {
            loadMessages(selectedId, true)
            loadConversations().catch(() => {})
          }
        }, 8000)
      : undefined
    return () => { if (timer) clearInterval(timer) }
  }, [selectedId, loadMessages, loadConversations])

  useEffect(() => {
    if (!loadingOlder) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [messages.length, loadingOlder])

  async function loadOlderMessages() {
    if (!selectedId || !messages.length || loadingOlder) return
    setLoadingOlder(true)
    try {
      const oldest = messages[0].createdAt
      const { data } = await api.get(`/network/conversations/${selectedId}`, {
        params: { before: oldest, limit: 40 },
      })
      setMessages((current) => [...(data.data ?? []), ...current])
      setHasMore(Boolean(data.hasMore))
    } catch {
      toast.error('Could not load earlier messages.')
    } finally {
      setLoadingOlder(false)
    }
  }

  async function sendConnectionConsent(event) {
    event.preventDefault()
    if (!selectedId) return
    setRequestingConnect(true)
    try {
      await api.get('/auth/csrf')
      await api.post(`/network/connections/${selectedId}`, { message: requestNote.trim() })
      const { data } = await api.get(`/profiles/${selectedId}`)
      setSelectedPeer(data.data)
      setRequestNote('')
      toast.success('Connection request sent. Messaging unlocks once accepted.')
    } catch (error) {
      toast.error(error.response?.data?.error || 'Could not send connection request.')
    } finally {
      setRequestingConnect(false)
    }
  }

  async function acceptPendingConsent() {
    if (!selectedPeer?.relationship?.id) return
    setRequestingConnect(true)
    try {
      await api.get('/auth/csrf')
      await api.patch(`/network/connections/${selectedPeer.relationship.id}/respond`, { status: 'ACCEPTED' })
      toast.success('Connection accepted. You can now message!')
      await Promise.all([loadMessages(selectedId), loadConversations()])
    } catch (error) {
      toast.error(error.response?.data?.error || 'Could not accept request.')
    } finally {
      setRequestingConnect(false)
    }
  }

  async function submitTextMessage(textToSend) {
    const trimmed = textToSend.trim()
    if (!trimmed || !selectedId || sending) return
    setSending(true)
    setSendError('')
    try {
      await api.get('/auth/csrf')
      const { data } = await api.post('/network/messages', { recipientId: selectedId, body: trimmed })
      setMessages((current) => [...current, data.data])
      if (body.trim() === trimmed) setBody('')
      loadConversations().catch(() => {})
    } catch (error) {
      const message = error.response?.data?.error || 'Your message could not be sent.'
      setSendError(message)
      toast.error(message)
    } finally {
      setSending(false)
    }
  }

  async function send(event) {
    event.preventDefault()
    await submitTextMessage(body)
  }

  function handleComposerKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submitTextMessage(body)
    }
  }

  function choose(id) {
    setSendError('')
    setSearchParams({ userId: id })
  }

  const pendingInbound =
    selectedPeer?.relationship?.status === 'PENDING' && selectedPeer.relationship.senderId !== user.id
  const pendingOutbound =
    selectedPeer?.relationship?.status === 'PENDING' && selectedPeer.relationship.senderId === user.id

  return (
    <main className={`messages-page container page-enter${selectedId ? ' messages-page--thread-active' : ''}`}>
      <div className="directory-hero messages-heading">
        <p className="section-heading__eyebrow">Stay in touch</p>
        <h1>Messages</h1>
        <p>Private conversations with accepted student, alumni, and staff connections.</p>
      </div>

      <Card
        className="messages-shell"
        style={mobileShellHeight ? { height: `${mobileShellHeight}px` } : undefined}
      >
        <aside className={`conversation-list${selectedId ? ' conversation-list--mobile-hidden' : ''}`}>
          <div className="conversation-list__head">
            <h2>Conversations</h2>
            <div className="conversation-search">
              <Search size={15} />
              <input
                aria-label="Search conversations"
                placeholder="Search by name or topic..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <div className="messages-skeleton">
              <Skeleton height={44} />
              <Skeleton height={44} />
              <Skeleton height={44} />
            </div>
          ) : conversations.length ? (
            conversations.map((item) => (
              <button
                className={selectedId === item.peer.id ? 'conversation-item conversation-item--active' : 'conversation-item'}
                key={item.peer.id}
                type="button"
                onClick={() => choose(item.peer.id)}
              >
                <Avatar name={item.peer.name} src={item.peer.profileImageUrl} size="medium" />
                <span>
                  <div className="conversation-item__top">
                    <div className="conversation-item__identity">
                      <strong>{item.peer.name}</strong>
                      <RoleBadge role={item.peer.role} />
                    </div>
                    {item.lastMessage?.createdAt && (
                      <span className="conversation-item__time">{formatShortTime(item.lastMessage.createdAt)}</span>
                    )}
                  </div>
                  <small>
                    {item.lastMessage
                      ? item.lastMessage.body || (item.lastMessage.sharedPost ? 'Shared a post' : '')
                      : 'Connected · Start chatting'}
                  </small>
                </span>
                {item.unread > 0 && <b aria-label={`${item.unread} unread`}>{item.unread}</b>}
              </button>
            ))
          ) : (
            <p className="messages-muted">
              Accepted student, alumni, and staff connections appear here when you start a conversation.
            </p>
          )}
        </aside>

        <section className={`message-thread${!selectedId ? ' message-thread--mobile-hidden' : ''}`}>
          {selectedId && activePeer ? (
            <>
              <header className="message-thread__header">
                <div className="message-thread__peer-wrap">
                  <button
                    className="icon-button messages-back"
                    type="button"
                    onClick={() => setSearchParams({})}
                    aria-label="Back to conversations"
                  >
                    <ArrowLeft size={17} />
                  </button>
                  <Avatar name={activePeer.name} src={activePeer.profileImageUrl} size="small" />
                  <div style={{ minWidth: 0 }}>
                    <div className="message-thread__name-row">
                      <strong>{activePeer.name}</strong>
                      <RoleBadge role={activePeer.role} />
                    </div>
                    <small>{activePeer.headline || activePeer.department || 'College community member'}</small>
                  </div>
                </div>
                <Link className="button button--secondary button--small" to={`/profile/${activePeer.id}`}>
                  View profile <ArrowUpRight size={14} />
                </Link>
              </header>

              {consentRequired ? (
                <div className="message-consent-box">
                  <UsersRound size={26} />
                  <h3>Connection required for private messaging</h3>
                  <p>
                    Private messaging is available once both members accept a connection request.
                  </p>
                  {pendingInbound ? (
                    <Button disabled={requestingConnect} onClick={acceptPendingConsent}>
                      <UserCheck size={16} /> Accept connection & start messaging
                    </Button>
                  ) : pendingOutbound ? (
                    <p className="messages-muted">
                      Your connection request to <strong>{activePeer.name}</strong> is pending acceptance.
                    </p>
                  ) : (
                    <form onSubmit={sendConnectionConsent} className="message-consent-form">
                      <input
                        aria-label="Introduction note"
                        placeholder="Optional short note (e.g. greeting or mentorship topic)"
                        maxLength={500}
                        value={requestNote}
                        onChange={(event) => setRequestNote(event.target.value)}
                      />
                      <Button type="submit" disabled={requestingConnect}>
                        {requestingConnect ? 'Sending…' : 'Send connection request'}
                      </Button>
                    </form>
                  )}
                </div>
              ) : (
                <>
                  <div className="message-thread__body">
                    {hasMore && (
                      <Button
                        size="small"
                        variant="secondary"
                        disabled={loadingOlder}
                        onClick={loadOlderMessages}
                        style={{ alignSelf: 'center', marginBottom: '8px' }}
                      >
                        {loadingOlder ? 'Loading…' : 'Load earlier messages'}
                      </Button>
                    )}
                    {loadingThread && messages.length === 0 ? (
                      <div className="messages-skeleton">
                        <Skeleton width="60%" height={42} />
                        <Skeleton width="55%" height={42} />
                      </div>
                    ) : messages.length ? (
                      messages.map((message, index) => {
                        const dateLabel = formatMessageDateLabel(message.createdAt)
                        const prevLabel = index > 0 ? formatMessageDateLabel(messages[index - 1].createdAt) : null
                        const showDateDivider = dateLabel !== prevLabel
                        return (
                          <div key={message.id} style={{ display: 'flex', flexDirection: 'column' }}>
                            {showDateDivider && (
                              <div className="messages-date-divider">
                                <span>{dateLabel}</span>
                              </div>
                            )}
                            <div
                              className={message.senderId === user.id ? 'message-bubble message-bubble--mine' : 'message-bubble'}
                            >
                              {message.sharedPost && (
                                message.sharedPost.available ? (
                                  <Link
                                    className="shared-chat-post"
                                    to={`/dashboard?postId=${message.sharedPost.id}`}
                                  >
                                    {message.sharedPost.thumbnailUrl && (
                                      <div className="shared-chat-post__media">
                                        <img src={message.sharedPost.thumbnailUrl} alt="" loading="lazy" />
                                        {message.sharedPost.mediaType === 'VIDEO' && (
                                          <span className="shared-chat-post__video-badge" aria-hidden="true">
                                            <Play size={14} fill="currentColor" />
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    <div className="shared-chat-post__body">
                                      <div className="shared-chat-post__author">
                                        <Avatar
                                          name={message.sharedPost.author?.name || 'Member'}
                                          src={message.sharedPost.author?.profileImageUrl}
                                          size="small"
                                        />
                                        <strong>{message.sharedPost.author?.name}</strong>
                                        <RoleBadge role={message.sharedPost.author?.role} />
                                      </div>
                                      {message.sharedPost.title && <h4>{message.sharedPost.title}</h4>}
                                      {message.sharedPost.bodyPreview && <p>{message.sharedPost.bodyPreview}</p>}
                                      <span className="shared-chat-post__cta">View post →</span>
                                    </div>
                                  </Link>
                                ) : (
                                  <div className="shared-chat-post shared-chat-post--unavailable">
                                    <FileText size={16} aria-hidden="true" />
                                    <div>
                                      <strong>Post unavailable</strong>
                                      <span>{message.sharedPost.reason || 'This post is no longer available.'}</span>
                                    </div>
                                  </div>
                                )
                              )}
                              {message.body && <p>{message.body}</p>}
                              <small>
                                {new Date(message.createdAt).toLocaleTimeString([], {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </small>
                            </div>
                          </div>
                        )
                      })
                    ) : (
                      <p className="messages-muted messages-first">Say hello and start a conversation.</p>
                    )}
                    <div ref={bottomRef} />
                  </div>
                  {sendError && (
                    <div className="message-compose-error" role="alert">
                      <span>{sendError}</span>
                      <Button
                        type="button"
                        size="small"
                        variant="secondary"
                        disabled={sending || !body.trim()}
                        onClick={() => submitTextMessage(body)}
                      >
                        <RefreshCw size={13} /> Retry
                      </Button>
                    </div>
                  )}
                  <form className="message-compose" onSubmit={send}>
                    <textarea
                      aria-label="Write a message"
                      rows={1}
                      value={body}
                      onChange={(event) => setBody(event.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      placeholder="Write a message..."
                      maxLength={4000}
                    />
                    <button type="submit" disabled={!body.trim() || sending} aria-label="Send message">
                      <Send size={17} />
                    </button>
                  </form>
                </>
              )}
            </>
          ) : (
            <EmptyState
              icon={MessageCircle}
              title="Your conversations"
              description="Select an accepted connection to view your conversation or visit the directory to connect."
            />
          )}
        </section>
      </Card>
    </main>
  )
}

export default MessagesPage
