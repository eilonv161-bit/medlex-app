import { createHash, randomUUID } from 'node:crypto'
import { load as loadHtml } from 'cheerio'
import { Pool } from 'pg'

import { getLocalRegulationContent } from './nevoLocalRegulations.js'
import { getOfficialKnowledgeIndex } from './officialKnowledgeIndexer.js'
import { readOfficialKnowledgeDb, updateOfficialKnowledgeDb } from './officialKnowledgeStore.js'

const EMBEDDING_DIM = 256
const DEFAULT_SEARCH_LIMIT = 12
const DEFAULT_REINDEX_LIMIT = 280
const FETCH_TIMEOUT_MS = 17000

const TRUSTED_DOMAIN_SUFFIXES = [
  'shikum.mod.gov.il',
  'mod.gov.il',
  'btl.gov.il',
  'gov.il',
  'health.gov.il',
  'nevo.co.il',
]

const PERSONAL_PATH_TOKENS = ['/personal', '/mygov', '/login', '/signin', '/auth', '/account']

const SOURCE_CATEGORY_VALUES = new Set([
  'recognition_process',
  'medical_committees',
  'committee_preparation',
  'rights',
  'benefits_and_payments',
  'forms',
  'certificates',
  'medical_services',
  'rehabilitation_services',
  'laws',
  'regulations',
])

const HEALTH_SEED_URLS = [
  'https://www.health.gov.il/Subjects/MedicalAndHealthProfessions/Pages/default.aspx',
  'https://www.health.gov.il/Subjects/MedicalAndHealthProfessions/medical_committees/Pages/default.aspx',
]

const NEVO_SEED_URLS = [
  'https://www.nevo.co.il/law_html/law01/500_174.htm',
]

const MYSHIKUM_SEED_URLS = ['https://myshikum.mod.gov.il/']

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Accept-Language': 'he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7',
}

let poolSingleton = null
let schedulerIntervalRef = null
let prioritySchedulerIntervalRef = null
let schedulerIntervalMs = 0
let prioritySchedulerIntervalMs = 0
let lastReindexStartedAt = ''
let lastReindexFinishedAt = ''
let lastReindexResult = null
let lastReindexError = ''

function normalizeWhitespace(value) {
  return String(value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeTextBlock(value) {
  return String(value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function toArray(value) {
  if (Array.isArray(value)) return value
  if (value === null || value === undefined) return []
  return [value]
}

function tokenizeText(value) {
  return String(value || '')
    .toLowerCase()
    .split(/[^0-9a-zA-Z\u0590-\u05FF]+/g)
    .filter((token) => token && token.length > 1)
}

function hashTokenToDim(token, dim = EMBEDDING_DIM) {
  const hash = createHash('sha1').update(token).digest()
  return hash.readUInt16BE(0) % dim
}

function buildDeterministicEmbedding(text, dim = EMBEDDING_DIM) {
  const vector = new Array(dim).fill(0)
  const tokens = tokenizeText(text)
  if (tokens.length === 0) return vector
  for (const token of tokens) {
    const index = hashTokenToDim(token, dim)
    vector[index] += 1
  }
  const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0))
  if (!Number.isFinite(norm) || norm <= 0) return vector
  return vector.map((value) => Number((value / norm).toFixed(8)))
}

function embeddingToPgLiteral(embedding) {
  return `[${embedding.map((value) => Number(value || 0).toFixed(8)).join(',')}]`
}

function cosineSimilarity(vectorA = [], vectorB = []) {
  const len = Math.min(vectorA.length, vectorB.length)
  if (len <= 0) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let index = 0; index < len; index += 1) {
    const a = Number(vectorA[index] || 0)
    const b = Number(vectorB[index] || 0)
    dot += a * b
    normA += a * a
    normB += b * b
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  if (!Number.isFinite(denom) || denom <= 0) return 0
  return dot / denom
}

function safeUrl(input) {
  try {
    return new URL(String(input || '').trim())
  } catch {
    return null
  }
}

function isTrustedDomain(hostname = '') {
  const host = String(hostname || '').toLowerCase().replace(/^www\./, '')
  return TRUSTED_DOMAIN_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))
}

function isAllowedOfficialUrl(url) {
  const parsed = safeUrl(url)
  if (!parsed) return false
  if (!/^https?:$/i.test(parsed.protocol)) return false
  if (!isTrustedDomain(parsed.hostname)) return false
  const path = `${parsed.pathname}${parsed.search}`.toLowerCase()
  return !PERSONAL_PATH_TOKENS.some((token) => path.includes(token))
}

function sourceOrgFromUrl(url) {
  const parsed = safeUrl(url)
  const host = String(parsed?.hostname || '').toLowerCase().replace(/^www\./, '')
  if (host.includes('shikum.mod.gov.il')) return 'mod_rehab'
  if (host === 'mod.gov.il' || host.endsWith('.mod.gov.il')) return 'mod'
  if (host.includes('btl.gov.il')) return 'btl'
  if (host.includes('health.gov.il')) return 'health_ministry'
  if (host.includes('nevo.co.il')) return 'nevo'
  return 'gov'
}

function inferAudience(sourceOrg, text) {
  if (sourceOrg === 'mod_rehab' || sourceOrg === 'mod') return 'disabled_veterans'
  if (sourceOrg === 'btl') return 'general_disability_claimants'
  if (sourceOrg === 'health_ministry') return 'patients_and_public'
  if (sourceOrg === 'nevo') return 'legal_and_public'
  if (/ועדה|נכות|שיקום|תביעה/.test(text)) return 'disability_claimants'
  return 'general_public'
}

function inferPageType(url, title, text) {
  const haystack = `${url} ${title} ${text}`.toLowerCase()
  const checks = [
    ['laws', /חוק|פקודה|law|statute|דין|חקיקה/],
    ['regulations', /תקנות|regulation|מבחנים|קביעת דרגות נכות/],
    ['medical_committees', /ועדה רפואית|ועדות רפואיות|medical committee/],
    ['committee_preparation', /הכנה לוועדה|לפני ועדה|prepare for committee/],
    ['recognition_process', /הכרה|הליך הכרה|הגשת תביעה|process of recognition/],
    ['benefits_and_payments', /קצבה|תגמול|תשלום|benefit|payment/],
    ['rights', /זכויות|entitlement|eligibility/],
    ['forms', /טופס|form|הורדה|download/],
    ['certificates', /אישור|certificate|אישורים/],
    ['medical_services', /שירות רפואי|clinic|מרפאה|טיפול/],
    ['rehabilitation_services', /שיקום|rehabilitation|ליווי מקצועי|תעסוקה/],
  ]
  for (const [pageType, matcher] of checks) {
    if (matcher.test(haystack)) return pageType
  }
  return 'rights'
}

function inferBodySystem(text) {
  const lower = String(text || '').toLowerCase()
  if (/עיניים|ראייה|vision|eye/.test(lower)) return 'vision'
  if (/שמיעה|אוזן|hearing|ear/.test(lower)) return 'hearing'
  if (/עצב|נוירו|neurolog/.test(lower)) return 'neurological'
  if (/אורתופ|מפרק|עצם|orthop/.test(lower)) return 'orthopedic'
  if (/נפש|ptsd|חרדה|psychi/.test(lower)) return 'mental_health'
  if (/לב|קרדיו|cardio/.test(lower)) return 'cardiovascular'
  if (/ריאות|נשימה|pulmon/.test(lower)) return 'respiratory'
  return 'general'
}

function inferInjuryType(text) {
  const lower = String(text || '').toLowerCase()
  if (/פגיעה עצבית|נוירופת|nerve/.test(lower)) return 'nerve_injury'
  if (/אורתופ|שבר|רצועה|מפרק|tendon/.test(lower)) return 'orthopedic_injury'
  if (/כאב כרוני|chronic pain/.test(lower)) return 'chronic_pain'
  if (/שמיעה|tinnitus|hearing/.test(lower)) return 'hearing_damage'
  if (/נפש|ptsd|חרדה|depress/.test(lower)) return 'mental_injury'
  return 'general_injury'
}

