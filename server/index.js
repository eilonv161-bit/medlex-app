import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import casePrepRoutes from './casePrepRoutes.js'
import supabaseAdminRoutes from './supabaseAdminRoutes.js'
import {
  getLocalRegulationContent,
  getLocalRegulationHtmlDocument,
  getLocalRegulationMeta,
  searchLocalRegulation,
} from './nevoLocalRegulations.js'
import {
  ensureOfficialKnowledgeSchema,
  isOfficialKnowledgeLayerEnabled,
  startOfficialKnowledgeScheduler,
} from './officialKnowledgeLayer.js'

const app = express()
const port = Number(process.env.PORT) || 3001
const requestBuckets = new Map()
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')
const distPath = path.join(projectRoot, 'dist')
const distIndexPath = path.join(distPath, 'index.html')
const storageRoot = process.env.MEDLEX_STORAGE_ROOT
  ? path.resolve(process.env.MEDLEX_STORAGE_ROOT)
  : path.join(projectRoot, 'uploads')

function getClientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
  if (forwarded) return forwarded
  return req.ip || req.socket?.remoteAddress || 'unknown'
}

function createApiRateLimiter({ windowMs, max, shouldLimit }) {
  return (req, res, next) => {
    if (!shouldLimit(req)) return next()

    const now = Date.now()
    const key = `${getClientIp(req)}:${req.path}`
    const bucket = requestBuckets.get(key) || []
    const active = bucket.filter((ts) => now - ts < windowMs)

    if (active.length >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - active[0])) / 1000))
      res.setHeader('Retry-After', String(retryAfterSec))
      return res.status(429).json({
        error: 'rate_limit_exceeded',
        message: 'יותר מדי בקשות בזמן קצר. נסה שוב בעוד כמה שניות.',
        retryAfterSec,
      })
    }

    active.push(now)
    requestBuckets.set(key, active)
    return next()
  }
}

const heavyEndpointsLimiter = createApiRateLimiter({
  windowMs: 60 * 1000,
  max: 180,
  shouldLimit: (req) =>
    req.method === 'POST' &&
    [
      '/api/documents/upload',
      '/api/documents/scan',
      '/api/simulation/start',
      '/api/simulation/answer',
      '/api/knowledge/ask',
      '/api/knowledge/reindex',
      '/api/case-prep/documents/upload',
      '/api/case-prep/documents/scan',
      '/api/case-prep/simulation/start',
      '/api/case-prep/simulation/answer',
      '/api/case-prep/knowledge/ask',
      '/api/case-prep/knowledge/reindex',
    ].includes(req.path),
})

app.use(cors())
app.use((_, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'same-origin')
  next()
})
app.use(express.json())
app.use(heavyEndpointsLimiter)
app.use('/api/case-prep', casePrepRoutes)
app.use('/api', casePrepRoutes)
app.use('/api/supabase-admin', supabaseAdminRoutes)

app.post('/api/auth/google', (_req, res) => {
  res.status(201).json({
    ok: true,
    provider: 'google',
    message: 'Client should continue with Supabase OAuth Google sign-in.',
  })
})

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'maortry-api',
    timestamp: new Date().toISOString(),
  })
})

app.get('/api/health/ready', async (_req, res) => {
  const checks = {
    api: true,
    frontendDistReady: fs.existsSync(distPath) && fs.existsSync(distIndexPath),
    storageRootConfigured: Boolean(storageRoot),
    storageRootWritable: false,
    publicAuthEnvConfigured: Boolean(
      process.env.VITE_APP_URL && process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    ),
    supabaseServerEnvConfigured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
    officialKnowledgeScheduler: true,
    officialKnowledgeMode: isOfficialKnowledgeLayerEnabled() ? 'postgres' : 'local-store',
  }

  try {
    fs.mkdirSync(storageRoot, { recursive: true })
    fs.accessSync(storageRoot, fs.constants.R_OK | fs.constants.W_OK)
    checks.storageRootWritable = true
  } catch {
    checks.storageRootWritable = false
  }

  const ok = checks.api && checks.frontendDistReady && checks.storageRootConfigured && checks.storageRootWritable

  res.json({
    ok,
    service: 'maortry-api',
    timestamp: new Date().toISOString(),
    checks,
  })
})

app.get('/api/hello', (req, res) => {
  const name = String(req.query.name || 'world').trim()

  res.json({
    message: `Hello ${name}!`,
  })
})

app.get('/api/regulations/local/meta', async (_req, res) => {
  try {
    const meta = await getLocalRegulationMeta()
    res.json(meta)
  } catch (error) {
    res.status(500).json({
      error: 'Failed to load local regulation metadata',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

app.get('/api/regulations/local/search', async (req, res) => {
  try {
    const q = String(req.query.q || '')
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20))
    const results = await searchLocalRegulation(q, { limit })
    res.json(results)
  } catch (error) {
    res.status(500).json({
      error: 'Failed to search local regulation',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

app.get('/api/regulations/local/content', async (_req, res) => {
  try {
    const content = await getLocalRegulationContent()
    res.json(content)
  } catch (error) {
    res.status(500).json({
      error: 'Failed to load local regulation content',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

app.get('/api/regulations/local/html', async (_req, res) => {
  try {
    const doc = await getLocalRegulationHtmlDocument()
    res.type('html').send(doc.html)
  } catch (error) {
    res.status(500).json({
      error: 'Failed to load local regulation html',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

if (fs.existsSync(distPath) && fs.existsSync(distIndexPath)) {
  app.use(express.static(distPath, { index: false, maxAge: '1h' }))

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return next()
    }
    return res.sendFile(distIndexPath)
  })
}

app.use((error, _req, res, _next) => {
  const message = error instanceof Error ? error.message : String(error || 'Unexpected server error')
  res.status(500).json({
    error: 'internal_server_error',
    message: 'אירעה תקלה זמנית בצד השרת. נסה שוב בעוד רגע.',
    details: message,
  })
})

app.listen(port, () => {
  console.log(`API server listening on http://127.0.0.1:${port}`)
  if (!isOfficialKnowledgeLayerEnabled()) {
    console.log('[knowledge-layer] PostgreSQL not configured. Running official knowledge engine in local-store mode.')
  }
  const boot = isOfficialKnowledgeLayerEnabled() ? ensureOfficialKnowledgeSchema() : Promise.resolve()
  void boot
    .then(() => startOfficialKnowledgeScheduler())
    .then((status) => {
      if (status?.started) {
        console.log(
          `[knowledge-layer] scheduler started (full every ${status.intervalMs}ms, priority every ${status.priorityIntervalMs}ms)`,
        )
      } else {
        console.log(`[knowledge-layer] scheduler not started: ${status?.reason || 'unknown'}`)
      }
    })
    .catch((error) => {
      console.error('[knowledge-layer] failed to initialize', error)
    })
})
