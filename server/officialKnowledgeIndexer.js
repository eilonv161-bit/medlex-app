import { load as loadHtml } from 'cheerio'

const BTL_BASE = 'https://www.btl.gov.il'
const GOV_BASE = 'https://www.gov.il'
const SHIKUM_SITEMAP = 'https://shikum.mod.gov.il/sitemap.xml'
const CACHE_TTL_MS = 6 * 60 * 60 * 1000

const BTL_START_PAGES = [
  'https://www.btl.gov.il/benefits/Disability/Pages/default.aspx',
  'https://www.btl.gov.il/benefits/Work_Injury/Pages/default.aspx',
  'https://www.btl.gov.il/benefits/Vocational_Rehabilitation/Pages/default.aspx',
  'https://www.btl.gov.il/benefits/Mobility/Pages/default.aspx',
]

const BTL_ALLOWED_SEGMENTS = [
  '/benefits/disability/',
  '/benefits/work_injury/',
  '/benefits/vocational_rehabilitation/',
  '/benefits/mobility/',
  '/benefits/medical_committees/',
]

const GOV_START_PAGES = [
  'https://www.gov.il/he/departments/Units/medical-committees-dep',
  'https://www.gov.il/he/service/vehicle-adaptation-and-driving-accessories-committee',
  'https://www.gov.il/he/departments/ministry_of_health',
  'https://www.gov.il/he/departments/ministry_of_defense',
  'https://www.gov.il/he/departments/legal_aid',
]

const GOV_ALLOWED_SEGMENTS = ['/he/service/', '/he/departments/']

const GOV_KEYWORDS = [
  'נכות',
  'נכה',
  'ועדה',
  'ועדות',
  'רפואי',
  'זכויות',
  'שיקום',
  'ערעור',
  'ניידות',
  'ליווי',
  'medical',
  'disability',
  'committee',
  'appeal',
  'rehabilitation',
  'mobility',
  'vehicle',
  'legal',
]

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Accept-Language': 'he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7',
}

const QUERY_EXPANSION_RULES = [
  { terms: ['רכב', 'ניידות', 'mobility', 'vehicle', 'transportation', 'medical vehicle', 'parking badge', 'driving'] },
  { terms: ['חניה', 'תו חניה', 'parking', 'parking badge', 'תג חניה'] },
  { terms: ['נהיגה', 'driving', 'driving lessons', 'אביזרי נהיגה', 'accessories'] },
  { terms: ['קצבה', 'תגמול', 'גמלה', 'benefit', 'allowance', 'payment'] },
  { terms: ['ערעור', 'השגה', 'appeal', 'objection'] },
  { terms: ['ועדה', 'ועדה רפואית', 'medical committee', 'committees'] },
  { terms: ['שיקום', 'rehabilitation', 'vocational rehabilitation'] },
  { terms: ['טופס', 'form', 'application', 'claim'] },
  { terms: ['רופא', 'medical', 'doctor', 'treatment', 'clinic'] },
  { terms: ['אחוזים', 'נכות', 'disability', 'impairment'] },
]

const SLUG_TITLE_MAP = new Map([
  ['driving lessons', 'שיעורי נהיגה'],
  ['parking badge', 'תג חניה לנכה'],
  ['mobility', 'ניידות'],
  ['vehicle adaptation and driving accessories committee', 'ועדה להתאמת רכב ואביזרי נהיגה'],
  ['medical committees dep', 'אגף הוועדות הרפואיות'],
  ['work injury', 'נפגעי עבודה'],
  ['vocational rehabilitation', 'שיקום מקצועי'],
  ['disability', 'נכות כללית'],
  ['appeal', 'ערעור'],
  ['recognition', 'הכרה'],
  ['rights', 'זכויות והטבות'],
  ['rehabilitation', 'שיקום'],
  ['transportation', 'תחבורה וניידות'],
  ['housing', 'דיור'],
  ['family', 'משפחה וליווי'],
])

const cache = {
  generatedAt: 0,
  items: [],
}

function nowIsoDate() {
  return new Date().toISOString().slice(0, 10)
}