function inferBenefitType(text) {
  const lower = String(text || '').toLowerCase()
  if (/קצבה|תגמול|תשלום|payment|allowance/.test(lower)) return 'payments'
  if (/לימודים|השכלה|תעסוקה|vocational/.test(lower)) return 'education_and_employment'
  if (/דיור|ארנונה|housing/.test(lower)) return 'housing'
  if (/ניידות|רכב|mobility|vehicle/.test(lower)) return 'mobility'
  if (/שיקום|rehabilitation/.test(lower)) return 'rehabilitation'
  return 'general_benefit'
}

function inferUpdateDate($, text) {
  const metaCandidates = [
    $('meta[property="article:modified_time"]').attr('content'),
    $('meta[name="last-modified"]').attr('content'),
    $('meta[name="date"]').attr('content'),
    $('time[datetime]').first().attr('datetime'),
  ]
    .map((value) => normalizeWhitespace(value))
    .filter(Boolean)

  for (const candidate of metaCandidates) {
    const date = Date.parse(candidate)
    if (Number.isFinite(date)) return new Date(date).toISOString()
  }

  const textMatch = String(text || '').match(
    /(עודכן בתאריך|last update|updated on)\s*[:\-]?\s*([0-3]?\d[./-][01]?\d[./-](?:20)?\d{2})/i,
  )
  if (textMatch?.[2]) {
    const normalized = textMatch[2].replace(/\./g, '/').replace(/-/g, '/')
    const parsed = Date.parse(normalized)
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString()
  }
  return ''
}

function absoluteUrl(href, baseUrl) {
  try {
    return new URL(String(href || '').trim(), baseUrl).toString()
  } catch {
    return ''
  }
}

function extractRequiredDocuments(text) {
  const lines = String(text || '')
    .split(/\n+/)
    .map((line) => normalizeWhitespace(line))
    .filter(Boolean)
  const docs = []
  for (const line of lines) {
    const lower = line.toLowerCase()
    if (!/(מסמך|מסמכים|טופס|תעודה|אישור|report|form|certificate|document)/.test(lower)) continue
    if (!/(נדרש|יש לצרף|חובה|required|submit|attach|להגיש)/.test(lower)) continue
    docs.push(line)
    if (docs.length >= 10) break
  }
  return [...new Set(docs)].slice(0, 8)
}

