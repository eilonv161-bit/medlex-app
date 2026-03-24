import { randomUUID } from 'node:crypto'

import { searchLocalRegulation } from './nevoLocalRegulations.js'

const RECENT_DOCUMENT_WINDOW_DAYS = 180
const DOCUMENT_REVIEW_MIN_TEXT_LENGTH = 20
const ACTIVITY_LIMIT = 160
const SNAPSHOT_LIMIT = 40
const EXECUTION_LOG_LIMIT = 240
const TASK_RULES = [
  {
    id: 'rule_missing_updated_medical_document',
    key: 'missing_updated_medical_document',
    name: 'חסר מסמך רפואי עדכני',
    description: 'כאשר יש אזור פגיעה פעיל אך לא נמצא מסמך רפואי עדכני שתומך בו.',
    triggerType: 'document_uploaded',
    actionType: 'create_task',
    actionPayload: { taskKey: 'upload_recent_medical_document' },
    severity: 'high',
    isActive: true,
  },
  {
    id: 'rule_weak_regulation_match',
    key: 'weak_regulation_match',
    name: 'התאמה חלשה לתקנה',
    description: 'כאשר קיימת התאמה לתקנה אך חוזק הראיות חלש.',
    triggerType: 'regulation_match_updated',
    actionType: 'create_task',
    actionPayload: { taskKey: 'strengthen_regulation_match' },
    severity: 'high',
    isActive: true,
  },
  {
    id: 'rule_missing_neurological_evidence',
    key: 'missing_neurological_evidence',
    name: 'חסר תיעוד נוירולוגי',
    description: 'כאשר מזוהים סימנים נוירולוגיים אך אין בדיקה נוירולוגית תומכת.',
    triggerType: 'document_analysis_completed',
    actionType: 'create_task',
    actionPayload: { taskKey: 'add_neurological_evidence' },
    severity: 'high',
    isActive: true,
  },
  {
    id: 'rule_missing_functional_description',
    key: 'missing_functional_description',
    name: 'חסר תיאור תפקודי',
    description: 'כאשר יש בעיה רפואית אך לא מתוארת השפעה תפקודית ברורה.',
    triggerType: 'document_analysis_completed',
    actionType: 'create_task',
    actionPayload: { taskKey: 'request_functional_description' },
    severity: 'medium',
    isActive: true,
  },
  {
    id: 'rule_document_requires_review',
    key: 'document_requires_review',
    name: 'מסמך דורש בדיקה',
    description: 'כאשר המסמך לא קריא מספיק או דורש העלאה/בדיקה חוזרת לפני שאפשר להסתמך עליו.',
    triggerType: 'document_analysis_completed',
    actionType: 'create_task',
    actionPayload: { taskKey: 'reupload_or_verify_document' },
    severity: 'high',
    isActive: true,
  },
  {
    id: 'rule_document_missing_date',
    key: 'document_missing_date',
    name: 'חסר תאריך מסמך',
    description: 'כאשר המסמך רלוונטי אך לא מופיע בו תאריך ברור שמאפשר להוכיח עדכניות.',
    triggerType: 'document_analysis_completed',
    actionType: 'create_task',
    actionPayload: { taskKey: 'add_document_date' },
    severity: 'medium',
    isActive: true,
  },
  {
    id: 'rule_document_missing_supporting_evidence',
    key: 'document_missing_supporting_evidence',
    name: 'חסר ביסוס במסמך',
    description: 'כאשר המסמך זוהה כרלוונטי אך חסרים בו ממצאים או ניסוח שמחזקים את ההתאמה לתקנות.',
    triggerType: 'document_analysis_completed',
    actionType: 'create_task',
    actionPayload: { taskKey: 'strengthen_document_evidence' },
    severity: 'high',
    isActive: true,
  },
  {
    id: 'rule_official_source_requirement',
    key: 'official_source_requirement',
    name: 'דרישה ממקור רשמי',
    description: 'כאשר מקור רשמי מצביע על חוסר או פעולה שיש להשלים בתיק.',
    triggerType: 'official_knowledge_suggested',
    actionType: 'create_task',
    actionPayload: { taskKey: 'complete_official_requirement' },
    severity: 'medium',
    isActive: true,
  },
  {
    id: 'rule_body_map_not_supported',
    key: 'body_map_not_supported',
    name: 'מפת גוף ללא מסמך תומך',
    description: 'כאשר יש סימפטום משמעותי במפת הגוף ללא מסמך תומך לאותו אזור.',
    triggerType: 'body_map_entry_added',
    actionType: 'create_task',
    actionPayload: { taskKey: 'upload_body_map_support' },
    severity: 'high',
    isActive: true,
  },
  {
    id: 'rule_committee_preparation_not_started',
    key: 'committee_preparation_not_started',
    name: 'הכנה לוועדה לא התחילה',
    description: 'כאשר התיק בשלב מתקדם אך ההכנה לוועדה לא החלה.',
    triggerType: 'case_stage_changed',
    actionType: 'create_task',
    actionPayload: { taskKey: 'start_committee_preparation' },
    severity: 'medium',
    isActive: true,
  },
  {
    id: 'rule_duplicated_task_detection',
    key: 'duplicated_task_detection',
    name: 'מיזוג משימות כפולות',
    description: 'כאשר כמה משימות מייצגות את אותו צורך מהותי.',
    triggerType: 'manual_recheck',
    actionType: 'close_task',
    actionPayload: { taskKey: 'merge_duplicates' },
    severity: 'medium',
    isActive: true,
  },
  {
    id: 'rule_uploaded_document_resolves_gap',
    key: 'uploaded_document_resolves_gap',
    name: 'מסמך חדש סוגר פער',
    description: 'כאשר מסמך חדש מספק את ההוכחה שחסרה ומשלים פער פתוח.',
    triggerType: 'document_uploaded',
    actionType: 'close_task',
    actionPayload: { taskKey: 'resolve_gap' },
    severity: 'medium',
    isActive: true,
  },
]

