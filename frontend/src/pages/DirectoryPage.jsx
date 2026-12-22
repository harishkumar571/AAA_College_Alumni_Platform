import { brandName } from '../brand.js'
import { ArrowUpRight, BriefcaseBusiness, CalendarDays, Check, Clock, GraduationCap, MapPin, MessageCircle, Search, SlidersHorizontal, UserMinus } from 'lucide-react'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Link, useSearchParams } from 'react-router-dom'
import FilterPanel, { ActiveFilterChips } from '../components/feed/FilterPanel.jsx'
import PostCard from '../components/feed/PostCard.jsx'
import Avatar from '../components/ui/Avatar.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Input from '../components/ui/Input.jsx'
import Modal from '../components/ui/Modal.jsx'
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
  ['CONNECTIONS', 'Connections'],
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
  const roleSummary = [item.jobTitle, item.company].filter(Boolean).join(' at ')
  const skills = Array.isArray(item.skills) ? item.skills.filter(Boolean) : []
  return (
    <Card className="directory-person">
      <Avatar name={item.name} src={item.profileImageUrl} size="large" />
      <div className="directory-person__content">
        <div className="directory-person__title">
          <h2>{item.name}</h2>
          <RoleBadge role={memberRole} />
          {item.workingField && <Badge tone="blue">{item.workingField}</Badge>}
        </div>
        <p>{item.headline || roleSummary || `${brandName} member`}</p>
        <small>
          {[
            item.department,
            roleSummary && item.headline ? roleSummary : null,
            item.graduationYear && `Class of ${item.graduationYear}`,
            item.location,
          ]
            .filter(Boolean)
            .join(' · ') || 'College community member'}
        </small>
        {skills.length > 0 && (
          <div className="profile-skills-list" style={{ marginTop: '8px' }}>
            {skills.slice(0, 5).map((skill) => (
              <span key={skill} className="profile-skill-chip">{skill}</span>
            ))}
          </div>
        )}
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

function DirectoryPageInner({ kind, initialSearch, initialTab }) {
  const { user: currentUser } = useAuth()
  const page = config[kind] ?? config.alumni
  const Icon = page.icon
  const [search, setSearch] = useState(initialSearch)
  const [memberRole, setMemberRole] = useState(initialTab === 'connections' && currentUser ? 'CONNECTIONS' : 'ALUMNI')
  const [jobType, setJobType] = useState('all')
  const [filterDepartments, setFilterDepartments] = useState([])
  const [filterWorkingFields, setFilterWorkingFields] = useState([])
  const [filterOpen, setFilterOpen] = useState(false)
  const [items, setItems] = useState([])
  const [matchingPosts, setMatchingPosts] = useState([])
  const [pendingInbound, setPendingInbound] = useState([])
  const [pendingOutbound, setPendingOutbound] = useState([])
  const [removeTarget, setRemoveTarget] = useState(null)
  const [removingConn, setRemovingConn] = useState(false)
  const [registeredIds, setRegisteredIds] = useState(() => new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [pageNumber, setPageNumber] = useState(1)
  const [pages, setPages] = useState(1)
  const [retry, setRetry] = useState(0)

  const departmentsParam = filterDepartments.join(',')
  const workingFieldsParam = filterWorkingFields.join(',')
  const activeFilterCount = filterDepartments.length + filterWorkingFields.length

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      setLoading(true)
      setError(false)

      if (kind === 'alumni' && currentUser && memberRole === 'CONNECTIONS') {
        Promise.all([
          api.get('/network/connections', { params: { status: 'ACCEPTED' } }),
          api.get('/network/connections', { params: { status: 'PENDING', direction: 'incoming' } }),
          api.get('/network/connections', { params: { status: 'PENDING', direction: 'outgoing' } }),
        ])
          .then(([acceptedRes, inboundRes, outboundRes]) => {
            if (!active) return
            const needle = search.trim().toLowerCase()
            const filterBySearch = (row) => {
              const p = row.peer || {}
              if (filterDepartments.length > 0 && !filterDepartments.some((d) => p.department?.toLowerCase() === d.toLowerCase())) {
                return false
              }
              if (filterWorkingFields.length > 0 && !filterWorkingFields.some((f) => p.workingField?.toLowerCase() === f.toLowerCase())) {
                return false
              }
              if (!needle) return true
              const skillsText = Array.isArray(p.skills) ? p.skills.join(' ') : ''
              return [p.name, p.headline, p.department, p.workingField, p.jobTitle, p.company, p.location, skillsText].some((val) =>
                val?.toLowerCase().includes(needle),
              )
            }
            setItems((acceptedRes.data?.data ?? []).filter(filterBySearch))
            setPendingInbound((inboundRes.data?.data ?? []).filter(filterBySearch))
            setPendingOutbound((outboundRes.data?.data ?? []).filter(filterBySearch))
            setMatchingPosts([])
            setPages(1)
          })
          .catch(() => {
            if (active) {
              setError(true)
              setItems([])
              setMatchingPosts([])
              setPendingInbound([])
              setPendingOutbound([])
            }
          })
          .finally(() => { if (active) setLoading(false) })
        return
      }

      const useMemberEndpoint = kind === 'alumni' && Boolean(currentUser) && memberRole !== 'ALUMNI'
      const endpoint = useMemberEndpoint
        ? '/network/members'
        : kind === 'alumni'
          ? '/public/alumni'
          : kind === 'events'
            ? '/public/events'
            : '/public/jobs'
      const shouldFetchGlobalPosts =
        kind === 'alumni' &&
        Boolean(currentUser) &&
        memberRole !== 'CONNECTIONS' &&
        (Boolean(search.trim()) || Boolean(departmentsParam) || Boolean(workingFieldsParam))

  const requests = [
        api.get(endpoint, {
          params: {
            page: pageNumber,
            limit: 12,
            ...(search.trim() ? { search: search.trim() } : {}),
            ...(useMemberEndpoint && memberRole !== 'ALL' ? { role: memberRole } : {}),
            ...(kind === 'alumni' && departmentsParam ? { departments: departmentsParam } : {}),
            ...(kind === 'alumni' && workingFieldsParam ? { workingFields: workingFieldsParam } : {}),
            ...(kind === 'jobs' ? { type: jobType } : {}),
            ...(kind === 'jobs' || kind === 'events' ? { _t: Date.now() } : {}),
          },
          headers: kind === 'jobs' || kind === 'events'
            ? { 'Cache-Control': 'no-cache', Pragma: 'no-cache' }
            : undefined,
        }),
      ]

      if (shouldFetchGlobalPosts) {
        requests.push(
          api.get('/network/global-search', {
            params: {
              ...(search.trim() ? { search: search.trim() } : {}),
              ...(departmentsParam ? { departments: departmentsParam } : {}),
              ...(workingFieldsParam ? { workingFields: workingFieldsParam } : {}),
              limit: 6,
            },
          }).catch(() => ({ data: { data: { posts: [] } } })),
        )
      }

      Promise.all(requests)
        .then(([primaryRes, globalRes]) => {
          if (!active) return
          const { data } = primaryRes
          setItems(data.data ?? [])
          setMatchingPosts(globalRes?.data?.data?.posts ?? [])
          setPendingInbound([])
          setPendingOutbound([])
          setPages(data.pagination?.pages ?? 1)
        })
        .catch(() => {
          if (active) {
            setError(true)
            setItems([])
            setMatchingPosts([])
          }
        })
        .finally(() => { if (active) setLoading(false) })
    }, search ? 280 : 0)
    return () => { active = false; clearTimeout(timer) }
  }, [kind, search, memberRole, jobType, departmentsParam, workingFieldsParam, filterDepartments, filterWorkingFields, pageNumber, retry, currentUser])

  async function handleRespondRequest(requestId, status) {
    try {
      await api.get('/auth/csrf')
      await api.patch(`/network/connections/${requestId}/respond`, { status })
      const acceptedRow = pendingInbound.find((entry) => entry.id === requestId)
      setPendingInbound((curr) => curr.filter((entry) => entry.id !== requestId))
      if (status === 'ACCEPTED' && acceptedRow) {
        setItems((curr) => [acceptedRow, ...curr])
      }
      toast.success(status === 'ACCEPTED' ? 'Connection accepted.' : 'Request declined.')
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not update connection request.')
    }
  }

  async function handleCancelPending(peerId) {
    try {
      await api.get('/auth/csrf')
      await api.delete(`/network/connections/${peerId}/request`)
      setPendingOutbound((curr) => curr.filter((entry) => entry.peer?.id !== peerId))
      toast.success('Connection request withdrawn.')
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not withdraw request.')
    }
  }

  async function confirmRemoveFromList() {
    if (!removeTarget || removingConn) return
    setRemovingConn(true)
    try {
      await api.get('/auth/csrf')
      await api.delete(`/network/connections/${removeTarget.id}`)
      setItems((curr) => curr.filter((entry) => entry.peer?.id !== removeTarget.id))
      setRemoveTarget(null)
      toast.success('Connection removed.')
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not remove connection.')
    } finally {
      setRemovingConn(false)
    }
  }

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

  const isConnectionsTab = kind === 'alumni' && currentUser && memberRole === 'CONNECTIONS'
  const hasContent =
    items.length > 0 ||
    matchingPosts.length > 0 ||
    pendingInbound.length > 0 ||
    pendingOutbound.length > 0

  function applyFilters({ departments, workingFields }) {
    setFilterDepartments(departments)
    setFilterWorkingFields(workingFields)
    setPageNumber(1)
  }

  function clearFilters() {
    setFilterDepartments([])
    setFilterWorkingFields([])
    setPageNumber(1)
  }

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

        <div className="directory-search-row">
          <div className="directory-search">
            <Search size={17} />
            <Input
              aria-label={`Search ${page.title.toLowerCase()}`}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPageNumber(1)
              }}
              placeholder={
                kind === 'alumni'
                  ? 'Search name, dept, working field, job title, company or skills'
                  : kind === 'events'
                    ? 'Search events by title, description, location or organizer'
                    : 'Search by role, company, location or description'
              }
            />
          </div>
          {kind === 'alumni' && (
            <button
              type="button"
              className={`filter-btn${activeFilterCount > 0 ? ' filter-btn--active' : ''}`}
              onClick={() => setFilterOpen(true)}
              aria-label="Open department and working field filters"
            >
              <SlidersHorizontal size={16} />
              <span>Filter</span>
              {activeFilterCount > 0 && <span className="filter-btn__count">{activeFilterCount}</span>}
            </button>
          )}
        </div>

        {kind === 'alumni' && activeFilterCount > 0 && (
          <ActiveFilterChips
            departments={filterDepartments}
            workingFields={filterWorkingFields}
            onRemoveDepartment={(dept) => {
              setFilterDepartments((prev) => prev.filter((item) => item !== dept))
              setPageNumber(1)
            }}
            onRemoveWorkingField={(field) => {
              setFilterWorkingFields((prev) => prev.filter((item) => item !== field))
              setPageNumber(1)
            }}
            onClearAll={clearFilters}
          />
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
      ) : isConnectionsTab ? (
        <div className="directory-list">
          {pendingInbound.length > 0 && (
            <section className="connections-section" aria-label="Incoming connection requests">
              <h2 className="legacy-opportunities__heading">Incoming requests ({pendingInbound.length})</h2>
              <div className="directory-list">
                {pendingInbound.map((reqRow) => (
                  <Card className="directory-person" key={reqRow.id}>
                    <Avatar name={reqRow.peer.name} src={reqRow.peer.profileImageUrl} size="large" />
                    <div className="directory-person__content">
                      <div className="directory-person__title">
                        <h2>{reqRow.peer.name}</h2>
                        <RoleBadge role={reqRow.peer.role} />
                      </div>
                      <p>{reqRow.peer.headline || `${brandName} member`}</p>
                      <div className="directory-person__actions">
                        <Button size="small" onClick={() => handleRespondRequest(reqRow.id, 'ACCEPTED')}>
                          <Check size={14} /> Accept
                        </Button>
                        <Button size="small" variant="secondary" onClick={() => handleRespondRequest(reqRow.id, 'REJECTED')}>
                          Decline
                        </Button>
                        <Link className="text-link" to={`/profile/${reqRow.peer.id}`}>View profile <ArrowUpRight size={14} /></Link>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          )}

          {pendingOutbound.length > 0 && (
            <section className="connections-section" aria-label="Sent connection requests">
              <h2 className="legacy-opportunities__heading">Sent requests ({pendingOutbound.length})</h2>
              <div className="directory-list">
                {pendingOutbound.map((reqRow) => (
                  <Card className="directory-person" key={reqRow.id}>
                    <Avatar name={reqRow.peer.name} src={reqRow.peer.profileImageUrl} size="large" />
                    <div className="directory-person__content">
                      <div className="directory-person__title">
                        <h2>{reqRow.peer.name}</h2>
                        <RoleBadge role={reqRow.peer.role} />
                      </div>
                      <p>{reqRow.peer.headline || `${brandName} member`}</p>
                      <div className="directory-person__actions">
                        <Button
                          size="small"
                          variant="secondary"
                          title="Click to cancel connection request"
                          onClick={() => handleCancelPending(reqRow.peer.id)}
                        >
                          <Clock size={14} /> Requested
                        </Button>
                        <Link className="text-link" to={`/profile/${reqRow.peer.id}`}>View profile <ArrowUpRight size={14} /></Link>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          )}

          <section className="connections-section" aria-label="Accepted connections">
            <h2 className="legacy-opportunities__heading">Your connections ({items.length})</h2>
            {items.length > 0 ? (
              <div className="directory-list">
                {items.map((connRow) => {
                  const person = connRow.peer
                  return (
                    <Card className="directory-person" key={connRow.id}>
                      <Avatar name={person.name} src={person.profileImageUrl} size="large" />
                      <div className="directory-person__content">
                        <div className="directory-person__title">
                          <h2>{person.name}</h2>
                          <RoleBadge role={person.role} />
                        </div>
                        <p>{person.headline || `${brandName} member`}</p>
                        <small>{[person.department, person.graduationYear && `Class of ${person.graduationYear}`].filter(Boolean).join(' · ') || 'Connected member'}</small>
                        <div className="directory-person__actions">
                          <Link className="button button--secondary button--small" to={`/messages?userId=${person.id}`}>
                            <MessageCircle size={14} /> Message
                          </Link>
                          <Button size="small" variant="ghost" onClick={() => setRemoveTarget(person)}>
                            <UserMinus size={14} /> Remove connection
                          </Button>
                          <Link className="text-link" to={`/profile/${person.id}`}>View profile <ArrowUpRight size={14} /></Link>
                        </div>
                      </div>
                    </Card>
                  )
                })}
              </div>
            ) : (
              <Card>
                <EmptyState
                  icon={Icon}
                  title="No connections yet"
                  description="Visit member profiles and send connection requests to grow your network."
                />
              </Card>
            )}
          </section>

          <Modal
            open={Boolean(removeTarget)}
            onClose={() => !removingConn && setRemoveTarget(null)}
            title="Remove connection"
          >
            <div className="confirm-dialog">
              <p>
                Remove <strong>{removeTarget?.name}</strong> from your connections? Existing chat history will be preserved and either of you can reconnect later.
              </p>
              <div className="confirm-dialog__actions">
                <Button type="button" variant="secondary" disabled={removingConn} onClick={() => setRemoveTarget(null)}>
                  Cancel
                </Button>
                <Button type="button" variant="danger" disabled={removingConn} onClick={confirmRemoveFromList}>
                  {removingConn ? 'Removing…' : 'Remove connection'}
                </Button>
              </div>
            </div>
          </Modal>
        </div>
      ) : !hasContent ? (
        <Card>
          <EmptyState
            icon={Icon}
            title={search || activeFilterCount > 0 ? 'No matches found' : `No ${kind === 'alumni' ? 'verified alumni' : kind === 'events' ? 'upcoming events' : 'open opportunities'} yet`}
            description={
              search || activeFilterCount > 0
                ? 'Try clearing active filters or adjusting your search query.'
                : 'As the network grows, community information will appear here.'
            }
            action={
              (search || activeFilterCount > 0) ? (
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() => {
                    setSearch('')
                    clearFilters()
                  }}
                >
                  Clear search & filters
                </Button>
              ) : null
            }
          />
        </Card>
      ) : (
        <>
          {items.length > 0 && (
            kind === 'alumni' ? (
              <div className="directory-list">
                {items.map((item) => (
                  <AlumniItem key={item.id} item={item} currentUser={currentUser} />
                ))}
              </div>
            ) : (
              <div className="post-list">
                {items.map((item) => {
                  if (item.entryType === 'post' && item.post) {
                    return (
                      <PostCard
                        key={item.id}
                        post={item.post}
                        currentUser={currentUser}
                        onChange={(action, payload) => {
                          if (action === 'deleted') {
                            setItems((curr) => curr.filter((row) => row.id !== item.id))
                          } else if (action === 'updated' && payload) {
                            const staysOnPage = kind === 'events'
                              ? payload.category === 'EVENT'
                              : jobType === 'job'
                                ? payload.category === 'JOB'
                                : jobType === 'internship'
                                  ? payload.category === 'INTERNSHIP'
                                  : ['JOB', 'INTERNSHIP'].includes(payload.category)
                            setItems((curr) =>
                              staysOnPage
                                ? curr.map((row) => (row.id === item.id ? { ...row, post: payload } : row))
                                : curr.filter((row) => row.id !== item.id),
                            )
                          }
                        }}
                      />
                    )
                  }
                  return kind === 'events' ? (
                    <EventItem
                      key={item.id}
                      item={item}
                      currentUser={currentUser}
                      registeredIds={registeredIds}
                      onRegister={handleEventRsvp}
                    />
                  ) : (
                    <JobItem key={item.id} item={item} />
                  )
                })}
              </div>
            )
          )}

          {matchingPosts.length > 0 && (
            <section className="legacy-opportunities" aria-label="Matching accessible posts">
              <h2 className="legacy-opportunities__heading">Matching accessible posts ({matchingPosts.length})</h2>
              <div className="post-list">
                {matchingPosts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    currentUser={currentUser}
                    onChange={(action, payload) => {
                      if (action === 'deleted') {
                        setMatchingPosts((curr) => curr.filter((item) => item.id !== post.id))
                      } else if (action === 'updated' && payload) {
                        setMatchingPosts((curr) => curr.map((item) => (item.id === payload.id ? payload : item)))
                      }
                    }}
                  />
                ))}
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

      {kind === 'alumni' && (
        <FilterPanel
          open={filterOpen}
          onClose={() => setFilterOpen(false)}
          selectedDepartments={filterDepartments}
          selectedWorkingFields={filterWorkingFields}
          onApply={applyFilters}
          authenticated={Boolean(currentUser)}
          roleScope={memberRole !== 'ALL' && memberRole !== 'CONNECTIONS' ? memberRole : undefined}
        />
      )}
    </main>
  )
}

function DirectoryPage({ kind }) {
  const [searchParams] = useSearchParams()
  const initialSearch = searchParams.get('search') || ''
  const initialTab = searchParams.get('tab') || ''
  return (
    <DirectoryPageInner
      key={`${kind}:${initialSearch}:${initialTab}`}
      kind={kind}
      initialSearch={initialSearch}
      initialTab={initialTab}
    />
  )
}

export default DirectoryPage
