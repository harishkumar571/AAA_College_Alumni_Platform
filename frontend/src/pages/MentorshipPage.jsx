import { ArrowUpRight, HeartHandshake, Search, UserRoundCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import Avatar from '../components/ui/Avatar.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Input from '../components/ui/Input.jsx'
import RoleBadge from '../components/ui/RoleBadge.jsx'
import { useAuth } from '../hooks/useAuth.js'
import api from '../services/api.js'

function MentorshipPage() {
  const { user } = useAuth()
  const [mentors, setMentors] = useState([])
  const [requests, setRequests] = useState([])
  const [search, setSearch] = useState('')
  const [requested, setRequested] = useState(new Set())
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    const delay = setTimeout(() => Promise.all([api.get('/network/mentors', { params: { search } }), api.get('/network/mentorships')]).then(([mentorResponse, requestResponse]) => {
      if (active) { setMentors(mentorResponse.data.data ?? []); setRequests(requestResponse.data.data ?? []) }
    }).catch(() => toast.error('Mentorship information could not be loaded.')).finally(() => { if (active) setLoading(false) }), search ? 250 : 0)
    return () => { active = false; clearTimeout(delay) }
  }, [search])

  async function requestMentor(mentor) {
    const message = window.prompt(`What would you like to learn from ${mentor.name}?`)
    if (!message) return
    try { await api.post(`/network/mentorships/${mentor.id}`, { message }); setRequested((current) => new Set(current).add(mentor.id)); toast.success('Mentorship request sent.') } catch (error) { toast.error(error.response?.data?.error || 'Request could not be sent.') }
  }

  async function respond(requestId, status) {
    try { await api.patch(`/network/mentorships/${requestId}/respond`, { status }); setRequests((current) => current.map((item) => item.id === requestId ? { ...item, status } : item)); toast.success(`Request ${status.toLowerCase()}.`) } catch (error) { toast.error(error.response?.data?.error || 'Could not update the request.') }
  }

  return <main className="directory-page container page-enter"><div className="directory-hero"><p className="section-heading__eyebrow">Learn from experience</p><h1>Mentorship</h1><p>Find an alum who can share perspective on the next step in your journey.</p><div className="directory-search"><Search size={17} /><Input aria-label="Search mentors" placeholder="Search by name, role or company" value={search} onChange={(event) => setSearch(event.target.value)} /></div></div><div className="mentorship-layout"><section><div className="module-heading"><h2>Alumni mentors</h2><span>{mentors.length} profiles</span></div>{loading ? <p className="module-empty">Loading mentors...</p> : mentors.length ? <div className="directory-list">{mentors.map((mentor) => <Card className="mentor-card" key={mentor.id}><Avatar name={mentor.name} src={mentor.profileImageUrl} size="large" /><div className="mentor-card__body"><h3>{mentor.name} <RoleBadge role={mentor.role || 'ALUMNI'} /></h3><p>{mentor.headline || [mentor.jobTitle, mentor.company].filter(Boolean).join(' at ') || 'Alumni member'}</p><small>{[mentor.department, mentor.graduationYear && `Class of ${mentor.graduationYear}`].filter(Boolean).join(' · ')}</small><Link className="text-link" to={`/profile/${mentor.id}`}>View profile <ArrowUpRight size={14} /></Link></div><Button size="small" variant="secondary" disabled={requested.has(mentor.id)} onClick={() => requestMentor(mentor)}><HeartHandshake size={14} /> {requested.has(mentor.id) ? 'Requested' : 'Ask to mentor'}</Button></Card>)}</div> : <Card><EmptyState icon={UserRoundCheck} title="No mentors found" description="Alumni members who choose to mentor will appear here." /></Card>}</section><aside className="mentorship-requests"><Card className="sidebar-module"><div className="module-heading"><h3>Your requests</h3><Badge>{requests.length}</Badge></div>{requests.length ? requests.map((request) => { const inbound = request.mentorId === user.id; const member = inbound ? request.mentee : request.mentor; return <div className="request-item" key={request.id}><Avatar name={member.name} src={member.profileImageUrl} size="small" /><div><div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}><strong>{member.name}</strong>{member.role && <RoleBadge role={member.role} />}</div><small>{inbound ? 'Asked to connect as a mentor' : `Request ${request.status.toLowerCase()}`}</small><p>{request.message}</p>{inbound && request.status === 'PENDING' && <div className="review-actions"><Button size="small" onClick={() => respond(request.id, 'ACCEPTED')}>Accept</Button><Button size="small" variant="secondary" onClick={() => respond(request.id, 'REJECTED')}>Decline</Button></div>}</div></div> }) : <p className="module-empty">Mentorship requests will appear here.</p>}</Card></aside></div></main>
}

export default MentorshipPage