const DOMAIN_RULES = [
  {
    id: 'orthopedic',
    label: 'אורתופדי',
    authority: 'shared',
    description: 'ליקויים אורתופדיים עם דגש על טווחי תנועה, כאב, יציבות והשפעה תפקודית.',
    query: 'אורתופדיה הגבלה בטווחי תנועה',
    documentPatterns: ['אורתופד', 'אורטופד', 'ברך', 'כתף', 'גב', 'עמוד שדרה', 'טווח תנועה', 'rom', 'הגבלה'],
    symptomPatterns: ['כאב', 'הגבלה', 'קושי בהליכה', 'קושי בעמידה'],
    functionalPatterns: ['הליכה', 'עמידה', 'ישיבה', 'הרמה', 'כיפוף', 'תפקוד'],
    requiredDocuments: ['סיכום אורתופד עדכני', 'מדידת טווחי תנועה', 'תיאור השפעה תפקודית'],
    severityMapping: {
      low: 'כאב או הגבלה קלה ללא תיעוד אובייקטיבי מלא',
      medium: 'הגבלה מדודה או כאב עקבי עם השפעה חלקית על תפקוד',
      high: 'הגבלה משמעותית, טווחי תנועה מוגבלים ותיעוד תפקודי ברור',
    },
  },
  {
    id: 'neurological',
    label: 'נוירולוגי',
    authority: 'shared',
    description: 'ליקויים עצביים/נוירולוגיים עם דגש על כוח, תחושה, רפלקסים ופגיעה תפקודית.',
    query: 'פגיעה נוירולוגית עצבית',
    documentPatterns: ['נוירולוג', 'neurology', 'emg', 'תחושה', 'רפלקס', 'חולשה', 'נימול', 'עקצוץ', 'עצב'],
    symptomPatterns: ['נימול', 'חולשה', 'עקצוץ', 'תחושת שריפה', 'אובדן תחושה'],
    functionalPatterns: ['אחיזה', 'הליכה', 'שיווי משקל', 'נפילות'],
    requiredDocuments: ['בדיקה נוירולוגית עדכנית', 'EMG/בדיקת הולכה עצבית אם רלוונטי', 'תיעוד כוח/תחושה/רפלקסים'],
    severityMapping: {
      low: 'תלונות תחושתיות ללא בדיקה עצבית מלאה',
      medium: 'חולשה או נימול עם ממצאים חלקיים ותיעוד רפואי חלקי',
      high: 'חולשה/פגיעה עצבית עם בדיקה אובייקטיבית ותיאור חומרה או שורש עצב',
    },
  },
  {
    id: 'mental',
    label: 'נפשי',
    authority: 'shared',
    description: 'ליקויים נפשיים עם דגש על תדירות סימפטומים, חומרה והשפעה על תפקוד יומיומי.',
    query: 'הפרעות נפשיות תפקוד',
    documentPatterns: ['חרדה', 'דיכאון', 'ptsd', 'פסיכיאטר', 'פסיכולוג', 'טראומה'],
    symptomPatterns: ['שינה', 'פלאשבק', 'הימנעות', 'מצב רוח', 'חרדה'],
    functionalPatterns: ['עבודה', 'משפחה', 'חברתי', 'תפקוד'],
    requiredDocuments: ['סיכום פסיכיאטרי/פסיכולוגי עדכני', 'תיאור תדירות סימפטומים', 'תיאור השפעה תפקודית בעבודה/משפחה'],
    severityMapping: {
      low: 'תיאור רגשי כללי ללא תיעוד חומרה ותפקוד',
      medium: 'סימפטומים עקביים עם תיאור חלקי של תפקוד',
      high: 'תיעוד נפשי עדכני עם חומרה, תדירות ופגיעה תפקודית ברורה',
    },
  },
]

function nowIso() {
  return new Date().toISOString()
}

function toArray(value) {
  return Array.isArray(value) ? value : []
}

function normalizeString(value) {
  return String(value ?? '').trim()
}

function uniqStrings(items) {
  return [...new Set(toArray(items).map((item) => normalizeString(item)).filter(Boolean))]
}

function normalizeClaimTrack(value) {
  const normalized = normalizeString(value).toLowerCase()
  if (normalized === 'idf' || normalized === 'mod' || normalized === 'shikum') return 'idf'
  if (normalized === 'btl' || normalized === 'nii') return 'btl'
  if (normalized === 'both') return 'both'
  return 'not_started'
}

function regulationAuthorityForTrack(track = 'not_started', fallback = 'shared') {
  const normalizedTrack = normalizeClaimTrack(track)
  if (normalizedTrack === 'idf') return 'idf'
  if (normalizedTrack === 'btl') return 'btl'
  if (fallback === 'idf' || fallback === 'btl') return fallback
  return 'shared'
}

function relatedEvidenceText(documents = [], entries = []) {
  return normalizeString(
    [
      ...documents.map((doc) => relatedTextForDocument(doc)),
      ...entries.map((entry) => relatedTextForBodyEntry(entry)),
    ].join(' '),
  )
}

function inferSeverityBucket(documents = [], entries = [], evidenceStrength = 'weak') {
  const severities = entries.map((entry) => Number(entry?.severity) || 0).filter((value) => value > 0)
  const maxSeverity = severities.length > 0 ? Math.max(...severities) : 0
  if (maxSeverity >= 8 || evidenceStrength === 'strong') return 'high'
  if (maxSeverity >= 5 || evidenceStrength === 'medium') return 'medium'
  return 'low'
}

function deriveMissingRequiredDocuments(rule, documents = [], entries = []) {
  const evidenceText = relatedEvidenceText(documents, entries)
  const missing = []

  for (const label of toArray(rule.requiredDocuments)) {
    const normalizedLabel = normalizeString(label)
    if (!normalizedLabel) continue
    if (normalizedLabel.includes('אורתופד') && !/אורתופד|אורטופד/.test(evidenceText)) missing.push(normalizedLabel)
    else if (normalizedLabel.includes('טווחי תנועה') && !/טווח|תנועה|rom|מעלות|הגבלה/.test(evidenceText)) missing.push(normalizedLabel)
    else if (normalizedLabel.includes('תפקוד') && !/תפקוד|הליכה|עמידה|ישיבה|הרמה|אחיזה|עבודה|משפחה|חברתי/.test(evidenceText)) missing.push(normalizedLabel)
    else if (normalizedLabel.includes('נוירולוגית') && !/נוירולוג|כוח|תחושה|רפלקס/.test(evidenceText)) missing.push(normalizedLabel)
    else if ((normalizedLabel.includes('EMG') || normalizedLabel.includes('הולכה')) && !/emg|הולכה|עצב|שורש/.test(evidenceText)) missing.push(normalizedLabel)
    else if ((normalizedLabel.includes('פסיכיאטרי') || normalizedLabel.includes('פסיכולוגי')) && !/פסיכיאטר|פסיכולוג|חרדה|דיכאון|ptsd|טראומה/.test(evidenceText)) missing.push(normalizedLabel)
    else if (normalizedLabel.includes('תדירות סימפטומים') && !/תדירות|משך|עוצמה|פלאשבק|שינה|הימנעות/.test(evidenceText)) missing.push(normalizedLabel)
  }

  return uniqStrings(missing)
}

function documentDisplayTitle(doc = {}) {
  return (
    normalizeString(doc.title) ||
    normalizeString(doc.fileName) ||
    normalizeString(doc.file?.originalName) ||
    'מסמך רפואי'
  )
}

function documentMissingEvidence(doc = {}) {
  const structured = doc?.structuredData && typeof doc.structuredData === 'object' ? doc.structuredData : {}
  return uniqStrings([
    ...toArray(doc.missingEvidence),
    ...toArray(structured.missingEvidence),
  ])
}

function documentRequiresReview(doc = {}) {
  const processingStatus = normalizeString(doc.processingStatus).toLowerCase()
  const ocrStatus = normalizeString(doc.ocrStatus).toLowerCase()
  const scanMethod = normalizeString(doc.scanMethod).toLowerCase()
  const extractedText = normalizeString(doc.documentText || doc.extractedText)
  const scanTextLength = Number(doc.scanTextLength || extractedText.length || 0)

  if (processingStatus.includes('requires_review') || processingStatus.includes('review')) return true
  if (ocrStatus === 'failed') return true
  if (scanMethod.includes('failed') || scanMethod.includes('empty')) return true
  return scanTextLength > 0 && scanTextLength < DOCUMENT_REVIEW_MIN_TEXT_LENGTH
}

function documentHasKnownDate(doc = {}) {
  return Boolean(parseDate(doc.documentDate))
}

function regulationMatchLevel(evidenceStrength = 'weak', missingRequiredDocuments = []) {
  if (evidenceStrength === 'strong' && toArray(missingRequiredDocuments).length === 0) return 'exact'
  if (evidenceStrength === 'medium' || toArray(missingRequiredDocuments).length > 0) return 'partial'
  return 'possible'
}

