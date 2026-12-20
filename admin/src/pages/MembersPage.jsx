import {
  AlertTriangle,
  Check,
  Eye,
  RotateCcw,
  Search,
  ShieldOff,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import adminApi from '../services/adminApi.js'

const STATUS_BADGE = {
  ACTIVE: { label: 'Active', className: 'admin-badge--implemented' },
  DENIED: { label: 'Access Denied', className: 'admin-badge--planned' },
  DELETED: { label: 'Deleted', className: 'admin-badge--danger' },
}

function formatDate(value) {
  if (!value) return 'Not available'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function formatShortDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

function MembersPageInner({ role }) {
  const isAlumni = role === 'ALUMNI'
  const [users, setUsers] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [updatingId, setUpdatingId] = useState(null)

  const [selectedProfile, setSelectedProfile] = useState(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState('')

  const [modalAction, setModalAction] = useState(null) // { type: 'deny' | 'restore' | 'delete', member }
  const [actionReason, setActionReason] = useState('')
  const [actionError, setActionError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError(false)
    try {
      const { data } = await adminApi.get('/admin/users', {
        params: {
          role,
          page,
          limit: 20,
          ...(statusFilter ? { accountStatus: statusFilter } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
        },
      })
      setUsers(data.data ?? [])
      setTotal(data.pagination?.total ?? 0)
      setPages(data.pagination?.pages ?? 1)
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [role, page, search, statusFilter])

  useEffect(() => {
    const timer = setTimeout(load, search ? 250 : 0)
    return () => clearTimeout(timer)
  }, [load, search])

  async function viewProfile(memberId) {
    setProfileLoading(true)
    setProfileError('')
    try {
      const { data } = await adminApi.get(`/admin/members/${memberId}`)
      setSelectedProfile(data.data)
    } catch (requestError) {
      setProfileError(requestError.response?.data?.error || 'Could not load member profile details.')
    } finally {
      setProfileLoading(false)
    }
  }

  async function toggleVerification(userId, verified) {
    setUpdatingId(userId)
    try {
      await adminApi.patch(`/admin/alumni/${userId}/verification`, { verified })
      toast.success(
        verified
          ? 'Alumni account authorized for direct community publishing.'
          : 'Alumni publishing authorization removed.',
      )
      await load()
      if (selectedProfile?.id === userId) {
        viewProfile(userId)
      }
    } catch (requestError) {
      toast.error(requestError.response?.data?.error || 'Could not update alumni authorization.')
    } finally {
      setUpdatingId(null)
    }
  }

  function openActionModal(type, member) {
    setModalAction({ type, member })
    setActionReason('')
    setActionError('')
  }

  async function executeMemberAction(event) {
    event.preventDefault()
    if (!modalAction) return
    const { type, member } = modalAction
    const trimmedReason = actionReason.trim()

    if ((type === 'deny' || type === 'delete') && trimmedReason.length < 5) {
      setActionError('Please provide a clear administrative reason (at least 5 characters).')
      return
    }

    setUpdatingId(member.id)
    setActionError('')
    try {
      if (type === 'deny') {
        await adminApi.patch(`/admin/members/${member.id}/deny`, { reason: trimmedReason })
        toast.success(`Denied access for ${member.email}. Active sessions revoked.`)
      } else if (type === 'restore') {
        await adminApi.patch(`/admin/members/${member.id}/restore`)
        toast.success(`Restored access for ${member.email}. Member must sign in again.`)
      } else if (type === 'delete') {
        await adminApi.patch(`/admin/members/${member.id}/delete`, { reason: trimmedReason })
        toast.success(`Soft-deleted account for ${member.email}. Historical records preserved.`)
      }
      setModalAction(null)
      setActionReason('')
      await load()
      if (selectedProfile?.id === member.id) {
        viewProfile(member.id)
      }
    } catch (requestError) {
      setActionError(requestError.response?.data?.error || 'Could not complete administrative action.')
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <>
      <div className="admin-page-head">
        <div>
          <p className="admin-eyebrow">Community Directory & Access Control</p>
          <h1>{isAlumni ? 'Alumni Accounts' : 'Student Accounts'}</h1>
          <p>
            Inspect {isAlumni ? 'alumni' : 'student'} profiles, origin (Allowlist vs Legacy), and manage access denial,
            restoration, or soft deletion.
          </p>
        </div>
        <span className="admin-badge admin-badge--implemented">Live PostgreSQL View ({total})</span>
      </div>

      {profileError && (
        <div className="admin-error-box" role="alert">
          {profileError}
        </div>
      )}

      {(profileLoading || selectedProfile) && (
        <section className="admin-card admin-panel" aria-labelledby="member-profile-heading">
          <div className="admin-panel__head">
            <div>
              <h2 id="member-profile-heading">
                {profileLoading ? 'Loading Member Profile…' : `Member Profile: ${selectedProfile.name}`}
              </h2>
              {selectedProfile && (
                <p style={{ margin: '0.2rem 0 0', color: 'var(--ink-soft)', fontSize: '0.85rem' }}>
                  {selectedProfile.email} · Role: <strong>{selectedProfile.role}</strong> · Origin:{' '}
                  <strong>{selectedProfile.accountOrigin === 'ALLOWLIST' ? 'Allowlist' : 'Legacy'}</strong>
                </p>
              )}
            </div>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={() => setSelectedProfile(null)}
            >
              <X size={15} />
              <span>Close Profile</span>
            </button>
          </div>

          {selectedProfile && (
            <div style={{ display: 'grid', gap: '1rem' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: '0.85rem',
                  fontSize: '0.88rem',
                }}
              >
                <div>
                  <span style={{ color: 'var(--ink-muted)', display: 'block', fontSize: '0.76rem' }}>Account Status</span>
                  <span
                    className={`admin-badge ${
                      STATUS_BADGE[selectedProfile.accountStatus]?.className || 'admin-badge--neutral'
                    }`}
                  >
                    {STATUS_BADGE[selectedProfile.accountStatus]?.label || selectedProfile.accountStatus}
                  </span>
                </div>
                <div>
                  <span style={{ color: 'var(--ink-muted)', display: 'block', fontSize: '0.76rem' }}>Department</span>
                  <strong>{selectedProfile.department || 'Not specified'}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--ink-muted)', display: 'block', fontSize: '0.76rem' }}>Graduation Year</span>
                  <strong>{selectedProfile.graduationYear ?? 'Not specified'}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--ink-muted)', display: 'block', fontSize: '0.76rem' }}>Registered Date</span>
                  <strong>{formatDate(selectedProfile.createdAt)}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--ink-muted)', display: 'block', fontSize: '0.76rem' }}>Headline</span>
                  <strong>{selectedProfile.headline || 'Not provided'}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--ink-muted)', display: 'block', fontSize: '0.76rem' }}>Current Role / Company</span>
                  <strong>
                    {[selectedProfile.jobTitle, selectedProfile.company].filter(Boolean).join(' at ') || 'Not provided'}
                  </strong>
                </div>
                <div>
                  <span style={{ color: 'var(--ink-muted)', display: 'block', fontSize: '0.76rem' }}>Location</span>
                  <strong>{selectedProfile.location || 'Not provided'}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--ink-muted)', display: 'block', fontSize: '0.76rem' }}>Active Sessions & Activity</span>
                  <strong>
                    {selectedProfile.activeSessions ?? 0} active session(s) · {selectedProfile._count?.posts ?? 0} post(s)
                  </strong>
                </div>
              </div>

              {selectedProfile.bio && (
                <div style={{ fontSize: '0.88rem' }}>
                  <span style={{ color: 'var(--ink-muted)', display: 'block', fontSize: '0.76rem' }}>Bio</span>
                  <p style={{ margin: '0.25rem 0 0', color: 'var(--ink-soft)' }}>{selectedProfile.bio}</p>
                </div>
              )}

              {selectedProfile.accessDeniedAt && (
                <div className="admin-notice" role="status">
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px', color: 'var(--gold)' }} />
                  <div>
                    <strong>Last Access Denial ({formatDate(selectedProfile.accessDeniedAt)}):</strong>{' '}
                    {selectedProfile.accessDeniedReason || 'No reason recorded'}
                    {selectedProfile.accessDeniedBy
                      ? ` · By ${selectedProfile.accessDeniedBy.name} (${selectedProfile.accessDeniedBy.email})`
                      : ''}
                  </div>
                </div>
              )}

              {selectedProfile.deletedAt && (
                <div className="admin-error-box" role="status">
                  <strong>Soft-Deleted ({formatDate(selectedProfile.deletedAt)}):</strong>{' '}
                  {selectedProfile.deletedReason || 'No reason recorded'}
                  {selectedProfile.deletedBy
                    ? ` · By ${selectedProfile.deletedBy.name} (${selectedProfile.deletedBy.email})`
                    : ''}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {modalAction && (
        <section className="admin-card admin-panel" role="dialog" aria-labelledby="member-action-title">
          <div className="admin-panel__head">
            <div>
              <h2 id="member-action-title">
                {modalAction.type === 'deny'
                  ? 'Confirm Deny Access'
                  : modalAction.type === 'restore'
                    ? 'Confirm Restore Access'
                    : 'Confirm Soft-Delete Account'}
              </h2>
              <p style={{ margin: '0.25rem 0 0', color: 'var(--ink-soft)', fontSize: '0.86rem' }}>
                Member: <strong>{modalAction.member.name}</strong> ({modalAction.member.email})
              </p>
            </div>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              disabled={updatingId === modalAction.member.id}
              onClick={() => setModalAction(null)}
            >
              <X size={15} />
              <span>Cancel</span>
            </button>
          </div>

          <form onSubmit={executeMemberAction} style={{ display: 'grid', gap: '1rem' }}>
            {modalAction.type === 'deny' && (
              <p style={{ margin: 0, color: 'var(--ink-soft)', fontSize: '0.88rem' }}>
                Denying access immediately revokes all active member sessions, blocks login and token refresh, and
                rejects protected API access while preserving the member record and historical data.
              </p>
            )}
            {modalAction.type === 'restore' && (
              <p style={{ margin: 0, color: 'var(--ink-soft)', fontSize: '0.88rem' }}>
                Restoring access returns this account to <strong>ACTIVE</strong> status. Previously revoked sessions
                remain invalid, so the member will need to sign in again.
              </p>
            )}
            {modalAction.type === 'delete' && (
              <div className="admin-error-box">
                <strong>Soft-Delete Notice:</strong> Deleting{' '}
                <strong>{modalAction.member.name}</strong> ({modalAction.member.email}) revokes all active sessions,
                hides the profile from member directories, preserves related posts, messages, and connections for audit
                integrity, and blocks re-registration with this email address. Deleted accounts cannot be restored via
                ordinary Restore Access.
              </div>
            )}

            {(modalAction.type === 'deny' || modalAction.type === 'delete') && (
              <div className="admin-field">
                <label htmlFor="member-action-reason">
                  {modalAction.type === 'deny' ? 'Reason for denying access' : 'Reason for soft deletion'} (required)
                </label>
                <textarea
                  id="member-action-reason"
                  className="admin-input"
                  rows={3}
                  minLength={5}
                  maxLength={500}
                  required
                  placeholder={
                    modalAction.type === 'deny'
                      ? 'Explain why account access is being suspended…'
                      : 'Provide administrative reason for soft-deleting this account…'
                  }
                  value={actionReason}
                  onChange={(event) => setActionReason(event.target.value)}
                />
              </div>
            )}

            {actionError && (
              <div className="admin-error-box" role="alert">
                {actionError}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
              <button
                type="submit"
                className="admin-btn admin-btn--primary"
                disabled={updatingId === modalAction.member.id}
              >
                {updatingId === modalAction.member.id
                  ? 'Applying…'
                  : modalAction.type === 'deny'
                    ? 'Confirm Deny Access'
                    : modalAction.type === 'restore'
                      ? 'Confirm Restore Access'
                      : 'Confirm Delete Account'}
              </button>
              <button
                type="button"
                className="admin-btn admin-btn--secondary"
                disabled={updatingId === modalAction.member.id}
                onClick={() => setModalAction(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="admin-card admin-panel">
        <div className="admin-panel__head">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', flex: '1 1 320px' }}>
            <div style={{ position: 'relative', width: 'min(340px, 100%)' }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }}
              />
              <input
                aria-label={`Search ${isAlumni ? 'alumni' : 'students'}`}
                className="admin-input"
                style={{ paddingLeft: '2.2rem' }}
                placeholder="Search by name, email, or department…"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(1)
                }}
              />
            </div>

            <select
              aria-label={`Filter ${isAlumni ? 'alumni' : 'student'} account status`}
              className="admin-input"
              style={{ width: 'auto', minWidth: '175px' }}
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value)
                setPage(1)
              }}
            >
              <option value="">All account statuses</option>
              <option value="ACTIVE">Active only</option>
              <option value="DENIED">Access Denied</option>
              <option value="DELETED">Deleted (Soft-deleted)</option>
            </select>
          </div>
          <span className="admin-badge admin-badge--neutral">
            Page {page} of {Math.max(1, pages)}
          </span>
        </div>

        {error && (
          <div className="admin-error-box" role="alert">
            Could not load {isAlumni ? 'alumni' : 'student'} accounts.
          </div>
        )}

        {loading ? (
          <p style={{ margin: 0, color: 'var(--ink-soft)' }}>Loading accounts…</p>
        ) : users.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--ink-soft)' }}>
            No {isAlumni ? 'alumni' : 'student'} accounts matched your current filters.
          </p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Full Name</th>
                  <th>Email Address</th>
                  <th>Role</th>
                  <th>Department</th>
                  <th>Account Origin</th>
                  <th>Registered</th>
                  <th>Account Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((member) => {
                  const statusMeta = STATUS_BADGE[member.accountStatus] || {
                    label: member.accountStatus || 'Active',
                    className: 'admin-badge--neutral',
                  }
                  const isActive = member.accountStatus === 'ACTIVE'
                  const isDenied = member.accountStatus === 'DENIED'
                  const isDeleted = member.accountStatus === 'DELETED'
                  return (
                    <tr key={member.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          {member.profileImageUrl ? (
                            <img
                              src={member.profileImageUrl}
                              alt=""
                              style={{ width: '30px', height: '30px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: '1px solid var(--line)' }}
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              style={{
                                width: '30px',
                                height: '30px',
                                borderRadius: '50%',
                                display: 'grid',
                                placeItems: 'center',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                background: 'var(--navy-soft)',
                                color: 'var(--ink)',
                                flexShrink: 0,
                              }}
                            >
                              {member.name?.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || 'A'}
                            </span>
                          )}
                          <strong>{member.name}</strong>
                        </div>
                      </td>
                      <td>{member.email}</td>
                      <td>
                        <span className="admin-badge admin-badge--neutral">{member.role}</span>
                      </td>
                      <td>{member.department || 'Not specified'}</td>
                      <td>
                        <span
                          className={`admin-badge ${
                            member.allowlistEntry ? 'admin-badge--implemented' : 'admin-badge--neutral'
                          }`}
                        >
                          {member.allowlistEntry ? 'Allowlist' : 'Legacy'}
                        </span>
                      </td>
                      <td>{formatShortDate(member.createdAt)}</td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                          <span className={`admin-badge ${statusMeta.className}`}>{statusMeta.label}</span>
                          {isActive && isAlumni && (
                            <span
                              className={`admin-badge ${
                                member.alumniVerified ? 'admin-badge--implemented' : 'admin-badge--planned'
                              }`}
                            >
                              {member.alumniVerified ? 'Authorized' : 'Legacy Review'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                          <button
                            type="button"
                            className="admin-btn admin-btn--secondary"
                            style={{ minHeight: '32px', padding: '0 0.65rem' }}
                            onClick={() => viewProfile(member.id)}
                          >
                            <Eye size={14} />
                            <span>View Profile</span>
                          </button>

                          {isActive && isAlumni && (
                            <button
                              type="button"
                              className="admin-btn admin-btn--secondary"
                              style={{ minHeight: '32px', padding: '0 0.65rem' }}
                              disabled={updatingId === member.id}
                              onClick={() => toggleVerification(member.id, !member.alumniVerified)}
                            >
                              {member.alumniVerified ? <X size={14} /> : <Check size={14} />}
                              <span>{member.alumniVerified ? 'Revoke Auth' : 'Authorize Alumni'}</span>
                            </button>
                          )}

                          {isActive && (
                            <button
                              type="button"
                              className="admin-btn admin-btn--secondary"
                              style={{ minHeight: '32px', padding: '0 0.65rem' }}
                              disabled={updatingId === member.id}
                              onClick={() => openActionModal('deny', member)}
                            >
                              <ShieldOff size={14} />
                              <span>Deny Access</span>
                            </button>
                          )}

                          {isDenied && (
                            <button
                              type="button"
                              className="admin-btn admin-btn--secondary"
                              style={{ minHeight: '32px', padding: '0 0.65rem' }}
                              disabled={updatingId === member.id}
                              onClick={() => openActionModal('restore', member)}
                            >
                              <RotateCcw size={14} />
                              <span>Restore Access</span>
                            </button>
                          )}

                          {!isDeleted && (
                            <button
                              type="button"
                              className="admin-btn admin-btn--secondary"
                              style={{ minHeight: '32px', padding: '0 0.65rem', color: 'var(--danger)' }}
                              disabled={updatingId === member.id}
                              onClick={() => openActionModal('delete', member)}
                            >
                              <Trash2 size={14} />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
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

export default function MembersPage({ role }) {
  return <MembersPageInner key={role} role={role} />
}
