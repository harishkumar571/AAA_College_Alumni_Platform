import {
  Archive,
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  Clock,
  FileText,
  GraduationCap,
  History,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  UsersRound,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import adminApi from '../services/adminApi.js'

export default function DashboardPage() {
  const [metrics, setMetrics] = useState(null)
  const [queue, setQueue] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const fetchDashboard = useCallback(async () => {
    const [metricsRes, queueRes] = await Promise.all([
      adminApi.get('/admin/metrics'),
      adminApi.get('/admin/moderation/queue'),
    ])
    return {
      metrics: metricsRes.data.data,
      queue: queueRes.data.data,
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError(false)
    try {
      const data = await fetchDashboard()
      setMetrics(data.metrics)
      setQueue(data.queue)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [fetchDashboard])

  useEffect(() => {
    let active = true
    fetchDashboard()
      .then((data) => {
        if (!active) return
        setMetrics(data.metrics)
        setQueue(data.queue)
        setError(false)
      })
      .catch(() => {
        if (active) setError(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [fetchDashboard])

  const allowlistCards = metrics?.allowlist
    ? [
        {
          label: 'Authorized Student Emails',
          value: metrics.allowlist.students,
          sub: 'Active student allowlist permissions',
          icon: UsersRound,
        },
        {
          label: 'Authorized Alumni Emails',
          value: metrics.allowlist.alumni,
          sub: 'Active alumni allowlist permissions',
          icon: GraduationCap,
        },
        {
          label: 'Awaiting Registration',
          value: metrics.allowlist.awaitingRegistration,
          sub: 'Active allowlist emails not yet registered',
          icon: Clock,
        },
        {
          label: 'Registered Authorized Members',
          value: metrics.allowlist.registered,
          sub: 'Accounts registered via allowlist',
          icon: CheckCircle2,
        },
      ]
    : []

  const accountCards = metrics
    ? [
        {
          label: 'Registered Members',
          value: metrics.registeredMembers ?? 0,
          sub: `${metrics.allowlist?.registered ?? 0} allowlist · ${metrics.legacyAccounts ?? 0} legacy`,
          icon: UsersRound,
        },
        {
          label: 'Active Students',
          value: metrics.students,
          sub: 'ACTIVE status student accounts',
          icon: UsersRound,
        },
        {
          label: 'Active Alumni',
          value: metrics.alumni,
          sub: `${metrics.unverifiedAlumni ?? 0} pending legacy verification`,
          icon: GraduationCap,
        },
        {
          label: 'Access-Denied Members',
          value: metrics.deniedMembers ?? 0,
          sub: 'Suspended accounts (sessions revoked)',
          icon: ShieldOff,
        },
        {
          label: 'Deleted Members',
          value: metrics.deletedMembers ?? 0,
          sub: 'Soft-deleted historical records',
          icon: Archive,
        },
        {
          label: 'Legacy Accounts',
          value: metrics.legacyAccounts ?? 0,
          sub: 'Pre-allowlist accounts (preserved)',
          icon: History,
        },
        {
          label: 'Staff & Admins',
          value: metrics.staff,
          sub: `${metrics.admins ?? 0} administrator(s)`,
          icon: ShieldCheck,
        },
        {
          label: 'Community Posts',
          value: metrics.posts,
          sub: `${metrics.openReports} open report(s)`,
          icon: FileText,
        },
        {
          label: 'Jobs & Internships',
          value: metrics.jobs ?? 0,
          sub: 'Total listings in database',
          icon: BriefcaseBusiness,
        },
        {
          label: 'Events',
          value: metrics.events ?? 0,
          sub: 'Total events in database',
          icon: CalendarDays,
        },
        {
          label: 'Publishing Requests',
          value: metrics.pendingPermissions,
          sub: 'Pending student requests',
          icon: MailCheck,
        },
        {
          label: 'Open Reports',
          value: metrics.openReports,
          sub: 'Awaiting staff/admin review',
          icon: CircleAlert,
        },
      ]
    : []

  return (
    <>
      <div className="admin-page-head">
        <div>
          <p className="admin-eyebrow">Overview</p>
          <h1>Administration Dashboard</h1>
          <p>Live email allowlist counts and registered platform account statistics from PostgreSQL.</p>
        </div>
        <button type="button" className="admin-btn admin-btn--secondary" onClick={load} disabled={loading}>
          <RefreshCw size={15} />
          <span>Refresh metrics</span>
        </button>
      </div>

      {error && (
        <div className="admin-error-box" role="alert">
          Unable to load live platform metrics right now. Please try again.
        </div>
      )}

      {loading && !metrics ? (
        <section className="admin-card admin-panel">Loading platform metrics…</section>
      ) : (
        metrics && (
          <>
            <section aria-label="Email allowlist metrics" style={{ display: 'grid', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h2 style={{ margin: 0, fontSize: '1rem' }}>Email Access Allowlist Metrics</h2>
                <span className="admin-badge admin-badge--implemented">Live Allowlist Data</span>
              </div>
              <div className="admin-metrics-grid">
                {allowlistCards.map((card) => {
                  const Icon = card.icon
                  return (
                    <article className="admin-card admin-metric-card" key={card.label}>
                      <div className="admin-metric-card__top">
                        <span>{card.label}</span>
                        <Icon size={17} />
                      </div>
                      <strong>{card.value}</strong>
                      <small>{card.sub}</small>
                    </article>
                  )
                })}
              </div>
            </section>

            <section aria-label="Registered platform account metrics" style={{ display: 'grid', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h2 style={{ margin: 0, fontSize: '1rem' }}>Registered Accounts & Platform Activity</h2>
                <span className="admin-badge admin-badge--neutral">User & Content Records</span>
              </div>
              <div className="admin-metrics-grid">
                {accountCards.map((card) => {
                  const Icon = card.icon
                  return (
                    <article className="admin-card admin-metric-card" key={card.label}>
                      <div className="admin-metric-card__top">
                        <span>{card.label}</span>
                        <Icon size={17} />
                      </div>
                      <strong>{card.value}</strong>
                      <small>{card.sub}</small>
                    </article>
                  )
                })}
              </div>
            </section>
          </>
        )
      )}

      <div className="admin-two-col">
        <section className="admin-card admin-panel">
          <div className="admin-panel__head">
            <h2>Pending Alumni Verification</h2>
            <Link className="admin-btn admin-btn--secondary" to="/alumni">
              Manage Alumni
            </Link>
          </div>
          {queue?.alumni?.length ? (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Department</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.alumni.slice(0, 5).map((member) => (
                    <tr key={member.id}>
                      <td>{member.name}</td>
                      <td>{member.email}</td>
                      <td>{member.department || 'Not specified'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p style={{ margin: 0, color: 'var(--ink-soft)' }}>
              No alumni accounts are currently waiting for verification.
            </p>
          )}
        </section>

        <section className="admin-card admin-panel">
          <div className="admin-panel__head">
            <h2>Email Access Management</h2>
            <span className="admin-badge admin-badge--implemented">Active</span>
          </div>
          <p style={{ margin: '0 0 1rem', color: 'var(--ink-soft)', fontSize: '0.9rem' }}>
            Public member registration is restricted to active allowlist emails with single-use OTP verification. Manage
            permissions, revoke unused entries, and inspect member statuses from PostgreSQL.
          </p>
          <Link className="admin-btn admin-btn--primary" to="/email-access">
            Open Email Access Management
          </Link>
        </section>
      </div>
    </>
  )
}
