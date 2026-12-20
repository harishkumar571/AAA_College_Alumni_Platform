import { Eye, EyeOff, LockKeyhole, Moon, ShieldCheck, Sun } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAdminAuth } from '../context/AdminAuthContext.jsx'
import { useTheme } from '../context/ThemeContext.jsx'

export default function AdminLoginPage() {
  const { isAuthenticated, isLoading, login } = useAdminAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  if (!isLoading && isAuthenticated) {
    return <Navigate to="/" replace />
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      await login({ email: email.trim(), password })
      toast.success('Signed in to AAA College Admin Portal.')
      const target = location.state?.from?.pathname || '/'
      navigate(target, { replace: true })
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Invalid email or password')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="admin-login-page">
      <div className="admin-login-shell">
        <aside className="admin-login-aside">
          <div>
            <div className="admin-brand" style={{ borderBottom: 'none', padding: 0 }}>
              <img src="/images/college-logo.png" alt="AAA College crest" width="48" height="48" />
              <div>
                <strong>AAA College</strong>
                <span>Alumni Platform Administration</span>
              </div>
            </div>

            <h1>Institutional Governance Portal</h1>
            <p>
              Authorized college administrators use this isolated portal to oversee student and alumni
              verification, community moderation, and upcoming email-allowlist onboarding.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', fontSize: '0.82rem', color: 'rgb(255 255 255 / 80%)' }}>
            <ShieldCheck size={18} color="#e4c477" />
            <span>Restricted to provisioned ADMIN accounts. No public registration is available.</span>
          </div>
        </aside>

        <section className="admin-login-panel" aria-label="Administrator sign in">
          <div className="admin-login-top">
            <span className="admin-badge admin-badge--neutral">
              <LockKeyhole size={13} /> Admin Access Only
            </span>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>

          <div>
            <p className="admin-eyebrow">Administrator Sign In</p>
            <h2 style={{ margin: '0.25rem 0 0.35rem', fontSize: '1.45rem' }}>Sign in to your account</h2>
            <p style={{ margin: 0, color: 'var(--ink-soft)', fontSize: '0.88rem' }}>
              Enter your administrator email address and password.
            </p>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '1rem' }}>
            <div className="admin-field">
              <label htmlFor="admin-email">Administrator email</label>
              <input
                id="admin-email"
                className="admin-input"
                type="email"
                autoComplete="email"
                placeholder="admin@aaacet.ac.in"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                maxLength={254}
              />
            </div>

            <div className="admin-field">
              <label htmlFor="admin-password">Password</label>
              <div className="admin-password-wrap">
                <input
                  id="admin-password"
                  className="admin-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  maxLength={72}
                />
                <button
                  type="button"
                  className="admin-password-toggle"
                  onClick={() => setShowPassword((shown) => !shown)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="admin-error-box" role="alert">
                {error}
              </div>
            )}

            <button type="submit" className="admin-btn admin-btn--primary" disabled={submitting}>
              {submitting ? (
                <>
                  <span className="admin-spinner" />
                  <span>Signing in…</span>
                </>
              ) : (
                'Sign in to Admin Portal'
              )}
            </button>
          </form>
        </section>
      </div>
    </main>
  )
}
