import { ArrowLeft, MessageCircle, Send } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useSearchParams } from 'react-router-dom'
import Avatar from '../components/ui/Avatar.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import { useAuth } from '../hooks/useAuth.js'
import api from '../services/api.js'

function MessagesPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedId = searchParams.get('userId')
  const [conversations, setConversations] = useState([])
  const [selectedPeer, setSelectedPeer] = useState(null)
  const [messages, setMessages] = useState([])
  const [body, setBody] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const bottomRef = useRef(null)
  const active = conversations.find((conversation) => conversation.peer.id === selectedId)
  const activePeer = active?.peer ?? (selectedPeer?.id === selectedId ? selectedPeer : null)

  const loadConversations = useCallback(async () => {
    const { data } = await api.get('/network/conversations')
    setConversations(data.data ?? [])
  }, [])

  const loadMessages = useCallback(async (peerId, silent = false) => {
    if (!peerId) { setMessages([]); return }
    try { const { data } = await api.get(`/network/conversations/${peerId}`); setMessages(data.data ?? []) } catch (error) { if (!silent) toast.error(error.response?.data?.error || 'This conversation could not be loaded.') }
  }, [])

  useEffect(() => {
    let activeEffect = true
    Promise.resolve().then(loadConversations).catch(() => toast.error('Conversations could not be loaded.')).finally(() => { if (activeEffect) setLoading(false) })
    return () => { activeEffect = false }
  }, [loadConversations])

  useEffect(() => {
    if (selectedId) {
      Promise.resolve().then(() => loadMessages(selectedId))
      if (!conversations.some((conversation) => conversation.peer.id === selectedId)) {
        api.get(`/profiles/${selectedId}`).then(({ data }) => setSelectedPeer(data.data)).catch(() => setSelectedPeer(null))
      }
    }
    const timer = selectedId ? setInterval(() => loadMessages(selectedId, true), 10000) : undefined
    return () => { if (timer) clearInterval(timer) }
  }, [selectedId, loadMessages, conversations])

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [messages.length])

  async function send(event) {
    event.preventDefault()
    if (!body.trim() || !selectedId) return
    setSending(true)
    try {
      const { data } = await api.post('/network/messages', { recipientId: selectedId, body: body.trim() })
      setMessages((current) => [...current, data.data]); setBody(''); loadConversations()
    } catch (error) { toast.error(error.response?.data?.error || 'Your message could not be sent.') } finally { setSending(false) }
  }

  function choose(id) { setSearchParams({ userId: id }) }

  return <main className="messages-page container page-enter"><div className="directory-hero messages-heading"><p className="section-heading__eyebrow">Stay in touch</p><h1>Messages</h1><p>Conversations with people in your college network.</p></div><Card className="messages-shell"><aside className={`conversation-list${selectedId ? ' conversation-list--mobile-hidden' : ''}`}><h2>Conversations</h2>{loading ? <p className="messages-muted">Loading conversations...</p> : conversations.length ? conversations.map((item) => <button className={selectedId === item.peer.id ? 'conversation-item conversation-item--active' : 'conversation-item'} key={item.peer.id} type="button" onClick={() => choose(item.peer.id)}><Avatar name={item.peer.name} src={item.peer.profileImageUrl} size="medium" /><span><strong>{item.peer.name}</strong><small>{item.lastMessage.body}</small></span>{item.unread > 0 && <b>{item.unread}</b>}</button>) : <p className="messages-muted">Accepted connections will appear here when you start a conversation.</p>}</aside><section className={`message-thread${!selectedId ? ' message-thread--mobile-hidden' : ''}`}>{selectedId && activePeer ? <><header className="message-thread__header"><button className="icon-button messages-back" type="button" onClick={() => setSearchParams({})} aria-label="Back to conversations"><ArrowLeft size={17} /></button><Avatar name={activePeer.name} src={activePeer.profileImageUrl} size="small" /><div><strong>{activePeer.name}</strong><small>College community member</small></div></header><div className="message-thread__body">{messages.length ? messages.map((message) => <div className={message.senderId === user.id ? 'message-bubble message-bubble--mine' : 'message-bubble'} key={message.id}><p>{message.body}</p><small>{new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></div>) : <p className="messages-muted messages-first">Say hello and start a conversation.</p>}<div ref={bottomRef} /></div><form className="message-compose" onSubmit={send}><input aria-label="Write a message" value={body} onChange={(event) => setBody(event.target.value)} placeholder="Write a message..." maxLength={4000} /><button type="submit" disabled={!body.trim() || sending} aria-label="Send message"><Send size={17} /></button></form></> : <EmptyState icon={MessageCircle} title="Your conversations" description="Select an accepted connection to view your conversation." />}</section></Card></main>
}

export default MessagesPage
