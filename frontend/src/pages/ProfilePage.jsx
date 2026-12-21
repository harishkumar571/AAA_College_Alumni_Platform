import { brandName } from '../brand.js'
import {
  ArrowLeft,
  BriefcaseBusiness,
  Camera,
  Check,
  ChevronDown,
  Clock,
  GraduationCap,
  HeartHandshake,
  MapPin,
  MessageCircle,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  UserMinus,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Avatar from '../components/ui/Avatar.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import Input from '../components/ui/Input.jsx'
import Modal from '../components/ui/Modal.jsx'
import RoleBadge from '../components/ui/RoleBadge.jsx'
import { STANDARD_DEPARTMENTS, STANDARD_WORKING_FIELDS } from '../components/feed/filterPresets.js'
import { useAuth } from '../hooks/useAuth.js'
import api from '../services/api.js'

const ALLOWED_AVATAR_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_AVATAR_BYTES = 5 * 1024 * 1024

function renderSquareAvatarBlob(src, mimeType, zoom = 1) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const size = 512
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Canvas unavailable'))
        return
      }
      const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height)
      const cropSide = minSide / zoom
      const sx = ((img.naturalWidth || img.width) - cropSide) / 2
      const sy = ((img.naturalHeight || img.height) - cropSide) / 2
      ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, size, size)
      const outType = ALLOWED_AVATAR_TYPES.has(mimeType) ? mimeType : 'image/jpeg'
      canvas.toBlob((blob) => {
        if (!blob) reject(new Error('Could not process image'))
        else resolve(blob)
      }, outType, 0.9)
    }
    img.onerror = () => reject(new Error('Could not decode selected image'))
    img.src = src
  })
}

