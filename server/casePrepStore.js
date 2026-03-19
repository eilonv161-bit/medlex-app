import fs from 'node:fs/promises'
import path from 'node:path'

const STORAGE_ROOT = process.env.MEDLEX_STORAGE_ROOT
  ? path.resolve(process.env.MEDLEX_STORAGE_ROOT)
  : process.cwd()
const DATA_DIR = path.join(STORAGE_ROOT, 'data')
const DB_FILE = path.join(DATA_DIR, 'case-prep-db.json')

const DEFAULT_DB = {
  version: 3,
  caseProfile: {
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
    updatedAt: '',
  },
  onboarding: {
    completed: false,
    currentStep: 1,
    personaStage: '',
    idNumber: '',
    birthDate: '',
    processStage: '',
    ageYears: null,
    childrenCount: null,
    maritalStatus: '',
    city: '',
    employmentStatus: '',
    injuryTypes: [],
    functionalDifficulties: [],
    dailyDifficultyLevel: null,
    primaryGoal: '',
    helpNeeds: [],
    injuryAreas: [],
    customInjuryArea: '',
    hasExistingDisabilityPercent: null,
    existingDisabilityPercent: null,
    committeePlannedDate: '',
    militaryUnit: '',
    dischargeDate: '',
    supportType: '',
    claimTrack: 'not_started',
    uploadedDocumentIds: [],
    skippedUploadStep: false,
    completedAt: '',
    updatedAt: '',
  },
  documents: [],
  documentAnalyses: [],
  regulationMatches: [],
  gaps: [],
  bodyJournal: [],
  tasks: [],
  taskRules: [],
  taskExecutionLogs: [],
  calendarEvents: [],
  alerts: [],
  caseStateSnapshots: [],
  activityLog: [],
  committeePrep: {
    state: null,
    checklist: [],
    keyPoints: [],
    questions: [],
    answers: [],
    generatedSummary: null,
    finalTips: [],
    blockingIssues: [],
    practiceSessions: [],
    simulationSessions: [],
    simulationTurns: [],
    lastCommitteeFeedback: null,
    lastSyncedAt: '',
    updatedAt: '',
  },
  rightsState: {
    currentDisabilityPercent: null,
    currentClaimTrack: 'not_started',
    lastCalculation: null,
    favorites: [],
    updatedAt: '',
  },
  analysisRuns: [],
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
    caseProfile: {
      ...cloneDefaultDb().caseProfile,
      ...(db.caseProfile || {}),
    },
    documents: Array.isArray(db.documents) ? db.documents : [],
    documentAnalyses: Array.isArray(db.documentAnalyses) ? db.documentAnalyses : [],
    regulationMatches: Array.isArray(db.regulationMatches) ? db.regulationMatches : [],
    gaps: Array.isArray(db.gaps) ? db.gaps : [],
    bodyJournal: Array.isArray(db.bodyJournal) ? db.bodyJournal : [],
    tasks: Array.isArray(db.tasks) ? db.tasks : [],
    taskRules: Array.isArray(db.taskRules) ? db.taskRules : [],
    taskExecutionLogs: Array.isArray(db.taskExecutionLogs) ? db.taskExecutionLogs : [],
    onboarding: {
      ...cloneDefaultDb().onboarding,
      ...(db.onboarding || {}),
    },
    calendarEvents: Array.isArray(db.calendarEvents) ? db.calendarEvents : [],
    alerts: Array.isArray(db.alerts) ? db.alerts : [],
    caseStateSnapshots: Array.isArray(db.caseStateSnapshots) ? db.caseStateSnapshots : [],
    activityLog: Array.isArray(db.activityLog) ? db.activityLog : [],
    committeePrep: {
      ...cloneDefaultDb().committeePrep,
      ...(db.committeePrep || {}),
      state: db.committeePrep?.state || null,
      checklist: Array.isArray(db.committeePrep?.checklist) ? db.committeePrep.checklist : [],
      keyPoints: Array.isArray(db.committeePrep?.keyPoints) ? db.committeePrep.keyPoints : [],
      questions: Array.isArray(db.committeePrep?.questions) ? db.committeePrep.questions : [],
      answers: Array.isArray(db.committeePrep?.answers) ? db.committeePrep.answers : [],
      generatedSummary:
        db.committeePrep?.generatedSummary && typeof db.committeePrep.generatedSummary === 'object'
          ? db.committeePrep.generatedSummary
          : null,
      finalTips: Array.isArray(db.committeePrep?.finalTips) ? db.committeePrep.finalTips : [],
      blockingIssues: Array.isArray(db.committeePrep?.blockingIssues) ? db.committeePrep.blockingIssues : [],
      practiceSessions: Array.isArray(db.committeePrep?.practiceSessions)
        ? db.committeePrep.practiceSessions
        : [],
      simulationSessions: Array.isArray(db.committeePrep?.simulationSessions)
        ? db.committeePrep.simulationSessions
        : [],
      simulationTurns: Array.isArray(db.committeePrep?.simulationTurns)
        ? db.committeePrep.simulationTurns
        : [],
      lastSyncedAt: typeof db.committeePrep?.lastSyncedAt === 'string' ? db.committeePrep.lastSyncedAt : '',
    },
    rightsState: {
      ...cloneDefaultDb().rightsState,
      ...(db.rightsState || {}),
      favorites: Array.isArray(db.rightsState?.favorites) ? db.rightsState.favorites : [],
    },
    analysisRuns: Array.isArray(db.analysisRuns) ? db.analysisRuns : [],
  }
}

export async function readCasePrepDb() {
  await ensureDataDir()

  try {
    const raw = await fs.readFile(DB_FILE, 'utf8')
    return normalizeDbShape(JSON.parse(raw))
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      const db = cloneDefaultDb()
      await writeCasePrepDb(db)
      return db
    }
    throw error
  }
}

export async function writeCasePrepDb(nextDb) {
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

export async function updateCasePrepDb(mutator) {
  const current = await readCasePrepDb()
  const draft = structuredClone(current)
  const updated = (await mutator(draft)) || draft
  return writeCasePrepDb(updated)
}

export function getCasePrepDbFilePath() {
  return DB_FILE
}
