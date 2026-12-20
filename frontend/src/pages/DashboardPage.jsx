import { Bookmark, BriefcaseBusiness, CalendarDays, Check, CircleHelp, FileText, GraduationCap, HeartHandshake, Plus, Send, ShieldCheck, UsersRound } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import Avatar from '../components/ui/Avatar.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import PostCard from '../components/feed/PostCard.jsx'
import Skeleton from '../components/ui/Skeleton.jsx'
import { useAuth } from '../hooks/useAuth.js'
import api from '../services/api.js'

const categories = [['', 'For you'], ['NORMAL', 'Community'], ['JOB', 'Jobs'], ['INTERNSHIP', 'Internships'], ['EVENT', 'Events'], ['WEBINAR', 'Webinars']]

function DashboardPage() {
  const { user } = useAuth()
  const [posts, setPosts] = useState([])
  const [events, setEvents] = useState([])
  const [jobs, setJobs] = useState([])
  const [category, setCategory] = useState('')
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [posting, setPosting] = useState(false)
  const [body, setBody] = useState('')
  const [requestReason, setRequestReason] = useState('')
  const [requestSent, setRequestSent] = useState(false)
  const [connectionState, setConnectionState] = useState({ userId: null, count: null, error: false })
  const connectionsLoading = connectionState.userId !== user.id
  const connectionsError = !connectionsLoading && connectionState.error
  const connectionCount = connectionState.count

  const publisher = user.role === 'STAFF' || user.role === 'ADMIN' || (user.role === 'ALUMNI' && user.alumniVerified) || (user.role === 'STUDENT' && user.canPublish)
  const profileComplete = useMemo(() => [user.name, user.headline, user.department, user.graduationYear, user.location, user.profileImageUrl].filter(Boolean).length, [user])

  useEffect(() => {
    let active = true
    const params = { page, limit: 12, ...(category ? { category } : {}) }
    api.get('/posts', { params }).then(({ data }) => {
      if (!active) return
      const incoming = data.data ?? []
      setPosts((current) => page === 1 ? incoming : [...current, ...incoming])
      setHasMore(page < (data.pagination?.pages ?? 1))
    }).catch(() => { if (active) toast.error('Community posts could not be loaded.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [category, page])

  useEffect(() => {
    api.get('/public/events', { params: { limit: 3 } }).then(({ data }) => setEvents(data.data ?? [])).catch(() => setEvents([]))
    api.get('/public/jobs', { params: { limit: 3 } }).then(({ data }) => setJobs(data.data ?? [])).catch(() => setJobs([]))
  }, [])

  useEffect(() => {
    let active = true
    api.get('/network/connections')
      .then(({ data }) => {
        if (!active) return
        setConnectionState({
          userId: user.id,
          count: Array.isArray(data.data) ? data.data.length : 0,
          error: false,
        })
      })
      .catch(() => {
        if (!active) return
        setConnectionState({ userId: user.id, count: null, error: true })
      })
    return () => { active = false }
  }, [user.id])

  async function publish(event) {
    event.preventDefault()
    if (!body.trim()) return
    setPosting(true)
    try {
      const { data } = await api.post('/posts', { body: body.trim(), category: 'NORMAL' })
      setPosts((current) => [data.data, ...current])
      setBody('')
      toast.success('Your post is live.')
    } catch (error) { toast.error(error.response?.data?.error || 'Your post could not be published.') } finally { setPosting(false) }
  }

  async function requestPublishing(event) {
    event.preventDefault()
    try { await api.post('/posts/permissions', { reason: requestReason.trim() }); setRequestSent(true); setRequestReason(''); toast.success('Your request was sent to college staff.') } catch (error) { toast.error(error.response?.data?.error || 'Your request could not be sent.') }
  }

  const displayRole = user.role === 'ALUMNI' && !user.alumniVerified ? 'Alumni · verification pending' : user.role.toLowerCase()

  return <main className="dashboard-page container page-enter"><div className="dashboard-heading"><div><p className="section-heading__eyebrow">Your community</p><h1>Good to see you, {user.name.split(' ')[0]}.</h1><p>Here’s what’s happening across your college network.</p></div><Badge tone={user.role === 'ALUMNI' && !user.alumniVerified ? 'amber' : 'blue'}>{displayRole}</Badge></div>
    <div className="dashboard-grid">
      <aside className="dashboard-left"><Card className="profile-summary"><div className="profile-summary__cover" /><Avatar className="profile-summary__avatar" name={user.name} src={user.profileImageUrl} size="large" /><div className="profile-summary__body"><Link to={`/profile/${user.id}`}><h2>{user.name}</h2></Link><p>{user.headline || `${displayRole[0].toUpperCase()}${displayRole.slice(1)} · Northstar Alumni Network`}</p>{user.department && <small>{user.department}{user.graduationYear ? ` · Class of ${user.graduationYear}` : ''}</small>}<div className="profile-progress"><div><span>Profile strength</span><strong>{Math.round(profileComplete / 6 * 100)}%</strong></div><span className="progress-track"><i style={{ width: `${profileComplete / 6 * 100}%` }} /></span><Link to={`/profile/${user.id}`}>Complete your profile <span aria-hidden="true">→</span></Link></div></div><div className="profile-summary__footer"><Link to={`/profile/${user.id}`}><UsersRound size={15} /> View profile</Link>{connectionsLoading ? <span>Loading…</span> : connectionsError ? <span>Connections unavailable</span> : <span><strong>{connectionCount}</strong> {connectionCount === 1 ? 'connection' : 'connections'}</span>}</div></Card>
        <Card className="quick-links"><h3>Quick links</h3><Link to="/alumni"><UsersRound size={16} /> Alumni directory</Link><Link to="/events"><CalendarDays size={16} /> Events</Link><Link to="/jobs"><BriefcaseBusiness size={16} /> Career opportunities</Link><Link to="/saved"><Bookmark size={16} /> Saved posts</Link><Link to="/mentorship"><HeartHandshake size={16} /> Mentorship</Link><Link to="/messages"><Send size={16} /> Messages</Link>{['STAFF', 'ADMIN'].includes(user.role) && <Link to="/admin"><ShieldCheck size={16} /> Admin dashboard</Link>}</Card>
      </aside>

      <section className="feed-column" aria-label="Community feed"><Card className="composer-card"><div className="composer-top"><Avatar name={user.name} src={user.profileImageUrl} size="medium" /><div><strong>Share with your community</strong><small>{publisher ? 'A thoughtful update can go a long way.' : user.role === 'ALUMNI' ? 'Your profile is awaiting college verification.' : 'Students need staff approval before publishing.'}</small></div></div>{publisher ? <form onSubmit={publish}><label className="sr-only" htmlFor="post-composer">Write a post</label><textarea id="post-composer" placeholder="What would you like your college community to know?" maxLength={5000} value={body} onChange={(event) => setBody(event.target.value)} /><div className="composer-footer"><span>{body.length}/5000</span><Button type="submit" size="small" disabled={posting || !body.trim()}>{posting ? 'Publishing…' : <><Plus size={15} /> Share post</>}</Button></div></form> : user.role === 'STUDENT' ? requestSent ? <div className="request-success"><Check size={17} /> Your request is with college staff.</div> : <form className="permission-form" onSubmit={requestPublishing}><label htmlFor="permission-reason">Ask staff for posting access</label><textarea id="permission-reason" value={requestReason} onChange={(event) => setRequestReason(event.target.value)} placeholder="Tell staff how you plan to contribute…" minLength={10} maxLength={2000} required /><Button type="submit" size="small" disabled={requestReason.trim().length < 10}>Request permission</Button></form> : <div className="request-success"><CircleHelp size={17} /> College staff will verify your alumni status.</div>}</Card>
        <div className="feed-filter" aria-label="Filter community posts">{categories.map(([value, label]) => <button className={category === value ? 'feed-filter__button feed-filter__button--active' : 'feed-filter__button'} key={label} type="button" onClick={() => { setLoading(true); setCategory(value); setPage(1); setPosts([]) }}>{label}</button>)}</div>
        {loading && page === 1 && <div className="feed-skeletons"><Card><Skeleton height={40} /><Skeleton height={95} /><Skeleton height={30} /></Card><Card><Skeleton height={40} /><Skeleton height={125} /></Card></div>}
        {!loading && posts.length === 0 && <Card><EmptyState icon={FileText} title="Your feed is ready" description="There are no posts in this view yet. Share something useful with the community or check back soon." /></Card>}
        <div className="post-list">{posts.map((post) => <PostCard key={post.id} post={post} currentUser={user} onChange={(action) => { if (action === 'deleted') setPosts((current) => current.filter((item) => item.id !== post.id)) }} />)}</div>
        {hasMore && <Button className="load-more" variant="secondary" onClick={() => { setLoading(true); setPage((current) => current + 1) }} disabled={loading}>{loading ? 'Loading…' : 'Load more posts'}</Button>}
      </section>

      <aside className="dashboard-right"><Card className="sidebar-module"><div className="module-heading"><h3>Upcoming events</h3><Link to="/events">See all</Link></div>{events.length ? events.map((event) => <Link className="mini-listing" to="/events" key={event.id}><span className="mini-date"><strong>{new Date(event.startsAt).toLocaleDateString(undefined, { day: '2-digit' })}</strong><small>{new Date(event.startsAt).toLocaleDateString(undefined, { month: 'short' })}</small></span><span><strong>{event.title}</strong><small>{event.location || 'Online'} · {new Date(event.startsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></span></Link>) : <p className="module-empty">Upcoming community events will show here.</p>}</Card>
        <Card className="sidebar-module"><div className="module-heading"><h3>Career opportunities</h3><Link to="/jobs">See all</Link></div>{jobs.length ? jobs.map((job) => <Link className="mini-job" to="/jobs" key={job.id}><span className="mini-job__icon"><BriefcaseBusiness size={15} /></span><span><strong>{job.title}</strong><small>{job.company}{job.location ? ` · ${job.location}` : ''}</small></span></Link>) : <p className="module-empty">New jobs and internships from the network will show here.</p>}</Card>
        <Card className="community-prompt"><span className="community-prompt__icon"><GraduationCap size={18} /></span><p><strong>Small connections matter.</strong><br />Your next conversation could open a new door.</p><Link to="/alumni">Explore alumni <span aria-hidden="true">→</span></Link></Card>
        <div className="dashboard-meta"><Link to="/about">About</Link><a href="mailto:alumni@college.edu">Contact</a><span>© {new Date().getFullYear()} Northstar Alumni</span></div>
      </aside>
    </div>
  </main>
}

export default DashboardPage
