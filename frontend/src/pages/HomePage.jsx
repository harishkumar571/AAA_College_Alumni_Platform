import { ArrowRight, ArrowUpRight, BriefcaseBusiness, CalendarDays, UsersRound } from 'lucide-react'
import { memo, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import CollegeBrand from '../components/navigation/CollegeBrand.jsx'
import Button from '../components/ui/Button.jsx'
import Skeleton from '../components/ui/Skeleton.jsx'
import { useAuth } from '../hooks/useAuth.js'
import useReveal from '../hooks/useReveal.js'
import api from '../services/api.js'

const pathways = [
  [UsersRound, 'Alumni connections', 'Find graduates by name, company, or location.', '/alumni'],
  [BriefcaseBusiness, 'Jobs and internships', 'Explore openings shared by the college community.', '/jobs'],
  [CalendarDays, 'Events and reunions', 'See what’s coming up and reconnect with classmates.', '/events'],
]

const audiences = [
  ['Students', 'Find an alum working in a field you’re curious about. Ask for guidance and explore internships as you prepare for work.'],
  ['Alumni', 'Catch up with former classmates, share a career opportunity, or make time for a student seeking advice.'],
  ['Faculty', 'Stay in touch with graduates and bring the professional experience of former students back into the college community.'],
]

function usePublicData(endpoint, refreshKey = '') {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const isStats = endpoint === 'stats'
    api.get(`/public/${endpoint}`, {
      params: isStats ? { _t: Date.now() } : { limit: 3, _t: Date.now() },
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
      signal: controller.signal,
    }).then(({ data }) => {
      if (active) setState({ status: 'ready', data: data.data })
    }).catch(() => {
      if (active && !controller.signal.aborted) setState({ status: 'error' })
    })
    return () => {
      active = false
      controller.abort()
    }
  }, [endpoint, attempt, refreshKey])
  function retry() {
    setState({ status: 'loading' })
    setAttempt((previous) => previous + 1)
  }
  return { ...state, retry }
}

function DataFeedback({ state, subject }) {
  if (state.status === 'loading') {
    return <div role="status"><span className="sr-only">Loading {subject}</span><Skeleton /></div>
  }
  return <p role="status">Couldn’t load {subject}. <button className="text-link" onClick={state.retry}>Try again</button></p>
}

const STAT_ITEMS = [
  ['alumni', 'Alumni members'],
  ['opportunities', 'Open opportunities'],
  ['upcomingEvents', 'Upcoming events'],
]
const MAX_REEL_STEPS = 16

function buildStatStops(target) {
  if (target <= 0) return [0]
  const steps = Math.min(MAX_REEL_STEPS, target)
  const stops = [0]
  for (let i = 1; i < steps; i += 1) {
    const val = Math.round((target * i) / steps)
    if (val > stops[stops.length - 1] && val < target) {
      stops.push(val)
    }
  }
  stops.push(target)
  return stops
}

const CommunityStats = memo(function CommunityStats({ authKey = 'guest' }) {
  const stats = usePublicData('stats', authKey)
  const isReady = stats.status === 'ready'
  const counts = {
    alumni: isReady ? Math.max(0, Math.trunc(Number(stats.data?.alumni) || 0)) : 0,
    opportunities: isReady ? Math.max(0, Math.trunc(Number(stats.data?.opportunities) || 0)) : 0,
    upcomingEvents: isReady ? Math.max(0, Math.trunc(Number(stats.data?.upcomingEvents) || 0)) : 0,
  }

  return (
    <section className="network-stats" aria-label="Community statistics">
      <div className="container">
        <h2>Community at a glance</h2>
        {isReady ? (
          <dl>
            {STAT_ITEMS.map(([key, label]) => {
              const target = counts[key]
              const formatted = target.toLocaleString()
              if (target === 0) {
                return (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{formatted}</dd>
                  </div>
                )
              }
              const stops = buildStatStops(target)
              const endOffset = `${-((stops.length - 1) / stops.length) * 100}%`
              const durationMs = `${Math.min(720, Math.max(480, stops.length * 72))}ms`
              return (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd aria-label={formatted}>
                    <span className="stat-reel" aria-hidden="true">
                      <span
                        key={`${key}-${target}`}
                        className="stat-reel__track"
                        style={{ '--stat-end': endOffset, '--stat-duration': durationMs }}
                      >
                        {stops.map((val) => (
                          <span key={val} className="stat-reel__item">
                            {val.toLocaleString()}
                          </span>
                        ))}
                      </span>
                    </span>
                  </dd>
                </div>
              )
            })}
          </dl>
        ) : (
          <DataFeedback state={stats} subject="community totals" />
        )}
      </div>
    </section>
  )
})