function normalizeSpace(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokenizeQuery(value) {
  return normalizeSpace(value)
    .toLowerCase()
    .split(/[\s,.;:!?()[\]{}"'_/\-\\|]+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2)
}

export function buildOfficialKnowledgeQueryVariants(query = '') {
  const normalized = normalizeSpace(query).toLowerCase()
  const terms = new Set([normalized, ...tokenizeQuery(normalized)].filter(Boolean))

  for (const rule of QUERY_EXPANSION_RULES) {
    const normalizedRuleTerms = rule.terms.map((item) => normalizeSpace(item).toLowerCase()).filter(Boolean)
    if (normalizedRuleTerms.some((item) => terms.has(item) || normalized.includes(item))) {
      for (const item of normalizedRuleTerms) {
        terms.add(item)
        for (const token of tokenizeQuery(item)) terms.add(token)
      }
    }
  }

  return [...terms].filter(Boolean)
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function titleFromUrl(url) {
  try {
    const parsed = new URL(url)
    const chunks = parsed.pathname
      .split('/')
      .map((part) => safeDecode(part))
      .filter(Boolean)
    const last = chunks[chunks.length - 1] || ''
    const cleaned = last
      .replace(/\.aspx$/i, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (!cleaned || cleaned.toLowerCase() === 'default') return 'מידע רשמי'
    const mapped = SLUG_TITLE_MAP.get(cleaned.toLowerCase())
    if (mapped) return mapped
    return cleaned
  } catch {
    return 'מידע רשמי'
  }
}

function inferTopicFromUrl(url, authority) {
  const lower = String(url || '').toLowerCase()

  if (authority === 'idf') {
    if (lower.includes('/recognition')) return 'הכרה, ועדה רפואית וערעור'
    if (lower.includes('/medical')) return 'זכויות רפואיות וטיפולים'
    if (lower.includes('/rehabilitation')) return 'שיקום מקצועי, לימודים ותעסוקה'
    if (lower.includes('/rights')) return 'זכויות והטבות לפי סוג פגיעה'
    if (lower.includes('/transportation') || lower.includes('/vehicle')) return 'ניידות ורכב רפואי'
    if (lower.includes('/housing') || lower.includes('/apartment')) return 'דיור והקלות'
    if (lower.includes('/family')) return 'משפחה וליווי'
    if (lower.includes('/contactus')) return 'מוקדי קשר ופניות ציבור'
    if (lower.includes('/about/publications') || lower.includes('/about/providers')) return 'נהלים, פרסומים וספקים'
    return 'אגף השיקום - מידע רשמי'
  }

  if (authority === 'gov') {
    if (lower.includes('medical-committees')) return 'ועדות רפואיות ושירותי ערר'
    if (lower.includes('vehicle') || lower.includes('driving') || lower.includes('mobility')) return 'ניידות והתאמות רכב'
    if (lower.includes('/service/')) return 'שירות ממשלתי לזכויות ומיצוי'
    return 'שירותים ממשלתיים - מידע רשמי'
  }

  if (lower.includes('/disability/')) return 'נכות כללית'
  if (lower.includes('/work_injury/')) return 'נפגעי עבודה'
  if (lower.includes('/vocational_rehabilitation/')) return 'שיקום מקצועי'
  if (lower.includes('/mobility/')) return 'ניידות והטבות רכב'
  if (lower.includes('/medical_committees/') || lower.includes('committee')) return 'ועדות רפואיות וערעור'
  return 'ביטוח לאומי - מידע רשמי'
}

function makeId(authority, url) {
  return `${authority}-${String(url).replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase()}`
}

function dedupeByUrl(items) {
  const map = new Map()
  for (const item of items) {
    const key = String(item?.url || '').trim()
    if (!key) continue
    if (!map.has(key)) {
      map.set(key, item)
      continue
    }
    const existing = map.get(key)
    if (!existing.title || existing.title === 'מידע רשמי') {
      map.set(key, { ...existing, title: item.title || existing.title })
    }
  }
  return [...map.values()]
}

function filterUsefulShikumUrl(url) {
  const lower = String(url || '').toLowerCase()
  if (!lower.startsWith('https://shikum.mod.gov.il/')) return false
  if (lower.includes('/updates/')) return false
  if (lower.endsWith('/search') || lower.includes('/search/')) return false

  return (
    lower.includes('/recognition') ||
    lower.includes('/medical') ||
    lower.includes('/rehabilitation') ||
    lower.includes('/rights') ||
    lower.includes('/transportation') ||
    lower.includes('/housing') ||
    lower.includes('/family') ||
    lower.includes('/contactus') ||
    lower.includes('/about/publications') ||
    lower.includes('/about/providers') ||
    lower.includes('/about/accessibility')
  )
}

async function fetchShikumOfficialIndex(limit = 220) {
  const response = await fetch(SHIKUM_SITEMAP, { headers: DEFAULT_HEADERS })
  if (!response.ok) {
    throw new Error(`shikum sitemap failed: ${response.status}`)
  }

  const xml = await response.text()
  const matches = [...xml.matchAll(/<url>\s*<loc>(.*?)<\/loc>\s*<lastmod>(.*?)<\/lastmod>\s*<\/url>/g)]
  const items = matches
    .map((match) => ({ url: match[1], lastmod: match[2] }))
    .filter((entry) => filterUsefulShikumUrl(entry.url))
    .slice(0, Math.max(1, limit))
    .map((entry) => ({
      id: makeId('idf', entry.url),
      authority: 'idf',
      title: titleFromUrl(entry.url),
      url: entry.url,
      sourceType: 'official',
      topic: inferTopicFromUrl(entry.url, 'idf'),
      verifiedAt: String(entry.lastmod || nowIsoDate()).slice(0, 10),
    }))

  return dedupeByUrl(items)
}

function normalizeBtlHref(href) {
  const raw = String(href || '').trim()
  if (!raw) return ''
  if (raw.startsWith('#')) return ''
  if (raw.toLowerCase().startsWith('javascript:')) return ''
  if (raw.includes('NaN')) return ''

  let absolute = raw
  if (raw.startsWith('/')) absolute = `${BTL_BASE}${raw}`
  if (!absolute.startsWith(BTL_BASE)) return ''

  try {
    const parsed = new URL(absolute)
    parsed.hash = ''
    parsed.search = ''
    return parsed.toString()
  } catch {
    return ''
  }
}

function isAllowedBtlPath(url) {
  const lower = String(url || '').toLowerCase()
  return BTL_ALLOWED_SEGMENTS.some((segment) => lower.includes(segment))
}

function normalizeGovHref(href) {
  const raw = String(href || '').trim()
  if (!raw) return ''
  if (raw.startsWith('#')) return ''
  if (raw.toLowerCase().startsWith('javascript:')) return ''

  let absolute = raw
  if (raw.startsWith('/')) absolute = `${GOV_BASE}${raw}`
  if (!absolute.startsWith(GOV_BASE)) return ''

  try {
    const parsed = new URL(absolute)
    parsed.hash = ''
    parsed.search = ''
    return parsed.toString()
  } catch {
    return ''
  }
}

function isAllowedGovPath(url) {
  const lower = String(url || '').toLowerCase()
  if (!GOV_ALLOWED_SEGMENTS.some((segment) => lower.includes(segment))) return false
  if (lower.includes('/news/')) return false
  if (lower.includes('/forms/')) return false
  return true
}

function govLinkLooksRelevant(titleText, url) {
  const text = `${String(titleText || '')} ${String(url || '')}`.toLowerCase()
  return GOV_KEYWORDS.some((token) => text.includes(token))
}

async function fetchBtlOfficialIndex(limit = 160) {
  const map = new Map()
  for (const pageUrl of BTL_START_PAGES) {
    try {
      const response = await fetch(pageUrl, { headers: DEFAULT_HEADERS })
      if (!response.ok) continue
      const html = await response.text()
      const $ = loadHtml(html)
      $('a[href]').each((_idx, element) => {
        const href = String($(element).attr('href') || '').trim()
        const absolute = normalizeBtlHref(href)
        if (!absolute) return
        if (!isAllowedBtlPath(absolute)) return
        const titleText = normalizeSpace($(element).text())
        if (!map.has(absolute)) {
          map.set(absolute, {
            id: makeId('btl', absolute),
            authority: 'btl',
            title: titleText || titleFromUrl(absolute),
            url: absolute,
            sourceType: 'official',
            topic: inferTopicFromUrl(absolute, 'btl'),
            verifiedAt: nowIsoDate(),
          })
        }
      })
    } catch {
      // Best effort; continue collecting from remaining pages.
    }
  }

  return dedupeByUrl([...map.values()]).slice(0, Math.max(1, limit))
}

async function fetchGovOfficialIndex(limit = 180) {
  const map = new Map()
  for (const pageUrl of GOV_START_PAGES) {
    if (!map.has(pageUrl)) {
      map.set(pageUrl, {
        id: makeId('gov', pageUrl),
        authority: 'gov',
        title: titleFromUrl(pageUrl),
        url: pageUrl,
        sourceType: 'official',
        topic: inferTopicFromUrl(pageUrl, 'gov'),
        verifiedAt: nowIsoDate(),
      })
    }
  }
  for (const pageUrl of GOV_START_PAGES) {
    try {
      const response = await fetch(pageUrl, { headers: DEFAULT_HEADERS })
      if (!response.ok) continue
      const html = await response.text()
      const $ = loadHtml(html)
      $('a[href]').each((_idx, element) => {
        const href = String($(element).attr('href') || '').trim()
        const absolute = normalizeGovHref(href)
        if (!absolute) return
        if (!isAllowedGovPath(absolute)) return
        const titleText = normalizeSpace($(element).text())
        if (!govLinkLooksRelevant(titleText, absolute)) return
        if (!map.has(absolute)) {
          map.set(absolute, {
            id: makeId('gov', absolute),
            authority: 'gov',
            title: titleText || titleFromUrl(absolute),
            url: absolute,
            sourceType: 'official',
            topic: inferTopicFromUrl(absolute, 'gov'),
            verifiedAt: nowIsoDate(),
          })
        }
      })
    } catch {
      // Best effort; continue collecting from remaining pages.
    }
  }

  return dedupeByUrl([...map.values()]).slice(0, Math.max(1, limit))
}

function scoreItemAgainstQuery(item, query) {
  const q = normalizeSpace(query).toLowerCase()
  const variants = buildOfficialKnowledgeQueryVariants(q)
  const title = String(item.title || '').toLowerCase()
  const topic = String(item.topic || '').toLowerCase()
  const url = String(item.url || '').toLowerCase()
  let score = 0
  if (q && title.includes(q)) score += 8
  if (q && topic.includes(q)) score += 6
  if (q && url.includes(q)) score += 2

  for (const variant of variants) {
    if (!variant || variant === q) continue
    if (title.includes(variant)) score += 4
    if (topic.includes(variant)) score += 3
    if (url.includes(variant)) score += 1
  }
  return score
}

function searchItems(items, query, limit = 120) {
  const q = normalizeSpace(query)
  if (!q) return items.slice(0, limit)
  return items
    .map((item) => ({ item, score: scoreItemAgainstQuery(item, q) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item)
    .slice(0, limit)
}

export async function getOfficialKnowledgeIndex({
  query = '',
  limit = 120,
  forceRefresh = false,
} = {}) {
  const now = Date.now()
  if (!forceRefresh && cache.items.length > 0 && now - cache.generatedAt < CACHE_TTL_MS) {
    return {
      items: searchItems(cache.items, query, limit),
      generatedAt: new Date(cache.generatedAt).toISOString(),
      cached: true,
      total: cache.items.length,
    }
  }

  const [shikumItems, btlItems, govItems] = await Promise.all([
    fetchShikumOfficialIndex(260),
    fetchBtlOfficialIndex(200),
    fetchGovOfficialIndex(200),
  ])

  const merged = dedupeByUrl([...shikumItems, ...btlItems, ...govItems]).sort((a, b) =>
    String(a.title || '').localeCompare(String(b.title || ''), 'he'),
  )

  cache.items = merged
  cache.generatedAt = now

  return {
    items: searchItems(merged, query, limit),
    generatedAt: new Date(cache.generatedAt).toISOString(),
    cached: false,
    total: merged.length,
  }
}
