import { useEffect, useMemo, useState } from 'react'
import RegulationSearchPanel from './RegulationSearchPanel.jsx'
import './case-prep-workspace.css'

const EMPTY_PROFILE = {
  claimantName: '',
  authority: 'idf',
  hearingDate: '',
  injuryDate: '',
  serviceType: '',
  injuryDescription: '',
  unitName: '',
  dischargeDate: '',
  claimStatus: 'not_started',
  existingDisabilityPercent: null,
  hasFamilySupport: null,
  hasRepresentation: null,
  notes: '',
}

const EMPTY_DOC_FORM = {
  title: '',
  category: '',
  specialty: '',
  documentDate: '',
  source: '',
  summaryText: '',
  findings: '',
}

const EMPTY_BODY_FORM = {
  bodyPart: '',
  symptomType: '',
  severity: 5,
  timing: '',
  trigger: '',
  duration: '',
  note: '',
  affectsFunction: '',
  occurredAt: '',
}

const EMPTY_TASK_FORM = {
  title: '',
  description: '',
  priority: 'medium',
}

const EMPTY_ONBOARDING = {
  completed: false,
  currentStep: 2,
  personaStage: '',
  processStage: '',
  ageYears: '',
  childrenCount: '',
  maritalStatus: '',
  city: '',
  employmentStatus: '',
  injuryTypes: [],
  primaryGoal: '',
  helpNeeds: [],
  injuryAreas: [],
  customInjuryArea: '',
  hasExistingDisabilityPercent: null,
  existingDisabilityPercent: '',
  committeePlannedDate: '',
  militaryUnit: '',
  dischargeDate: '',
  supportType: '',
  claimTrack: 'not_started',
  uploadedDocumentIds: [],
  skippedUploadStep: false,
}

const INJURY_TYPE_OPTIONS = ['אורתופדי', 'נוירולוגי', 'כלי דם', 'כאב כרוני', 'נפשי', 'שמיעה', 'אחר']

const GOAL_OPTIONS = [
  'העלאת אחוזי נכות',
  'הוספת סעיף כאב כרוני',
  'הגדלת שעות ליווי',
  'רכב רפואי',
  'קצבה מוגדלת',
  'הכרה בפגיעה חדשה',
  'ערעור',
]

const PROCESS_STAGE_OPTIONS = [
  { value: 'new_claim', label: 'תביעה חדשה' },
  { value: 'before_first_committee', label: 'לפני ועדה ראשונה' },
  { value: 'after_first_committee', label: 'אחרי ועדה ראשונה' },
  { value: 'before_appeal', label: 'לפני ערעור' },
  { value: 'after_appeal', label: 'אחרי ערעור' },
  { value: 'worsening', label: 'החמרת מצב' },
  { value: 'hospitalized', label: 'מאושפז/ת כעת' },
  { value: 'between_surgeries', label: 'בין ניתוחים' },
  { value: 'day_rehab', label: 'שיקום יום' },
  { value: 'periodic_review', label: 'בדיקה תקופתית' },
]

const PAGE_ITEMS = [
  { id: 'flow', label: 'תהליך' },
  { id: 'dashboard', label: 'לוח בקרה' },
  { id: 'profile', label: 'יצירת משתמש/שאלון' },
  { id: 'documents', label: 'מסמכים' },
  { id: 'body', label: 'מעקב תסמינים' },
  { id: 'tasks', label: 'משימות' },
  { id: 'calendar', label: 'לפני/אחרי ועדה' },
  { id: 'regulations', label: 'תקנות' },
]

const PAGE_META = {
  flow: {
    title: 'תרשים תהליך עבודה',
    description: 'סידור המערכת לפי הזרימה ששלחת: קליטה, סטטוס פציעה, ועדה, מסמכים והמשך טיפול.',
  },
  dashboard: {
    title: 'לוח בקרה',
    description: 'תמונת מצב מהירה: מוכנות, התראות, אירועים קרובים ומדדי התיק.',
  },
  profile: {
    title: 'פרופיל תיק',
    description: 'פרטי בסיס לתביעה ולוועדה: גוף מטפל, תאריך ועדה והערות ניהול.',
  },
  documents: {
    title: 'מסמכים',
    description: 'העלאה, סיווג ותיעוד מסמכים רפואיים לקראת ניתוח והכנה לוועדה.',
  },
  body: {
    title: 'מעקב תסמינים',
    description: 'תיעוד יומיומי של כאב, נימול והגבלות לפי איבר ועוצמה.',
  },
  tasks: {
    title: 'משימות',
    description: 'רשימת פעולות ידניות ואוטומטיות להשלמת תיעוד והכנה.',
  },
  calendar: {
    title: 'לפני / אחרי ועדה',
    description: 'תאריך ומיקום ועדה, אירועים קרובים ותכנון המשך.',
  },
  regulations: {
    title: 'תקנות',
    description: 'חיפוש בתקנות והצלבת מסמכים/ממצאים מול נוסחים רלוונטיים.',
  },
}

const FLOW_STEPS = [
  { id: 'create-user', label: 'יצירת משתמש', pageId: 'profile' },
  { id: 'who-we-are', label: 'הסבר מי אנחנו?', pageId: 'profile' },
  { id: 'personal-questionnaire', label: 'שאלון אישי', pageId: 'profile' },
  { id: 'injury-status', label: 'סטטוס פציעה', pageId: 'dashboard' },
  { id: 'before-after-committee', label: 'לפני / אחרי ועדה', pageId: 'calendar' },
  { id: 'committee-date-location', label: 'תאריך ומיקום ועדה אם יש', pageId: 'calendar' },
  { id: 'upload-docs', label: 'העלאת מסמכים', pageId: 'documents' },
  { id: 'doc-processing', label: 'סידור/מיון מסמכים ותיק', pageId: 'documents' },
]

function formatDateTime(value) {
  if (!value) return 'לא צוין'
  const parsed = Date.parse(value)
  if (Number.isNaN(parsed)) return value
  return new Date(parsed).toLocaleString('he-IL')
}

function formatDateOnly(value) {
  if (!value) return 'לא צוין'
  const parsed = Date.parse(value)
  if (Number.isNaN(parsed)) return value
  return new Date(parsed).toLocaleDateString('he-IL')
}

function isRetryableStatus(status) {
  return [429, 500, 502, 503, 504].includes(Number(status))
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchWithRetry(url, fetchOptions, retryOptions = {}) {
  const retries = Math.max(0, Number(retryOptions.retries) || 0)
  const delayMs = Math.max(120, Number(retryOptions.delayMs) || 380)
  let lastError = null
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, fetchOptions)
      if (response.ok || !isRetryableStatus(response.status) || attempt === retries) return response
      await sleepMs(delayMs * (attempt + 1))
    } catch (error) {
      lastError = error
      if (attempt === retries) throw error
      await sleepMs(delayMs * (attempt + 1))
    }
  }
  throw lastError instanceof Error ? lastError : new Error('fetch failed')
}

function inferDocumentFolderLabel(doc) {
  const category = String(doc?.category || '').toLowerCase()
  const tags = Array.isArray(doc?.tags) ? doc.tags : []
  const folderTag = tags.find((tag) => String(tag).startsWith('folder:'))
  if (folderTag) return String(folderTag).replace('folder:', '') || 'כללי'
  if (category.includes('נוירו')) return 'נוירולוגיה'
  if (category.includes('אורתו') || category.includes('אורטו') || category.includes('עצם')) return 'אורתופדיה'
  if (category.includes('עין') || category.includes('ראי')) return 'עיניים'
  if (category.includes('נפש') || category.includes('ptsd')) return 'נפש'
  if (category.includes('כלי דם')) return 'כלי דם'
  return doc?.category || 'כללי'
}

function extractFriendlyErrorMessage(error) {
  const raw = error instanceof Error ? error.message : String(error || '')
  if (!raw) return 'שגיאת שרת זמנית'
  if (raw.includes('Failed to fetch') || raw.includes('NetworkError')) {
    return 'לא הצלחנו להגיע לשרת. בדוק שהשרת רץ עם npm run server'
  }
  return raw
}

