import { brandName } from '../brand.js'
import { ArrowUpRight, BriefcaseBusiness, CalendarDays, GraduationCap, MapPin, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Avatar from '../components/ui/Avatar.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Input from '../components/ui/Input.jsx'
import Skeleton from '../components/ui/Skeleton.jsx'
import api from '../services/api.js'

const config = {
  alumni: { title: 'Alumni directory', eyebrow: 'Find your people', description: 'Discover verified graduates by class, field and the work they do.', icon: GraduationCap },
  events: { title: 'Events and gatherings', eyebrow: 'Make time to reconnect', description: 'Explore workshops, webinars and college gatherings shared by the community.', icon: CalendarDays },
  jobs: { title: 'Career opportunities', eyebrow: 'Pass an opportunity forward', description: 'Find jobs and internships shared by alumni and college staff.', icon: BriefcaseBusiness },
}

function AlumniItem({ item }) {
  return <Card className="directory-person"><Avatar name={item.name} src={item.profileImageUrl} size="large" /><div className="directory-person__content"><div className="directory-person__title"><h2>{item.name}</h2><Badge tone="blue">Verified alumni</Badge></div><p>{item.headline || [item.jobTitle, item.company].filter(Boolean).join(' at ') || `${brandName} member`}</p><small>{[item.department, item.graduationYear && `Class of ${item.graduationYear}`, item.location].filter(Boolean).join(' · ') || 'College alumni'}</small><Link className="text-link" to={`/profile/${item.id}`}>View profile <ArrowUpRight size={14} /></Link></div></Card>
}

function EventItem({ item }) {
  const date = new Date(item.startsAt)
  return <Card className="listing-card"><div className="listing-card__date"><strong>{date.toLocaleDateString(undefined, { day: '2-digit' })}</strong><small>{date.toLocaleDateString(undefined, { month: 'short' })}</small></div><div className="listing-card__main"><div className="listing-card__top"><h2>{item.title}</h2><Badge tone="blue">Event</Badge></div><p>{item.description}</p><small><CalendarDays size={13} /> {date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} <MapPin size={13} /> {item.location || 'Online'}</small></div>{item.registrationUrl && <a className="button button--outline button--small" href={item.registrationUrl} target="_blank" rel="noreferrer">Details <ArrowUpRight size={14} /></a>}</Card>
}

function JobItem({ item }) {
  return <Card className="listing-card"><div className="listing-card__date listing-card__date--job"><BriefcaseBusiness size={19} /></div><div className="listing-card__main"><div className="listing-card__top"><h2>{item.title}</h2><Badge tone={item.isInternship ? 'amber' : 'green'}>{item.isInternship ? 'Internship' : 'Job'}</Badge></div><p className="listing-company">{item.company}</p><p>{item.description}</p><small>{item.location && <><MapPin size={13} /> {item.location}</>}{item.employmentType && <span className="listing-type">{item.employmentType}</span>}</small></div>{item.applicationUrl && <a className="button button--outline button--small" href={item.applicationUrl} target="_blank" rel="noreferrer">Apply <ArrowUpRight size={14} /></a>}</Card>
}

function DirectoryPage({ kind }) {
  const page = config[kind] ?? config.alumni
  const Icon = page.icon
  const [search, setSearch] = useState('')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [pageNumber, setPageNumber] = useState(1)
  const [pages, setPages] = useState(1)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      setLoading(true)
      setError(false)
      const endpoint = kind === 'alumni' ? '/public/alumni' : kind === 'events' ? '/public/events' : '/public/jobs'
      api.get(endpoint, { params: { page: pageNumber, limit: 12, ...(search.trim() ? { search: search.trim() } : {}) } })
        .then(({ data }) => { if (active) { setItems(data.data ?? []); setPages(data.pagination?.pages ?? 1) } })
        .catch(() => { if (active) { setError(true); setItems([]) } })
        .finally(() => { if (active) setLoading(false) })
    }, search ? 280 : 0)
    return () => { active = false; clearTimeout(timer) }
  }, [kind, search, pageNumber, retry])

  function handlePage(next) { setPageNumber(next); window.scrollTo({ top: 0, behavior: 'smooth' }) }

  return <main className="directory-page container page-enter"><div className="directory-hero"><p className="section-heading__eyebrow">{page.eyebrow}</p><h1>{page.title}</h1><p>{page.description}</p>{(kind === 'alumni' || kind === 'jobs') && <div className="directory-search"><Search size={17} /><Input aria-label={`Search ${page.title.toLowerCase()}`} value={search} onChange={(event) => { setSearch(event.target.value); setPageNumber(1) }} placeholder={kind === 'alumni' ? 'Search by name, role, company or location' : 'Search by role, company or location'} /></div>}</div>
    {loading ? <div className="directory-list">{Array.from({ length: 4 }, (_, index) => <Card className="directory-skeleton" key={index}><Skeleton width={60} height={60} /><div><Skeleton width="45%" /><Skeleton width="85%" /><Skeleton width="65%" /></div></Card>)}</div> : error ? <Card><EmptyState icon={Icon} title="We could not load this page" description="Please try again in a moment." action={<Button variant="secondary" onClick={() => setRetry((value) => value + 1)}>Try again</Button>} /></Card> : items.length === 0 ? <Card><EmptyState icon={Icon} title={search ? 'No matches found' : `No ${kind === 'alumni' ? 'verified alumni' : kind === 'events' ? 'upcoming events' : 'open opportunities'} yet`} description={search ? 'Try another name or search term.' : 'As the network grows, community information will appear here.'} /></Card> : <><div className="directory-list">{items.map((item) => kind === 'alumni' ? <AlumniItem key={item.id} item={item} /> : kind === 'events' ? <EventItem key={item.id} item={item} /> : <JobItem key={item.id} item={item} />)}</div>{pages > 1 && <div className="pagination"><Button size="small" variant="secondary" disabled={pageNumber <= 1} onClick={() => handlePage(pageNumber - 1)}>Previous</Button><span>Page {pageNumber} of {pages}</span><Button size="small" variant="secondary" disabled={pageNumber >= pages} onClick={() => handlePage(pageNumber + 1)}>Next</Button></div>}</>}
  </main>
}

export default DirectoryPage
