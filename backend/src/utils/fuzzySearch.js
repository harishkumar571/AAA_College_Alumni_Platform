export function normalizeSearchText(value) {
  if (value === null || value === undefined) return ''
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function damerauLevenshteinDistance(source, target) {
  const a = source
  const b = target
  const lenA = a.length
  const lenB = b.length
  if (lenA === 0) return lenB
  if (lenB === 0) return lenA

  const matrix = Array.from({ length: lenA + 1 }, () => new Array(lenB + 1).fill(0))
  for (let i = 0; i <= lenA; i += 1) matrix[i][0] = i
  for (let j = 0; j <= lenB; j += 1) matrix[0][j] = j

  for (let i = 1; i <= lenA; i += 1) {
    for (let j = 1; j <= lenB; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let best = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      )
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, matrix[i - 2][j - 2] + 1)
      }
      matrix[i][j] = best
    }
  }
  return matrix[lenA][lenB]
}

function maxEditDistance(length) {
  if (length <= 2) return 0
  if (length <= 5) return 1
  if (length <= 10) return 2
  return 3
}

function scoreSingleTokenAgainstWords(token, words) {
  let best = 0
  for (const word of words) {
    if (word === token) return 720
    if (word.startsWith(token)) {
      best = Math.max(best, 580)
      continue
    }
    if (token.length >= 2 && word.includes(token)) {
      best = Math.max(best, 440)
      continue
    }

    const maxEdits = maxEditDistance(Math.max(token.length, word.length))
    if (maxEdits > 0 && Math.abs(word.length - token.length) <= maxEdits) {
      const dist = damerauLevenshteinDistance(token, word)
      if (dist <= maxEdits) {
        best = Math.max(best, 380 - dist * 95 + (word[0] === token[0] ? 40 : 0))
        continue
      }
    }

    if (token.length >= 4 && word.length > token.length) {
      const sliced = word.slice(0, token.length)
      const dist = damerauLevenshteinDistance(token, sliced)
      if (dist <= 1) {
        best = Math.max(best, 340 - dist * 80)
      }
    }
  }
  return best
}

function scorePhraseMatch(queryNorm, rawValue, weight) {
  const text = normalizeSearchText(rawValue)
  if (!text || !queryNorm) return 0
  if (text === queryNorm) return 1200 * weight
  if (text.startsWith(queryNorm)) return 960 * weight
  const words = text.split(' ').filter(Boolean)
  if (words.some((word) => word.startsWith(queryNorm))) return 840 * weight
  if (text.includes(queryNorm)) return 690 * weight

  const compactQuery = queryNorm.replace(/\s+/g, '')
  const compactText = text.replace(/\s+/g, '')
  if (compactQuery.length >= 3) {
    if (compactText === compactQuery) return 1050 * weight
    if (compactText.startsWith(compactQuery)) return 760 * weight
    if (compactText.includes(compactQuery)) return 580 * weight
    const maxCompactEdits = maxEditDistance(compactQuery.length)
    if (maxCompactEdits > 0 && Math.abs(compactText.length - compactQuery.length) <= maxCompactEdits) {
      const dist = damerauLevenshteinDistance(compactQuery, compactText)
      if (dist <= maxCompactEdits) {
        return Math.round((400 - dist * 90) * weight)
      }
    }
  }
  return 0
}

function expandSearchSynonyms(rawQuery) {
  const normalized = normalizeSearchText(rawQuery)
  if (!normalized) return { queryNorm: '', tokens: [] }
  const extraTokens = []
  if (normalized.includes('cse')) extraTokens.push('computer', 'science')
  if (normalized.includes('aids') || normalized.includes('ai ds')) extraTokens.push('ai', 'ds', 'artificial', 'intelligence', 'data', 'science')
  if (normalized.includes('scientist')) extraTokens.push('science')
  const baseTokens = normalized.split(' ').filter(Boolean)
  return {
    queryNorm: normalized,
    tokens: [...baseTokens, ...extraTokens.filter((t) => !baseTokens.includes(t))],
    coreTokens: baseTokens,
  }
}