function normalizeTextForCompare(value) {
  return normalizeString(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function includesAny(text, patterns = []) {
  const haystack = normalizeTextForCompare(text)
  return toArray(patterns).some((pattern) => haystack.includes(normalizeTextForCompare(pattern)))
}

function parseDate(value) {
  const ts = Date.parse(normalizeString(value))
  return Number.isFinite(ts) ? ts : null
}

function daysAgo(days) {
  return Date.now() - days * 24 * 60 * 60 * 1000
}

function isRecentDate(value, maxAgeDays = RECENT_DOCUMENT_WINDOW_DAYS) {
  const ts = parseDate(value)
  if (!ts) return false
  return ts >= daysAgo(maxAgeDays)
}

function mapTrackType(value) {
  const normalized = normalizeString(value).toLowerCase()
  if (normalized === 'idf') return 'SHIKUM'
  if (normalized === 'btl') return 'BTL'
  if (normalized === 'both') return 'BOTH'
  return 'UNSET'
}

function normalizeTaskStatus(value) {
  const normalized = normalizeString(value).toLowerCase()
  if (['completed', 'done', 'הושלמה'].includes(normalized)) return 'completed'
  if (['in_progress', 'בתהליך'].includes(normalized)) return 'in_progress'
  if (['not_relevant', 'irrelevant', 'לא רלוונטית'].includes(normalized)) return 'not_relevant'
  if (['waiting_for_data', 'waiting', 'ממתינה לנתון נוסף'].includes(normalized)) return 'waiting_for_data'
  return 'open'
}

function taskStatusLabel(status) {
  if (status === 'completed') return 'הושלמה'
  if (status === 'in_progress') return 'בתהליך'
  if (status === 'not_relevant') return 'לא רלוונטית'
  if (status === 'waiting_for_data') return 'ממתינה לנתון נוסף'
  return 'פתוחה'
}

function normalizePriority(value) {
  const normalized = normalizeString(value).toLowerCase()
  if (['high', 'critical', 'גבוהה'].includes(normalized)) return 'high'
  if (['low', 'נמוכה'].includes(normalized)) return 'low'
  return 'medium'
}

function priorityLabel(priority) {
  if (priority === 'high') return 'גבוהה'
  if (priority === 'low') return 'נמוכה'
  return 'בינונית'
}

function isTaskResolved(task) {
  const status = normalizeTaskStatus(task?.status)
  return status === 'completed' || status === 'not_relevant'
}

function hasRealTaskSource(task = {}) {
  return Boolean(
    normalizeString(task?.sourceReferenceId) ||
      normalizeString(task?.relatedDocumentId) ||
      normalizeString(task?.relatedRegulationId) ||
      normalizeString(task?.relatedBodyMapEntryId) ||
      toArray(task?.sourceReferenceIds).some((value) => normalizeString(value)),
  )
}

export function isRuleBackedTaskForUi(task = {}) {
  return Boolean(normalizeString(task?.createdByRuleId) && hasRealTaskSource(task))
}

export function normalizeTaskRecord(task = {}) {
  const status = normalizeTaskStatus(task.status)
  const priority = normalizePriority(task.priority)
  const shortDescription =
    normalizeString(task.shortDescription) ||
    normalizeString(task.description) ||
    normalizeString(task.fullReason)
  const fullReason =
    normalizeString(task.fullReason) ||
    normalizeString(task.description) ||
    shortDescription
  const sourceType = normalizeString(task.sourceType) || inferSourceTypeFromLegacyTask(task)
  const taskType = normalizeString(task.taskType) || inferTaskTypeFromSource(sourceType, task)
  const canonicalTitle = normalizeString(task.title) || 'משימה'
  const createdByRuleId = normalizeString(task.createdByRuleId || task.ruleId)
  const relatedBodyMapEntryId = normalizeString(task.relatedBodyMapEntryId || task.relatedBodyJournalId)
  const relatedDocumentId = normalizeString(task.relatedDocumentId)
  const relatedRegulationId = normalizeString(task.relatedRegulationId)
  const sourceReferenceId =
    normalizeString(task.sourceReferenceId) ||
    normalizeString(task.gapId) ||
    normalizeString(relatedDocumentId || relatedRegulationId || relatedBodyMapEntryId)
  const sourceRefs = uniqStrings(task.sourceReferenceIds || [
    sourceReferenceId,
    relatedDocumentId,
    relatedRegulationId,
    relatedBodyMapEntryId,
  ])
  const canonicalKey =
    normalizeString(task.canonicalKey) ||
    [
      createdByRuleId || 'manual',
      normalizeTextForCompare(canonicalTitle),
      normalizeTextForCompare(sourceType),
      normalizeTextForCompare(sourceRefs.join('|')),
    ]
      .filter(Boolean)
      .join('::')

  return {
    id: normalizeString(task.id) || randomUUID(),
    caseId: normalizeString(task.caseId) || 'default-case',
    title: canonicalTitle,
    shortDescription,
    fullReason,
    whatToDo:
      normalizeString(task.whatToDo) ||
      normalizeString(task.recommendedAction) ||
      shortDescription ||
      'בדוק מה חסר בתיק ובצע את הפעולה המוצעת.',
    sourceType,
    sourceReferenceId,
    sourceReferenceIds: sourceRefs,
    relatedDocumentId,
    relatedRegulationId,
    relatedBodyMapEntryId,
    priority,
    priorityLabel: priorityLabel(priority),
    status,
    statusLabel: taskStatusLabel(status),
    dueDate: normalizeString(task.dueDate),
    createdAt: normalizeString(task.createdAt) || nowIso(),
    updatedAt: normalizeString(task.updatedAt) || nowIso(),
    createdByRuleId,
    autoClosable: task.autoClosable !== false,
    resolutionConditionSummary:
      normalizeString(task.resolutionConditionSummary) ||
      'המשימה תיסגר אוטומטית כאשר הפער הרלוונטי יושלם.',
    closureReason: normalizeString(task.closureReason),
    mergedIntoTaskId: normalizeString(task.mergedIntoTaskId),
    canonicalKey,
    sourceTransparency:
      normalizeString(task.sourceTransparency) ||
      describeSourceType(sourceType),
    relatedEvidenceLabel:
      normalizeString(task.relatedEvidenceLabel) ||
      normalizeString(task.sourceCategory) ||
      normalizeString(task.relatedBodyPart),
    legacy: {
      description: shortDescription,
      taskType,
      origin: normalizeString(task.origin) || (createdByRuleId ? 'rule_engine' : 'manual'),
      relatedBodyPart: normalizeString(task.relatedBodyPart),
      regulationHint: normalizeString(task.regulationHint),
      sourceCategory: normalizeString(task.sourceCategory) || sourceType,
      notes: normalizeString(task.notes),
      linkedEventId: normalizeString(task.linkedEventId),
    },
    history: toArray(task.history),
  }
}

function inferSourceTypeFromLegacyTask(task = {}) {
  const taskType = normalizeString(task.taskType)
  if (taskType === 'regulation_support') return 'regulation_match'
  if (taskType === 'symptom_followup') return 'body_map_entry'
  if (taskType === 'official_requirement') return 'missing_evidence_rule'
  if (normalizeString(task.relatedBodyPart)) return 'body_map_entry'
  return normalizeString(task.sourceCategory) || 'manual_action'
}

function inferTaskTypeFromSource(sourceType, task = {}) {
  if (sourceType === 'regulation_match') return 'regulation_support'
  if (sourceType === 'body_map_entry') return 'symptom_followup'
  if (sourceType === 'case_stage_rule') return 'committee_prep'
  if (normalizeString(task.legacy?.taskType)) return normalizeString(task.legacy.taskType)
  return normalizeString(task.taskType) || 'case_gap'
}

function describeSourceType(sourceType) {
  if (sourceType === 'uploaded_document') return 'מקור: מסמך שהועלה'
  if (sourceType === 'regulation_match') return 'מקור: התאמה לתקנה ממאגר פנימי'
  if (sourceType === 'body_map_entry') return 'מקור: דיווח במפת גוף'
  if (sourceType === 'missing_evidence_rule') return 'מקור: כלל זיהוי פערים פנימי'
  if (sourceType === 'case_stage_rule') return 'מקור: שלב תיק והכנה לוועדה'
  if (sourceType === 'manual_action') return 'מקור: פעולה יזומה במערכת'
  return 'מקור: ניתוח פנימי בלבד'
}

function relatedTextForDocument(doc = {}) {
  const structured = doc?.structuredData && typeof doc.structuredData === 'object' ? doc.structuredData : {}
  return [
    doc.title,
    doc.category,
    doc.specialty,
    doc.summaryText,
    doc.findings,
    doc.documentText,
    doc.providerName,
    doc.doctorName,
    doc.laterality,
    doc.severityLabel,
    ...(toArray(doc.medicalDomains) || []),
    ...(toArray(doc.diagnoses) || []),
    ...(toArray(doc.symptoms) || []),
    ...(toArray(doc.objectiveFindings) || []),
    ...(toArray(doc.functionalImpact) || []),
    ...(toArray(doc.doctorPrepPrompts) || []),
    ...(toArray(structured.bodyAreas) || []),
    ...(toArray(structured.documentInsights) || []),
    ...(toArray(doc.tags) || []),
  ]
    .filter(Boolean)
    .join(' ')
}

function relatedTextForBodyEntry(entry = {}) {
  return [
    entry.bodyPart,
    entry.symptomType,
    entry.note,
    entry.affectsFunction,
    ...(toArray(entry.neuroSymptoms) || []),
    ...(toArray(entry.functionalLimits) || []),
  ]
    .filter(Boolean)
    .join(' ')
}

function buildDocumentAnalyses(documents = []) {
  return documents.map((doc) => {
    const text = relatedTextForDocument(doc)
    const structured = doc?.structuredData && typeof doc.structuredData === 'object' ? doc.structuredData : {}
    const domains = DOMAIN_RULES.filter(
      (rule) =>
        includesAny(text, rule.documentPatterns) ||
        includesAny(text, rule.functionalPatterns),
    ).map((rule) => rule.id)
    const hasFunctionalDescription =
      DOMAIN_RULES.some((rule) => includesAny(text, rule.functionalPatterns)) ||
      toArray(doc.functionalImpact).length > 0 ||
      toArray(structured.functionalImpact).length > 0
    return {
      id: normalizeString(doc.analysisId) || `analysis-${doc.id || randomUUID()}`,
      documentId: normalizeString(doc.id),
      domains: uniqStrings([...domains, ...toArray(doc.medicalDomains), ...toArray(structured.medicalDomains)]),
      hasFunctionalDescription,
      evidenceText: text.slice(0, 1200),
      bodyAreas: uniqStrings([...toArray(doc.bodyAreas), ...toArray(structured.bodyAreas)]),
      diagnoses: uniqStrings([...toArray(doc.diagnoses), ...toArray(structured.diagnoses)]).slice(0, 6),
      objectiveFindings: uniqStrings([
        ...toArray(doc.objectiveFindings),
        ...toArray(structured.objectiveFindings),
      ]).slice(0, 6),
      providerName: normalizeString(doc.providerName || structured.providerName),
      doctorName: normalizeString(doc.doctorName || structured.doctorName),
      laterality: normalizeString(doc.laterality || structured.laterality),
      analyzedAt: normalizeString(doc.updatedAt || doc.createdAt) || nowIso(),
      sourceType: 'internal_analysis',
    }
  })
}

async function getRegulationReference(query) {
  if (!query) return null
  try {
    const result = await searchLocalRegulation(query, { limit: 1 })
    const first = result?.results?.[0] || null
    if (!first) return null
    return {
      regulationId: normalizeString(first.id),
      title: normalizeString(first.title) || query,
      snippet: normalizeString(first.snippet),
      sourceTitle: normalizeString(result?.sourceTitle) || 'מאגר תקנות פנימי',
    }
  } catch {
    return null
  }
}

function matchDocumentsToDomain(documents, domainRule) {
  return documents.filter((doc) => includesAny(relatedTextForDocument(doc), domainRule.documentPatterns))
}

function matchBodyEntriesToDomain(entries, domainRule) {
  return entries.filter((entry) => {
    const text = relatedTextForBodyEntry(entry)
    return includesAny(text, domainRule.symptomPatterns) || includesAny(text, domainRule.functionalPatterns)
  })
}

function hasFunctionalDescription(documents, entries) {
  return (
    documents.some((doc) => DOMAIN_RULES.some((rule) => includesAny(relatedTextForDocument(doc), rule.functionalPatterns))) ||
    entries.some((entry) => normalizeString(entry.affectsFunction) || toArray(entry.functionalLimits).length > 0)
  )
}

async function computeRegulationMatches(db) {
  const matches = []
  const claimTrack = normalizeClaimTrack(db?.caseProfile?.claimTrack || db?.caseProfile?.trackType)
  for (const rule of DOMAIN_RULES) {
    const documents = matchDocumentsToDomain(db.documents, rule)
    const bodyEntries = matchBodyEntriesToDomain(db.bodyJournal, rule)
    if (documents.length === 0 && bodyEntries.length === 0) continue

    const recentDocs = documents.filter((doc) => isRecentDate(doc.documentDate || doc.updatedAt || doc.createdAt))
    const functional = hasFunctionalDescription(documents, bodyEntries)
    const evidenceStrength =
      recentDocs.length > 0 && functional ? 'strong' : recentDocs.length > 0 || functional ? 'medium' : 'weak'
    const confidence = evidenceStrength === 'strong' ? 0.87 : evidenceStrength === 'medium' ? 0.66 : 0.42
    const regulationRef = await getRegulationReference(rule.query)
    const missingRequiredDocuments = deriveMissingRequiredDocuments(rule, documents, bodyEntries)
    const matchLevel = regulationMatchLevel(evidenceStrength, missingRequiredDocuments)
    const severityLevel = inferSeverityBucket(documents, bodyEntries, evidenceStrength)
    const authority = regulationAuthorityForTrack(claimTrack, rule.authority)
    const officialSourceUrl = '/api/regulations/local/html'
    const nextAction =
      missingRequiredDocuments[0]
        ? `השלם/י ${missingRequiredDocuments[0]} כדי לחזק את ההתאמה.`
        : evidenceStrength === 'weak'
          ? 'הוסף/י מסמך רפואי תומך או ניסוח מדויק יותר לחיזוק ההתאמה.'
          : 'אפשר לעבור למשימות או להכנה לוועדה עם התאמה זו.'
    const missingItems = uniqStrings([
      ...missingRequiredDocuments,
      ...(!functional ? ['תיאור השפעה תפקודית ברור'] : []),
      ...(recentDocs.length === 0 ? ['מסמך רפואי עדכני'] : []),
    ])

    matches.push({
      id: `regmatch-${rule.id}`,
      domainId: rule.id,
      domainLabel: rule.label,
      authority,
      description: rule.description,
      regulationId: normalizeString(regulationRef?.regulationId),
      regulationTitle: normalizeString(regulationRef?.title) || rule.query,
      regulationSnippet: normalizeString(regulationRef?.snippet),
      sourceTitle: normalizeString(regulationRef?.sourceTitle) || 'מאגר תקנות פנימי',
      sourceUrl: officialSourceUrl,
      evidenceStrength,
      matchLevel,
      confidence,
      requiredDocuments: uniqStrings(rule.requiredDocuments),
      missingRequiredDocuments,
      missingItems,
      severityLevel,
      severityMapping: rule.severityMapping || {},
      nextAction,
      relatedDocumentIds: documents.map((doc) => doc.id).filter(Boolean),
      relatedBodyMapEntryIds: bodyEntries.map((entry) => entry.id).filter(Boolean),
      updatedAt: nowIso(),
      sourceTransparency: 'מקור: מאגר תקנות פנימי + ניתוח מסמכים',
    })
  }
  return matches
}

function inferCurrentStage(db) {
  return (
    normalizeString(db.onboarding?.processStage) ||
    (normalizeString(db.caseProfile?.hearingDate) ? 'before_first_committee' : 'collecting_materials') ||
    'collecting_materials'
  )
}

function buildGapBase({
  key,
  title,
  severity = 'medium',
  why,
  action,
  sourceType,
  sourceReferenceIds = [],
  relatedDocumentId = '',
  relatedRegulationId = '',
  relatedBodyMapEntryId = '',
  createdByRuleId,
}) {
  return {
    id: `gap-${key}-${normalizeTextForCompare(sourceReferenceIds.join('-') || relatedDocumentId || relatedBodyMapEntryId || relatedRegulationId || 'general')}`,
    key,
    title,
    severity,
    whyItMatters: why,
    suggestedAction: action,
    sourceType,
    sourceReferenceIds: uniqStrings(sourceReferenceIds),
    relatedDocumentId: normalizeString(relatedDocumentId),
    relatedRegulationId: normalizeString(relatedRegulationId),
    relatedBodyMapEntryId: normalizeString(relatedBodyMapEntryId),
    createdByRuleId,
    updatedAt: nowIso(),
  }
}

function documentSupportsBodyEntry(doc, entry) {
  const bodyPart = normalizeString(entry?.bodyPart)
  if (!bodyPart) return false
  return includesAny(relatedTextForDocument(doc), [bodyPart])
}

async function computeGaps(db) {
  const stage = inferCurrentStage(db)
  const gaps = []
  const documents = toArray(db.documents)
  const bodyEntries = toArray(db.bodyJournal)
  const regulationMatches = toArray(db.regulationMatches)
  const activeBodyEntries = bodyEntries.filter((entry) => Number(entry.severity || 0) >= 4)
  const hasRecentDocuments = documents.some((doc) => isRecentDate(doc.documentDate || doc.updatedAt || doc.createdAt))

  if (activeBodyEntries.length > 0 && !hasRecentDocuments) {
    gaps.push(
      buildGapBase({
        key: 'missing_updated_medical_document',
        title: 'חסר מסמך רפואי עדכני',
        severity: 'high',
        why: 'זוהה אזור פגיעה פעיל אך לא נמצא מסמך רפואי עדכני שתומך במצב הנוכחי.',
        action: 'העלה מסמך רפואי עדכני או סיכום ביקור אחרון שמתייחס לפגיעה הפעילה.',
        sourceType: 'missing_evidence_rule',
        sourceReferenceIds: activeBodyEntries.map((entry) => entry.id),
        createdByRuleId: 'rule_missing_updated_medical_document',
      }),
    )
  }

  const neuroSignals = bodyEntries.filter((entry) =>
    includesAny(relatedTextForBodyEntry(entry), DOMAIN_RULES.find((rule) => rule.id === 'neurological')?.symptomPatterns),
  )
  const neuroDocs = documents.filter((doc) =>
    includesAny(relatedTextForDocument(doc), DOMAIN_RULES.find((rule) => rule.id === 'neurological')?.documentPatterns),
  )
  if (neuroSignals.length > 0 && neuroDocs.length === 0) {
    gaps.push(
      buildGapBase({
        key: 'missing_neurological_evidence',
        title: 'חסר תיעוד נוירולוגי',
        severity: 'high',
        why: 'זוהו סימנים נוירולוגיים אך לא נמצא מסמך נוירולוגי הכולל כוח, תחושה ורפלקסים.',
        action: 'העלה בדיקה נוירולוגית או סיכום רופא עם כוח/תחושה/רפלקסים ודרגת חומרה.',
        sourceType: 'body_map_entry',
        sourceReferenceIds: neuroSignals.map((entry) => entry.id),
        relatedBodyMapEntryId: neuroSignals[0]?.id || '',
        createdByRuleId: 'rule_missing_neurological_evidence',
      }),
    )
  }

  if ((documents.length > 0 || bodyEntries.length > 0) && !hasFunctionalDescription(documents, bodyEntries)) {
    gaps.push(
      buildGapBase({
        key: 'missing_functional_description',
        title: 'חסר תיאור השפעה תפקודית',
        severity: 'medium',
        why: 'יש ממצאים רפואיים אך חסר תיאור ברור של השפעה על הליכה, עמידה, ישיבה, אחיזה או עבודה.',
        action: 'בקש מהרופא לנסח במסמך כיצד הפגיעה משפיעה על תפקוד יומיומי ועבודה.',
        sourceType: 'missing_evidence_rule',
        sourceReferenceIds: documents.slice(0, 3).map((doc) => doc.id),
        relatedDocumentId: documents[0]?.id || '',
        createdByRuleId: 'rule_missing_functional_description',
      }),
    )
  }

  for (const doc of documents) {
    const title = documentDisplayTitle(doc)
    const relatedRegulationMatch = regulationMatches.find((match) => toArray(match.relatedDocumentIds).includes(doc.id))
    const missingEvidence = documentMissingEvidence(doc)

    if (documentRequiresReview(doc)) {
      gaps.push(
        buildGapBase({
          key: 'document_requires_review',
          title: `המסמך "${title}" דורש בדיקה`,
          severity: 'high',
          why: 'המערכת זיהתה שהמסמך לא קריא מספיק או שאין בו מספיק טקסט אמין כדי להסתמך עליו בבניית התיק.',
          action: 'העלה/י סריקה חדה וברורה יותר או בדוק/י שהמסמך כולל את כל העמודים והטקסט קריא.',
          sourceType: 'uploaded_document',
          sourceReferenceIds: [doc.id],
          relatedDocumentId: doc.id,
          relatedRegulationId: relatedRegulationMatch?.regulationId || '',
          createdByRuleId: 'rule_document_requires_review',
        }),
      )
    }

    if (!documentHasKnownDate(doc)) {
      gaps.push(
        buildGapBase({
          key: 'document_missing_date',
          title: `חסר תאריך ברור במסמך "${title}"`,
          severity: 'medium',
          why: 'ללא תאריך מלא קשה להוכיח רצף טיפולי ועדכניות רפואית, במיוחד לפני ועדה או ביקור רופא.',
          action: 'נסה/י להעלות עותק שבו מופיע תאריך מלא או בקש/י מהרופא/המוסד מסמך עם תאריך בדיקה ברור.',
          sourceType: 'uploaded_document',
          sourceReferenceIds: [doc.id],
          relatedDocumentId: doc.id,
          relatedRegulationId: relatedRegulationMatch?.regulationId || '',
          createdByRuleId: 'rule_document_missing_date',
        }),
      )
    }

    if (missingEvidence.length > 0) {
      gaps.push(
        buildGapBase({
          key: 'document_missing_supporting_evidence',
          title: `חסר חיזוק למסמך "${title}"`,
          severity: missingEvidence.length >= 2 ? 'high' : 'medium',
          why: 'המסמך זוהה כרלוונטי, אך חסרים בו פרטים רפואיים או תפקודיים שיכולים לחזק את ההתאמה לתקנות.',
          action: `בביקור הבא בקש/י שיופיעו במפורש: ${missingEvidence.slice(0, 2).join(' / ')}.`,
          sourceType: 'uploaded_document',
          sourceReferenceIds: [doc.id],
          relatedDocumentId: doc.id,
          relatedRegulationId: relatedRegulationMatch?.regulationId || '',
          createdByRuleId: 'rule_document_missing_supporting_evidence',
        }),
      )
    }
  }

  for (const entry of activeBodyEntries.filter((item) => Number(item.severity || 0) >= 6)) {
    const supported = documents.some((doc) => documentSupportsBodyEntry(doc, entry))
    if (supported) continue
    gaps.push(
      buildGapBase({
        key: 'body_map_not_supported',
        title: `חסר מסמך תומך לאזור ${entry.bodyPart}`,
        severity: Number(entry.severity || 0) >= 8 ? 'high' : 'medium',
        why: `דווח סימפטום בעוצמה ${entry.severity}/10 באזור ${entry.bodyPart}, אך לא נמצא מסמך רפואי שמשויך לאזור זה.`,
        action: 'העלה מסמך תומך לאזור שסומן במפת הגוף או בקש תיעוד רפואי ממוקד לאותו איבר.',
        sourceType: 'body_map_entry',
        sourceReferenceIds: [entry.id],
        relatedBodyMapEntryId: entry.id,
        createdByRuleId: 'rule_body_map_not_supported',
      }),
    )
  }

  for (const match of regulationMatches.filter((item) => item.evidenceStrength === 'weak')) {
    gaps.push(
      buildGapBase({
        key: 'weak_regulation_match',
        title: `חיזוק התאמה לתקנה: ${match.regulationTitle || match.domainLabel}`,
        severity: 'high',
        why: 'נמצאה התאמה ראשונית לתקנה אך חוזק הראיות חלש ולכן הסיכוי לשכנע ועדה נמוך יותר.',
        action: 'העלה מסמך תומך נוסף או בקש ניסוח רפואי מדויק יותר שמתייחס לממצאים, חומרה ותפקוד.',
        sourceType: 'regulation_match',
        sourceReferenceIds: [match.id],
        relatedRegulationId: match.regulationId,
        createdByRuleId: 'rule_weak_regulation_match',
      }),
    )
  }

  const advancedStage = ['before_first_committee', 'after_first_committee', 'after_appeal'].includes(stage)
  const practiceSessions = toArray(db.committeePrep?.practiceSessions)
  const checkedChecklistCount = toArray(db.committeePrep?.checklist).filter((item) => Boolean(item?.checked)).length
  if (advancedStage && practiceSessions.length === 0 && checkedChecklistCount <= 1) {
    gaps.push(
      buildGapBase({
        key: 'committee_preparation_not_started',
        title: 'הכנה לוועדה לא התחילה',
        severity: 'medium',
        why: 'התיק כבר בשלב מתקדם, אך לא זוהתה התחלה ממשית של הכנה לוועדה.',
        action: 'התחל הכנה לוועדה: תרגל שאלות, עבור על צ׳קליסט והכן נקודות מפתח.',
        sourceType: 'case_stage_rule',
        sourceReferenceIds: [stage],
        createdByRuleId: 'rule_committee_preparation_not_started',
      }),
    )
  }

  const deduped = new Map()
  for (const gap of gaps) {
    const key = `${gap.key}::${normalizeTextForCompare(gap.sourceReferenceIds.join('|'))}::${gap.relatedRegulationId}::${gap.relatedBodyMapEntryId}`
    if (!deduped.has(key)) deduped.set(key, gap)
  }
  return [...deduped.values()]
}

function buildDesiredTaskFromGap(gap) {
  const priority = normalizePriority(gap.severity)
  const title = gap.title
  const sourceReferenceId = gap.sourceReferenceIds?.[0] || ''
  return normalizeTaskRecord({
    title,
    shortDescription: gap.suggestedAction,
    fullReason: gap.whyItMatters,
    whatToDo: gap.suggestedAction,
    sourceType: gap.sourceType,
    sourceReferenceId,
    sourceReferenceIds: gap.sourceReferenceIds,
    relatedDocumentId: gap.relatedDocumentId,
    relatedRegulationId: gap.relatedRegulationId,
    relatedBodyMapEntryId: gap.relatedBodyMapEntryId,
    priority,
    status: gap.severity === 'medium' ? 'waiting_for_data' : 'open',
    createdByRuleId: gap.createdByRuleId,
    autoClosable: true,
    resolutionConditionSummary: 'המשימה תיסגר כאשר המסמך/הראיה החסרה תתווסף או כאשר תנאי הכלל יחדל מלהתקיים.',
    relatedEvidenceLabel: describeSourceType(gap.sourceType),
    sourceCategory: gap.sourceType,
  })
}

function buildManualTaskFromLegacy(task) {
  const normalized = normalizeTaskRecord(task)
  return {
    ...normalized,
    sourceType: normalized.sourceType === 'manual_action' ? 'manual_action' : normalized.sourceType,
    sourceTransparency:
      normalized.sourceType === 'manual_action'
        ? 'מקור: פעולה יזומה במערכת, מבוססת על נתוני התיק הקיימים'
        : normalized.sourceTransparency,
  }
}

function appendUniqueActivity(db, entry) {
  const normalized = {
    id: normalizeString(entry.id) || randomUUID(),
    type: normalizeString(entry.type) || 'system',
    title: normalizeString(entry.title) || 'עודכן מצב התיק',
    description: normalizeString(entry.description),
    relatedTaskId: normalizeString(entry.relatedTaskId),
    relatedDocumentId: normalizeString(entry.relatedDocumentId),
    relatedRegulationId: normalizeString(entry.relatedRegulationId),
    relatedBodyMapEntryId: normalizeString(entry.relatedBodyMapEntryId),
    sourceTransparency: normalizeString(entry.sourceTransparency) || 'מבוסס על ניתוח פנימי בלבד',
    createdAt: normalizeString(entry.createdAt) || nowIso(),
  }
  const signature = `${normalized.type}::${normalized.title}::${normalized.relatedTaskId}::${normalized.relatedDocumentId}::${normalized.relatedRegulationId}::${normalized.relatedBodyMapEntryId}`
  const exists = toArray(db.activityLog).some((item) => {
    const itemSig = `${normalizeString(item.type)}::${normalizeString(item.title)}::${normalizeString(item.relatedTaskId)}::${normalizeString(item.relatedDocumentId)}::${normalizeString(item.relatedRegulationId)}::${normalizeString(item.relatedBodyMapEntryId)}`
    return itemSig === signature
  })
  if (!exists) {
    db.activityLog = [normalized, ...toArray(db.activityLog)].slice(0, ACTIVITY_LIMIT)
  }
}

function appendExecutionLog(db, entry) {
  const normalized = {
    id: normalizeString(entry.id) || randomUUID(),
    caseId: 'default-case',
    taskId: normalizeString(entry.taskId),
    ruleId: normalizeString(entry.ruleId),
    actionType: normalizeString(entry.actionType) || 'create_task',
    summary: normalizeString(entry.summary),
    createdAt: normalizeString(entry.createdAt) || nowIso(),
  }
  db.taskExecutionLogs = [normalized, ...toArray(db.taskExecutionLogs)].slice(0, EXECUTION_LOG_LIMIT)
}

function mergeDuplicateTasks(db) {
  const tasks = toArray(db.tasks).map((task) => normalizeTaskRecord(task))
  const byCanonicalKey = new Map()

  for (const task of tasks) {
    if (task.mergedIntoTaskId) continue
    const existing = byCanonicalKey.get(task.canonicalKey)
    if (!existing) {
      byCanonicalKey.set(task.canonicalKey, task)
      continue
    }

    const winner = existing.updatedAt >= task.updatedAt ? existing : task
    const loser = winner.id === existing.id ? task : existing
    winner.sourceReferenceIds = uniqStrings([...winner.sourceReferenceIds, ...loser.sourceReferenceIds])
    winner.history = [
      ...toArray(winner.history),
      {
        at: nowIso(),
        type: 'merged_duplicate',
        summary: `מוזגה משימה כפולה: ${loser.title}`,
      },
    ]
    loser.mergedIntoTaskId = winner.id
    loser.status = 'not_relevant'
    loser.statusLabel = taskStatusLabel('not_relevant')
    loser.closureReason = 'מוזגה למשימה קנונית'
    loser.updatedAt = nowIso()
    byCanonicalKey.set(task.canonicalKey, winner)
    appendExecutionLog(db, {
      taskId: winner.id,
      ruleId: 'rule_duplicated_task_detection',
      actionType: 'close_task',
      summary: `מוזגה משימה כפולה "${loser.title}" אל "${winner.title}".`,
    })
  }

  db.tasks = tasks
}

export async function recomputeCaseArtifacts(db, { triggerType = 'manual_recheck' } = {}) {
  db.taskRules = TASK_RULES.map((rule) => ({
    ...rule,
    createdAt: rule.createdAt || '',
    updatedAt: nowIso(),
  }))
  db.documents = toArray(db.documents)
  db.bodyJournal = toArray(db.bodyJournal)
  db.tasks = toArray(db.tasks).map((task) =>
    normalizeString(task.createdByRuleId) ? normalizeTaskRecord(task) : buildManualTaskFromLegacy(task),
  )
  db.activityLog = toArray(db.activityLog)
  db.taskExecutionLogs = toArray(db.taskExecutionLogs)
  db.caseStateSnapshots = toArray(db.caseStateSnapshots)

  db.documentAnalyses = buildDocumentAnalyses(db.documents)
  db.regulationMatches = await computeRegulationMatches(db)
  db.gaps = await computeGaps(db)

  for (const match of db.regulationMatches.slice(0, 12)) {
    appendUniqueActivity(db, {
      type: 'regulation_match_found',
      title: 'נמצאה התאמה לתקנה',
      description: match.regulationTitle || match.domainLabel,
      relatedRegulationId: match.regulationId || match.id,
      sourceTransparency: match.sourceTransparency,
    })
  }

  const desiredTasks = db.gaps.map(buildDesiredTaskFromGap)
  const activeDesiredKeys = new Set(desiredTasks.map((task) => task.canonicalKey))
  const tasks = db.tasks.map((task) => normalizeTaskRecord(task))

  for (const task of tasks) {
    if (!task.createdByRuleId || task.mergedIntoTaskId) continue
    if (activeDesiredKeys.has(task.canonicalKey)) continue
    if (task.autoClosable && !isTaskResolved(task)) {
      task.status = 'completed'
      task.statusLabel = taskStatusLabel('completed')
      task.closureReason = 'המשימה נסגרה אוטומטית כי התנאי שלה נפתר.'
      task.updatedAt = nowIso()
      appendExecutionLog(db, {
        taskId: task.id,
        ruleId: task.createdByRuleId || 'rule_uploaded_document_resolves_gap',
        actionType: 'close_task',
        summary: `המשימה "${task.title}" נסגרה אוטומטית לאחר שהפער נפתר.`,
      })
      appendUniqueActivity(db, {
        type: 'task_auto_resolved',
        title: 'משימה נסגרה אוטומטית',
        description: task.title,
        relatedTaskId: task.id,
        sourceTransparency: task.sourceTransparency,
      })
    }
  }

  for (const desiredTask of desiredTasks) {
    const existing = tasks.find((task) => task.canonicalKey === desiredTask.canonicalKey && !task.mergedIntoTaskId)
    if (existing) {
      const wasResolved = isTaskResolved(existing)
      existing.title = desiredTask.title
      existing.shortDescription = desiredTask.shortDescription
      existing.fullReason = desiredTask.fullReason
      existing.whatToDo = desiredTask.whatToDo
      existing.sourceType = desiredTask.sourceType
      existing.sourceTransparency = desiredTask.sourceTransparency
      existing.sourceReferenceId = desiredTask.sourceReferenceId
      existing.sourceReferenceIds = uniqStrings([...existing.sourceReferenceIds, ...desiredTask.sourceReferenceIds])
      existing.relatedDocumentId = desiredTask.relatedDocumentId || existing.relatedDocumentId
      existing.relatedRegulationId = desiredTask.relatedRegulationId || existing.relatedRegulationId
      existing.relatedBodyMapEntryId = desiredTask.relatedBodyMapEntryId || existing.relatedBodyMapEntryId
      existing.priority = desiredTask.priority
      existing.priorityLabel = desiredTask.priorityLabel
      existing.relatedEvidenceLabel = desiredTask.relatedEvidenceLabel
      existing.updatedAt = nowIso()
      if (wasResolved && existing.autoClosable) {
        existing.status = 'open'
        existing.statusLabel = taskStatusLabel('open')
        existing.closureReason = ''
      }
      continue
    }
    tasks.unshift(desiredTask)
    appendExecutionLog(db, {
      taskId: desiredTask.id,
      ruleId: desiredTask.createdByRuleId,
      actionType: 'create_task',
      summary: `נוצרה משימה חדשה: ${desiredTask.title}`,
    })
    appendUniqueActivity(db, {
      type: 'task_created',
      title: 'נוצרה משימה חדשה',
      description: desiredTask.title,
      relatedTaskId: desiredTask.id,
      relatedDocumentId: desiredTask.relatedDocumentId,
      relatedRegulationId: desiredTask.relatedRegulationId,
      relatedBodyMapEntryId: desiredTask.relatedBodyMapEntryId,
      sourceTransparency: desiredTask.sourceTransparency,
    })
  }

  db.tasks = tasks
  mergeDuplicateTasks(db)

  const visibleTasks = db.tasks.filter((task) => isRuleBackedTaskForUi(task) && !task.mergedIntoTaskId)
  const openTasks = visibleTasks.filter((task) => !isTaskResolved(task))
  const completedTasks = visibleTasks.filter((task) => normalizeTaskStatus(task.status) === 'completed')
  const strongMatchesCount = db.regulationMatches.filter((item) => item.evidenceStrength === 'strong').length
  const weakMatchesCount = db.regulationMatches.filter((item) => item.evidenceStrength === 'weak').length
  const criticalGapsCount = db.gaps.filter((gap) => gap.severity === 'high').length
  const analyzedDocuments = db.documentAnalyses.length
  const totalDocuments = db.documents.length
  const completionPercent = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        (Math.min(1, totalDocuments / 4) * 28 +
          Math.min(1, analyzedDocuments / Math.max(1, totalDocuments)) * 22 +
          Math.min(1, (strongMatchesCount + (weakMatchesCount > 0 ? 0.5 : 0)) / 3) * 18 +
          Math.min(1, completedTasks.length / Math.max(1, openTasks.length + completedTasks.length)) * 20 +
          (criticalGapsCount === 0 ? 12 : criticalGapsCount >= 3 ? 2 : 7)) *
          1,
      ),
    ),
  )

  const committeePrepStatus =
    inferCurrentStage(db) === 'collecting_materials'
      ? 'not_started'
      : toArray(db.committeePrep?.practiceSessions).length > 0
        ? 'in_progress'
        : 'not_started'

  const syncStatus =
    totalDocuments === 0
      ? 'פנימי בלבד'
      : db.regulationMatches.length > 0
        ? 'ניתוח הושלם'
        : 'נדרש אימות'

  const caseState = {
    trackType: mapTrackType(db.rightsState?.currentClaimTrack || db.onboarding?.claimTrack || db.caseProfile?.claimStatus),
    currentStage: inferCurrentStage(db),
    completionPercent,
    totalDocuments,
    analyzedDocuments,
    strongMatchesCount,
    weakMatchesCount,
    criticalGapsCount,
    openTasksCount: openTasks.length,
    completedTasksCount: completedTasks.length,
    committeePrepStatus,
    syncStatus,
    updatedAt: nowIso(),
  }

  db.caseStateSnapshots.unshift({
    id: randomUUID(),
    caseId: 'default-case',
    ...caseState,
  })
  db.caseStateSnapshots = db.caseStateSnapshots.slice(0, SNAPSHOT_LIMIT)
  db.caseState = caseState

  appendUniqueActivity(db, {
    type: 'case_state_updated',
    title: 'עודכן מצב התיק',
    description: `אחוז השלמה ${completionPercent}% · ${openTasks.length} משימות פתוחות · ${criticalGapsCount} פערים קריטיים`,
    sourceTransparency: 'מבוסס על ניתוח פנימי בלבד',
  })

  return db
}

