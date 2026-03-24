import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, '..')
const port = 3011
const baseUrl = `http://localhost:${port}`

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForHealth(timeoutMs = 30000) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(`${baseUrl}/api/health`)
      if (response.ok) return true
    } catch {
      // server not ready yet
    }
    await sleep(350)
  }
  return false
}

async function api(pathname, userId, options = {}) {
  const headers = new Headers(options.headers || {})
  headers.set('x-case-prep-user-id', userId)
  let response
  try {
    response = await fetch(`${baseUrl}${pathname}`, { ...options, headers })
  } catch (error) {
    throw new Error(
      `fetch failed ${pathname}: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  const text = await response.text()
  let body = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${pathname}: ${JSON.stringify(body)}`)
  }
  return body
}

async function runFlowIteration(iterationIndex) {
  const testUserId = randomUUID()
  const tmpFilePath = path.join(rootDir, 'uploads', `smoke-${Date.now()}-${iterationIndex}.pdf`)
  await fs.mkdir(path.dirname(tmpFilePath), { recursive: true })
  await fs.writeFile(
    tmpFilePath,
    `MRI Demo Document #${iterationIndex}\nPatient: Smoke Test\nFindings: chronic pain with functional limitation.\n`,
    'utf8',
  )

  try {
    const authRes = await api('/api/auth/google', testUserId, { method: 'POST' })

    await api('/api/profile/basic', testUserId, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        claimantName: `בדיקת Smoke ${iterationIndex}`,
        idNumber: `05000000${iterationIndex}`,
        birthDate: '1990-01-01',
        maritalStatus: 'נשוי',
        childrenCount: 2,
        city: 'תל אביב',
        employmentStatus: 'עובד חלקית',
        ageYears: 36,
        currentStep: 3,
      }),
    })

    await api('/api/onboarding', testUserId, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        claimTrack: iterationIndex % 2 === 0 ? 'btl' : 'idf',
        processStage: 'before_first_committee',
        injuryTypes: ['אורתופדי', 'כאב כרוני'],
        functionalDifficulties: ['קושי בהליכה', 'קושי בבישול'],
        dailyDifficultyLevel: 7,
        completed: true,
        currentStep: 9,
      }),
    })

    const scanForm = new FormData()
    scanForm.append(
      'file',
      new Blob(
        [
          `Neurology follow-up ${iterationIndex}\nDate: 2026-02-11\nFindings: chronic pain, numbness and functional limitation.`,
        ],
        { type: 'application/pdf' },
      ),
      `scan-smoke-${iterationIndex}.pdf`,
    )
    const scanRes = await api('/api/documents/scan', testUserId, {
      method: 'POST',
      body: scanForm,
    })

    const uploadForm = new FormData()
    const fileBuffer = await fs.readFile(tmpFilePath)
    uploadForm.append('file', new Blob([fileBuffer], { type: 'application/pdf' }), `mri-smoke-${iterationIndex}.pdf`)
    uploadForm.append('title', 'MRI עמוד שדרה מותני')
    uploadForm.append('category', 'אורתופדי')
    uploadForm.append('specialty', 'עמוד שדרה מותני')

    const uploadRes = await api('/api/documents/upload', testUserId, {
      method: 'POST',
      body: uploadForm,
    })

    const docsBeforeAnalyze = await api('/api/documents', testUserId)
    const analyzeRes = await api('/api/documents/analyze', testUserId, { method: 'POST' })
    const tasksRes = await api('/api/tasks', testUserId)
    const committeePrepBefore = await api('/api/committee-prep', testUserId)
    const checklistFirstId = committeePrepBefore?.checklist?.[0]?.id
    const committeePrepAfterToggle = checklistFirstId
      ? await api(`/api/committee-prep/checklist/${encodeURIComponent(checklistFirstId)}`, testUserId, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ checked: true }),
        })
      : null
    const knowledgeAnswer = await api('/api/knowledge/ask', testUserId, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'אילו זכויות ונקודות תיעוד חשובות לפני ועדה רפואית?',
        claimTrack: iterationIndex % 2 === 0 ? 'btl' : 'idf',
      }),
    })
    const simulationStart = await api('/api/simulation/start', testUserId, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimTrack: iterationIndex % 2 === 0 ? 'btl' : 'idf' }),
    })
    const simulationAnswer = await api('/api/simulation/answer', testUserId, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: simulationStart?.sessionId || '',
        claimTrack: iterationIndex % 2 === 0 ? 'btl' : 'idf',
        answer:
          'מאז הפציעה יש כאב יומיומי בעוצמה 7 מתוך 10, מחמיר בהליכה ובקור, פוגע בשינה ובעבודה, ומוקל חלקית במנוחה ותרופות.',
      }),
    })
    const dashboardRes = await api('/api/dashboard', testUserId)

    return {
      iteration: iterationIndex,
      ok: true,
      authProvider: authRes?.provider || 'unknown',
      uploadedDocumentId: uploadRes?.id || null,
      uploadedDocumentCategory: uploadRes?.category || null,
      aiClassifiedType: uploadRes?.ai?.documentType || null,
      documentsCount: Array.isArray(docsBeforeAnalyze?.items) ? docsBeforeAnalyze.items.length : 0,
      generatedTasks: analyzeRes?.generatedCount ?? 0,
      mappedDocuments: analyzeRes?.engine?.mappedDocuments ?? 0,
      openTasks: Array.isArray(tasksRes?.items) ? tasksRes.items.filter((t) => t.status !== 'done').length : 0,
      committeeChecklistItems: Array.isArray(committeePrepBefore?.checklist) ? committeePrepBefore.checklist.length : 0,
      committeeChecklistToggleOk: Boolean(
        checklistFirstId &&
          Array.isArray(committeePrepAfterToggle?.checklist) &&
          committeePrepAfterToggle.checklist.some((item) => item.id === checklistFirstId && item.checked === true),
      ),
      scanMethod: scanRes?.scan?.method || null,
      scanAutoFilledFields: Array.isArray(scanRes?.autoFilledFields) ? scanRes.autoFilledFields.length : 0,
      knowledgeAnswerSources: Array.isArray(knowledgeAnswer?.sources) ? knowledgeAnswer.sources.length : 0,
      simulationStarted: Boolean(simulationStart?.sessionId),
      simulationFeedbackLevel: simulationAnswer?.level || null,
      readinessScore: dashboardRes?.readiness?.score ?? null,
      readinessLabel: dashboardRes?.readiness?.label ?? null,
    }
  } finally {
    await fs.unlink(tmpFilePath).catch(() => {})
  }
}