export function scoreMemberMatch(member, rawQuery) {
  const { queryNorm, coreTokens } = expandSearchSynonyms(rawQuery)
  if (!queryNorm || coreTokens.length === 0) return 0

  const skillsText = Array.isArray(member.skills) ? member.skills.join(' ') : ''
  const roleWord = member.role ? String(member.role).toLowerCase() : ''

  const fields = [
    { value: member.name, weight: 1.0 },
    { value: member.workingField, weight: 0.82 },
    { value: member.jobTitle, weight: 0.78 },
    { value: member.company, weight: 0.76 },
    { value: skillsText, weight: 0.74 },
    { value: member.department, weight: 0.72 },
    { value: member.headline, weight: 0.56 },
    { value: member.location, weight: 0.45 },
    { value: roleWord, weight: 0.65 },
    { value: member.graduationYear ? String(member.graduationYear) : '', weight: 0.55 },
  ]

  // 1. Phrase / exact / compact match across individual fields
  let bestPhrase = 0
  for (const field of fields) {
    const score = scorePhraseMatch(queryNorm, field.value, field.weight)
    if (score > bestPhrase) bestPhrase = score
  }

  // 2. Cross-field multi-token matching (supports queries like "CSE Data Science", "CSE Alumni", "Python Developer")
  const preparedFields = fields.map((field) => ({
    weight: field.weight,
    words: normalizeSearchText(field.value).split(' ').filter(Boolean),
  }))

  let matchedCoreTokens = 0
  let tokenTotalScore = 0
  for (const token of coreTokens) {
    let tokenCandidates = [token]
    if (token === 'scientist') tokenCandidates.push('science')
    if (token === 'cse') tokenCandidates.push('computer')
    if (token === 'aids') tokenCandidates.push('ai', 'ds')

    let bestForToken = 0
    for (const candidate of tokenCandidates) {
      for (const pf of preparedFields) {
        if (pf.words.length === 0) continue
        const rawScore = scoreSingleTokenAgainstWords(candidate, pf.words)
        if (rawScore > 0) {
          bestForToken = Math.max(bestForToken, rawScore * pf.weight)
        }
      }
    }

    if (bestForToken > 0) {
      matchedCoreTokens += 1
      tokenTotalScore += bestForToken
    }
  }

  if (matchedCoreTokens === 0 && bestPhrase === 0) return 0

  // Require all core tokens to match when multi-word search is entered unless there is a strong phrase hit
  let crossFieldScore = 0
  if (matchedCoreTokens === coreTokens.length) {
    crossFieldScore = Math.round(tokenTotalScore / coreTokens.length) + coreTokens.length * 90
  } else if (coreTokens.length > 1 && matchedCoreTokens >= Math.ceil(coreTokens.length * 0.6)) {
    crossFieldScore = Math.round((tokenTotalScore / coreTokens.length) * 0.6)
  }

  return Math.max(Math.round(bestPhrase), crossFieldScore)
}

export function rankMembersByQuery(members, rawQuery) {
  const queryNorm = normalizeSearchText(rawQuery)
  if (!queryNorm) return members

  return members
    .map((member) => ({ member, score: scoreMemberMatch(member, queryNorm) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return (a.member.name || '').localeCompare(b.member.name || '')
    })
    .map((entry) => entry.member)
}

export function scorePostMatch(post, rawQuery) {
  const { queryNorm, coreTokens } = expandSearchSynonyms(rawQuery)
  if (!queryNorm || coreTokens.length === 0) return 0

  const fields = [
    { value: post.title, weight: 1.0 },
    { value: post.linkedJob?.title, weight: 0.96 },
    { value: post.linkedJob?.company, weight: 0.9 },
    { value: post.linkedJob?.location, weight: 0.78 },
    { value: post.linkedJob?.employmentType, weight: 0.74 },
    { value: post.linkedEvent?.title, weight: 0.96 },
    { value: post.linkedEvent?.location, weight: 0.78 },
    { value: post.customCategory, weight: 0.92 },
    { value: post.body, weight: 0.72 },
    { value: post.author?.name, weight: 0.7 },
    { value: post.author?.department, weight: 0.6 },
    { value: post.author?.workingField, weight: 0.6 },
    { value: post.author?.company, weight: 0.55 },
  ]

  let bestPhrase = 0
  for (const field of fields) {
    const score = scorePhraseMatch(queryNorm, field.value, field.weight)
    if (score > bestPhrase) bestPhrase = score
  }

  const preparedFields = fields.map((field) => ({
    weight: field.weight,
    words: normalizeSearchText(field.value).split(' ').filter(Boolean),
  }))

  let matched = 0
  let totalScore = 0
  for (const token of coreTokens) {
    let bestForToken = 0
    for (const pf of preparedFields) {
      if (pf.words.length === 0) continue
      const rawScore = scoreSingleTokenAgainstWords(token, pf.words)
      if (rawScore > 0) {
        bestForToken = Math.max(bestForToken, rawScore * pf.weight)
      }
    }
    if (bestForToken > 0) {
      matched += 1
      totalScore += bestForToken
    }
  }

  if (matched === 0 && bestPhrase === 0) return 0
  if (matched === coreTokens.length) {
    return Math.max(Math.round(bestPhrase), Math.round(totalScore / coreTokens.length) + coreTokens.length * 70)
  }
  return Math.round(bestPhrase)
}

export function rankPostsByQuery(posts, rawQuery) {
  const queryNorm = normalizeSearchText(rawQuery)
  if (!queryNorm) return posts

  return posts
    .map((post) => ({ post, score: scorePostMatch(post, queryNorm) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return new Date(b.post.createdAt).getTime() - new Date(a.post.createdAt).getTime()
    })
    .map((entry) => entry.post)
}
