import { brandName } from '../../brand.js'
import {
  ArrowUpRight,
  Bookmark,
  BriefcaseBusiness,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flag,
  Heart,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Share2,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import Avatar from '../ui/Avatar.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import RoleBadge from '../ui/RoleBadge.jsx'
import api from '../../services/api.js'

const URL_PATTERN = /(https?:\/\/[^\s<>"']+)/g

const CATEGORY_META = {
  NORMAL: { label: 'Community', tone: 'neutral' },
  JOB: { label: 'Job', tone: 'green' },
  INTERNSHIP: { label: 'Internship', tone: 'amber' },
  EVENT: { label: 'Event', tone: 'blue' },
  WEBINAR: { label: 'Webinar', tone: 'blue' },
  HACKATHON: { label: 'Hackathon', tone: 'amber' },
  MEDIA: { label: 'Media', tone: 'neutral' },
}

function renderPostBodyWithLinks(text) {
  if (!text) return null
  return text.split(URL_PATTERN).map((part, index) => {
    if (/^https?:\/\//i.test(part)) {
      return (
        <a key={index} href={part} target="_blank" rel="noopener noreferrer">
          {part}
        </a>
      )
    }
    return part
  })
}

function formatAuthorRole(role) {
  if (role === 'ALUMNI') return 'Alumni'
  if (role === 'STUDENT') return 'Student'
  if (role === 'STAFF') return 'Staff'
  if (role === 'ADMIN') return 'Admin'
  return role?.toLowerCase() || ''
}

function PostCard({ post, currentUser, onChange }) {
  const [liked, setLiked] = useState(Boolean(post.likedByMe))
  const [saved, setSaved] = useState(Boolean(post.savedByMe))
  const [likeCount, setLikeCount] = useState(post._count?.likes ?? 0)
  const [liking, setLiking] = useState(false)
  const [savingPost, setSavingPost] = useState(false)
  const [likePop, setLikePop] = useState(false)
  const [savePop, setSavePop] = useState(false)
  const [commentCount, setCommentCount] = useState(post._count?.comments ?? 0)
  const [comments, setComments] = useState(null)
  const [commentText, setCommentText] = useState('')
  const [sending, setSending] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState(post.title || '')
  const [editBody, setEditBody] = useState(post.body || '')
  const [savingEdit, setSavingEdit] = useState(false)
  const [lightboxIndex, setLightboxIndex] = useState(null)

  const imageMedia = (post.media || []).filter((item) => item.type === 'IMAGE')
  const videoMedia = (post.media || []).find((item) => item.type === 'VIDEO') || null

  useEffect(() => {
    if (lightboxIndex === null) return undefined
    function handleKey(event) {
      if (event.key === 'Escape') setLightboxIndex(null)
      if (event.key === 'ArrowRight' && imageMedia.length > 1) {
        setLightboxIndex((idx) => (idx + 1) % imageMedia.length)
      }
      if (event.key === 'ArrowLeft' && imageMedia.length > 1) {
        setLightboxIndex((idx) => (idx - 1 + imageMedia.length) % imageMedia.length)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [lightboxIndex, imageMedia.length])

  const isOwner = currentUser?.id === post.authorId
  const canEdit = isOwner && ['ALUMNI', 'STAFF'].includes(currentUser?.role)
  const canDelete = isOwner
  const publishedAt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(post.createdAt),
  )
  const roleLabel = formatAuthorRole(post.author.role)
  const profileSub = [roleLabel, post.author.headline || post.author.department, publishedAt]
    .filter(Boolean)
    .join(' · ')
  const categoryInfo = CATEGORY_META[post.category] || { label: post.category, tone: 'neutral' }

  async function toggleLike() {
    if (liking) return
    const prevLiked = liked
    const prevCount = likeCount
    const nextLiked = !prevLiked
    setLiked(nextLiked)
    setLikeCount(Math.max(0, prevCount + (nextLiked ? 1 : -1)))
    setLikePop(true)
    setTimeout(() => setLikePop(false), 210)
    setLiking(true)
    try {
      await api.get('/auth/csrf')
      const { data } = await api.post(`/posts/${post.id}/likes`)
      const serverLiked = Boolean(data.data?.liked)
      if (serverLiked !== nextLiked) {
        setLiked(serverLiked)
        setLikeCount(Math.max(0, prevCount + (serverLiked ? 1 : -1)))
      }
    } catch {
      setLiked(prevLiked)
      setLikeCount(prevCount)
      toast.error('Could not update your reaction.')
    } finally {
      setLiking(false)
    }
  }

  async function toggleSaved() {
    if (savingPost) return
    const prevSaved = saved
    const nextSaved = !prevSaved
    setSaved(nextSaved)
    setSavePop(true)
    setTimeout(() => setSavePop(false), 210)
    setSavingPost(true)
    try {
      await api.get('/auth/csrf')
      const { data } = await api.post(`/posts/${post.id}/save`)
      const serverSaved = Boolean(data.data?.saved)
      setSaved(serverSaved)
      toast.success(serverSaved ? 'Post saved.' : 'Post removed from saved.')
    } catch {
      setSaved(prevSaved)
      toast.error('Could not save this post.')
    } finally {
      setSavingPost(false)
    }
  }

  async function savePostEdit(event) {
    event.preventDefault()
    if (!editBody.trim() || savingEdit) return
    setSavingEdit(true)
    try {
      await api.get('/auth/csrf')
      const { data } = await api.patch(`/posts/${post.id}`, {
        title: editTitle.trim() ? editTitle.trim() : null,
        body: editBody.trim(),
      })
      setEditing(false)
      setMenuOpen(false)
      toast.success('Post updated.')
      onChange?.('updated', data.data)
    } catch (error) {
      toast.error(error.response?.data?.error || 'Could not update this post.')
    } finally {
      setSavingEdit(false)
    }
  }

  async function showComments() {
    if (comments !== null) {
      setComments(null)
      return
    }
    try {
      const { data } = await api.get(`/posts/${post.id}/comments`)
      setComments(data.data)
      setCommentCount(data.data.length)
    } catch {
      toast.error('Comments could not be loaded.')
    }
  }

  async function submitComment(event) {
    event.preventDefault()
    if (!commentText.trim()) return
    setSending(true)
    try {
      const { data } = await api.post(`/posts/${post.id}/comments`, { body: commentText.trim() })
      setComments((current) => [...(current ?? []), data.data])
      setCommentCount((count) => count + 1)
      setCommentText('')
      onChange?.('comment')
    } catch {
      toast.error('Your comment could not be added.')
    } finally {
      setSending(false)
    }
  }

  async function sharePost() {
    const url = `${window.location.origin}/dashboard#post-${post.id}`
    try {
      if (navigator.share) {
        await navigator.share({
          title: post.title || `A post from ${brandName}`,
          text: (post.body || '').slice(0, 160),
          url,
        })
      } else {
        await navigator.clipboard.writeText(url)
        toast.success('Link copied.')
      }
    } catch (error) {
      if (error.name !== 'AbortError') toast.error('Could not share this post.')
    }
  }

  async function report() {
    const reason = window.prompt('Briefly tell us why this post should be reviewed:')
    if (!reason) return
    try {
      await api.post(`/posts/${post.id}/reports`, { reason })
      toast.success('Your report was sent to college staff.')
    } catch {
      toast.error('The report could not be sent.')
    }
  }

  async function remove() {
    if (!window.confirm('Delete this post? This cannot be undone.')) return
    try {
      await api.delete(`/posts/${post.id}`)
      toast.success('Post deleted.')
      onChange?.('deleted')
    } catch {
      toast.error('The post could not be deleted.')
    }
  }

  const activeLightboxMedia = lightboxIndex !== null ? imageMedia[lightboxIndex] : null

  return (
    <article id={`post-${post.id}`} className="post-card card">
      <header className="post-card__header">
        <Link className="post-author" to={`/profile/${post.author.id}`}>
          <Avatar name={post.author.name} src={post.author.profileImageUrl} size="medium" />
          <span>
            <strong style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
              <span>{post.author.name}</span>
              <RoleBadge role={post.author.role} />
              {post.author.alumniVerified && (
                <span className="verified-mark" title="Verified college identity">✓</span>
              )}
            </strong>
            <small>{profileSub}</small>
          </span>
        </Link>
        <div className="post-card__right">
          <Badge tone={categoryInfo.tone}>{categoryInfo.label}</Badge>
          <div className="post-menu">
            <button
              className="icon-button"
              type="button"
              aria-label="Post options"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <MoreHorizontal size={18} />
            </button>
            {menuOpen && (
              <div className="post-menu__popup">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditTitle(post.title || '')
                      setEditBody(post.body || '')
                      setEditing(true)
                      setMenuOpen(false)
                    }}
                  >
                    <Pencil size={15} /> Edit post
                  </button>
                )}
                {canDelete && (
                  <button type="button" onClick={remove}>
                    <Trash2 size={15} /> Delete post
                  </button>
                )}
                {!isOwner && (
                  <button type="button" onClick={report}>
                    <Flag size={15} /> Report post
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {editing ? (
        <form className="post-edit-form" onSubmit={savePostEdit}>
          <input
            aria-label="Post title"
            placeholder="Title (optional)"
            maxLength={180}
            value={editTitle}
            onChange={(event) => setEditTitle(event.target.value)}
          />
          <textarea
            aria-label="Post text"
            rows={4}
            maxLength={5000}
            required
            value={editBody}
            onChange={(event) => setEditBody(event.target.value)}
          />
          <div className="post-edit-form__actions">
            <Button type="button" variant="secondary" size="small" onClick={() => setEditing(false)}>Cancel</Button>
            <Button type="submit" size="small" disabled={savingEdit || !editBody.trim()}>
              {savingEdit ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </form>
      ) : (
        <>
          {post.title && <h2 className="post-title">{post.title}</h2>}
          {post.body && <p className="post-body">{renderPostBodyWithLinks(post.body)}</p>}
        </>
      )}

      {post.linkedEvent && (
        <div className="post-opportunity">
          <div className="post-opportunity__info">
            <strong><CalendarDays size={15} /> {post.linkedEvent.title}</strong>
            <small>
              {new Date(post.linkedEvent.startsAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
              {' · '}
              <MapPin size={13} /> {post.linkedEvent.location || 'Online'}
            </small>
          </div>
          <div className="post-opportunity__actions">
            {post.linkedEvent.registrationUrl && (
              <a className="button button--outline button--small" href={post.linkedEvent.registrationUrl} target="_blank" rel="noreferrer">
                Event Link <ArrowUpRight size={14} />
              </a>
            )}
            <Link className="text-link" to="/events">View in Events →</Link>
          </div>
        </div>
      )}

      {post.linkedJob && (
        <div className="post-opportunity">
          <div className="post-opportunity__info">
            <strong><BriefcaseBusiness size={15} /> {post.linkedJob.title}</strong>
            <small>
              {post.linkedJob.company}
              {post.linkedJob.location ? ` · ${post.linkedJob.location}` : ''}
              {post.linkedJob.employmentType ? ` · ${post.linkedJob.employmentType}` : ''}
            </small>
          </div>
          <div className="post-opportunity__actions">
            {post.linkedJob.applicationUrl && (
              <a className="button button--outline button--small" href={post.linkedJob.applicationUrl} target="_blank" rel="noreferrer">
                Apply <ArrowUpRight size={14} />
              </a>
            )}
            <Link className="text-link" to="/jobs">View in Jobs →</Link>
          </div>
        </div>
      )}

      {imageMedia.length > 0 && (
        <div className={`post-gallery post-gallery--${Math.min(imageMedia.length, 4)}`}>
          {imageMedia.map((media, idx) => (
            <button
              key={media.id}
              type="button"
              className="post-gallery__item"
              aria-label={`View image ${idx + 1} of ${imageMedia.length}`}
              onClick={() => setLightboxIndex(idx)}
            >
              <img
                src={media.url}
                alt={post.title ? `${post.title} attachment ${idx + 1}` : `Post photo ${idx + 1}`}
                loading="lazy"
              />
            </button>
          ))}
        </div>
      )}

      {videoMedia && (
        <div className="post-video-wrap">
          <video
            className="post-video"
            controls
            preload="none"
            playsInline
            poster={videoMedia.posterUrl || undefined}
          >
            <source src={videoMedia.url} type={videoMedia.contentType || undefined} />
          </video>
        </div>
      )}

      <div className="post-counts">
        <span>{likeCount ? `${likeCount} ${likeCount === 1 ? 'reaction' : 'reactions'}` : 'Be the first to react'}</span>
        <button type="button" onClick={showComments}>
          {commentCount} {commentCount === 1 ? 'comment' : 'comments'}
        </button>
      </div>
      <div className="post-actions">
        <button
          className={`post-action${liked ? ' post-action--liked' : ''}${likePop ? ' post-action--pop' : ''}`}
          type="button"
          aria-pressed={liked}
          disabled={liking}
          onClick={toggleLike}
        >
          <Heart
            size={17}
            className="post-action__icon"
            fill={liked ? 'currentColor' : 'none'}
          />{' '}
          {liked ? 'Liked' : 'Like'}
        </button>
        <button className="post-action" type="button" onClick={showComments}>
          <MessageCircle size={17} /> Comment
        </button>
        <button className="post-action" type="button" onClick={sharePost}>
          <Share2 size={17} /> Share
        </button>
        <button
          className={`post-action${saved ? ' post-action--saved' : ''}${savePop ? ' post-action--pop' : ''}`}
          type="button"
          aria-pressed={saved}
          disabled={savingPost}
          onClick={toggleSaved}
        >
          <Bookmark
            size={17}
            className="post-action__icon"
            fill={saved ? 'currentColor' : 'none'}
          />{' '}
          {saved ? 'Saved' : 'Save'}
        </button>
      </div>
      {comments !== null && (
        <div className="post-comments">
          <form className="comment-form" onSubmit={submitComment}>
            <Avatar name={currentUser.name} src={currentUser.profileImageUrl} size="small" />
            <input
              aria-label="Write a comment"
              value={commentText}
              onChange={(event) => setCommentText(event.target.value)}
              placeholder="Add to the conversation..."
              maxLength={2000}
            />
            <button type="submit" disabled={sending || !commentText.trim()}>
              {sending ? '...' : 'Send'}
            </button>
          </form>
          {comments.length === 0 ? (
            <p className="no-comments">No comments yet. Start a thoughtful conversation.</p>
          ) : (
            comments.map((comment) => (
              <div className="comment-item" key={comment.id}>
                <Avatar name={comment.author.name} src={comment.author.profileImageUrl} size="small" />
                <div>
                  <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span>{comment.author.name}</span>
                    <RoleBadge role={comment.author.role} />
                  </strong>
                  <p>{comment.body}</p>
                  <small>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(comment.createdAt))}</small>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeLightboxMedia && (
        <div
          className="media-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Expanded image viewer"
          onClick={() => setLightboxIndex(null)}
        >
          <div className="media-lightbox__frame" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              className="media-lightbox__close"
              aria-label="Close image viewer"
              onClick={() => setLightboxIndex(null)}
            >
              <X size={20} />
            </button>
            <img
              src={activeLightboxMedia.url}
              alt={post.title ? `${post.title} expanded` : 'Expanded post image'}
            />
            {imageMedia.length > 1 && (
              <div className="media-lightbox__nav">
                <button
                  type="button"
                  aria-label="Previous image"
                  onClick={() => setLightboxIndex((idx) => (idx - 1 + imageMedia.length) % imageMedia.length)}
                >
                  <ChevronLeft size={18} />
                </button>
                <span>{lightboxIndex + 1} of {imageMedia.length}</span>
                <button
                  type="button"
                  aria-label="Next image"
                  onClick={() => setLightboxIndex((idx) => (idx + 1) % imageMedia.length)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </article>
  )
}

export default PostCard
