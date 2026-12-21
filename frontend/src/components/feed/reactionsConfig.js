export const REACTIONS = [
  { type: 'LIKE', label: 'Like', emoji: '👍', color: '#0A66C2', bg: '#378FE9', darkColor: '#70B5F9' },
  { type: 'CELEBRATE', label: 'Celebrate', emoji: '👏', color: '#2F7D32', bg: '#6DAE4F', darkColor: '#86EFAC' },
  { type: 'SUPPORT', label: 'Support', emoji: '🤲', color: '#6D48C5', bg: '#9B75E6', darkColor: '#C4B5FD' },
  { type: 'LOVE', label: 'Love', emoji: '❤️', color: '#C92A2A', bg: '#DF4844', darkColor: '#FDA4AF' },
  { type: 'INSIGHTFUL', label: 'Insightful', emoji: '💡', color: '#A66D0D', bg: '#F2B43F', darkColor: '#FCD34D' },
  { type: 'FUNNY', label: 'Funny', emoji: '😄', color: '#0B7C8F', bg: '#38BBD0', darkColor: '#67E8F9' },
]

export const REACTION_MAP = Object.fromEntries(REACTIONS.map((item) => [item.type, item]))
