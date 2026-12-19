import { Check, CircleAlert, GraduationCap, ShieldCheck, UsersRound, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import Avatar from '../components/ui/Avatar.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import { useAuth } from '../hooks/useAuth.js'
import api from '../services/api.js'

function AdminPage() {
  const { user } = useAuth()
  const [metrics, setMetrics] = useState(null)
  const [queue, setQueue] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const canReview = ['STAFF', 'ADMIN'].includes(user.role)
  const load = useCallback(async () => {
    setLoading(true); setError(false)
    try {
      const [metricResponse, queueResponse] = await Promise.all([api.get('/admin/metrics'), api.get('/admin/moderation/queue')])
      setMetrics(metricResponse.data.data); setQueue(queueResponse.data.data)
    } catch { setError(true); toast.error('Admin information could not be loaded.') } finally { setLoading(false) }
  }, [])
  useEffect(() => { Promise.resolve().then(load) }, [load])
  async function verify(id, verified) {
    try { await api.patch(`/admin/alumni/${id}/verification`, { verified }); toast.success(verified ? 'Alumni account verified.' : 'Verification removed.'); load() } catch (requestError) { toast.error(requestError.response?.data?.error || 'Could not update verification.') }
  }
  async function permission(id, status) {
    try { await api.patch(`/posts/permissions/${id}/review`, { status }); toast.success(`Posting request ${status.toLowerCase()}.`); load() } catch (requestError) { toast.error(requestError.response?.data?.error || 'Could not review the request.') }
  }
  async function report(id, status) {
    try { await api.patch(`/posts/reports/${id}/review`, { status, reviewNote: status === 'RESOLVED' ? 'Content reviewed by college staff.' : undefined }); toast.success('Report reviewed.'); load() } catch (requestError) { toast.error(requestError.response?.data?.error || 'Could not review the report.') }
  }
  if (!canReview) return <main className="directory-page container"><Card><EmptyState icon={ShieldCheck} title="Staff access required" description="Only authorized college staff can access this page." /></Card></main>
  return <main className="admin-page container page-enter"><div className="directory-hero"><p className="section-heading__eyebrow">Platform administration</p><h1>Community operations</h1><p>Review alumni verification, posting access and community reports.</p></div>{error && <Card className="admin-error"><CircleAlert size={17} /> Some administration data could not be loaded. <Button size="small" variant="secondary" onClick={load}>Retry</Button></Card>}{metrics && <div className="admin-metrics">{[['Students', metrics.students, UsersRound], ['Verified alumni', metrics.alumni, GraduationCap], ['Community posts', metrics.posts, Check], ['Open reports', metrics.openReports, CircleAlert]].map(([label, value, Icon]) => <Card className="admin-metric" key={label}><span><Icon size={17} /></span><strong>{value}</strong><small>{label}</small></Card>)}</div>}{loading ? <Card className="admin-loading">Loading moderation queue...</Card> : queue && <div className="admin-queue-grid"><Card className="admin-queue"><div className="admin-queue__title"><h2>Alumni verification</h2><Badge tone="amber">{queue.alumni.length} pending</Badge></div>{queue.alumni.length ? queue.alumni.map((member) => <div className="review-row" key={member.id}><Avatar name={member.name} size="medium" /><div className="review-row__content"><strong>{member.name}</strong><small>{member.email}</small><small>{[member.department, member.graduationYear && `Class of ${member.graduationYear}`].filter(Boolean).join(' · ') || 'Profile details incomplete'}</small></div><Button size="small" onClick={() => verify(member.id, true)}><Check size={14} /> Verify</Button></div>) : <p className="admin-empty">No alumni accounts are waiting for verification.</p>}</Card>
      <Card className="admin-queue"><div className="admin-queue__title"><h2>Student publishing requests</h2><Badge tone="blue">{queue.permissions.length} pending</Badge></div>{queue.permissions.length ? queue.permissions.map((request) => <div className="review-row review-row--stack" key={request.id}><div className="review-row__content"><strong>{request.student.name}</strong><small>{request.student.email}</small><p>{request.reason || 'No reason provided.'}</p></div><div className="review-actions"><Button size="small" onClick={() => permission(request.id, 'APPROVED')}><Check size={14} /> Approve</Button><Button size="small" variant="secondary" onClick={() => permission(request.id, 'REJECTED')}><X size={14} /> Reject</Button></div></div>) : <p className="admin-empty">No student posting requests are waiting.</p>}</Card>
      <Card className="admin-queue admin-queue--wide"><div className="admin-queue__title"><h2>Content reports</h2><Badge tone="amber">{queue.reports.length} open</Badge></div>{queue.reports.length ? queue.reports.map((item) => <div className="review-row review-row--stack" key={item.id}><div className="review-row__content"><strong>Reported by {item.author.name}</strong><small>{item.reason}</small>{item.post && <p className="reported-content">{item.post.body}</p>}</div><div className="review-actions"><Button size="small" variant="secondary" onClick={() => report(item.id, 'DISMISSED')}>Dismiss</Button><Button size="small" onClick={() => report(item.id, 'RESOLVED')}>Hide post</Button></div></div>) : <p className="admin-empty">There are no open content reports.</p>}</Card></div>}</main>
}

export default AdminPage
