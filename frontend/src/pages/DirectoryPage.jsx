import { brandName } from '../brand.js'
import { ArrowUpRight, BriefcaseBusiness, CalendarDays, GraduationCap, MapPin, MessageCircle, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Link, useSearchParams } from 'react-router-dom'
import Avatar from '../components/ui/Avatar.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Input from '../components/ui/Input.jsx'
import RoleBadge from '../components/ui/RoleBadge.jsx'
import Skeleton from '../components/ui/Skeleton.jsx'
import { useAuth } from '../hooks/useAuth.js'
import api from '../services/api.js'

const config = {
  alumni: { title: 'Member & Alumni directory', eyebrow: 'Find your people', description: 'Discover graduates, faculty staff, and students across departments and careers.', icon: GraduationCap },
  events: { title: 'Events and gatherings', eyebrow: 'Make time to reconnect', description: 'Explore workshops, webinars and college gatherings shared by the community.', icon: CalendarDays },
  jobs: { title: 'Career opportunities', eyebrow: 'Pass an opportunity forward', description: 'Find jobs and internships shared by alumni and college staff.', icon: BriefcaseBusiness },
}

const MEMBER_TABS = [
  ['ALUMNI', 'Alumni'],
  ['ALL', 'All Members'],
  ['STAFF', 'Staff'],
  ['STUDENT', 'Students'],
]

const JOB_TABS = [
  ['all', 'All Opportunities'],
  ['job', 'Jobs'],
  ['internship', 'Internships'],
]

function AlumniItem({ item, currentUser }) {
  const showMessage = Boolean(currentUser && currentUser.id !== item.id)
  const memberRole = item.role || 'ALUMNI'
  return (
    <Card className="directory-person">
      <Avatar name={item.name} src={item.profileImageUrl} size="large" />
      <div className="directory-person__content">
        <div className="directory-person__title">
          <h2>{item.name}</h2>
          <RoleBadge role={memberRole} />
        </div>
        <p>{item.headline || [item.jobTitle, item.company].filter(Boolean).join(' at ') || `${brandName} member`}</p>
        <small>{[item.department, item.graduationYear && `Class of ${item.graduationYear}`, item.location].filter(Boolean).join(' · ') || 'College community member'}</small>
        <div className="directory-person__actions">
          <Link className="text-link" to={`/profile/${item.id}`}>View profile <ArrowUpRight size={14} /></Link>
          {showMessage && (
            <Link className="button button--secondary button--small" to={`/messages?userId=${item.id}`}>
              <MessageCircle size={14} /> Message
            </Link>
          )}
        </div>
      </div>
    </Card>
  )
}