function Listings({ kind, title }) {
  const state = usePublicData(kind)
  const jobs = kind === 'jobs'
  const Icon = jobs ? BriefcaseBusiness : CalendarDays
  return (
    <section className="bulletin reveal">
      <Icon aria-hidden="true" size={23} />
      <h2>{title}</h2>
      {state.status !== 'ready' ? <DataFeedback state={state} subject={title.toLowerCase()} /> :
        state.data.length ? <ul>{state.data.map((item) => <li key={item.id}>
          <h3>{item.title}</h3>
          <p>{[
            jobs
              ? item.company
              : item.startsAt
                ? new Date(item.startsAt).toLocaleDateString(undefined, { dateStyle: 'medium' })
                : 'Community event',
            item.location,
          ].filter(Boolean).join(' · ')}</p>
        </li>)}</ul> : <p>{jobs ? 'There are no open jobs or internships at the moment.' : 'There are no upcoming events listed yet.'}</p>}
      <Link className="editorial-link" to={`/${kind}`}>View all {kind} <ArrowRight size={16} /></Link>
    </section>
  )
}

export default function HomePage() {
  const { user } = useAuth()
  const root = useReveal()
  const action = <Button as={Link} to={user ? '/dashboard' : '/join'}>{user ? 'Go to Community' : 'Join the Network'} <ArrowRight size={17} /></Button>
  return (
    <>
      <main className="alumni-home" ref={root}>
        <section className="editorial-hero">
          <div className="editorial-hero__inner container">
            <p className="institution-label">The AAACET Alumni Network</p>
            <h1>Your college journey continues <em>beyond graduation.</em></h1>
            <p className="hero-statement">One college. A lifetime of connections.</p>
            <p className="hero-intro">Reconnect with alumni, discover career opportunities, and build your professional future with the AAACET community.</p>
            <div className="hero-links">{action}<Button as={Link} to="/alumni" variant="secondary">Explore Alumni</Button></div>
          </div>
        </section>
        <CommunityStats authKey={user?.id || 'guest'} />
        <section className="home-section container reveal">
          <h2>Explore the network</h2>
          <div className="pathways">{pathways.map(([Icon, title, detail, to]) =>
            <Link to={to} key={to}><Icon size={24} /><h3>{title}</h3><p>{detail}</p><ArrowUpRight className="pathway-arrow" size={18} /></Link>
          )}</div>
        </section>
        <section className="audiences">
          <div className="home-section container reveal">
            <h2>A community for every chapter</h2>
            <div>{audiences.map(([title, detail]) => <article key={title}><h3>{title}</h3><p>{detail}</p></article>)}</div>
          </div>
        </section>
        <div className="home-section container bulletins">
          <Listings kind="jobs" title="Career opportunities" />
          <Listings kind="events" title="Upcoming events" />
        </div>
        <section className="community-cta">
          <div className="container"><div><h2>Stay connected to AAACET.</h2><p>Your next conversation starts with the college community.</p></div>{action}</div>
        </section>
      </main>
      <footer className="college-footer container">
        <div><CollegeBrand /><p>Aspire. Attain. Achieve.</p></div>
        <nav aria-label="Footer"><Link to="/about">About the network</Link><Link to="/alumni">Alumni directory</Link><a href="https://aaaenggcoll.ac.in/">College website <ArrowUpRight size={14} /></a></nav>
      </footer>
    </>
  )
}
