import { Moon, ShieldCheck, Sun } from 'lucide-react'
import { useAdminAuth } from '../context/AdminAuthContext.jsx'
import { useTheme } from '../context/ThemeContext.jsx'

export default function SettingsPage() {
  const { admin } = useAdminAuth()
  const { theme, toggleTheme } = useTheme()

  return (
    <>
      <div className="admin-page-head">
        <div>
          <p className="admin-eyebrow">Portal Configuration</p>
          <h1>Administration Settings</h1>
          <p>Review your active administrator session and portal appearance preferences.</p>
        </div>
        <span className="admin-badge admin-badge--implemented">Implemented</span>
      </div>

      <div className="admin-two-col">
        <section className="admin-card admin-panel" style={{ display: 'grid', gap: '0.75rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Active Administrator Account</h2>
          <div style={{ display: 'grid', gap: '0.5rem', fontSize: '0.9rem' }}>
            <div><strong>Name:</strong> {admin?.name}</div>
            <div><strong>Email:</strong> {admin?.email}</div>
            <div><strong>Role:</strong> <span className="admin-badge admin-badge--implemented">{admin?.role}</span></div>
          </div>
        </section>

        <section className="admin-card admin-panel" style={{ display: 'grid', gap: '0.9rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Appearance & Security Posture</h2>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
            <span style={{ color: 'var(--ink-soft)', fontSize: '0.9rem' }}>
              Color theme (currently <strong>{theme}</strong>)
            </span>
            <button type="button" className="admin-btn admin-btn--secondary" onClick={toggleTheme}>
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              <span>Switch to {theme === 'dark' ? 'light' : 'dark'}</span>
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', color: 'var(--ink-soft)', fontSize: '0.84rem' }}>
            <ShieldCheck size={17} style={{ flexShrink: 0, marginTop: '2px', color: 'var(--success)' }} />
            <span>
              Admin sessions use dedicated HTTP-only cookies scoped to <code>/api/admin</code>, isolated CSRF
              tokens, and strict origin checks for <code>http://localhost:5175</code>.
            </span>
          </div>
        </section>
      </div>
    </>
  )
}
