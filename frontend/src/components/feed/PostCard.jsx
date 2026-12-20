import { brandName } from '../../brand.js'
import { Bookmark, Flag, MessageCircle, MoreHorizontal, Share2, ThumbsUp, Trash2 } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import Avatar from '../ui/Avatar.jsx'
import api from '../../services/api.js'

function PostCard({ post, currentUser, onChange }) {
  const [liked, setLiked] = useState(post.likedByMe)
  const [saved, setSaved] = useState(post.savedByMe)
  const [likeCount, setLikeCount] = useState(post._count?.likes ?? 0)
  const [comments, setComments] = useState(null)
  const [commentText, setCommentText] = useState('')
  const [sending, setSending] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const canModerate = ['STAFF', 'ADMIN'].includes(currentUser?.role)
  const canDelete = canModerate || currentUser?.id === post.authorId
  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(post.createdAt))

  async function toggleLike() {
    try {
      const { data } = await api.post(`/posts/${post.id}/likes`)
      setLiked(data.data.liked)
      setLikeCount((count) => count + (data.data.liked ? 1 : -1))
    } catch { toast.error('Could not update your reaction.') }
  }

  async function toggleSaved() {
    try {
      const { data } = await api.post(`/posts/${post.id}/save`)
      setSaved(data.data.saved)
      toast.success(data.data.saved ? 'Post saved.' : 'Post removed from saved.')
    } catch { toast.error('Could not save this post.') }
  }

  async function showComments() {
    if (comments !== null) { setComments(null); return }
    try { const { data } = await api.get(`/posts/${post.id}/comments`); setComments(data.data) } catch { toast.error('Comments could not be loaded.') }
  }

  async function submitComment(event) {
    event.preventDefault()
    if (!commentText.trim()) return
    setSending(true)
    try {
      const { data } = await api.post(`/posts/${post.id}/comments`, { body: commentText.trim() })
      setComments((current) => [...(current ?? []), data.data])
      setCommentText('')
      onChange?.('comment')
    } catch { toast.error('Your comment could not be added.') } finally { setSending(false) }
  }

  async function sharePost() {
    const url = `${window.location.origin}/dashboard#post-${post.id}`
    try {
      if (navigator.share) await navigator.share({ title: post.title || `A post from ${brandName}`, text: post.body.slice(0, 160), url })
      else { await navigator.clipboard.writeText(url); toast.success('Link copied.') }
    } catch (error) { if (error.name !== 'AbortError') toast.error('Could not share this post.') }
  }

  async function report() {
    const reason = window.prompt('Briefly tell us why this post should be reviewed:')
    if (!reason) return
    try { await api.post(`/posts/${post.id}/reports`, { reason }); toast.success('Your report was sent to college staff.') } catch { toast.error('The report could not be sent.') }
  }

  async function remove() {
    if (!window.confirm('Delete this post? This cannot be undone.')) return
    try { await api.delete(`/posts/${post.id}`); toast.success('Post deleted.'); onChange?.('deleted') } catch { toast.error('The post could not be deleted.') }
  }

  return (
    <article id={`post-${post.id}`} className="post-card card">
      <header className="post-card__header">
        <Link className="post-author" to={`/profile/${post.author.id}`}>
          <Avatar name={post.author.name} src={post.author.profileImageUrl} size="medium" />
          <span><strong>{post.author.name}{post.author.role === 'ALUMNI' && post.author.alumniVerified && <span className="verified-mark" title="Verified alumni">✓</span>}</strong><small>{post.author.headline || post.author.department || (post.author.role === 'ALUMNI' ? 'Alumni' : post.author.role.toLowerCase())} · {date}</small></span>
        </Link>
        <div className="post-menu">
          <button className="icon-button" type="button" aria-label="Post options" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><MoreHorizontal size={18} /></button>
          {menuOpen && <div className="post-menu__popup">{canDelete && <button type="button" onClick={remove}><Trash2 size={15} /> Delete post</button>}{!canModerate && post.authorId !== currentUser?.id && <button type="button" onClick={report}><Flag size={15} /> Report post</button>}</div>}
        </div>
      </header>
      {post.title && <h2 className="post-title">{post.title}</h2>}
      <p className="post-body">{post.body}</p>
      {post.media?.map((media) => <img className="post-media" src={media.url} key={media.id} alt="Post attachment" loading="lazy" />)}
      <div className="post-counts"><span>{likeCount ? `${likeCount} ${likeCount === 1 ? 'reaction' : 'reactions'}` : 'Be the first to react'}</span><button type="button" onClick={showComments}>{post._count?.comments ?? 0} comments</button></div>
      <div className="post-actions">
        <button className={liked ? 'post-action post-action--active' : 'post-action'} type="button" onClick={toggleLike}><ThumbsUp size={17} /> Like</button>
        <button className="post-action" type="button" onClick={showComments}><MessageCircle size={17} /> Comment</button>
        <button className="post-action" type="button" onClick={sharePost}><Share2 size={17} /> Share</button>
        <button className={saved ? 'post-action post-action--active' : 'post-action'} type="button" onClick={toggleSaved}><Bookmark size={17} /> Save</button>
      </div>
      {comments !== null && <div className="post-comments">
        <form className="comment-form" onSubmit={submitComment}><Avatar name={currentUser.name} src={currentUser.profileImageUrl} size="small" /><input aria-label="Write a comment" value={commentText} onChange={(event) => setCommentText(event.target.value)} placeholder="Add to the conversation..." maxLength={2000} /><button type="submit" disabled={sending || !commentText.trim()}>{sending ? '...' : 'Send'}</button></form>
        {comments.length === 0 ? <p className="no-comments">No comments yet. Start a thoughtful conversation.</p> : comments.map((comment) => <div className="comment-item" key={comment.id}><Avatar name={comment.author.name} size="small" /><div><strong>{comment.author.name}</strong><p>{comment.body}</p><small>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(comment.createdAt))}</small></div></div>)}
      </div>}
    </article>
  )
}

export default PostCard
