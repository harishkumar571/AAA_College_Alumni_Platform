import { prisma } from '../config/database.js'

export const STANDARD_DEPARTMENTS = ['CSE', 'IT', 'ECE', 'EEE', 'Mechanical', 'Civil', 'AI & DS']

export const STANDARD_WORKING_FIELDS = [
  'Software Development',
  'Data Science',
  'Artificial Intelligence',
  'Cybersecurity',
  'Cloud Computing',
  'Networking',
  'Core Engineering',
  'Management',
  'Business',
]

export const CURATED_CUSTOM_CATEGORIES = [
  'Hackathon',
  'Workshop',
  'Seminar',
  'Webinar',
  'Competition',
  'Certification',
  'Achievement',
  'Research',
  'Technical Symposium',
]

const DEPARTMENT_ALIASES = {
  cse: ['cse', 'computer science', 'computer science and engineering'],
  it: ['it', 'information technology'],
  ece: ['ece', 'electronics and communication'],
  eee: ['eee', 'electrical and electronics'],
  mechanical: ['mechanical', 'mech', 'mechanical engineering'],
  civil: ['civil', 'civil engineering'],
  'ai & ds': ['ai & ds', 'aids', 'ai&ds', 'ai and ds', 'artificial intelligence and data science', 'ai ds'],
}

export function normalizeSpaceText(value) {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim()
}

export function parseListQueryParam(value) {
  if (!value) return []
  const rawList = Array.isArray(value) ? value : String(value).split(',')
  const seen = new Set()
  const result = []
  for (const item of rawList) {
    const cleaned = normalizeSpaceText(item)
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      result.push(cleaned)
    }
  }
  return result
}

export function normalizeCustomCategoryName(raw) {
  const cleaned = normalizeSpaceText(raw)
  const key = cleaned.toLowerCase()
  const curatedMatch = CURATED_CUSTOM_CATEGORIES.find((item) => item.toLowerCase() === key)
  return {
    label: curatedMatch || cleaned,
    key,
  }
}

function buildDepartmentTermClause(selectedDept) {
  const key = selectedDept.toLowerCase()
  const aliases = DEPARTMENT_ALIASES[key]
  if (aliases) {
    return {
      OR: aliases.map((alias) => ({ department: { contains: alias, mode: 'insensitive' } })),
    }
  }
  return {
    OR: [
      { department: { equals: selectedDept, mode: 'insensitive' } },
      { department: { contains: selectedDept, mode: 'insensitive' } },
    ],
  }
}

function buildWorkingFieldTermClause(selectedField) {
  return {
    OR: [
      { workingField: { equals: selectedField, mode: 'insensitive' } },
      { workingField: { contains: selectedField, mode: 'insensitive' } },
    ],
  }
}

export function buildUserFilterWhere(departments = [], workingFields = []) {
  const andConditions = []
  if (departments.length > 0) {
    andConditions.push({
      OR: departments.map(buildDepartmentTermClause),
    })
  }
  if (workingFields.length > 0) {
    andConditions.push({
      OR: workingFields.map(buildWorkingFieldTermClause),
    })
  }
  return andConditions.length > 0 ? { AND: andConditions } : {}
}

function mergeDistinctOptions(standardList, dbValues, canonicalMap = null) {
  const seen = new Map()
  for (const std of standardList) {
    seen.set(std.toLowerCase(), std)
  }
  for (const raw of dbValues) {
    const cleaned = normalizeSpaceText(raw)
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (canonicalMap && canonicalMap[key]) continue
    if (!seen.has(key)) {
      seen.set(key, cleaned)
    }
  }
  return [...seen.values()]
}

export async function getAvailableFilterOptions({ role } = {}) {
  const rows = await prisma.user.findMany({
    where: {
      accountStatus: 'ACTIVE',
      role: role || { in: ['STUDENT', 'ALUMNI', 'STAFF'] },
    },
    select: {
      department: true,
      workingField: true,
    },
    take: 1000,
  })

  const departmentAliasIndex = {}
  for (const [stdKey, aliases] of Object.entries(DEPARTMENT_ALIASES)) {
    for (const alias of aliases) departmentAliasIndex[alias] = stdKey
  }

  const dbDepts = rows.map((row) => row.department).filter(Boolean)
  const dbFields = rows.map((row) => row.workingField).filter(Boolean)

  return {
    departments: mergeDistinctOptions(STANDARD_DEPARTMENTS, dbDepts, departmentAliasIndex),
    workingFields: mergeDistinctOptions(STANDARD_WORKING_FIELDS, dbFields),
  }
}