function ProfilePage() {
  const { userId } = useParams()
  const { user: currentUser, setUser } = useAuth()
  const navigate = useNavigate()
  const isOwn = currentUser.id === userId
  const [profile, setProfile] = useState(null)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [connectionMenuOpen, setConnectionMenuOpen] = useState(false)
  const [removeModalOpen, setRemoveModalOpen] = useState(false)
  const [removingConnection, setRemovingConnection] = useState(false)
  const connectionMenuRef = useRef(null)

  useEffect(() => {
    if (!connectionMenuOpen) return undefined
    function handleOutside(event) {
      if (connectionMenuRef.current && !connectionMenuRef.current.contains(event.target)) {
        setConnectionMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleOutside)
    return () => document.removeEventListener('pointerdown', handleOutside)
  }, [connectionMenuOpen])
  const [form, setForm] = useState({})
  const [failedUserId, setFailedUserId] = useState(null)

  // Profile picture modal state
  const [avatarModalOpen, setAvatarModalOpen] = useState(false)
  const [selectedFile, setSelectedFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [zoom, setZoom] = useState(1)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [avatarProgress, setAvatarProgress] = useState(0)
  const [avatarError, setAvatarError] = useState('')
  const avatarInputRef = useRef(null)

  useEffect(() => {
    let active = true
    api.get(`/profiles/${userId}`)
      .then(({ data }) => {
        if (active) {
          setProfile(data.data)
          setForm(data.data)
          setFailedUserId(null)
        }
      })
      .catch(() => {
        if (active) setFailedUserId(userId)
      })
    return () => { active = false }
  }, [userId])

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  function openAvatarModal() {
    setAvatarError('')
    setAvatarProgress(0)
    setZoom(1)
    setAvatarModalOpen(true)
  }

  function closeAvatarModal() {
    if (avatarUploading) return
    setAvatarModalOpen(false)
    setSelectedFile(null)
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
      setPreviewUrl('')
    }
    setAvatarError('')
  }

  function handleAvatarFilePick(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    setAvatarError('')
    if (!file) return
    if (!ALLOWED_AVATAR_TYPES.has(file.type)) {
      setAvatarError('Choose a JPG, PNG, or WebP image.')
      return
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError('Profile picture must be 5 MB or smaller.')
      return
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setSelectedFile(file)
    setPreviewUrl(URL.createObjectURL(file))
    setZoom(1)
  }

  async function saveAvatar() {
    if (!selectedFile || !previewUrl) return
    setAvatarUploading(true)
    setAvatarProgress(5)
    setAvatarError('')
    try {
      let uploadPayload = selectedFile
      let uploadName = selectedFile.name
      if (zoom > 1 || selectedFile.size > 1500000) {
        const croppedBlob = await renderSquareAvatarBlob(previewUrl, selectedFile.type, zoom)
        if (croppedBlob.size <= MAX_AVATAR_BYTES) {
          uploadPayload = croppedBlob
          uploadName = `avatar.${selectedFile.type === 'image/png' ? 'png' : selectedFile.type === 'image/webp' ? 'webp' : 'jpg'}`
        }
      }
      await api.get('/auth/csrf')
      const formData = new FormData()
      formData.append('avatar', uploadPayload, uploadName)
      const { data } = await api.post('/profiles/me/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (progressEvent) => {
          if (!progressEvent.total) return
          setAvatarProgress(Math.min(99, Math.round((progressEvent.loaded / progressEvent.total) * 100)))
        },
      })
      setAvatarProgress(100)
      setProfile((current) => (current ? { ...current, profileImageUrl: data.data.profileImageUrl } : data.data))
      setForm((current) => ({ ...current, profileImageUrl: data.data.profileImageUrl }))
      setUser(data.data)
      toast.success('Profile picture updated.')
      setAvatarUploading(false)
      setSelectedFile(null)
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
        setPreviewUrl('')
      }
      setAvatarModalOpen(false)
    } catch (requestError) {
      setAvatarError(requestError.response?.data?.error || 'Could not update profile picture.')
      setAvatarUploading(false)
    }
  }

  async function removeAvatar() {
    setAvatarUploading(true)
    setAvatarError('')
    try {
      await api.get('/auth/csrf')
      const { data } = await api.delete('/profiles/me/avatar')
      setProfile((current) => (current ? { ...current, profileImageUrl: null } : data.data))
      setForm((current) => ({ ...current, profileImageUrl: null }))
      setUser(data.data)
      toast.success('Profile picture removed.')
      setAvatarUploading(false)
      setSelectedFile(null)
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
        setPreviewUrl('')
      }
      setAvatarModalOpen(false)
    } catch (requestError) {
      setAvatarError(requestError.response?.data?.error || 'Could not remove profile picture.')
      setAvatarUploading(false)
    }
  }

  async function saveProfile(event) {
    event.preventDefault()
    setSaving(true)
    const patch = Object.fromEntries(
      ['name', 'headline', 'bio', 'department', 'workingField', 'graduationYear', 'location', 'company', 'jobTitle', 'website']
        .map((key) => [key, form[key] === '' ? null : form[key]])
        .filter(([key]) => Object.hasOwn(form, key)),
    )
    if (patch.graduationYear) patch.graduationYear = Number(patch.graduationYear)
    if (Object.hasOwn(form, 'skillsInput')) {
      patch.skills = String(form.skillsInput || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 25)
    }
    try {
      const { data } = await api.patch('/profiles/me', patch)
      setProfile((current) => (current ? { ...current, ...data.data } : data.data))
      setForm({
        ...data.data,
        skillsInput: Array.isArray(data.data.skills) ? data.data.skills.join(', ') : '',
      })
      setUser(data.data)
      setEditing(false)
      toast.success('Your profile was updated.')
    } catch (requestError) {
      toast.error(requestError.response?.data?.error || 'Your profile could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function connect() {
    setConnecting(true)
    try {
      await api.get('/auth/csrf')
      const { data } = await api.post(`/network/connections/${profile.id}`, { message: '' })
      setProfile((current) =>
        current
          ? { ...current, relationship: { id: data.data.id, status: data.data.status, senderId: data.data.senderId } }
          : current,
      )
      toast.success('Connection request sent.')
    } catch (requestError) {
      toast.error(requestError.response?.data?.error || 'Connection request could not be sent.')
    } finally {
      setConnecting(false)
    }
  }

  async function cancelConnectionRequest() {
    if (connecting) return
    setConnecting(true)
    try {
      await api.get('/auth/csrf')
      await api.delete(`/network/connections/${profile.id}/request`)
      setProfile((current) => (current ? { ...current, relationship: null } : current))
      toast.success('Connection request withdrawn.')
    } catch (requestError) {
      toast.error(requestError.response?.data?.error || 'Could not cancel connection request.')
    } finally {
      setConnecting(false)
    }
  }

  async function confirmRemoveConnection() {
    if (removingConnection) return
    setRemovingConnection(true)
    try {
      await api.get('/auth/csrf')
      await api.delete(`/network/connections/${profile.id}`)
      setProfile((current) =>
        current
          ? {
              ...current,
              relationship: null,
              counts: {
                ...current.counts,
                connections: Math.max(0, (current.counts?.connections ?? 1) - 1),
              },
            }
          : current,
      )
      setRemoveModalOpen(false)
      setConnectionMenuOpen(false)
      toast.success('Connection removed.')
    } catch (requestError) {
      toast.error(requestError.response?.data?.error || 'Could not remove connection.')
    } finally {
      setRemovingConnection(false)
    }
  }

  async function respondToRequest(status) {
    try {
      await api.patch(`/network/connections/${profile.relationship.id}/respond`, { status })
      const { data } = await api.get(`/profiles/${userId}`)
      setProfile(data.data)
      toast.success(status === 'ACCEPTED' ? 'Connection accepted.' : 'Request declined.')
    } catch (requestError) {
      toast.error(requestError.response?.data?.error || 'Could not update this request.')
    }
  }

  async function mentorship() {
    const message = window.prompt('What would you like guidance with?')
    if (!message) return
    try {
      await api.post(`/network/mentorships/${profile.id}`, { message })
      toast.success('Mentorship request sent.')
    } catch (requestError) {
      toast.error(requestError.response?.data?.error || 'Mentorship request could not be sent.')
    }
  }

  if (failedUserId === userId && profile?.id !== userId) {
    return (
      <main className="directory-page container">
        <Card>
          <div className="profile-error">
            <h1>Profile unavailable</h1>
            <p>This profile may be private or the account may no longer exist.</p>
            <Button variant="secondary" onClick={() => navigate(-1)}>Go back</Button>
          </div>
        </Card>
      </main>
    )
  }
  if (!profile || profile.id !== userId) {
    return (
      <main className="directory-page container">
        <Card className="profile-loading"><span className="button-spinner" /></Card>
      </main>
    )
  }

  const verified = Boolean(profile.alumniVerified)
  const canMessage = profile.relationship?.status === 'ACCEPTED'

  return (
    <main className="profile-page container page-enter">
      <Link className="profile-back" to="/dashboard"><ArrowLeft size={15} /> Back to community</Link>
      <Card className="profile-hero">
        <div
          className="profile-hero__cover"
          style={
            profile.coverImageUrl
              ? { backgroundImage: `linear-gradient(90deg, rgb(16 43 80 / 45%), rgb(16 43 80 / 5%)), url("${profile.coverImageUrl}")` }
              : undefined
          }
        />
        <div className="profile-hero__main">
          <div className="profile-avatar-wrap">
            <Avatar name={profile.name} src={profile.profileImageUrl} size="xlarge" />
            {isOwn && (
              <button
                type="button"
                className="profile-avatar-edit"
                aria-label="Edit profile picture"
                title="Change or remove profile picture"
                onClick={openAvatarModal}
              >
                <Camera size={16} />
              </button>
            )}
          </div>
          <div className="profile-hero__identity">
            <div className="profile-hero__name">
              <h1>{profile.name}</h1>
              <RoleBadge role={profile.role} />
              {verified && (
                <Badge tone="blue"><ShieldCheck size={12} /> Verified identity</Badge>
              )}
            </div>
            <p>{profile.headline || `${profile.role === 'ALUMNI' ? 'Alumni' : profile.role === 'STAFF' ? 'Staff' : 'Student'} at ${brandName}`}</p>
            <small>{[profile.department, profile.workingField, profile.graduationYear && `Class of ${profile.graduationYear}`, profile.location].filter(Boolean).join(' · ')}</small>
          </div>
          <div className="profile-hero__actions">
            {isOwn ? (
              <>
                <Button variant="secondary" onClick={openAvatarModal}>
                  <Camera size={15} /> {profile.profileImageUrl ? 'Change photo' : 'Add photo'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    setEditing((value) => {
                      const next = !value
                      if (next) {
                        setForm({
                          ...profile,
                          skillsInput: Array.isArray(profile.skills) ? profile.skills.join(', ') : '',
                        })
                      }
                      return next
                    })
                  }
                >
                  <UserRound size={15} /> {editing ? 'Cancel edit' : 'Edit profile'}
                </Button>
              </>
            ) : (
              <>
                {profile.relationship?.status === 'PENDING' && profile.relationship.senderId !== currentUser.id ? (
                  <>
                    <Button onClick={() => respondToRequest('ACCEPTED')}><Check size={15} /> Accept request</Button>
                    <Button variant="secondary" onClick={() => respondToRequest('REJECTED')}>Decline</Button>
                  </>
                ) : profile.relationship?.status === 'PENDING' && profile.relationship.senderId === currentUser.id ? (
                  <Button
                    variant="secondary"
                    onClick={cancelConnectionRequest}
                    disabled={connecting}
                    title="Click to cancel connection request"
                  >
                    <Clock size={15} /> {connecting ? 'Cancelling...' : 'Requested'}
                  </Button>
                ) : profile.relationship?.status === 'ACCEPTED' ? (
                  <div className="profile-connection-menu" ref={connectionMenuRef}>
                    <Button
                      variant="secondary"
                      type="button"
                      aria-expanded={connectionMenuOpen}
                      onClick={() => setConnectionMenuOpen((open) => !open)}
                    >
                      <Check size={15} /> Connected <ChevronDown size={14} />
                    </Button>
                    {connectionMenuOpen && (
                      <div className="profile-connection-menu__popup" role="menu">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setConnectionMenuOpen(false)
                            setRemoveModalOpen(true)
                          }}
                        >
                          <UserMinus size={15} /> Remove connection
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <Button onClick={connect} disabled={connecting}>
                    <UsersRound size={15} /> {connecting ? 'Requesting...' : 'Connect'}
                  </Button>
                )}
                <Button variant="secondary" onClick={() => navigate(`/messages?userId=${profile.id}`)}>
                  <MessageCircle size={15} /> {canMessage ? 'Message' : 'Message request'}
                </Button>
                {profile.role === 'ALUMNI' && (
                  <Button variant="secondary" onClick={mentorship}>
                    <HeartHandshake size={15} /> Ask to mentor
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
        <div className="profile-hero__stats">
          <span><strong>{profile.counts.posts}</strong> posts</span>
          {isOwn ? (
            <Link to="/alumni?tab=connections" className="text-link">
              <strong>{profile.counts.connections}</strong> connections
            </Link>
          ) : (
            <span><strong>{profile.counts.connections}</strong> connections</span>
          )}
          <span><strong>{profile.role === 'ALUMNI' ? 'Alumni' : profile.role.toLowerCase()}</strong> member</span>
        </div>
      </Card>

      {editing && isOwn && (
        <Card className="profile-edit">
          <div className="profile-edit__heading">
            <div>
              <p className="section-heading__eyebrow">Your information</p>
              <h2>Update your profile</h2>
            </div>
            <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
          <form className="profile-edit__form" onSubmit={saveProfile}>
            <Input label="Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={100} required />
            <Input label="Professional headline" value={form.headline || ''} onChange={(e) => setForm({ ...form, headline: e.target.value })} maxLength={180} placeholder="e.g. Product designer at Acme" />
            <label className="profile-textarea">
              <span>About</span>
              <textarea value={form.bio || ''} onChange={(e) => setForm({ ...form, bio: e.target.value })} maxLength={3000} rows={4} placeholder="Share a little about your work, interests and goals." />
            </label>
            <div className="profile-edit__row">
              <Input
                label="Department"
                list="profile-department-options"
                value={form.department || ''}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                maxLength={120}
                placeholder="e.g. CSE, IT, ECE, AI & DS"
              />
              <datalist id="profile-department-options">
                {STANDARD_DEPARTMENTS.map((dept) => <option key={dept} value={dept} />)}
              </datalist>
              <Input
                label="Working field"
                list="profile-working-field-options"
                value={form.workingField || ''}
                onChange={(e) => setForm({ ...form, workingField: e.target.value })}
                maxLength={120}
                placeholder="e.g. Data Science, Software Development"
              />
              <datalist id="profile-working-field-options">
                {STANDARD_WORKING_FIELDS.map((field) => <option key={field} value={field} />)}
              </datalist>
            </div>
            <div className="profile-edit__row">
              <Input label="Graduation year" type="number" min={1950} max={new Date().getFullYear() + 8} value={form.graduationYear || ''} onChange={(e) => setForm({ ...form, graduationYear: e.target.value })} />
              <Input
                label="Skills (comma-separated)"
                value={form.skillsInput ?? (Array.isArray(form.skills) ? form.skills.join(', ') : '')}
                onChange={(e) => setForm({ ...form, skillsInput: e.target.value })}
                maxLength={400}
                placeholder="e.g. Python, React, Cloud Architecture"
              />
            </div>
            <div className="profile-edit__row">
              <Input label="Company" value={form.company || ''} onChange={(e) => setForm({ ...form, company: e.target.value })} maxLength={120} />
              <Input label="Job title" value={form.jobTitle || ''} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} maxLength={120} />
            </div>
            <div className="profile-edit__row">
              <Input label="Location" value={form.location || ''} onChange={(e) => setForm({ ...form, location: e.target.value })} maxLength={120} />
              <Input label="Website" type="url" value={form.website || ''} onChange={(e) => setForm({ ...form, website: e.target.value })} maxLength={500} />
            </div>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : <><Save size={15} /> Save changes</>}</Button>
          </form>
        </Card>
      )}

      <div className="profile-content">
        <Card className="profile-about">
          <div className="profile-section-title">
            <h2>About</h2>
            {profile.website && <a href={profile.website} target="_blank" rel="noreferrer">Personal website <ArrowLeft size={13} /></a>}
          </div>
          <p>{profile.bio || 'This member has not added an introduction yet.'}</p>
        </Card>
        <Card className="profile-about">
          <div className="profile-section-title">
            <h2>Education and work</h2>
            <GraduationCap size={17} />
          </div>
          <div className="profile-detail">
            {profile.department && <p><GraduationCap size={15} /> {profile.department}{profile.graduationYear ? ` · Class of ${profile.graduationYear}` : ''}</p>}
            {(profile.workingField || profile.company || profile.jobTitle) && (
              <p>
                <BriefcaseBusiness size={15} />{' '}
                {[
                  [profile.jobTitle, profile.company].filter(Boolean).join(' at '),
                  profile.workingField,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            {profile.location && <p><MapPin size={15} /> {profile.location}</p>}
            {Array.isArray(profile.skills) && profile.skills.length > 0 && (
              <div className="profile-skills-list" aria-label="Skills">
                {profile.skills.map((skill) => (
                  <span key={skill} className="profile-skill-chip">{skill}</span>
                ))}
              </div>
            )}
            {!profile.department && !profile.workingField && !profile.company && !profile.location && (!profile.skills || profile.skills.length === 0) && (
              <p className="muted">Education and career details have not been added.</p>
            )}
          </div>
        </Card>
      </div>

      <Modal open={removeModalOpen} onClose={() => !removingConnection && setRemoveModalOpen(false)} title="Remove connection">
        <div className="confirm-dialog">
          <p>
            Remove <strong>{profile.name}</strong> from your connections? Neither member will be able to send new messages unless you connect again. Your existing chat history will be preserved.
          </p>
          <div className="confirm-dialog__actions">
            <Button
              type="button"
              variant="secondary"
              disabled={removingConnection}
              onClick={() => setRemoveModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={removingConnection}
              onClick={confirmRemoveConnection}
            >
              {removingConnection ? 'Removing…' : 'Remove connection'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={avatarModalOpen} onClose={closeAvatarModal} title="Profile picture">
        <div className="avatar-modal">
          <div className="avatar-modal__preview">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Selected profile picture preview"
                style={{ transform: `scale(${zoom})` }}
              />
            ) : (
              <Avatar name={profile.name} src={profile.profileImageUrl} size="xlarge" />
            )}
          </div>

          {previewUrl && (
            <label className="avatar-modal__zoom">
              <span>Square crop zoom ({zoom.toFixed(1)}x)</span>
              <input
                type="range"
                min="1"
                max="2"
                step="0.05"
                value={zoom}
                onChange={(event) => setZoom(Number(event.target.value))}
                disabled={avatarUploading}
              />
            </label>
          )}

          <p className="avatar-modal__hint">JPG, PNG, or WebP images up to 5 MB. Centered square crop applied.</p>

          {avatarUploading && (
            <div className="composer-progress" role="status">
              <span>Uploading… {avatarProgress}%</span>
              <div className="progress-track"><i style={{ width: `${avatarProgress}%` }} /></div>
            </div>
          )}

          {avatarError && <p className="auth-error" role="alert">{avatarError}</p>}

          <input
            ref={avatarInputRef}
            type="file"
            className="sr-only"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Choose profile picture file"
            onChange={handleAvatarFilePick}
          />

          <div className="avatar-modal__actions">
            <Button
              variant="secondary"
              disabled={avatarUploading}
              onClick={() => avatarInputRef.current?.click()}
            >
              <Upload size={15} /> {previewUrl || profile.profileImageUrl ? 'Choose photo' : 'Select photo'}
            </Button>
            {previewUrl && (
              <Button disabled={avatarUploading} onClick={saveAvatar}>
                {avatarUploading ? 'Saving…' : <><Save size={15} /> Save picture</>}
              </Button>
            )}
            {profile.profileImageUrl && !avatarUploading && (
              <Button variant="danger" onClick={removeAvatar}>
                <Trash2 size={15} /> Remove
              </Button>
            )}
          </div>
        </div>
      </Modal>
    </main>
  )
}

export default ProfilePage