function extractFormNumbers(text) {
  const matches = String(text || '').matchAll(/\b(?:טופס|form)\s*[:#-]?\s*([0-9]{1,5}[A-Za-z\-\/]*)/gi)
  const results = []
  for (const match of matches) {
    const value = normalizeWhitespace(match[1])
    if (!value) continue
    results.push(value)
    if (results.length >= 6) break
  }
  return [...new Set(results)]
}

function extractTags(text, classification = {}) {
  const lower = String(text || '').toLowerCase()
  const tags = []
  const addTag = (tagType, tagValue) => {
    const type = normalizeWhitespace(tagType)
    const value = normalizeWhitespace(tagValue)
    if (!type || !value) return
    tags.push({ tagType: type, tagValue: value })
  }

  const injuryMap = [
    ['nerve_injury', /עצב|נוירו|nerve|neurolog/],
    ['orthopedic_injury', /אורתופ|עצם|שבר|מפרק|orthop/],
    ['chronic_pain', /כאב כרוני|chronic pain/],
    ['hearing_damage', /שמיעה|hearing|tinnitus/],
  ]
  for (const [value, regex] of injuryMap) {
    if (regex.test(lower)) addTag('injury', value)
  }

  if (/ועדה|committee/.test(lower)) addTag('committee', 'medical_committee')
  if (/טופס|form/.test(lower)) addTag('form', 'official_form')
  if (/קצבה|תגמול|benefit|payment/.test(lower)) addTag('benefit', 'payments')
  if (/הגשה|submit|procedure|הליך|ערעור/.test(lower)) addTag('procedure', 'claim_procedure')
  if (/מסמך|מסמכים|document|certificate/.test(lower)) addTag('document', 'required_documents')

  if (classification?.injuryType) addTag('injury', classification.injuryType)
  if (classification?.pageType) addTag('procedure', classification.pageType)
  if (classification?.benefitType) addTag('benefit', classification.benefitType)

  const seen = new Set()
  return tags.filter((tag) => {
    const key = `${tag.tagType}:${tag.tagValue}`.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function splitIntoChunks(text, headings = []) {
  const clean = normalizeTextBlock(text)
  if (!clean) return []
  const paragraphs = clean.split(/\n{2,}/).map((value) => normalizeWhitespace(value)).filter(Boolean)
  const chunks = []
  let buffer = ''
  let chunkIndex = 0
  const headingFallback = headings.length > 0 ? headings : ['General']
  let headingIndex = 0
  const maxChunkChars = 1400

  const flush = () => {
    const chunkText = normalizeTextBlock(buffer)
    if (!chunkText) return
    chunks.push({
      chunkIndex,
      heading: headingFallback[Math.min(headingIndex, headingFallback.length - 1)] || 'General',
      chunkText,
    })
    chunkIndex += 1
    buffer = ''
    headingIndex = Math.min(headingIndex + 1, headingFallback.length - 1)
  }

  for (const paragraph of paragraphs) {
    if (!buffer) {
      buffer = paragraph
      continue
    }
    const candidate = `${buffer}\n\n${paragraph}`
    if (candidate.length > maxChunkChars) {
      flush()
      buffer = paragraph
    } else {
      buffer = candidate
    }
  }
  flush()
  return chunks
}

function summarizeHebrewText(text, maxChars = 360) {
  const clean = normalizeWhitespace(text)
  if (!clean) return ''
  if (clean.length <= maxChars) return clean
  return `${clean.slice(0, maxChars - 1).trim()}…`
}

function makeSourceId(url) {
  return createHash('sha1').update(String(url || '')).digest('hex')
}

function makeChunkId(sourceId, chunkIndex) {
  return createHash('sha1').update(`${sourceId}:${chunkIndex}`).digest('hex')
}

function makeTagId(sourceId, tagType, tagValue) {
  return createHash('sha1').update(`${sourceId}:${tagType}:${tagValue}`).digest('hex')
}

function buildContentChecksum(source = {}) {
  return createHash('sha1')
    .update(
      [
        source.title,
        source.url,
        source.rawText,
        source.summaryHe,
        source.pageType,
        source.sourceOrg,
        source.lastCheckedAt,
      ]
        .map((value) => String(value || ''))
        .join('||'),
    )
    .digest('hex')
}

function isPriorityOfficialUrl(url = '') {
  const lower = String(url || '').toLowerCase()
  return (
    lower.includes('committee') ||
    lower.includes('ועדה') ||
    lower.includes('/mobility') ||
    lower.includes('/transportation') ||
    lower.includes('/recognition') ||
    lower.includes('/rights') ||
    lower.includes('/rehabilitation') ||
    lower.includes('/forms') ||
    lower.includes('/service/')
  )
}

async function upsertLocalKnowledgeSource(source, chunks = [], tags = [], crawlMeta = {}) {
  const checksum = buildContentChecksum(source)
  const sourceId = makeSourceId(source.url)
  const normalizedChunks = toArray(chunks).map((chunk) => ({
    id: makeChunkId(sourceId, chunk.chunkIndex),
    sourceId,
    chunkIndex: chunk.chunkIndex,
    heading: normalizeWhitespace(chunk.heading),
    chunkText: normalizeTextBlock(chunk.chunkText),
    embedding: buildDeterministicEmbedding(chunk.chunkText),
  }))
  const normalizedTags = toArray(tags)
    .map((tag) => ({
      id: makeTagId(sourceId, tag.tagType, tag.tagValue),
      sourceId,
      tagType: normalizeWhitespace(tag.tagType),
      tagValue: normalizeWhitespace(tag.tagValue),
    }))
    .filter((tag) => tag.tagType && tag.tagValue)

  let changeType = 'new'
  await updateOfficialKnowledgeDb((draft) => {
    const currentSources = Array.isArray(draft.sources) ? draft.sources : []
    const existingIndex = currentSources.findIndex((item) => item.id === sourceId)
    const existing = existingIndex >= 0 ? currentSources[existingIndex] : null
    changeType = !existing ? 'new' : existing.contentChecksum === checksum ? 'unchanged' : 'updated'

    const nextSource = {
      id: sourceId,
      sourceOrg: source.sourceOrg,
      title: source.title,
      url: source.url,
      pageType: source.pageType,
      audience: source.audience,
      bodySystem: source.bodySystem,
      injuryType: source.injuryType,
      benefitType: source.benefitType,
      formNumber: source.formNumber,
      requiredDocuments: Array.isArray(source.requiredDocuments) ? source.requiredDocuments : [],
      digitalActionAvailable: Boolean(source.digitalActionAvailable),
      lastCheckedAt: source.lastCheckedAt || new Date().toISOString(),
      pageUpdatedAt: source.pageUpdatedAt || source.lastCheckedAt || '',
      officialOnly: true,
      rawText: source.rawText,
      cleanedText: normalizeTextBlock(source.rawText),
      summaryHe: source.summaryHe,
      sourceAuthority: source.sourceOrg,
      crawlDate: crawlMeta.crawlDate || new Date().toISOString(),
      discoveredAt: existing?.discoveredAt || crawlMeta.crawlDate || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      removedAt: '',
      contentChecksum: checksum,
      chunkCount: normalizedChunks.length,
      priority: isPriorityOfficialUrl(source.url),
      pdfLinks: Array.isArray(source.pdfLinks) ? source.pdfLinks : [],
      headings: Array.isArray(source.headings) ? source.headings : [],
      status: changeType,
    }

    if (existingIndex >= 0) {
      draft.sources[existingIndex] = nextSource
    } else {
      draft.sources.unshift(nextSource)
    }

    draft.chunks = toArray(draft.chunks).filter((item) => item.sourceId !== sourceId)
    draft.chunks.push(...normalizedChunks)

    draft.adminQueue = toArray(draft.adminQueue)
    draft.demandTopics = toArray(draft.demandTopics)
    draft.queryLogs = toArray(draft.queryLogs).slice(-4999)
    draft.crawlHistory = toArray(draft.crawlHistory).slice(-499)
    draft.tags = undefined
    draft.sourceTags = undefined
    draft.knowledgeTags = undefined
    draft.sourceTagIndex = undefined
    draft.topicTags = undefined
    draft.tagsBySource = undefined
    draft.tagRecords = toArray(draft.tagRecords).filter((item) => item.sourceId !== sourceId)
    draft.tagRecords.push(...normalizedTags)
    draft.generatedAt = new Date().toISOString()
  })

  return { sourceId, changeType, checksum, chunkCount: normalizedChunks.length }
}

async function markRemovedLocalKnowledgeSources(activeUrls = [], crawlMeta = {}) {
  const activeUrlSet = new Set(toArray(activeUrls).map((url) => normalizeWhitespace(url)).filter(Boolean))
  const removed = []
  await updateOfficialKnowledgeDb((draft) => {
    draft.sources = toArray(draft.sources).map((source) => {
      const url = normalizeWhitespace(source?.url)
      if (!url || activeUrlSet.has(url) || source?.removedAt) return source
      const next = {
        ...source,
        removedAt: crawlMeta.crawlDate || new Date().toISOString(),
        status: 'removed',
        updatedAt: new Date().toISOString(),
      }
      removed.push({ id: next.id, url: next.url, title: next.title })
      return next
    })
    draft.generatedAt = new Date().toISOString()
  })
  return removed
}

function scoreLocalSourceAgainstQuery(source, queryText, queryEmbedding, filters = {}) {
  if (source?.removedAt) return -1
  if (filters.sourceOrg && normalizeWhitespace(source?.sourceOrg) !== normalizeWhitespace(filters.sourceOrg)) return -1
  if (filters.pageType && normalizeWhitespace(source?.pageType) !== normalizeWhitespace(filters.pageType)) return -1
  if (filters.audience && normalizeWhitespace(source?.audience) !== normalizeWhitespace(filters.audience)) return -1
  if (filters.bodySystem && normalizeWhitespace(source?.bodySystem) !== normalizeWhitespace(filters.bodySystem)) return -1
  if (filters.injuryType && normalizeWhitespace(source?.injuryType) !== normalizeWhitespace(filters.injuryType)) return -1
  if (filters.benefitType && normalizeWhitespace(source?.benefitType) !== normalizeWhitespace(filters.benefitType)) return -1

  const text = `${source.title}\n${source.summaryHe || ''}\n${source.cleanedText || source.rawText || ''}`
  const lexicalScore =
    cosineSimilarity(queryEmbedding, buildDeterministicEmbedding(text)) +
    Number(isPriorityOfficialUrl(source.url)) * 0.04 +
    Number(String(source.title || '').includes(queryText)) * 0.22

  return lexicalScore
}

async function searchLocalKnowledgeStore({ query = '', filters = {}, limit = DEFAULT_SEARCH_LIMIT } = {}) {
  const db = await readOfficialKnowledgeDb()
  const sources = toArray(db.sources).filter((item) => !item?.removedAt)
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || DEFAULT_SEARCH_LIMIT))
  if (!normalizeWhitespace(query)) {
    return {
      enabled: true,
      query: '',
      total: sources.length,
      items: sources
        .sort((a, b) => new Date(b.updatedAt || b.crawlDate || 0) - new Date(a.updatedAt || a.crawlDate || 0))
        .slice(0, safeLimit)
        .map((source) => ({
          id: source.id,
          title: source.title,
          summary: source.summaryHe || '',
          url: source.url,
          sourceOrg: source.sourceOrg,
          pageType: source.pageType,
          audience: source.audience,
          confidenceScore: 0.61,
        })),
      sourcePolicy: { officialOnly: true, trustedDomains: TRUSTED_DOMAIN_SUFFIXES, persistence: 'local_store' },
    }
  }

  const normalizedQuery = normalizeWhitespace(query)
  const queryEmbedding = buildDeterministicEmbedding(normalizedQuery)
  const items = sources
    .map((source) => ({
      id: source.id,
      title: source.title,
      summary: source.summaryHe || '',
      url: source.url,
      sourceOrg: source.sourceOrg,
      pageType: source.pageType,
      audience: source.audience,
      confidenceScore: scoreLocalSourceAgainstQuery(source, normalizedQuery, queryEmbedding, filters),
    }))
    .filter((item) => Number(item.confidenceScore || 0) > 0.08)
    .sort((a, b) => Number(b.confidenceScore || 0) - Number(a.confidenceScore || 0))
    .slice(0, safeLimit)

  return {
    enabled: true,
    query: normalizedQuery,
    total: items.length,
    items,
    sourcePolicy: { officialOnly: true, trustedDomains: TRUSTED_DOMAIN_SUFFIXES, persistence: 'local_store' },
  }
}

async function getLocalKnowledgeSourceById(sourceId) {
  const db = await readOfficialKnowledgeDb()
  const source = toArray(db.sources).find((item) => item.id === normalizeWhitespace(sourceId) && !item.removedAt)
  if (!source) return null
  const chunkRows = toArray(db.chunks)
    .filter((chunk) => chunk.sourceId === source.id)
    .sort((a, b) => Number(a.chunkIndex || 0) - Number(b.chunkIndex || 0))
  const tagRows = toArray(db.tagRecords).filter((tag) => tag.id?.startsWith(`${source.id}:`) || tag.sourceId === source.id)
  return {
    id: source.id,
    sourceOrg: source.sourceOrg,
    title: source.title,
    url: source.url,
    pageType: source.pageType,
    audience: source.audience,
    bodySystem: source.bodySystem,
    injuryType: source.injuryType,
    benefitType: source.benefitType,
    formNumber: source.formNumber,
    requiredDocuments: Array.isArray(source.requiredDocuments) ? source.requiredDocuments : [],
    digitalActionAvailable: Boolean(source.digitalActionAvailable),
    lastCheckedAt: source.lastCheckedAt,
    officialOnly: true,
    rawText: source.rawText,
    summaryHe: source.summaryHe,
    chunks: chunkRows.map((row) => ({
      chunkIndex: row.chunkIndex,
      heading: row.heading,
      chunkText: row.chunkText,
    })),
    tags: tagRows.map((row) => ({
      tagType: row.tagType,
      tagValue: row.tagValue,
    })),
  }
}

export async function logOfficialKnowledgeQuery(entry = {}) {
  const timestamp = new Date().toISOString()
  const normalizedQuery = normalizeWhitespace(entry.query)
  const topicKey = normalizeWhitespace(entry.topicKey || normalizedQuery).toLowerCase()
  if (!normalizedQuery) return null

  let logRecord = null
  await updateOfficialKnowledgeDb((draft) => {
    logRecord = {
      id: randomUUID(),
      query: normalizedQuery,
      claimTrack: normalizeWhitespace(entry.claimTrack),
      processStage: normalizeWhitespace(entry.processStage),
      confidenceScore: Number(entry.confidenceScore || 0),
      resultCount: Number(entry.resultCount || 0),
      hadExact: Boolean(entry.hadExact),
      hadRelated: Boolean(entry.hadRelated),
      status: normalizeWhitespace(entry.status) || 'answered',
      createdAt: timestamp,
      clarificationNeeded: Boolean(entry.clarificationNeeded),
      sourceIds: toArray(entry.sourceIds).map((item) => normalizeWhitespace(item)).filter(Boolean).slice(0, 12),
    }
    draft.queryLogs = [logRecord, ...toArray(draft.queryLogs)].slice(0, 3000)

    if (topicKey) {
      const existing = toArray(draft.demandTopics).find((item) => normalizeWhitespace(item.topicKey).toLowerCase() === topicKey)
      if (existing) {
        existing.count = Number(existing.count || 0) + 1
        existing.lastSeenAt = timestamp
      } else {
        draft.demandTopics.unshift({
          id: randomUUID(),
          topicKey,
          sampleQuery: normalizedQuery,
          count: 1,
          lastSeenAt: timestamp,
        })
      }
    }

    if (logRecord.status === 'missing' || logRecord.status === 'low_confidence') {
      const existingQueueItem = toArray(draft.adminQueue).find(
        (item) =>
          normalizeWhitespace(item.topicKey).toLowerCase() === topicKey &&
          normalizeWhitespace(item.claimTrack) === normalizeWhitespace(logRecord.claimTrack) &&
          !item.resolvedAt,
      )
      if (existingQueueItem) {
        existingQueueItem.count = Number(existingQueueItem.count || 0) + 1
        existingQueueItem.lastSeenAt = timestamp
        existingQueueItem.sampleQuery = normalizedQuery
      } else {
        draft.adminQueue.unshift({
          id: randomUUID(),
          topicKey,
          sampleQuery: normalizedQuery,
          claimTrack: logRecord.claimTrack,
          status: logRecord.status,
          count: 1,
          createdAt: timestamp,
          lastSeenAt: timestamp,
          resolvedAt: '',
        })
      }
    }

    draft.generatedAt = timestamp
  })

  return logRecord
}

export async function getOfficialKnowledgeAdminStats() {
  const runtime = getOfficialKnowledgeRuntimeStatus()
  const db = await readOfficialKnowledgeDb()
  const sources = toArray(db.sources)
  const activeSources = sources.filter((source) => !source.removedAt)
  const freshnessThresholdMs = 2 * 24 * 60 * 60 * 1000
  const now = Date.now()
  const freshnessAlerts = activeSources
    .filter((source) => {
      const checkedAt = Date.parse(source.lastCheckedAt || source.crawlDate || '')
      return !Number.isFinite(checkedAt) || now - checkedAt > freshnessThresholdMs
    })
    .slice(0, 20)
    .map((source) => ({
      id: source.id,
      title: source.title,
      url: source.url,
      lastCheckedAt: source.lastCheckedAt || source.crawlDate || '',
    }))

  const topUserQueries = toArray(db.demandTopics)
    .sort((a, b) => Number(b.count || 0) - Number(a.count || 0))
    .slice(0, 12)

  const unansweredQueries = toArray(db.adminQueue)
    .filter((item) => !item.resolvedAt && item.status === 'missing')
    .sort((a, b) => Number(b.count || 0) - Number(a.count || 0))
    .slice(0, 12)

  const lowConfidenceQueries = toArray(db.adminQueue)
    .filter((item) => !item.resolvedAt && item.status === 'low_confidence')
    .sort((a, b) => Number(b.count || 0) - Number(a.count || 0))
    .slice(0, 12)

  return {
    indexedPagesCount: activeSources.length,
    lastCrawlTime: db.lastFullCrawlAt || runtime.lastReindexFinishedAt || '',
    lastPriorityCrawlTime: db.lastPriorityCrawlAt || '',
    updatedPages: toArray(db.crawlHistory).filter((item) => item.changeType === 'updated').slice(0, 20),
    newPages: toArray(db.crawlHistory).filter((item) => item.changeType === 'new').slice(0, 20),
    removedPages: toArray(db.crawlHistory).filter((item) => item.changeType === 'removed').slice(0, 20),
    failedPages: toArray(db.crawlHistory).filter((item) => item.status === 'failed').slice(0, 20),
    topUserQueries,
    unansweredQueries,
    lowConfidenceQueries,
    sourceFreshnessAlerts: freshnessAlerts,
    runtime,
  }
}

function createPoolIfNeeded() {
  if (poolSingleton) return poolSingleton

  const connectionString = process.env.DATABASE_URL || ''
  const hasExplicitConfig = Boolean(connectionString) || Boolean(process.env.PGHOST)
  if (!hasExplicitConfig) return null

  poolSingleton = new Pool({
    connectionString: connectionString || undefined,
    host: process.env.PGHOST || undefined,
    port: process.env.PGPORT ? Number(process.env.PGPORT) : undefined,
    user: process.env.PGUSER || undefined,
    password: process.env.PGPASSWORD || undefined,
    database: process.env.PGDATABASE || undefined,
    ssl:
      process.env.PGSSLMODE === 'require' || process.env.PGSSL === '1'
        ? { rejectUnauthorized: false }
        : undefined,
    max: Number(process.env.PG_POOL_MAX || 8),
  })
  return poolSingleton
}

export function isOfficialKnowledgeLayerEnabled() {
  return Boolean(createPoolIfNeeded())
}

export async function ensureOfficialKnowledgeSchema() {
  const pool = createPoolIfNeeded()
  if (!pool) return { enabled: false, migrated: false, reason: 'DATABASE_URL/PG* not configured' }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('CREATE EXTENSION IF NOT EXISTS vector')
    await client.query(`
      CREATE TABLE IF NOT EXISTS official_sources (
        id TEXT PRIMARY KEY,
        source_org TEXT NOT NULL,
        title TEXT NOT NULL,
        url TEXT NOT NULL UNIQUE,
        page_type TEXT NOT NULL,
        audience TEXT,
        body_system TEXT,
        injury_type TEXT,
        benefit_type TEXT,
        form_number TEXT,
        required_documents JSONB DEFAULT '[]'::jsonb,
        digital_action_available BOOLEAN DEFAULT FALSE,
        last_checked_at TIMESTAMPTZ NOT NULL,
        official_only BOOLEAN DEFAULT TRUE,
        raw_text TEXT NOT NULL,
        summary_he TEXT
      )
    `)
    await client.query(`
      CREATE TABLE IF NOT EXISTS official_source_chunks (
        id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL REFERENCES official_sources(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL,
        heading TEXT,
        chunk_text TEXT NOT NULL,
        embedding VECTOR(${EMBEDDING_DIM}) NOT NULL,
        UNIQUE (source_id, chunk_index)
      )
    `)
    await client.query(`
      CREATE TABLE IF NOT EXISTS knowledge_tags (
        id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL REFERENCES official_sources(id) ON DELETE CASCADE,
        tag_type TEXT NOT NULL,
        tag_value TEXT NOT NULL,
        UNIQUE (source_id, tag_type, tag_value)
      )
    `)
    await client.query('CREATE INDEX IF NOT EXISTS idx_official_sources_page_type ON official_sources(page_type)')
    await client.query('CREATE INDEX IF NOT EXISTS idx_official_sources_source_org ON official_sources(source_org)')
    await client.query('CREATE INDEX IF NOT EXISTS idx_official_sources_injury_type ON official_sources(injury_type)')
    await client.query('CREATE INDEX IF NOT EXISTS idx_official_sources_benefit_type ON official_sources(benefit_type)')
    await client.query('CREATE INDEX IF NOT EXISTS idx_official_source_chunks_source ON official_source_chunks(source_id)')
    await client.query('CREATE INDEX IF NOT EXISTS idx_knowledge_tags_type_value ON knowledge_tags(tag_type, tag_value)')
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_official_source_chunks_embedding
      ON official_source_chunks
      USING ivfflat (embedding vector_cosine_ops)
      WITH (lists = 100)
    `)
    await client.query('COMMIT')
    return { enabled: true, migrated: true }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

async function fetchPageHtml(url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      headers: DEFAULT_HEADERS,
      signal: controller.signal,
      redirect: 'follow',
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const contentType = String(response.headers.get('content-type') || '')
    const html = await response.text()
    return { html, contentType, finalUrl: response.url || url }
  } finally {
    clearTimeout(timer)
  }
}

function parseOfficialPage(url, html, contentType = '') {
  const $ = loadHtml(String(html || ''))
  $('script, style, noscript, svg, form').remove()
  const title =
    normalizeWhitespace($('meta[property="og:title"]').attr('content')) ||
    normalizeWhitespace($('title').first().text()) ||
    normalizeWhitespace($('h1').first().text()) ||
    'מקור רשמי'

  const main = $('main').first().length
    ? $('main').first()
    : $('article').first().length
      ? $('article').first()
      : $('[role="main"]').first().length
        ? $('[role="main"]').first()
        : $('body')

  const headings = main
    .find('h1, h2, h3')
    .map((_idx, element) => normalizeWhitespace($(element).text()))
    .get()
    .filter(Boolean)
    .slice(0, 30)

  const paragraphs = main
    .find('p, li')
    .map((_idx, element) => normalizeWhitespace($(element).text()))
    .get()
    .filter((line) => line.length >= 8)
    .slice(0, 3000)

  const tableRows = main
    .find('table tr')
    .map((_idx, row) => {
      const rowText = $(row)
        .find('th, td')
        .map((_cellIdx, cell) => normalizeWhitespace($(cell).text()))
        .get()
        .filter(Boolean)
        .join(' | ')
      return normalizeWhitespace(rowText)
    })
    .get()
    .filter(Boolean)

  const pdfLinks = $('a[href]')
    .map((_idx, anchor) => {
      const href = absoluteUrl($(anchor).attr('href'), url)
      if (!href) return ''
      const lower = href.toLowerCase()
      if (!lower.includes('.pdf')) return ''
      return href
    })
    .get()
    .filter(Boolean)
    .slice(0, 80)

  const rawText = normalizeTextBlock([...paragraphs, ...tableRows.map((row) => `טבלה: ${row}`)].join('\n\n'))
  const updatedAt = inferUpdateDate($, rawText)

  return {
    title,
    headings,
    rawText,
    tableRows,
    pdfLinks,
    updatedAt,
    contentType,
  }
}

function classifySource(url, parsedPage) {
  const sourceOrg = sourceOrgFromUrl(url)
  const textScope = `${parsedPage.title}\n${parsedPage.rawText}`
  const pageType = inferPageType(url, parsedPage.title, textScope)
  const audience = inferAudience(sourceOrg, textScope)
  const bodySystem = inferBodySystem(textScope)
  const injuryType = inferInjuryType(textScope)
  const benefitType = inferBenefitType(textScope)
  const formNumbers = extractFormNumbers(textScope)
  const requiredDocuments = extractRequiredDocuments(textScope)
  const digitalActionAvailable = /(מקוון|online|digital|הגשה מקוונת|שירות אישי|טופס מקוון)/i.test(textScope)

  return {
    sourceOrg,
    pageType: SOURCE_CATEGORY_VALUES.has(pageType) ? pageType : 'rights',
    audience,
    bodySystem,
    injuryType,
    benefitType,
    formNumber: formNumbers[0] || '',
    requiredDocuments,
    digitalActionAvailable,
  }
}

function fallbackTitleFromUrl(url) {
  const parsed = safeUrl(url)
  const last = decodeURIComponent(String(parsed?.pathname || '').split('/').filter(Boolean).pop() || '')
    .replace(/\.aspx$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim()
  if (!last || last.toLowerCase() === 'default') return 'מקור רשמי'
  if (/vehicle adaptation and driving accessories committee/i.test(last)) return 'ועדה להתאמת רכב ואביזרי נהיגה'
  if (/medical committees/i.test(last)) return 'ועדות רפואיות'
  if (/driving lessons/i.test(last)) return 'שיעורי נהיגה'
  if (/parking badge/i.test(last)) return 'תג חניה לנכה'
  return last
}

function buildPartialSourceRecord(url) {
  const title = fallbackTitleFromUrl(url)
  const pageType = inferPageType(url, title, `${title} ${url}`)
  const sourceOrg = sourceOrgFromUrl(url)
  const summaryHe =
    pageType === 'medical_committees'
      ? 'העמוד זוהה כמקור רשמי בתחום ועדות רפואיות, אך לא ניתן היה לחלץ את כל הטקסט המלא כרגע.'
      : pageType === 'forms'
        ? 'העמוד זוהה כמקור רשמי בתחום טפסים והגשה, אך לא ניתן היה לחלץ את כל הטקסט המלא כרגע.'
        : pageType === 'rights' || pageType === 'benefits_and_payments'
          ? 'העמוד זוהה כמקור רשמי בתחום זכויות והטבות, אך לא ניתן היה לחלץ את כל הטקסט המלא כרגע.'
          : 'העמוד זוהה כמקור רשמי רלוונטי, אך לא ניתן היה לחלץ את כל הטקסט המלא כרגע.'
  return {
    title,
    url,
    sourceOrg,
    pageType,
    audience: inferAudience(sourceOrg, `${title} ${url}`),
    bodySystem: inferBodySystem(`${title} ${url}`),
    injuryType: inferInjuryType(`${title} ${url}`),
    benefitType: inferBenefitType(`${title} ${url}`),
    formNumber: '',
    requiredDocuments: [],
    digitalActionAvailable: /service|טופס|apply|online|submit/i.test(`${title} ${url}`),
    lastCheckedAt: new Date().toISOString(),
    pageUpdatedAt: '',
    rawText: `${title}\n${summaryHe}\nמקור רשמי: ${url}`,
    summaryHe,
    pdfLinks: [],
    headings: [title],
  }
}

async function buildSeedUrls({ forceRefresh = false } = {}) {
  const urls = new Set([...HEALTH_SEED_URLS, ...NEVO_SEED_URLS, ...MYSHIKUM_SEED_URLS])
  try {
    const officialIndex = await getOfficialKnowledgeIndex({
      query: '',
      limit: DEFAULT_REINDEX_LIMIT,
      forceRefresh,
    })
    for (const item of officialIndex.items || []) {
      const url = normalizeWhitespace(item?.url)
      if (!url || !isAllowedOfficialUrl(url)) continue
      urls.add(url)
    }
  } catch {
    // Keep seed URLs only.
  }
  return [...urls].filter((url) => isAllowedOfficialUrl(url))
}

async function upsertOfficialSource(client, source) {
  const sourceId = makeSourceId(source.url)
  await client.query(
    `
      INSERT INTO official_sources (
        id, source_org, title, url, page_type, audience, body_system, injury_type, benefit_type,
        form_number, required_documents, digital_action_available, last_checked_at, official_only, raw_text, summary_he
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9,
        $10, $11::jsonb, $12, $13, $14, $15, $16
      )
      ON CONFLICT (url)
      DO UPDATE SET
        source_org = EXCLUDED.source_org,
        title = EXCLUDED.title,
        page_type = EXCLUDED.page_type,
        audience = EXCLUDED.audience,
        body_system = EXCLUDED.body_system,
        injury_type = EXCLUDED.injury_type,
        benefit_type = EXCLUDED.benefit_type,
        form_number = EXCLUDED.form_number,
        required_documents = EXCLUDED.required_documents,
        digital_action_available = EXCLUDED.digital_action_available,
        last_checked_at = EXCLUDED.last_checked_at,
        official_only = EXCLUDED.official_only,
        raw_text = EXCLUDED.raw_text,
        summary_he = EXCLUDED.summary_he
      RETURNING id
    `,
    [
      sourceId,
      source.sourceOrg,
      source.title,
      source.url,
      source.pageType,
      source.audience,
      source.bodySystem,
      source.injuryType,
      source.benefitType,
      source.formNumber,
      JSON.stringify(source.requiredDocuments || []),
      Boolean(source.digitalActionAvailable),
      source.lastCheckedAt || new Date().toISOString(),
      true,
      source.rawText,
      source.summaryHe,
    ],
  )
  return sourceId
}

async function replaceChunksAndTags(client, sourceId, chunks, tags) {
  await client.query('DELETE FROM official_source_chunks WHERE source_id = $1', [sourceId])
  await client.query('DELETE FROM knowledge_tags WHERE source_id = $1', [sourceId])

  for (const chunk of chunks) {
    const embedding = buildDeterministicEmbedding(chunk.chunkText)
    await client.query(
      `
        INSERT INTO official_source_chunks (id, source_id, chunk_index, heading, chunk_text, embedding)
        VALUES ($1, $2, $3, $4, $5, $6::vector)
      `,
      [
        makeChunkId(sourceId, chunk.chunkIndex),
        sourceId,
        chunk.chunkIndex,
        chunk.heading || '',
        chunk.chunkText,
        embeddingToPgLiteral(embedding),
      ],
    )
  }

  for (const tag of tags) {
    await client.query(
      `
        INSERT INTO knowledge_tags (id, source_id, tag_type, tag_value)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (source_id, tag_type, tag_value) DO NOTHING
      `,
      [makeTagId(sourceId, tag.tagType, tag.tagValue), sourceId, tag.tagType, tag.tagValue],
    )
  }
}

async function ingestLocalRegulationsSnapshot(client) {
  const local = await getLocalRegulationContent()
  const sourceUrl = 'https://www.nevo.co.il/law_html/law01/500_174.htm'
  const source = {
    title: normalizeWhitespace(local?.title) || 'תקנות הנכים - נוסח מקומי',
    url: sourceUrl,
    sourceOrg: 'nevo',
    pageType: 'regulations',
    audience: 'legal_and_public',
    bodySystem: 'general',
    injuryType: 'general_injury',
    benefitType: 'general_benefit',
    formNumber: '',
    requiredDocuments: [],
    digitalActionAvailable: false,
    lastCheckedAt: new Date().toISOString(),
    rawText: normalizeTextBlock(local?.fullText || ''),
    summaryHe: summarizeHebrewText(local?.fullText || ''),
  }
  if (!source.rawText) return null
  const sourceId = await upsertOfficialSource(client, source)
  const chunks = splitIntoChunks(source.rawText, ['תקנות הנכים'])
  const tags = extractTags(source.rawText, {
    pageType: source.pageType,
    injuryType: source.injuryType,
    benefitType: source.benefitType,
  })
  await replaceChunksAndTags(client, sourceId, chunks, tags)
  return sourceId
}

export async function reindexOfficialKnowledge({
  forceRefresh = false,
  maxPages = DEFAULT_REINDEX_LIMIT,
  priorityOnly = false,
} = {}) {
  const pool = createPoolIfNeeded()
  if (pool) {
    await ensureOfficialKnowledgeSchema()
  }
  const startedAt = new Date().toISOString()
  lastReindexStartedAt = startedAt
  lastReindexError = ''
  const urls = await buildSeedUrls({ forceRefresh })
  const prioritizedUrls = priorityOnly ? urls.filter((url) => isPriorityOfficialUrl(url)) : urls
  const targetUrls = prioritizedUrls.slice(0, Math.max(1, Number(maxPages) || DEFAULT_REINDEX_LIMIT))

  let indexed = 0
  let failed = 0
  let newPages = 0
  let updatedPages = 0
  let unchangedPages = 0
  const errors = []
  const crawlDate = new Date().toISOString()
  const client = pool ? await pool.connect() : null
  try {
    for (const url of targetUrls) {
      let inTx = false
      try {
        if (!isAllowedOfficialUrl(url)) continue
        const fetched = await fetchPageHtml(url)
        const parsedPage = parseOfficialPage(fetched.finalUrl || url, fetched.html, fetched.contentType)
        if (!parsedPage.rawText || parsedPage.rawText.length < 180) continue

        const classification = classifySource(fetched.finalUrl || url, parsedPage)
        const sourceRecord = {
          title: parsedPage.title,
          url: fetched.finalUrl || url,
          sourceOrg: classification.sourceOrg,
          pageType: classification.pageType,
          audience: classification.audience,
          bodySystem: classification.bodySystem,
          injuryType: classification.injuryType,
          benefitType: classification.benefitType,
          formNumber: classification.formNumber,
          requiredDocuments: classification.requiredDocuments,
          digitalActionAvailable: classification.digitalActionAvailable,
          lastCheckedAt: crawlDate,
          pageUpdatedAt: parsedPage.updatedAt || '',
          rawText: parsedPage.rawText,
          summaryHe: summarizeHebrewText(parsedPage.rawText),
          pdfLinks: parsedPage.pdfLinks,
          headings: parsedPage.headings,
        }

        const chunks = splitIntoChunks(parsedPage.rawText, parsedPage.headings)
        const tags = extractTags(parsedPage.rawText, classification)
        const pdfTags = parsedPage.pdfLinks.map((link) => ({ tagType: 'document', tagValue: link }))
        const localWrite = await upsertLocalKnowledgeSource(sourceRecord, chunks, [...tags, ...pdfTags], {
          crawlDate,
          priorityOnly,
        })
        if (localWrite.changeType === 'new') newPages += 1
        else if (localWrite.changeType === 'updated') updatedPages += 1
        else unchangedPages += 1

        await updateOfficialKnowledgeDb((draft) => {
          draft.crawlHistory = [
            {
              id: randomUUID(),
              url: sourceRecord.url,
              title: sourceRecord.title,
              sourceOrg: sourceRecord.sourceOrg,
              changeType: localWrite.changeType,
              status: 'indexed',
              crawlDate,
            },
            ...toArray(draft.crawlHistory),
          ].slice(0, 1000)
          draft.generatedAt = crawlDate
          if (priorityOnly) draft.lastPriorityCrawlAt = crawlDate
          else draft.lastFullCrawlAt = crawlDate
        })

        if (client) {
          await client.query('BEGIN')
          inTx = true
          const sourceId = await upsertOfficialSource(client, sourceRecord)
          await replaceChunksAndTags(client, sourceId, chunks, [...tags, ...pdfTags])
          await client.query('COMMIT')
          inTx = false
        }
        indexed += 1
      } catch (error) {
        if (inTx && client) {
          await client.query('ROLLBACK').catch(() => null)
        }
        failed += 1
        const errorMessage = error instanceof Error ? error.message : String(error)
        errors.push({ url, error: errorMessage })
        const partialSource = buildPartialSourceRecord(url)
        const partialChunks = splitIntoChunks(partialSource.rawText, partialSource.headings)
        const partialTags = extractTags(partialSource.rawText, partialSource)
        await upsertLocalKnowledgeSource(partialSource, partialChunks, partialTags, {
          crawlDate,
          priorityOnly,
        }).catch(() => null)
        await updateOfficialKnowledgeDb((draft) => {
          draft.crawlHistory = [
            {
              id: randomUUID(),
              url,
              title: '',
              sourceOrg: sourceOrgFromUrl(url),
              changeType: 'failed',
              status: 'failed',
              crawlDate,
              error: errorMessage,
            },
            ...toArray(draft.crawlHistory),
          ].slice(0, 1000)
          draft.generatedAt = crawlDate
        })
      }
    }

    if (!priorityOnly) {
      const removedPages = await markRemovedLocalKnowledgeSources(targetUrls, { crawlDate })
      if (removedPages.length > 0) {
        await updateOfficialKnowledgeDb((draft) => {
          draft.crawlHistory = [
            ...removedPages.map((item) => ({
              id: randomUUID(),
              url: item.url,
              title: item.title,
              sourceOrg: sourceOrgFromUrl(item.url),
              changeType: 'removed',
              status: 'removed',
              crawlDate,
            })),
            ...toArray(draft.crawlHistory),
          ].slice(0, 1000)
          draft.generatedAt = crawlDate
        })
      }
    }

    if (client) {
      try {
        await client.query('BEGIN')
        await ingestLocalRegulationsSnapshot(client)
        await client.query('COMMIT')
      } catch {
        await client.query('ROLLBACK')
      }
    }
  } finally {
    client?.release()
  }

  const result = {
    enabled: true,
    vectorStoreEnabled: Boolean(pool),
    localStoreEnabled: true,
    indexed,
    failed,
    newPages,
    updatedPages,
    unchangedPages,
    errors: errors.slice(0, 20),
    priorityOnly,
    startedAt,
    finishedAt: new Date().toISOString(),
  }
  lastReindexFinishedAt = result.finishedAt
  lastReindexResult = result
  lastReindexError = errors.length > 0 && indexed === 0 ? errors[0].error : ''
  return result
}

function buildSearchFilters(filters = {}) {
  const clauses = []
  const params = []
  let index = 1
  const append = (column, value) => {
    if (!normalizeWhitespace(value)) return
    clauses.push(`${column} = $${index}`)
    params.push(normalizeWhitespace(value))
    index += 1
  }

  append('s.source_org', filters.sourceOrg)
  append('s.page_type', filters.pageType)
  append('s.audience', filters.audience)
  append('s.body_system', filters.bodySystem)
  append('s.injury_type', filters.injuryType)
  append('s.benefit_type', filters.benefitType)

  return { whereSql: clauses.length > 0 ? `AND ${clauses.join(' AND ')}` : '', params, nextIndex: index }
}

async function searchByVector(pool, queryEmbedding, filters = {}, limit = DEFAULT_SEARCH_LIMIT) {
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || DEFAULT_SEARCH_LIMIT))
  const filterSql = buildSearchFilters(filters)
  const vectorLiteral = embeddingToPgLiteral(queryEmbedding)
  const query = `
    SELECT
      s.id,
      s.title,
      s.summary_he,
      s.url,
      s.source_org,
      s.page_type,
      s.audience,
      MAX(1 - (c.embedding <=> $1::vector)) AS confidence_score
    FROM official_source_chunks c
    INNER JOIN official_sources s ON s.id = c.source_id
    WHERE s.official_only = TRUE
      ${filterSql.whereSql}
    GROUP BY s.id, s.title, s.summary_he, s.url, s.source_org, s.page_type, s.audience
    ORDER BY confidence_score DESC NULLS LAST
    LIMIT $${filterSql.nextIndex}
  `
  const result = await pool.query(query, [vectorLiteral, ...filterSql.params, safeLimit])
  return result.rows.map((row) => ({
    id: row.id,
    title: row.title,
    summary: row.summary_he || '',
    url: row.url,
    sourceOrg: row.source_org,
    pageType: row.page_type,
    audience: row.audience,
    confidenceScore: Number(row.confidence_score || 0),
  }))
}

async function searchLexical(pool, queryText, filters = {}, limit = DEFAULT_SEARCH_LIMIT) {
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || DEFAULT_SEARCH_LIMIT))
  const filterSql = buildSearchFilters(filters)
  const query = `
    SELECT
      s.id,
      s.title,
      s.summary_he,
      s.url,
      s.source_org,
      s.page_type,
      s.audience,
      s.raw_text
    FROM official_sources s
    WHERE s.official_only = TRUE
      ${filterSql.whereSql}
      AND (
        s.title ILIKE $${filterSql.nextIndex}
        OR s.summary_he ILIKE $${filterSql.nextIndex}
        OR s.raw_text ILIKE $${filterSql.nextIndex}
      )
    ORDER BY s.last_checked_at DESC
    LIMIT $${filterSql.nextIndex + 1}
  `
  const like = `%${normalizeWhitespace(queryText)}%`
  const result = await pool.query(query, [...filterSql.params, like, safeLimit])
  const queryEmbedding = buildDeterministicEmbedding(queryText)
  return result.rows.map((row) => {
    const sourceEmbedding = buildDeterministicEmbedding(`${row.title}\n${row.summary_he || ''}\n${row.raw_text || ''}`)
    return {
      id: row.id,
      title: row.title,
      summary: row.summary_he || '',
      url: row.url,
      sourceOrg: row.source_org,
      pageType: row.page_type,
      audience: row.audience,
      confidenceScore: cosineSimilarity(queryEmbedding, sourceEmbedding),
    }
  })
}

async function searchByKnowledgeTags(pool, keywords = [], limit = DEFAULT_SEARCH_LIMIT) {
  const normalizedKeywords = [...new Set(toArray(keywords).map((item) => normalizeWhitespace(item).toLowerCase()).filter(Boolean))]
  if (normalizedKeywords.length === 0) return []

  const result = await pool.query(
    `
      SELECT DISTINCT
        s.id,
        s.title,
        s.summary_he,
        s.url,
        s.source_org,
        s.page_type,
        s.audience
      FROM knowledge_tags t
      INNER JOIN official_sources s ON s.id = t.source_id
      WHERE s.official_only = TRUE
        AND lower(t.tag_value) = ANY($1::text[])
      ORDER BY s.last_checked_at DESC
      LIMIT $2
    `,
    [normalizedKeywords, Math.max(1, Math.min(50, Number(limit) || DEFAULT_SEARCH_LIMIT))],
  )

  return result.rows.map((row) => ({
    id: row.id,
    title: row.title,
    summary: row.summary_he || '',
    url: row.url,
    sourceOrg: row.source_org,
    pageType: row.page_type,
    audience: row.audience,
    confidenceScore: 0.58,
  }))
}

export async function searchOfficialKnowledge({ query = '', filters = {}, limit = DEFAULT_SEARCH_LIMIT } = {}) {
  const pool = createPoolIfNeeded()
  if (!pool) {
    return searchLocalKnowledgeStore({ query, filters, limit })
  }
  await ensureOfficialKnowledgeSchema()

  const normalizedQuery = normalizeWhitespace(query)
  if (!normalizedQuery) {
    const result = await pool.query(
      `
      SELECT id, title, summary_he, url, source_org, page_type, audience, last_checked_at
      FROM official_sources
      WHERE official_only = TRUE
      ORDER BY last_checked_at DESC
      LIMIT $1
      `,
      [Math.max(1, Math.min(50, Number(limit) || DEFAULT_SEARCH_LIMIT))],
    )
    return {
      enabled: true,
      query: '',
      total: result.rows.length,
      items: result.rows.map((row) => ({
        id: row.id,
        title: row.title,
        summary: row.summary_he || '',
        url: row.url,
        sourceOrg: row.source_org,
        pageType: row.page_type,
        audience: row.audience,
        confidenceScore: 0.6,
      })),
      sourcePolicy: { officialOnly: true, trustedDomains: TRUSTED_DOMAIN_SUFFIXES },
    }
  }

  const queryEmbedding = buildDeterministicEmbedding(normalizedQuery)
  let items = []
  try {
    items = await searchByVector(pool, queryEmbedding, filters, limit)
  } catch {
    items = await searchLexical(pool, normalizedQuery, filters, limit)
  }

  return {
    enabled: true,
    query: normalizedQuery,
    total: items.length,
    items: items
      .sort((a, b) => Number(b.confidenceScore || 0) - Number(a.confidenceScore || 0))
      .slice(0, Math.max(1, Math.min(50, Number(limit) || DEFAULT_SEARCH_LIMIT))),
    sourcePolicy: { officialOnly: true, trustedDomains: TRUSTED_DOMAIN_SUFFIXES, persistence: 'vector_store' },
  }
}

export async function getOfficialKnowledgeSourceById(sourceId) {
  const pool = createPoolIfNeeded()
  if (!pool) return getLocalKnowledgeSourceById(sourceId)
  await ensureOfficialKnowledgeSchema()
  const id = normalizeWhitespace(sourceId)
  if (!id) return null

  const [sourceResult, chunkResult, tagsResult] = await Promise.all([
    pool.query('SELECT * FROM official_sources WHERE id = $1 AND official_only = TRUE LIMIT 1', [id]),
    pool.query(
      `
      SELECT chunk_index, heading, chunk_text
      FROM official_source_chunks
      WHERE source_id = $1
      ORDER BY chunk_index ASC
      `,
      [id],
    ),
    pool.query(
      `
      SELECT tag_type, tag_value
      FROM knowledge_tags
      WHERE source_id = $1
      ORDER BY tag_type ASC, tag_value ASC
      `,
      [id],
    ),
  ])

  const source = sourceResult.rows[0]
  if (!source) return getLocalKnowledgeSourceById(sourceId)
  return {
    id: source.id,
    sourceOrg: source.source_org,
    title: source.title,
    url: source.url,
    pageType: source.page_type,
    audience: source.audience,
    bodySystem: source.body_system,
    injuryType: source.injury_type,
    benefitType: source.benefit_type,
    formNumber: source.form_number,
    requiredDocuments: Array.isArray(source.required_documents) ? source.required_documents : source.required_documents || [],
    digitalActionAvailable: Boolean(source.digital_action_available),
    lastCheckedAt: source.last_checked_at,
    officialOnly: Boolean(source.official_only),
    rawText: source.raw_text,
    summaryHe: source.summary_he,
    chunks: chunkResult.rows.map((row) => ({
      chunkIndex: row.chunk_index,
      heading: row.heading,
      chunkText: row.chunk_text,
    })),
    tags: tagsResult.rows.map((row) => ({
      tagType: row.tag_type,
      tagValue: row.tag_value,
    })),
  }
}

function extractDocumentKeywords(input = {}) {
  const text = [
    input.title,
    input.summaryText,
    input.findings,
    input.rawText,
    ...(Array.isArray(input.tags) ? input.tags : []),
    ...(Array.isArray(input.keywords) ? input.keywords : []),
  ]
    .filter(Boolean)
    .join(' ')

  const detected = new Set()
  if (/עצב|נוירו|nerv/i.test(text)) detected.add('nerve injury')
  if (/אורתופ|שבר|מפרק|orthop/i.test(text)) detected.add('orthopedic injury')
  if (/כאב כרוני|chronic pain/i.test(text)) detected.add('chronic pain')
  if (/שמיעה|tinnitus|hearing/i.test(text)) detected.add('hearing damage')
  return {
    queryText: normalizeWhitespace(text).slice(0, 600),
    medicalFindings: [...detected],
    keywordTokens: [...new Set(tokenizeText(text).slice(0, 24))],
  }
}

function buildTaskFromRequiredDocument(requiredText, source, index = 0) {
  const urgency = /חובה|נדרש|דחוף|ועדה/i.test(requiredText) ? 'high' : index === 0 ? 'high' : 'medium'
  return {
    title: `השלם מסמך רשמי: ${requiredText.slice(0, 80)}`,
    reason: `הדרישה הופיעה במקור רשמי: ${source.title}`,
    sourceReference: source.url,
    linkedRegulation: source.pageType === 'regulations' || source.pageType === 'laws' ? source.title : source.pageType,
    urgency,
  }
}

export async function suggestFromDocumentUsingOfficialKnowledge(input = {}) {
  const { queryText, medicalFindings, keywordTokens } = extractDocumentKeywords(input)
  if (!queryText) {
    return {
      relatedOfficialInformation: [],
      generatedTasks: [],
      medicalFindings,
      sourcePolicy: { officialOnly: true, trustedDomains: TRUSTED_DOMAIN_SUFFIXES },
    }
  }

  const searchResult = await searchOfficialKnowledge({
    query: queryText,
    limit: 8,
  })

  const pool = createPoolIfNeeded()
  const tagSeed = [...medicalFindings, ...(toArray(input?.tags) || []), ...keywordTokens]
  const tagMatches = pool
    ? await searchByKnowledgeTags(pool, tagSeed, 6).catch(() => [])
    : []

  const merged = [...toArray(searchResult.items), ...tagMatches]
    .filter((item) => normalizeWhitespace(item?.url))
    .filter((item, index, arr) => arr.findIndex((x) => normalizeWhitespace(x.url) === normalizeWhitespace(item.url)) === index)
    .sort((a, b) => Number(b.confidenceScore || 0) - Number(a.confidenceScore || 0))
    .slice(0, 8)

  const relatedOfficialInformation = merged.map((item) => ({
    id: item.id,
    title: item.title,
    summary: item.summary,
    sourceUrl: item.url,
    sourceOrg: item.sourceOrg,
    confidenceScore: Number(item.confidenceScore || 0),
  }))

  const generatedTasks = []
  for (const source of relatedOfficialInformation.slice(0, 4)) {
    const fullSource = await getOfficialKnowledgeSourceById(source.id).catch(() => null)
    const requiredDocs = Array.isArray(fullSource?.requiredDocuments) ? fullSource.requiredDocuments : []
    for (const [index, requiredText] of requiredDocs.slice(0, 2).entries()) {
      generatedTasks.push(buildTaskFromRequiredDocument(requiredText, source, index))
    }
  }

  return {
    relatedOfficialInformation,
    generatedTasks: generatedTasks.slice(0, 8),
    medicalFindings,
    sourcePolicy: searchResult.sourcePolicy,
  }
}

export async function startOfficialKnowledgeScheduler() {
  if (schedulerIntervalRef || prioritySchedulerIntervalRef) return { started: false, reason: 'already_running' }

  const intervalMs = Math.max(
    30 * 60 * 1000,
    Number(process.env.KNOWLEDGE_FULL_REINDEX_INTERVAL_MS) || 24 * 60 * 60 * 1000,
  )
  const priorityIntervalMs = Math.max(
    10 * 60 * 1000,
    Number(process.env.KNOWLEDGE_PRIORITY_REINDEX_INTERVAL_MS) || 6 * 60 * 60 * 1000,
  )
  schedulerIntervalMs = intervalMs
  prioritySchedulerIntervalMs = priorityIntervalMs
  const db = await readOfficialKnowledgeDb().catch(() => null)
  const activeSources = toArray(db?.sources).filter((source) => source && !source.removedAt)
  const shouldBootstrapReindex =
    activeSources.length === 0 || !normalizeWhitespace(db?.lastFullCrawlAt || db?.generatedAt)

  if (shouldBootstrapReindex || process.env.KNOWLEDGE_REINDEX_ON_START === '1') {
    void reindexOfficialKnowledge({ forceRefresh: false, priorityOnly: false }).catch(() => null)
  }
  prioritySchedulerIntervalRef = setInterval(() => {
    void reindexOfficialKnowledge({ forceRefresh: false, priorityOnly: true, maxPages: 140 }).catch(() => null)
  }, priorityIntervalMs)
  schedulerIntervalRef = setInterval(() => {
    void reindexOfficialKnowledge({ forceRefresh: false, priorityOnly: false }).catch(() => null)
  }, intervalMs)
  return {
    started: true,
    intervalMs,
    priorityIntervalMs,
    mode: isOfficialKnowledgeLayerEnabled() ? 'hybrid_vector_and_local' : 'local_store_only',
  }
}

export function stopOfficialKnowledgeScheduler() {
  if (!schedulerIntervalRef && !prioritySchedulerIntervalRef) return false
  if (schedulerIntervalRef) clearInterval(schedulerIntervalRef)
  if (prioritySchedulerIntervalRef) clearInterval(prioritySchedulerIntervalRef)
  schedulerIntervalRef = null
  prioritySchedulerIntervalRef = null
  schedulerIntervalMs = 0
  prioritySchedulerIntervalMs = 0
  return true
}

export function getOfficialKnowledgeRuntimeStatus() {
  return {
    enabled: true,
    vectorStoreEnabled: isOfficialKnowledgeLayerEnabled(),
    localStoreEnabled: true,
    schedulerStarted: Boolean(schedulerIntervalRef || prioritySchedulerIntervalRef),
    schedulerIntervalMs,
    prioritySchedulerIntervalMs,
    lastReindexStartedAt,
    lastReindexFinishedAt,
    lastReindexError,
    lastReindexResult,
  }
}
