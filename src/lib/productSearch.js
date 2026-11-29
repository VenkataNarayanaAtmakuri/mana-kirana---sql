export function normalizeProductSearch(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLocaleLowerCase('en-IN')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function editDistance(left, right, limit) {
  const a = Array.from(left)
  const b = Array.from(right)
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let previous = Array.from({ length: b.length + 1 }, (_value, index) => index)

  for (let row = 1; row <= a.length; row += 1) {
    const current = [row]
    let rowMinimum = row
    for (let column = 1; column <= b.length; column += 1) {
      const cost = a[row - 1] === b[column - 1] ? 0 : 1
      const distance = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + cost)
      current[column] = distance
      rowMinimum = Math.min(rowMinimum, distance)
    }
    if (rowMinimum > limit) return limit + 1
    previous = current
  }

  return previous[b.length]
}

function tokenMatch(queryToken, candidateTokens) {
  if (queryToken.length < 2) return null
  let best = null
  for (const candidate of candidateTokens) {
    if (!candidate) continue
    if (candidate === queryToken) return { score: 1 }
    if (candidate.includes(queryToken) || queryToken.includes(candidate)) {
      const score = Math.min(candidate.length, queryToken.length) / Math.max(candidate.length, queryToken.length)
      if (!best || score > best.score) best = { score }
      continue
    }

    const allowedDistance = queryToken.length < 5 ? 1 : 2
    const distance = editDistance(queryToken, candidate, allowedDistance)
    if (distance > allowedDistance) continue
    const score = 1 - distance / Math.max(queryToken.length, candidate.length)
    if (!best || score > best.score) best = { score }
  }
  return best
}

export function rankProductSuggestions(query, items, { limit = 3, getFields, filter } = {}) {
  const normalizedQuery = normalizeProductSearch(query)
  const queryTokens = normalizedQuery.split(' ').filter((token) => token.length >= 2)
  if (queryTokens.length === 0 || Array.from(normalizedQuery).length < 3) return []

  const suggestions = []
  for (const item of items || []) {
    if (filter && !filter(item)) continue
    const fields = (getFields ? getFields(item) : [item.name, item.local])
      .flatMap((field) => Array.isArray(field) ? field : [field])
      .map(normalizeProductSearch)
      .filter(Boolean)
    const candidateTokens = fields.flatMap((field) => field.split(' '))
    const matches = queryTokens.map((token) => tokenMatch(token, candidateTokens))
    if (matches.some((match) => !match)) continue

    const score = matches.reduce((total, match) => total + match.score, 0) / matches.length
    if (score < 0.65) continue
    suggestions.push({ item, score })
  }

  return suggestions.sort((left, right) => right.score - left.score).slice(0, limit)
}
