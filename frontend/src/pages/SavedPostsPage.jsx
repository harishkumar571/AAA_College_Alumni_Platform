import { Bookmark } from 'lucide-react'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import PostCard from '../components/feed/PostCard.jsx'
import Skeleton from '../components/ui/Skeleton.jsx'
import { useAuth } from '../hooks/useAuth.js'
import api from '../services/api.js'

function SavedPostsPage() {
  const { user } = useAuth()
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  useEffect(() => { api.get('/posts/saved').then(({ data }) => setPosts(data.data ?? [])).catch(() => toast.error('Saved posts could not be loaded.')).finally(() => setLoading(false)) }, [])
  return <main className="saved-page container"><div className="directory-hero"><p className="section-heading__eyebrow">Your collection</p><h1>Saved posts</h1><p>Keep useful conversations close for later.</p></div><div className="saved-list">{loading ? <Card><Skeleton height={160} /></Card> : posts.length ? posts.map((item) => <PostCard key={item.id} post={item.post} currentUser={user} onChange={(action) => { if (action === 'deleted') setPosts((current) => current.filter((entry) => entry.id !== item.id)) }} />) : <Card><EmptyState icon={Bookmark} title="Nothing saved yet" description="Save a post from your feed and it will be here when you need it." /></Card>}</div></main>
}

export default SavedPostsPage