async function run() {
  const server = spawn(process.execPath, ['server/index.js'], {
    cwd: rootDir,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let serverOut = ''
  let serverErr = ''
  let serverExited = false
  let serverExitCode = null
  server.on('exit', (code) => {
    serverExited = true
    serverExitCode = code
  })
  server.stdout.on('data', (chunk) => {
    serverOut += chunk.toString()
  })
  server.stderr.on('data', (chunk) => {
    serverErr += chunk.toString()
  })

  try {
    const healthy = await waitForHealth()
    if (!healthy) {
      throw new Error(`server did not become healthy in time\nstdout:\n${serverOut}\nstderr:\n${serverErr}`)
    }
    if (serverExited) {
      throw new Error(
        `server exited before smoke flow started (code=${serverExitCode})\nstdout:\n${serverOut}\nstderr:\n${serverErr}`,
      )
    }

    const iterations = await Promise.all([runFlowIteration(1), runFlowIteration(2), runFlowIteration(3)])

    const result = {
      ok: true,
      iterationsCount: iterations.length,
      testedFlow: [
        'POST /api/auth/google',
        'POST /api/profile/basic',
        'PATCH /api/onboarding',
        'POST /api/documents/scan',
        'POST /api/documents/upload',
        'POST /api/documents/analyze',
        'GET /api/tasks',
        'GET /api/committee-prep',
        'PATCH /api/committee-prep/checklist/:id',
        'POST /api/knowledge/ask',
        'POST /api/simulation/start',
        'POST /api/simulation/answer',
        'GET /api/dashboard',
      ],
      runs: iterations,
    }

    console.log(JSON.stringify(result, null, 2))
  } finally {
    if (!serverExited) server.kill('SIGTERM')
    await sleep(200)
  }
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
