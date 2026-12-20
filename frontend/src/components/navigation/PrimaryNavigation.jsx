import CollegeBrand from './CollegeBrand.jsx'
import { ArrowUpRight, Bell, LogOut, Menu, MessageCircle, Moon, Sun, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Link, NavLink, useLocation } from 'react-router-dom'
import Avatar from '../ui/Avatar.jsx'
import { useAuth } from '../../hooks/useAuth.js'
import { useTheme } from '../../hooks/useTheme.js'
import api from '../../services/api.js'

const publicLinks = [
  ['Home', '/'], ['About', '/about'], ['Alumni', '/alumni'], ['Events', '/events'], ['Jobs', '/jobs'],
]

function PrimaryNavigation() {
  const [isOpen, setIsOpen] = useState(false)
  const menuButton = useRef(null)
  const location = useLocation()
  const { theme, toggleTheme } = useTheme()
  const { user, logout } = useAuth()
  const [unread, setUnread] = useState(0)
  const [unreadMessages, setUnreadMessages] = useState(0)
  const linkClass = ({ isActive }) => `nav-link${isActive ? ' nav-link--active' : ''}`
  const closeMenu = () => setIsOpen(false)

  useEffect(() => {
    if (!user) return undefined
    let active = true
    const load = () => {
      api.get('/notifications', { params: { limit: 1 } })
        .then(({ data }) => { if (active) setUnread(data.unread ?? 0) })
        .catch(() => {})
      api.get('/network/messages/unread-count')
        .then(({ data }) => { if (active) setUnreadMessages(data.data?.unread ?? 0) })
        .catch(() => {})
    }
    load()
    const timer = setInterval(load, 20000)
    return () => { active = false; clearInterval(timer) }
  }, [user, location.pathname])

  async function handleLogout() {
    try { await logout(); closeMenu() } catch { toast.error('Could not log out right now.') }
  }

  return (
    <header
      className="site-header"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) closeMenu()
      }}
      onKeyDown={(event) => {
        if (isOpen && event.key === 'Escape') {
          closeMenu()
          menuButton.current?.focus()
        }
      }}
    >
      <div className="site-header__inner container">
        <CollegeBrand onClick={closeMenu} />
        <button
          ref={menuButton}
          className="icon-button nav-toggle"
          aria-controls="primary-navigation"
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Close menu' : 'Open menu'}
          onClick={() => setIsOpen((open) => !open)}
          type="button"
        >
          {isOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        <nav className={`site-nav${isOpen ? ' site-nav--open' : ''}`} id="primary-navigation" aria-label="Primary navigation" key={location.pathname}>
          <div className="site-nav__links">
            {publicLinks.map(([label, to], index) => (
              <NavLink className={linkClass} end={index === 0} key={to} to={to} onClick={closeMenu}>{label}</NavLink>
            ))}
          </div>
          <div className="site-nav__actions">
            <button
              className="icon-button theme-toggle"
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            {user ? (
              <>
                <Link className="nav-login" to="/dashboard" onClick={closeMenu}>My community</Link>
                <Link
                  className="nav-messages"
                  to="/messages"
                  aria-label={`Messages${unreadMessages ? `, ${unreadMessages} unread` : ''}`}
                  title="Messages"
                  onClick={closeMenu}
                >
                  <MessageCircle size={18} />
                  {unreadMessages > 0 && <span>{unreadMessages > 9 ? '9+' : unreadMessages}</span>}
                </Link>
                <Link
                  className="nav-notifications"
                  to="/notifications"
                  aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
                  title="Notifications"
                  onClick={closeMenu}
                >
                  <Bell size={18} />
                  {unread > 0 && <span>{unread > 9 ? '9+' : unread}</span>}
                </Link>
                <Link className="nav-user" to={`/profile/${user.id}`} onClick={closeMenu}>
                  <Avatar name={user.name} src={user.profileImageUrl} size="small" className="nav-user__avatar" />
                  <span>My profile</span>
                </Link>
                <button className="nav-logout" type="button" onClick={handleLogout}>
                  <LogOut size={15} /> Log out
                </button>
              </>
            ) : (
              <>
                <Link className="nav-login" to="/login" onClick={closeMenu}>Sign In</Link>
                <Link className="button button--primary button--small nav-join" to="/join" onClick={closeMenu}>
                  Join Network <ArrowUpRight size={15} />
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  )
}

export default PrimaryNavigation
