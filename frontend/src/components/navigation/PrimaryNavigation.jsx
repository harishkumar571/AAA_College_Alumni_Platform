import CollegeBrand from './CollegeBrand.jsx'
import {
  ArrowLeft,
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
  PlusSquare,
  Search,
  Sun,
  UsersRound,
  X,
} from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import toast from 'react-hot-toast'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import Avatar from '../ui/Avatar.jsx'
import RoleBadge from '../ui/RoleBadge.jsx'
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

function useGlobalSearch(user, initialQuery) {
  const [searchQuery, setSearchQuery] = useState(initialQuery)
  const [members, setMembers] = useState([])
  const [posts, setPosts] = useState([])
  const [searching, setSearching] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  useEffect(() => {
    const trimmed = searchQuery.trim()
    if (!trimmed) return undefined

    const controller = new AbortController()
    const timer = setTimeout(() => {
      setSearching(true)
      if (user) {
        api.get('/network/global-search', {
          params: { search: trimmed, limit: 6 },
          signal: controller.signal,
        })
          .then(({ data }) => {
            const payload = data.data ?? {}
            setMembers(payload.members ?? [])
            setPosts(payload.posts ?? [])
            setActiveIndex(-1)
          })
          .catch(() => {
            if (!controller.signal.aborted) {
              setMembers([])
              setPosts([])
            }
          })
          .finally(() => {
            if (!controller.signal.aborted) {
              setSearching(false)
            }
          })
      } else {
        api.get('/public/alumni', {
          params: { search: trimmed, limit: 8 },
          signal: controller.signal,
        })
          .then(({ data }) => {
            setMembers(data.data ?? [])
            setPosts([])
            setActiveIndex(-1)
          })
          .catch(() => {
            if (!controller.signal.aborted) {
              setMembers([])
              setPosts([])
            }
          })
          .finally(() => {
            if (!controller.signal.aborted) {
              setSearching(false)
            }
          })
      }
    }, 240)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [searchQuery, user])

  function updateQuery(nextVal) {
    setSearchQuery(nextVal)
    if (!nextVal.trim()) {
      setMembers([])
      setPosts([])
      setSearching(false)
      setActiveIndex(-1)
    }
  }

  return { searchQuery, updateQuery, members, posts, searching, activeIndex, setActiveIndex }
}

function formatMemberSubline(member) {
  const roleInfo = [member.jobTitle, member.company].filter(Boolean).join(' at ')
  return (
    [
      member.department,
      member.workingField,
      roleInfo || (!member.department && !member.workingField ? member.headline : null),
      member.graduationYear ? `Class of ${member.graduationYear}` : null,
    ]
      .filter(Boolean)
      .slice(0, 3)
      .join(' · ') || 'College community member'
  )
}

function formatPostSnippet(post) {
  const label = post.category === 'OTHERS' && post.customCategory
    ? post.customCategory
    : post.category === 'OTHERS'
      ? 'Others'
      : post.category
  const title = post.title || (post.body ? `${post.body.slice(0, 72)}${post.body.length > 72 ? '…' : ''}` : 'Community post')
  const meta = [label, post.author?.name, post.author?.department].filter(Boolean).join(' · ')
  return { title, meta }
}

function MemberSearchBox({
  initialQuery,
  user,
  onNavigate,
  className = '',
}) {
  const { searchQuery, updateQuery, members, posts, searching, activeIndex, setActiveIndex } =
    useGlobalSearch(user, initialQuery)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const containerRef = useRef(null)
  const inputRef = useRef(null)
  const listboxId = useId()
  const location = useLocation()
  const navigate = useNavigate()
  const combinedResults = [
    ...members.map((item) => ({ kind: 'member', item })),
    ...posts.map((item) => ({ kind: 'post', item })),
  ]

  useEffect(() => {
    function handlePointerDown(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [])

  function selectOption(option) {
    setDropdownOpen(false)
    if (option.kind === 'post') {
      navigate(`/dashboard?postId=${option.item.id}`)
    } else if (user) {
      navigate(`/profile/${option.item.id}`)
    } else {
      navigate(`/alumni?search=${encodeURIComponent(option.item.name)}`)
    }
    onNavigate?.()
  }

  function handleSearchSubmit(event) {
    event.preventDefault()
    if (activeIndex >= 0 && combinedResults[activeIndex]) {
      selectOption(combinedResults[activeIndex])
      return
    }
    const trimmed = searchQuery.trim()
    const targetPath = location.pathname === '/jobs' || location.pathname === '/events' ? location.pathname : '/alumni'
    setDropdownOpen(false)
    navigate(trimmed ? `${targetPath}?search=${encodeURIComponent(trimmed)}` : targetPath)
    onNavigate?.()
  }

  function handleKeyDown(event) {
    if (!dropdownOpen || !searchQuery.trim()) {
      if (event.key === 'Escape') setDropdownOpen(false)
      return
    }
    if (event.key === 'ArrowDown') {
      if (!combinedResults.length) return
      event.preventDefault()
      setActiveIndex((idx) => (idx + 1) % combinedResults.length)
    } else if (event.key === 'ArrowUp') {
      if (!combinedResults.length) return
      event.preventDefault()
      setActiveIndex((idx) => (idx <= 0 ? combinedResults.length - 1 : idx - 1))
    } else if (event.key === 'Escape') {
      setDropdownOpen(false)
      setActiveIndex(-1)
    }
  }

  const showDropdown = dropdownOpen && searchQuery.trim().length > 0

  return (
    <div className={`nav-search-wrap ${className}`.trim()} ref={containerRef}>
      <form className="nav-search" role="search" onSubmit={handleSearchSubmit}>
        <Search size={16} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
          aria-label="Search members, departments, working fields, companies, or skills"
          placeholder="Search name, dept, field, company, skills..."
          value={searchQuery}
          onFocus={() => setDropdownOpen(true)}
          onKeyDown={handleKeyDown}
          onChange={(event) => {
            const nextVal = event.target.value
            updateQuery(nextVal)
            setDropdownOpen(Boolean(nextVal.trim()))
          }}
        />
        {searchQuery && (
          <button
            type="button"
            className="nav-search__clear"
            aria-label="Clear search"
            onClick={() => {
              updateQuery('')
              setDropdownOpen(false)
              inputRef.current?.focus()
            }}
          >
            <X size={14} />
          </button>
        )}
      </form>

      {showDropdown && (
        <div className="nav-search-dropdown" id={listboxId} role="listbox" aria-label="Matching members and posts">
          {searching ? (
            <div className="nav-search-status" role="status">
              <span className="button-spinner" aria-hidden="true" />
              <span>Searching community…</span>
            </div>
          ) : combinedResults.length === 0 ? (
            <div className="nav-search-empty">
              <p>No matches found for &ldquo;{searchQuery.trim()}&rdquo;</p>
              <button type="button" className="nav-search-fallback" onClick={handleSearchSubmit}>
                Search directory for &ldquo;{searchQuery.trim()}&rdquo; →
              </button>
            </div>
          ) : (
            <>
              <div className="nav-search-dropdown__list">
                {members.length > 0 && (
                  <>
                    <div className="nav-search-section-label">Members</div>
                    {members.map((member, index) => (
                      <button
                        key={member.id}
                        id={`${listboxId}-opt-${index}`}
                        type="button"
                        role="option"
                        aria-selected={index === activeIndex}
                        className={`nav-search-item${index === activeIndex ? ' nav-search-item--active' : ''}`}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => selectOption({ kind: 'member', item: member })}
                      >
                        <Avatar name={member.name} src={member.profileImageUrl} size="small" />
                        <span className="nav-search-item__info">
                          <span className="nav-search-item__head">
                            <strong>{member.name}</strong>
                            <RoleBadge role={member.role} />
                          </span>
                          <small>{formatMemberSubline(member)}</small>
                        </span>
                      </button>
                    ))}
                  </>
                )}
                {posts.length > 0 && (
                  <>
                    <div className="nav-search-section-label">Posts</div>
                    {posts.map((post, pIndex) => {
                      const flatIndex = members.length + pIndex
                      const { title, meta } = formatPostSnippet(post)
                      return (
                        <button
                          key={post.id}
                          id={`${listboxId}-opt-${flatIndex}`}
                          type="button"
                          role="option"
                          aria-selected={flatIndex === activeIndex}
                          className={`nav-search-item${flatIndex === activeIndex ? ' nav-search-item--active' : ''}`}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectOption({ kind: 'post', item: post })}
                        >
                          <span className="nav-search-post-icon" aria-hidden="true">
                            <Newspaper size={16} />
                          </span>
                          <span className="nav-search-item__info">
                            <span className="nav-search-item__head">
                              <strong>{title}</strong>
                            </span>
                            <small>{meta}</small>
                          </span>
                        </button>
                      )
                    })}
                  </>
                )}
              </div>
              <button
                type="button"
                className="nav-search-footer"
                onMouseDown={(event) => event.preventDefault()}
                onClick={handleSearchSubmit}
              >
                See all search results →
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function MobileSearchOverlay({ open, onClose, user, initialQuery }) {
  const { searchQuery, updateQuery, members, posts, searching } = useGlobalSearch(user, initialQuery)
  const inputRef = useRef(null)
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    if (!open) return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 60)

    function handleKey(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      clearTimeout(focusTimer)
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [open, onClose])

  if (!open) return null

  function openMember(member) {
    onClose()
    if (user) {
      navigate(`/profile/${member.id}`)
    } else {
      navigate(`/alumni?search=${encodeURIComponent(member.name)}`)
    }
  }

  function openPost(post) {
    onClose()
    navigate(`/dashboard?postId=${post.id}`)
  }

  function submitSearch(event) {
    event.preventDefault()
    const trimmed = searchQuery.trim()
    const targetPath = location.pathname === '/jobs' || location.pathname === '/events' ? location.pathname : '/alumni'
    onClose()
    navigate(trimmed ? `${targetPath}?search=${encodeURIComponent(trimmed)}` : targetPath)
  }

  return createPortal(
    <div className="mobile-search-overlay" role="dialog" aria-modal="true" aria-label="Search AAA College community">
      <form className="mobile-search-overlay__bar" role="search" onSubmit={submitSearch}>
        <button type="button" className="icon-button" aria-label="Back" onClick={onClose}>
          <ArrowLeft size={20} />
        </button>
        <div className="mobile-search-overlay__input-wrap">
          <Search size={16} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            aria-label="Search members, departments, fields, companies, or skills"
            placeholder="Search name, dept, field, company, skills..."
            value={searchQuery}
            onChange={(event) => updateQuery(event.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="nav-search__clear"
              aria-label="Clear search"
              onClick={() => {
                updateQuery('')
                inputRef.current?.focus()
              }}
            >
              <X size={15} />
            </button>
          )}
        </div>
      </form>

      <div className="mobile-search-overlay__body">
        {!searchQuery.trim() ? (
          <div className="mobile-search-overlay__hint">
            <Search size={24} aria-hidden="true" />
            <strong>Discover alumni, members & posts</strong>
            <p>Try searching by name, department (CSE, AI & DS), working field (Data Science), company (Zoho), or skills.</p>
          </div>
        ) : searching ? (
          <div className="nav-search-status" role="status">
            <span className="button-spinner" aria-hidden="true" />
            <span>Searching community…</span>
          </div>
        ) : members.length === 0 && posts.length === 0 ? (
          <div className="mobile-search-overlay__hint">
            <strong>No results found for &ldquo;{searchQuery.trim()}&rdquo;</strong>
            <p>Try a partial name, department, working field, job title, or skill.</p>
            <button type="button" className="button button--secondary button--small" onClick={submitSearch}>
              Search directory →
            </button>
          </div>
        ) : (
          <div className="mobile-search-overlay__results">
            {members.length > 0 && (
              <>
                <div className="nav-search-section-label">Members</div>
                {members.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    className="mobile-search-overlay__item"
                    onClick={() => openMember(member)}
                  >
                    <Avatar name={member.name} src={member.profileImageUrl} size="medium" />
                    <span className="nav-search-item__info">
                      <span className="nav-search-item__head">
                        <strong>{member.name}</strong>
                        <RoleBadge role={member.role} />
                      </span>
                      <small>{formatMemberSubline(member)}</small>
                    </span>
                  </button>
                ))}
              </>
            )}
            {posts.length > 0 && (
              <>
                <div className="nav-search-section-label">Accessible Posts</div>
                {posts.map((post) => {
                  const { title, meta } = formatPostSnippet(post)
                  return (
                    <button
                      key={post.id}
                      type="button"
                      className="mobile-search-overlay__item"
                      onClick={() => openPost(post)}
                    >
                      <span className="nav-search-post-icon" aria-hidden="true">
                        <Newspaper size={18} />
                      </span>
                      <span className="nav-search-item__info">
                        <span className="nav-search-item__head">
                          <strong>{title}</strong>
                        </span>
                        <small>{meta}</small>
                      </span>
                    </button>
                  )
                })}
              </>
            )}
            <button type="button" className="nav-search-footer" onClick={submitSearch}>
              View all directory results →
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

function PrimaryNavigation() {
  const [isOpen, setIsOpen] = useState(false)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const menuButton = useRef(null)
  const location = useLocation()
  const navigate = useNavigate()
  const { theme, toggleTheme } = useTheme()
  const { user, logout } = useAuth()
  const [unread, setUnread] = useState(0)
  const [unreadMessages, setUnreadMessages] = useState(0)
  const linkClass = ({ isActive }) => `nav-link${isActive ? ' nav-link--active' : ''}`
  const utilityLinkClass = (path) => `nav-utility${location.pathname === path ? ' nav-utility--active' : ''}`
  const bottomLinkClass = ({ isActive }) =>
    `mobile-bottom-nav__item${isActive ? ' mobile-bottom-nav__item--active' : ''}`
  const closeMenu = () => setIsOpen(false)
  const currentSearch = new URLSearchParams(location.search).get('search') || ''
  const isPublisher = user?.role === 'ALUMNI' || user?.role === 'STAFF'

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

  function handleMobilePostClick() {
    if (!isPublisher) return
    closeMenu()
    if (location.pathname === '/dashboard') {
      window.dispatchEvent(new CustomEvent('aaa:open-composer'))
    } else {
      navigate('/dashboard?compose=1')
    }
  }

  const navItems = user ? memberLinks : publicLinks

  return (
    <>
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
            <MemberSearchBox
              key={`desktop:${currentSearch}`}
              className="nav-search-wrap--desktop"
              initialQuery={currentSearch}
              user={user}
              onNavigate={closeMenu}
            />
          </div>

          <div className="mobile-top-bar">
            {user ? (
              <Link
                className="mobile-top-bar__avatar"
                to={`/profile/${user.id}`}
                aria-label="Open your profile"
                onClick={closeMenu}
              >
                <Avatar name={user.name} src={user.profileImageUrl} size="small" />
              </Link>
            ) : (
              <Link className="mobile-top-bar__brand" to="/" aria-label="AAA College home" onClick={closeMenu}>
                <img src="/images/college-logo.png" alt="" width="32" height="32" />
              </Link>
            )}

            <button
              type="button"
              className="mobile-top-bar__search"
              onClick={() => {
                setMobileSearchOpen(true)
                setIsOpen(false)
              }}
              aria-label="Search students, alumni, and staff"
            >
              <Search size={15} aria-hidden="true" />
              <span>{currentSearch || 'Search members, jobs...'}</span>
            </button>

            <div className="mobile-top-bar__actions">
              {user ? (
                <Link
                  className="mobile-top-bar__icon-btn"
                  to="/messages"
                  aria-label={`Messages${unreadMessages ? `, ${unreadMessages} unread` : ''}`}
                  onClick={closeMenu}
                >
                  <MessageCircle size={20} aria-hidden="true" />
                  {unreadMessages > 0 && <b>{unreadMessages > 9 ? '9+' : unreadMessages}</b>}
                </Link>
              ) : (
                <Link className="button button--primary button--small mobile-top-bar__signin" to="/login" onClick={closeMenu}>
                  Sign in
                </Link>
              )}
              <button
                ref={menuButton}
                className="icon-button mobile-top-bar__menu"
                aria-controls="primary-navigation"
                aria-expanded={isOpen}
                aria-label={isOpen ? 'Close menu' : 'Open menu'}
                onClick={() => {
                  setIsOpen((open) => !open)
                  setMobileSearchOpen(false)
                }}
                type="button"
              >
                {isOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
          </div>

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

      {user && (
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
          <NavLink className={bottomLinkClass} to="/dashboard" onClick={closeMenu}>
            <Home size={20} aria-hidden="true" />
            <span>Home</span>
          </NavLink>
          <NavLink className={bottomLinkClass} to="/alumni" onClick={closeMenu}>
            <UsersRound size={20} aria-hidden="true" />
            <span>Network</span>
          </NavLink>
          {isPublisher ? (
            <button
              type="button"
              className="mobile-bottom-nav__item"
              onClick={handleMobilePostClick}
            >
              <PlusSquare size={20} aria-hidden="true" />
              <span>Post</span>
            </button>
          ) : (
            <NavLink className={bottomLinkClass} to="/events" onClick={closeMenu}>
              <CalendarDays size={20} aria-hidden="true" />
              <span>Events</span>
            </NavLink>
          )}
          <NavLink
            className={bottomLinkClass}
            to="/notifications"
            aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
            onClick={closeMenu}
          >
            <span className="nav-icon-wrap">
              <Bell size={20} aria-hidden="true" />
              {unread > 0 && <b>{unread > 9 ? '9+' : unread}</b>}
            </span>
            <span>Notifications</span>
          </NavLink>
          <NavLink className={bottomLinkClass} to="/jobs" onClick={closeMenu}>
            <BriefcaseBusiness size={20} aria-hidden="true" />
            <span>Jobs</span>
          </NavLink>
        </nav>
      )}

      <MobileSearchOverlay
        key={`overlay:${currentSearch}`}
        open={mobileSearchOpen}
        onClose={() => setMobileSearchOpen(false)}
        user={user}
        initialQuery={currentSearch}
      />
    </>
  )
}

export default PrimaryNavigation
