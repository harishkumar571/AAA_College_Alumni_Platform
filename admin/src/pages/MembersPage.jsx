import { Check, Search, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import adminApi from '../services/adminApi.js'

export default function MembersPage({ role }) {
  const isAlumni = role === 'ALUMNI'
  const [users, setUsers] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [updatingId, setUpdatingId] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(false)
    try {
      const { data } = await adminApi.get('/admin/users', {
        params: {
          role,
          page,
          limit: 20,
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
  }, [role, page, search])

  useEffect(() => {
    const timer = setTimeout(load, search ? 250 : 0)
    return () => clearTimeout(timer)
  }, [load, search])

  async function toggleVerification(userId, verified) {
    setUpdatingId(userId)
    try {
      await adminApi.patch(`/admin/alumni/${userId}/verification`, { verified })
      toast.success(verified ? 'Alumni account verified.' : 'Alumni verification removed.')
      load()
    } catch (requestError) {
      toast.error(requestError.response?.data?.error || 'Could not update verification status.')
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <>
      <div className="admin-page-head">
        <div>
          <p className="admin-eyebrow">Community Directory</p>
          <h1>{isAlumni ? 'Alumni Accounts' : 'Student Accounts'}</h1>
          <p>
            {isAlumni
              ? 'View registered alumni accounts and manage verification status.'
              : 'View registered student accounts and publishing approval status.'}
          </p>
        </div>
        <span className="admin-badge admin-badge--implemented">Live Database View ({total})</span>
      </div>

      <section className="admin-card admin-panel">
        <div className="admin-panel__head">
          <div style={{ position: 'relative', width: 'min(360px, 100%)' }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }}
            />
            <input
              aria-label={`Search ${isAlumni ? 'alumni' : 'students'}`}
              className="admin-input"
              style={{ paddingLeft: '2.2rem' }}
              placeholder="Search by name or email…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
            />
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
            No {isAlumni ? 'alumni' : 'student'} accounts matched your search.
          </p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Account Origin</th>
                  <th>{isAlumni ? 'Verification' : 'Publishing Access'}</th>
                  <th>Joined</th>
                  {isAlumni && <th>Action</th>}
                </tr>
              </thead>
              <tbody>
                {users.map((member) => (
                  <tr key={member.id}>
                    <td><strong>{member.name}</strong></td>
                    <td>{member.email}</td>
                    <td>
                      <span
                        className={`admin-badge ${
                          member.allowlistEntry ? 'admin-badge--implemented' : 'admin-badge--neutral'
                        }`}
                      >
                        {member.allowlistEntry ? 'Allowlist' : 'Legacy account'}
                      </span>
                    </td>
                    <td>
                      {isAlumni ? (
                        <span
                          className={`admin-badge ${
                            member.alumniVerified ? 'admin-badge--implemented' : 'admin-badge--planned'
                          }`}
                        >
                          {member.alumniVerified ? 'Verified' : 'Pending'}
                        </span>
                      ) : (
                        <span
                          className={`admin-badge ${
                            member.canPublish ? 'admin-badge--implemented' : 'admin-badge--neutral'
                          }`}
                        >
                          {member.canPublish ? 'Approved' : 'Read only'}
                        </span>
                      )}
                    </td>
                    <td>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(member.createdAt))}</td>
                    {isAlumni && (
                      <td>
                        <button
                          type="button"
                          className="admin-btn admin-btn--secondary"
                          disabled={updatingId === member.id}
                          onClick={() => toggleVerification(member.id, !member.alumniVerified)}
                        >
                          {member.alumniVerified ? (
                            <>
                              <X size={14} /> <span>Unverify</span>
                            </>
                          ) : (
                            <>
                              <Check size={14} /> <span>Verify</span>
                            </>
                          )}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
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
