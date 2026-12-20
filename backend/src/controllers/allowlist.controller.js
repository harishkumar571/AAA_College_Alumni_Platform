import {
  grantAllowlistAccess,
  listAllowlistEntries,
  restoreAllowlistAccess,
  revokeAllowlistAccess,
  updateAllowlistAssignedRole,
} from '../services/allowlist.service.js'

export async function listAllowlist(req, res) {
  const { page, limit, search, role, status, registrationStatus } = req.validated.query
  const result = await listAllowlistEntries({ page, limit, search, role, status, registrationStatus })
  res.json(result)
}

export async function grantAllowlist(req, res) {
  const { email, role } = req.validated.body
  const entry = await grantAllowlistAccess({ email, role, adminId: req.user.sub })
  res.status(201).json({ data: entry })
}

export async function updateAllowlistRole(req, res) {
  const entry = await updateAllowlistAssignedRole({
    id: req.validated.params.allowlistId,
    role: req.validated.body.role,
    adminId: req.user.sub,
  })
  res.json({ data: entry })
}

export async function revokeAllowlist(req, res) {
  const entry = await revokeAllowlistAccess({
    id: req.validated.params.allowlistId,
    adminId: req.user.sub,
  })
  res.json({ data: entry })
}

export async function restoreAllowlist(req, res) {
  const entry = await restoreAllowlistAccess({
    id: req.validated.params.allowlistId,
    adminId: req.user.sub,
  })
  res.json({ data: entry })
}
