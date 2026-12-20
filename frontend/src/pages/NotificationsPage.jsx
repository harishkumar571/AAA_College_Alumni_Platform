import { brandName } from '../brand.js'
import { Bell, CheckCheck, MessageCircle, ShieldCheck, UsersRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import Avatar from '../components/ui/Avatar.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import RoleBadge from '../components/ui/RoleBadge.jsx'
import api from '../services/api.js'

const routeFor = (item) => {
  if (item.type === 'MESSAGE') return '/messages'
  if (item.type === 'CONNECTION_REQUEST') return item.actor?.id ? `/profile/${item.actor.id}` : '/dashboard'
  if (item.type === 'MENTORSHIP_UPDATE') return '/mentorship'
  if (item.type.startsWith('PERMISSION')) return '/admin'
  return '/dashboard'
}

function NotificationsPage() {
  const [items, setItems] = useState([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(true)
  async function load() { const { data } = await api.get('/notifications'); setItems(data.data ?? []); setUnread(data.unread ?? 0) }
  useEffect(() => { Promise.resolve().then(load).catch(() => toast.error('Notifications could not be loaded.')).finally(() => setLoading(false)) }, [])
  async function markAll() {
    try { await api.patch('/notifications/read-all'); setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt || new Date().toISOString() }))); setUnread(0); toast.success('All caught up.') } catch { toast.error('Notifications could not be updated.') }
  }
  async function markRead(item) {
    if (item.readAt) return
    try { await api.patch(`/notifications/${item.id}/read`); setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, readAt: new Date().toISOString() } : entry)); setUnread((count) => Math.max(0, count - 1)) } catch { /* opening the associated page remains possible */ }
  }
  const icon = (type) => type === 'MESSAGE' ? MessageCircle : type.startsWith('PERMISSION') ? ShieldCheck : UsersRound
  return <main className="notifications-page container page-enter"><div className="directory-hero notifications-heading"><div><p className="section-heading__eyebrow">Your updates</p><h1>Notifications</h1><p>Stay up to date with activity across your college network.</p></div>{unread > 0 && <Button variant="secondary" size="small" onClick={markAll}><CheckCheck size={15} /> Mark all read</Button>}</div><div className="notification-list">{loading ? <Card className="admin-loading">Loading notifications...</Card> : items.length ? items.map((item) => { const Icon = icon(item.type); return <Link className={`notification-row${item.readAt ? '' : ' notification-row--unread'}`} to={routeFor(item)} key={item.id} onClick={() => markRead(item)}><Avatar name={item.actor?.name || brandName} src={item.actor?.profileImageUrl} size="medium" /><span className="notification-row__icon"><Icon size={14} /></span><span className="notification-row__content"><strong style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}><span>{item.actor?.name ?? brandName}</span>{item.actor?.role && <RoleBadge role={item.actor.role} />}<span>{item.message}</span></strong><small>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt))}</small></span>{!item.readAt && <i aria-label="Unread" />}</Link> }) : <Card><EmptyState icon={Bell} title="You're all caught up" description="Connection requests, conversations and community activity will appear here." /></Card>}</div></main>
}

export default NotificationsPage
