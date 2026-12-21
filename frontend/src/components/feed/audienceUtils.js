export const AUDIENCE_OPTIONS = [
  { role: 'STUDENT', label: 'Student', plural: 'Students' },
  { role: 'ALUMNI', label: 'Alumni', plural: 'Alumni' },
  { role: 'STAFF', label: 'Staff', plural: 'Staff' },
]

export const DEFAULT_AUDIENCE_ROLES = AUDIENCE_OPTIONS.map((item) => item.role)

export function summarizeAudience(selectedRoles = []) {
  const clean = DEFAULT_AUDIENCE_ROLES.filter((role) => selectedRoles.includes(role))
  if (clean.length === 0) {
    return 'Select at least one audience role'
  }
  if (clean.length === DEFAULT_AUDIENCE_ROLES.length) {
    return 'All members (Students, Alumni & Staff)'
  }
  const names = clean.map(
    (role) => AUDIENCE_OPTIONS.find((item) => item.role === role)?.plural || role,
  )
  if (names.length === 1) {
    return `${names[0]} only`
  }
  return `${names[0]} & ${names[1]}`
}

export function getPostAudienceMeta(visibleToRoles) {
  const clean = Array.isArray(visibleToRoles) && visibleToRoles.length > 0
    ? DEFAULT_AUDIENCE_ROLES.filter((role) => visibleToRoles.includes(role))
    : DEFAULT_AUDIENCE_ROLES

  const isAll = clean.length === DEFAULT_AUDIENCE_ROLES.length
  if (isAll) {
    return {
      isAll: true,
      shortLabel: 'All members',
      tooltip: 'Visible to Students, Alumni & Staff',
    }
  }
  const names = clean.map(
    (role) => AUDIENCE_OPTIONS.find((item) => item.role === role)?.plural || role,
  )
  const label = names.length === 1 ? `${names[0]} only` : names.join(' & ')
  return {
    isAll: false,
    shortLabel: label,
    tooltip: `Visible to ${label}`,
  }
}
