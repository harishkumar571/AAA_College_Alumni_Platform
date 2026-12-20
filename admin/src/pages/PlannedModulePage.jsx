import { Info } from 'lucide-react'
import { useEffect, useState } from 'react'
import adminApi from '../services/adminApi.js'

export default function PlannedModulePage({ title, description, metricKey, metricLabel }) {
  const [count, setCount] = useState(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    adminApi
      .get('/admin/metrics')
      .then(({ data }) => {
        if (active) setCount(data.data?.[metricKey] ?? null)
      })
      .catch(() => {
        if (active) setError(true)
      })
    return () => {
      active = false
    }
  }, [metricKey])

  return (
    <>
      <div className="admin-page-head">
        <div>
          <p className="admin-eyebrow">Planned Administration Module</p>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <span className="admin-badge admin-badge--planned">
          <Info size={13} /> Planned Module
        </span>
      </div>

      <section className="admin-card admin-panel" style={{ display: 'grid', gap: '1rem' }}>
        <div>
          <span style={{ fontSize: '0.82rem', color: 'var(--ink-soft)', fontWeight: 600 }}>
            {metricLabel}
          </span>
          <div style={{ fontSize: '1.85rem', fontWeight: 700, marginTop: '0.25rem' }}>
            {error ? 'Unavailable' : count === null ? 'Loading…' : count}
          </div>
        </div>

        <p style={{ margin: 0, color: 'var(--ink-soft)', maxWidth: '64ch' }}>
          Dedicated administrative creation, editing, and bulk management controls for {title.toLowerCase()} are
          scheduled for a later development phase after email allowlist onboarding is complete. Only the live
          database count above is displayed here so no nonfunctional controls are shown.
        </p>
      </section>
    </>
  )
}
