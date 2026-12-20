import {
  CheckCircle2,
  GraduationCap,
  Info,
  MailCheck,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldOff,
  UserPlus,
  UsersRound,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import adminApi from '../services/adminApi.js'

const emptySummary = {
  total: 0,
  students: 0,
  alumni: 0,
  active: 0,
  revoked: 0,
  awaitingRegistration: 0,
  registered: 0,
}

export default function EmailAccessPage() {
  const [entries, setEntries] = useState([])
  const [summary, setSummary] = useState(emptySummary)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [registrationFilter, setRegistrationFilter] = useState('')

  const [grantOpen, setGrantOpen] = useState(false)
  const [grantRole, setGrantRole] = useState('STUDENT')
  const [grantEmail, setGrantEmail] = useState('')
  const [grantConfirmStep, setGrantConfirmStep] = useState(false)
  const [granting, setGranting] = useState(false)
  const [grantError, setGrantError] = useState('')

  const [pendingAction, setPendingAction] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const fetchAllowlist = useCallback(async () => {
    const { data } = await adminApi.get('/admin/allowlist', {
      params: {
        page,
        limit: 20,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(roleFilter ? { role: roleFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(registrationFilter ? { registrationStatus: registrationFilter } : {}),
      },
    })
    return data
  }, [page, search, roleFilter, statusFilter, registrationFilter])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchAllowlist()
      setEntries(data.data ?? [])
      setSummary(data.summary ?? emptySummary)
      setPages(data.pagination?.pages ?? 1)
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Could not load authorized email records.')
    } finally {
      setLoading(false)
    }
  }, [fetchAllowlist])

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      fetchAllowlist()
        .then((data) => {
          if (!active) return
          setEntries(data.data ?? [])
          setSummary(data.summary ?? emptySummary)
          setPages(data.pagination?.pages ?? 1)
          setError('')
        })
        .catch((requestError) => {
          if (active) {
            setError(requestError.response?.data?.error || 'Could not load authorized email records.')
          }
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }, search ? 250 : 0)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [fetchAllowlist, search])

  function openGrantPanel() {
    setGrantOpen(true)
    setGrantConfirmStep(false)
    setGrantError('')
  }

  function closeGrantPanel() {
    setGrantOpen(false)
    setGrantConfirmStep(false)
    setGrantError('')
  }

  function handleGrantFormStep(event) {
    event.preventDefault()
    const normalized = grantEmail.trim().toLowerCase()
    if (!normalized) {
      setGrantError('Enter an email address to authorize.')
      return
    }
    setGrantError('')
    setGrantConfirmStep(true)
  }

  async function confirmGrantAccess() {
    setGranting(true)
    setGrantError('')
    try {
      await adminApi.post('/admin/allowlist', {
        email: grantEmail.trim().toLowerCase(),
        role: grantRole,
      })
      toast.success(`Granted ${grantRole.toLowerCase()} email access to ${grantEmail.trim().toLowerCase()}.`)
      setGrantEmail('')
      setGrantRole('STUDENT')
      setGrantConfirmStep(false)
      setGrantOpen(false)
      setPage(1)
      await load()
    } catch (requestError) {
      setGrantError(requestError.response?.data?.error || 'Could not authorize this email address.')
      setGrantConfirmStep(false)
    } finally {
      setGranting(false)
    }
  }

  async function handleRoleChange(entry, nextRole) {
    if (entry.assignedRole === nextRole) return
    setBusyId(entry.id)
    try {
      await adminApi.patch(`/admin/allowlist/${entry.id}/role`, { role: nextRole })
      toast.success(`Updated ${entry.email} role to ${nextRole.toLowerCase()}.`)
      await load()
    } catch (requestError) {
      toast.error(requestError.response?.data?.error || 'Could not update assigned role.')
    } finally {
      setBusyId(null)
    }
  }

  async function executePendingAction() {
    if (!pendingAction) return
    const { entry, type } = pendingAction
    setBusyId(entry.id)
    try {
      await adminApi.patch(`/admin/allowlist/${entry.id}/${type}`)
      toast.success(
        type === 'revoke'
          ? `Revoked unused registration access for ${entry.email}.`
          : `Restored registration access for ${entry.email}.`,
      )
      setPendingAction(null)
      await load()
    } catch (requestError) {
      toast.error(requestError.response?.data?.error || `Could not ${type} email authorization.`)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <div className="admin-page-head">
        <div>
          <p className="admin-eyebrow">Onboarding Governance</p>
          <h1>Email Access Management</h1>
          <p>
            Authorize specific Student and Alumni email addresses in PostgreSQL. Public member registration enforces
            active allowlist permissions and email ownership OTP verification.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
          <button type="button" className="admin-btn admin-btn--secondary" onClick={load} disabled={loading}>
            <RefreshCw size={15} />
            <span>Refresh</span>
          </button>
          <button type="button" className="admin-btn admin-btn--primary" onClick={openGrantPanel}>
            <UserPlus size={16} />
            <span>Grant Email Access</span>
          </button>
        </div>
      </div>

      <div className="admin-notice" role="status">
        <Info size={18} style={{ flexShrink: 0, marginTop: '2px', color: 'var(--gold)' }} />
        <div>
          <strong>Allowlist Registration Enforcement Active:</strong> Public member registration requires an
          ACTIVE, unclaimed administrator allowlist entry. When development-only OTP bypass is enabled without an SMTP
          provider, eligible users proceed directly after email authorization check; production deployments always
          enforce email ownership OTP verification.
        </div>
      </div>

      <section className="admin-metrics-grid" aria-label="Allowlist summary counts">
        <article className="admin-card admin-metric-card">
          <div className="admin-metric-card__top">
            <span>Total Authorized Emails</span>
            <MailCheck size={17} />
          </div>
          <strong>{summary.total}</strong>
          <small>{summary.active} active · {summary.revoked} revoked</small>
        </article>

        <article className="admin-card admin-metric-card">
          <div className="admin-metric-card__top">
            <span>Authorized Students</span>
            <UsersRound size={17} />
          </div>
          <strong>{summary.students}</strong>
          <small>Active student allowlist entries</small>
        </article>

        <article className="admin-card admin-metric-card">
          <div className="admin-metric-card__top">
            <span>Authorized Alumni</span>
            <GraduationCap size={17} />
          </div>
          <strong>{summary.alumni}</strong>
          <small>Active alumni allowlist entries</small>
        </article>

        <article className="admin-card admin-metric-card">
          <div className="admin-metric-card__top">
            <span>Awaiting Registration</span>
            <CheckCircle2 size={17} />
          </div>
          <strong>{summary.awaitingRegistration}</strong>
          <small>{summary.registered} registered via allowlist</small>
        </article>
      </section>

      {grantOpen && (
        <section className="admin-card admin-panel" aria-labelledby="grant-access-heading">
          <div className="admin-panel__head">
            <div>
              <h2 id="grant-access-heading">Grant Email Access</h2>
              <p style={{ margin: '0.2rem 0 0', color: 'var(--ink-soft)', fontSize: '0.85rem' }}>
                Authorize an email address for Student or Alumni registration without creating a user account or
                password.
              </p>
            </div>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={closeGrantPanel}
              aria-label="Close grant email access panel"
            >
              <X size={16} />
              <span>Close</span>
            </button>
          </div>

          {!grantConfirmStep ? (
            <form
              onSubmit={handleGrantFormStep}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '1rem',
                alignItems: 'end',
              }}
            >
              <div className="admin-field">
                <label htmlFor="allowlist-grant-role">Assigned role</label>
                <select
                  id="allowlist-grant-role"
                  className="admin-input"
                  value={grantRole}
                  onChange={(event) => setGrantRole(event.target.value)}
                >
                  <option value="STUDENT">Student</option>
                  <option value="ALUMNI">Alumni</option>
                </select>
              </div>

              <div className="admin-field">
                <label htmlFor="allowlist-grant-email">Email address</label>
                <input
                  id="allowlist-grant-email"
                  className="admin-input"
                  type="email"
                  required
                  maxLength={254}
                  placeholder="member@aaacet.ac.in"
                  value={grantEmail}
                  onChange={(event) => setGrantEmail(event.target.value)}
                />
              </div>

              <div>
                <button type="submit" className="admin-btn admin-btn--primary" style={{ width: '100%' }}>
                  <UserPlus size={16} />
                  <span>Grant Access</span>
                </button>
              </div>
            </form>
          ) : (
            <div
              style={{
                display: 'grid',
                gap: '1rem',
                padding: '1rem',
                borderRadius: '8px',
                border: '1px solid var(--line)',
                background: 'var(--surface-alt)',
              }}
            >
              <div>
                <strong>Confirm Email Authorization</strong>
                <p style={{ margin: '0.35rem 0 0', color: 'var(--ink-soft)', fontSize: '0.9rem' }}>
                  Authorize <strong>{grantEmail.trim().toLowerCase()}</strong> with role{' '}
                  <span className="admin-badge admin-badge--implemented">{grantRole}</span>? This saves the
                  allowlist record in PostgreSQL without creating a user account or password.
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
                <button
                  type="button"
                  className="admin-btn admin-btn--primary"
                  disabled={granting}
                  onClick={confirmGrantAccess}
                >
                  {granting ? (
                    <>
                      <span className="admin-spinner" />
                      <span>Saving…</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={16} />
                      <span>Confirm & Grant Access</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn--secondary"
                  disabled={granting}
                  onClick={() => setGrantConfirmStep(false)}
                >
                  Edit Details
                </button>
              </div>
            </div>
          )}

          {grantError && (
            <div className="admin-error-box" role="alert" style={{ marginTop: '0.9rem' }}>
              {grantError}
            </div>
          )}
        </section>
      )}

      {pendingAction && (
        <section className="admin-card admin-panel" role="dialog" aria-labelledby="confirm-action-title">
          <div className="admin-panel__head">
            <h2 id="confirm-action-title">
              {pendingAction.type === 'revoke' ? 'Confirm Revoke Access' : 'Confirm Restore Access'}
            </h2>
          </div>
          <p style={{ margin: '0 0 1rem', color: 'var(--ink-soft)' }}>
            {pendingAction.type === 'revoke'
              ? `Revoke unused registration authorization for ${pendingAction.entry.email}? They will not be permitted to register under this allowlist entry unless restored later.`
              : `Restore registration authorization for ${pendingAction.entry.email} as ${pendingAction.entry.assignedRole}?`}
          </p>
          <div style={{ display: 'flex', gap: '0.65rem' }}>
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              disabled={busyId === pendingAction.entry.id}
              onClick={executePendingAction}
            >
              {busyId === pendingAction.entry.id ? 'Updating…' : pendingAction.type === 'revoke' ? 'Revoke Access' : 'Restore Access'}
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              disabled={busyId === pendingAction.entry.id}
              onClick={() => setPendingAction(null)}
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      <section className="admin-card admin-panel" aria-labelledby="allowlist-registry-title">
        <div className="admin-panel__head">
          <div>
            <h2 id="allowlist-registry-title">Authorized Email Registry</h2>
            <p style={{ margin: '0.2rem 0 0', color: 'var(--ink-soft)', fontSize: '0.85rem' }}>
              Search, filter, update role before registration, and revoke or restore unused email access.
            </p>
          </div>
          <span className="admin-badge admin-badge--neutral">
            Page {page} of {Math.max(1, pages)}
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <div className="admin-field">
            <label htmlFor="allowlist-search">Search</label>
            <div style={{ position: 'relative' }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }}
              />
              <input
                id="allowlist-search"
                className="admin-input"
                style={{ paddingLeft: '2.2rem' }}
                placeholder="Email or admin…"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(1)
                }}
              />
            </div>
          </div>

          <div className="admin-field">
            <label htmlFor="allowlist-role-filter">Role</label>
            <select
              id="allowlist-role-filter"
              className="admin-input"
              value={roleFilter}
              onChange={(event) => {
                setRoleFilter(event.target.value)
                setPage(1)
              }}
            >
              <option value="">All roles</option>
              <option value="STUDENT">Student</option>
              <option value="ALUMNI">Alumni</option>
            </select>
          </div>

          <div className="admin-field">
            <label htmlFor="allowlist-status-filter">Authorization status</label>
            <select
              id="allowlist-status-filter"
              className="admin-input"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value)
                setPage(1)
              }}
            >
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="REVOKED">Revoked</option>
            </select>
          </div>

          <div className="admin-field">
            <label htmlFor="allowlist-registration-filter">Registration status</label>
            <select
              id="allowlist-registration-filter"
              className="admin-input"
              value={registrationFilter}
              onChange={(event) => {
                setRegistrationFilter(event.target.value)
                setPage(1)
              }}
            >
              <option value="">All</option>
              <option value="AWAITING_REGISTRATION">Awaiting registration</option>
              <option value="REGISTERED">Registered</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="admin-error-box" role="alert" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        )}

        {loading ? (
          <p style={{ margin: 0, color: 'var(--ink-soft)' }}>Loading authorized email records…</p>
        ) : entries.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--ink-soft)', padding: '1rem 0' }}>
            No authorized email records match the current filters. Click <strong>Grant Email Access</strong> to
            authorize a Student or Alumni email address.
          </p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Email address</th>
                  <th>Assigned role</th>
                  <th>Authorization status</th>
                  <th>Registration status</th>
                  <th>Granted date</th>
                  <th>Granted by</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => {
                  const isRegistered = entry.registrationStatus === 'REGISTERED'
                  return (
                    <tr key={entry.id}>
                      <td><strong>{entry.email}</strong></td>
                      <td>
                        {isRegistered ? (
                          <span className="admin-badge admin-badge--neutral">{entry.assignedRole}</span>
                        ) : (
                          <select
                            aria-label={`Assigned role for ${entry.email}`}
                            className="admin-input"
                            style={{ minHeight: '34px', padding: '0.25rem 0.5rem', width: 'auto' }}
                            value={entry.assignedRole}
                            disabled={busyId === entry.id}
                            onChange={(event) => handleRoleChange(entry, event.target.value)}
                          >
                            <option value="STUDENT">STUDENT</option>
                            <option value="ALUMNI">ALUMNI</option>
                          </select>
                        )}
                      </td>
                      <td>
                        <span
                          className={`admin-badge ${
                            entry.status === 'ACTIVE' ? 'admin-badge--implemented' : 'admin-badge--danger'
                          }`}
                        >
                          {entry.status === 'ACTIVE' ? 'Active' : 'Revoked'}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`admin-badge ${
                            isRegistered ? 'admin-badge--implemented' : 'admin-badge--planned'
                          }`}
                        >
                          {isRegistered ? 'Registered' : 'Awaiting registration'}
                        </span>
                      </td>
                      <td>
                        {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(entry.grantedAt))}
                      </td>
                      <td>{entry.grantedBy?.name || entry.grantedBy?.email || 'Administrator'}</td>
                      <td>
                        {isRegistered ? (
                          <span className="admin-badge admin-badge--neutral">Account Registered</span>
                        ) : entry.status === 'ACTIVE' ? (
                          <button
                            type="button"
                            className="admin-btn admin-btn--secondary"
                            style={{ minHeight: '34px', padding: '0 0.7rem' }}
                            disabled={busyId === entry.id}
                            onClick={() => setPendingAction({ entry, type: 'revoke' })}
                          >
                            <ShieldOff size={14} />
                            <span>Revoke</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="admin-btn admin-btn--secondary"
                            style={{ minHeight: '34px', padding: '0 0.7rem' }}
                            disabled={busyId === entry.id}
                            onClick={() => setPendingAction({ entry, type: 'restore' })}
                          >
                            <RotateCcw size={14} />
                            <span>Restore</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              disabled={page >= pages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </>
  )
}