function sortTasksForDisplay(tasks = []) {
  const priorityWeight = { high: 0, medium: 1, low: 2 }
  return toArray(tasks)
    .filter((task) => isRuleBackedTaskForUi(task))
    .filter((task) => !task.mergedIntoTaskId)
    .sort((a, b) => {
      const byStatus = Number(isTaskResolved(a)) - Number(isTaskResolved(b))
      if (byStatus !== 0) return byStatus
      const byPriority = (priorityWeight[a.priority] ?? 9) - (priorityWeight[b.priority] ?? 9)
      if (byPriority !== 0) return byPriority
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
    })
}

function buildNextAction(db) {
  const openTasks = sortTasksForDisplay(db.tasks).filter((task) => !isTaskResolved(task))
  const primaryTask = openTasks[0] || null
  if (primaryTask) {
    return {
      taskId: primaryTask.id,
      title: primaryTask.title,
      description: primaryTask.whatToDo,
      why: primaryTask.fullReason,
      ctaLabel:
        primaryTask.sourceType === 'uploaded_document' || primaryTask.sourceType === 'missing_evidence_rule'
          ? 'העלה מסמך עכשיו'
          : primaryTask.sourceType === 'body_map_entry'
            ? 'פתח מפת גוף'
            : primaryTask.sourceType === 'case_stage_rule'
              ? 'התחל הכנה לוועדה'
              : 'בצע עכשיו',
      route:
        primaryTask.sourceType === 'uploaded_document' || primaryTask.sourceType === 'missing_evidence_rule'
          ? 'documents'
          : primaryTask.sourceType === 'body_map_entry'
            ? 'body'
            : primaryTask.sourceType === 'case_stage_rule'
              ? 'committeePrep'
              : 'tasks',
    }
  }

  return {
    taskId: '',
    title: 'המשך תחזוקת התיק',
    description: 'כרגע אין משימות פתוחות. מומלץ לעבור על המסמכים וההכנה לוועדה.',
    why: 'התיק במצב יציב אך תמיד כדאי לוודא שאין שינויים חדשים או מסמכים חסרים.',
    ctaLabel: 'פתח את התיק',
    route: 'documents',
  }
}