function inferBasicDocAutofillFromFile(fileName = '') {
  const cleanName = String(fileName || '').replace(/\.[^.]+$/, '').trim()
  const lower = cleanName.toLowerCase()

  const byKeyword = [
    { test: ['mri', 'תהודה'], category: 'אורתופדיה', specialty: 'MRI' },
    { test: ['ct', 'סיטי'], category: 'אורתופדיה', specialty: 'CT' },
    { test: ['emg', 'הולכה'], category: 'נוירולוגיה', specialty: 'EMG' },
    { test: ['neurology', 'נוירו', 'עצב'], category: 'נוירולוגיה', specialty: 'נוירולוגיה' },
    { test: ['ortho', 'אורתו', 'ברך', 'כתף', 'עמוד שדרה'], category: 'אורתופדיה', specialty: 'אורתופדיה' },
  ].find((rule) => rule.test.some((token) => lower.includes(token)))

  return {
    title: cleanName || fileName || '',
    category: byKeyword?.category || '',
    specialty: byKeyword?.specialty || '',
  }
}

function createScanFormData(file, formValues = {}) {
  const form = new FormData()
  form.append('file', file)
  Object.entries(formValues).forEach(([key, value]) => {
    form.append(key, String(value ?? ''))
  })
  return form
}

function CasePrepWorkspace({
  selectedBodyPart,
  authUserId = '',
  forcedPage = '',
  hideChrome = false,
  onStateSnapshotChange = null,
}) {
  const [activePage, setActivePage] = useState(forcedPage || 'flow')
  const [profile, setProfile] = useState(EMPTY_PROFILE)
  const [dashboard, setDashboard] = useState(null)
  const [alerts, setAlerts] = useState([])
  const [calendarEvents, setCalendarEvents] = useState([])
  const [onboarding, setOnboarding] = useState(EMPTY_ONBOARDING)
  const [documents, setDocuments] = useState([])
  const [bodyJournal, setBodyJournal] = useState([])
  const [tasks, setTasks] = useState([])
  const [overview, setOverview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busyAction, setBusyAction] = useState('')
  const [error, setError] = useState('')
  const [docForm, setDocForm] = useState(EMPTY_DOC_FORM)
  const [docFile, setDocFile] = useState(null)
  const [docDropActive, setDocDropActive] = useState(false)
  const [docAiInsight, setDocAiInsight] = useState(null)
  const [docComplianceInsight, setDocComplianceInsight] = useState(null)
  const [docScanBusy, setDocScanBusy] = useState(false)
  const [docScanMessage, setDocScanMessage] = useState('')
  const [bodyForm, setBodyForm] = useState(EMPTY_BODY_FORM)
  const [taskForm, setTaskForm] = useState(EMPTY_TASK_FORM)

  useEffect(() => {
    void loadAll()
  }, [])

  useEffect(() => {
    if (!selectedBodyPart) return
    setBodyForm((prev) => ({ ...prev, bodyPart: selectedBodyPart }))
  }, [selectedBodyPart])

  useEffect(() => {
    function syncPageFromHash() {
      if (forcedPage) return
      const hashValue = window.location.hash.replace('#', '').trim()
      if (PAGE_ITEMS.some((item) => item.id === hashValue)) {
        setActivePage(hashValue)
      }
    }

    syncPageFromHash()
    window.addEventListener('hashchange', syncPageFromHash)
    return () => window.removeEventListener('hashchange', syncPageFromHash)
  }, [forcedPage])

  useEffect(() => {
    if (forcedPage) {
      setActivePage(forcedPage)
    }
  }, [forcedPage])

  function apiFetch(path, options = {}) {
    const headers = new Headers(options.headers || {})
    if (authUserId) {
      headers.set('x-case-prep-user-id', authUserId)
    }
    const method = String(options.method || 'GET').toUpperCase()
    const retries =
      method === 'GET' || path.includes('/documents/scan') || path.includes('/documents/upload')
        ? 1
        : 0

    return fetchWithRetry(
      path,
      {
        ...options,
        headers,
      },
      { retries, delayMs: 420 },
    )
  }

  async function apiFetchWithFallback(paths, optionsFactory) {
    let lastError = null
    for (const path of paths) {
      try {
        const options = typeof optionsFactory === 'function' ? optionsFactory() : { ...(optionsFactory || {}) }
        return await apiFetch(path, options)
      } catch (error) {
        lastError = error
      }
    }
    throw lastError instanceof Error ? lastError : new Error('request failed')
  }

  function toggleOnboardingArrayField(fieldName, value) {
    setOnboarding((prev) => {
      const current = Array.isArray(prev[fieldName]) ? prev[fieldName] : []
      const exists = current.includes(value)
      return {
        ...prev,
        [fieldName]: exists ? current.filter((x) => x !== value) : [...current, value],
      }
    })
  }

  function validateIntroBasicDetails() {
    const missing = []
    if (!String(profile.claimantName || '').trim()) missing.push('שם מלא')
    if (onboarding.ageYears === '' || onboarding.ageYears === null || onboarding.ageYears === undefined) {
      missing.push('גיל')
    }
    if (!String(onboarding.claimTrack || '').trim() || onboarding.claimTrack === 'not_started') {
      missing.push('מסלול בירוקרטי')
    }
    if (!String(onboarding.processStage || '').trim()) {
      missing.push('שלב בתהליך')
    }
    if (!Array.isArray(onboarding.injuryTypes) || onboarding.injuryTypes.length === 0) {
      missing.push('סוגי פגיעה')
    }
    if (!String(onboarding.primaryGoal || '').trim()) {
      missing.push('מטרה עיקרית')
    }
    return missing
  }

  async function loadAll() {
    setLoading(true)
    setError('')
    try {
      const [dashboardRes, overviewRes, profileRes, onboardingRes, alertsRes, calendarRes, docsRes, bodyRes, tasksRes] =
        await Promise.all([
          apiFetch('/api/case-prep/dashboard'),
          apiFetch('/api/case-prep/overview'),
          apiFetch('/api/case-prep/profile'),
          apiFetch('/api/case-prep/onboarding'),
          apiFetch('/api/case-prep/alerts'),
          apiFetch('/api/case-prep/calendar-events'),
          apiFetch('/api/case-prep/documents'),
          apiFetch('/api/case-prep/body-journal'),
          apiFetch('/api/case-prep/tasks'),
        ])

      for (const response of [
        dashboardRes,
        overviewRes,
        profileRes,
        onboardingRes,
        alertsRes,
        calendarRes,
        docsRes,
        bodyRes,
        tasksRes,
      ])
      {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }
      }

      const [dashboardData, overviewData, profileData, onboardingData, alertsData, calendarData, docsData, bodyData, tasksData] =
        await Promise.all([
          dashboardRes.json(),
        overviewRes.json(),
        profileRes.json(),
        onboardingRes.json(),
        alertsRes.json(),
        calendarRes.json(),
        docsRes.json(),
        bodyRes.json(),
        tasksRes.json(),
        ])

      setDashboard(dashboardData)
      setOverview(overviewData)
      setOnboarding({
        ...EMPTY_ONBOARDING,
        ...(onboardingData || {}),
        ageYears:
          onboardingData?.ageYears === null || onboardingData?.ageYears === undefined
            ? ''
            : String(onboardingData.ageYears),
        childrenCount:
          onboardingData?.childrenCount === null || onboardingData?.childrenCount === undefined
            ? ''
            : String(onboardingData.childrenCount),
        existingDisabilityPercent:
          onboardingData?.existingDisabilityPercent === null ||
          onboardingData?.existingDisabilityPercent === undefined
            ? ''
            : String(onboardingData.existingDisabilityPercent),
      })
      setAlerts(Array.isArray(alertsData.items) ? alertsData.items : [])
      setCalendarEvents(Array.isArray(calendarData.items) ? calendarData.items : [])
      setProfile({
        claimantName: profileData.claimantName || '',
        authority: profileData.authority || 'idf',
        hearingDate: profileData.hearingDate || '',
        injuryDate: profileData.injuryDate || '',
        serviceType: profileData.serviceType || '',
        injuryDescription: profileData.injuryDescription || '',
        unitName: profileData.unitName || '',
        dischargeDate: profileData.dischargeDate || '',
        claimStatus: profileData.claimStatus || 'not_started',
        existingDisabilityPercent:
          profileData.existingDisabilityPercent === null ||
          profileData.existingDisabilityPercent === undefined
            ? null
            : profileData.existingDisabilityPercent,
        hasFamilySupport:
          profileData.hasFamilySupport === undefined ? null : profileData.hasFamilySupport,
        hasRepresentation:
          profileData.hasRepresentation === undefined ? null : profileData.hasRepresentation,
        notes: profileData.notes || '',
      })
      setDocuments(Array.isArray(docsData.items) ? docsData.items : [])
      setBodyJournal(Array.isArray(bodyData.items) ? bodyData.items : [])
      setTasks(Array.isArray(tasksData.items) ? tasksData.items : [])

      if (typeof onStateSnapshotChange === 'function') {
        onStateSnapshotChange({
          profile: profileData,
          onboarding: onboardingData,
        })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  async function runAction(label, fn) {
    setBusyAction(label)
    setError('')
    try {
      await fn()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusyAction('')
    }
  }

  async function saveProfile() {
    await runAction('save-profile', async () => {
      const res = await apiFetch('/api/case-prep/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      await loadAll()
    })
  }

  async function saveOnboarding() {
    await runAction('save-onboarding', async () => {
      const payload = {
        ...onboarding,
        currentStep: 2,
        ageYears: onboarding.ageYears === '' ? null : Number(onboarding.ageYears),
        childrenCount: onboarding.childrenCount === '' ? null : Number(onboarding.childrenCount),
        existingDisabilityPercent:
          onboarding.existingDisabilityPercent === ''
            ? null
            : Number(onboarding.existingDisabilityPercent),
      }
      const res = await apiFetch('/api/case-prep/onboarding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      await loadAll()
    })
  }

  async function saveIntroStep() {
    await runAction('save-intro-step', async () => {
      const missing = validateIntroBasicDetails()
      if (missing.length) {
        throw new Error(`יש להשלים: ${missing.join(' • ')}`)
      }
      const profileRes = await apiFetch('/api/case-prep/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile),
      })
      if (!profileRes.ok) throw new Error(`HTTP ${profileRes.status}`)

      const onboardingPayload = {
        ...onboarding,
        currentStep: 2,
        ageYears: onboarding.ageYears === '' ? null : Number(onboarding.ageYears),
        childrenCount: onboarding.childrenCount === '' ? null : Number(onboarding.childrenCount),
        existingDisabilityPercent:
          onboarding.existingDisabilityPercent === ''
            ? null
            : Number(onboarding.existingDisabilityPercent),
      }
      const onboardingRes = await apiFetch('/api/case-prep/onboarding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(onboardingPayload),
      })
      if (!onboardingRes.ok) throw new Error(`HTTP ${onboardingRes.status}`)

      await loadAll()
    })
  }

  async function addDocument(event) {
    event.preventDefault()
    await runAction('add-document', async () => {
      setDocAiInsight(null)
      setDocComplianceInsight(null)
      setDocScanMessage('')
      if (!docForm.title && !docFile) {
        throw new Error('יש להזין כותרת או לצרף קובץ')
      }

      if (docFile) {
        const created = await uploadDocumentFile(docFile, docForm)
        if (created?.ai) {
          setDocAiInsight(created.ai)
        }
        if (created?.auto?.guidance) {
          setDocComplianceInsight(created.auto.guidance)
        }
      } else {
        const res = await apiFetch('/api/case-prep/documents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(docForm),
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const created = await res.json()
        if (created?.ai) {
          setDocAiInsight(created.ai)
        }
        setDocComplianceInsight(null)
      }

      setDocForm(EMPTY_DOC_FORM)
      setDocFile(null)
      setDocScanMessage('')
      const analyzeRes = await apiFetch('/api/case-prep/documents/analyze', { method: 'POST' })
      if (analyzeRes.ok) {
        await analyzeRes.json().catch(() => null)
      }
      await loadAll()
    })
  }

  async function uploadDocumentFile(file, formValues = EMPTY_DOC_FORM) {
    const form = new FormData()
    form.append('file', file)
    Object.entries(formValues).forEach(([key, value]) => {
      form.append(key, String(value ?? ''))
    })
    const res = await apiFetch('/api/case-prep/documents/upload', {
      method: 'POST',
      body: form,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.json()
  }

  function applyDocAutofill(suggested = {}) {
    setDocForm({
      title: suggested.title || '',
      category: suggested.category || '',
      specialty: suggested.specialty || '',
      documentDate: suggested.documentDate || '',
      source: suggested.source || '',
      summaryText: suggested.summaryText || '',
      findings: suggested.findings || '',
    })
  }

  async function scanDocumentFile(nextFile, formSnapshot = null) {
    if (!nextFile) return
    const baseForm = formSnapshot || docForm
    setDocScanBusy(true)
    setDocScanMessage('')
    try {
      const res = await apiFetchWithFallback(
        ['/api/case-prep/documents/scan', '/api/documents/scan'],
        () => ({
          method: 'POST',
          body: createScanFormData(nextFile, baseForm),
        }),
      )
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const auto = await res.json()
      if (auto?.suggested) {
        applyDocAutofill(auto.suggested)
      }
      if (auto?.ai) {
        setDocAiInsight(auto.ai)
      }
      if (auto?.guidance) {
        setDocComplianceInsight(auto.guidance)
      }
      const filledCount = Array.isArray(auto?.autoFilledFields) ? auto.autoFilledFields.length : 0
      const scanMethod = String(auto?.scan?.method || '')
      const usedOcr = scanMethod.startsWith('ocr_')
      const textLength = Number(auto?.scan?.textLength) || 0
      const weakOcrResult =
        usedOcr &&
        (scanMethod === 'ocr_image_empty' || scanMethod === 'ocr_pdf_failed' || scanMethod === 'ocr_image_failed' || textLength < 30)

      if (weakOcrResult) {
        const fallback = inferBasicDocAutofillFromFile(nextFile?.name || '')
        applyDocAutofill({
          ...baseForm,
          title: baseForm.title || fallback.title,
          category: baseForm.category || fallback.category,
          specialty: baseForm.specialty || fallback.specialty,
          source: baseForm.source || 'העלאה ידנית',
        })
        setDocScanMessage('הסריקה האוטומטית חלשה במסמך הזה. בוצע מילוי בסיסי משם הקובץ, אנא השלם ידנית.')
        return
      }

      if (filledCount > 0) {
        setDocScanMessage(
          usedOcr
            ? `בוצעה סריקת OCR ומולאו אוטומטית ${filledCount} שדות. אפשר לערוך ידנית לפני שמירה.`
            : `הסריקה מילאה אוטומטית ${filledCount} שדות. אפשר לערוך ידנית לפני שמירה.`,
        )
      } else if (scanMethod === 'ocr_pdf_failed' || scanMethod === 'ocr_image_failed') {
        setDocScanMessage('המסמך לא היה קריא מספיק לסריקה אוטומטית. נסה קובץ חד וברור יותר או השלם ידנית.')
      } else {
        setDocScanMessage('הסריקה הסתיימה. לא זוהו מספיק נתונים למילוי מלא, אפשר להשלים ידנית.')
      }
    } catch (err) {
      const fallback = inferBasicDocAutofillFromFile(nextFile?.name || '')
      if (fallback.title || fallback.category || fallback.specialty) {
        applyDocAutofill({
          ...baseForm,
          ...fallback,
          source: baseForm.source || 'העלאה ידנית',
        })
      }
      setDocComplianceInsight({
        quality: { level: 'low', score: 35, label: 'דורש שיפור' },
        regulationMatch: null,
        missingEvidence: [],
        recommendations: [
          'המסמך לא נסרק בצורה תקינה. בביקור הבא בקש/י מסמך מודפס או סרוק באיכות גבוהה.',
          'בקש/י מהרופא לציין במפורש ממצאים אובייקטיביים, חומרה והשפעה תפקודית.',
        ],
        nextDoctorVisitNote:
          'להביא לביקור הבא מסמך חד וברור ולבקש ניסוח רפואי מפורט שתומך בהתאמה לתקנות.',
      })
      setDocScanMessage('הסריקה האוטומטית לא זמינה כרגע. מילאנו שדות בסיסיים לפי שם הקובץ, אפשר להשלים ידנית.')
      setError(extractFriendlyErrorMessage(err))
    } finally {
      setDocScanBusy(false)
    }
  }

  function handleDocFilePicked(nextFile, source = 'העלאה ידנית') {
    setDocFile(nextFile)
    setDocAiInsight(null)
    setDocComplianceInsight(null)
    setDocScanMessage('')
    if (!nextFile) return

    const cleanFileName = String(nextFile.name || '').replace(/\.[^.]+$/, '')
    const nextForm = {
      ...docForm,
      title: docForm.title || cleanFileName || nextFile.name,
      source: docForm.source || source,
    }
    setDocForm(nextForm)
    void scanDocumentFile(nextFile, nextForm)
  }

  function handleDocDrop(event) {
    event.preventDefault()
    setDocDropActive(false)
    const nextFile = event.dataTransfer?.files?.[0]
    if (!nextFile) return
    handleDocFilePicked(nextFile, 'העלאה בגרירה')
  }

  function handleDocDragOver(event) {
    event.preventDefault()
    if (!docDropActive) setDocDropActive(true)
  }

  function handleDocDragLeave(event) {
    event.preventDefault()
    setDocDropActive(false)
  }

  async function addBodyEntry(event) {
    event.preventDefault()
    await runAction('add-body-entry', async () => {
      const payload = {
        ...bodyForm,
        severity: Number(bodyForm.severity),
      }
      const res = await apiFetch('/api/case-prep/body-journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setBodyForm((prev) => ({
        ...EMPTY_BODY_FORM,
        bodyPart: prev.bodyPart,
      }))
      await loadAll()
    })
  }

  async function addManualTask(event) {
    event.preventDefault()
    await runAction('add-task', async () => {
      const res = await apiFetch('/api/case-prep/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...taskForm,
          origin: 'manual',
          status: 'todo',
          relatedBodyPart: selectedBodyPart || '',
        }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setTaskForm(EMPTY_TASK_FORM)
      await loadAll()
    })
  }

  async function toggleTaskStatus(task) {
    const nextStatus =
      task.status === 'todo'
        ? 'in_progress'
        : task.status === 'in_progress'
          ? 'done'
          : 'todo'

    await runAction(`toggle-task-${task.id}`, async () => {
      const res = await apiFetch(`/api/case-prep/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      await loadAll()
    })
  }

  async function generateTasks() {
    await runAction('analyze', async () => {
      const res = await apiFetch('/api/case-prep/analyze', { method: 'POST' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      await loadAll()
    })
  }

  async function seedDemo() {
    await runAction('seed-demo', async () => {
      const res = await apiFetch('/api/case-prep/seed-demo', { method: 'POST' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      await loadAll()
    })
  }

  const derivedCounts = useMemo(
    () =>
      overview?.counts ?? {
        documents: documents.length,
        bodyJournalEntries: bodyJournal.length,
        tasksOpen: tasks.filter((task) => task.status !== 'done').length,
        tasksDone: tasks.filter((task) => task.status === 'done').length,
      },
    [overview, documents, bodyJournal, tasks],
  )

  const readiness = dashboard?.readiness || null
  const upcomingCommittee = dashboard?.upcomingCommittee || null
  const upcomingCalendarItems = useMemo(
    () =>
      [...calendarEvents]
        .filter((item) => item.status !== 'canceled')
        .slice(0, 4),
    [calendarEvents],
  )
  const openTasks = useMemo(
    () => tasks.filter((task) => task.status !== 'done'),
    [tasks],
  )
  const prioritizedOpenTasks = useMemo(() => {
    const priorityRank = { high: 1, medium: 2, low: 3 }
    return [...openTasks].sort((a, b) => (priorityRank[a.priority] || 9) - (priorityRank[b.priority] || 9))
  }, [openTasks])
  const nextActionLabel =
    alerts[0]?.title ||
    prioritizedOpenTasks[0]?.title ||
    (derivedCounts.documents === 0 ? 'העלה לפחות מסמך רפואי אחד' : 'עדכן תסמינים אחרונים')
  const groupedDocuments = useMemo(() => {
    const groups = new Map()
    for (const doc of documents) {
      const folder = inferDocumentFolderLabel(doc)
      if (!groups.has(folder)) groups.set(folder, [])
      groups.get(folder).push(doc)
    }
    return [...groups.entries()]
  }, [documents])

  const pageMeta = PAGE_META[activePage] || PAGE_META.dashboard

  function goToPage(pageId) {
    if (forcedPage) return
    setActivePage(pageId)
    if (typeof window !== 'undefined') {
      window.location.hash = pageId
    }
  }

  return (
    <section className="cp-shell" aria-labelledby="cp-title">
      {!hideChrome ? (
      <header className="cp-appbar">
        <div className="cp-appbar-brand">
          <p className="cp-chip">MEDLEX</p>
          <div>
            <h2 id="cp-title">מערכת ליווי לתביעת נכות והכנה לוועדה</h2>
            <p>
              ניווט רב-מסכי (ולא הכל בעמוד אחד) עם חיבור ל-Supabase לכל הנתונים המרכזיים.
            </p>
          </div>
        </div>
        <div className="cp-header-actions">
          <button type="button" onClick={seedDemo} disabled={busyAction === 'seed-demo'}>
            {busyAction === 'seed-demo' ? 'טוען דמו...' : 'הוסף נתוני דמו'}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={generateTasks}
            disabled={busyAction === 'analyze'}
          >
            {busyAction === 'analyze' ? 'מנתח...' : 'נתח תיק'}
          </button>
        </div>
      </header>
      ) : null}

      {!hideChrome ? (
      <nav className="cp-nav" aria-label="ניווט ראשי">
        {PAGE_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={activePage === item.id ? 'cp-nav-btn is-active' : 'cp-nav-btn'}
            onClick={() => goToPage(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>
      ) : null}

      <div className={hideChrome ? 'cp-header cp-header-guided' : 'cp-header'}>
        <div>
          <p className="cp-chip">מסך פעיל</p>
          <h3>{pageMeta.title}</h3>
          <p>{pageMeta.description}</p>
        </div>
        <div className="cp-page-context">
          {loading ? <span className="cp-muted">טוען נתונים...</span> : null}
          {selectedBodyPart ? (
            <div className="cp-context-pill">
              <span>איבר מהמפה</span>
              <strong>{selectedBodyPart}</strong>
            </div>
          ) : null}
          {authUserId ? (
            <div className="cp-context-pill">
              <span>User</span>
              <strong>{authUserId.slice(0, 8)}...</strong>
            </div>
          ) : null}
        </div>
      </div>

      {error ? <div className="cp-error">שגיאה: {error}</div> : null}

      {activePage === 'flow' ? (
        <div className="cp-page-single">
          <section className="cp-card">
            <h3>תהליך לפי התרשים</h3>
            <p className="cp-muted">
              המסך הזה מסדר את העבודה לפי הזרימה ששלחת. כל שלב מוביל למסך המתאים במערכת.
            </p>

            <div className="cp-flow-board" aria-label="תרשים תהליך עבודה">
              {FLOW_STEPS.map((step, index) => (
                <div key={step.id} className="cp-flow-col">
                  <button
                    type="button"
                    className="cp-flow-node"
                    onClick={() => goToPage(step.pageId)}
                  >
                    {step.label}
                  </button>
                  {index < FLOW_STEPS.length - 1 ? (
                    <div className="cp-flow-arrow" aria-hidden="true">
                      ↓
                    </div>
                  ) : null}
                </div>
              ))}
            </div>

            <div className="cp-flow-branch-row" aria-label="פיצול סטטוס פציעה">
              <div className="cp-flow-branch-card">
                <strong>סטטוס פציעה</strong>
                <p>מצב נוכחי, תסמינים, החמרה/שיפור, ומשימות המשך.</p>
                <button type="button" className="secondary" onClick={() => goToPage('body')}>
                  עבור למעקב תסמינים
                </button>
              </div>
              <div className="cp-flow-branch-card">
                <strong>לפני / אחרי ועדה</strong>
                <p>אירועים, תאריך/מיקום ועדה, ותכנון פעולות לפי השלב.</p>
                <button type="button" className="secondary" onClick={() => goToPage('calendar')}>
                  עבור למסך ועדה
                </button>
              </div>
              <div className="cp-flow-branch-card">
                <strong>העלאת מסמכים</strong>
                <p>העלאה, סיווג, סיכום, והכנה לניתוח מול התקנות.</p>
                <button type="button" className="secondary" onClick={() => goToPage('documents')}>
                  עבור למסמכים
                </button>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {activePage === 'dashboard' ? (
        <div className={hideChrome ? 'cp-page-stack cp-page-stack-guided' : 'cp-page-stack'}>
          {hideChrome ? (
            <section className="cp-guided-next" aria-label="הפעולה הבאה המומלצת">
              <div>
                <p className="cp-chip">מה עושים עכשיו</p>
                <h3>{nextActionLabel}</h3>
                <p className="cp-muted">המערכת מתעדפת עבורך את הצעד הבא לפי התראות, משימות וסטטוס תיק.</p>
              </div>
              <div className="cp-row-actions">
                <button type="button" onClick={() => goToPage('documents')}>
                  העלה מסמך
                </button>
                <button type="button" className="secondary" onClick={() => goToPage('body')}>
                  עדכן תסמינים
                </button>
                <button type="button" className="secondary" onClick={() => goToPage('tasks')}>
                  עבור למשימות
                </button>
              </div>
            </section>
          ) : null}

          <section className="cp-hero-grid" aria-label="לוח בקרה עליון">
            <article className="cp-hero-card">
              <div className="cp-hero-head">
                <div>
                  <p className="cp-hero-eyebrow">
                    שלום, {dashboard?.greeting?.name || profile.claimantName || 'משתמש'}
                  </p>
                  <h3>ציון מוכנות לוועדה</h3>
                  <p className="cp-muted">
                    {readiness?.rationale || 'טען נתוני תיק כדי לחשב מוכנות'}
                  </p>
                </div>
                <div className={`cp-readiness-ring cp-tone-${readiness?.color || 'neutral'}`}>
                  <strong>{readiness?.score ?? 0}</strong>
                  <span>מתוך 100</span>
                </div>
              </div>

              <div className="cp-hero-meta">
                <div className="cp-hero-pill">
                  <span>סטטוס</span>
                  <strong>{readiness?.label || 'טוען...'}</strong>
                </div>
                <div className="cp-hero-pill">
                  <span>מסלול</span>
                  <strong>{profile.authority === 'btl' ? 'ביטוח לאומי' : 'נכי צה"ל'}</strong>
                </div>
                <div className="cp-hero-pill">
                  <span>Onboarding</span>
                  <strong>{onboarding?.completed ? 'הושלם' : `שלב ${onboarding?.currentStep || 1}`}</strong>
                </div>
              </div>

              <div className="cp-alert-strip">
                {(alerts.slice(0, 3) || []).map((alert) => (
                  <div key={alert.id} className={`cp-alert-chip cp-alert-${alert.severity || 'info'}`}>
                    <span>
                      {alert.severity === 'critical'
                        ? 'קריטי'
                        : alert.severity === 'important'
                          ? 'חשוב'
                          : 'מידע'}
                    </span>
                    <strong>{alert.title}</strong>
                  </div>
                ))}
                {alerts.length === 0 ? <p className="cp-empty">אין התראות כרגע.</p> : null}
              </div>
            </article>

            <div className="cp-side-stack">
              <article className="cp-panel-card">
                <div className="cp-panel-card-head">
                  <h3>ועדה קרובה</h3>
                  <span className="cp-mini-chip">Committee</span>
                </div>
                {upcomingCommittee ? (
                  <>
                    <p className="cp-countdown">{`עוד ${upcomingCommittee.daysLeft} יום`}</p>
                    <p className="cp-panel-line">
                      {formatDateOnly(upcomingCommittee.date)}
                      {upcomingCommittee.time ? ` · ${upcomingCommittee.time}` : ''}
                    </p>
                    <p className="cp-panel-line">{upcomingCommittee.location || 'מיקום טרם הוגדר'}</p>
                  </>
                ) : (
                  <p className="cp-empty">אין ועדה מתוכננת כרגע.</p>
                )}
              </article>

              <article className="cp-panel-card">
                <div className="cp-panel-card-head">
                  <h3>אירועים קרובים</h3>
                  <span className="cp-mini-chip">Calendar</span>
                </div>
                <div className="cp-mini-list">
                  {upcomingCalendarItems.map((event) => (
                    <div key={event.id} className="cp-mini-list-item">
                      <strong>{event.title}</strong>
                      <span>
                        {formatDateOnly(event.date)}
                        {event.time ? ` · ${event.time}` : ''}
                      </span>
                    </div>
                  ))}
                  {upcomingCalendarItems.length === 0 ? <p className="cp-empty">אין אירועים.</p> : null}
                </div>
              </article>
            </div>
          </section>

          <div className="cp-kpis" aria-label="מדדי תיק">
            <div className="cp-kpi">
              <span>מסמכים</span>
              <strong>{derivedCounts.documents}</strong>
            </div>
            <div className="cp-kpi">
              <span>תיעודי פגיעה</span>
              <strong>{derivedCounts.bodyJournalEntries}</strong>
            </div>
            <div className="cp-kpi">
              <span>משימות פתוחות</span>
              <strong>{derivedCounts.tasksOpen}</strong>
            </div>
            <div className="cp-kpi">
              <span>משימות הושלמו</span>
              <strong>{derivedCounts.tasksDone}</strong>
            </div>
          </div>

          <div className="cp-dashboard-grid">
            <article className="cp-card">
              <h3>התראות וצעדים</h3>
              <div className="cp-list">
                {alerts.slice(0, hideChrome ? 4 : 6).map((alert) => (
                  <div key={alert.id} className="cp-list-item">
                    <div className="cp-list-main">
                      <strong>{alert.title}</strong>
                      <p>{alert.message || ''}</p>
                    </div>
                  </div>
                ))}
                {alerts.length === 0 ? <p className="cp-empty">אין התראות.</p> : null}
              </div>
            </article>

            <article className="cp-card">
              <h3>משימות קרובות</h3>
              <div className="cp-list">
                {prioritizedOpenTasks.slice(0, hideChrome ? 4 : 6).map((task) => (
                  <div key={task.id} className="cp-list-item">
                    <div className="cp-list-main">
                      <div className="cp-task-title-row">
                        <strong>{task.title}</strong>
                        <span className={`cp-status cp-status-${task.status}`}>{task.status}</span>
                      </div>
                      <p>
                        עדיפות: {task.priority}
                        {task.dueDate ? ` · יעד: ${formatDateOnly(task.dueDate)}` : ''}
                      </p>
                    </div>
                  </div>
                ))}
                {prioritizedOpenTasks.length === 0 ? <p className="cp-empty">אין משימות.</p> : null}
              </div>
            </article>
          </div>
        </div>
      ) : null}

      {activePage === 'profile' ? (
        <div className="cp-page-single">
          <section className="cp-card">
            <h3>הכרות עם המשתמש</h3>
            <p className="cp-muted">
              מסך אחד = פעולה אחת. כאן אוספים רק את הפרטים שבאמת נחוצים כדי לתת מענה,
              ידע והכוונה רלוונטיים.
            </p>

            <div className="cp-section-title">חובה – כדי להתאים מענה נכון</div>
            <div className="cp-form-grid">
              <label>
                שם מלא *
                <input
                  value={profile.claimantName}
                  onChange={(e) => setProfile((prev) => ({ ...prev, claimantName: e.target.value }))}
                  placeholder="למשל: ישראל ישראלי"
                />
              </label>
              <label>
                גיל *
                <input
                  type="number"
                  min="0"
                  max="120"
                  value={onboarding.ageYears}
                  onChange={(e) => setOnboarding((prev) => ({ ...prev, ageYears: e.target.value }))}
                  placeholder="למשל: 31"
                />
              </label>
              <label>
                מסלול בירוקרטי / הגוף המטפל *
                <select
                  value={onboarding.claimTrack || 'not_started'}
                  onChange={(e) => {
                    const next = e.target.value
                    setOnboarding((prev) => ({ ...prev, claimTrack: next }))
                    if (next === 'idf' || next === 'btl') {
                      setProfile((prev) => ({ ...prev, authority: next }))
                    }
                  }}
                >
                  <option value="not_started">בחר</option>
                  <option value="idf">משרד הביטחון / אגף השיקום</option>
                  <option value="btl">ביטוח לאומי</option>
                  <option value="both">שניהם</option>
                </select>
              </label>
              <label>
                שלב בתהליך *
                <select
                  value={onboarding.processStage || ''}
                  onChange={(e) => setOnboarding((prev) => ({ ...prev, processStage: e.target.value }))}
                >
                  <option value="">בחר</option>
                  {PROCESS_STAGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="cp-section-title">סוגי פגיעה (חובה)</div>
            <p className="cp-muted cp-tight">
              אפשר לבחור יותר מסוג פגיעה אחד. זה מאפשר התאמת מסמכים, משימות וידע רלוונטי.
            </p>
            <div className="cp-chip-grid" role="group" aria-label="סוגי פגיעה">
              {INJURY_TYPE_OPTIONS.map((option) => {
                const active = onboarding.injuryTypes?.includes(option)
                return (
                  <button
                    key={option}
                    type="button"
                    className={active ? 'cp-select-chip is-active' : 'cp-select-chip'}
                    onClick={() => toggleOnboardingArrayField('injuryTypes', option)}
                  >
                    {option}
                  </button>
                )
              })}
            </div>

            <div className="cp-section-title">המטרה שלך במערכת (חובה)</div>
            <p className="cp-muted cp-tight">בחר מטרה אחת עיקרית כדי שנתעדף עבורך את ההכוונה.</p>
            <div className="cp-chip-grid" role="radiogroup" aria-label="מטרה עיקרית">
              {GOAL_OPTIONS.map((option) => {
                const active = onboarding.primaryGoal === option
                return (
                  <button
                    key={option}
                    type="button"
                    className={active ? 'cp-select-chip is-active' : 'cp-select-chip'}
                    onClick={() => setOnboarding((prev) => ({ ...prev, primaryGoal: option }))}
                  >
                    {option}
                  </button>
                )
              })}
            </div>

            <div className="cp-section-title">אופציונלי – משפר התאמה והכוונה</div>
            <div className="cp-form-grid">
              <label>
                תאריך ועדה (אם יש)
                <input
                  type="date"
                  value={profile.hearingDate || ''}
                  onChange={(e) => {
                    const next = e.target.value
                    setProfile((prev) => ({ ...prev, hearingDate: next }))
                    setOnboarding((prev) => ({ ...prev, committeePlannedDate: next }))
                  }}
                />
              </label>
              <label>
                יש אחוזי נכות קיימים?
                <select
                  value={
                    onboarding.hasExistingDisabilityPercent === null
                      ? ''
                      : onboarding.hasExistingDisabilityPercent
                        ? 'yes'
                        : 'no'
                  }
                  onChange={(e) =>
                    setOnboarding((prev) => ({
                      ...prev,
                      hasExistingDisabilityPercent:
                        e.target.value === '' ? null : e.target.value === 'yes',
                    }))
                  }
                >
                  <option value="">לא צוין</option>
                  <option value="yes">כן</option>
                  <option value="no">לא</option>
                </select>
              </label>
              <label>
                כמה אחוזים (אם יש)
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={onboarding.existingDisabilityPercent}
                  onChange={(e) =>
                    setOnboarding((prev) => ({ ...prev, existingDisabilityPercent: e.target.value }))
                  }
                  placeholder="למשל: 45"
                />
              </label>
              <label>
                עיר מגורים
                <input
                  value={onboarding.city}
                  onChange={(e) => setOnboarding((prev) => ({ ...prev, city: e.target.value }))}
                  placeholder="למשל: ראשון לציון"
                />
              </label>
              <label>
                מצב משפחתי
                <select
                  value={onboarding.maritalStatus}
                  onChange={(e) => setOnboarding((prev) => ({ ...prev, maritalStatus: e.target.value }))}
                >
                  <option value="">לא צוין</option>
                  <option value="רווק">רווק/ה</option>
                  <option value="נשוי">נשוי/אה</option>
                  <option value="גרוש">גרוש/ה</option>
                  <option value="אלמן">אלמן/ה</option>
                </select>
              </label>
              <label>
                מספר ילדים
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={onboarding.childrenCount}
                  onChange={(e) => setOnboarding((prev) => ({ ...prev, childrenCount: e.target.value }))}
                  placeholder="0"
                />
              </label>
              <label>
                מצב תעסוקתי
                <select
                  value={onboarding.employmentStatus}
                  onChange={(e) => setOnboarding((prev) => ({ ...prev, employmentStatus: e.target.value }))}
                >
                  <option value="">לא צוין</option>
                  <option value="עובד במשרה מלאה">עובד/ת במשרה מלאה</option>
                  <option value="עובד חלקית">עובד/ת חלקית</option>
                  <option value="לא עובד">לא עובד/ת</option>
                  <option value="סטודנט">סטודנט/ית</option>
                  <option value="מילואים/שיקום">מילואים / שיקום</option>
                </select>
              </label>
            </div>

            <label className="cp-full">
              תיאור קצר של הפציעה / רקע (אופציונלי)
              <textarea
                rows={3}
                value={profile.injuryDescription || ''}
                onChange={(e) => setProfile((prev) => ({ ...prev, injuryDescription: e.target.value }))}
                placeholder="משפט-שניים שיעזרו להבין את התמונה הכוללת"
              />
            </label>
            <div className="cp-row-actions">
              {hideChrome ? (
                <button
                  type="button"
                  onClick={saveIntroStep}
                  disabled={busyAction === 'save-intro-step'}
                >
                  {busyAction === 'save-intro-step' ? 'שומר...' : 'שמור והמשך'}
                </button>
              ) : (
                <>
                  <button type="button" onClick={saveProfile} disabled={busyAction === 'save-profile'}>
                    {busyAction === 'save-profile' ? 'שומר...' : 'שמור פרטי תיק'}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={saveOnboarding}
                    disabled={busyAction === 'save-onboarding'}
                  >
                    {busyAction === 'save-onboarding' ? 'שומר...' : 'שמור שלב היכרות'}
                  </button>
                </>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {activePage === 'documents' ? (
        <div className="cp-page-single">
          <section className="cp-card cp-docs-card">
            <div className="cp-docs-head">
              <div>
                <h3>העלאת מסמכים רפואיים</h3>
                <p className="cp-muted">מסך פשוט ב-3 צעדים: בחירת קובץ, בדיקה אוטומטית, שמירה לתיק.</p>
              </div>
              <div className="cp-docs-kpis" aria-label="סיכום מסמכים">
                <div className="cp-docs-kpi">
                  <span>מסמכים בתיק</span>
                  <strong>{documents.length}</strong>
                </div>
                <div className="cp-docs-kpi">
                  <span>תיקיות פעילות</span>
                  <strong>{groupedDocuments.length}</strong>
                </div>
              </div>
            </div>

            <ol className="cp-docs-steps" aria-label="שלבי העלאה">
              <li>1. בחר קובץ רפואי</li>
              <li>2. המתן לסריקה אוטומטית</li>
              <li>3. אשר ושמור לתיק</li>
            </ol>

            <div
              className={docDropActive ? 'cp-dropzone cp-doc-uploadzone is-active' : 'cp-dropzone cp-doc-uploadzone'}
              onDragOver={handleDocDragOver}
              onDragLeave={handleDocDragLeave}
              onDrop={handleDocDrop}
            >
              <strong>גרור לכאן מסמך רפואי או בחר ידנית</strong>
              <p>PDF / JPG / PNG / DOC / DOCX / TXT</p>
              <input
                id="cp-doc-file-input"
                className="cp-doc-file-input"
                type="file"
                onChange={(e) => {
                  const nextFile = e.target.files?.[0] || null
                  handleDocFilePicked(nextFile, 'העלאה ידנית')
                }}
                accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.txt"
              />
              <div className="cp-dropzone-actions">
                <label htmlFor="cp-doc-file-input" className="cp-doc-file-trigger">
                  בחר קובץ מהמחשב
                </label>
                {docFile ? (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setDocFile(null)
                      setDocAiInsight(null)
                      setDocComplianceInsight(null)
                      setDocScanMessage('')
                    }}
                  >
                    נקה בחירה
                  </button>
                ) : null}
              </div>
              {docFile ? <p className="cp-dropzone-file">קובץ נבחר: {docFile.name}</p> : null}
              {docScanBusy ? <p className="cp-dropzone-file">סורק וממלא שדות אוטומטית...</p> : null}
              {docScanMessage ? <p className="cp-dropzone-file">{docScanMessage}</p> : null}
            </div>

            {docAiInsight ? (
              <article className="cp-ai-insight cp-doc-ai-insight">
                <strong>AI זיהה את המסמך</strong>
                <p>
                  סוג: {docAiInsight.documentType || 'כללי'} · תיקייה:{' '}
                  {docAiInsight.folder || 'כללי'} · ביטחון זיהוי:{' '}
                  {Math.round(Number(docAiInsight.confidence || 0) * 100)}%
                </p>
              </article>
            ) : null}

            {docComplianceInsight ? (
              <article
                className={`cp-doc-guidance cp-doc-guidance-${
                  docComplianceInsight?.quality?.level || 'medium'
                }`}
              >
                <div className="cp-doc-guidance-head">
                  <strong>בדיקת התאמה לתקנות ואיכות מסמך</strong>
                  <span>
                    {docComplianceInsight?.quality?.score ?? '-'}% ·{' '}
                    {docComplianceInsight?.quality?.label || 'ללא דירוג'}
                  </span>
                </div>
                {docComplianceInsight?.regulationMatch ? (
                  <p className="cp-doc-guidance-line">
                    התאמה שנמצאה: {docComplianceInsight.regulationMatch.regulationTitle || 'תקנות הנכים'}{' '}
                    {docComplianceInsight.regulationMatch.regulationId
                      ? `(סעיף ${docComplianceInsight.regulationMatch.regulationId})`
                      : ''}
                  </p>
                ) : (
                  <p className="cp-doc-guidance-line">
                    לא נמצאה עדיין התאמה חד-משמעית לתקנה. מומלץ לשפר פירוט רפואי במסמך.
                  </p>
                )}

                {Array.isArray(docComplianceInsight?.missingEvidence) &&
                docComplianceInsight.missingEvidence.length > 0 ? (
                  <div className="cp-doc-guidance-gaps">
                    <p>פערים שזוהו במסמך:</p>
                    <ul>
                      {docComplianceInsight.missingEvidence.slice(0, 5).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="cp-doc-guidance-line">לא זוהו פערים קריטיים במסמך זה.</p>
                )}

                {Array.isArray(docComplianceInsight?.recommendations) &&
                docComplianceInsight.recommendations.length > 0 ? (
                  <div className="cp-doc-guidance-next">
                    <p>מה לבקש בביקור הרופא הבא:</p>
                    <ul>
                      {docComplianceInsight.recommendations.slice(0, 3).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {docComplianceInsight?.nextDoctorVisitNote ? (
                  <p className="cp-doc-guidance-note">{docComplianceInsight.nextDoctorVisitNote}</p>
                ) : null}
              </article>
            ) : null}

            <form className="cp-stack-form cp-docs-form" onSubmit={addDocument}>
              <div className="cp-form-grid cp-doc-form-basic">
                <label>
                  כותרת מסמך
                  <input
                    value={docForm.title}
                    onChange={(e) => setDocForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="למשל: סיכום ביקור נוירולוג"
                  />
                </label>
                <label>
                  קטגוריה
                  <input
                    value={docForm.category}
                    onChange={(e) => setDocForm((p) => ({ ...p, category: e.target.value }))}
                    placeholder="נוירולוגיה / אורתופדיה / עיניים..."
                  />
                </label>
                <label>
                  תאריך מסמך
                  <input
                    type="date"
                    value={docForm.documentDate}
                    onChange={(e) => setDocForm((p) => ({ ...p, documentDate: e.target.value }))}
                  />
                </label>
              </div>

              <details className="cp-doc-advanced">
                <summary>שדות מתקדמים (אופציונלי)</summary>
                <div className="cp-form-grid">
                  <label>
                    התמחות
                    <input
                      value={docForm.specialty}
                      onChange={(e) => setDocForm((p) => ({ ...p, specialty: e.target.value }))}
                      placeholder="נוירולוגיה"
                    />
                  </label>
                  <label>
                    מקור
                    <input
                      value={docForm.source}
                      onChange={(e) => setDocForm((p) => ({ ...p, source: e.target.value }))}
                      placeholder="קופת חולים / בית חולים / מומחה פרטי"
                    />
                  </label>
                </div>
                <label>
                  ממצאים חשובים נוספים
                  <textarea
                    rows={2}
                    value={docForm.findings}
                    onChange={(e) => setDocForm((p) => ({ ...p, findings: e.target.value }))}
                  />
                </label>
              </details>

              <label>
                תקציר / ממצאים
                <textarea
                  rows={3}
                  value={docForm.summaryText}
                  onChange={(e) => setDocForm((p) => ({ ...p, summaryText: e.target.value }))}
                />
              </label>
              <div className="cp-row-actions cp-doc-actions">
                <button
                  type="submit"
                  disabled={busyAction === 'add-document' || (!docFile && !String(docForm.title || '').trim())}
                >
                  {busyAction === 'add-document' ? 'מעלה ומנתח...' : 'שמור מסמך לתיק'}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void scanDocumentFile(docFile, docForm)}
                  disabled={!docFile || docScanBusy}
                >
                  {docScanBusy ? 'סורק...' : 'סרוק ומלא אוטומטית'}
                </button>
                {docFile ? <span className="cp-muted">{docFile.name}</span> : null}
              </div>
            </form>

            {groupedDocuments.length > 0 ? (
              <div className="cp-doc-folder-chips" aria-label="תיקיות מסמכים">
                {groupedDocuments.map(([folder, folderDocs]) => (
                  <span key={`chip-${folder}`} className="cp-doc-folder-chip">
                    {folder} · {folderDocs.length}
                  </span>
                ))}
              </div>
            ) : null}

            {groupedDocuments.map(([folder, folderDocs]) => (
              <section key={folder} className="cp-folder-section">
                <header className="cp-folder-header">
                  <h4>תיקיית {folder}</h4>
                  <span>{folderDocs.length} מסמכים</span>
                </header>
                <div className="cp-list">
                  {folderDocs.map((doc) => (
                    <article key={doc.id} className="cp-list-item">
                      <div className="cp-list-main">
                        <strong>{doc.title}</strong>
                        <p>
                          {doc.category || 'ללא קטגוריה'} · {doc.documentDate || 'ללא תאריך'} ·{' '}
                          {doc.processingStatus}
                        </p>
                        {doc.summaryText ? <p className="cp-subtext">{doc.summaryText}</p> : null}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
            {documents.length === 0 ? <p className="cp-empty">עדיין אין מסמכים בתיק.</p> : null}
          </section>
        </div>
      ) : null}

      {activePage === 'body' ? (
        <div className="cp-page-single">
          <section className="cp-card">
            <h3>מעקב תסמינים</h3>
            <p className="cp-muted">
              איבר נבחר מהמפה: <strong>{selectedBodyPart || 'לא נבחר'}</strong>
            </p>
            <form className="cp-stack-form" onSubmit={addBodyEntry}>
              <div className="cp-form-grid">
                <label>
                  איבר
                  <input
                    value={bodyForm.bodyPart}
                    onChange={(e) => setBodyForm((p) => ({ ...p, bodyPart: e.target.value }))}
                    placeholder="למשל: כף יד שמאל"
                  />
                </label>
                <label>
                  סוג תסמין
                  <input
                    value={bodyForm.symptomType}
                    onChange={(e) => setBodyForm((p) => ({ ...p, symptomType: e.target.value }))}
                    placeholder="כאב / נימול / חולשה / הגבלה"
                  />
                </label>
                <label>
                  עוצמה (0-10)
                  <input
                    type="number"
                    min="0"
                    max="10"
                    value={bodyForm.severity}
                    onChange={(e) => setBodyForm((p) => ({ ...p, severity: e.target.value }))}
                  />
                </label>
                <label>
                  מתי קרה
                  <input
                    type="datetime-local"
                    value={bodyForm.occurredAt}
                    onChange={(e) => setBodyForm((p) => ({ ...p, occurredAt: e.target.value }))}
                  />
                </label>
              </div>
              <div className="cp-form-grid">
                <label>
                  תזמון
                  <input
                    value={bodyForm.timing}
                    onChange={(e) => setBodyForm((p) => ({ ...p, timing: e.target.value }))}
                    placeholder="קבוע / לסירוגין / בלילה"
                  />
                </label>
                <label>
                  טריגר
                  <input
                    value={bodyForm.trigger}
                    onChange={(e) => setBodyForm((p) => ({ ...p, trigger: e.target.value }))}
                    placeholder="הליכה / ישיבה / מחשב / מאמץ"
                  />
                </label>
                <label>
                  משך
                  <input
                    value={bodyForm.duration}
                    onChange={(e) => setBodyForm((p) => ({ ...p, duration: e.target.value }))}
                    placeholder="10 דק' / שעות"
                  />
                </label>
              </div>
              <label>
                השפעה תפקודית
                <input
                  value={bodyForm.affectsFunction}
                  onChange={(e) => setBodyForm((p) => ({ ...p, affectsFunction: e.target.value }))}
                  placeholder="קושי באחיזה / הליכה / שינה / ריכוז..."
                />
              </label>
              <label>
                הערה חופשית
                <textarea
                  rows={2}
                  value={bodyForm.note}
                  onChange={(e) => setBodyForm((p) => ({ ...p, note: e.target.value }))}
                />
              </label>
              <div className="cp-row-actions">
                <button type="submit" disabled={busyAction === 'add-body-entry'}>
                  {busyAction === 'add-body-entry' ? 'שומר...' : 'הוסף תיעוד פגיעה'}
                </button>
              </div>
            </form>

            <div className="cp-list">
              {bodyJournal.map((entry) => (
                <article key={entry.id} className="cp-list-item">
                  <div className="cp-list-main">
                    <strong>{entry.bodyPart} · {entry.symptomType}</strong>
                    <p>עוצמה {entry.severity}/10 · {formatDateTime(entry.occurredAt)}</p>
                    <p className="cp-subtext">
                      {entry.trigger ? `טריגר: ${entry.trigger}. ` : ''}
                      {entry.affectsFunction ? `תפקוד: ${entry.affectsFunction}. ` : ''}
                      {entry.note || ''}
                    </p>
                  </div>
                </article>
              ))}
              {bodyJournal.length === 0 ? <p className="cp-empty">עדיין אין תיעוד פגיעות.</p> : null}
            </div>
          </section>
        </div>
      ) : null}

      {activePage === 'tasks' ? (
        <div className="cp-page-single">
          <section className="cp-card">
            <h3>משימות לקראת רופא/ועדה</h3>
            <form className="cp-stack-form" onSubmit={addManualTask}>
              <label>
                כותרת משימה
                <input
                  value={taskForm.title}
                  onChange={(e) => setTaskForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="למשל: לקבוע תור לנוירולוג"
                />
              </label>
              <label>
                פירוט
                <textarea
                  rows={2}
                  value={taskForm.description}
                  onChange={(e) => setTaskForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="מה צריך להשיג / מה חשוב שהרופא יתעד"
                />
              </label>
              <div className="cp-form-grid">
                <label>
                  עדיפות
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm((p) => ({ ...p, priority: e.target.value }))}
                  >
                    <option value="low">נמוכה</option>
                    <option value="medium">בינונית</option>
                    <option value="high">גבוהה</option>
                  </select>
                </label>
              </div>
              <div className="cp-row-actions">
                <button type="submit" disabled={busyAction === 'add-task'}>
                  {busyAction === 'add-task' ? 'שומר...' : 'הוסף משימה ידנית'}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={generateTasks}
                  disabled={busyAction === 'analyze'}
                >
                  {busyAction === 'analyze' ? 'מנתח...' : 'צור משימות אוטומטיות'}
                </button>
              </div>
            </form>

            <div className="cp-list">
              {tasks.map((task) => (
                <article key={task.id} className={`cp-list-item task-${task.status}`}>
                  <div className="cp-list-main">
                    <div className="cp-task-title-row">
                      <strong>{task.title}</strong>
                      <span className={`cp-status cp-status-${task.status}`}>
                        {task.status === 'todo' ? 'לביצוע' : task.status === 'in_progress' ? 'בתהליך' : 'הושלם'}
                      </span>
                    </div>
                    <p>
                      עדיפות: {task.priority} · מקור: {task.origin}
                      {task.sourceCategory ? ` · קטגוריה: ${task.sourceCategory}` : ''}
                    </p>
                    {task.description ? <p className="cp-subtext">{task.description}</p> : null}
                    {task.regulationHint ? (
                      <details className="cp-task-reg">
                        <summary>רמז מהתקנות</summary>
                        <p>{task.regulationHint}</p>
                      </details>
                    ) : null}
                  </div>
                  <div className="cp-task-actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => toggleTaskStatus(task)}
                      disabled={busyAction === `toggle-task-${task.id}`}
                    >
                      שנה סטטוס
                    </button>
                  </div>
                </article>
              ))}
              {tasks.length === 0 ? (
                <p className="cp-empty">אין משימות כרגע. אפשר להוסיף ידנית או להריץ ניתוח אוטומטי.</p>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}

      {activePage === 'calendar' ? (
        <div className="cp-page-single">
          <div className="cp-dashboard-grid">
            <section className="cp-card">
              <h3>אירועים ופגישות</h3>
              <div className="cp-list">
                {calendarEvents.map((event) => (
                  <article key={event.id} className="cp-list-item">
                    <div className="cp-list-main">
                      <div className="cp-task-title-row">
                        <strong>{event.title}</strong>
                        <span className="cp-status cp-status-in_progress">{event.eventType}</span>
                      </div>
                      <p>
                        {formatDateOnly(event.date)}
                        {event.time ? ` · ${event.time}` : ''}
                        {event.location ? ` · ${event.location}` : ''}
                      </p>
                      {event.notes ? <p className="cp-subtext">{event.notes}</p> : null}
                    </div>
                  </article>
                ))}
                {calendarEvents.length === 0 ? <p className="cp-empty">אין אירועים מתוזמנים.</p> : null}
              </div>
            </section>

            <section className="cp-card">
              <h3>סיכום לוח שנה</h3>
              <div className="cp-mini-list">
                <div className="cp-mini-list-item">
                  <strong>סה"כ אירועים</strong>
                  <span>{calendarEvents.length}</span>
                </div>
                <div className="cp-mini-list-item">
                  <strong>ועדה קרובה</strong>
                  <span>
                    {upcomingCommittee ? `${formatDateOnly(upcomingCommittee.date)} (${upcomingCommittee.daysLeft} יום)` : 'אין'}
                  </span>
                </div>
                <div className="cp-mini-list-item">
                  <strong>התראות פתוחות</strong>
                  <span>{alerts.length}</span>
                </div>
              </div>
              <p className="cp-muted cp-spaced-note">
                בשלב הבא אוסיף כאן טופס יצירת פגישה/בדיקה + עריכה ומחיקה ישירות מהמסך.
              </p>
            </section>
          </div>
        </div>
      ) : null}

      {activePage === 'regulations' ? (
        <div className="cp-page-single">
          <RegulationSearchPanel />
        </div>
      ) : null}
    </section>
  )
}

export default CasePrepWorkspace
