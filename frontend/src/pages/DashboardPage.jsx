import { brandName } from '../brand.js'
import {
  Bookmark,
  BriefcaseBusiness,
  CalendarDays,
  FileText,
  GraduationCap,
  ImagePlus,
  MessageCircle,
  Plus,
  Send,
  SlidersHorizontal,
  UsersRound,
  Video,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Link, useSearchParams } from 'react-router-dom'
import CustomCategoryInput from '../components/feed/CustomCategoryInput.jsx'
import FilterPanel, { ActiveFilterChips } from '../components/feed/FilterPanel.jsx'
import PostAudienceSelector from '../components/feed/PostAudienceSelector.jsx'
import { DEFAULT_AUDIENCE_ROLES } from '../components/feed/audienceUtils.js'
import PostCard from '../components/feed/PostCard.jsx'
import Avatar from '../components/ui/Avatar.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Input from '../components/ui/Input.jsx'
import Modal from '../components/ui/Modal.jsx'
import RoleBadge from '../components/ui/RoleBadge.jsx'
import Skeleton from '../components/ui/Skeleton.jsx'
import { useAuth } from '../hooks/useAuth.js'
import api from '../services/api.js'

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'application/mp4', 'video/x-m4v'])
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_VIDEO_BYTES = 30 * 1024 * 1024
const MAX_IMAGES = 4
const MAX_VIDEO_SECONDS = 60

const categories = [
  ['', 'For you'],
  ['OTHERS', 'Others'],
  ['JOB', 'Jobs'],
  ['INTERNSHIP', 'Internships'],
  ['EVENT', 'Events'],
]
const composerCategories = categories.filter(([value]) => value !== '')

function makeMutationId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function readVideoDuration(file) {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : null
      URL.revokeObjectURL(objectUrl)
      resolve(duration)
    }
    video.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(null)
    }
    video.src = objectUrl
  })
}

function DashboardPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [posts, setPosts] = useState([])
  const [events, setEvents] = useState([])
  const [jobs, setJobs] = useState([])
  const [category, setCategory] = useState('')
  const [selectedCustomCategory, setSelectedCustomCategory] = useState('')
  const [usedCustomCategories, setUsedCustomCategories] = useState([])
  const [filterDepartments, setFilterDepartments] = useState([])
  const [filterWorkingFields, setFilterWorkingFields] = useState([])
  const [filterOpen, setFilterOpen] = useState(false)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [connectionState, setConnectionState] = useState({ userId: null, count: null, error: false })

  // Modal & composer state
  const [composerOpen, setComposerOpen] = useState(false)
  const [posting, setPosting] = useState(false)
  const [mutationId, setMutationId] = useState(() => makeMutationId())
  const [composerCategory, setComposerCategory] = useState('OTHERS')
  const [customCategory, setCustomCategory] = useState('')
  const [postTitle, setPostTitle] = useState('')
  const [body, setBody] = useState('')
  const [visibleToRoles, setVisibleToRoles] = useState(() => [...DEFAULT_AUDIENCE_ROLES])
  const [attachments, setAttachments] = useState([])
  const [mediaError, setMediaError] = useState('')

  // Event-specific fields
  const [eventTitle, setEventTitle] = useState('')
  const [eventStartsAt, setEventStartsAt] = useState('')
  const [eventEndsAt, setEventEndsAt] = useState('')
  const [eventLocation, setEventLocation] = useState('')
  const [eventUrl, setEventUrl] = useState('')

  // Job / Internship-specific fields
  const [jobTitle, setJobTitle] = useState('')
  const [jobCompany, setJobCompany] = useState('')
  const [jobLocation, setJobLocation] = useState('')
  const [jobType, setJobType] = useState('')
  const [internshipDuration, setInternshipDuration] = useState('')
  const [jobUrl, setJobUrl] = useState('')
  const [jobClosesAt, setJobClosesAt] = useState('')

  const imageInputRef = useRef(null)
  const videoInputRef = useRef(null)
  const attachmentsRef = useRef([])
  const connectionsLoading = connectionState.userId !== user.id
  const connectionsError = !connectionsLoading && connectionState.error
  const connectionCount = connectionState.count

  const publisher = user.role === 'ALUMNI' || user.role === 'STAFF'

  const profileComplete = useMemo(
    () => [user.name, user.headline, user.department, user.graduationYear, user.location, user.profileImageUrl].filter(Boolean).length,
    [user],
  )

  useEffect(() => {
    attachmentsRef.current = attachments
  }, [attachments])

  useEffect(() => () => {
    for (const item of attachmentsRef.current) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
    }
  }, [])

  const departmentsParam = filterDepartments.join(',')
  const workingFieldsParam = filterWorkingFields.join(',')
  const activeFilterCount = filterDepartments.length + filterWorkingFields.length

  useEffect(() => {
    let active = true
    const params = {
      page,
      limit: 12,
      ...(category ? { category } : {}),
      ...(category === 'OTHERS' && selectedCustomCategory ? { customCategory: selectedCustomCategory } : {}),
      ...(departmentsParam ? { departments: departmentsParam } : {}),
      ...(workingFieldsParam ? { workingFields: workingFieldsParam } : {}),
    }
    api.get('/posts', { params })
      .then(({ data }) => {
        if (!active) return
        const incoming = data.data ?? []
        setPosts((current) => (page === 1 ? incoming : [...current, ...incoming]))
        setHasMore(page < (data.pagination?.pages ?? 1))
      })
      .catch(() => {
        if (active) toast.error('Community posts could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [category, selectedCustomCategory, departmentsParam, workingFieldsParam, page])

  const focusedPostId = searchParams.get('postId')

  useEffect(() => {
    if (!focusedPostId || loading) return undefined
    let active = true
    const alreadyInFeed = posts.some((item) => item.id === focusedPostId)
    if (!alreadyInFeed) {
      api.get(`/posts/${focusedPostId}`)
        .then(({ data }) => {
          if (!active || !data?.data) return
          setPosts((current) => (current.some((item) => item.id === focusedPostId) ? current : [data.data, ...current]))
        })
        .catch(() => {
          if (active) toast.error('The shared post is no longer available.')
        })
    }
    const scrollTimer = setTimeout(() => {
      const el = document.getElementById(`post-${focusedPostId}`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.classList.add('post-card--highlighted')
        setTimeout(() => el.classList.remove('post-card--highlighted'), 2000)
      }
    }, 180)
    return () => {
      active = false
      clearTimeout(scrollTimer)
    }
  }, [focusedPostId, loading, posts])

  function loadSidebarListings() {
    const cacheOpts = { params: { limit: 3, _t: Date.now() }, headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' } }
    api.get('/public/events', cacheOpts).then(({ data }) => setEvents(data.data ?? [])).catch(() => setEvents([]))
    api.get('/public/jobs', cacheOpts).then(({ data }) => setJobs(data.data ?? [])).catch(() => setJobs([]))
  }

  function loadCustomCategories() {
    api.get('/posts/custom-categories')
      .then(({ data }) => setUsedCustomCategories(data.data?.used ?? []))
      .catch(() => {})
  }

  useEffect(() => {
    loadSidebarListings()
    loadCustomCategories()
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

  const hasImages = attachments.some((item) => item.kind === 'IMAGE')
  const hasVideo = attachments.some((item) => item.kind === 'VIDEO')
  const imageCount = attachments.filter((item) => item.kind === 'IMAGE').length
  const isUploadingMedia = attachments.some((item) => item.uploading)
  const readyMediaIds = attachments.filter((item) => item.mediaId && !item.error).map((item) => item.mediaId)
  const hasFailedMedia = attachments.some((item) => item.error)

  const isOthersMode = composerCategory === 'OTHERS'
  const isEventMode = composerCategory === 'EVENT'
  const isJobMode = composerCategory === 'JOB' || composerCategory === 'INTERNSHIP'

  useEffect(() => {
    if (!publisher) return undefined
    function handleOpenComposerEvent() {
      setMediaError('')
      setComposerCategory('OTHERS')
      setMutationId(makeMutationId())
      setComposerOpen(true)
    }
    window.addEventListener('aaa:open-composer', handleOpenComposerEvent)
    let rafId = null
    if (searchParams.get('compose') === '1') {
      rafId = requestAnimationFrame(() => {
        handleOpenComposerEvent()
        setSearchParams({}, { replace: true })
      })
    }
    return () => {
      window.removeEventListener('aaa:open-composer', handleOpenComposerEvent)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [publisher, searchParams, setSearchParams])

  function openComposer(presetCategory = 'OTHERS', mediaKind = null) {
    setMediaError('')
    setComposerCategory(presetCategory)
    setMutationId(makeMutationId())
    setComposerOpen(true)
    if (mediaKind === 'IMAGE') {
      setTimeout(() => imageInputRef.current?.click(), 80)
    } else if (mediaKind === 'VIDEO') {
      setTimeout(() => videoInputRef.current?.click(), 80)
    }
  }

  function closeComposer() {
    if (posting || isUploadingMedia) return
    setComposerOpen(false)
  }

  function resetComposerForm() {
    for (const item of attachments) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
    }
    setAttachments([])
    setMediaError('')
    setComposerCategory('OTHERS')
    setCustomCategory('')
    setPostTitle('')
    setBody('')
    setVisibleToRoles([...DEFAULT_AUDIENCE_ROLES])
    setEventTitle('')
    setEventStartsAt('')
    setEventEndsAt('')
    setEventLocation('')
    setEventUrl('')
    setJobTitle('')
    setJobCompany('')
    setJobLocation('')
    setJobType('')
    setInternshipDuration('')
    setJobUrl('')
    setJobClosesAt('')
    setMutationId(makeMutationId())
  }

  async function uploadSingleAttachment(file, kind) {
    const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const previewUrl = URL.createObjectURL(file)
    setAttachments((current) => [
      ...current,
      {
        localId,
        kind,
        name: file.name,
        sizeBytes: file.size,
        previewUrl,
        uploading: true,
        progress: 0,
        mediaId: null,
        error: '',
      },
    ])

    try {
      await api.get('/auth/csrf')
      const formData = new FormData()
      formData.append('file', file)
      const { data } = await api.post('/media/post-media', formData, {
        timeout: 120000,
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (progressEvent) => {
          if (!progressEvent.total) return
          const percent = Math.min(99, Math.round((progressEvent.loaded / progressEvent.total) * 100))
          setAttachments((current) =>
            current.map((item) => (item.localId === localId ? { ...item, progress: percent } : item)),
          )
        },
      })

      setAttachments((current) =>
        current.map((item) =>
          item.localId === localId
            ? { ...item, uploading: false, progress: 100, mediaId: data.data.id, uploadedMedia: data.data }
            : item,
        ),
      )
    } catch (uploadError) {
      const msg = uploadError.response?.data?.error || 'Could not upload media file.'
      setAttachments((current) =>
        current.map((item) => (item.localId === localId ? { ...item, uploading: false, error: msg } : item)),
      )
      setMediaError(msg)
      toast.error(msg)
    }
  }

  async function handleSelectImages(event) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!files.length) return
    setMediaError('')

    if (hasVideo) {
      setMediaError('Remove the attached video before adding images.')
      return
    }
    const availableSlots = MAX_IMAGES - imageCount
    if (files.length > availableSlots) {
      setMediaError(`You can attach up to ${MAX_IMAGES} images per post.`)
      return
    }

    for (const file of files) {
      if (!IMAGE_TYPES.has(file.type)) {
        setMediaError('Only JPG, JPEG, PNG, and WebP images are supported.')
        return
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setMediaError(`"${file.name}" exceeds the 5 MB image size limit.`)
        return
      }
    }

    for (const file of files) {
      await uploadSingleAttachment(file, 'IMAGE')
    }
  }

  async function handleSelectVideo(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setMediaError('')

    if (hasImages) {
      setMediaError('Remove attached images before adding a video.')
      return
    }
    if (hasVideo) {
      setMediaError('Only 1 video is allowed per post.')
      return
    }
    const isSupportedVideoType =
      VIDEO_TYPES.has(file.type) ||
      ((!file.type || file.type === 'application/octet-stream') && /\.(mp4|m4v|webm)$/i.test(file.name || ''))
    if (!isSupportedVideoType) {
      setMediaError('Only MP4 and WebM videos are supported.')
      return
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setMediaError(`"${file.name}" exceeds the 30 MB video size limit.`)
      return
    }

    const duration = await readVideoDuration(file)
    if (duration !== null && duration > MAX_VIDEO_SECONDS) {
      setMediaError(`Videos must be ${MAX_VIDEO_SECONDS} seconds or shorter.`)
      return
    }

    await uploadSingleAttachment(file, 'VIDEO')
  }

  async function removeAttachment(item) {
    setMediaError('')
    setAttachments((current) => current.filter((entry) => entry.localId !== item.localId))
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
    if (item.mediaId) {
      try {
        await api.get('/auth/csrf')
        await api.delete(`/media/${item.mediaId}`)
      } catch {
        // Ignored on post create
      }
    }
  }

  async function publish(event) {
    event.preventDefault()
    if (isUploadingMedia || posting) return
    setMediaError('')

    if (isEventMode) {
      if (eventTitle.trim().length < 3 || !eventStartsAt || body.trim().length < 10) {
        setMediaError('Provide an event title, date & time, and at least 10 characters in the description.')
        return
      }
    } else if (isJobMode) {
      if (jobTitle.trim().length < 3 || jobCompany.trim().length < 2 || body.trim().length < 10) {
        setMediaError('Provide a job/internship title, company name, and at least 10 characters in the description.')
        return
      }
    } else if (!body.trim() && readyMediaIds.length === 0) {
      return
    }

    if (isOthersMode && customCategory.trim().length < 2) {
      setMediaError('Enter a category name (at least 2 characters) for an Others post.')
      return
    }

    if (visibleToRoles.length === 0) {
      setMediaError('Select at least one audience role before publishing.')
      return
    }
    setPosting(true)
    try {
      await api.get('/auth/csrf')
      const payload = {
        category: composerCategory,
        ...(isOthersMode ? { customCategory: customCategory.trim() } : {}),
        body: body.trim(),
        visibleToRoles,
        clientMutationId: mutationId,
        ...(postTitle.trim() ? { title: postTitle.trim() } : {}),
        ...(readyMediaIds.length ? { mediaIds: readyMediaIds } : {}),
        ...(isEventMode
          ? {
              eventDetails: {
                title: eventTitle.trim(),
                startsAt: new Date(eventStartsAt).toISOString(),
                ...(eventEndsAt ? { endsAt: new Date(eventEndsAt).toISOString() } : {}),
                ...(eventLocation.trim() ? { location: eventLocation.trim() } : {}),
                ...(eventUrl.trim() ? { registrationUrl: eventUrl.trim() } : {}),
              },
            }
          : {}),
        ...(isJobMode
          ? {
              jobDetails: {
                title: jobTitle.trim(),
                company: jobCompany.trim(),
                ...(jobLocation.trim() ? { location: jobLocation.trim() } : {}),
                ...(jobType.trim() ? { employmentType: jobType.trim() } : {}),
                ...(composerCategory === 'INTERNSHIP' && internshipDuration.trim()
                  ? { duration: internshipDuration.trim() }
                  : {}),
                ...(jobUrl.trim() ? { applicationUrl: jobUrl.trim() } : {}),
                ...(jobClosesAt ? { closesAt: new Date(`${jobClosesAt}T23:59:59`).toISOString() } : {}),
              },
            }
          : {}),
      }

      const { data } = await api.post('/posts', payload)
      const created = data.data
      const matchesSelectedSubfilter =
        !selectedCustomCategory ||
        created.customCategory?.toLowerCase() === selectedCustomCategory.toLowerCase()

      if ((!category || category === created.category) && matchesSelectedSubfilter) {
        setPosts((current) => (current.some((p) => p.id === created.id) ? current : [created, ...current]))
      } else {
        setLoading(true)
        setCategory(created.category === 'NORMAL' ? 'OTHERS' : created.category)
        setSelectedCustomCategory('')
        setPage(1)
        setPosts([])
      }

      if (isOthersMode) {
        loadCustomCategories()
      }
      if (isEventMode || isJobMode) {
        loadSidebarListings()
      }

      resetComposerForm()
      setComposerOpen(false)
      toast.success(
        isEventMode
          ? 'Event published to the community feed and Events page.'
          : isJobMode
            ? `${composerCategory === 'INTERNSHIP' ? 'Internship' : 'Job'} published to feed and Jobs page.`
            : 'Your post is live.',
      )
    } catch (error) {
      const msg = error.response?.data?.error || 'Your post could not be published.'
      setMediaError(msg)
      toast.error(msg)
    } finally {
      setPosting(false)
    }
  }

  const roleLabel = user.role === 'ALUMNI' ? 'Alumni' : user.role === 'STAFF' ? 'Staff' : 'Student'
  const canSubmitPost =
    !posting &&
    !isUploadingMedia &&
    !hasFailedMedia &&
    visibleToRoles.length > 0 &&
    (!isOthersMode || customCategory.trim().length >= 2) &&
    (isEventMode
      ? eventTitle.trim().length >= 3 && Boolean(eventStartsAt) && body.trim().length >= 10
      : isJobMode
        ? jobTitle.trim().length >= 3 && jobCompany.trim().length >= 2 && body.trim().length >= 10
        : Boolean(body.trim()) || readyMediaIds.length > 0)

  return (
    <main className="dashboard-page container page-enter">
      <div className="dashboard-heading">
        <div>
          <p className="section-heading__eyebrow">My Community</p>
          <h1>Good to see you, {user.name.split(' ')[0]}.</h1>
          <p>Stay connected with alumni updates, staff notices, events, jobs, and conversations.</p>
        </div>

        <div className="dashboard-heading__actions">
          <RoleBadge role={user.role} />
          <Button as={Link} to="/messages" variant="secondary" size="small">
            <MessageCircle size={15} /> Messages
          </Button>
          {publisher && (
            <Button size="small" onClick={() => openComposer('OTHERS')}>
              <Plus size={15} /> Create Post
            </Button>
          )}
        </div>
      </div>

      <div className="dashboard-grid">
        <aside className="dashboard-left">
          <Card className="profile-summary">
            <div className="profile-summary__cover" />
            <Avatar className="profile-summary__avatar" name={user.name} src={user.profileImageUrl} size="large" />
            <div className="profile-summary__body">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Link to={`/profile/${user.id}`}><h2>{user.name}</h2></Link>
                <RoleBadge role={user.role} />
              </div>
              <p>{user.headline || `${roleLabel} · ${brandName}`}</p>
              {user.department && <small>{user.department}{user.graduationYear ? ` · Class of ${user.graduationYear}` : ''}</small>}
              <div className="profile-progress">
                <div><span>Profile strength</span><strong>{Math.round((profileComplete / 6) * 100)}%</strong></div>
                <span className="progress-track"><i style={{ width: `${(profileComplete / 6) * 100}%` }} /></span>
                <Link to={`/profile/${user.id}`}>Complete your profile <span aria-hidden="true">→</span></Link>
              </div>
            </div>
            <div className="profile-summary__footer">
              <Link to={`/profile/${user.id}`}><UsersRound size={15} /> View profile</Link>
              {connectionsLoading ? (
                <span>Loading…</span>
              ) : connectionsError ? (
                <span>Connections unavailable</span>
              ) : (
                <Link to="/alumni?tab=connections">
                  <strong>{connectionCount}</strong> {connectionCount === 1 ? 'connection' : 'connections'}
                </Link>
              )}
            </div>
          </Card>
          <Card className="quick-links">
            <h3>Shortcuts</h3>
            <Link to="/alumni"><UsersRound size={16} /> Member directory</Link>
            <Link to="/events"><CalendarDays size={16} /> Events</Link>
            <Link to="/jobs"><BriefcaseBusiness size={16} /> Career opportunities</Link>
            <Link to="/saved"><Bookmark size={16} /> Saved posts</Link>
            <Link to="/messages"><Send size={16} /> Messages</Link>
          </Card>
        </aside>

        <section className="feed-column" aria-label="Community feed">
          {publisher && (
            <Card className="start-post-card">
              <div className="start-post-card__top">
                <Avatar name={user.name} src={user.profileImageUrl} size="medium" />
                <button
                  type="button"
                  className="start-post-trigger"
                  onClick={() => openComposer('OTHERS')}
                >
                  Start a post with your college network
                </button>
              </div>
              <div className="start-post-card__actions">
                <button
                  type="button"
                  className="start-post-shortcut"
                  onClick={() => openComposer('OTHERS', 'IMAGE')}
                >
                  <ImagePlus size={18} className="shortcut-icon--photo" />
                  <span>Photo</span>
                </button>
                <button
                  type="button"
                  className="start-post-shortcut"
                  onClick={() => openComposer('OTHERS', 'VIDEO')}
                >
                  <Video size={18} className="shortcut-icon--video" />
                  <span>Video</span>
                </button>
                <button
                  type="button"
                  className="start-post-shortcut"
                  onClick={() => openComposer('EVENT')}
                >
                  <CalendarDays size={18} className="shortcut-icon--event" />
                  <span>Event</span>
                </button>
                <button
                  type="button"
                  className="start-post-shortcut"
                  onClick={() => openComposer('JOB')}
                >
                  <BriefcaseBusiness size={18} className="shortcut-icon--job" />
                  <span>Job</span>
                </button>
              </div>
            </Card>
          )}

          <div className="feed-toolbar">
            <div className="feed-filter" aria-label="Filter community posts">
              {categories.map(([value, label]) => (
                <button
                  className={category === value ? 'feed-filter__button feed-filter__button--active' : 'feed-filter__button'}
                  key={label}
                  type="button"
                  onClick={() => {
                    setLoading(true)
                    setCategory(value)
                    if (value !== 'OTHERS') setSelectedCustomCategory('')
                    setPage(1)
                    setPosts([])
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`filter-btn filter-btn--compact${activeFilterCount > 0 ? ' filter-btn--active' : ''}`}
              onClick={() => setFilterOpen(true)}
              aria-label="Filter posts by department or working field"
            >
              <SlidersHorizontal size={15} />
              <span className="filter-btn__label">Filter</span>
              {activeFilterCount > 0 && <span className="filter-btn__count">{activeFilterCount}</span>}
            </button>
          </div>

          {category === 'OTHERS' && usedCustomCategories.length > 0 && (
            <div className="others-subfilter-bar" role="region" aria-label="Filter by custom category">
              <button
                type="button"
                className={!selectedCustomCategory ? 'others-subfilter-chip others-subfilter-chip--active' : 'others-subfilter-chip'}
                onClick={() => {
                  setLoading(true)
                  setSelectedCustomCategory('')
                  setPage(1)
                  setPosts([])
                }}
              >
                All Others
              </button>
              {usedCustomCategories.map((catName) => {
                const isSelected = selectedCustomCategory.toLowerCase() === catName.toLowerCase()
                return (
                  <button
                    key={catName}
                    type="button"
                    className={isSelected ? 'others-subfilter-chip others-subfilter-chip--active' : 'others-subfilter-chip'}
                    onClick={() => {
                      setLoading(true)
                      setSelectedCustomCategory(isSelected ? '' : catName)
                      setPage(1)
                      setPosts([])
                    }}
                  >
                    {catName}
                  </button>
                )
              })}
            </div>
          )}

          {activeFilterCount > 0 && (
            <ActiveFilterChips
              departments={filterDepartments}
              workingFields={filterWorkingFields}
              onRemoveDepartment={(dept) => {
                setLoading(true)
                setFilterDepartments((prev) => prev.filter((item) => item !== dept))
                setPage(1)
                setPosts([])
              }}
              onRemoveWorkingField={(field) => {
                setLoading(true)
                setFilterWorkingFields((prev) => prev.filter((item) => item !== field))
                setPage(1)
                setPosts([])
              }}
              onClearAll={() => {
                setLoading(true)
                setFilterDepartments([])
                setFilterWorkingFields([])
                setPage(1)
                setPosts([])
              }}
            />
          )}

          {loading && page === 1 && (
            <div className="feed-skeletons">
              <Card><Skeleton height={40} /><Skeleton height={95} /><Skeleton height={30} /></Card>
              <Card><Skeleton height={40} /><Skeleton height={125} /></Card>
            </div>
          )}
          {!loading && posts.length === 0 && (
            <Card>
              <EmptyState
                icon={FileText}
                title={activeFilterCount > 0 || selectedCustomCategory ? 'No matching posts found' : 'Your feed is ready'}
                description={
                  activeFilterCount > 0 || selectedCustomCategory
                    ? 'Try clearing department/working field filters or choosing another category.'
                    : 'There are no posts in this view yet. Check back soon or switch categories.'
                }
                action={
                  activeFilterCount > 0 || selectedCustomCategory ? (
                    <Button
                      size="small"
                      variant="secondary"
                      onClick={() => {
                        setLoading(true)
                        setFilterDepartments([])
                        setFilterWorkingFields([])
                        setSelectedCustomCategory('')
                        setPage(1)
                        setPosts([])
                      }}
                    >
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            </Card>
          )}
          <div className="post-list">
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                currentUser={user}
                onChange={(action, payload) => {
                  if (action === 'deleted') {
                    setPosts((current) => current.filter((item) => item.id !== post.id))
                    if (post.linkedEvent || post.linkedJob) loadSidebarListings()
                  } else if (action === 'updated' && payload) {
                    setPosts((current) => current.map((item) => (item.id === payload.id ? payload : item)))
                    if (payload.linkedEvent || payload.linkedJob) loadSidebarListings()
                  }
                }}
              />
            ))}
          </div>
          {hasMore && (
            <Button
              className="load-more"
              variant="secondary"
              onClick={() => {
                setLoading(true)
                setPage((current) => current + 1)
              }}
              disabled={loading}
            >
              {loading ? 'Loading…' : 'Load more posts'}
            </Button>
          )}
        </section>

        <aside className="dashboard-right">
          <Card className="sidebar-module">
            <div className="module-heading"><h3>Upcoming events</h3><Link to="/events">See all</Link></div>
            {events.length ? events.map((event) => (
              <Link className="mini-listing" to="/events" key={event.id}>
                <span className="mini-date">
                  {event.startsAt ? (
                    <>
                      <strong>{new Date(event.startsAt).toLocaleDateString(undefined, { day: '2-digit' })}</strong>
                      <small>{new Date(event.startsAt).toLocaleDateString(undefined, { month: 'short' })}</small>
                    </>
                  ) : (
                    <CalendarDays size={15} />
                  )}
                </span>
                <span>
                  <strong>{event.title}</strong>
                  <small>
                    {[
                      event.location || (event.startsAt ? 'Online' : null),
                      event.startsAt
                        ? new Date(event.startsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
                        : 'Community event',
                    ].filter(Boolean).join(' · ')}
                  </small>
                </span>
              </Link>
            )) : <p className="module-empty">Upcoming community events will show here.</p>}
          </Card>

          <Card className="sidebar-module">
            <div className="module-heading"><h3>Career opportunities</h3><Link to="/jobs">See all</Link></div>
            {jobs.length ? jobs.map((job) => (
              <Link className="mini-job" to="/jobs" key={job.id}>
                <span className="mini-job__icon"><BriefcaseBusiness size={15} /></span>
                <span>
                  <strong>{job.title}</strong>
                  <small>{[job.company, job.location, job.isInternship ? 'Internship' : null].filter(Boolean).join(' · ')}</small>
                </span>
              </Link>
            )) : <p className="module-empty">New jobs and internships from the network will show here.</p>}
          </Card>

          <Card className="community-prompt">
            <span className="community-prompt__icon"><GraduationCap size={18} /></span>
            <p><strong>Small connections matter.</strong><br />Your next conversation could open a new door.</p>
            <Link to="/alumni">Explore alumni <span aria-hidden="true">→</span></Link>
          </Card>
          <div className="dashboard-meta">
            <Link to="/about">About</Link>
            <span>© {new Date().getFullYear()} {brandName}</span>
          </div>
        </aside>
      </div>

      {/* Create Post Modal */}
      <Modal open={composerOpen} onClose={closeComposer} title="Create post">
        <form className="composer-modal-form" onSubmit={publish}>
          <div className="composer-meta-row">
            <select
              className="composer-category"
              aria-label="Post category"
              value={composerCategory}
              onChange={(event) => {
                setComposerCategory(event.target.value)
                setMediaError('')
              }}
            >
              {composerCategories.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            {!isEventMode && !isJobMode && (
              <input
                className="composer-title"
                aria-label="Post title (optional)"
                type="text"
                placeholder="Optional headline or topic"
                maxLength={180}
                value={postTitle}
                onChange={(event) => setPostTitle(event.target.value)}
              />
            )}
          </div>

          {isOthersMode && (
            <CustomCategoryInput
              value={customCategory}
              onChange={setCustomCategory}
              disabled={posting}
            />
          )}

          {isEventMode && (
            <div className="composer-structured-fields">
              <Input
                label="Event title"
                placeholder="e.g. Annual Alumni Networking Meetup"
                minLength={3}
                maxLength={160}
                required
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
              />
              <div className="composer-field-pair">
                <Input
                  label="Starts at"
                  type="datetime-local"
                  required
                  value={eventStartsAt}
                  onChange={(e) => setEventStartsAt(e.target.value)}
                />
                <Input
                  label="Ends at (optional)"
                  type="datetime-local"
                  value={eventEndsAt}
                  onChange={(e) => setEventEndsAt(e.target.value)}
                />
              </div>
              <div className="composer-field-pair">
                <Input
                  label="Location or online link (optional)"
                  placeholder="e.g. Auditorium or Online"
                  maxLength={200}
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                />
                <Input
                  label="Registration / meeting URL (optional)"
                  type="url"
                  placeholder="https://..."
                  maxLength={1000}
                  value={eventUrl}
                  onChange={(e) => setEventUrl(e.target.value)}
                />
              </div>
            </div>
          )}

          {isJobMode && (
            <div className="composer-structured-fields">
              <div className="composer-field-pair">
                <Input
                  label={composerCategory === 'INTERNSHIP' ? 'Internship role title' : 'Job title'}
                  placeholder={composerCategory === 'INTERNSHIP' ? 'e.g. Frontend Engineering Intern' : 'e.g. Software Engineer'}
                  minLength={3}
                  maxLength={160}
                  required
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                />
                <Input
                  label="Company / organization"
                  placeholder="e.g. Acme Systems"
                  minLength={2}
                  maxLength={160}
                  required
                  value={jobCompany}
                  onChange={(e) => setJobCompany(e.target.value)}
                />
              </div>
              <div className="composer-field-pair">
                <Input
                  label="Location (optional)"
                  placeholder="e.g. Chennai / Remote"
                  maxLength={200}
                  value={jobLocation}
                  onChange={(e) => setJobLocation(e.target.value)}
                />
                {composerCategory === 'INTERNSHIP' ? (
                  <Input
                    label="Duration (optional)"
                    placeholder="e.g. 6 months"
                    maxLength={80}
                    value={internshipDuration}
                    onChange={(e) => setInternshipDuration(e.target.value)}
                  />
                ) : (
                  <Input
                    label="Employment type (optional)"
                    placeholder="e.g. Full-time"
                    maxLength={80}
                    value={jobType}
                    onChange={(e) => setJobType(e.target.value)}
                  />
                )}
              </div>
              <div className="composer-field-pair">
                <Input
                  label="Application URL (optional)"
                  type="url"
                  placeholder="https://careers.example.com/apply"
                  maxLength={1000}
                  value={jobUrl}
                  onChange={(e) => setJobUrl(e.target.value)}
                />
                <Input
                  label="Application deadline (optional)"
                  type="date"
                  value={jobClosesAt}
                  onChange={(e) => setJobClosesAt(e.target.value)}
                />
              </div>
            </div>
          )}

          <label className="sr-only" htmlFor="post-composer">Write a post</label>
          <textarea
            id="post-composer"
            className="composer-textarea"
            placeholder={
              isEventMode
                ? 'Describe the agenda, speakers, and who should attend (at least 10 characters)...'
                : isJobMode
                  ? 'Describe responsibilities, eligibility, and how to apply (at least 10 characters)...'
                  : 'What would you like your college community to know? Include links with https:// if sharing resources.'
            }
            maxLength={5000}
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />

          {attachments.length > 0 && (
            <div className="composer-previews" aria-label="Selected media previews">
              {attachments.map((item) => (
                <div className="composer-preview-item" key={item.localId}>
                  {item.kind === 'IMAGE' ? (
                    <img src={item.previewUrl} alt={item.name} />
                  ) : (
                    <video src={item.previewUrl} controls preload="metadata" playsInline />
                  )}
                  <button
                    type="button"
                    className="composer-preview-remove"
                    aria-label={`Remove ${item.name}`}
                    onClick={() => removeAttachment(item)}
                  >
                    <X size={14} />
                  </button>
                  {item.uploading && (
                    <div className="composer-progress" role="status">
                      <span>Uploading… {item.progress}%</span>
                      <div className="progress-track"><i style={{ width: `${item.progress}%` }} /></div>
                    </div>
                  )}
                  {item.error && <p className="composer-item-error">{item.error}</p>}
                </div>
              ))}
            </div>
          )}

          {mediaError && <p className="composer-media-error" role="alert">{mediaError}</p>}

          <PostAudienceSelector
            value={visibleToRoles}
            onChange={setVisibleToRoles}
            disabled={posting}
          />

          <input
            ref={imageInputRef}
            type="file"
            className="sr-only"
            aria-label="Upload post photos"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={handleSelectImages}
          />
          <input
            ref={videoInputRef}
            type="file"
            className="sr-only"
            aria-label="Upload post video"
            accept="video/mp4,video/webm"
            onChange={handleSelectVideo}
          />

          <div className="composer-footer">
            <div className="composer-media-actions">
              <button
                type="button"
                className="composer-media-btn"
                disabled={posting || isUploadingMedia || hasVideo || imageCount >= MAX_IMAGES}
                onClick={() => imageInputRef.current?.click()}
              >
                <ImagePlus size={16} />
                <span>Photo {imageCount > 0 ? `(${imageCount}/${MAX_IMAGES})` : ''}</span>
              </button>
              <button
                type="button"
                className="composer-media-btn"
                disabled={posting || isUploadingMedia || hasImages || hasVideo}
                onClick={() => videoInputRef.current?.click()}
              >
                <Video size={16} />
                <span>Video</span>
              </button>
              <span className="composer-char-count">{body.length}/5000</span>
            </div>
            <Button type="submit" size="small" disabled={!canSubmitPost}>
              {posting ? 'Publishing…' : isUploadingMedia ? 'Uploading…' : <><Plus size={15} /> Publish</>}
            </Button>
          </div>
        </form>
      </Modal>

      <FilterPanel
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        selectedDepartments={filterDepartments}
        selectedWorkingFields={filterWorkingFields}
        onApply={({ departments, workingFields }) => {
          setLoading(true)
          setFilterDepartments(departments)
          setFilterWorkingFields(workingFields)
          setPage(1)
          setPosts([])
        }}
        authenticated
      />
    </main>
  )
}

export default DashboardPage
