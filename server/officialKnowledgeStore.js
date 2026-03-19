import fs from 'node:fs/promises'
import path from 'node:path'

const STORAGE_ROOT = process.env.MEDLEX_STORAGE_ROOT
  ? path.resolve(process.env.MEDLEX_STORAGE_ROOT)
  : process.cwd()
const DATA_DIR = path.join(STORAGE_ROOT, 'data')
const DB_FILE = path.join(DATA_DIR, 'official-knowledge-db.json')

const DEFAULT_DB = {
  version: 1,
  generatedAt: '',
  lastFullCrawlAt: '',
  lastPriorityCrawlAt: '',
  sources: [],
  chunks: [],
  tagRecords: [],
  crawlHistory: [],
  queryLogs: [],
  adminQueue: [],
  demandTopics: [],
}

let writeChain = Promise.resolve()

function cloneDefaultDb() {
  return structuredClone(DEFAULT_DB)
}

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true })
}

function normalizeDbShape(db) {
  return {
    ...cloneDefaultDb(),
    ...db,
    sources: Array.isArray(db?.sources) ? db.sources : [],
    chunks: Array.isArray(db?.chunks) ? db.chunks : [],
    tagRecords: Array.isArray(db?.tagRecords) ? db.tagRecords : [],
    crawlHistory: Array.isArray(db?.crawlHistory) ? db.crawlHistory : [],
    queryLogs: Array.isArray(db?.queryLogs) ? db.queryLogs : [],
    adminQueue: Array.isArray(db?.adminQueue) ? db.adminQueue : [],
    demandTopics: Array.isArray(db?.demandTopics) ? db.demandTopics : [],
  }
}

export async function readOfficialKnowledgeDb() {
  await ensureDataDir()
  try {
    const raw = await fs.readFile(DB_FILE, 'utf8')
    return normalizeDbShape(JSON.parse(raw))
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      const db = cloneDefaultDb()
      await writeOfficialKnowledgeDb(db)
      return db
    }
    throw error
  }
}

export async function writeOfficialKnowledgeDb(nextDb) {
  await ensureDataDir()
  const db = normalizeDbShape(nextDb)

  writeChain = writeChain.then(async () => {
    const tempPath = `${DB_FILE}.tmp`
    await fs.writeFile(tempPath, JSON.stringify(db, null, 2), 'utf8')
    await fs.rename(tempPath, DB_FILE)
  })

  await writeChain
  return db
}

export async function updateOfficialKnowledgeDb(mutator) {
  const current = await readOfficialKnowledgeDb()
  const draft = structuredClone(current)
  const updated = (await mutator(draft)) || draft
  return writeOfficialKnowledgeDb(updated)
}

export function getOfficialKnowledgeDbFilePath() {
  return DB_FILE
}