function EventItem({ item, currentUser, registeredIds, onRegister }) {
  const date = new Date(item.startsAt)
  const isRegistered = registeredIds.has(item.id)
  return (
    <Card className="listing-card">
      <div className="listing-card__date">
        <strong>{date.toLocaleDateString(undefined, { day: '2-digit' })}</strong>
        <small>{date.toLocaleDateString(undefined, { month: 'short' })}</small>
      </div>
      <div className="listing-card__main">
        <div className="listing-card__top">
          <h2>{item.title}</h2>
          <Badge tone="blue">Event</Badge>
        </div>
        <p>{item.description}</p>
        <small>
          <CalendarDays size={13} /> {date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
          <MapPin size={13} /> {item.location || 'Online'}
          {item.creator?.name && (
            <span className="listing-type" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              Shared by {item.creator.name} <RoleBadge role={item.creator.role} />
            </span>
          )}
        </small>
      </div>
      <div className="listing-card__actions">
        {currentUser && (
          <Button
            size="small"
            variant={isRegistered ? 'secondary' : 'primary'}
            disabled={isRegistered}
            onClick={() => onRegister(item.id)}
          >
            {isRegistered ? 'Registered' : 'RSVP'}
          </Button>
        )}
        {item.registrationUrl && (
          <a className="button button--outline button--small" href={item.registrationUrl} target="_blank" rel="noreferrer">
            Details <ArrowUpRight size={14} />
          </a>
        )}
      </div>
    </Card>
  )
}

function JobItem({ item }) {
  return (
    <Card className="listing-card">
      <div className="listing-card__date listing-card__date--job">
        <BriefcaseBusiness size={19} />
      </div>
      <div className="listing-card__main">
        <div className="listing-card__top">
          <h2>{item.title}</h2>
          <Badge tone={item.isInternship ? 'amber' : 'green'}>{item.isInternship ? 'Internship' : 'Job'}</Badge>
        </div>
        <p className="listing-company">{item.company}</p>
        <p>{item.description}</p>
        <small>
          {item.location && <><MapPin size={13} /> {item.location}</>}
          {item.employmentType && <span className="listing-type">{item.employmentType}</span>}
          {item.creator?.name && (
            <span className="listing-type" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              Shared by {item.creator.name} <RoleBadge role={item.creator.role} />
            </span>
          )}
        </small>
      </div>
      {item.applicationUrl && (
        <a className="button button--outline button--small" href={item.applicationUrl} target="_blank" rel="noreferrer">
          Apply <ArrowUpRight size={14} />
        </a>
      )}
    </Card>
  )
}

function LegacyNoticeItem({ post }) {
  return (
    <Card className="listing-card">
      <div className="listing-card__date listing-card__date--job">
        {post.category === 'EVENT' ? <CalendarDays size={19} /> : <BriefcaseBusiness size={19} />}
      </div>
      <div className="listing-card__main">
        <div className="listing-card__top">
          <h2>{post.title || `Community ${post.category.toLowerCase()} update`}</h2>
          <Badge tone="neutral">{post.category}</Badge>
        </div>
        <p>{post.body}</p>
        <small style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
          <span>Shared in community feed by {post.author?.name || 'Member'}</span>
          {post.author?.role && <RoleBadge role={post.author.role} />}
          <span>on {new Date(post.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span>
        </small>
      </div>
    </Card>
  )
}

function DirectoryPageInner({ kind, initialSearch }) {
  const { user: currentUser } = useAuth()
  const page = config[kind] ?? config.alumni
  const Icon = page.icon
  const [search, setSearch] = useState(initialSearch)
  const [memberRole, setMemberRole] = useState('ALUMNI')
  const [jobType, setJobType] = useState('all')
  const [items, setItems] = useState([])
  const [communityNotices, setCommunityNotices] = useState([])
  const [registeredIds, setRegisteredIds] = useState(() => new Set())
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
      const useMemberEndpoint = kind === 'alumni' && Boolean(currentUser) && memberRole !== 'ALUMNI'
      const endpoint = useMemberEndpoint
        ? '/network/members'
        : kind === 'alumni'
          ? '/public/alumni'
          : kind === 'events'
            ? '/public/events'
            : '/public/jobs'
      api.get(endpoint, {
        params: {
          page: pageNumber,
          limit: 12,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(useMemberEndpoint && memberRole !== 'ALL' ? { role: memberRole } : {}),
          ...(kind === 'jobs' ? { type: jobType } : {}),
        },
      })
        .then(({ data }) => {
          if (!active) return
          setItems(data.data ?? [])
          setCommunityNotices(data.communityNotices ?? [])
          setPages(data.pagination?.pages ?? 1)
        })
        .catch(() => {
          if (active) {
            setError(true)
            setItems([])
            setCommunityNotices([])
          }
        })
        .finally(() => { if (active) setLoading(false) })
    }, search ? 280 : 0)
    return () => { active = false; clearTimeout(timer) }
  }, [kind, search, memberRole, jobType, pageNumber, retry, currentUser])

  async function handleEventRsvp(eventId) {
    try {
      await api.get('/auth/csrf')
      await api.post(`/events/${eventId}/registrations`)
      setRegisteredIds((current) => new Set(current).add(eventId))
      toast.success('Event registration confirmed.')
    } catch (rsvpError) {
      toast.error(rsvpError.response?.data?.error || 'Could not register for this event.')
    }
  }

  function handlePage(next) {
    setPageNumber(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const hasContent = items.length > 0 || communityNotices.length > 0

  return (
    <main className="directory-page container page-enter">
      <div className="directory-hero">
        <p className="section-heading__eyebrow">{page.eyebrow}</p>
        <h1>{page.title}</h1>
        <p>{page.description}</p>

        {kind === 'alumni' && currentUser && (
          <div className="feed-filter" role="tablist" aria-label="Filter directory members" style={{ marginTop: '16px' }}>
            {MEMBER_TABS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={memberRole === value}
                className={memberRole === value ? 'feed-filter__button feed-filter__button--active' : 'feed-filter__button'}
                onClick={() => {
                  setMemberRole(value)
                  setPageNumber(1)
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {kind === 'jobs' && (
          <div className="feed-filter" role="tablist" aria-label="Filter career opportunities" style={{ marginTop: '16px' }}>
            {JOB_TABS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={jobType === value}
                className={jobType === value ? 'feed-filter__button feed-filter__button--active' : 'feed-filter__button'}
                onClick={() => {
                  setJobType(value)
                  setPageNumber(1)
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {(kind === 'alumni' || kind === 'jobs') && (
          <div className="directory-search">
            <Search size={17} />
            <Input
              aria-label={`Search ${page.title.toLowerCase()}`}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPageNumber(1)
              }}
              placeholder={kind === 'alumni' ? 'Search by name, role, company or location' : 'Search by role, company or location'}
            />
          </div>
        )}
      </div>

      {loading ? (
        <div className="directory-list">
          {Array.from({ length: 4 }, (_, index) => (
            <Card className="directory-skeleton" key={index}>
              <Skeleton width={60} height={60} />
              <div>
                <Skeleton width="45%" />
                <Skeleton width="85%" />
                <Skeleton width="65%" />
              </div>
            </Card>
          ))}
        </div>
      ) : error ? (
        <Card>
          <EmptyState
            icon={Icon}
            title="We could not load this page"
            description="Please try again in a moment."
            action={<Button variant="secondary" onClick={() => setRetry((value) => value + 1)}>Try again</Button>}
          />
        </Card>
      ) : !hasContent ? (
        <Card>
          <EmptyState
            icon={Icon}
            title={search ? 'No matches found' : `No ${kind === 'alumni' ? 'verified alumni' : kind === 'events' ? 'upcoming events' : 'open opportunities'} yet`}
            description={search ? 'Try another name or search term.' : 'As the network grows, community information will appear here.'}
          />
        </Card>
      ) : (
        <>
          {items.length > 0 && (
            <div className="directory-list">
              {items.map((item) =>
                kind === 'alumni'
                  ? <AlumniItem key={item.id} item={item} currentUser={currentUser} />
                  : kind === 'events'
                    ? (
                      <EventItem
                        key={item.id}
                        item={item}
                        currentUser={currentUser}
                        registeredIds={registeredIds}
                        onRegister={handleEventRsvp}
                      />
                    )
                    : <JobItem key={item.id} item={item} />,
              )}
            </div>
          )}

          {communityNotices.length > 0 && (
            <section className="legacy-opportunities" aria-label="Shared in community feed">
              <h2 className="legacy-opportunities__heading">Shared in Community Feed</h2>
              <div className="directory-list">
                {communityNotices.map((post) => <LegacyNoticeItem key={post.id} post={post} />)}
              </div>
            </section>
          )}

          {pages > 1 && (
            <div className="pagination">
              <Button size="small" variant="secondary" disabled={pageNumber <= 1} onClick={() => handlePage(pageNumber - 1)}>Previous</Button>
              <span>Page {pageNumber} of {pages}</span>
              <Button size="small" variant="secondary" disabled={pageNumber >= pages} onClick={() => handlePage(pageNumber + 1)}>Next</Button>
            </div>
          )}
        </>
      )}
    </main>
  )
}

function DirectoryPage({ kind }) {
  const [searchParams] = useSearchParams()
  const initialSearch = searchParams.get('search') || ''
  return <DirectoryPageInner key={`${kind}:${initialSearch}`} kind={kind} initialSearch={initialSearch} />
}

export default DirectoryPage
