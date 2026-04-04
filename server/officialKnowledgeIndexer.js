import { load as loadHtml } from 'cheerio'
import { readOfficialKnowledgeDb } from './officialKnowledgeStore.js'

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

function buildStoredIndexItems(db) {
  const sources = Array.isArray(db?.sources) ? db.sources : []
  return dedupeByUrl(
    sources
      .filter((source) => source && !source.removedAt && String(source.url || '').trim())
      .map((source) => ({
        id: source.id || makeId(source.sourceOrg || source.sourceAuthority || 'gov', source.url),
        authority: source.sourceOrg || source.sourceAuthority || sourceOrgFromUrl(source.url),
        title: normalizeSpace(source.title) || titleFromUrl(source.url),
        url: source.url,
        sourceType: 'official',
        topic: normalizeSpace(source.pageType) || inferTopicFromUrl(source.url, source.sourceOrg || source.sourceAuthority),
        verifiedAt: String(source.lastCheckedAt || source.pageUpdatedAt || source.crawlDate || nowIsoDate()).slice(0, 10),
      })),
  ).sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'he'))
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

function derivePageTitle($, pageUrl) {
  const title = normalizeSpace(
    $('meta[property="og:title"]').attr('content') ||
      $('title').first().text() ||
      $('h1').first().text() ||
      titleFromUrl(pageUrl),
  )
  return title || titleFromUrl(pageUrl)
}

async function crawlOfficialIndex({
  startPages = [],
  normalizeHref,
  isAllowedPath,
  isRelevantLink = () => true,
  authority,
  limit = 180,
}) {
  const map = new Map()
  const queue = dedupeByUrl(
    startPages.map((url) => ({
      id: makeId(authority, url),
      authority,
      title: titleFromUrl(url),
      url,
      sourceType: 'official',
      topic: inferTopicFromUrl(url, authority),
      verifiedAt: nowIsoDate(),
    })),
  ).map((item) => item.url)
  const fetched = new Set()

  while (queue.length > 0 && map.size < Math.max(1, limit)) {
    const pageUrl = queue.shift()
    if (!pageUrl || fetched.has(pageUrl)) continue
    fetched.add(pageUrl)

    if (!map.has(pageUrl)) {
      map.set(pageUrl, {
        id: makeId(authority, pageUrl),
        authority,
        title: titleFromUrl(pageUrl),
        url: pageUrl,
        sourceType: 'official',
        topic: inferTopicFromUrl(pageUrl, authority),
        verifiedAt: nowIsoDate(),
      })
    }

    try {
      const response = await fetch(pageUrl, { headers: DEFAULT_HEADERS })
      if (!response.ok) continue
      const html = await response.text()
      const $ = loadHtml(html)
      const currentTitle = derivePageTitle($, pageUrl)
      map.set(pageUrl, {
        ...map.get(pageUrl),
        title: currentTitle,
        topic: inferTopicFromUrl(pageUrl, authority),
      })

      $('a[href]').each((_idx, element) => {
        const href = String($(element).attr('href') || '').trim()
        const absolute = normalizeHref(href)
        if (!absolute) return
        if (!isAllowedPath(absolute)) return
        const titleText = normalizeSpace($(element).text())
        if (!isRelevantLink(titleText, absolute)) return

        if (!map.has(absolute)) {
          map.set(absolute, {
            id: makeId(authority, absolute),
            authority,
            title: titleText || titleFromUrl(absolute),
            url: absolute,
            sourceType: 'official',
            topic: inferTopicFromUrl(absolute, authority),
            verifiedAt: nowIsoDate(),
          })
        } else if (titleText) {
          const existing = map.get(absolute)
          if (!existing.title || existing.title === 'מידע רשמי') {
            map.set(absolute, { ...existing, title: titleText })
          }
        }

        if (!fetched.has(absolute) && !queue.includes(absolute) && queue.length + fetched.size < limit * 2) {
          queue.push(absolute)
        }
      })
    } catch {
      // Best effort crawl; continue to remaining pages.
    }
  }

  return dedupeByUrl([...map.values()]).slice(0, Math.max(1, limit))
}

async function fetchBtlOfficialIndex(limit = 160) {
  return crawlOfficialIndex({
    startPages: [
      ...BTL_START_PAGES,
      'https://www.btl.gov.il/benefits/vaadotrefuiyot/Pages/default.aspx',
      'https://www.btl.gov.il/benefits/Disability/Pages/קביעת%20אחוז%20הנכות%20הרפואית.aspx',
      'https://www.btl.gov.il/benefits/Disability/Pages/יד%20מכוונת.aspx',
    ],
    normalizeHref: normalizeBtlHref,
    isAllowedPath: isAllowedBtlPath,
    authority: 'btl',
    limit,
  })
}

async function fetchGovOfficialIndex(limit = 180) {
  return crawlOfficialIndex({
    startPages: GOV_START_PAGES,
    normalizeHref: normalizeGovHref,
    isAllowedPath: isAllowedGovPath,
    isRelevantLink: govLinkLooksRelevant,
    authority: 'gov',
    limit,
  })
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
  liveFallback = false,
} = {}) {
  if (!forceRefresh) {
    try {
      const db = await readOfficialKnowledgeDb()
      const storedItems = buildStoredIndexItems(db)
      if (storedItems.length > 0) {
        cache.items = storedItems
        cache.generatedAt = Date.parse(db.generatedAt || db.lastFullCrawlAt || '') || Date.now()
        return {
          items: searchItems(storedItems, query, limit),
          generatedAt: db.generatedAt || db.lastFullCrawlAt || new Date(cache.generatedAt).toISOString(),
          cached: true,
          total: storedItems.length,
        }
      }
    } catch {
      // Fall through to in-memory cache or live crawl.
    }
  }

  const now = Date.now()
  if (!forceRefresh && cache.items.length > 0 && now - cache.generatedAt < CACHE_TTL_MS) {
    return {
      items: searchItems(cache.items, query, limit),
      generatedAt: new Date(cache.generatedAt).toISOString(),
      cached: true,
      total: cache.items.length,
    }
  }

  if (!forceRefresh && !liveFallback) {
    return {
      items: [],
      generatedAt: '',
      cached: true,
      total: 0,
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