export function recomputeDashboardSummary(db) {
  const caseState = db.caseState || {}
  const criticalGaps = toArray(db.gaps).filter((gap) => gap.severity === 'high').slice(0, 3)
  const openTasks = sortTasksForDisplay(db.tasks).filter((task) => !isTaskResolved(task)).slice(0, 6)
  const recentChanges = toArray(db.activityLog).slice(0, 8)
  const nextAction = buildNextAction(db)
  const headline =
    openTasks.length > 0
      ? `יש ${openTasks.length} פעולות שצריך להשלים כדי לחזק את התיק שלך`
      : criticalGaps.length > 0
        ? `יש ${criticalGaps.length} פערים קריטיים שדורשים טיפול`
        : 'התיק במצב יציב. אפשר להמשיך להכנה לוועדה או לעבור על המסמכים.'

  return {
    heroSummary: {
      title: headline,
      subtitle: 'המערכת מסבירה מה חסר, למה זה חשוב, ומה הפעולה הבאה שכדאי לבצע.',
    },
    nextAction,
    caseState,
    criticalGaps,
    openTasks,
    recentChanges,
    trustBar: {
      sourceState: caseState.syncStatus || 'פנימי בלבד',
      analysisTransparency:
        'המסמכים, התאמות התקנה והמשימות מבוססים על ניתוח פנימי של הנתונים שהועלו ועל מאגר תקנות פנימי.',
      officialIntegration:
        'חיבור רשמי לא פעיל כרגע',
    },
    alerts: criticalGaps.map((gap) => ({
      id: gap.id,
      severity: gap.severity === 'high' ? 'critical' : 'important',
      title: gap.title,
      message: gap.whyItMatters,
      actionLabel: gap.suggestedAction,
      actionPath:
        gap.sourceType === 'body_map_entry'
          ? '/body'
          : gap.sourceType === 'case_stage_rule'
            ? '/committee-prep'
            : '/documents',
      source: describeSourceType(gap.sourceType),
      status: 'open',
      createdAt: gap.updatedAt,
    })),
  }
}

