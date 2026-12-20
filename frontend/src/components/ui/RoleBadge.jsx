const ROLE_CONFIG = {
  STUDENT: { label: 'Student', className: 'role-badge--student' },
  ALUMNI: { label: 'Alumni', className: 'role-badge--alumni' },
  STAFF: { label: 'Staff', className: 'role-badge--staff' },
  ADMIN: { label: 'Admin', className: 'role-badge--staff' },
}

function RoleBadge({ role, className = '' }) {
  if (!role) return null
  const normalized = String(role).toUpperCase()
  const config = ROLE_CONFIG[normalized] || { label: normalized.toLowerCase(), className: 'role-badge--student' }
  return (
    <span className={`role-badge ${config.className} ${className}`.trim()}>
      {config.label}
    </span>
  )
}

export default RoleBadge
