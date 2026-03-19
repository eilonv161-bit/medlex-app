import fs from 'node:fs/promises'
import path from 'node:path'

import express from 'express'

import {
  getSupabaseProjectRef,
  getSupabaseServerConfigSummary,
  isSupabaseServerConfigured,
  supabaseAdmin,
} from './supabaseClient.js'

const router = express.Router()

const SQL_FILE_PATH = path.resolve(process.cwd(), 'supabase', 'case_prep_bootstrap.sql')
const SQL_FILE_RELATIVE = path.relative(process.cwd(), SQL_FILE_PATH)

async function readBootstrapSql() {
  return fs.readFile(SQL_FILE_PATH, 'utf8')
}

async function tryCreateSchemaViaProjectApi(sql) {
  const supabaseUrl = process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const tried = []

  const candidates = [
    {
      name: 'pg-meta-default-query',
      url: `${supabaseUrl}/pg-meta/default/query`,
      body: { query: sql },
    },
    {
      name: 'pg-v1-query',
      url: `${supabaseUrl}/pg/v1/query`,
      body: { query: sql },
    },
  ]

  for (const candidate of candidates) {
    try {
      const response = await fetch(candidate.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
        body: JSON.stringify(candidate.body),
      })
      const text = await response.text()
      tried.push({
        endpoint: candidate.name,
        url: candidate.url,
        status: response.status,
        ok: response.ok,
        bodyPreview: text.slice(0, 300),
      })
      if (response.ok) {
        return {
          ok: true,
          method: candidate.name,
          tried,
          responseText: text,
        }
      }
    } catch (error) {
      tried.push({
        endpoint: candidate.name,
        url: candidate.url,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return {
    ok: false,
    tried,
  }
}

async function seedDemoData() {
  if (!supabaseAdmin) {
    throw new Error('Supabase admin client is not configured')
  }

  const ownerUserId = '00000000-0000-0000-0000-000000000001'
  const profileId = '10000000-0000-0000-0000-000000000001'

  const now = new Date().toISOString()

  const profileRow = {
    id: profileId,
    owner_user_id: ownerUserId,
    claimant_name: 'משתמש דמו Supabase',
    authority: 'idf',
    notes: 'דוגמת seed שנוצרה מהשרת לצורך בדיקות חיבור ל-Supabase.',
    updated_at: now,
  }

  const documentRows = [
    {
      id: '20000000-0000-0000-0000-000000000001',
      owner_user_id: ownerUserId,
      case_profile_id: profileId,
      title: 'סיכום נוירולוג - דמו Supabase',
      category: 'נוירולוגיה',
      specialty: 'נוירולוגיה',
      source: 'קופת חולים',
      summary_text: 'נימול ביד שמאל. לא צוין דירוג חומרה ולא נרשמו רפלקסים מלאים.',
      findings: 'תחושה ירודה ביד שמאל.',
      processing_status: 'manual',
      updated_at: now,
    },
    {
      id: '20000000-0000-0000-0000-000000000002',
      owner_user_id: ownerUserId,
      case_profile_id: profileId,
      title: 'סיכום אורתופד - דמו Supabase',
      category: 'אורתופדיה',
      specialty: 'אורתופדיה',
      source: 'מרפאה',
      summary_text: 'כאבי ברך ימין והגבלת תנועה. חסרה מדידת ROM במעלות.',
      findings: 'רגישות בברך ימין.',
      processing_status: 'manual',
      updated_at: now,
    },
  ]

  const bodyJournalRows = [
    {
      id: '30000000-0000-0000-0000-000000000001',
      owner_user_id: ownerUserId,
      case_profile_id: profileId,
      body_part: 'כף יד שמאל',
      symptom_type: 'נימול',
      severity: 8,
      timing: 'לסירוגין',
      trigger: 'עבודה עם מחשב',
      duration: '30-60 דקות',
      note: 'מקרין לאמה',
      affects_function: 'קושי באחיזה',
      occurred_at: now,
      updated_at: now,
    },
  ]

  const taskRows = [
    {
      id: '40000000-0000-0000-0000-000000000001',
      owner_user_id: ownerUserId,
      case_profile_id: profileId,
      title: 'לקבוע תור לנוירולוג',
      description:
        'לבקש תיעוד מפורש של כוח, תחושה, רפלקסים ודרגת חומרה של הפגיעה העצבית ביד שמאל.',
      status: 'todo',
      priority: 'high',
      origin: 'seed',
      related_body_part: 'כף יד שמאל',
      updated_at: now,
    },
  ]

  const profileResult = await supabaseAdmin
    .from('case_profiles')
    .upsert(profileRow, { onConflict: 'id' })
    .select()

  if (profileResult.error) throw profileResult.error

  const docsResult = await supabaseAdmin
    .from('case_documents')
    .upsert(documentRows, { onConflict: 'id' })
    .select('id,title,category')
  if (docsResult.error) throw docsResult.error

  const bodyResult = await supabaseAdmin
    .from('case_body_journal_entries')
    .upsert(bodyJournalRows, { onConflict: 'id' })
    .select('id,body_part,symptom_type,severity')
  if (bodyResult.error) throw bodyResult.error

  const tasksResult = await supabaseAdmin
    .from('case_tasks')
    .upsert(taskRows, { onConflict: 'id' })
    .select('id,title,status,priority')
  if (tasksResult.error) throw tasksResult.error

  return {
    profile: profileResult.data ?? [],
    documents: docsResult.data ?? [],
    bodyJournal: bodyResult.data ?? [],
    tasks: tasksResult.data ?? [],
  }
}

router.get('/status', async (_req, res) => {
  const summary = getSupabaseServerConfigSummary()
  if (!isSupabaseServerConfigured || !supabaseAdmin) {
    return res.status(400).json({
      ...summary,
      error: 'Supabase server env is not configured',
    })
  }

  const authCheck = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1 })
  const bucketCheck = await supabaseAdmin.storage.listBuckets()

  res.json({
    ...summary,
    authAdminOk: !authCheck.error,
    authAdminError: authCheck.error?.message || null,
    storageApiOk: !bucketCheck.error,
    storageApiError: bucketCheck.error?.message || null,
    usersReturned: authCheck.data?.users?.length ?? 0,
    bucketsReturned: bucketCheck.data?.length ?? 0,
  })
})

router.get('/bootstrap-sql', async (_req, res) => {
  const sql = await readBootstrapSql()
  res.json({
    file: SQL_FILE_RELATIVE,
    sql,
  })
})

router.post('/bootstrap-schema', async (_req, res) => {
  if (!isSupabaseServerConfigured || !supabaseAdmin) {
    return res.status(400).json({
      error: 'Supabase server env is not configured',
      config: getSupabaseServerConfigSummary(),
    })
  }

  const sql = await readBootstrapSql()
  const apiAttempt = await tryCreateSchemaViaProjectApi(sql)

  if (!apiAttempt.ok) {
    return res.status(501).json({
      ok: false,
      message:
        'לא הצלחנו ליצור טבלאות דרך Project API עם service_role בלבד. לרוב צריך SQL Editor/CLI או Management API token.',
      tried: apiAttempt.tried,
      sqlFile: SQL_FILE_RELATIVE,
      projectRef: getSupabaseProjectRef(),
    })
  }

  return res.json({
    ok: true,
    createdVia: apiAttempt.method,
    tried: apiAttempt.tried,
  })
})

router.post('/seed-demo', async (_req, res) => {
  if (!isSupabaseServerConfigured || !supabaseAdmin) {
    return res.status(400).json({
      error: 'Supabase server env is not configured',
      config: getSupabaseServerConfigSummary(),
    })
  }

  try {
    const seeded = await seedDemoData()
    return res.json({
      ok: true,
      seeded,
    })
  } catch (error) {
    const details =
      error && typeof error === 'object'
        ? {
            message: error.message || String(error),
            details: error.details || null,
            hint: error.hint || null,
            code: error.code || null,
          }
        : { message: String(error) }
    return res.status(500).json({
      ok: false,
      error: details,
      note:
        'אם הטבלאות עדיין לא קיימות, הפעל קודם bootstrap SQL ב-Supabase SQL Editor ואז נסה seed שוב.',
    })
  }
})

router.get('/demo-snapshot', async (_req, res) => {
  if (!isSupabaseServerConfigured || !supabaseAdmin) {
    return res.status(400).json({
      error: 'Supabase server env is not configured',
      config: getSupabaseServerConfigSummary(),
    })
  }

  const [profiles, documents, bodyJournal, tasks] = await Promise.all([
    supabaseAdmin.from('case_profiles').select('*').limit(5),
    supabaseAdmin.from('case_documents').select('*').limit(10),
    supabaseAdmin.from('case_body_journal_entries').select('*').limit(10),
    supabaseAdmin.from('case_tasks').select('*').limit(10),
  ])

  const errors = [profiles, documents, bodyJournal, tasks]
    .map((x) => x.error?.message)
    .filter(Boolean)

  if (errors.length) {
    return res.status(500).json({
      ok: false,
      errors,
    })
  }

  return res.json({
    ok: true,
    profiles: profiles.data,
    documents: documents.data,
    bodyJournal: bodyJournal.data,
    tasks: tasks.data,
  })
})

export default router