export function computeCaseState(db) {
  return db.caseState || null
}

export function buildSearchResults(db, query) {
  const normalizedQuery = normalizeTextForCompare(query)
  if (!normalizedQuery) {
    return {
      query: '',
      groups: {
        caseData: [],
        tasks: [],
        regulations: [],
        documents: [],
        knowledge: [],
      },
    }
  }

  const matchScore = (text) => {
    const haystack = normalizeTextForCompare(text)
    if (!haystack) return 0
    if (haystack === normalizedQuery) return 5
    if (haystack.includes(normalizedQuery)) return 3
    return normalizedQuery.split(' ').filter((token) => haystack.includes(token)).length
  }

  const caseData = [
    ...toArray(db.bodyJournal).map((entry) => ({
      id: entry.id,
      title: entry.bodyPart || 'אזור גוף',
      subtitle: `${entry.symptomType || 'סימפטום'} · עוצמה ${entry.severity || 0}/10`,
      score: matchScore(relatedTextForBodyEntry(entry)),
      route: 'body',
    })),
    ...toArray(db.gaps).map((gap) => ({
      id: gap.id,
      title: gap.title,
      subtitle: gap.whyItMatters,
      score: matchScore(`${gap.title} ${gap.whyItMatters} ${gap.suggestedAction}`),
      route: gap.sourceType === 'body_map_entry' ? 'body' : 'documents',
    })),
  ]
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)

  const tasks = sortTasksForDisplay(db.tasks)
    .map((task) => ({
      id: task.id,
      title: task.title,
      subtitle: task.fullReason,
      score: matchScore(`${task.title} ${task.fullReason} ${task.whatToDo}`),
      route: 'tasks',
    }))
    .filter((item) => item.score > 0)
    .slice(0, 6)

  const regulations = toArray(db.regulationMatches)
    .map((match) => ({
      id: match.id,
      title: match.regulationTitle || match.domainLabel,
      subtitle: match.regulationSnippet || `חוזק ראיה: ${match.evidenceStrength}`,
      score: matchScore(`${match.regulationTitle} ${match.regulationSnippet} ${match.domainLabel}`),
      route: 'rights',
    }))
    .filter((item) => item.score > 0)
    .slice(0, 6)

  const documents = toArray(db.documents)
    .map((doc) => ({
      id: doc.id,
      title: doc.title || 'מסמך רפואי',
      subtitle: doc.category || doc.specialty || '',
      score: matchScore(relatedTextForDocument(doc)),
      route: 'documents',
    }))
    .filter((item) => item.score > 0)
    .slice(0, 6)

  const knowledge = [
    ...toArray(db.regulationMatches).map((match) => ({
      id: `knowledge-${match.id}`,
      title: `רקע על ${match.domainLabel}`,
      subtitle: match.regulationTitle || match.domainLabel,
      score: matchScore(`${match.domainLabel} ${match.regulationTitle} ${match.regulationSnippet}`),
      route: 'knowledge',
    })),
  ]
    .filter((item) => item.score > 0)
    .slice(0, 6)

  return {
    query,
    groups: {
      caseData,
      tasks,
      regulations,
      documents,
      knowledge,
    },
  }
}
