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

function scoreField(queryNorm, queryTokens, rawValue, weight) {
  const text = normalizeSearchText(rawValue)
  if (!text || !queryNorm) return 0

  if (text === queryNorm) return 1200 * weight
  if (text.startsWith(queryNorm)) return 950 * weight

  const words = text.split(' ').filter(Boolean)
  if (words.some((word) => word.startsWith(queryNorm))) {
    return 840 * weight
  }
  if (text.includes(queryNorm)) {
    return 680 * weight
  }

  // Multi-word / partial-word and fuzzy typo tolerance
  let tokenScoreSum = 0
  let matchedTokens = 0

  for (const token of queryTokens) {
    let bestTokenScore = 0
    for (const word of words) {
      if (word === token) {
        bestTokenScore = Math.max(bestTokenScore, 700)
        break
      }
      if (word.startsWith(token)) {
        bestTokenScore = Math.max(bestTokenScore, 560)
        continue
      }
      if (token.length >= 2 && word.includes(token)) {
        bestTokenScore = Math.max(bestTokenScore, 440)
        continue
      }

      const maxEdits = maxEditDistance(Math.max(token.length, word.length))
      if (maxEdits > 0 && Math.abs(word.length - token.length) <= maxEdits) {
        const dist = damerauLevenshteinDistance(token, word)
        if (dist <= maxEdits) {
          const proximity = 380 - dist * 95 + (word[0] === token[0] ? 40 : 0)
          bestTokenScore = Math.max(bestTokenScore, proximity)
          continue
        }
      }

      // Handle partial-prefix typos (e.g. "harih" -> "harishkumar")
      if (token.length >= 4 && word.length > token.length) {
        const sliced = word.slice(0, token.length)
        const dist = damerauLevenshteinDistance(token, sliced)
        if (dist <= 1) {
          bestTokenScore = Math.max(bestTokenScore, 340 - dist * 80)
        }
      }
    }

    if (bestTokenScore > 0) {
      matchedTokens += 1
      tokenScoreSum += bestTokenScore
    }
  }

  if (matchedTokens === queryTokens.length && queryTokens.length > 0) {
    return Math.round((tokenScoreSum / queryTokens.length) * weight)
  }

  // Compact comparison (handles missing/extra spaces such as "vishnu priya" vs "vishnupriya")
  const compactQuery = queryNorm.replace(/\s+/g, '')
  const compactText = text.replace(/\s+/g, '')
  if (compactQuery.length >= 3) {
    if (compactText.startsWith(compactQuery)) return 760 * weight
    if (compactText.includes(compactQuery)) return 580 * weight
    const maxCompactEdits = maxEditDistance(compactQuery.length)
    if (maxCompactEdits > 0 && Math.abs(compactText.length - compactQuery.length) <= maxCompactEdits) {
      const dist = damerauLevenshteinDistance(compactQuery, compactText)
      if (dist <= maxCompactEdits) {
        return Math.round((390 - dist * 90) * weight)
      }
    }
  }

  return 0
}

export function scoreMemberMatch(member, rawQuery) {
  const queryNorm = normalizeSearchText(rawQuery)
  if (!queryNorm) return 0
  const queryTokens = queryNorm.split(' ').filter(Boolean)

  const nameScore = scoreField(queryNorm, queryTokens, member.name, 1.0)
  const deptScore = scoreField(queryNorm, queryTokens, member.department, 0.55)
  const companyScore = scoreField(queryNorm, queryTokens, member.company, 0.5)
  const titleScore = scoreField(queryNorm, queryTokens, member.jobTitle, 0.45)
  const headlineScore = scoreField(queryNorm, queryTokens, member.headline, 0.4)
  const locationScore = scoreField(queryNorm, queryTokens, member.location, 0.35)
  const yearScore =
    member.graduationYear && String(member.graduationYear).includes(queryNorm)
      ? (String(member.graduationYear) === queryNorm ? 520 : 320)
      : 0

  const bestPrimary = Math.max(nameScore, deptScore, companyScore, titleScore, headlineScore, locationScore, yearScore)
  if (bestPrimary <= 0) return 0

  // Add subtle secondary boost when multiple profile fields corroborate the match
  const bonus =
    (nameScore > 0 ? deptScore + companyScore + yearScore : nameScore) * 0.15
  return Math.round(bestPrimary + bonus)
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
