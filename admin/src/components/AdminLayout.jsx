import {
  BriefcaseBusiness,
  CalendarDays,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  MailCheck,
  Menu,
  Moon,
  Settings,
  Sun,
  UsersRound,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAdminAuth } from '../context/AdminAuthContext.jsx'
import { useTheme } from '../context/ThemeContext.jsx'

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/email-access', label: 'Email Access Management', icon: MailCheck },
  { to: '/students', label: 'Students', icon: UsersRound },
  { to: '/alumni', label: 'Alumni', icon: GraduationCap },
  { to: '/posts', label: 'Community Posts', icon: FileText, tag: 'Planned' },
  { to: '/jobs', label: 'Jobs and Internships', icon: BriefcaseBusiness, tag: 'Planned' },
  { to: '/events', label: 'Events', icon: CalendarDays, tag: 'Planned' },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export default function AdminLayout() {
  const { admin, logout } = useAdminAuth()
  const { theme, toggleTheme } = useTheme()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  async function handleLogout() {
    try {
      await logout()
      toast.success('Signed out of the administration portal.')
    } catch {
      toast.error('Could not sign out right now.')
    }
  }

  return (
    <div className="admin-shell">
      <div
        className={`admin-overlay${sidebarOpen ? ' admin-overlay--open' : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside className={`admin-sidebar${sidebarOpen ? ' admin-sidebar--open' : ''}`} aria-label="Admin navigation">
        <div className="admin-brand">
          <img src="/images/college-logo.png" alt="AAA College crest" width="42" height="42" />
          <div>
            <strong>AAA College</strong>
            <span>Administration Portal</span>
          </div>
        </div>

        <nav className="admin-nav">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `admin-nav__link${isActive ? ' admin-nav__link--active' : ''}`
                }
              >
                <span className="admin-nav__link-left">
                  <Icon size={17} />
                  <span>{item.label}</span>
                </span>
                {item.tag && <span className="admin-nav__tag">{item.tag}</span>}
              </NavLink>
            )
          })}
        </nav>

        <div className="admin-sidebar__footer">
          <div>AAA College Alumni Platform</div>
          <div>Isolated Admin Origin · Port 5175</div>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar__left">
            <button
              type="button"
              className="admin-btn admin-btn--secondary admin-topbar__menu-btn"
              onClick={() => setSidebarOpen((open) => !open)}
              aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'}
            >
              {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
            <span className="admin-badge admin-badge--neutral">Administrator Session</span>
          </div>

          <div className="admin-topbar__actions">
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>

            <div className="admin-user-pill">
              <strong>{admin?.name}</strong>
              <small>{admin?.email}</small>
            </div>

            <button type="button" className="admin-btn admin-btn--secondary" onClick={handleLogout}>
              <LogOut size={16} />
              <span>Sign out</span>
            </button>
          </div>
        </header>

        <main className="admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
