import CollegeBrand from './CollegeBrand.jsx'
import {
  ArrowUpRight,
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  Home,
  Info,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Newspaper,
  Search,
  Sun,
  UsersRound,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import Avatar from '../ui/Avatar.jsx'
import { useAuth } from '../../hooks/useAuth.js'
import { useTheme } from '../../hooks/useTheme.js'
import api from '../../services/api.js'

const publicLinks = [
  ['Home', '/', Home],
  ['About', '/about', Info],
  ['Alumni', '/alumni', UsersRound],
  ['Events', '/events', CalendarDays],
  ['Jobs', '/jobs', BriefcaseBusiness],
]

const memberLinks = [
  ['Home', '/', Home],
  ['Feed', '/dashboard', Newspaper],
  ['Network', '/alumni', UsersRound],
  ['Jobs', '/jobs', BriefcaseBusiness],
  ['Events', '/events', CalendarDays],
  ['About', '/about', Info],
]

function NavbarSearch({ initialQuery, onNavigate }) {
  const [searchQuery, setSearchQuery] = useState(initialQuery)
  const location = useLocation()
  const navigate = useNavigate()

  function handleSearchSubmit(event) {
    event.preventDefault()
    const trimmed = searchQuery.trim()
    const targetPath = location.pathname === '/jobs' ? '/jobs' : '/alumni'
    navigate(trimmed ? `${targetPath}?search=${encodeURIComponent(trimmed)}` : targetPath)
    onNavigate()
  }

  return (
    <form className="nav-search" role="search" onSubmit={handleSearchSubmit}>
      <Search size={16} aria-hidden="true" />
      <input
        type="search"
        aria-label="Search alumni, staff, and jobs"
        placeholder="Search alumni, jobs..."
        value={searchQuery}
        onChange={(event) => setSearchQuery(event.target.value)}
      />
    </form>
  )
}

function PrimaryNavigation() {
  const [isOpen, setIsOpen] = useState(false)
  const menuButton = useRef(null)
  const location = useLocation()
  const { theme, toggleTheme } = useTheme()
  const { user, logout } = useAuth()
  const [unread, setUnread] = useState(0)
  const [unreadMessages, setUnreadMessages] = useState(0)
  const linkClass = ({ isActive }) => `nav-link${isActive ? ' nav-link--active' : ''}`
  const utilityLinkClass = (path) => `nav-utility${location.pathname === path ? ' nav-utility--active' : ''}`
  const closeMenu = () => setIsOpen(false)
  const currentSearch = new URLSearchParams(location.search).get('search') || ''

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

  const navItems = user ? memberLinks : publicLinks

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
        <div className="site-header__left">
          <CollegeBrand onClick={closeMenu} />
          <NavbarSearch key={currentSearch} initialQuery={currentSearch} onNavigate={closeMenu} />
        </div>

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
            {navItems.map(([label, to, IconComponent], index) => {
              const NavIcon = IconComponent
              return (
                <NavLink className={linkClass} end={index === 0} key={to} to={to} onClick={closeMenu}>
                  <NavIcon size={18} aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              )
            })}
          </div>
          <div className="site-nav__actions">
            {user ? (
              <>
                <Link
                  className={utilityLinkClass('/messages')}
                  to="/messages"
                  aria-label={`Messages${unreadMessages ? `, ${unreadMessages} unread` : ''}`}
                  title="Messaging"
                  onClick={closeMenu}
                >
                  <span className="nav-icon-wrap">
                    <MessageCircle size={18} aria-hidden="true" />
                    {unreadMessages > 0 && <b>{unreadMessages > 9 ? '9+' : unreadMessages}</b>}
                  </span>
                  <span>Messaging</span>
                </Link>
                <Link
                  className={utilityLinkClass('/notifications')}
                  to="/notifications"
                  aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
                  title="Notifications"
                  onClick={closeMenu}
                >
                  <span className="nav-icon-wrap">
                    <Bell size={18} aria-hidden="true" />
                    {unread > 0 && <b>{unread > 9 ? '9+' : unread}</b>}
                  </span>
                  <span>Notifications</span>
                </Link>
                <Link
                  className={`nav-user${location.pathname === `/profile/${user.id}` ? ' nav-user--active' : ''}`}
                  to={`/profile/${user.id}`}
                  onClick={closeMenu}
                >
                  <Avatar name={user.name} src={user.profileImageUrl} size="small" className="nav-user__avatar" />
                  <span>Me</span>
                </Link>
                <button
                  className="icon-button theme-toggle"
                  type="button"
                  onClick={toggleTheme}
                  aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                  title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                >
                  {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
                </button>
                <button className="nav-logout" type="button" onClick={handleLogout} title="Log out" aria-label="Log out">
                  <LogOut size={16} aria-hidden="true" />
                  <span>Log out</span>
                </button>
              </>
            ) : (
              <>
                <button
                  className="icon-button theme-toggle"
                  type="button"
                  onClick={toggleTheme}
                  aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                  title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
                >
                  {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
                </button>
                <Link className="nav-login button button--ghost button--small" to="/login" onClick={closeMenu}>Sign in</Link>
                <Link className="button button--outline button--small nav-join" to="/join" onClick={closeMenu}>
                  Join now <ArrowUpRight size={14} />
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
