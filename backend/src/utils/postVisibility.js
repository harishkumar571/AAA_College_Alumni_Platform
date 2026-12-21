export const AUDIENCE_ROLES = ['STUDENT', 'ALUMNI', 'STAFF']

export function normalizeAudienceRoles(roles) {
  if (!Array.isArray(roles) || roles.length === 0) {
    return [...AUDIENCE_ROLES]
  }
  const unique = []
  for (const role of roles) {
    if (AUDIENCE_ROLES.includes(role) && !unique.includes(role)) {
      unique.push(role)
    }
  }
  return unique.length > 0 ? unique : [...AUDIENCE_ROLES]
}

export function buildPostVisibilityWhere(viewer) {
  if (!viewer) {
    return {
      visibleToRoles: { hasEvery: AUDIENCE_ROLES },
    }
  }
  const viewerId = viewer.sub || viewer.id
  const viewerRole = viewer.role
  if (viewerRole === 'ADMIN') {
    return {}
  }
  if (!AUDIENCE_ROLES.includes(viewerRole)) {
    return { authorId: viewerId }
  }
  return {
    OR: [
      { authorId: viewerId },
      { visibleToRoles: { has: viewerRole } },
    ],
  }
}

export function buildListingSourcePostWhere(viewer) {
  const postWhere = buildPostVisibilityWhere(viewer)
  return {
    OR: [
      { sourcePost: { is: null } },
      {
        sourcePost: {
          is: {
            isModerated: false,
            author: { accountStatus: 'ACTIVE' },
            ...postWhere,
          },
        },
      },
    ],
  }
}

export function canUserViewPost(post, viewer) {
  if (!post || post.isModerated) return false
  if (post.author?.accountStatus && post.author.accountStatus !== 'ACTIVE') return false
  const allowedRoles = Array.isArray(post.visibleToRoles) && post.visibleToRoles.length > 0
    ? post.visibleToRoles
    : AUDIENCE_ROLES

  if (!viewer) {
    return AUDIENCE_ROLES.every((role) => allowedRoles.includes(role))
  }
  const viewerId = viewer.sub || viewer.id
  if (post.authorId === viewerId) return true
  if (viewer.role === 'ADMIN') return true
  return allowedRoles.includes(viewer.role)
}
