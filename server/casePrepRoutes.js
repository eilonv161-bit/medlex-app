import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import express from 'express'
import multer from 'multer'
import pdfParse from 'pdf-parse'
import { createWorker } from 'tesseract.js'
import { createCanvas } from '@napi-rs/canvas'

import { searchLocalRegulation } from './nevoLocalRegulations.js'
import { buildOfficialKnowledgeQueryVariants, getOfficialKnowledgeIndex } from './officialKnowledgeIndexer.js'
import {
  ensureOfficialKnowledgeSchema,
  getOfficialKnowledgeAdminStats,
  getOfficialKnowledgeRuntimeStatus,
  getOfficialKnowledgeSourceById,
  isOfficialKnowledgeLayerEnabled,
  logOfficialKnowledgeQuery,
  reindexOfficialKnowledge,
  searchOfficialKnowledge,
  suggestFromDocumentUsingOfficialKnowledge,
} from './officialKnowledgeLayer.js'
import { isSupabaseServerConfigured, supabaseAdmin } from './supabaseClient.js'
import {
  getCasePrepDbFilePath,
  readCasePrepDb,
  updateCasePrepDb,
} from './casePrepStore.js'
import {
  buildSearchResults,
  computeCaseState,
  isRuleBackedTaskForUi,
  normalizeTaskRecord,
  recomputeCaseArtifacts,
  recomputeDashboardSummary,
} from './casePrepEngine.js'

const router = express.Router()
const committeeSimulationSessions = new Map()
const DEFAULT_CASE_PREP_OWNER_USER_ID =
  process.env.CASE_PREP_OWNER_USER_ID || '00000000-0000-0000-0000-000000000001'
const USE_CASE_PREP_SUPABASE = isSupabaseServerConfigured && process.env.CASE_PREP_USE_SUPABASE !== 'false'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const storageRoot = process.env.MEDLEX_STORAGE_ROOT
  ? path.resolve(process.env.MEDLEX_STORAGE_ROOT)
  : process.cwd()
const uploadsDir = path.join(storageRoot, 'uploads')
const OCR_MIN_TEXT_LENGTH = 20
const IMAGE_MIME_PREFIX = 'image/'
const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.bmp',
  '.tif',
  '.tiff',
])
const DOCUMENT_UPLOAD_EXTENSIONS = new Set(['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png'])
const DOCUMENT_UPLOAD_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
])

const upload = multer({
  storage: multer.diskStorage({
    destination: async (req, _file, cb) => {
      try {
        const ownerUserId = getCasePrepOwnerUserId(req)
        const ownerUploadsDir = path.join(uploadsDir, sanitizeStorageSegment(ownerUserId))
        await fs.mkdir(ownerUploadsDir, { recursive: true })
        cb(null, ownerUploadsDir)
      } catch (error) {
        cb(error)
      }
    },
    filename: (_req, file, cb) => {
      const safeBase = file.originalname
        .replace(/[^\p{L}\p{N}._ -]/gu, '_')
        .replace(/\s+/g, ' ')
        .trim()
      cb(null, `${Date.now()}-${randomUUID()}-${safeBase}`)
    },
  }),
  limits: {
    fileSize: 25 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const extension = path.extname(String(file?.originalname || '')).toLowerCase()
    const mimeType = String(file?.mimetype || '').toLowerCase()
    const isAllowedExtension = DOCUMENT_UPLOAD_EXTENSIONS.has(extension)
    const isAllowedMimeType = DOCUMENT_UPLOAD_MIME_TYPES.has(mimeType)
    if (isAllowedExtension || isAllowedMimeType) {
      cb(null, true)
      return
    }
    cb(new Error('סוג הקובץ לא נתמך כרגע. ניתן להעלות PDF, DOC, DOCX, JPG או PNG בלבד.'))
  },
})

const CATEGORY_RULES = [
  {
    id: 'neurology',
    label: 'נוירולוגיה',
    triggers: [
      'נוירולוג',
      'נוירו',
      'עצב',
      'עיצבי',
      'עצבי',
      'תחושה',
      'נימול',
      'עקצוץ',
      'חולשה',
      'emg',
      'הולכה',
      'רפלקס',
    ],
    requiredEvidence: [
      {
        id: 'neuro_exam',
        label: 'בדיקה נוירולוגית עם כוח/תחושה/רפלקסים',
        patterns: ['כוח', 'תחושה', 'רפלקס'],
      },
      {
        id: 'neuro_severity',
        label: 'תיאור דרגת חומרה או מיקום עצב/שורש',
        patterns: ['חומרה', 'דרגה', 'שורש', 'עצב', 'קל', 'בינוני', 'קשה'],
      },
    ],
    regulationQuery: 'עצבי הגפיים',
    taskTemplate:
      'קבע תור לנוירולוג/ית ובקש/י שיתועדו במפורש: מיקום העצב/השורש, כוח, תחושה, רפלקסים ודרגת חומרה.',
  },
  {
    id: 'orthopedics',
    label: 'אורתופדיה',
    triggers: [
      'אורתופד',
      'אורטופד',
      'טווח תנועה',
      'הגבלה',
      'עמוד שדרה',
      'ברך',
      'כתף',
      'קרסול',
      'כאבים',
      'כאב',
      'rom',
    ],
    requiredEvidence: [
      {
        id: 'rom_measurement',
        label: 'טווחי תנועה מדודים/מוגבלים',
        patterns: ['טווח', 'תנועה', 'מעלות', 'הגבלה'],
      },
      {
        id: 'functional_impact',
        label: 'השפעה תפקודית (הליכה/עמידה/הרמה/ישיבה)',
        patterns: ['הליכה', 'עמידה', 'ישיבה', 'הרמה', 'תפקוד'],
      },
    ],
    regulationQuery: 'מחלות העצמות והפרקים',
    taskTemplate:
      'בביקור אורתופדי בקש/י תיעוד מדויק של טווחי תנועה, כאב בתנועה, רגישות והשפעה תפקודית יומיומית.',
  },
  {
    id: 'ophthalmology',
    label: 'עיניים',
    triggers: ['עין', 'עיניים', 'ראיה', 'ראייה', 'חדות', 'שדה ראיה', 'שדה ראייה'],
    requiredEvidence: [
      {
        id: 'vision_metrics',
        label: 'מדדי ראייה/חדות/שדה',
        patterns: ['חדות', 'ראיה', 'ראייה', 'שדה', 'קרנית', 'רשתית'],
      },
    ],
    regulationQuery: 'ליקויים בחדות הראייה',
    taskTemplate:
      'קבע/י תור לרופא עיניים ובקש/י שיצוינו מדדי חדות ראייה/שדה ראייה וממצאים אובייקטיביים רלוונטיים.',
  },
  {
    id: 'mental-health',
    label: 'נפש',
    triggers: ['חרדה', 'דיכאון', 'ptsd', 'פוסט', 'טראומה', 'נפשי', 'פסיכיאטר', 'פסיכולוג'],
    requiredEvidence: [
      {
        id: 'symptom_frequency',
        label: 'תדירות/משך/עוצמת סימפטומים',
        patterns: ['תדירות', 'משך', 'עוצמה', 'שינה', 'פלאשבק', 'הימנעות'],
      },
      {
        id: 'functional_impact_mental',
        label: 'השפעה תפקודית (עבודה/משפחה/חברה)',
        patterns: ['עבודה', 'משפחה', 'חברתי', 'תפקוד'],
      },
    ],
    regulationQuery: 'הפרעות פסיכוטיות ופסיכונוירוטיות',
    taskTemplate:
      'לקראת ביקור פסיכיאטרי/פסיכולוגי: תעד/י תדירות סימפטומים והשפעה על עבודה, משפחה ושינה ובקש/י ניסוח מפורש.',
  },
]

const DOCUMENT_TYPE_RULES = [
  { id: 'mri', label: 'MRI', patterns: ['mri', 'תהודה', 'תהודה מגנטית'] },
  { id: 'ct', label: 'CT', patterns: ['ct', 'סיטי'] },
  { id: 'emg', label: 'EMG', patterns: ['emg', 'הולכה עצבית', 'בדיקת עצבים'] },
  { id: 'duplex', label: 'Duplex', patterns: ['duplex', 'דופלקס'] },
  { id: 'hospitalization', label: 'אשפוז', patterns: ['אשפוז', 'שחרור'] },
  { id: 'committee_decision', label: 'החלטת ועדה', patterns: ['ועדה', 'החלטה', 'פרוטוקול'] },
  { id: 'invite', label: 'הזמנה לוועדה', patterns: ['הזמנה', 'זימון'] },
  { id: 'expert_opinion', label: 'חוות דעת מומחה', patterns: ['חוות דעת', 'מומחה'] },
  { id: 'medical_summary', label: 'סיכום רפואי', patterns: ['סיכום', 'ביקור', 'בדיקה', 'רפואי'] },
]

const BODY_PART_TO_CATEGORIES = {
  ראש: ['neurology', 'ophthalmology'],
  צוואר: ['orthopedics', 'neurology'],
  חזה: ['orthopedics'],
  בטן: ['orthopedics'],
  אגן: ['orthopedics'],
  'זרוע שמאל': ['orthopedics', 'neurology'],
  'זרוע ימין': ['orthopedics', 'neurology'],
  'אמה שמאל': ['orthopedics', 'neurology'],
  'אמה ימין': ['orthopedics', 'neurology'],
  'כף יד שמאל': ['orthopedics', 'neurology'],
  'כף יד ימין': ['orthopedics', 'neurology'],
  'ירך שמאל': ['orthopedics', 'neurology'],
  'ירך ימין': ['orthopedics', 'neurology'],
  'שוק שמאל': ['orthopedics', 'neurology'],
  'שוק ימין': ['orthopedics', 'neurology'],
  'כף רגל שמאל': ['orthopedics', 'neurology'],
  'כף רגל ימין': ['orthopedics', 'neurology'],
}

const DEFAULT_COMMITTEE_CHECKLIST = [
  { id: 'docs_uploaded', title: 'כל המסמכים הועלו למערכת', category: 'documents' },
  { id: 'critical_gaps', title: 'אין פערים קריטיים במסמכים', category: 'documents' },
  { id: 'symptoms_recent', title: 'תסמינים עודכנו בשבוע האחרון', category: 'symptoms' },
  { id: 'practice_done', title: 'תרגלתי שאלות נפוצות', category: 'practice' },
  { id: 'rights_known', title: 'יודע/ת מה הזכויות המגיעות', category: 'rights' },
  { id: 'key_points_ready', title: 'הכנתי רשימת נקודות מפתח', category: 'committee' },
  { id: 'bring_list_ready', title: 'יודע/ת מה להביא ליום הוועדה', category: 'committee' },
  { id: 'arrival_planned', title: 'תכננתי הגעה מוקדמת', category: 'calendar' },
]

const RIGHTS_CATALOG = [
  {
    id: 'idf_disability_compensation',
    title: 'תגמול נכות - אגף השיקום',
    category: 'כספיות',
    minPercent: 20,
    thresholdLabel: '20%+',
    authorities: ['idf'],
    description: 'תגמול חודשי לנכי צה"ל לפי אחוזי נכות מוכרים במסלול אגף השיקום.',
    estimate: [
      { min: 20, max: 49, amountText: '₪2,000-3,500 / חודש' },
      { min: 50, max: 74, amountText: '₪3,500-5,500 / חודש' },
      { min: 75, max: 100, amountText: '₪5,500-8,000 / חודש' },
    ],
    sourceUrl: 'https://shikum.mod.gov.il/rights',
  },
  {
    id: 'idf_education_rehabilitation',
    title: 'סיוע לימודים ושיקום מקצועי - אגף השיקום',
    category: 'השכלה',
    minPercent: 20,
    thresholdLabel: '20%+',
    authorities: ['idf'],
    description: 'סיוע בלימודים/הכשרה ושיקום מקצועי במסגרת אגף השיקום.',
    estimateText: 'עד ₪15,000 לשנה (משוער)',
    sourceUrl: 'https://shikum.mod.gov.il/rehabilitation/study',
  },
  {
    id: 'municipal_tax_discount',
    title: 'הנחה בארנונה',
    category: 'דיור',
    minPercent: 20,
    thresholdLabel: '20%+',
    authorities: ['idf', 'btl'],
    description: 'הנחה בארנונה בכפוף לרשות מקומית ולקריטריונים.',
    estimateText: 'עד 50% (תלוי רשות)',
    sourceUrl: 'https://www.kolzchut.org.il/he/%D7%94%D7%A0%D7%97%D7%94_%D7%91%D7%90%D7%A8%D7%A0%D7%95%D7%A0%D7%94',
  },
  {
    id: 'idf_housing_assistance',
    title: 'סיוע בדיור - אגף השיקום',
    category: 'דיור',
    minPercent: 50,
    thresholdLabel: '50%+',
    authorities: ['idf'],
    description: 'סיוע/הטבות דיור במסלולים רלוונטיים לנכי צה"ל.',
    sourceUrl: 'https://shikum.mod.gov.il/housing',
  },
  {
    id: 'idf_employment_support',
    title: 'תמיכה בתעסוקה - אגף השיקום',
    category: 'תעסוקה',
    minPercent: 50,
    thresholdLabel: '50%+',
    authorities: ['idf'],
    description: 'הטבות והעדפות בתעסוקה לפי הדין והמסלול.',
    sourceUrl: 'https://shikum.mod.gov.il/rehabilitation/employment',
  },
  {
    id: 'idf_medical_vehicle',
    title: 'רכב רפואי/ניידות - אגף השיקום',
    category: 'תחבורה',
    minPercent: 70,
    thresholdLabel: '70%+',
    authorities: ['idf'],
    description: 'הטבות תחבורה/רכב בהתאם לזכאות רפואית ותפקודית.',
    sourceUrl: 'https://shikum.mod.gov.il/transportation/medical-vehicle',
  },
  {
    id: 'btl_disability_allowance',
    title: 'קצבת נכות כללית - ביטוח לאומי',
    category: 'כספיות',
    minPercent: 20,
    thresholdLabel: '20%+',
    authorities: ['btl'],
    description: 'קצבה חודשית במסלול נכות כללית לפי קביעת ועדה רפואית ודרגת אי-כושר.',
    estimate: [
      { min: 20, max: 49, amountText: 'בהתאם לדרגת אי-כושר (בדיקת זכאות פרטנית)' },
      { min: 50, max: 100, amountText: 'קצבה חודשית לפי דרגת אי-כושר שנקבעה' },
    ],
    sourceUrl: 'https://www.btl.gov.il/benefits/Disability/Pages/default.aspx',
  },
  {
    id: 'btl_special_services',
    title: 'שירותים מיוחדים (שר"מ) - ביטוח לאומי',
    category: 'תפקוד',
    minPercent: 40,
    thresholdLabel: '40%+',
    authorities: ['btl'],
    description: 'סיוע למי שזקוק לעזרה בפעולות יום-יום או להשגחה.',
    sourceUrl: 'https://www.btl.gov.il/benefits/Disability/otherbenefits/Pages/default.aspx',
  },
  {
    id: 'btl_mobility_benefit',
    title: 'הטבות ניידות - ביטוח לאומי',
    category: 'תחבורה',
    minPercent: 40,
    thresholdLabel: 'לפי רשימת ליקויים',
    authorities: ['btl'],
    description: 'גמלת ניידות והטבות רכב לפי ליקוי מוכר בניידות.',
    sourceUrl: 'https://www.btl.gov.il/benefits/Mobility/Pages/default.aspx',
  },
  {
    id: 'btl_vocational_rehab',
    title: 'שיקום מקצועי - ביטוח לאומי',
    category: 'השכלה',
    minPercent: 20,
    thresholdLabel: '20%+',
    authorities: ['btl'],
    description: 'ליווי, הכשרה וסיוע להשתלבות בעבודה במסלול שיקום מקצועי.',
    sourceUrl: 'https://www.btl.gov.il/benefits/Vocational_Rehabilitation/Pages/default.aspx',
  },
]

const VALID_CLAIM_TRACKS = ['idf', 'btl', 'both', 'not_started']
const TRUSTED_OFFICIAL_DOMAIN_SUFFIXES = [
  'shikum.mod.gov.il',
  'mod.gov.il',
  'btl.gov.il',
  'gov.il',
  'health.gov.il',
  'nevo.co.il',
]

const CONTACTS_DIRECTORY = [
  {
    id: 'mod_rehab',
    title: 'אגף השיקום (משרד הביטחון)',
    type: 'phone',
    phone: '03-6976666',
    email: 'shikum@mod.gov.il',
    website: 'https://www.shikum.mod.gov.il',
    availability: '',
    authorities: ['idf'],
  },
  {
    id: 'btl',
    title: 'ביטוח לאומי',
    type: 'phone',
    phone: '*6050',
    email: '',
    website: 'https://www.btl.gov.il',
    availability: '',
    authorities: ['btl'],
  },
  {
    id: 'hotline_disabled_veterans',
    title: 'קו חם לנכי צה"ל',
    type: 'phone',
    phone: '1-800-360-450',
    email: '',
    website: '',
    availability: '24/7',
    authorities: ['idf'],
  },
]

const KNOWLEDGE_ARTICLES = [
  {
    id: 'recognition-process-basics',
    category: 'הכרה ותקנות',
    title: 'איך מתחילים תהליך הכרה בצורה מסודרת',
    summary: 'מפת דרכים מהפציעה, דרך איסוף מסמכים, ועד הוועדה הרפואית והמשך מימוש זכויות.',
    readingMinutes: 6,
    tags: ['תביעה', 'הכרה', 'ועדה'],
    authorities: ['idf', 'btl'],
  },
  {
    id: 'medical-doc-checklist',
    category: 'בדיקות רפואיות',
    title: 'מה חשוב שיופיע במסמך רפואי כדי שיעזור בוועדה',
    summary: 'מדדים, חומרה, השפעה תפקודית ותיעוד אובייקטיבי שהוועדה מחפשת.',
    readingMinutes: 5,
    tags: ['מסמכים', 'חוות דעת', 'ממצאים'],
    authorities: ['idf', 'btl'],
  },
  {
    id: 'rights-after-committee',
    category: 'תשלומים וזכויות',
    title: 'מה עושים אחרי שהתקבלו אחוזי נכות',
    summary: 'צעדים פרקטיים לניצול זכויות, תזכורות וגורמי קשר שימושיים.',
    readingMinutes: 7,
    tags: ['זכויות', 'קצבה', 'מימוש'],
    authorities: ['idf', 'btl'],
  },
  {
    id: 'idf-rehab-recognition',
    category: 'אגף השיקום',
    title: 'הליך הכרה ופניה לאגף השיקום',
    summary: 'הנחיות ממוקדות למסלול נכי צה"ל: פתיחת תיק, ועדה רפואית ומימוש זכויות.',
    readingMinutes: 6,
    tags: ['משרד הביטחון', 'אגף השיקום', 'ועדה רפואית'],
    authorities: ['idf'],
  },
  {
    id: 'btl-general-disability',
    category: 'ביטוח לאומי',
    title: 'תהליך נכות כללית בביטוח לאומי',
    summary: 'מדריך ממוקד למסלול ביטוח לאומי: תביעה, ועדה רפואית, אי-כושר ומימוש זכויות.',
    readingMinutes: 6,
    tags: ['ביטוח לאומי', 'נכות כללית', 'אי-כושר'],
    authorities: ['btl'],
  },
]

const FAQ_ITEMS = [
  {
    id: 'faq-process-duration',
    question: 'כמה זמן לוקח התהליך?',
    answer:
      'משך התהליך משתנה לפי סוג הפגיעה, זמינות בדיקות ומסמכים, ומועדי ועדה. המערכת נועדה לקצר עיכובים דרך משימות, תזכורות וזיהוי פערים.',
    authorities: ['idf', 'btl'],
  },
  {
    id: 'faq-rejected-claim',
    question: 'מה עושים אם דחו את התביעה?',
    answer:
      'בודקים את נימוקי הדחייה, משלימים מסמכים/בדיקות חסרות, ובוחנים אפשרות ערעור במועד. מומלץ לתעד כל צעד ולבנות תוכנית פעולה.',
    authorities: ['idf', 'btl'],
  },
  {
    id: 'faq-idf-vs-btl',
    question: 'מה ההבדל בין אגף השיקום לביטוח לאומי?',
    answer:
      'אלה מסלולים שונים עם נהלים וזכאויות שונות. יש מקרים שבהם רלוונטיים אחד מהם או שניהם, ולכן שומרים את מסלול התביעה בפרופיל וב-onboarding.',
    authorities: ['idf', 'btl'],
  },
]

const SUPPORT_RESOURCES = [
  {
    id: 'kolzchut-support',
    title: 'כל זכות',
    type: 'knowledge',
    description: 'מאגר זכויות והסברים מעשיים למיצוי זכויות במסלולים שונים.',
    website: 'https://www.kolzchut.org.il',
    authorities: ['idf', 'btl'],
  },
  {
    id: 'gov-legal-aid-support',
    title: 'הסיוע המשפטי (Gov.il)',
    type: 'legal',
    description: 'סיוע משפטי ממשלתי למי שזקוק לליווי בהליכים מול רשויות.',
    website: 'https://www.gov.il/he/departments/legal_aid',
    authorities: ['idf', 'btl'],
  },
  {
    id: 'idf-rehab-support',
    title: 'אגף השיקום - פניה וסיוע',
    type: 'official_support',
    description: 'ערוץ פניה רשמי למסלול נכי צה"ל מול משרד הביטחון.',
    website: 'https://shikum.mod.gov.il/',
    authorities: ['idf'],
  },
  {
    id: 'btl-support',
    title: 'ביטוח לאומי - שירות ותמיכה',
    type: 'official_support',
    description: 'ערוץ שירות רשמי לתביעות, ועדות רפואיות ומיצוי זכויות בביטוח לאומי.',
    website: 'https://www.btl.gov.il',
    authorities: ['btl'],
  },
]

const VERIFIED_EXTERNAL_SOURCES = [
  {
    id: 'mod-rehab-official',
    title: 'אגף השיקום - פורטל נכי צה"ל',
    url: 'https://shikum.mod.gov.il/',
    authority: 'idf',
    sourceType: 'official',
    topic: 'הליך הכרה ומימוש זכויות',
    verifiedAt: '2026-02-27',
  },
  {
    id: 'btl-medical-committee',
    title: 'ביטוח לאומי - ועדה רפואית לנכות כללית',
    url: 'https://www.btl.gov.il/benefits/Disability/Pages/%d7%91%d7%93%d7%99%d7%a7%d7%94%20%d7%a2%d7%9c%20%d7%99%d7%93%d7%99%20%d7%95%d7%a2%d7%93%d7%94%20%d7%a8%d7%a4%d7%95%d7%90%d7%99%d7%aa.aspx',
    authority: 'btl',
    sourceType: 'official',
    topic: 'ועדה רפואית והכנה לדיון',
    verifiedAt: '2026-02-27',
  },
  {
    id: 'btl-disability-main',
    title: 'ביטוח לאומי - נכות כללית',
    url: 'https://www.btl.gov.il/benefits/Disability/Pages/default.aspx',
    authority: 'btl',
    sourceType: 'official',
    topic: 'תנאי זכאות ותהליך',
    verifiedAt: '2026-02-27',
  },
  {
    id: 'gov-medical-committees',
    title: 'Gov.il - מערך הוועדות הרפואיות',
    url: 'https://www.gov.il/he/departments/Units/medical-committees-dep',
    authority: 'gov',
    sourceType: 'official',
    topic: 'ועדות רפואיות, עררים ושירותים רפואיים',
    verifiedAt: '2026-02-28',
  },
  {
    id: 'gov-vehicle-adaptation',
    title: 'Gov.il - ועדה רפואית לגודל רכב ואביזרי נהיגה',
    url: 'https://www.gov.il/he/service/vehicle-adaptation-and-driving-accessories-committee',
    authority: 'gov',
    sourceType: 'official',
    topic: 'ניידות, אביזרי נהיגה והתאמות',
    verifiedAt: '2026-02-28',
  },
  {
    id: 'gov-legal-aid',
    title: 'Gov.il - הסיוע המשפטי',
    url: 'https://www.gov.il/he/departments/legal_aid',
    authority: 'gov',
    sourceType: 'official',
    topic: 'סיוע משפטי, ייצוג והליכים',
    verifiedAt: '2026-02-28',
  },
  {
    id: 'gov-ministry-defense',
    title: 'Gov.il - משרד הביטחון',
    url: 'https://www.gov.il/he/departments/ministry_of_defense',
    authority: 'idf',
    sourceType: 'official',
    topic: 'שירותי משרד הביטחון ומידע ממשלתי',
    verifiedAt: '2026-02-28',
  },
  {
    id: 'gov-ministry-health',
    title: 'Gov.il - משרד הבריאות',
    url: 'https://www.gov.il/he/departments/ministry_of_health',
    authority: 'gov',
    sourceType: 'official',
    topic: 'שירותים רפואיים ציבוריים וזכויות מטופל',
    verifiedAt: '2026-02-28',
  },
  {
    id: 'kolzchut',
    title: 'כל זכות - מרכז זכויות',
    url: 'https://www.kolzchut.org.il/he/%D7%9B%D7%9C_%D7%96%D7%9B%D7%95%D7%AA',
    authority: 'shared',
    sourceType: 'ngo_public',
    topic: 'הסברים פרקטיים וזכויות משלימות',
    verifiedAt: '2026-02-27',
  },
  {
    id: 'wcag-2-2',
    title: 'W3C WCAG 2.2',
    url: 'https://www.w3.org/TR/WCAG22/',
    authority: 'global',
    sourceType: 'standard',
    topic: 'נגישות וחוויית משתמש ברמה עולמית',
    verifiedAt: '2026-02-27',
  },
  {
    id: 'nng-ux',
    title: 'Nielsen Norman Group - UX Best Practices',
    url: 'https://www.nngroup.com/articles/',
    authority: 'global',
    sourceType: 'research',
    topic: 'עקרונות UX מבוססי מחקר',
    verifiedAt: '2026-02-27',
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

function sanitizeStorageSegment(value, fallback = 'general') {
  const normalized = normalizeString(value)
  if (!normalized) return fallback
  const safe = normalized
    .replace(/[^\p{L}\p{N}._-]/gu, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  return safe || fallback
}

function normalizeNullableNumber(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function normalizeBooleanOrNull(value) {
  if (value === true || value === false) return value
  if (value === 'true') return true
  if (value === 'false') return false
  return null
}

function uniqStrings(items) {
  return [...new Set(toArray(items).map((item) => normalizeString(item)).filter(Boolean))]
}

function normalizeDocumentPayload(input) {
  return {
    userId: normalizeString(input.userId),
    caseId: normalizeString(input.caseId),
    title: normalizeString(input.title),
    fileName: normalizeString(input.fileName),
    type: normalizeString(input.type),
    category: normalizeString(input.category),
    specialty: normalizeString(input.specialty),
    documentDate: normalizeString(input.documentDate),
    source: normalizeString(input.source),
    summaryText: normalizeString(input.summaryText),
    findings: normalizeString(input.findings),
    ocrStatus: normalizeString(input.ocrStatus),
    aiStatus: normalizeString(input.aiStatus),
    analysisSummary: normalizeString(input.analysisSummary),
    processingStatus: normalizeString(input.processingStatus),
    documentText: normalizeString(input.documentText || input.extractedText),
    scanMethod: normalizeString(input.scanMethod),
    scanTextLength: normalizeNullableNumber(input.scanTextLength),
    documentTypeConfidence: normalizeNullableNumber(input.documentTypeConfidence),
    categoryConfidence: normalizeNullableNumber(input.categoryConfidence),
    providerName: normalizeString(input.providerName),
    doctorName: normalizeString(input.doctorName),
    laterality: normalizeString(input.laterality),
    severityLabel: normalizeString(input.severityLabel),
    documentDateDetected: normalizeString(input.documentDateDetected),
    medicalDomains: uniqStrings(input.medicalDomains),
    diagnoses: uniqStrings(input.diagnoses),
    symptoms: uniqStrings(input.symptoms),
    objectiveFindings: uniqStrings(input.objectiveFindings),
    functionalImpact: uniqStrings(input.functionalImpact),
    recommendations: uniqStrings(input.recommendations),
    documentInsights: uniqStrings(input.documentInsights),
    doctorPrepPrompts: uniqStrings(input.doctorPrepPrompts),
    injuryLinkHints: uniqStrings(input.injuryLinkHints),
    classificationReasons: uniqStrings(input.classificationReasons),
    linkedTasks: toArray(input.linkedTasks),
    linkedRegulations: toArray(input.linkedRegulations),
    bodyAreas: toArray(input.bodyAreas),
    medicalFindings: toArray(input.medicalFindings),
    evidenceStrength: normalizeString(input.evidenceStrength),
    structuredData:
      input && typeof input.structuredData === 'object' && !Array.isArray(input.structuredData)
        ? input.structuredData
        : null,
    tags: toArray(input.tags)
      .map((tag) => normalizeString(tag))
      .filter(Boolean),
  }
}

function inferDocumentFolderFromCategory(categoryLabel) {
  const normalized = normalizeString(categoryLabel).toLowerCase()
  if (!normalized) return 'כללי'
  if (normalized.includes('נוירו')) return 'נוירולוגיה'
  if (normalized.includes('אורתו') || normalized.includes('אורטו') || normalized.includes('עצם')) {
    return 'אורתופדיה'
  }
  if (normalized.includes('עין') || normalized.includes('ראי')) return 'עיניים'
  if (normalized.includes('נפש') || normalized.includes('psy') || normalized.includes('ptsd')) return 'נפש'
  if (normalized.includes('כלי דם') || normalized.includes('וסק')) return 'כלי דם'
  return normalizeString(categoryLabel)
}

function aiClassifyDocument(payload, file = null) {
  const originalName = normalizeString(file?.originalname)
  const baseText = [
    payload.title,
    payload.category,
    payload.specialty,
    payload.summaryText,
    payload.findings,
    originalName,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  const matchedType = DOCUMENT_TYPE_RULES.find((rule) =>
    rule.patterns.some((pattern) => baseText.includes(pattern.toLowerCase())),
  )
  const matchedCategory = CATEGORY_RULES.find((rule) =>
    rule.triggers.some((trigger) => baseText.includes(trigger.toLowerCase())),
  )

  const documentType = matchedType?.label || 'מסמך רפואי כללי'
  const category = payload.category || matchedCategory?.label || 'כללי'
  const specialty = payload.specialty || matchedCategory?.label || ''
  const folder = inferDocumentFolderFromCategory(category)
  const confidence = matchedType && matchedCategory ? 0.92 : matchedType || matchedCategory ? 0.81 : 0.58

  const aiSummary =
    `המערכת זיהתה את המסמך כ-${documentType} ושייכה אותו לתיקיית ${folder}. ` +
    'בדוק/י את הסיווג לפני שליחה לוועדה.'

  const aiTags = uniqStrings([
    ...(payload.tags || []),
    `type:${documentType}`,
    `folder:${folder}`,
    category,
  ])

  return {
    documentType,
    category,
    specialty,
    folder,
    confidence,
    aiSummary,
    aiTags,
  }
}

function normalizeScannedText(value) {
  return String(value || '')
    .replace(/\u0000/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseDocumentDateFromText(text) {
  const normalized = String(text || '')
  const candidates = []

  const ddmmyyyy = normalized.match(/\b([0-3]?\d)[./-]([01]?\d)[./-]((?:19|20)\d{2})\b/g) || []
  for (const raw of ddmmyyyy) {
    const [, d, m, y] = raw.match(/([0-3]?\d)[./-]([01]?\d)[./-]((?:19|20)\d{2})/) || []
    if (!d || !m || !y) continue
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    if (!Number.isNaN(Date.parse(iso))) candidates.push(iso)
  }

  const yyyymmdd = normalized.match(/\b((?:19|20)\d{2})[./-]([01]?\d)[./-]([0-3]?\d)\b/g) || []
  for (const raw of yyyymmdd) {
    const [, y, m, d] = raw.match(/((?:19|20)\d{2})[./-]([01]?\d)[./-]([0-3]?\d)/) || []
    if (!d || !m || !y) continue
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    if (!Number.isNaN(Date.parse(iso))) candidates.push(iso)
  }

  return candidates[0] || ''
}

function inferSourceFromText(text) {
  const lower = String(text || '').toLowerCase()
  if (!lower) return ''
  if (lower.includes('קופת חולים')) return 'קופת חולים'
  if (lower.includes('בית חולים') || lower.includes('hospital')) return 'בית חולים'
  if (lower.includes('מרפאה')) return 'מרפאה'
  if (lower.includes('איכילוב')) return 'בית חולים איכילוב'
  if (lower.includes('שיבא') || lower.includes('תל השומר')) return 'בית חולים שיבא תל השומר'
  if (lower.includes('רמב"ם') || lower.includes('רמבם')) return 'בית חולים רמב"ם'
  if (lower.includes('מאוחדת') || lower.includes('מכבי') || lower.includes('כללית') || lower.includes('לאומית')) {
    return 'קופת חולים'
  }
  return ''
}

function inferTitleFromText(text, fallback = '') {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const firstLine = lines.find((line) => line.length >= 4 && line.length <= 90)
  return firstLine || fallback
}

function inferFindingsFromText(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const findingLines = lines.filter((line) =>
    /(ממצא|ממצאים|אבחנה|התרשמות|סיכום|impression|findings|diagnosis)/i.test(line),
  )
  if (findingLines.length > 0) return findingLines.slice(0, 4).join(' | ').slice(0, 600)
  return ''
}

function inferSummaryFromText(text, fallback = '') {
  const compact = normalizeScannedText(text)
  if (!compact) return fallback
  return compact.slice(0, 600)
}

const DETAILED_BODY_AREA_RULES = [
  { label: 'ראש', patterns: ['ראש', 'גולגולת', 'פנים'] },
  { label: 'צוואר', patterns: ['צוואר', 'עורף'] },
  { label: 'כתף ימין', patterns: ['כתף ימין', 'כתף ימנית'] },
  { label: 'כתף שמאל', patterns: ['כתף שמאל', 'כתף שמאלית'] },
  { label: 'יד ימין', patterns: ['יד ימין', 'יד ימנית', 'כף יד ימין', 'שורש כף יד ימין', 'אמה ימין', 'מרפק ימין'] },
  { label: 'יד שמאל', patterns: ['יד שמאל', 'יד שמאלית', 'כף יד שמאל', 'שורש כף יד שמאל', 'אמה שמאל', 'מרפק שמאל'] },
  { label: 'גב', patterns: ['גב', 'גב תחתון', 'גב עליון', 'עמוד שדרה', 'מותן'] },
  { label: 'חזה', patterns: ['חזה', 'צלעות'] },
  { label: 'בטן', patterns: ['בטן'] },
  { label: 'ברך ימין', patterns: ['ברך ימין', 'ברך ימנית'] },
  { label: 'ברך שמאל', patterns: ['ברך שמאל', 'ברך שמאלית'] },
  { label: 'רגל ימין', patterns: ['רגל ימין', 'רגל ימנית', 'ירך ימין', 'שוק ימין', 'קרסול ימין', 'כף רגל ימין'] },
  { label: 'רגל שמאל', patterns: ['רגל שמאל', 'רגל שמאלית', 'ירך שמאל', 'שוק שמאל', 'קרסול שמאל', 'כף רגל שמאל'] },
]

const MEDICAL_SYMPTOM_RULES = [
  'כאב',
  'נימול',
  'חולשה',
  'הגבלה',
  'נפיחות',
  'רגישות',
  'הקרנה',
  'רדימות',
  'שריפה',
  'ירידה תחושתית',
  'קושי בהליכה',
  'קושי באחיזה',
  'הפרעת שינה',
]

const FUNCTIONAL_IMPACT_TOKENS = [
  'תפקוד',
  'הליכה',
  'עמידה',
  'ישיבה',
  'אחיזה',
  'הרמה',
  'שינה',
  'נהיגה',
  'עבודה',
  'לבוש',
  'מדרגות',
  'ישיבה ממושכת',
]

const OBJECTIVE_FINDING_TOKENS = [
  'טווח תנועה',
  'רפלקס',
  'תחושה',
  'כוח',
  'רגישות',
  'דלדול',
  'emg',
  'mri',
  'ct',
  'בלט דיסק',
  'הגבלה בתנועה',
  'כאב במישוש',
  'חוסר יציבות',
]

const PROVIDER_HINTS = [
  'קופת חולים כללית',
  'קופת חולים מכבי',
  'קופת חולים מאוחדת',
  'קופת חולים לאומית',
  'בית חולים שיבא',
  'תל השומר',
  'איכילוב',
  'רמב"ם',
  'אסף הרופא',
  'בלינסון',
  'הדסה',
  'סורוקה',
]

function splitTextSegments(text = '') {
  return uniqStrings(
    String(text || '')
      .split(/[\n•]+|(?<=[.!?])\s+/u)
      .map((item) => normalizeString(item))
      .filter((item) => item.length >= 4),
  )
}

function findMatchingSegments(text = '', patterns = [], limit = 4) {
  const normalizedPatterns = uniqStrings(patterns).map((pattern) => pattern.toLowerCase())
  return splitTextSegments(text)
    .filter((segment) => normalizedPatterns.some((pattern) => segment.toLowerCase().includes(pattern)))
    .slice(0, limit)
}

function detectDetailedBodyAreas(text = '') {
  const haystack = normalizeString(text).toLowerCase()
  return DETAILED_BODY_AREA_RULES.filter((rule) =>
    rule.patterns.some((pattern) => haystack.includes(String(pattern).toLowerCase())),
  ).map((rule) => rule.label)
}

function inferMedicalDomainsFromText(text = '') {
  const haystack = normalizeString(text)
  return CATEGORY_RULES.filter((rule) => rule.triggers.some((trigger) => haystack.includes(trigger))).map((rule) => rule.label)
}

function inferLateralityFromText(text = '', bodyAreas = []) {
  const haystack = normalizeString(text).toLowerCase()
  if (bodyAreas.some((item) => item.includes('ימין')) || /ימין|ימנית|right/.test(haystack)) return 'ימין'
  if (bodyAreas.some((item) => item.includes('שמאל')) || /שמאל|שמאלית|left/.test(haystack)) return 'שמאל'
  if (/דו.?צדדי|bilateral|שני הצדדים/.test(haystack)) return 'דו צדדי'
  return ''
}

function inferSeverityLabelFromText(text = '') {
  const haystack = normalizeString(text).toLowerCase()
  if (/קשה|חמור|משמעותי|severe/.test(haystack)) return 'גבוהה'
  if (/בינוני|moderate/.test(haystack)) return 'בינונית'
  if (/קל|mild/.test(haystack)) return 'קלה'
  return ''
}

function inferDoctorNameFromText(text = '') {
  const match = String(text || '').match(/(?:ד"ר|דר׳|דר')\s+([\p{L}][\p{L}\-']+(?:\s+[\p{L}][\p{L}\-']+){0,2})/u)
  return normalizeString(match?.[1])
}

function inferProviderNameFromText(text = '') {
  const haystack = normalizeString(text)
  const matched = PROVIDER_HINTS.find((provider) => haystack.includes(provider))
  return matched || inferSourceFromText(text)
}

function extractDiagnosisSegments(text = '') {
  const explicit = findMatchingSegments(text, ['אבחנה', 'התרשמות', 'סיכום', 'impression', 'diagnosis'], 4)
  if (explicit.length > 0) return explicit
  return splitTextSegments(text)
    .filter((segment) => /(תסמונת|פגיעה|קרע|בלט|פריצ|נוירופת|רדיקולופת|דיכאון|חרדה|ptsd|צלקת|שבר|הגבלה)/i.test(segment))
    .slice(0, 4)
}

function extractSymptomsFromText(text = '') {
  const haystack = normalizeString(text).toLowerCase()
  return MEDICAL_SYMPTOM_RULES.filter((token) => haystack.includes(token.toLowerCase()))
}

function extractObjectiveFindingsFromText(text = '') {
  const segments = [
    ...findMatchingSegments(text, OBJECTIVE_FINDING_TOKENS, 5),
    ...splitTextSegments(text).filter((segment) => /\b\d\/5\b|מעלות|deg|cm\b/i.test(segment)).slice(0, 3),
  ]
  return uniqStrings(segments).slice(0, 6)
}

function extractFunctionalImpactFromText(text = '') {
  const segments = [
    ...findMatchingSegments(text, FUNCTIONAL_IMPACT_TOKENS, 5),
    ...splitTextSegments(text).filter((segment) => /(קושי|מוגבל|לא מסוגל|נמנע|פוגע ב)/i.test(segment)).slice(0, 3),
  ]
  return uniqStrings(segments).slice(0, 6)
}

function buildDoctorPrepPrompts({ bodyAreas = [], objectiveFindings = [], functionalImpact = [], missingEvidence = [], recommendations = [] }) {
  const prompts = []
  if (bodyAreas.length > 0) {
    prompts.push(`בקש/י מהרופא לכתוב במפורש את האיבר: ${bodyAreas.slice(0, 2).join(' / ')}.`)
  }
  if (objectiveFindings.length > 0) {
    prompts.push(`בקש/י להדגיש ממצא אובייקטיבי כמו: ${objectiveFindings[0]}.`)
  }
  if (functionalImpact.length > 0) {
    prompts.push(`בקש/י לתאר איך זה פוגע ביום־יום: ${functionalImpact[0]}.`)
  }
  if (missingEvidence.length > 0) {
    prompts.push(`חסר כרגע בתיק: ${missingEvidence[0]}.`)
  }
  return uniqStrings([...prompts, ...recommendations]).slice(0, 4)
}

function buildStructuredDocumentProfile({ rawText = '', suggested = {}, ai = null, guidance = null }) {
  const text = normalizeScannedText(
    [
      suggested.title,
      suggested.category,
      suggested.specialty,
      suggested.summaryText,
      suggested.findings,
      rawText,
    ]
      .filter(Boolean)
      .join('\n'),
  )

  const bodyAreas = uniqStrings([
    ...detectDetailedBodyAreas(text),
    ...detectDetailedBodyAreas(`${suggested.title || ''} ${suggested.findings || ''}`),
  ])
  const diagnoses = extractDiagnosisSegments(text)
  const symptoms = extractSymptomsFromText(text)
  const objectiveFindings = extractObjectiveFindingsFromText(text)
  const functionalImpact = extractFunctionalImpactFromText(text)
  const medicalDomains = uniqStrings([
    ...inferMedicalDomainsFromText(text),
    normalizeString(suggested.specialty),
    normalizeString(ai?.category),
  ]).filter(Boolean)
  const missingEvidence = uniqStrings(toArray(guidance?.missingEvidence))
  const recommendations = uniqStrings(toArray(guidance?.recommendations))
  const laterality = inferLateralityFromText(text, bodyAreas)
  const severityLabel = inferSeverityLabelFromText(text)
  const providerName = inferProviderNameFromText(text)
  const doctorName = inferDoctorNameFromText(text)
  const evidenceAnchors = uniqStrings([
    ...diagnoses,
    ...objectiveFindings,
    ...functionalImpact,
  ]).slice(0, 5)
  const documentInsights = uniqStrings([
    ...diagnoses,
    ...symptoms,
    ...objectiveFindings,
    ...functionalImpact,
  ]).slice(0, 8)
  const classificationReasons = uniqStrings([
    normalizeString(suggested.category && `זוהה תחום רפואי: ${suggested.category}`),
    normalizeString(suggested.source && `זוהה מקור רפואי: ${suggested.source}`),
    normalizeString(bodyAreas[0] && `זוהה איבר מרכזי: ${bodyAreas[0]}`),
    normalizeString(laterality && `זוהה צד: ${laterality}`),
  ]).filter(Boolean)

  return {
    bodyAreas,
    diagnoses,
    symptoms,
    objectiveFindings,
    functionalImpact,
    medicalDomains,
    laterality,
    severityLabel,
    providerName,
    doctorName,
    missingEvidence,
    recommendations,
    evidenceAnchors,
    documentInsights,
    doctorPrepPrompts: buildDoctorPrepPrompts({
      bodyAreas,
      objectiveFindings,
      functionalImpact,
      missingEvidence,
      recommendations,
    }),
    classificationConfidence: Number(ai?.confidence || 0),
    categoryConfidence: Number(ai?.confidence || 0),
    extractedTextLength: text.length,
    classificationReasons,
  }
}

function hasEnoughExtractedText(text) {
  return normalizeScannedText(text).length >= OCR_MIN_TEXT_LENGTH
}

function isImageFile(file) {
  const mime = String(file?.mimetype || '').toLowerCase()
  const ext = path.extname(String(file?.originalname || '')).toLowerCase()
  return mime.startsWith(IMAGE_MIME_PREFIX) || IMAGE_EXTENSIONS.has(ext)
}

async function runLocalOcrOnImage(imageInput) {
  const worker = await createWorker('heb+eng')
  try {
    const result = await worker.recognize(imageInput)
    return String(result?.data?.text || '')
  } finally {
    await worker.terminate().catch(() => {})
  }
}

async function renderPdfPageToPngBuffer(filePath, pageNumber = 1) {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const rawPdf = await fs.readFile(filePath)
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(rawPdf),
    useWorkerFetch: false,
    isEvalSupported: false,
    stopAtErrors: true,
  })
  const doc = await loadingTask.promise
  try {
    const page = await doc.getPage(pageNumber)
    const viewport = page.getViewport({ scale: 2 })
    const width = Math.max(1, Math.floor(viewport.width))
    const height = Math.max(1, Math.floor(viewport.height))
    const canvas = createCanvas(width, height)
    const context = canvas.getContext('2d')
    await page.render({ canvasContext: context, viewport }).promise
    const png = canvas.toBuffer('image/png')
    await page.cleanup()
    return png
  } finally {
    await doc.destroy()
  }
}

async function extractTextViaPdfOcr(file) {
  try {
    const firstPagePng = await renderPdfPageToPngBuffer(file.path, 1)
    const ocrText = await runLocalOcrOnImage(firstPagePng)
    if (hasEnoughExtractedText(ocrText)) {
      return { text: ocrText, method: 'ocr_pdf_local' }
    }
  } catch {
    // Continue to fallback response below.
  }
  return { text: '', method: 'ocr_pdf_failed' }
}

async function extractTextViaImageOcr(file) {
  try {
    const ocrText = await runLocalOcrOnImage(file.path)
    if (hasEnoughExtractedText(ocrText)) {
      return { text: ocrText, method: 'ocr_image_local' }
    }
    return { text: ocrText || '', method: 'ocr_image_empty' }
  } catch {
    return { text: '', method: 'ocr_image_failed' }
  }
}

async function extractTextFromUploadedFile(file) {
  if (!file?.path) return { text: '', method: 'none' }
  const ext = path.extname(String(file.originalname || '')).toLowerCase()
  const mime = String(file.mimetype || '').toLowerCase()

  try {
    if (mime.startsWith('text/') || ext === '.txt' || ext === '.csv') {
      const raw = await fs.readFile(file.path, 'utf8')
      return { text: raw, method: 'text' }
    }

    if (mime.includes('pdf') || ext === '.pdf') {
      const buf = await fs.readFile(file.path)
      try {
        const parsed = await pdfParse(buf)
        const parsedText = String(parsed?.text || '')
        if (hasEnoughExtractedText(parsedText)) {
          return { text: parsedText, method: 'pdf_text' }
        }
      } catch {
        // If a PDF has no text layer or has a non-standard structure, OCR fallback still may work.
      }
      return extractTextViaPdfOcr(file)
    }

    if (isImageFile(file)) {
      return extractTextViaImageOcr(file)
    }
  } catch {
    return { text: '', method: 'unreadable' }
  }

  return { text: '', method: 'unsupported' }
}

function evaluateRuleEvidenceCoverage(rule, evidenceText = '') {
  const normalizedEvidence = String(evidenceText || '').toLowerCase()
  return toArray(rule?.requiredEvidence).map((evidence) => {
    const patterns = toArray(evidence?.patterns).map((pattern) => normalizeString(pattern).toLowerCase())
    const hits = patterns.filter((pattern) => pattern && normalizedEvidence.includes(pattern))
    const requiredHits = Math.min(2, Math.max(1, patterns.length))
    return {
      id: normalizeString(evidence?.id),
      label: normalizeString(evidence?.label) || 'פירוט רפואי חסר',
      covered: hits.length >= requiredHits,
      matchedPatterns: hits.slice(0, 4),
    }
  })
}

function buildDocumentQualityScore({
  scanMethod = '',
  textLength = 0,
  suggested = {},
  missingEvidenceCount = 0,
  hasRule = false,
  hasRegulationMatch = false,
}) {
  let score = 48
  const normalizedMethod = String(scanMethod || '')
  const normalizedLength = Number(textLength) || 0

  if (hasRule) score += 10
  if (hasRegulationMatch) score += 12
  if (suggested.documentDate) score += 6
  if (suggested.source) score += 5
  if (suggested.findings) score += 8
  if (suggested.summaryText && String(suggested.summaryText).length >= 40) score += 8
  if (suggested.category) score += 5

  if (normalizedLength >= 120) score += 8
  else if (normalizedLength < OCR_MIN_TEXT_LENGTH) score -= 12

  if (normalizedMethod.startsWith('ocr_')) score += 2
  if (
    normalizedMethod === 'ocr_pdf_failed' ||
    normalizedMethod === 'ocr_image_failed' ||
    normalizedMethod === 'ocr_image_empty'
  ) {
    score -= 22
  }

  score -= Math.min(26, Math.max(0, missingEvidenceCount) * 8)
  score = Math.max(0, Math.min(100, Math.round(score)))

  const level = score >= 78 ? 'high' : score >= 52 ? 'medium' : 'low'
  const label = level === 'high' ? 'חזק יחסית' : level === 'medium' ? 'בינוני' : 'דורש שיפור'
  return { score, level, label }
}

async function buildDocumentRegulationGuidance({
  suggested = {},
  ai = null,
  rawText = '',
  scanMethod = 'none',
  textLength = 0,
}) {
  const textEvidence = [
    suggested.title,
    suggested.category,
    suggested.specialty,
    suggested.summaryText,
    suggested.findings,
    rawText,
  ]
    .filter(Boolean)
    .join(' ')

  const inferredRule = inferRuleForDocument({
    ...suggested,
    tags: toArray(ai?.aiTags),
    summaryText: textEvidence,
  })

  let regulationMatch = null
  if (inferredRule) {
    try {
      const result = await searchLocalRegulation(inferredRule.regulationQuery, { limit: 1 })
      const first = result?.results?.[0] || null
      if (first) {
        regulationMatch = {
          regulationId: normalizeString(first.id),
          regulationTitle: normalizeString(first.title) || inferredRule.regulationQuery,
          regulationSnippet: normalizeString(first.snippet),
          sourceTitle: normalizeString(result?.sourceTitle) || 'תקנות הנכים (מקומי)',
          ruleLabel: inferredRule.label,
        }
      } else {
        regulationMatch = {
          regulationId: '',
          regulationTitle: inferredRule.regulationQuery,
          regulationSnippet: '',
          sourceTitle: 'תקנות הנכים (מקומי)',
          ruleLabel: inferredRule.label,
        }
      }
    } catch {
      regulationMatch = {
        regulationId: '',
        regulationTitle: inferredRule.regulationQuery,
        regulationSnippet: '',
        sourceTitle: 'תקנות הנכים (מקומי)',
        ruleLabel: inferredRule.label,
      }
    }
  }

  const evidenceCoverage = inferredRule ? evaluateRuleEvidenceCoverage(inferredRule, textEvidence) : []
  const missingEvidence = evidenceCoverage.filter((entry) => !entry.covered).map((entry) => entry.label)

  const recommendations = []
  for (const missingItem of missingEvidence.slice(0, 3)) {
    recommendations.push(`בביקור הבא בקש/י מהרופא לציין במפורש: ${missingItem}.`)
  }
  if (!suggested.documentDate) {
    recommendations.push('לבקש במסמך תאריך בדיקה מלא (יום/חודש/שנה).')
  }
  if (!suggested.findings) {
    recommendations.push('לבקש סעיף "ממצאים/התרשמות" ברור עם ניסוח רפואי מדיד.')
  }
  if (Number(textLength) < OCR_MIN_TEXT_LENGTH || String(scanMethod || '').includes('failed')) {
    recommendations.push('המסמך לא קריא מספיק. להביא עותק חד וברור או סריקה איכותית יותר.')
  }

  const quality = buildDocumentQualityScore({
    scanMethod,
    textLength,
    suggested,
    missingEvidenceCount: missingEvidence.length,
    hasRule: Boolean(inferredRule),
    hasRegulationMatch: Boolean(regulationMatch?.regulationTitle),
  })

  const nextDoctorVisitNote =
    recommendations[0] ||
    'המסמך נראה תקין יחסית. מומלץ להמשיך לשמור רצף תיעוד רפואי עדכני לפני ועדה.'

  return {
    quality,
    rule: inferredRule
      ? {
          id: inferredRule.id,
          label: inferredRule.label,
          regulationQuery: inferredRule.regulationQuery,
        }
      : null,
    regulationMatch,
    missingEvidence,
    recommendations,
    nextDoctorVisitNote,
    scan: {
      method: scanMethod,
      textLength: Number(textLength) || 0,
    },
  }
}

async function buildDocumentAutofill(payload, file) {
  const basePayload = normalizeDocumentPayload(payload || {})
  const fallbackTitle = basePayload.title || normalizeString(file?.originalname)
  const extracted = await extractTextFromUploadedFile(file)
  const rawText = String(extracted?.text || '')
  const ai = aiClassifyDocument({ ...basePayload, title: fallbackTitle }, file)

  const suggested = {
    title: inferTitleFromText(rawText, fallbackTitle),
    category: basePayload.category || ai.category,
    specialty: basePayload.specialty || ai.specialty,
    documentDate: basePayload.documentDate || parseDocumentDateFromText(rawText),
    source: basePayload.source || inferSourceFromText(rawText),
    summaryText: basePayload.summaryText || inferSummaryFromText(rawText, ai.aiSummary),
    findings: basePayload.findings || inferFindingsFromText(rawText),
  }

  const autoFilledFields = Object.entries(suggested)
    .filter(([, value]) => normalizeString(value))
    .map(([key]) => key)

  const guidance = await buildDocumentRegulationGuidance({
    suggested,
    ai,
    rawText,
    scanMethod: extracted?.method || 'none',
    textLength: normalizeScannedText(rawText).length,
  })

  const officialKnowledge = await suggestFromDocumentUsingOfficialKnowledge({
    title: suggested.title,
    summaryText: suggested.summaryText,
    findings: suggested.findings,
    rawText,
    tags: ai?.aiTags || [],
  }).catch(() => ({
    relatedOfficialInformation: [],
    generatedTasks: [],
    medicalFindings: [],
    sourcePolicy: {
      officialOnly: true,
      trustedDomains: TRUSTED_OFFICIAL_DOMAIN_SUFFIXES,
    },
  }))

  const structuredData = buildStructuredDocumentProfile({
    rawText,
    suggested,
    ai,
    guidance,
  })

  return {
    ai,
    suggested,
    guidance,
    structuredData,
    officialKnowledge,
    autoFilledFields,
    rawText: normalizeScannedText(rawText),
    scan: {
      method: extracted?.method || 'none',
      textLength: normalizeScannedText(rawText).length,
      scannedAt: nowIso(),
    },
  }
}

async function persistOfficialKnowledgeTasks(req, suggestedTasks = []) {
  const candidates = toArray(suggestedTasks)
    .map((task) => ({
      title: normalizeString(task?.title),
      reason: normalizeString(task?.reason),
      sourceReference: normalizeString(task?.sourceReference),
      linkedRegulation: normalizeString(task?.linkedRegulation),
      urgency: normalizeString(task?.urgency) === 'high' ? 'high' : 'medium',
    }))
    .filter((task) => task.title)
    .slice(0, 4)

  if (candidates.length === 0) return []
  const createdTasks = []

  if (isCasePrepSupabaseEnabled()) {
    for (const task of candidates) {
      const created = await createTaskSupabase(req, {
        title: task.title,
        shortDescription: task.reason || 'נדרש מסמך תומך לפי מקור רשמי.',
        fullReason: task.reason || 'נדרש מסמך תומך לפי מקור רשמי.',
        whatToDo: task.reason || 'נדרש מסמך תומך לפי מקור רשמי.',
        priority: task.urgency,
        sourceType: 'missing_evidence_rule',
        taskType: 'official_requirement',
        regulationHint: task.linkedRegulation,
        sourceCategory: 'knowledge_official',
        notes: task.sourceReference ? `מקור רשמי: ${task.sourceReference}` : '',
        sourceReferenceId: task.sourceReference || task.linkedRegulation || `official-${normalizeString(task.title)}`,
        createdByRuleId: 'rule_official_source_requirement',
        origin: 'system',
      })
      createdTasks.push(created)
    }
    return createdTasks
  }

  await mutateComputedCasePrepState(req, 'manual_recheck', (draft) => {
    for (const task of candidates) {
      const created = {
        id: randomUUID(),
        title: task.title,
        shortDescription: task.reason || 'נדרש מסמך תומך לפי מקור רשמי.',
        fullReason: task.reason || 'נדרש מסמך תומך לפי מקור רשמי.',
        whatToDo: task.reason || 'נדרש מסמך תומך לפי מקור רשמי.',
        status: 'waiting_for_data',
        priority: task.urgency,
        sourceType: 'missing_evidence_rule',
        sourceReferenceId: task.sourceReference || task.linkedRegulation || `official-${normalizeString(task.title)}`,
        sourceReferenceIds: uniqStrings([task.sourceReference, task.linkedRegulation]),
        taskType: 'official_requirement',
        origin: 'system',
        relatedBodyPart: '',
        relatedRegulationId: task.linkedRegulation || '',
        regulationHint: task.linkedRegulation,
        sourceCategory: 'knowledge_official',
        dueDate: '',
        linkedEventId: '',
        notes: task.sourceReference ? `מקור רשמי: ${task.sourceReference}` : '',
        createdByRuleId: 'rule_official_source_requirement',
        autoClosable: true,
        resolutionConditionSummary: 'המשימה תיסגר כאשר יתווסף ביסוס מתאים או שהמקור הרשמי כבר לא יצביע על חוסר.',
        createdAt: nowIso(),
        updatedAt: nowIso(),
      }
      draft.tasks.unshift(created)
      createdTasks.push(created)
    }
  })
  return createdTasks
}

function normalizeBodyJournalPayload(input) {
  return {
    bodyPart: normalizeString(input.bodyPart),
    symptomType: normalizeString(input.symptomType),
    severity: Math.max(0, Math.min(10, Number(input.severity) || 0)),
    bodySide: normalizeString(input.bodySide),
    bodyView: normalizeString(input.bodyView),
    timing: normalizeString(input.timing),
    frequency: uniqStrings(input.frequency),
    painQualities: uniqStrings(input.painQualities),
    neuroSymptoms: uniqStrings(input.neuroSymptoms),
    functionalLimits: uniqStrings(input.functionalLimits),
    vascularSymptoms: uniqStrings(input.vascularSymptoms),
    trigger: normalizeString(input.trigger),
    reliefFactors: normalizeString(input.reliefFactors),
    duration: normalizeString(input.duration),
    trend: ['improved', 'worse', 'unchanged'].includes(input.trend) ? input.trend : '',
    note: normalizeString(input.note),
    affectsFunction: normalizeString(input.affectsFunction),
    attachments: toArray(input.attachments),
    occurredAt: normalizeString(input.occurredAt) || nowIso(),
  }
}

function normalizeTaskPayload(input) {
  const rawStatus = normalizeString(input.status).toLowerCase()
  const status =
    rawStatus === 'done' || rawStatus === 'completed'
      ? 'completed'
      : rawStatus === 'in_progress'
        ? 'in_progress'
        : rawStatus === 'not_relevant'
          ? 'not_relevant'
          : rawStatus === 'waiting_for_data'
            ? 'waiting_for_data'
            : 'open'
  const priority = ['low', 'medium', 'high'].includes(input.priority) ? input.priority : 'medium'
  const taskType = normalizeString(input.taskType) || 'other'
  const sourceType = normalizeString(input.sourceType) || 'manual_action'
  return {
    title: normalizeString(input.title),
    shortDescription: normalizeString(input.shortDescription ?? input.description),
    fullReason: normalizeString(input.fullReason ?? input.description),
    whatToDo: normalizeString(input.whatToDo ?? input.description),
    status,
    priority,
    sourceType,
    sourceReferenceId: normalizeString(input.sourceReferenceId),
    relatedDocumentId: normalizeString(input.relatedDocumentId),
    relatedRegulationId: normalizeString(input.relatedRegulationId),
    relatedBodyMapEntryId: normalizeString(input.relatedBodyMapEntryId),
    taskType,
    origin: normalizeString(input.origin) || 'manual',
    relatedBodyPart: normalizeString(input.relatedBodyPart),
    regulationHint: normalizeString(input.regulationHint),
    sourceCategory: normalizeString(input.sourceCategory),
    dueDate: normalizeString(input.dueDate),
    linkedEventId: normalizeString(input.linkedEventId),
    notes: normalizeString(input.notes),
    createdByRuleId: normalizeString(input.createdByRuleId),
    autoClosable: input.autoClosable !== false,
    resolutionConditionSummary: normalizeString(input.resolutionConditionSummary),
    closureReason: normalizeString(input.closureReason),
  }
}

function normalizeProfilePatch(input, existing) {
  return {
    ...existing,
    claimantName: normalizeString(input.claimantName ?? existing.claimantName),
    authority: ['idf', 'btl'].includes(input.authority) ? input.authority : existing.authority,
    hearingDate: normalizeString(input.hearingDate ?? existing.hearingDate),
    injuryDate: normalizeString(input.injuryDate ?? existing.injuryDate),
    serviceType: normalizeString(input.serviceType ?? existing.serviceType),
    injuryDescription: normalizeString(input.injuryDescription ?? existing.injuryDescription),
    unitName: normalizeString(input.unitName ?? existing.unitName),
    dischargeDate: normalizeString(input.dischargeDate ?? existing.dischargeDate),
    claimStatus: ['idf', 'btl', 'both', 'not_started'].includes(input.claimStatus)
      ? input.claimStatus
      : existing.claimStatus,
    existingDisabilityPercent:
      input.existingDisabilityPercent !== undefined
        ? normalizeNullableNumber(input.existingDisabilityPercent)
        : existing.existingDisabilityPercent,
    hasFamilySupport:
      input.hasFamilySupport !== undefined
        ? normalizeBooleanOrNull(input.hasFamilySupport)
        : existing.hasFamilySupport,
    hasRepresentation:
      input.hasRepresentation !== undefined
        ? normalizeBooleanOrNull(input.hasRepresentation)
        : existing.hasRepresentation,
    notes: normalizeString(input.notes ?? existing.notes),
    updatedAt: nowIso(),
  }
}

function normalizeOnboardingPatch(input, existing) {
  const currentStep = Math.max(1, Math.min(9, Number(input.currentStep ?? existing.currentStep) || 1))
  const personaStage = ['new_claim', 'increase_percent', 'before_committee', 'docs_only', ''].includes(
    input.personaStage ?? existing.personaStage,
  )
    ? normalizeString(input.personaStage ?? existing.personaStage)
    : existing.personaStage

  return {
    ...existing,
    completed:
      input.completed !== undefined
        ? Boolean(input.completed)
        : existing.completed,
    currentStep,
    personaStage,
    idNumber: normalizeString(input.idNumber ?? existing.idNumber),
    birthDate: normalizeString(input.birthDate ?? existing.birthDate),
    ageYears:
      input.ageYears !== undefined ? normalizeNullableNumber(input.ageYears) : existing.ageYears,
    childrenCount:
      input.childrenCount !== undefined
        ? normalizeNullableNumber(input.childrenCount)
        : existing.childrenCount,
    maritalStatus: normalizeString(input.maritalStatus ?? existing.maritalStatus),
    city: normalizeString(input.city ?? existing.city),
    employmentStatus: normalizeString(input.employmentStatus ?? existing.employmentStatus),
    processStage: normalizeString(input.processStage ?? existing.processStage),
    injuryTypes:
      input.injuryTypes !== undefined ? uniqStrings(input.injuryTypes) : existing.injuryTypes || [],
    functionalDifficulties:
      input.functionalDifficulties !== undefined
        ? uniqStrings(input.functionalDifficulties)
        : existing.functionalDifficulties || [],
    dailyDifficultyLevel:
      input.dailyDifficultyLevel !== undefined
        ? input.dailyDifficultyLevel === null || input.dailyDifficultyLevel === ''
          ? null
          : Math.max(1, Math.min(10, Number(input.dailyDifficultyLevel) || 1))
        : existing.dailyDifficultyLevel,
    primaryGoal: normalizeString(input.primaryGoal ?? existing.primaryGoal),
    helpNeeds:
      input.helpNeeds !== undefined ? uniqStrings(input.helpNeeds) : existing.helpNeeds || [],
    injuryAreas:
      input.injuryAreas !== undefined ? uniqStrings(input.injuryAreas) : existing.injuryAreas || [],
    customInjuryArea: normalizeString(input.customInjuryArea ?? existing.customInjuryArea),
    hasExistingDisabilityPercent:
      input.hasExistingDisabilityPercent !== undefined
        ? normalizeBooleanOrNull(input.hasExistingDisabilityPercent)
        : existing.hasExistingDisabilityPercent,
    existingDisabilityPercent:
      input.existingDisabilityPercent !== undefined
        ? normalizeNullableNumber(input.existingDisabilityPercent)
        : existing.existingDisabilityPercent,
    committeePlannedDate: normalizeString(input.committeePlannedDate ?? existing.committeePlannedDate),
    militaryUnit: normalizeString(input.militaryUnit ?? existing.militaryUnit),
    dischargeDate: normalizeString(input.dischargeDate ?? existing.dischargeDate),
    supportType: normalizeString(input.supportType ?? existing.supportType),
    claimTrack: ['idf', 'btl', 'both', 'not_started'].includes(input.claimTrack)
      ? input.claimTrack
      : existing.claimTrack,
    uploadedDocumentIds:
      input.uploadedDocumentIds !== undefined
        ? uniqStrings(input.uploadedDocumentIds)
        : existing.uploadedDocumentIds || [],
    skippedUploadStep:
      input.skippedUploadStep !== undefined
        ? Boolean(input.skippedUploadStep)
        : Boolean(existing.skippedUploadStep),
    completedAt:
      input.completed === true
        ? existing.completedAt || nowIso()
        : input.completed === false
          ? ''
          : existing.completedAt,
    updatedAt: nowIso(),
  }
}

function normalizeCalendarEventPayload(input) {
  const eventType = ['doctor_visit', 'test', 'committee', 'treatment', 'consultation', 'other'].includes(
    input.eventType,
  )
    ? input.eventType
    : 'other'
  const status = ['planned', 'completed', 'canceled'].includes(input.status)
    ? input.status
    : 'planned'

  return {
    title: normalizeString(input.title),
    eventType,
    date: normalizeString(input.date),
    time: normalizeString(input.time),
    location: normalizeString(input.location),
    doctorName: normalizeString(input.doctorName),
    specialty: normalizeString(input.specialty),
    relatedBodyPart: normalizeString(input.relatedBodyPart),
    notes: normalizeString(input.notes),
    reminder: ['none', '1h', '3h', '1d'].includes(input.reminder) ? input.reminder : 'none',
    status,
    followUpNeeded: normalizeBooleanOrNull(input.followUpNeeded),
    followUpSummary: normalizeString(input.followUpSummary),
    resultDateEstimate: normalizeString(input.resultDateEstimate),
  }
}

function normalizeCommitteeChecklistItems(inputItems, existingItems = []) {
  const byId = new Map(existingItems.map((item) => [item.id, item]))
  return toArray(inputItems)
    .map((item) => {
      const id = normalizeString(item.id)
      if (!id) return null
      const prev = byId.get(id) || {}
      return {
        id,
        title: normalizeString(item.title ?? prev.title),
        category: normalizeString(item.category ?? prev.category),
        checked: item.checked !== undefined ? Boolean(item.checked) : Boolean(prev.checked),
        note: normalizeString(item.note ?? prev.note),
        updatedAt: nowIso(),
      }
    })
    .filter(Boolean)
}

function normalizeAlertPayload(input) {
  const severity = ['critical', 'important', 'info'].includes(input.severity)
    ? input.severity
    : 'info'
  return {
    title: normalizeString(input.title),
    message: normalizeString(input.message),
    severity,
    actionLabel: normalizeString(input.actionLabel),
    actionPath: normalizeString(input.actionPath),
    source: normalizeString(input.source) || 'manual',
    status: ['open', 'dismissed', 'resolved'].includes(input.status) ? input.status : 'open',
    dueDate: normalizeString(input.dueDate),
  }
}

function isCasePrepSupabaseEnabled() {
  return Boolean(USE_CASE_PREP_SUPABASE && supabaseAdmin)
}

function getCasePrepOwnerUserId(req) {
  const provided =
    normalizeString(req?.headers?.['x-case-prep-user-id']) ||
    normalizeString(req?.query?.ownerUserId) ||
    ''

  if (!provided) return DEFAULT_CASE_PREP_OWNER_USER_ID
  if (UUID_RE.test(provided)) return provided
  return DEFAULT_CASE_PREP_OWNER_USER_ID
}

function ensureArray(value) {
  return Array.isArray(value) ? value : []
}

function formatSupabaseDate(value) {
  if (!value) return ''
  const s = String(value)
  return s.length >= 10 ? s.slice(0, 10) : s
}

function formatSupabaseTime(value) {
  if (!value) return ''
  return String(value).slice(0, 5)
}

function parseMaybeDate(value) {
  const s = normalizeString(value)
  return s || null
}

function parseMaybeTime(value) {
  const s = normalizeString(value)
  return s || null
}

function mapProfileRowToLocal(row) {
  if (!row) return null
  return {
    claimantName: row.claimant_name || '',
    authority: row.authority || 'idf',
    hearingDate: formatSupabaseDate(row.hearing_date),
    injuryDate: formatSupabaseDate(row.injury_date),
    serviceType: row.service_type || '',
    injuryDescription: row.injury_description || '',
    unitName: row.unit_name || '',
    dischargeDate: formatSupabaseDate(row.discharge_date),
    claimStatus: row.claim_status || 'not_started',
    existingDisabilityPercent:
      row.existing_disability_percent === null || row.existing_disability_percent === undefined
        ? null
        : Number(row.existing_disability_percent),
    hasFamilySupport: row.has_family_support ?? null,
    hasRepresentation: row.has_representation ?? null,
    notes: row.notes || '',
    updatedAt: row.updated_at || '',
  }
}

function mapOnboardingRowToLocal(row) {
  if (!row) return null
  return {
    completed: Boolean(row.completed),
    currentStep: Number(row.current_step) || 1,
    personaStage: row.persona_stage || '',
    idNumber: row.id_number || '',
    birthDate: formatSupabaseDate(row.birth_date),
    ageYears:
      row.age_years === null || row.age_years === undefined ? null : Number(row.age_years),
    childrenCount:
      row.children_count === null || row.children_count === undefined
        ? null
        : Number(row.children_count),
    maritalStatus: row.marital_status || '',
    city: row.city || '',
    employmentStatus: row.employment_status || '',
    processStage: row.process_stage || '',
    injuryTypes: ensureArray(row.injury_types),
    functionalDifficulties: ensureArray(row.functional_difficulties),
    dailyDifficultyLevel:
      row.daily_difficulty_level === null || row.daily_difficulty_level === undefined
        ? null
        : Number(row.daily_difficulty_level),
    primaryGoal: row.primary_goal || '',
    helpNeeds: ensureArray(row.help_needs),
    injuryAreas: ensureArray(row.injury_areas),
    customInjuryArea: row.custom_injury_area || '',
    hasExistingDisabilityPercent: row.has_existing_disability_percent ?? null,
    existingDisabilityPercent:
      row.existing_disability_percent === null || row.existing_disability_percent === undefined
        ? null
        : Number(row.existing_disability_percent),
    committeePlannedDate: formatSupabaseDate(row.committee_planned_date),
    militaryUnit: row.military_unit || '',
    dischargeDate: formatSupabaseDate(row.discharge_date),
    supportType: row.support_type || '',
    claimTrack: row.claim_track || 'not_started',
    uploadedDocumentIds: ensureArray(row.uploaded_document_ids),
    skippedUploadStep: Boolean(row.skipped_upload_step),
    completedAt: row.completed_at || '',
    updatedAt: row.updated_at || '',
  }
}

function mapDocumentRowToLocal(row) {
  return {
    id: row.id,
    title: row.title || '',
    fileName: row.file_name || row.title || '',
    type: '',
    category: row.category || '',
    specialty: row.specialty || '',
    documentDate: formatSupabaseDate(row.document_date),
    source: row.source || '',
    summaryText: row.summary_text || '',
    findings: row.findings || '',
    ocrStatus: row.processing_status === 'failed' ? 'failed' : 'completed',
    aiStatus: row.processing_status === 'failed' ? 'failed' : row.processing_status === 'manual' ? 'pending' : 'completed',
    analysisSummary: row.summary_text || row.findings || '',
    linkedTasks: [],
    linkedRegulations: [],
    bodyAreas: [],
    medicalFindings: [],
    evidenceStrength: '',
    tags: ensureArray(row.tags),
    processingStatus: row.processing_status || 'manual',
    file: row.file_path || row.file_name
      ? {
          originalName: row.file_name || '',
          storedName: row.file_name || '',
          mimeType: '',
          sizeBytes: null,
          relativePath: row.file_path || '',
        }
      : null,
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
  }
}

function mapBodyJournalRowToLocal(row) {
  return {
    id: row.id,
    bodyPart: row.body_part || '',
    symptomType: row.symptom_type || '',
    severity: Number(row.severity) || 0,
    bodySide: row.body_side || '',
    bodyView: row.body_view || '',
    timing: row.timing || '',
    frequency: ensureArray(row.frequency),
    painQualities: ensureArray(row.pain_qualities),
    neuroSymptoms: ensureArray(row.neuro_symptoms),
    functionalLimits: ensureArray(row.functional_limits),
    vascularSymptoms: ensureArray(row.vascular_symptoms),
    trigger: row.trigger || '',
    reliefFactors: row.relief_factors || '',
    duration: row.duration || '',
    trend: row.trend || '',
    note: row.note || '',
    affectsFunction: row.affects_function || '',
    attachments: ensureArray(row.attachments),
    occurredAt: row.occurred_at || '',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
  }
}

function mapTaskRowToLocal(row) {
  return {
    id: row.id,
    title: row.title || '',
    description: row.description || '',
    status: row.status || 'todo',
    priority: row.priority || 'medium',
    taskType: row.task_type || 'other',
    origin: row.origin || 'manual',
    relatedBodyPart: row.related_body_part || '',
    sourceCategory: row.source_category || '',
    regulationHint: row.regulation_hint || '',
    dueDate: formatSupabaseDate(row.due_date),
    linkedEventId: row.linked_event_id || '',
    notes: row.notes || '',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
  }
}

function mapCalendarEventRowToLocal(row) {
  return {
    id: row.id,
    title: row.title || '',
    eventType: row.event_type || 'other',
    date: formatSupabaseDate(row.event_date),
    time: formatSupabaseTime(row.event_time),
    location: row.location || '',
    doctorName: row.doctor_name || '',
    specialty: row.specialty || '',
    relatedBodyPart: row.related_body_part || '',
    notes: row.notes || '',
    reminder: row.reminder || 'none',
    status: row.status || 'planned',
    followUpNeeded: row.follow_up_needed ?? null,
    followUpSummary: row.follow_up_summary || '',
    resultDateEstimate: formatSupabaseDate(row.result_date_estimate),
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
  }
}

function mapAlertRowToLocal(row) {
  return {
    id: row.id,
    title: row.title || '',
    message: row.message || '',
    severity: row.severity || 'info',
    actionLabel: row.action_label || '',
    actionPath: row.action_path || '',
    source: row.source || 'manual',
    status: row.status || 'open',
    dueDate: formatSupabaseDate(row.due_date),
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || '',
  }
}

function toSupabaseProfileRow(ownerUserId, profile, existingRowId = null) {
  return {
    ...(existingRowId ? { id: existingRowId } : {}),
    owner_user_id: ownerUserId,
    claimant_name: profile.claimantName || '',
    authority: ['idf', 'btl'].includes(profile.authority) ? profile.authority : 'idf',
    hearing_date: parseMaybeDate(profile.hearingDate),
    injury_date: parseMaybeDate(profile.injuryDate),
    service_type: profile.serviceType || '',
    injury_description: profile.injuryDescription || '',
    unit_name: profile.unitName || '',
    discharge_date: parseMaybeDate(profile.dischargeDate),
    claim_status: ['idf', 'btl', 'both', 'not_started'].includes(profile.claimStatus)
      ? profile.claimStatus
      : 'not_started',
    existing_disability_percent: normalizeNullableNumber(profile.existingDisabilityPercent),
    has_family_support: normalizeBooleanOrNull(profile.hasFamilySupport),
    has_representation: normalizeBooleanOrNull(profile.hasRepresentation),
    notes: profile.notes || '',
    updated_at: nowIso(),
  }
}

function toSupabaseOnboardingRow(ownerUserId, profileId, onboarding, existingRowId = null) {
  return {
    ...(existingRowId ? { id: existingRowId } : {}),
    owner_user_id: ownerUserId,
    case_profile_id: profileId,
    completed: Boolean(onboarding.completed),
    current_step: Math.max(1, Math.min(9, Number(onboarding.currentStep) || 1)),
    persona_stage: onboarding.personaStage || '',
    id_number: onboarding.idNumber || '',
    birth_date: parseMaybeDate(onboarding.birthDate),
    age_years: normalizeNullableNumber(onboarding.ageYears),
    children_count: normalizeNullableNumber(onboarding.childrenCount),
    marital_status: onboarding.maritalStatus || '',
    city: onboarding.city || '',
    employment_status: onboarding.employmentStatus || '',
    process_stage: onboarding.processStage || '',
    injury_types: uniqStrings(onboarding.injuryTypes),
    functional_difficulties: uniqStrings(onboarding.functionalDifficulties),
    daily_difficulty_level: normalizeNullableNumber(onboarding.dailyDifficultyLevel),
    primary_goal: onboarding.primaryGoal || '',
    help_needs: uniqStrings(onboarding.helpNeeds),
    injury_areas: uniqStrings(onboarding.injuryAreas),
    custom_injury_area: onboarding.customInjuryArea || '',
    has_existing_disability_percent: normalizeBooleanOrNull(onboarding.hasExistingDisabilityPercent),
    existing_disability_percent: normalizeNullableNumber(onboarding.existingDisabilityPercent),
    committee_planned_date: parseMaybeDate(onboarding.committeePlannedDate),
    military_unit: onboarding.militaryUnit || '',
    discharge_date: parseMaybeDate(onboarding.dischargeDate),
    support_type: onboarding.supportType || '',
    claim_track: ['idf', 'btl', 'both', 'not_started'].includes(onboarding.claimTrack)
      ? onboarding.claimTrack
      : 'not_started',
    uploaded_document_ids: uniqStrings(onboarding.uploadedDocumentIds),
    skipped_upload_step: Boolean(onboarding.skippedUploadStep),
    completed_at: onboarding.completed ? (onboarding.completedAt || nowIso()) : null,
    updated_at: nowIso(),
  }
}

function toSupabaseDocumentRow(ownerUserId, profileId, doc, existingId = null) {
  return {
    ...(existingId ? { id: existingId } : {}),
    owner_user_id: ownerUserId,
    case_profile_id: profileId,
    title: doc.title || '',
    category: doc.category || '',
    specialty: doc.specialty || '',
    document_date: parseMaybeDate(doc.documentDate),
    source: doc.source || '',
    summary_text: doc.summaryText || '',
    findings: doc.findings || '',
    processing_status:
      doc.processingStatus ||
      (normalizeString(doc.aiStatus).toLowerCase() === 'completed' ? 'ai_classified' : 'manual'),
    file_path: doc.file?.relativePath || null,
    file_name: doc.file?.originalName || null,
    tags: uniqStrings(doc.tags),
    updated_at: nowIso(),
  }
}

function toSupabaseBodyJournalRow(ownerUserId, profileId, entry, existingId = null) {
  return {
    ...(existingId ? { id: existingId } : {}),
    owner_user_id: ownerUserId,
    case_profile_id: profileId,
    body_part: entry.bodyPart || '',
    symptom_type: entry.symptomType || '',
    severity: Math.max(0, Math.min(10, Number(entry.severity) || 0)),
    body_side: entry.bodySide || '',
    body_view: entry.bodyView || '',
    timing: entry.timing || '',
    frequency: uniqStrings(entry.frequency),
    pain_qualities: uniqStrings(entry.painQualities),
    neuro_symptoms: uniqStrings(entry.neuroSymptoms),
    functional_limits: uniqStrings(entry.functionalLimits),
    vascular_symptoms: uniqStrings(entry.vascularSymptoms),
    trigger: entry.trigger || '',
    relief_factors: entry.reliefFactors || '',
    duration: entry.duration || '',
    trend: ['improved', 'worse', 'unchanged', ''].includes(entry.trend) ? entry.trend : '',
    note: entry.note || '',
    affects_function: entry.affectsFunction || '',
    attachments: toArray(entry.attachments),
    occurred_at: entry.occurredAt || nowIso(),
    updated_at: nowIso(),
  }
}

function toSupabaseTaskRow(ownerUserId, profileId, task, existingId = null) {
  return {
    ...(existingId ? { id: existingId } : {}),
    owner_user_id: ownerUserId,
    case_profile_id: profileId,
    title: task.title || '',
    description: task.description || '',
    status: ['todo', 'in_progress', 'done'].includes(task.status) ? task.status : 'todo',
    priority: ['low', 'medium', 'high'].includes(task.priority) ? task.priority : 'medium',
    task_type: task.taskType || 'other',
    origin: task.origin || 'manual',
    related_body_part: task.relatedBodyPart || '',
    source_category: task.sourceCategory || '',
    regulation_hint: task.regulationHint || '',
    due_date: parseMaybeDate(task.dueDate),
    linked_event_id: normalizeString(task.linkedEventId) || null,
    notes: task.notes || '',
    updated_at: nowIso(),
  }
}

function toSupabaseCalendarEventRow(ownerUserId, profileId, event, existingId = null) {
  return {
    ...(existingId ? { id: existingId } : {}),
    owner_user_id: ownerUserId,
    case_profile_id: profileId,
    title: event.title || '',
    event_type: event.eventType || 'other',
    event_date: parseMaybeDate(event.date),
    event_time: parseMaybeTime(event.time),
    location: event.location || '',
    doctor_name: event.doctorName || '',
    specialty: event.specialty || '',
    related_body_part: event.relatedBodyPart || '',
    notes: event.notes || '',
    reminder: event.reminder || 'none',
    status: event.status || 'planned',
    follow_up_needed: normalizeBooleanOrNull(event.followUpNeeded),
    follow_up_summary: event.followUpSummary || '',
    result_date_estimate: parseMaybeDate(event.resultDateEstimate),
    updated_at: nowIso(),
  }
}

function toSupabaseAlertRow(ownerUserId, profileId, alert, existingId = null) {
  return {
    ...(existingId ? { id: existingId } : {}),
    owner_user_id: ownerUserId,
    case_profile_id: profileId,
    title: alert.title || '',
    message: alert.message || '',
    severity: ['critical', 'important', 'info'].includes(alert.severity) ? alert.severity : 'info',
    action_label: alert.actionLabel || '',
    action_path: alert.actionPath || '',
    source: alert.source || 'manual',
    status: ['open', 'dismissed', 'resolved'].includes(alert.status) ? alert.status : 'open',
    due_date: parseMaybeDate(alert.dueDate),
    updated_at: nowIso(),
  }
}

function throwIfSupabaseError(result, context) {
  if (result?.error) {
    throw new Error(`${context}: ${result.error.message}`)
  }
  return result.data
}

function logSupabaseReadFallback(context, error) {
  const message = error instanceof Error ? error.message : String(error || '')
  console.warn(`[case-prep] supabase read fallback (${context}): ${message}`)
}

async function runSupabaseReadOrFallback(task, context, fallbackValue) {
  try {
    return await task()
  } catch (error) {
    logSupabaseReadFallback(context, error)
    return fallbackValue
  }
}

async function querySupabaseOrFallback(queryPromise, context, fallbackValue) {
  return runSupabaseReadOrFallback(async () => {
    const result = await queryPromise
    const data = throwIfSupabaseError(result, context)
    return data ?? fallbackValue
  }, context, fallbackValue)
}

function isSupabaseSchemaMismatchError(error) {
  const message = error instanceof Error ? error.message : String(error || '')
  return (
    message.includes('schema cache') ||
    message.includes('Could not find the') ||
    message.includes('column') && message.includes('case_onboarding_states')
  )
}

function isRecoverableSupabaseWriteError(error) {
  if (isSupabaseSchemaMismatchError(error)) return true
  const message = error instanceof Error ? error.message : String(error || '')
  return /fetch failed|network|timeout|timed out|econnreset|enotfound|socket hang up|failed to fetch/i.test(message)
}

async function getOrCreateSupabaseProfileRow(ownerUserId) {
  const found = await supabaseAdmin
    .from('case_profiles')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .order('created_at', { ascending: true })
    .limit(1)
  const rows = throwIfSupabaseError(found, 'load case_profiles')
  if (rows?.[0]) return rows[0]

  const inserted = await supabaseAdmin
    .from('case_profiles')
    .insert({
      owner_user_id: ownerUserId,
      claimant_name: '',
      authority: 'idf',
      notes: '',
      updated_at: nowIso(),
    })
    .select('*')
    .single()
  return throwIfSupabaseError(inserted, 'insert case_profile')
}

async function maybeLoadSupabaseProfileRow(ownerUserId) {
  const found = await supabaseAdmin
    .from('case_profiles')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .order('created_at', { ascending: true })
    .limit(1)
  const rows = throwIfSupabaseError(found, 'load case_profiles')
  return rows?.[0] || null
}

async function readCasePrepState(req) {
  if (!isCasePrepSupabaseEnabled()) {
    return readCasePrepDb()
  }

  const ownerUserId = getCasePrepOwnerUserId(req)
  const localDb = await readCasePrepDb()
  const [profileRow, onboardingData, docsData, bodyData, tasksData, calendarData, alertsData] =
    await Promise.all([
      runSupabaseReadOrFallback(
        () => maybeLoadSupabaseProfileRow(ownerUserId),
        'load case_profiles',
        null,
      ),
      querySupabaseOrFallback(
        supabaseAdmin
          .from('case_onboarding_states')
          .select('*')
          .eq('owner_user_id', ownerUserId)
          .order('created_at', { ascending: true })
          .limit(1),
        'load onboarding',
        [],
      ),
      querySupabaseOrFallback(
        supabaseAdmin
          .from('case_documents')
          .select('*')
          .eq('owner_user_id', ownerUserId)
          .order('created_at', { ascending: false }),
        'load documents',
        [],
      ),
      querySupabaseOrFallback(
        supabaseAdmin
          .from('case_body_journal_entries')
          .select('*')
          .eq('owner_user_id', ownerUserId)
          .order('occurred_at', { ascending: false }),
        'load body_journal',
        [],
      ),
      querySupabaseOrFallback(
        supabaseAdmin
          .from('case_tasks')
          .select('*')
          .eq('owner_user_id', ownerUserId)
          .order('updated_at', { ascending: false }),
        'load tasks',
        [],
      ),
      querySupabaseOrFallback(
        supabaseAdmin
          .from('case_calendar_events')
          .select('*')
          .eq('owner_user_id', ownerUserId)
          .order('event_date', { ascending: true }),
        'load calendar',
        [],
      ),
      querySupabaseOrFallback(
        supabaseAdmin
          .from('case_alerts')
          .select('*')
          .eq('owner_user_id', ownerUserId)
          .order('updated_at', { ascending: false }),
        'load alerts',
        [],
      ),
    ])

  const profile = mapProfileRowToLocal(profileRow) || localDb.caseProfile
  const onboarding = mapOnboardingRowToLocal(onboardingData?.[0]) || localDb.onboarding

  return {
    ...localDb,
    caseProfile: profile,
    onboarding,
    documents: (docsData || []).map(mapDocumentRowToLocal),
    bodyJournal: (bodyData || []).map(mapBodyJournalRowToLocal),
    tasks: (tasksData || []).map(mapTaskRowToLocal),
    calendarEvents: (calendarData || []).map(mapCalendarEventRowToLocal),
    alerts: (alertsData || []).map(mapAlertRowToLocal),
  }
}

function serializeTaskForClient(task) {
  const normalized = normalizeTaskRecord(task)
  return {
    ...normalized,
    description: normalized.shortDescription,
    taskType: normalized.legacy.taskType,
    origin: normalized.legacy.origin,
    relatedBodyPart: normalized.legacy.relatedBodyPart,
    regulationHint: normalized.legacy.regulationHint || normalized.relatedRegulationId,
    sourceCategory: normalized.legacy.sourceCategory,
    linkedEventId: normalized.legacy.linkedEventId,
    notes: normalized.legacy.notes,
  }
}

const DOCUMENT_BODY_AREA_RULES = [
  { label: 'ראש', tokens: ['ראש', 'גולגולת'] },
  { label: 'צוואר', tokens: ['צוואר', 'עורף'] },
  { label: 'גב', tokens: ['גב', 'עמוד שדרה', 'גב תחתון', 'גב עליון', 'מותן'] },
  { label: 'כתף', tokens: ['כתף'] },
  { label: 'יד', tokens: ['יד', 'כף יד', 'אצבע', 'מרפק', 'אמה', 'שורש כף היד'] },
  { label: 'ברך', tokens: ['ברך'] },
  { label: 'רגל', tokens: ['רגל', 'ירך', 'שוק', 'קרסול', 'כף רגל'] },
]

function inferDocumentFileType(document = {}) {
  const mime = normalizeString(document?.file?.mimeType).toLowerCase()
  const originalName = normalizeString(document?.file?.originalName || document?.fileName || document?.title)
  const extension = path.extname(originalName).toLowerCase()
  if (mime === 'application/pdf' || extension === '.pdf') return 'PDF'
  if (mime === 'application/msword' || extension === '.doc') return 'DOC'
  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    extension === '.docx'
  ) {
    return 'DOCX'
  }
  if (mime === 'image/png' || extension === '.png') return 'PNG'
  if (mime === 'image/jpeg' || extension === '.jpg' || extension === '.jpeg') return 'JPG'
  return normalizeString(document?.type) || 'מסמך'
}

function splitDocumentInsights(text = '') {
  return uniqStrings(
    String(text || '')
      .split(/[\n•]+|(?<=[.!?])\s+/u)
      .map((item) => normalizeString(item))
      .filter((item) => item.length >= 4),
  )
}

function extractMedicalFindingsForDocument(document = {}) {
  const fromFindings = splitDocumentInsights(document.findings)
  const fromSummary = splitDocumentInsights(document.summaryText)
  const structured = document.structuredData && typeof document.structuredData === 'object' ? document.structuredData : {}
  const fromTags = toArray(document.tags)
    .map((tag) => normalizeString(tag))
    .filter((tag) => tag && !tag.startsWith('type:') && !tag.startsWith('folder:'))
  return uniqStrings([
    ...fromFindings,
    ...fromSummary,
    ...fromTags,
    ...toArray(structured.diagnoses),
    ...toArray(structured.objectiveFindings),
    ...toArray(structured.symptoms),
  ]).slice(0, 8)
}

function detectBodyAreasForDocument(document = {}) {
  const structured = document.structuredData && typeof document.structuredData === 'object' ? document.structuredData : {}
  const haystack = `${document.title || ''} ${document.category || ''} ${document.specialty || ''} ${document.summaryText || ''} ${document.findings || ''}`.toLowerCase()
  return uniqStrings([
    ...toArray(structured.bodyAreas),
    ...DOCUMENT_BODY_AREA_RULES.filter((rule) => rule.tokens.some((token) => haystack.includes(String(token).toLowerCase()))).map(
      (rule) => rule.label,
    ),
  ])
}

function normalizeOcrStatus(document = {}) {
  const direct = normalizeString(document.ocrStatus).toLowerCase()
  if (['pending', 'processing', 'completed', 'failed'].includes(direct)) return direct
  const processing = normalizeString(document.processingStatus).toLowerCase()
  if (processing.includes('failed')) return 'failed'
  if (processing.includes('ocr') && processing.includes('pending')) return 'pending'
  if (processing.includes('ocr') && processing.includes('process')) return 'processing'
  if (document.file || document.summaryText || document.findings) return 'completed'
  return 'pending'
}

function normalizeAiStatus(document = {}) {
  const direct = normalizeString(document.aiStatus).toLowerCase()
  if (['pending', 'analyzing', 'completed', 'failed'].includes(direct)) return direct
  const processing = normalizeString(document.processingStatus).toLowerCase()
  if (processing.includes('failed')) return 'failed'
  if (processing.includes('analyz')) return 'analyzing'
  if (processing.includes('ai_classified')) return 'completed'
  if (document.summaryText || document.findings || toArray(document.tags).length > 0) return 'completed'
  return 'pending'
}

function deriveDocumentStatusPresentation(document = {}) {
  const processing = normalizeString(document.processingStatus).toLowerCase()
  if (processing.includes('review')) {
    return { key: 'requires_review', label: 'דורש בדיקה' }
  }
  const ocrStatus = normalizeOcrStatus(document)
  const aiStatus = normalizeAiStatus(document)
  if (ocrStatus === 'failed' || aiStatus === 'failed') {
    return { key: 'error', label: 'שגיאה' }
  }
  if (ocrStatus === 'pending' || ocrStatus === 'processing' || aiStatus === 'analyzing') {
    return { key: 'processing', label: 'בתהליך OCR' }
  }
  const hasCoreAnalysis = Boolean(
    normalizeString(document.analysisSummary || document.summaryText || document.findings) ||
      toArray(document.medicalFindings).length > 0,
  )
  if (!hasCoreAnalysis) {
    return { key: 'missing_data', label: 'חסר מידע' }
  }
  return { key: 'analyzed', label: 'נותח' }
}

function buildDocumentsForClient(db) {
  const regulationMatches = toArray(db.regulationMatches)
  const tasks = toArray(db.tasks).filter((task) => isRuleBackedTaskForUi(task))
  const analyses = new Map(toArray(db.documentAnalyses).map((item) => [normalizeString(item.documentId), item]))
  const dedupedDocuments = new Map()

  for (const document of [...toArray(db.documents)].sort((a, b) =>
    String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')),
  )) {
    const signature = [
      normalizeString(document.title || document.file?.originalName || document.fileName),
      normalizeString(document.documentDate),
      normalizeString(document.summaryText),
      normalizeString(document.findings),
      normalizeString(document.file?.originalName),
    ]
      .map((item) => item.toLowerCase())
      .join('::')
    if (!dedupedDocuments.has(signature)) {
      dedupedDocuments.set(signature, document)
    }
  }

  return [...dedupedDocuments.values()].map((document) => {
    const documentId = normalizeString(document.id)
    const linkedRegulations = regulationMatches
      .filter((item) => toArray(item.relatedDocumentIds).includes(documentId))
      .map((item) => ({
        id: item.id,
        regulationId: item.regulationId,
        title: item.regulationTitle || item.domainLabel,
        authority: item.authority,
        description: item.description,
        evidenceStrength: item.evidenceStrength,
        matchLevel: item.matchLevel,
        confidence: item.confidence,
        sourceTitle: item.sourceTitle,
        sourceUrl: item.sourceUrl,
        requiredDocuments: toArray(item.requiredDocuments),
        missingRequiredDocuments: toArray(item.missingRequiredDocuments),
        missingItems: toArray(item.missingItems),
        severityLevel: item.severityLevel || '',
        severityMapping: item.severityMapping || {},
        nextAction: item.nextAction || '',
      }))
    const linkedTasks = tasks
      .filter((task) =>
        normalizeString(task.relatedDocumentId) === documentId ||
        normalizeString(task.sourceReferenceId) === documentId ||
        toArray(task.sourceReferenceIds).includes(documentId),
      )
      .map((task) => serializeTaskForClient(task))
    const analysis = analyses.get(documentId) || null
    const fallbackStructured = buildStructuredDocumentProfile({
      rawText: normalizeString(document.documentText || document.extractedText),
      suggested: {
        title: normalizeString(document.title),
        category: normalizeString(document.category),
        specialty: normalizeString(document.specialty),
        summaryText: normalizeString(document.summaryText),
        findings: normalizeString(document.findings),
        source: normalizeString(document.source),
      },
      ai: {
        confidence: Number(document.documentTypeConfidence || document.categoryConfidence || 0),
        category: normalizeString(document.category),
      },
      guidance: {
        missingEvidence: toArray(document.structuredData?.missingEvidence),
        recommendations: toArray(document.structuredData?.recommendations),
      },
    })
    const structuredData =
      document.structuredData && typeof document.structuredData === 'object'
        ? {
            ...fallbackStructured,
            ...document.structuredData,
            bodyAreas: uniqStrings([...toArray(fallbackStructured.bodyAreas), ...toArray(document.structuredData.bodyAreas)]),
            diagnoses: uniqStrings([...toArray(fallbackStructured.diagnoses), ...toArray(document.structuredData.diagnoses)]),
            symptoms: uniqStrings([...toArray(fallbackStructured.symptoms), ...toArray(document.structuredData.symptoms)]),
            objectiveFindings: uniqStrings([
              ...toArray(fallbackStructured.objectiveFindings),
              ...toArray(document.structuredData.objectiveFindings),
            ]),
            functionalImpact: uniqStrings([
              ...toArray(fallbackStructured.functionalImpact),
              ...toArray(document.structuredData.functionalImpact),
            ]),
            doctorPrepPrompts: uniqStrings([
              ...toArray(fallbackStructured.doctorPrepPrompts),
              ...toArray(document.structuredData.doctorPrepPrompts),
            ]),
            missingEvidence: uniqStrings([
              ...toArray(fallbackStructured.missingEvidence),
              ...toArray(document.structuredData.missingEvidence),
            ]),
            recommendations: uniqStrings([
              ...toArray(fallbackStructured.recommendations),
              ...toArray(document.structuredData.recommendations),
            ]),
            documentInsights: uniqStrings([
              ...toArray(fallbackStructured.documentInsights),
              ...toArray(document.structuredData.documentInsights),
            ]),
          }
        : fallbackStructured
    const medicalFindings = uniqStrings([
      ...toArray(document.medicalFindings),
      ...extractMedicalFindingsForDocument(document),
    ]).slice(0, 6)
    const detectedBodyAreas = uniqStrings([
      ...toArray(document.bodyAreas),
      ...detectBodyAreasForDocument(document),
      ...toArray(structuredData.bodyAreas),
    ]).slice(0, 6)
    const evidenceStrength =
      normalizeString(document.evidenceStrength) ||
      linkedRegulations[0]?.evidenceStrength ||
      (medicalFindings.length > 0 ? 'medium' : 'weak')
    const analysisSummary =
      normalizeString(document.analysisSummary) ||
      normalizeString(document.summaryText) ||
      medicalFindings[0] ||
      'המסמך הועלה למערכת אך עדיין אין מספיק מידע תמציתי להצגה.'
    const ocrStatus = normalizeOcrStatus(document)
    const aiStatus = normalizeAiStatus(document)
    const status = deriveDocumentStatusPresentation({
      ...document,
      analysisSummary,
      medicalFindings,
    })

    return {
      ...document,
      caseId: 'default-case',
      fileName:
        normalizeString(document.fileName) ||
        normalizeString(document.file?.originalName) ||
        normalizeString(document.title),
      type: inferDocumentFileType(document),
      uploadedAt: normalizeString(document.createdAt || document.updatedAt || document.documentDate),
      ocrStatus,
      aiStatus,
      analysisSummary,
      linkedTasks,
      linkedRegulations,
      medicalFindings,
      detectedBodyAreas,
      evidenceStrength,
      analysisId: analysis?.id || '',
      evidenceText: normalizeString(analysis?.evidenceText),
      hasFunctionalDescription: Boolean(analysis?.hasFunctionalDescription),
      documentText: normalizeString(document.documentText || document.extractedText),
      documentTypeConfidence:
        Number(document.documentTypeConfidence || structuredData.classificationConfidence || 0) || null,
      categoryConfidence: Number(document.categoryConfidence || structuredData.categoryConfidence || 0) || null,
      providerName: normalizeString(document.providerName || structuredData.providerName),
      doctorName: normalizeString(document.doctorName || structuredData.doctorName),
      laterality: normalizeString(document.laterality || structuredData.laterality),
      severityLabel: normalizeString(document.severityLabel || structuredData.severityLabel),
      medicalDomains: uniqStrings([...toArray(document.medicalDomains), ...toArray(structuredData.medicalDomains)]),
      diagnoses: uniqStrings([...toArray(document.diagnoses), ...toArray(structuredData.diagnoses)]),
      symptoms: uniqStrings([...toArray(document.symptoms), ...toArray(structuredData.symptoms)]),
      objectiveFindings: uniqStrings([
        ...toArray(document.objectiveFindings),
        ...toArray(structuredData.objectiveFindings),
      ]),
      functionalImpact: uniqStrings([
        ...toArray(document.functionalImpact),
        ...toArray(structuredData.functionalImpact),
      ]),
      recommendations: uniqStrings([
        ...toArray(document.recommendations),
        ...toArray(structuredData.recommendations),
      ]),
      doctorPrepPrompts: uniqStrings([
        ...toArray(document.doctorPrepPrompts),
        ...toArray(structuredData.doctorPrepPrompts),
      ]),
      missingEvidence: uniqStrings([
        ...toArray(document.missingEvidence),
        ...toArray(structuredData.missingEvidence),
        ...linkedRegulations.flatMap((item) => toArray(item.missingItems)),
      ]),
      structuredData,
      statusKey: status.key,
      statusLabel: status.label,
      sourceTransparency: 'מקור: מסמך שהועלה',
    }
  })
}

async function readComputedCasePrepState(req, triggerType = 'manual_recheck') {
  if (isCasePrepSupabaseEnabled()) {
    const db = structuredClone(await readCasePrepState(req))
    await recomputeCaseArtifacts(db, { triggerType })
    return db
  }

  return updateCasePrepDb(async (draft) => {
    await recomputeCaseArtifacts(draft, { triggerType })
  })
}

async function mutateComputedCasePrepState(req, triggerType, mutator) {
  if (isCasePrepSupabaseEnabled()) {
    const db = structuredClone(await readCasePrepState(req))
    if (typeof mutator === 'function') await mutator(db)
    await recomputeCaseArtifacts(db, { triggerType })
    return db
  }

  return updateCasePrepDb(async (draft) => {
    if (typeof mutator === 'function') await mutator(draft)
    await recomputeCaseArtifacts(draft, { triggerType })
  })
}

async function writeProfileSupabase(req, patch) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const current = await getOrCreateSupabaseProfileRow(ownerUserId)
  const nextLocal = normalizeProfilePatch(patch, mapProfileRowToLocal(current) || {})
  const row = toSupabaseProfileRow(ownerUserId, nextLocal, current.id)
  const updated = await supabaseAdmin.from('case_profiles').upsert(row, { onConflict: 'id' }).select('*').single()
  return mapProfileRowToLocal(throwIfSupabaseError(updated, 'upsert profile'))
}

async function writeOnboardingSupabase(req, patch) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const profileRow = await getOrCreateSupabaseProfileRow(ownerUserId)
  const existing = await supabaseAdmin
    .from('case_onboarding_states')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .order('created_at', { ascending: true })
    .limit(1)
  const existingRows = throwIfSupabaseError(existing, 'load onboarding for update')
  const currentLocal = mapOnboardingRowToLocal(existingRows?.[0]) || {}
  const nextLocal = normalizeOnboardingPatch(patch, currentLocal)
  const row = toSupabaseOnboardingRow(ownerUserId, profileRow.id, nextLocal, existingRows?.[0]?.id || null)
  const saved = await supabaseAdmin
    .from('case_onboarding_states')
    .upsert(row, { onConflict: 'id' })
    .select('*')
    .single()

  if (
    patch.claimantName !== undefined ||
    patch.injuryDate !== undefined ||
    patch.serviceType !== undefined ||
    patch.injuryDescription !== undefined ||
    patch.committeePlannedDate !== undefined ||
    patch.militaryUnit !== undefined ||
    patch.dischargeDate !== undefined ||
    patch.claimTrack !== undefined ||
    patch.existingDisabilityPercent !== undefined
  ) {
    await writeProfileSupabase(req, {
      claimantName: patch.claimantName,
      injuryDate: patch.injuryDate,
      serviceType: patch.serviceType,
      injuryDescription: patch.injuryDescription,
      hearingDate: patch.committeePlannedDate,
      unitName: patch.militaryUnit,
      dischargeDate: patch.dischargeDate,
      claimStatus: patch.claimTrack,
      existingDisabilityPercent: patch.existingDisabilityPercent,
    })
  }

  return mapOnboardingRowToLocal(throwIfSupabaseError(saved, 'upsert onboarding'))
}

async function createDocumentSupabase(req, payload, fileInfo = null) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const profileRow = await getOrCreateSupabaseProfileRow(ownerUserId)
  const localDoc = {
    ...payload,
    processingStatus: payload.processingStatus || (fileInfo ? 'uploaded_pending_ocr' : 'manual'),
    file: fileInfo,
  }
  const row = toSupabaseDocumentRow(ownerUserId, profileRow.id, localDoc)
  const inserted = await supabaseAdmin.from('case_documents').insert(row).select('*').single()
  return mapDocumentRowToLocal(throwIfSupabaseError(inserted, 'insert document'))
}

async function deleteDocumentSupabase(req, documentId) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const profile = await ensureSupabaseProfile(req)
  const deleted = await supabaseAdmin
    .from('case_documents')
    .delete()
    .eq('id', documentId)
    .eq('owner_user_id', ownerUserId)
    .eq('profile_id', profile.id)
    .select('id')
    .maybeSingle()
  if (deleted.error) {
    throw deleted.error
  }
  return deleted.data || null
}

async function createBodyEntrySupabase(req, payload) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const profileRow = await getOrCreateSupabaseProfileRow(ownerUserId)
  const row = toSupabaseBodyJournalRow(ownerUserId, profileRow.id, payload)
  const inserted = await supabaseAdmin
    .from('case_body_journal_entries')
    .insert(row)
    .select('*')
    .single()
  return mapBodyJournalRowToLocal(throwIfSupabaseError(inserted, 'insert body journal'))
}

async function deleteBodyEntrySupabase(req, id) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const deleted = await supabaseAdmin
    .from('case_body_journal_entries')
    .delete()
    .eq('id', id)
    .eq('owner_user_id', ownerUserId)
  throwIfSupabaseError(deleted, 'delete body journal')
}

async function createTaskSupabase(req, payload) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const profileRow = await getOrCreateSupabaseProfileRow(ownerUserId)
  const row = toSupabaseTaskRow(ownerUserId, profileRow.id, payload)
  const inserted = await supabaseAdmin.from('case_tasks').insert(row).select('*').single()
  return mapTaskRowToLocal(throwIfSupabaseError(inserted, 'insert task'))
}

async function createDocumentLocal(req, payload, fileInfo = null, activityDescription = '') {
  let created = null
  await mutateComputedCasePrepState(req, 'document_uploaded', (draft) => {
    created = {
      id: randomUUID(),
      ...payload,
      file: fileInfo,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    draft.documents.unshift(created)
    draft.activityLog = [
      {
        id: randomUUID(),
        type: 'document_uploaded',
        title: 'נותח מסמך חדש',
        description: activityDescription || created.title || 'מסמך רפואי',
        relatedDocumentId: created.id,
        sourceTransparency: 'מקור: מסמך שהועלה',
        createdAt: nowIso(),
      },
      {
        id: randomUUID(),
        type: 'ocr_completed',
        title: 'הושלם OCR למסמך',
        description: activityDescription || created.title || 'מסמך רפואי',
        relatedDocumentId: created.id,
        sourceTransparency: 'מקור: מסמך שהועלה',
        createdAt: nowIso(),
      },
      {
        id: randomUUID(),
        type: 'ai_analysis_completed',
        title: 'הושלם ניתוח AI למסמך',
        description: activityDescription || created.title || 'מסמך רפואי',
        relatedDocumentId: created.id,
        sourceTransparency: 'מבוסס על ניתוח פנימי בלבד',
        createdAt: nowIso(),
      },
      ...(Array.isArray(draft.activityLog) ? draft.activityLog : []),
    ].slice(0, 160)
  })
  return created
}

async function createBodyEntryLocal(req, payload) {
  let created = null
  await mutateComputedCasePrepState(req, 'body_map_entry_added', (draft) => {
    created = {
      id: randomUUID(),
      ...payload,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    draft.bodyJournal.unshift(created)
    draft.activityLog = [
      {
        id: randomUUID(),
        type: 'body_map_entry_added',
        title: 'עודכן דיווח במפת הגוף',
        description: `${created.bodyPart || 'אזור גוף'} · ${created.symptomType || 'סימפטום'} · עוצמה ${created.severity || 0}/10`,
        relatedBodyMapEntryId: created.id,
        sourceTransparency: 'מקור: דיווח במפת גוף',
        createdAt: nowIso(),
      },
      ...(Array.isArray(draft.activityLog) ? draft.activityLog : []),
    ].slice(0, 160)
  })
  return created
}

async function createTaskLocal(req, payload) {
  let created = null
  await mutateComputedCasePrepState(req, 'manual_recheck', (draft) => {
    created = {
      id: randomUUID(),
      ...payload,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    draft.tasks.unshift(created)
  })
  return serializeTaskForClient(created)
}

async function updateTaskSupabase(req, id, patch) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const currentQ = await supabaseAdmin
    .from('case_tasks')
    .select('*')
    .eq('id', id)
    .eq('owner_user_id', ownerUserId)
    .limit(1)
  const currentRows = throwIfSupabaseError(currentQ, 'load task')
  const current = currentRows?.[0]
  if (!current) return null
  const currentLocal = mapTaskRowToLocal(current)
  const nextLocal = { ...currentLocal, ...normalizeTaskPayload({ ...currentLocal, ...patch }) }
  const row = toSupabaseTaskRow(ownerUserId, current.case_profile_id, nextLocal, id)
  const updated = await supabaseAdmin
    .from('case_tasks')
    .upsert(row, { onConflict: 'id' })
    .select('*')
    .single()
  return mapTaskRowToLocal(throwIfSupabaseError(updated, 'update task'))
}

async function deleteTaskSupabase(req, id) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const deleted = await supabaseAdmin.from('case_tasks').delete().eq('id', id).eq('owner_user_id', ownerUserId)
  throwIfSupabaseError(deleted, 'delete task')
}

async function createCalendarEventSupabase(req, payload) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const profileRow = await getOrCreateSupabaseProfileRow(ownerUserId)
  const row = toSupabaseCalendarEventRow(ownerUserId, profileRow.id, payload)
  const inserted = await supabaseAdmin.from('case_calendar_events').insert(row).select('*').single()
  const saved = mapCalendarEventRowToLocal(throwIfSupabaseError(inserted, 'insert calendar event'))
  if (saved.eventType === 'committee' && saved.date) {
    await writeProfileSupabase(req, { hearingDate: saved.date })
  }
  return saved
}

async function updateCalendarEventSupabase(req, id, patch) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const currentQ = await supabaseAdmin
    .from('case_calendar_events')
    .select('*')
    .eq('id', id)
    .eq('owner_user_id', ownerUserId)
    .limit(1)
  const currentRows = throwIfSupabaseError(currentQ, 'load calendar event')
  const current = currentRows?.[0]
  if (!current) return null
  const currentLocal = mapCalendarEventRowToLocal(current)
  const nextLocal = { ...currentLocal, ...normalizeCalendarEventPayload({ ...currentLocal, ...patch }) }
  const row = toSupabaseCalendarEventRow(ownerUserId, current.case_profile_id, nextLocal, id)
  const updated = await supabaseAdmin
    .from('case_calendar_events')
    .upsert(row, { onConflict: 'id' })
    .select('*')
    .single()
  const saved = mapCalendarEventRowToLocal(throwIfSupabaseError(updated, 'update calendar event'))
  if (saved.eventType === 'committee' && saved.date) {
    await writeProfileSupabase(req, { hearingDate: saved.date })
  }
  return saved
}

async function deleteCalendarEventSupabase(req, id) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const deleted = await supabaseAdmin
    .from('case_calendar_events')
    .delete()
    .eq('id', id)
    .eq('owner_user_id', ownerUserId)
  throwIfSupabaseError(deleted, 'delete calendar event')
}

async function createAlertSupabase(req, payload) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const profileRow = await getOrCreateSupabaseProfileRow(ownerUserId)
  const row = toSupabaseAlertRow(ownerUserId, profileRow.id, payload)
  const inserted = await supabaseAdmin.from('case_alerts').insert(row).select('*').single()
  return mapAlertRowToLocal(throwIfSupabaseError(inserted, 'insert alert'))
}

async function updateAlertSupabase(req, id, patch) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const currentQ = await supabaseAdmin
    .from('case_alerts')
    .select('*')
    .eq('id', id)
    .eq('owner_user_id', ownerUserId)
    .limit(1)
  const currentRows = throwIfSupabaseError(currentQ, 'load alert')
  const current = currentRows?.[0]
  if (!current) return null
  const currentLocal = mapAlertRowToLocal(current)
  const nextLocal = { ...currentLocal, ...normalizeAlertPayload({ ...currentLocal, ...patch }) }
  const row = toSupabaseAlertRow(ownerUserId, current.case_profile_id, nextLocal, id)
  const updated = await supabaseAdmin.from('case_alerts').upsert(row, { onConflict: 'id' }).select('*').single()
  return mapAlertRowToLocal(throwIfSupabaseError(updated, 'update alert'))
}

async function deleteAlertSupabase(req, id) {
  const ownerUserId = getCasePrepOwnerUserId(req)
  const deleted = await supabaseAdmin.from('case_alerts').delete().eq('id', id).eq('owner_user_id', ownerUserId)
  throwIfSupabaseError(deleted, 'delete alert')
}

async function seedSupabaseFromLocalState(req, seeded) {
  if (!isCasePrepSupabaseEnabled()) return
  const ownerUserId = getCasePrepOwnerUserId(req)
  const profileRow = await getOrCreateSupabaseProfileRow(ownerUserId)

  await supabaseAdmin
    .from('case_profiles')
    .upsert(toSupabaseProfileRow(ownerUserId, seeded.caseProfile, profileRow.id), { onConflict: 'id' })

  await writeOnboardingSupabase(req, seeded.onboarding || {})

  const current = await readCasePrepState(req)

  if ((current.documents || []).length === 0 && (seeded.documents || []).length > 0) {
    const rows = seeded.documents.map((doc) => toSupabaseDocumentRow(ownerUserId, profileRow.id, doc, null))
    const result = await supabaseAdmin.from('case_documents').insert(rows)
    throwIfSupabaseError(result, 'seed documents')
  }

  if ((current.bodyJournal || []).length === 0 && (seeded.bodyJournal || []).length > 0) {
    const rows = seeded.bodyJournal.map((entry) =>
      toSupabaseBodyJournalRow(ownerUserId, profileRow.id, entry, null),
    )
    const result = await supabaseAdmin.from('case_body_journal_entries').insert(rows)
    throwIfSupabaseError(result, 'seed body journal')
  }

  if ((current.tasks || []).length === 0 && (seeded.tasks || []).length > 0) {
    const rows = seeded.tasks.map((task) => toSupabaseTaskRow(ownerUserId, profileRow.id, task, null))
    const result = await supabaseAdmin.from('case_tasks').insert(rows)
    throwIfSupabaseError(result, 'seed tasks')
  }

  if ((current.calendarEvents || []).length === 0 && (seeded.calendarEvents || []).length > 0) {
    const rows = seeded.calendarEvents.map((event) =>
      toSupabaseCalendarEventRow(ownerUserId, profileRow.id, event, null),
    )
    const result = await supabaseAdmin.from('case_calendar_events').insert(rows)
    throwIfSupabaseError(result, 'seed calendar')
  }

  const currentManualAlerts = (current.alerts || []).filter((x) => x.source !== 'system')
  const seedAlerts = (seeded.alerts || []).filter((x) => x.source !== 'system')
  if (currentManualAlerts.length === 0 && seedAlerts.length > 0) {
    const rows = seedAlerts.map((alert) => toSupabaseAlertRow(ownerUserId, profileRow.id, alert, null))
    const result = await supabaseAdmin.from('case_alerts').insert(rows)
    throwIfSupabaseError(result, 'seed alerts')
  }
}

function collectEvidenceText(db) {
  const docsText = db.documents
    .map((doc) =>
      [
        doc.title,
        doc.category,
        doc.specialty,
        doc.summaryText,
        doc.findings,
        ...(doc.tags || []),
      ]
        .filter(Boolean)
        .join(' '),
    )
    .join('\n')

  const journalText = db.bodyJournal
    .map((entry) =>
      [
        entry.bodyPart,
        entry.symptomType,
        entry.timing,
        entry.trigger,
        entry.duration,
        entry.note,
        entry.affectsFunction,
      ]
        .filter(Boolean)
        .join(' '),
    )
    .join('\n')

  return `${docsText}\n${journalText}`.toLowerCase()
}

function inferRelevantCategoryIds(db) {
  const evidenceText = collectEvidenceText(db)
  const categoryIds = new Set()

  for (const rule of CATEGORY_RULES) {
    if (rule.triggers.some((trigger) => evidenceText.includes(trigger.toLowerCase()))) {
      categoryIds.add(rule.id)
    }
  }

  for (const entry of db.bodyJournal) {
    for (const categoryId of BODY_PART_TO_CATEGORIES[entry.bodyPart] || []) {
      categoryIds.add(categoryId)
    }
  }

  return [...categoryIds]
}

function inferRuleForDocument(doc) {
  const categoryText = normalizeString(doc?.category).toLowerCase()
  if (categoryText) {
    const byCategory = CATEGORY_RULES.find((rule) =>
      categoryText.includes(normalizeString(rule.label).toLowerCase()),
    )
    if (byCategory) return byCategory
  }

  const evidence = [
    doc?.title,
    doc?.category,
    doc?.specialty,
    doc?.summaryText,
    doc?.findings,
    ...(toArray(doc?.tags) || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  return (
    CATEGORY_RULES.find((rule) =>
      rule.triggers.some((trigger) => evidence.includes(normalizeString(trigger).toLowerCase())),
    ) || null
  )
}

async function buildRelatedOfficialGuidanceForAnalysis(docs = [], claimTrack = 'not_started') {
  const normalizedTrack = normalizeClaimTrack(claimTrack)
  const query = uniqStrings(
    toArray(docs)
      .flatMap((doc) => [
        doc?.category,
        doc?.specialty,
        doc?.title,
        ...(toArray(doc?.tags) || []),
      ])
      .map((item) => normalizeString(item))
      .filter(Boolean),
  )
    .slice(0, 16)
    .join(' ')

  if (!query) return []

  const allowedOrgs =
    normalizedTrack === 'idf'
      ? new Set(['mod_rehab', 'mod', 'gov', 'health_ministry', 'nevo'])
      : normalizedTrack === 'btl'
        ? new Set(['btl', 'gov', 'health_ministry', 'nevo'])
        : new Set(['mod_rehab', 'mod', 'btl', 'gov', 'health_ministry', 'nevo'])

  const result = await searchOfficialKnowledge({
    query,
    limit: 8,
  }).catch(() => ({ items: [] }))

  return toArray(result?.items)
    .filter((item) => allowedOrgs.has(String(item.sourceOrg || '').toLowerCase()))
    .slice(0, 6)
    .map((item) => ({
      title: item.title,
      summary: item.summary || '',
      sourceUrl: item.url,
      sourceOrg: mapSourceOrgLabel(item.sourceOrg),
      confidenceScore: Number(item.confidenceScore || 0),
    }))
}

async function buildAnalysisEngineSnapshot(db, claimTrack = 'not_started') {
  const docs = toArray(db?.documents)
  const now = nowIso()
  if (docs.length === 0) {
    return {
      lastRunAt: now,
      mappedDocuments: 0,
      references: [],
      claimTrack: normalizeClaimTrack(claimTrack),
      relatedOfficialGuidance: [],
    }
  }

  const docToRule = docs
    .map((doc) => ({ doc, rule: inferRuleForDocument(doc) }))
    .filter((row) => row.rule)

  if (docToRule.length === 0) {
    return {
      lastRunAt: now,
      mappedDocuments: 0,
      references: [],
      claimTrack: normalizeClaimTrack(claimTrack),
      relatedOfficialGuidance: await buildRelatedOfficialGuidanceForAnalysis(docs, claimTrack),
    }
  }

  const uniqueRules = [...new Set(docToRule.map((row) => row.rule.id))]
  const regulationByRuleId = new Map()

  for (const ruleId of uniqueRules) {
    const rule = CATEGORY_RULES.find((item) => item.id === ruleId)
    if (!rule) continue
    try {
      const regulationMatch = await searchLocalRegulation(rule.regulationQuery, { limit: 1 })
      const first = regulationMatch?.results?.[0] || null
      if (!first) continue
      regulationByRuleId.set(ruleId, {
        regulationId: first.id || '',
        regulationTitle: first.title || rule.regulationQuery,
        snippet: first.snippet || '',
      })
    } catch {
      // Keep snapshot generation resilient even if regulation search fails.
    }
  }

  const references = docToRule.slice(0, 24).map(({ doc, rule }) => {
    const regulation = regulationByRuleId.get(rule.id) || null
    return {
      documentId: doc.id,
      documentTitle: doc.title || 'מסמך רפואי',
      sourceCategory: doc.category || rule.label,
      regulationId: regulation?.regulationId || '',
      regulationTitle: regulation?.regulationTitle || `סעיף בתחום ${rule.label}`,
      regulationSnippet: regulation?.snippet || '',
    }
  })

  return {
    lastRunAt: now,
    mappedDocuments: references.length,
    references,
    claimTrack: normalizeClaimTrack(claimTrack),
    relatedOfficialGuidance: await buildRelatedOfficialGuidanceForAnalysis(docs, claimTrack),
  }
}

function hasOpenSimilarTask(db, titleFragment) {
  const needle = titleFragment.toLowerCase()
  return db.tasks.some(
    (task) =>
      task.status !== 'done' &&
      String(task.title || '')
        .toLowerCase()
        .includes(needle),
  )
}

async function buildAutoTasks(db, claimTrack = 'not_started') {
  const evidenceText = collectEvidenceText(db)
  const relevantIds = inferRelevantCategoryIds(db)
  const generated = []
  const trackHint =
    claimTrack === 'idf'
      ? 'התאם/י את המסמך לניסוח הנהוג באגף השיקום.'
      : claimTrack === 'btl'
        ? 'התאם/י את המסמך לניסוח הנהוג בוועדות ביטוח לאומי.'
        : ''

  for (const rule of CATEGORY_RULES.filter((item) => relevantIds.includes(item.id))) {
    for (const evidence of rule.requiredEvidence) {
      const hits = evidence.patterns.filter((pattern) =>
        evidenceText.includes(pattern.toLowerCase()),
      )
      const enoughCoverage = hits.length >= Math.min(2, evidence.patterns.length)

      if (!enoughCoverage) {
        const regulationMatch = await searchLocalRegulation(rule.regulationQuery, {
          limit: 1,
        })
        const regulationHint = regulationMatch.results?.[0]?.snippet || ''
        const title = `השלמת תיעוד ${rule.label}: ${evidence.label}`

        if (hasOpenSimilarTask(db, title)) {
          continue
        }

        generated.push({
          id: randomUUID(),
          title,
          description: `${rule.taskTemplate} חסר כרגע תיעוד מספק בנושא: ${evidence.label}.${trackHint ? ` ${trackHint}` : ''}`,
          status: 'todo',
          priority: 'high',
          origin: 'auto_rule_engine',
          relatedBodyPart: '',
          sourceCategory: rule.label,
          regulationHint,
          createdAt: nowIso(),
          updatedAt: nowIso(),
        })
      }
    }
  }

  // Additional symptom-driven tasks for high severity entries in the last 30 days.
  const recentEntries = db.bodyJournal.filter((entry) => {
    const ts = Date.parse(entry.occurredAt || '')
    if (Number.isNaN(ts)) return false
    return Date.now() - ts <= 30 * 24 * 60 * 60 * 1000
  })

  for (const entry of recentEntries) {
    if (Number(entry.severity) < 7) {
      continue
    }
    const title = `תיעוד רפואי מעודכן עבור ${entry.bodyPart}`
    if (hasOpenSimilarTask(db, title)) {
      continue
    }
    generated.push({
      id: randomUUID(),
      title,
      description:
        `דיווחת על ${entry.symptomType || 'פגיעה'} בעוצמה ${entry.severity}/10 ב-${entry.bodyPart}. ` +
        `מומלץ לקבוע ביקור רופא ולבקש תיעוד אובייקטיבי, חומרה, השפעה תפקודית וממצאי בדיקה.${trackHint ? ` ${trackHint}` : ''}`,
      status: 'todo',
      priority: entry.severity >= 9 ? 'high' : 'medium',
      origin: 'auto_body_journal',
      relatedBodyPart: entry.bodyPart,
      sourceCategory: '',
      regulationHint: '',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    })
  }

  return generated
}

function computeOverview(db) {
  const normalizedTasks = toArray(db.tasks).map((task) => normalizeTaskRecord(task))
  const openTasks = normalizedTasks.filter((task) => !['completed', 'not_relevant'].includes(task.status))
  const doneTasks = normalizedTasks.filter((task) => task.status === 'completed')

  return {
    counts: {
      documents: db.documents.length,
      bodyJournalEntries: db.bodyJournal.length,
      tasksOpen: openTasks.length,
      tasksDone: doneTasks.length,
    },
    recentDocuments: [...db.documents]
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 5),
    recentBodyJournal: [...db.bodyJournal]
      .sort((a, b) => String(b.occurredAt || '').localeCompare(String(a.occurredAt || '')))
      .slice(0, 8),
    tasks: [...normalizedTasks]
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
      .slice(0, 12),
  }
}

function getUpcomingCommitteeEvent(db) {
  const now = Date.now()
  const events = (db.calendarEvents || [])
    .filter((event) => event.eventType === 'committee' && event.status !== 'canceled')
    .map((event) => {
      const dt = Date.parse(
        [event.date, event.time || '09:00']
          .filter(Boolean)
          .join('T'),
      )
      return { event, ts: dt }
    })
    .filter((row) => !Number.isNaN(row.ts) && row.ts >= now)
    .sort((a, b) => a.ts - b.ts)
  return events[0]?.event || null
}

function toDateOnlyIso(daysFromNow) {
  const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000)
  return d.toISOString().slice(0, 10)
}

function daysUntilDate(dateValue) {
  if (!dateValue) return null
  const target = Date.parse(dateValue)
  if (Number.isNaN(target)) return null
  return Math.ceil((target - Date.now()) / (24 * 60 * 60 * 1000))
}

function getDaysSince(dateValue) {
  const ts = Date.parse(dateValue || '')
  if (Number.isNaN(ts)) return null
  return Math.floor((Date.now() - ts) / (24 * 60 * 60 * 1000))
}

function getLastBodyJournalDate(db) {
  const sorted = [...db.bodyJournal].sort((a, b) =>
    String(b.occurredAt || '').localeCompare(String(a.occurredAt || '')),
  )
  return sorted[0]?.occurredAt || ''
}

function ensureCommitteeChecklist(db) {
  const existing = Array.isArray(db.committeePrep?.checklist) ? db.committeePrep.checklist : []
  const map = new Map(existing.map((item) => [item.id, item]))
  return DEFAULT_COMMITTEE_CHECKLIST.map((base) => {
    const prev = map.get(base.id) || {}
    return {
      id: base.id,
      title: prev.title || base.title,
      category: prev.category || base.category,
      checked: Boolean(prev.checked),
      note: normalizeString(prev.note),
      updatedAt: prev.updatedAt || '',
    }
  })
}

function computeCommitteeChecklistStatus(db) {
  const checklist = ensureCommitteeChecklist(db)
  const lastSymptomDays = getDaysSince(getLastBodyJournalDate(db))
  const openHighTasks = toArray(db.tasks)
    .map((task) => normalizeTaskRecord(task))
    .filter((task) => !['completed', 'not_relevant'].includes(task.status) && task.priority === 'high')
  const committeeEvent = getUpcomingCommitteeEvent(db)

  const autoHints = {
    docs_uploaded: db.documents.length > 0 ? `יש ${db.documents.length} מסמכים` : 'עדיין אין מסמכים',
    critical_gaps:
      openHighTasks.length === 0
        ? 'אין משימות בעדיפות גבוהה פתוחות'
        : `יש ${openHighTasks.length} משימות בעדיפות גבוהה`,
    symptoms_recent:
      lastSymptomDays === null
        ? 'לא עודכנו תסמינים עדיין'
        : lastSymptomDays <= 7
          ? `עודכן לפני ${lastSymptomDays} ימים`
          : `עודכן לפני ${lastSymptomDays} ימים`,
    arrival_planned:
      committeeEvent && committeeEvent.location
        ? `מיקום הוועדה הוגדר: ${committeeEvent.location}`
        : 'לא הוגדר אירוע ועדה עם מיקום',
  }

  return checklist.map((item) => ({
    ...item,
    autoHint: autoHints[item.id] || '',
  }))
}

function normalizeCommitteeCompare(value) {
  return normalizeString(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)))
}

function snippetText(value, max = 90) {
  const normalized = normalizeString(value)
  if (normalized.length <= max) return normalized
  return `${normalized.slice(0, Math.max(0, max - 1)).trim()}…`
}

function mapCommitteeStageStatus(isComplete, hasProgress) {
  if (isComplete) return 'הושלם'
  if (hasProgress) return 'בתהליך'
  return 'חסר'
}

function mapQuestionConfidenceLabel(score) {
  if (score >= 0.8) return 'גבוהה'
  if (score >= 0.55) return 'בינונית'
  return 'נמוכה'
}

function buildCommitteeQuestionId(sourceType, sourceReferenceId, questionText, bodyArea = '') {
  const seed = [sourceType, sourceReferenceId, bodyArea, questionText]
    .map((item) => normalizeCommitteeCompare(item))
    .filter(Boolean)
    .join('-')
    .slice(0, 120)
  return `committee-question-${seed || randomUUID()}`
}

function buildCommitteeItemId(prefix, parts = []) {
  const seed = toArray(parts)
    .map((item) => normalizeCommitteeCompare(item))
    .filter(Boolean)
    .join('-')
    .slice(0, 120)
  return `${prefix}-${seed || randomUUID()}`
}

function getOpenCommitteeTasks(db) {
  return toArray(db.tasks)
    .map((task) => normalizeTaskRecord(task))
    .filter((task) => isRuleBackedTaskForUi(task))
    .filter((task) => !['completed', 'not_relevant'].includes(task.status))
}

function getCommitteeDocumentBank(db) {
  return buildDocumentsForClient(db)
}

function getPrimaryBodyAreaLabel(entry = null) {
  if (!entry || typeof entry !== 'object') return ''
  return normalizeString(entry.bodyPart || entry.relatedBodyPart || entry.area || '')
}

function findSupportingDocumentsForArea(documents = [], bodyArea = '') {
  const normalizedArea = normalizeCommitteeCompare(bodyArea)
  if (!normalizedArea) return []
  return toArray(documents).filter((document) => {
    const haystack = normalizeCommitteeCompare([
      document.title,
      document.fileName,
      document.category,
      document.analysisSummary,
      ...(toArray(document.medicalFindings) || []),
      ...(toArray(document.detectedBodyAreas) || []),
    ].join(' '))
    return haystack.includes(normalizedArea)
  })
}

function buildCommitteeQuestion({
  caseId,
  sourceType,
  sourceReferenceId,
  bodyArea = '',
  regulationId = '',
  questionText,
  whyGenerated,
  relevanceConfidence = 0.6,
  relatedEvidence = [],
} = {}) {
  const confidence = Math.max(0.1, Math.min(0.98, Number(relevanceConfidence) || 0.1))
  return {
    id: buildCommitteeQuestionId(sourceType, sourceReferenceId, questionText, bodyArea),
    caseId,
    sourceType: normalizeString(sourceType) || 'internal_analysis',
    sourceReferenceId: normalizeString(sourceReferenceId),
    bodyArea: normalizeString(bodyArea),
    regulationId: normalizeString(regulationId),
    questionText: normalizeString(questionText),
    whyGenerated: normalizeString(whyGenerated),
    relevanceConfidence: Number(confidence.toFixed(2)),
    relevanceLabel: mapQuestionConfidenceLabel(confidence),
    relatedEvidence: toArray(relatedEvidence)
      .map((item) => ({
        id: normalizeString(item.id || item.documentId || item.regulationId || item.taskId),
        label: normalizeString(item.label || item.title || item.name),
        type: normalizeString(item.type || item.sourceType || 'source'),
      }))
      .filter((item) => item.label),
    createdAt: nowIso(),
  }
}

function dedupeCommitteeQuestions(items = []) {
  const unique = new Map()
  for (const item of toArray(items)) {
    if (!item?.questionText) continue
    const key = [
      normalizeCommitteeCompare(item.questionText),
      normalizeCommitteeCompare(item.bodyArea),
      normalizeCommitteeCompare(item.sourceType),
      normalizeCommitteeCompare(item.sourceReferenceId),
    ].join('::')
    if (!unique.has(key)) {
      unique.set(key, item)
      continue
    }
    const existing = unique.get(key)
    if ((item.relevanceConfidence || 0) > (existing.relevanceConfidence || 0)) {
      unique.set(key, item)
    }
  }
  return [...unique.values()]
}

function generateLikelyQuestions(caseId, db) {
  const questions = []
  const documents = getCommitteeDocumentBank(db)
  const bodyEntries = [...toArray(db.bodyJournal)].sort((a, b) => Number(b.severity || 0) - Number(a.severity || 0))
  const regulationMatches = [...toArray(db.regulationMatches)].sort((a, b) => Number(b.confidence || 0) - Number(a.confidence || 0))
  const gaps = [...toArray(db.gaps)].sort((a, b) => String(b.severity || '').localeCompare(String(a.severity || '')))

  for (const entry of bodyEntries.slice(0, 4)) {
    const bodyArea = getPrimaryBodyAreaLabel(entry)
    if (!bodyArea) continue
    const supportingDocuments = findSupportingDocumentsForArea(documents, bodyArea).slice(0, 3)
    const symptoms = uniqStrings([entry.symptomType, ...(toArray(entry.neuroSymptoms) || []), ...(toArray(entry.functionalLimits) || [])])
    questions.push(
      buildCommitteeQuestion({
        caseId,
        sourceType: 'body_map_entry',
        sourceReferenceId: entry.id,
        bodyArea,
        questionText: `מתי התחילו התסמינים באזור ${bodyArea}, ומה השתנה מאז?`,
        whyGenerated: `השאלה נוצרה בגלל דיווח במפת הגוף על ${bodyArea}${entry.severity ? ` בעוצמה ${entry.severity}/10` : ''}.`,
        relevanceConfidence: Number(entry.severity || 0) >= 7 ? 0.9 : 0.74,
        relatedEvidence: supportingDocuments.map((document) => ({
          id: document.id,
          label: document.title || document.fileName,
          type: 'document',
        })),
      }),
    )
    questions.push(
      buildCommitteeQuestion({
        caseId,
        sourceType: 'body_map_entry',
        sourceReferenceId: entry.id,
        bodyArea,
        questionText: `איך הפגיעה ב${bodyArea} משפיעה על פעולות היום־יום שלך?`,
        whyGenerated: normalizeString(entry.affectsFunction)
          ? `השאלה נוצרה כי כבר דווחה השפעה תפקודית: ${snippetText(entry.affectsFunction, 80)}`
          : `השאלה נוצרה כדי לחבר את הפגיעה ב${bodyArea} להשפעה תפקודית ברורה.`,
        relevanceConfidence: normalizeString(entry.affectsFunction) ? 0.88 : 0.7,
        relatedEvidence: [
          ...supportingDocuments.map((document) => ({
            id: document.id,
            label: document.title || document.fileName,
            type: 'document',
          })),
          ...symptoms.slice(0, 2).map((label) => ({
            id: `${entry.id}-${label}`,
            label,
            type: 'symptom',
          })),
        ],
      }),
    )
    if (symptoms.some((item) => ['נימול', 'חולשה', 'תחושת שריפה', 'רדימות'].includes(item))) {
      questions.push(
        buildCommitteeQuestion({
          caseId,
          sourceType: 'body_map_entry',
          sourceReferenceId: entry.id,
          bodyArea,
          questionText: `האם יש ב${bodyArea} נימול, חולשה או ירידה בתחושה, ובאיזו תדירות?`,
          whyGenerated: `השאלה נוצרה בגלל סימנים נוירולוגיים שדווחו באזור ${bodyArea}.`,
          relevanceConfidence: 0.84,
          relatedEvidence: supportingDocuments.map((document) => ({
            id: document.id,
            label: document.title || document.fileName,
            type: 'document',
          })),
        }),
      )
    }
  }

  for (const match of regulationMatches.slice(0, 3)) {
    const relatedEvidence = [
      ...toArray(match.relatedDocumentIds).slice(0, 2).map((documentId) => {
        const document = documents.find((item) => item.id === documentId)
        return {
          id: documentId,
          label: document?.title || document?.fileName || 'מסמך רפואי',
          type: 'document',
        }
      }),
      ...(match.regulationTitle
        ? [{ id: match.regulationId || match.id, label: match.regulationTitle, type: 'regulation' }]
        : []),
    ]
    const bodyArea =
      toArray(match.relatedBodyMapEntryIds)
        .map((entryId) => toArray(db.bodyJournal).find((entry) => entry.id === entryId))
        .map((entry) => getPrimaryBodyAreaLabel(entry))
        .find(Boolean) || ''
    questions.push(
      buildCommitteeQuestion({
        caseId,
        sourceType: 'regulation_match',
        sourceReferenceId: match.id,
        bodyArea,
        regulationId: match.regulationId,
        questionText: bodyArea
          ? `איזו מגבלה תפקודית מרכזית קיימת ב${bodyArea}, וכיצד המסמכים שלך תומכים בה?`
          : `מה המגבלה המרכזית שלך, ואיך היא נתמכת במסמכים הרפואיים הקיימים?`,
        whyGenerated: `השאלה נוצרה בגלל התאמה אפשרית ל${match.regulationTitle || match.domainLabel}.`,
        relevanceConfidence: Number(match.confidence || 0),
        relatedEvidence,
      }),
    )
  }

  for (const gap of gaps.slice(0, 3)) {
    const bodyArea =
      normalizeString(gap.relatedBodyMapEntryId) ?
        getPrimaryBodyAreaLabel(toArray(db.bodyJournal).find((entry) => entry.id === gap.relatedBodyMapEntryId)) :
        ''
    questions.push(
      buildCommitteeQuestion({
        caseId,
        sourceType: normalizeString(gap.sourceType) || 'missing_evidence_rule',
        sourceReferenceId: gap.id,
        bodyArea,
        regulationId: normalizeString(gap.relatedRegulationId),
        questionText: bodyArea
          ? `איזה תיעוד רפואי עדכני תומך היום בפגיעה ב${bodyArea}?`
          : `איזה מסמך רפואי עדכני הכי מחזק היום את הטענה שלך?`,
        whyGenerated: `השאלה נוצרה כי זוהה פער: ${gap.title}.`,
        relevanceConfidence: gap.severity === 'high' ? 0.88 : 0.62,
        relatedEvidence: [
          gap.relatedDocumentId
            ? {
                id: gap.relatedDocumentId,
                label:
                  documents.find((document) => document.id === gap.relatedDocumentId)?.title || 'מסמך רפואי',
                type: 'document',
              }
            : null,
          gap.relatedRegulationId
            ? { id: gap.relatedRegulationId, label: gap.title, type: 'regulation' }
            : null,
        ].filter(Boolean),
      }),
    )
  }

  return dedupeCommitteeQuestions(questions)
    .sort((a, b) => Number(b.relevanceConfidence || 0) - Number(a.relevanceConfidence || 0))
    .slice(0, 10)
}

function normalizeCommitteeAnswerRecord(answer = {}) {
  return {
    id: normalizeString(answer.id) || randomUUID(),
    caseId: normalizeString(answer.caseId) || 'default-case',
    questionId: normalizeString(answer.questionId),
    answerText: normalizeString(answer.answerText),
    aiFeedback: normalizeString(answer.aiFeedback),
    answerQuality: normalizeString(answer.answerQuality),
    answerQualityScore:
      answer.answerQualityScore === null || answer.answerQualityScore === undefined
        ? null
        : clampPercent(answer.answerQualityScore),
    lastUpdatedAt: normalizeString(answer.lastUpdatedAt) || nowIso(),
  }
}

function getCommitteeBlockingIssues(caseId, db) {
  const openTasks = getOpenCommitteeTasks(db)
  const taskIssues = openTasks
    .filter((task) => task.priority === 'high' || task.sourceType === 'case_stage_rule')
    .map((task) => ({
      id: buildCommitteeItemId('blocking-task', [task.id, task.title]),
      caseId,
      title: task.title,
      shortWhy: task.fullReason,
      source: task.sourceTransparency,
      sourceType: task.sourceType,
      directAction: task.sourceType === 'body_map_entry' ? 'עבור למפת גוף' : task.sourceType === 'case_stage_rule' ? 'עבור להכנה לוועדה' : 'עבור למסך משימות',
      actionPath: task.sourceType === 'body_map_entry' ? '/body' : task.sourceType === 'case_stage_rule' ? '/committee-prep' : '/tasks',
      relatedTaskId: task.id,
      priority: task.priority,
      createdAt: task.updatedAt,
    }))

  const gapIssues = toArray(db.gaps)
    .filter((gap) => gap.severity === 'high')
    .map((gap) => ({
      id: buildCommitteeItemId('blocking-gap', [gap.id, gap.title]),
      caseId,
      title: gap.title,
      shortWhy: gap.whyItMatters,
      source:
        gap.sourceType === 'body_map_entry'
          ? 'מקור: מפת גוף'
          : gap.sourceType === 'regulation_match'
            ? 'מקור: התאמה לתקנות'
            : 'מקור: ניתוח פנימי',
      sourceType: normalizeString(gap.sourceType) || 'missing_evidence_rule',
      directAction:
        gap.sourceType === 'body_map_entry'
          ? 'עבור למפת גוף'
          : gap.sourceType === 'regulation_match'
            ? 'עבור להתאמה לתקנות'
            : 'עבור למסמכים רפואיים',
      actionPath:
        gap.sourceType === 'body_map_entry'
          ? '/body'
          : gap.sourceType === 'regulation_match'
            ? '/rights'
            : '/documents',
      relatedTaskId: '',
      priority: gap.severity === 'high' ? 'critical' : 'medium',
      createdAt: gap.updatedAt,
    }))

  const unique = new Map()
  for (const issue of [...taskIssues, ...gapIssues]) {
    const key = [
      normalizeCommitteeCompare(issue.title),
      normalizeCommitteeCompare(issue.sourceType),
      normalizeCommitteeCompare(issue.actionPath),
    ].join('::')
    if (!unique.has(key)) unique.set(key, issue)
  }
  return [...unique.values()].slice(0, 6)
}

function buildStrongAreaSignals(db) {
  const documents = getCommitteeDocumentBank(db)
  return toArray(db.regulationMatches)
    .filter((match) => match.evidenceStrength === 'strong')
    .slice(0, 3)
    .map((match) => ({
      id: match.id,
      title: match.domainLabel || match.regulationTitle || 'תחום רפואי',
      documentsCount: toArray(match.relatedDocumentIds).length,
      bodyAreas: uniqStrings(
        toArray(match.relatedBodyMapEntryIds)
          .map((entryId) => toArray(db.bodyJournal).find((entry) => entry.id === entryId))
          .map((entry) => getPrimaryBodyAreaLabel(entry))
          .filter(Boolean),
      ),
      supportingDocuments: toArray(match.relatedDocumentIds)
        .map((documentId) => documents.find((document) => document.id === documentId))
        .filter(Boolean)
        .map((document) => document.title || document.fileName),
    }))
}

function generateShortSummary(caseId, db, options = {}) {
  const tone = normalizeString(options.tone) || 'default'
  const strongAreas = buildStrongAreaSignals(db)
  const primaryStrongArea = strongAreas[0] || null
  const primaryBodyEntry = [...toArray(db.bodyJournal)].sort((a, b) => Number(b.severity || 0) - Number(a.severity || 0))[0] || null
  const documents = getCommitteeDocumentBank(db)
  const primaryDocument =
    primaryStrongArea?.supportingDocuments?.[0] ||
    documents[0]?.title ||
    documents[0]?.fileName ||
    'המסמכים הרפואיים שבתיק'
  const functionalText =
    normalizeString(primaryBodyEntry?.affectsFunction) ||
    normalizeString(toArray(primaryBodyEntry?.functionalLimits)[0]) ||
    'הגבלה תפקודית יומיומית שמופיעה לאורך זמן'
  const trackLabel = mapClaimTrackLabel(resolveClaimTrackFromDb(db))
  const bodyArea = getPrimaryBodyAreaLabel(primaryBodyEntry) || primaryStrongArea?.bodyAreas?.[0] || 'האזור המרכזי שנפגע'
  const medicalFocus =
    tone === 'medical'
      ? `מבחינה רפואית, ${bodyArea} מגובה במסמך כמו ${primaryDocument} ובממצאים עקביים.`
      : ''
  const functionalFocus =
    tone === 'functional'
      ? `מבחינה תפקודית, ${functionalText} הוא החלק שהוועדה צריכה להבין מיד.`
      : ''

  return {
    id: buildCommitteeItemId('committee-summary', [caseId, bodyArea, primaryDocument, tone]),
    caseId,
    short: `אני מגיע/ה לוועדה במסלול ${trackLabel} עם פגיעה מרכזית ב${bodyArea}, שמגובה במסמכים רפואיים, ומשפיעה על ${functionalText}.`,
    medium: `אני מגיע/ה לוועדה במסלול ${trackLabel} עם פגיעה מרכזית ב${bodyArea}. בתיק יש מסמכים כמו ${primaryDocument}, והממצאים עקביים עם התלונות שתועדו. ההשפעה המרכזית היא ${functionalText}, ולכן חשוב לבחון גם את הממצא הרפואי וגם את ההשלכה התפקודית שלו.`,
    full: `אני מבקש/ת שהוועדה תבחן את הפגיעה ב${bodyArea} לפי כלל החומר שבתיק. המסמכים המרכזיים כוללים ${primaryDocument}, יחד עם דיווחים ותיעוד נוסף שמחזקים את הטענה הרפואית. מעבר לממצא עצמו, הפגיעה יוצרת ${functionalText}. ${medicalFocus} ${functionalFocus}`.replace(/\s+/g, ' ').trim(),
    strongestFinding: primaryStrongArea?.title || bodyArea,
    strongestDocument: primaryDocument,
    keyFunctionalLimitation: functionalText,
    generatedAt: nowIso(),
  }
}

function generateFinalTips(caseId, db, context = {}) {
  const blockingIssues = toArray(context.blockingIssues)
  const answers = toArray(context.answers)
  const questions = toArray(context.questions)
  const tips = []

  for (const issue of blockingIssues.slice(0, 3)) {
    tips.push({
      id: buildCommitteeItemId('committee-tip', [issue.title, issue.sourceType]),
      caseId,
      title: issue.title,
      description: issue.shortWhy,
      severity: issue.priority === 'critical' ? 'high' : issue.priority === 'high' ? 'high' : 'medium',
      actionPath: issue.actionPath,
      source: issue.source,
    })
  }

  const unansweredCount = Math.max(0, questions.length - answers.filter((answer) => normalizeString(answer.answerText)).length)
  if (unansweredCount > 0) {
    tips.push({
      id: buildCommitteeItemId('committee-tip', ['answers-missing', unansweredCount]),
      caseId,
      title: `כדאי להשלים עוד ${unansweredCount} תשובות לפני הוועדה`,
      description: 'תרגול מוקדם של תשובות מקצר בלבול ועוזר לדבר ברור יותר מול הוועדה.',
      severity: unansweredCount >= 3 ? 'high' : 'medium',
      actionPath: '/committee-prep',
      source: 'מקור: שאלות שנוצרו אוטומטית',
    })
  }

  const weakMatches = toArray(db.regulationMatches).filter((match) => match.evidenceStrength === 'weak')
  if (weakMatches.length > 0) {
    tips.push({
      id: buildCommitteeItemId('committee-tip', ['weak-regulations', weakMatches.length]),
      caseId,
      title: `יש ${weakMatches.length} התאמות חלשות לתקנות שכדאי לחזק`,
      description: 'כדאי לעבור על התקנות החלשות ולבדוק איזה מסמך או ניסוח חסר לכל סעיף.',
      severity: 'medium',
      actionPath: '/rights',
      source: 'מקור: התאמה לתקנות',
    })
  }

  const committeeEvent = getUpcomingCommitteeEvent(db)
  if (committeeEvent?.date) {
    tips.push({
      id: buildCommitteeItemId('committee-tip', ['committee-date', committeeEvent.date]),
      caseId,
      title: 'לפני הוועדה, עבר/י על הסיכום של 60 שניות',
      description: `הוועדה מתוכננת ל-${committeeEvent.date}. מומלץ לעבור פעם אחרונה על הנקודות המרכזיות והתשובות הקצרות.`,
      severity: 'medium',
      actionPath: '/committee-prep',
      source: 'מקור: אירוע ועדה ביומן',
    })
  }

  return tips.slice(0, 5)
}

function computeCommitteeReadiness(caseId, db, context = {}) {
  const documents = toArray(context.documents)
  const bodyEntries = toArray(db.bodyJournal)
  const regulationMatches = toArray(db.regulationMatches)
  const openTasks = getOpenCommitteeTasks(db)
  const blockingIssues = toArray(context.blockingIssues)
  const answers = toArray(context.answers)
  const questions = toArray(context.questions)
  const summary = context.summary

  const documentsScore = documents.length === 0 ? 0 : Math.min(25, (Number(db.caseState?.analyzedDocuments || 0) / Math.max(1, documents.length)) * 25)
  const bodyScore = Math.min(15, (bodyEntries.length / 4) * 15)
  const regulationRaw =
    regulationMatches.reduce((acc, item) => {
      if (item.evidenceStrength === 'strong') return acc + 1
      if (item.evidenceStrength === 'medium') return acc + 0.65
      if (item.evidenceStrength === 'weak') return acc + 0.3
      return acc
    }, 0) / Math.max(1, regulationMatches.length || 1)
  const regulationScore = Math.min(20, regulationRaw * 20)
  const answeredQuestionsCount = answers.filter((answer) => normalizeString(answer.answerText)).length
  const answersScore = Math.min(15, (answeredQuestionsCount / Math.max(3, questions.length || 3)) * 15)
  const summaryScore = summary?.short ? 10 : 0
  const tasksPenalty = Math.min(15, blockingIssues.length * 4 + openTasks.filter((task) => task.priority === 'high').length * 2)
  const readinessPercent = clampPercent(documentsScore + bodyScore + regulationScore + answersScore + summaryScore - tasksPenalty)

  const documentsReady = documents.length > 0 && Number(db.caseState?.analyzedDocuments || 0) >= Math.min(1, documents.length)
  const bodyMapReady = bodyEntries.length > 0
  const medicalSummaryReady = Boolean(summary?.short)
  const talkingPointsReady = answeredQuestionsCount >= 2
  const exportReady = readinessPercent >= 72 && blockingIssues.length === 0 && medicalSummaryReady

  return {
    id: buildCommitteeItemId('committee-state', [caseId, readinessPercent, questions.length, answeredQuestionsCount]),
    caseId,
    readinessPercent,
    documentsReady,
    bodyMapReady,
    medicalSummaryReady,
    talkingPointsReady,
    exportReady,
    openBlockingTasksCount: blockingIssues.length,
    generatedQuestionsCount: questions.length,
    answeredQuestionsCount,
    lastSyncedAt: nowIso(),
  }
}

function evaluateCommitteeAnswer(question = {}, answerText = '') {
  const answer = normalizeString(answerText)
  const bodyArea = normalizeString(question.bodyArea)
  const medicalTokens = uniqStrings([
    bodyArea,
    ...toArray(question.relatedEvidence).map((item) => item.label),
    'כאב',
    'מגבלה',
    'בדיקה',
    'רופא',
    'טווח',
    'תחושה',
    'כוח',
  ]).filter((token) => token.length >= 2)
  const functionalTokens = ['עבודה', 'הליכה', 'עמידה', 'ישיבה', 'אחיזה', 'הרמה', 'שינה', 'נהיגה', 'לבוש', 'יום יום', 'תפקוד', 'מדרגות']
  const hasMedicalAnchor = medicalTokens.some((token) => answer.includes(token))
  const hasFunctionalAnchor = functionalTokens.some((token) => answer.includes(token))
  const length = answer.length

  let category = 'חלקי'
  let score = 36
  if (length > 420) {
    category = 'ארוך מדי'
    score = 54
  } else if (length < 35) {
    category = 'חלקי'
    score = 34
  } else if (!hasMedicalAnchor) {
    category = 'חסר מידע רפואי'
    score = 48
  } else if (!hasFunctionalAnchor) {
    category = 'חסר קשר תפקודי'
    score = 58
  } else if (length >= 60 && length <= 220) {
    category = 'תשובה טובה'
    score = 86
  } else {
    category = 'ברור'
    score = 72
  }

  const feedback = [
    category === 'ארוך מדי' ? 'התשובה ארוכה יחסית. כדאי לקצר לשניים-שלושה משפטים ברורים.' : '',
    !hasMedicalAnchor ? 'חסר עוגן רפואי ברור. ציין/י ממצא, מסמך או בדיקה שמחזקים את התשובה.' : '',
    !hasFunctionalAnchor ? 'חסר קשר תפקודי. הוסף/י איך זה פוגע בהליכה, אחיזה, עבודה או תפקוד יומיומי.' : '',
    category === 'תשובה טובה' ? 'זו תשובה טובה: היא מחברת בין הממצא הרפואי לבין ההשפעה היומיומית.' : '',
    category === 'ברור' ? 'התשובה ברורה. אפשר לחדד עוד מעט את המסמך התומך או הדוגמה היומיומית.' : '',
    category === 'חלקי' ? 'כדאי להרחיב מעט: מתי זה קורה, באיזו תדירות, ומה כבר קשה לבצע.' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return {
    category,
    score,
    feedback: feedback || 'התשובה נשמרה. אפשר לחדד עוד יותר עם מסמך תומך ודוגמה תפקודית.',
  }
}

function buildCommitteeAnswerRefinement({ question = {}, answerText = '', mode = 'improve', db }) {
  const answer = normalizeString(answerText)
  const supportingEvidence = toArray(question.relatedEvidence).map((item) => item.label).filter(Boolean)
  const bodyArea = normalizeString(question.bodyArea)
  const medicalLine = bodyArea
    ? `מבחינה רפואית, עיקר הקושי הוא באזור ${bodyArea}${supportingEvidence[0] ? `, כפי שעולה גם מ-${supportingEvidence[0]}` : ''}.`
    : supportingEvidence[0]
      ? `מבחינה רפואית, המסמך המרכזי שתומך בי הוא ${supportingEvidence[0]}.`
      : 'מבחינה רפואית, חשוב לציין את הממצא או הבדיקה המרכזיים שתומכים בתשובה.'
  const functionalLine = 'מבחינה תפקודית, חשוב להסביר בדיוק מה קשה לבצע ביום־יום, באיזו תדירות, ומה נדרש ממך כדי להשלים את הפעולה.'
  const opening = answer || (bodyArea ? `אני מתמודד/ת עם קושי מתמשך ב${bodyArea}.` : 'אני מתמודד/ת עם פגיעה מתמשכת שמתועדת במסמכים הרפואיים שלי.')

  if (mode === 'shorten') {
    return `${opening.split(/[.!?]/).filter(Boolean).slice(0, 2).join('. ')}. ${bodyArea ? `זה משפיע ישירות על התפקוד ב${bodyArea}.` : 'זה משפיע ישירות על התפקוד היומיומי שלי.'}`.trim()
  }
  if (mode === 'medical') {
    return `${opening} ${medicalLine}`.trim()
  }
  if (mode === 'functional') {
    return `${opening} ${functionalLine}`.trim()
  }

  return `${opening} ${medicalLine} ${functionalLine}`.trim()
}

function generateCommitteeSimulation(caseId, db) {
  const questions = toArray(db.committeePrep?.questions)
  const sessions = [...toArray(db.committeePrep?.simulationSessions)].sort((a, b) =>
    String(b.startedAt || b.completedAt || '').localeCompare(String(a.startedAt || a.completedAt || '')),
  )
  const activeSession = sessions.find((session) => !normalizeString(session.completedAt)) || null
  const questionPool = questions.slice(0, 6)
  const currentQuestionId =
    normalizeString(activeSession?.currentQuestionId) || normalizeString(questionPool[0]?.id)
  const currentQuestion = questionPool.find((question) => question.id === currentQuestionId) || questionPool[0] || null

  return {
    id: activeSession?.id || '',
    caseId,
    active: Boolean(activeSession),
    score: activeSession?.score ?? null,
    startedAt: normalizeString(activeSession?.startedAt),
    completedAt: normalizeString(activeSession?.completedAt),
    currentQuestion,
    totalQuestions: questionPool.length,
    answeredTurns: toArray(db.committeePrep?.simulationTurns).filter((turn) => turn.sessionId === activeSession?.id).length,
  }
}

function syncCommitteePrepState(caseId, db) {
  const existingAnswersByQuestionId = new Map(
    toArray(db.committeePrep?.answers).map((answer) => {
      const normalized = normalizeCommitteeAnswerRecord(answer)
      return [normalized.questionId, normalized]
    }),
  )
  const documents = getCommitteeDocumentBank(db)
  const questions = generateLikelyQuestions(caseId, db)
  const answers = questions
    .map((question) => existingAnswersByQuestionId.get(question.id))
    .filter(Boolean)
    .map((answer) => normalizeCommitteeAnswerRecord(answer))
  const blockingIssues = getCommitteeBlockingIssues(caseId, db)
  const summary = generateShortSummary(caseId, db, { tone: 'default' })
  const finalTips = generateFinalTips(caseId, db, { questions, answers, blockingIssues })
  const state = computeCommitteeReadiness(caseId, db, { documents, questions, answers, summary, blockingIssues })
  const checklist = computeCommitteeChecklistStatus(db)
  const analyzedCount = Number(db.caseState?.analyzedDocuments || 0)
  const stages = [
    {
      id: 'documents',
      title: 'מסמכים',
      status: mapCommitteeStageStatus(state.documentsReady, documents.length > 0),
      helperText: analyzedCount > 0 ? `${analyzedCount} מסמכים נותחו` : 'עדיין אין מסמכים מנותחים',
    },
    {
      id: 'body',
      title: 'מפת גוף',
      status: mapCommitteeStageStatus(state.bodyMapReady, toArray(db.bodyJournal).length > 0),
      helperText: toArray(db.bodyJournal).length > 0 ? `${toArray(db.bodyJournal).length} אזורי גוף דווחו` : 'עדיין לא דווחו אזורי גוף',
    },
    {
      id: 'medical-summary',
      title: 'סיכום רפואי',
      status: mapCommitteeStageStatus(state.medicalSummaryReady, Boolean(summary?.short)),
      helperText: summary?.short ? 'נוצר סיכום פתיחה קצר לוועדה' : 'עדיין לא נוצר סיכום קצר',
    },
    {
      id: 'talking-points',
      title: 'נקודות לוועדה',
      status: mapCommitteeStageStatus(state.talkingPointsReady, answers.length > 0),
      helperText: answers.length > 0 ? `${answers.length} תשובות נשמרו` : 'עדיין אין תשובות שמורות',
    },
    {
      id: 'export',
      title: 'ייצוא תיק',
      status: mapCommitteeStageStatus(state.exportReady, state.readinessPercent >= 55),
      helperText: state.exportReady ? 'אפשר להמשיך לייצוא תיק' : 'השלם חסמים לפני ייצוא',
    },
  ]
  const simulation = generateCommitteeSimulation(caseId, {
    ...db,
    committeePrep: {
      ...db.committeePrep,
      questions,
      answers,
      generatedSummary: summary,
      finalTips,
      blockingIssues,
      state,
    },
  })

  db.committeePrep = {
    ...db.committeePrep,
    checklist,
    questions,
    answers,
    generatedSummary: summary,
    finalTips,
    blockingIssues,
    state,
    stages,
    lastSyncedAt: nowIso(),
    updatedAt: nowIso(),
  }

  return {
    ...db.committeePrep,
    documents,
    openTasks: getOpenCommitteeTasks(db).map(serializeTaskForClient),
    strongAreas: buildStrongAreaSignals(db),
    upcomingCommittee: getUpcomingCommitteeEvent(db) || null,
    simulation,
    caseState: computeCaseState(db),
    stats: {
      readinessPercent: state.readinessPercent,
      analyzedDocuments: analyzedCount,
      generatedQuestions: questions.length,
      openTasks: getOpenCommitteeTasks(db).length,
      documents: documents.length,
      bodyAreas: toArray(db.bodyJournal).length,
      regulationMatches: toArray(db.regulationMatches).length,
    },
  }
}

function computeReadinessScore(db) {
  const docsScore = Math.min(25, db.documents.length * 5)
  const bodyScore = Math.min(20, db.bodyJournal.length * 2)
  const totalTasks = Math.max(1, db.tasks.length)
  const doneTasks = toArray(db.tasks)
    .map((task) => normalizeTaskRecord(task))
    .filter((task) => task.status === 'completed').length
  const tasksScore = Math.round((doneTasks / totalTasks) * 25)
  const committeeChecklist = computeCommitteeChecklistStatus(db)
  const checkedCount = committeeChecklist.filter((item) => item.checked).length
  const checklistScore = Math.round((checkedCount / Math.max(1, committeeChecklist.length)) * 20)
  const hearingBonus = db.caseProfile.hearingDate || getUpcomingCommitteeEvent(db) ? 10 : 0

  const score = Math.max(0, Math.min(100, docsScore + bodyScore + tasksScore + checklistScore + hearingBonus))

  let label = 'נדרש שיפור'
  let color = 'red'
  if (score >= 80) {
    label = 'מוכן לוועדה'
    color = 'green'
  } else if (score >= 60) {
    label = 'מוכן כמעט'
    color = 'blue'
  } else if (score >= 40) {
    label = 'בדרך הנכונה'
    color = 'yellow'
  }

  return {
    score,
    label,
    color,
    rationale: 'הציון מבוסס על מסמכים, משימות, תיעוד תסמינים והכנה לוועדה.',
  }
}

function buildSystemAlerts(db) {
  const alerts = []
  const now = nowIso()
  const committeeEvent = getUpcomingCommitteeEvent(db)
  const committeeDate = committeeEvent?.date || db.caseProfile.hearingDate
  const daysToCommittee = committeeDate ? daysUntilDate(committeeDate) : null
  const recentSymptomsDays = getDaysSince(getLastBodyJournalDate(db))
  const openHighTasks = toArray(db.tasks)
    .map((task) => normalizeTaskRecord(task))
    .filter((task) => !['completed', 'not_relevant'].includes(task.status) && task.priority === 'high')

  if (daysToCommittee !== null && daysToCommittee >= 0 && daysToCommittee <= 7 && db.documents.length < 3) {
    alerts.push({
      id: `sys-missing-docs-${committeeDate}`,
      severity: 'critical',
      title: 'חסר תיעוד לפני הוועדה',
      message: `ועדה בעוד ${daysToCommittee} ימים ויש מעט מסמכים בתיק (${db.documents.length}).`,
      actionLabel: 'העלה מסמך',
      actionPath: '/documents',
      source: 'system',
      status: 'open',
      createdAt: now,
    })
  }

  if (daysToCommittee !== null && daysToCommittee >= 0 && daysToCommittee <= 14) {
    alerts.push({
      id: `sys-committee-${committeeDate}`,
      severity: daysToCommittee <= 7 ? 'critical' : 'important',
      title: 'ועדה מתקרבת',
      message: `הוועדה בעוד ${daysToCommittee} ימים. מומלץ להשלים צ׳קליסט הכנה ולתרגל שאלות.`,
      actionLabel: 'הכן לוועדה',
      actionPath: '/committee-prep',
      source: 'system',
      status: 'open',
      createdAt: now,
    })
  }

  if (recentSymptomsDays === null || recentSymptomsDays > 5) {
    alerts.push({
      id: 'sys-body-tracker-stale',
      severity: 'info',
      title: 'לא עודכנו תסמינים לאחרונה',
      message:
        recentSymptomsDays === null
          ? 'עדיין לא התחלת מעקב תסמינים. תיעוד קבוע עוזר להמחיש רצף והחמרה.'
          : `לא עודכנו תסמינים ${recentSymptomsDays} ימים.`,
      actionLabel: 'עדכן תסמינים',
      actionPath: '/body-tracker',
      source: 'system',
      status: 'open',
      createdAt: now,
    })
  }

  if (openHighTasks.length > 0) {
    alerts.push({
      id: 'sys-open-high-tasks',
      severity: 'important',
      title: 'יש משימות דחופות פתוחות',
      message: `נותרו ${openHighTasks.length} משימות בעדיפות גבוהה.`,
      actionLabel: 'כל המשימות',
      actionPath: '/tasks',
      source: 'system',
      status: 'open',
      createdAt: now,
    })
  }

  const manualOpenAlerts = (db.alerts || []).filter((alert) => alert.status === 'open')
  return [...alerts, ...manualOpenAlerts].slice(0, 10)
}

function computeDashboard(db) {
  const overview = computeOverview(db)
  const readiness = computeReadinessScore(db)
  const alerts = buildSystemAlerts(db)
  const claimTrack = resolveClaimTrackFromDb(db)
  const committeeEvent = getUpcomingCommitteeEvent(db)
  const committeeDate = committeeEvent?.date || db.caseProfile.hearingDate
  const daysToCommittee = committeeDate ? daysUntilDate(committeeDate) : null
  const checklist = computeCommitteeChecklistStatus(db)
  const summary = recomputeDashboardSummary(db)
  const normalizedTasks = toArray(db.tasks).map((task) => normalizeTaskRecord(task))
  const openTasks = normalizedTasks.filter((task) => !['completed', 'not_relevant'].includes(task.status))

  return {
    greeting: {
      name: db.caseProfile.claimantName || 'משתמש',
      dateGregorian: new Date().toLocaleDateString('he-IL'),
    },
    readiness,
    claimTrack,
    claimTrackLabel: mapClaimTrackLabel(claimTrack),
    alerts,
    heroSummary: summary.heroSummary,
    nextAction: summary.nextAction,
    caseState: summary.caseState,
    criticalGaps: summary.criticalGaps,
    openTasks: summary.openTasks.map(serializeTaskForClient),
    recentChanges: summary.recentChanges,
    trustBar: summary.trustBar,
    quickActions: [
      { id: 'upload_doc', label: 'העלה מסמך', path: '/documents' },
      { id: 'update_symptom', label: 'עדכן תסמינים', path: '/body-tracker' },
      { id: 'review_tasks', label: 'פתח משימות', path: '/tasks' },
      { id: 'refresh_case', label: 'רענן תיק', path: '/case-state/refresh' },
    ],
    upcomingCommittee:
      daysToCommittee !== null && daysToCommittee >= 0
        ? {
            daysLeft: daysToCommittee,
            date: committeeDate,
            time: committeeEvent?.time || '',
            location: committeeEvent?.location || '',
            eventId: committeeEvent?.id || '',
          }
        : null,
    recentDocuments: overview.recentDocuments.slice(0, 3),
    taskProgress: {
      completed: normalizedTasks.filter((task) => task.status === 'completed').length,
      total: normalizedTasks.length,
      nextTasks: openTasks
        .sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')))
        .slice(0, 3)
        .map(serializeTaskForClient),
    },
    stats: {
      currentDisabilityPercent: db.rightsState?.currentDisabilityPercent ?? db.caseProfile?.existingDisabilityPercent,
      documentsCount: db.documents.length,
      symptomsCount: db.bodyJournal.length,
      activeTasksCount: openTasks.length,
    },
    committeeChecklistProgress: {
      completed: checklist.filter((item) => item.checked).length,
      total: checklist.length,
    },
  }
}

function mapOfficialAuthorityLabel(authority = '') {
  const normalized = normalizeString(authority).toLowerCase()
  if (normalized === 'idf') return 'אגף השיקום'
  if (normalized === 'btl') return 'ביטוח לאומי'
  if (normalized === 'gov') return 'gov.il'
  if (normalized === 'health') return 'משרד הבריאות'
  if (normalized === 'nevo') return 'נבו'
  return authority || 'מקור רשמי'
}

function formatOfficialFreshness(dateIso) {
  const value = normalizeString(dateIso)
  if (!value) return 'לא זמין'
  try {
    return new Date(value).toLocaleString('he-IL')
  } catch {
    return value
  }
}

async function buildOfficialIntegrationStatus(claimTrack = 'not_started') {
  const runtime = getOfficialKnowledgeRuntimeStatus()
  let index = null
  let errorMessage = ''

  try {
    index = await getOfficialKnowledgeIndex({
      query: '',
      limit: 260,
      forceRefresh: false,
    })
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : String(error)
  }

  const rawItems = Array.isArray(index?.items) ? index.items : []
  const filteredItems = rawItems.filter((item) => isItemRelevantToTrack(item, claimTrack))
  const authorityMap = new Map()
  filteredItems.forEach((item) => {
    const authority = normalizeString(item?.authority).toLowerCase() || 'official'
    authorityMap.set(authority, (authorityMap.get(authority) || 0) + 1)
  })

  const authorityBreakdown = [...authorityMap.entries()]
    .map(([authority, count]) => ({
      authority,
      label: mapOfficialAuthorityLabel(authority),
      count,
    }))
    .sort((a, b) => b.count - a.count)

  const sourceCount = filteredItems.length
  const generatedAt = index?.generatedAt || runtime.lastReindexFinishedAt || runtime.lastReindexStartedAt || nowIso()
  const publicSourcesConnected = sourceCount > 0
  const vectorLayerEnabled = isOfficialKnowledgeLayerEnabled()

  return {
    mode: 'official_public_sources',
    claimTrack,
    claimTrackLabel: mapClaimTrackLabel(claimTrack),
    publicSourcesConnected,
    privatePersonalDataSync: false,
    privatePersonalDataSyncLabel: 'אין חיבור חי לנתוני החשבון האישי במערכות הממשלתיות',
    sourceState: publicSourcesConnected ? 'מקורות ציבוריים רשמיים פעילים' : 'פנימי בלבד',
    officialIntegration: publicSourcesConnected
      ? 'חיבור חי למקורות ציבוריים רשמיים בלבד'
      : 'לא אותר כרגע חיבור חי למקורות ציבוריים רשמיים',
    publicSourcesLabel: publicSourcesConnected
      ? `${sourceCount} מקורות ציבוריים רשמיים זמינים למסלול`
      : 'לא נמצאו מקורות ציבוריים זמינים למסלול הפעיל',
    analysisTransparency: publicSourcesConnected
      ? 'המערכת משלבת ניתוח פנימי של התיק עם משיכה חיה של מקורות ציבוריים רשמיים. אין גישה לחשבון האישי של המשתמש במערכות אגף השיקום או ביטוח לאומי.'
      : 'המערכת מסתמכת כרגע על ניתוח פנימי של המסמכים והנתונים שהוזנו. אין חיבור לחשבון האישי במערכות הממשלתיות.',
    generatedAt,
    freshnessLabel: `עודכן לאחרונה: ${formatOfficialFreshness(generatedAt)}`,
    cached: Boolean(index?.cached),
    totalIndexedSources: Number(index?.total) || sourceCount,
    sourceCount,
    authorityBreakdown,
    vectorLayerEnabled,
    schedulerStarted: Boolean(runtime.schedulerStarted),
    schedulerIntervalMs: Number(runtime.schedulerIntervalMs || 0),
    lastReindexStartedAt: runtime.lastReindexStartedAt || '',
    lastReindexFinishedAt: runtime.lastReindexFinishedAt || '',
    lastReindexError: runtime.lastReindexError || errorMessage,
  }
}

async function buildDashboardPayload(req, db) {
  const dashboard = computeDashboard(db)
  const claimTrack = resolveClaimTrackFromRequest(req, db)
  const officialSync = await buildOfficialIntegrationStatus(claimTrack)
  return {
    ...dashboard,
    trustBar: {
      ...dashboard.trustBar,
      sourceState: officialSync.sourceState || dashboard.trustBar?.sourceState,
      officialIntegration: officialSync.officialIntegration || dashboard.trustBar?.officialIntegration,
      analysisTransparency: officialSync.analysisTransparency || dashboard.trustBar?.analysisTransparency,
      officialSync,
    },
    officialSync,
  }
}

function normalizeClaimTrack(value) {
  return VALID_CLAIM_TRACKS.includes(value) ? value : 'not_started'
}

function resolveClaimTrackFromDb(db) {
  return normalizeClaimTrack(db?.rightsState?.currentClaimTrack || db?.onboarding?.claimTrack || db?.caseProfile?.claimStatus)
}

function hasProvidedClaimTrack(req) {
  return (
    Object.prototype.hasOwnProperty.call(req?.query || {}, 'claimTrack') ||
    Object.prototype.hasOwnProperty.call(req?.body || {}, 'claimTrack')
  )
}

function resolveClaimTrackFromRequest(req, db) {
  if (hasProvidedClaimTrack(req)) {
    return normalizeClaimTrack(req?.query?.claimTrack ?? req?.body?.claimTrack)
  }
  return resolveClaimTrackFromDb(db)
}

function inferClaimTrackFromQuestion(question = '') {
  const text = normalizeString(question).toLowerCase()
  if (!text) return 'not_started'

  const mentionsIdf =
    /(אגף השיקום|משרד הביטחון|קצין תגמולים|נכה צה\"?ל|נכי צה\"?ל|פצוע צה\"?ל|משהב\"ט|נפגע שירות)/.test(text)
  const mentionsBtl =
    /(ביטוח לאומי|נכות כללית|נפגעי עבודה|שירותים מיוחדים|שר\"?מ|קצבת ניידות|גמלת ניידות|קצבת נכות)/.test(text)

  if (mentionsIdf && mentionsBtl) return 'both'
  if (mentionsIdf) return 'idf'
  if (mentionsBtl) return 'btl'
  return 'not_started'
}

function resolveKnowledgeClaimTrack(baseTrack = 'not_started', question = '') {
  const inferredTrack = inferClaimTrackFromQuestion(question)
  if (inferredTrack === 'idf' || inferredTrack === 'btl') return inferredTrack

  return normalizeClaimTrack(baseTrack)
}

function isRightRelevantToTrack(authorities = [], claimTrack = 'not_started') {
  if (claimTrack === 'not_started' || claimTrack === 'both') return true
  return authorities.includes(claimTrack)
}

function isAuthorityRelevantToTrack(authority = '', claimTrack = 'not_started') {
  const normalized = normalizeString(authority).toLowerCase()
  if (claimTrack === 'not_started' || claimTrack === 'both') return true
  if (claimTrack === 'idf') return ['idf', 'gov'].includes(normalized)
  if (claimTrack === 'btl') return ['btl', 'gov'].includes(normalized)
  return normalized === claimTrack
}

function isItemRelevantToTrack(item = {}, claimTrack = 'not_started') {
  if (Array.isArray(item.authorities) && item.authorities.length > 0) {
    return isRightRelevantToTrack(item.authorities, claimTrack)
  }
  return isAuthorityRelevantToTrack(item.authority, claimTrack)
}

function extractHostname(url = '') {
  const normalizedUrl = normalizeString(url)
  if (!normalizedUrl) return ''
  try {
    const parsed = new URL(normalizedUrl)
    return normalizeString(parsed.hostname).toLowerCase()
  } catch {
    return ''
  }
}

function isTrustedOfficialUrl(url = '') {
  const normalizedUrl = normalizeString(url)
  if (!normalizedUrl) return false
  if (normalizedUrl.startsWith('/api/regulations/local/')) return true
  const hostname = extractHostname(normalizedUrl)
  if (!hostname) return false
  return TRUSTED_OFFICIAL_DOMAIN_SUFFIXES.some(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  )
}

function isTrustedOfficialSource(item = {}) {
  if (!item || typeof item !== 'object') return false
  return isTrustedOfficialUrl(item.url)
}

function filterTrustedOfficialSources(items = []) {
  return toArray(items).filter((item) => isTrustedOfficialSource(item))
}

function dedupeOfficialItemsByUrl(items = []) {
  const byUrl = new Map()
  for (const item of toArray(items)) {
    const url = normalizeString(item?.url)
    if (!url) continue
    if (!byUrl.has(url)) {
      byUrl.set(url, item)
      continue
    }
    const existing = byUrl.get(url)
    const currentScore = Number(item?.contextScore || 0)
    const existingScore = Number(existing?.contextScore || 0)
    if (currentScore > existingScore) {
      byUrl.set(url, item)
    }
  }
  return [...byUrl.values()]
}

function tokenizeQuestion(question = '') {
  return normalizeString(question)
    .toLowerCase()
    .split(/[\s,.;:!?()[\]{}"'\-_/\\|]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2)
}

function scoreQuestionRelevance(item = {}, tokens = []) {
  if (tokens.length === 0) return 0
  const text = [
    item?.title,
    item?.category,
    item?.description,
    item?.topic,
    item?.snippet,
    item?.question,
    item?.answer,
    item?.url,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  let score = 0
  for (const token of tokens) {
    if (text.includes(token)) score += 1
  }
  return score
}

function inferKnowledgeConfidence({
  regulationHits = 0,
  officialHits = 0,
  rightsHits = 0,
  faqHits = 0,
} = {}) {
  const raw =
    (regulationHits > 0 ? 0.45 : 0) +
    (officialHits > 0 ? 0.3 : 0) +
    (rightsHits > 0 ? 0.15 : 0) +
    (faqHits > 0 ? 0.1 : 0)
  const score = Math.min(0.95, raw)
  const level = score >= 0.75 ? 'high' : score >= 0.45 ? 'medium' : 'low'
  return { score: Number(score.toFixed(2)), level }
}

function mapKnowledgeProcessStageLabel(stage = '') {
  const value = normalizeString(stage)
  if (value === 'before_first_committee') return 'לפני ועדה ראשונה'
  if (value === 'after_first_committee') return 'אחרי ועדה ראשונה'
  if (value === 'before_appeal') return 'לפני ערעור'
  if (value === 'after_appeal') return 'אחרי ערעור'
  if (value === 'collecting_materials') return 'איסוף חומר רפואי'
  if (value === 'recognition_process') return 'הליך הכרה'
  return value || 'שלב לא ידוע'
}

function buildKnowledgeUserContext(db, claimTrack = 'not_started') {
  const onboarding = db?.onboarding || {}
  const profile = db?.caseProfile || {}
  const docs = toArray(db?.documents)
  const bodyJournal = toArray(db?.bodyJournal)
  const caseState = db?.caseState || {}
  const normalizedTrack = normalizeClaimTrack(claimTrack)
  const processStage = normalizeString(onboarding.processStage)
  const injuryTypes = uniqStrings(toArray(onboarding.injuryTypes)).slice(0, 8)
  const bodyAreas = uniqStrings(bodyJournal.map((entry) => normalizeString(entry.bodyPart))).slice(0, 8)
  const documentDomains = uniqStrings(docs.map((doc) => normalizeString(doc.category))).slice(0, 8)

  const trackTerms =
    normalizedTrack === 'idf'
      ? ['אגף השיקום', 'נכי צהל', 'משרד הביטחון']
      : normalizedTrack === 'btl'
        ? ['ביטוח לאומי', 'נכות כללית']
        : ['אגף השיקום', 'ביטוח לאומי']

  const stageTerms =
    processStage === 'before_first_committee'
      ? ['ועדה רפואית', 'לפני ועדה', 'הכנה לוועדה']
      : processStage === 'after_first_committee'
        ? ['תוצאות ועדה', 'המשך טיפול', 'קביעת דרגת נכות']
        : processStage === 'before_appeal'
          ? ['ערעור', 'ועדת ערר']
          : processStage === 'after_appeal'
            ? ['אחרי ערעור', 'מימוש זכויות']
            : processStage === 'collecting_materials'
              ? ['מסמכים רפואיים', 'בדיקות', 'איסוף חומר']
              : processStage === 'recognition_process'
                ? ['הכרה', 'פתיחת תיק', 'הגשת תביעה']
                : []

  return {
    claimTrack: normalizedTrack,
    claimTrackLabel: mapClaimTrackLabel(normalizedTrack),
    processStage,
    processStageLabel: mapKnowledgeProcessStageLabel(processStage),
    injuryTypes,
    bodyAreas,
    documentDomains,
    disabilityPercent:
      db?.rightsState?.currentDisabilityPercent ??
      profile?.existingDisabilityPercent ??
      0,
    claimantName: normalizeString(profile?.claimantName),
    trackTerms,
    stageTerms,
    contextTokens: uniqStrings([
      ...trackTerms,
      ...stageTerms,
      ...injuryTypes,
      ...bodyAreas,
      ...documentDomains,
    ]).slice(0, 24),
  }
}

function buildStatusAwareKnowledgeQueries(question, context) {
  const baseQuestion = normalizeString(question)
  const variants = buildOfficialKnowledgeQueryVariants(baseQuestion)
  const contextTerms = toArray(context?.contextTokens).slice(0, 6)
  const generated = new Set([baseQuestion, ...variants])

  if (baseQuestion) {
    const joinedContext = contextTerms.join(' ')
    if (joinedContext) {
      generated.add(`${baseQuestion} ${joinedContext}`)
    }
    if (context?.claimTrack === 'idf') {
      generated.add(`${baseQuestion} אגף השיקום נכי צהל`)
    }
    if (context?.claimTrack === 'btl') {
      generated.add(`${baseQuestion} ביטוח לאומי נכות`)
    }
    if (context?.processStageLabel && context.processStageLabel !== 'שלב לא ידוע') {
      generated.add(`${baseQuestion} ${context.processStageLabel}`)
    }
  }

  for (const expansion of buildIntentBoostQueries(baseQuestion, context)) {
    generated.add(expansion)
  }

  return [...generated].map((item) => normalizeString(item)).filter(Boolean).slice(0, 8)
}

function buildIntentBoostQueries(question, context = {}) {
  const normalizedQuestion = normalizeString(question)
  const lower = normalizedQuestion.toLowerCase()
  const track = normalizeClaimTrack(context?.claimTrack)
  const expansions = []

  if (/(רכב|ניידות|vehicle|mobility|נהיגה|אביזרי נהיגה|תג חניה|זכאות לרכב)/.test(lower)) {
    if (track === 'btl') {
      expansions.push(
        `${normalizedQuestion} ביטוח לאומי ניידות`,
        `${normalizedQuestion} גמלת ניידות`,
        `${normalizedQuestion} ועדה רפואית לגודל רכב`,
        `${normalizedQuestion} אביזרי נהיגה`,
      )
    } else if (track === 'idf') {
      expansions.push(
        `${normalizedQuestion} אגף השיקום רכב רפואי`,
        `${normalizedQuestion} אגף השיקום ניידות`,
        `${normalizedQuestion} אגף השיקום אביזרי נהיגה`,
      )
    } else {
      expansions.push(
        `${normalizedQuestion} ניידות`,
        `${normalizedQuestion} רכב רפואי`,
        `${normalizedQuestion} גמלת ניידות`,
      )
    }
  }

  if (/(ועדה|committee|ועדת)/.test(lower)) {
    expansions.push(
      `${normalizedQuestion} ועדה רפואית`,
      `${normalizedQuestion} הכנה לוועדה`,
    )
  }

  if (/(זכאות|eligibility|מגיע לי|מה מגיע)/.test(lower)) {
    expansions.push(
      `${normalizedQuestion} תנאי זכאות`,
      `${normalizedQuestion} מסמכים נדרשים`,
    )
  }

  if (/(טופס|form|בדיקה|mri|ct|emg|חוות דעת|סיכום רפואי)/.test(lower)) {
    expansions.push(
      `${normalizedQuestion} מסמכים נדרשים`,
      `${normalizedQuestion} בדיקות נדרשות`,
    )
  }

  return uniqStrings(expansions).slice(0, 6)
}

function scoreOfficialHitForUserContext(item = {}, questionTokens = [], context = {}) {
  const text = [
    item?.title,
    item?.topic,
    item?.summary,
    item?.snippet,
    item?.url,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  let score = 0
  for (const token of questionTokens) {
    if (text.includes(token)) score += 5
  }
  for (const token of toArray(context?.contextTokens || [])) {
    const normalizedToken = normalizeString(token).toLowerCase()
    if (normalizedToken && text.includes(normalizedToken)) score += 2
  }

  const topic = normalizeString(item?.topic).toLowerCase()
  const url = normalizeString(item?.url).toLowerCase()
  const processStage = normalizeString(context?.processStage)
  const intent = detectKnowledgeIntent(toArray(questionTokens).join(' '))
  const title = normalizeString(item?.title).toLowerCase()

  if (processStage === 'before_first_committee' && /medical_committees|committee_preparation|ועדה/.test(`${topic} ${url}`)) {
    score += 9
  }
  if (processStage === 'before_appeal' && /appeal|ערר|ערעור/.test(`${topic} ${url}`)) {
    score += 9
  }
  if ((processStage === 'collecting_materials' || processStage === 'recognition_process') && /forms|rights|recognition|טופס|מסמך|הכרה/.test(`${topic} ${url}`)) {
    score += 7
  }
  if (context?.claimTrack === 'idf' && /shikum\.mod\.gov\.il|mod\.gov\.il/.test(url)) score += 4
  if (context?.claimTrack === 'btl' && /btl\.gov\.il/.test(url)) score += 4

  if (intent === 'vehicle') {
    if (/ניידות|רכב|vehicle|mobility|driving|אביזרי נהיגה|parking|תג חניה/.test(`${title} ${topic} ${url}`)) score += 12
    if (/committee|ועדה/.test(`${title} ${topic}`) && !/ניידות|רכב|vehicle|mobility/.test(`${title} ${topic} ${url}`)) score -= 4
  }
  if (intent === 'appeal') {
    if (/ערעור|ערר|appeal/.test(`${title} ${topic} ${url}`)) score += 12
    if (/dictionary|מילון/.test(`${title} ${topic}`)) score -= 8
  }
  if (intent === 'committee' && /committee|ועדה/.test(`${title} ${topic} ${url}`)) score += 10
  if (isWeakKnowledgeTitle(title)) score -= 10

  return score
}

function buildOfficialAnswerLines(officialHits = [], context = {}) {
  const lines = []
  const topHits = toArray(officialHits).slice(0, 3)
  if (topHits.length === 0) return lines

  lines.push('מה מצאתי במקורות הרשמיים:')
  topHits.forEach((item, index) => {
    const sourceLabel = mapSourceOrgLabel(item.authority || item.sourceOrg || '')
    const topic = normalizeString(item.topic || item.pageType)
    const summary = normalizeString(item.summary || item.snippet)
    lines.push(
      `${index + 1}. ${item.title || 'מקור רשמי'}${topic ? ` · ${topic}` : ''}${sourceLabel ? ` · ${sourceLabel}` : ''}`,
    )
    if (summary) {
      lines.push(`   ${summary}`)
    }
  })

  if (context?.processStageLabel && context.processStageLabel !== 'שלב לא ידוע') {
    lines.push(`התאמת סטטוס: המענה הותאם לשלב "${context.processStageLabel}" במסלול ${context.claimTrackLabel}.`)
  }
  return lines
}

function isOfficialSourceUrl(url = '') {
  return isTrustedOfficialUrl(url)
}

function detectKnowledgeIntent(question = '') {
  const text = normalizeString(question).toLowerCase()
  if (/(רכב|ניידות|vehicle|mobility|נהיגה|אביזרי נהיגה|תג חניה)/.test(text)) return 'vehicle'
  if (/(ערעור|ערר|appeal)/.test(text)) return 'appeal'
  if (/(ועדה|committee)/.test(text)) return 'committee'
  if (/(מסמך|טופס|בדיקה|emg|mri|ct|חוות דעת)/.test(text)) return 'documents'
  return 'general'
}

function buildIntentSpecificOfficialSummary({
  question = '',
  officialHits = [],
  rightsHints = [],
  context = {},
} = {}) {
  const intent = detectKnowledgeIntent(question)
  const topOfficial = dedupeOfficialItemsByUrl(officialHits).slice(0, 6)
  const officialRights = toArray(rightsHints)
    .filter((item) => isOfficialSourceUrl(item?.sourceUrl))
    .slice(0, 3)

  if (intent === 'vehicle') {
    const lines = []
    lines.push(`פירוט מרוכז על תחום רכב/ניידות במסלול ${context?.claimTrackLabel || 'הפעיל'}:`)
    lines.push('התחום כולל בדרך כלל זכאות לניידות, התאמות רכב, אביזרי נהיגה, תג חניה, והליכי בדיקה/ועדה לפי המסלול.')
    if (officialRights.length > 0) {
      lines.push(`זכויות/הטבות רשמיות שנמצאו: ${officialRights.map((item) => item.title).join(' | ')}.`)
    }
    if (topOfficial.length > 0) {
      lines.push('כדאי לפתוח קודם את המקורות הבאים:')
      topOfficial.slice(0, 4).forEach((item, index) => {
        lines.push(`${index + 1}. ${item.title || 'מקור רשמי'}${item.topic ? ` · ${item.topic}` : ''}`)
      })
    }
    lines.push('כדי לדייק עוד יותר, אפשר לשאול גם: "רכב רפואי", "תג חניה", "אביזרי נהיגה", "הגשת תביעת ניידות" או "ועדת גודל רכב".')
    return lines
  }

  if (intent === 'appeal') {
    const lines = []
    lines.push(`פירוט מרוכז על ערעור במסלול ${context?.claimTrackLabel || 'הפעיל'}:`)
    lines.push('במסלול זה כדאי לבדוק מהו מסלול הערעור, באילו מועדים פועלים, ואילו מסמכים רפואיים/תפקודיים צריך לצרף.')
    if (topOfficial.length > 0) {
      lines.push(`מקורות רשמיים מרכזיים: ${topOfficial.slice(0, 3).map((item) => item.title || 'מקור רשמי').join(' | ')}.`)
    }
    return lines
  }

  if (intent === 'documents') {
    const lines = []
    lines.push(`פירוט מרוכז על מסמכים במסלול ${context?.claimTrackLabel || 'הפעיל'}:`)
    lines.push('המוקד הוא איזה מסמך נדרש, מה חשוב שייכתב בו, ואיך הוא תומך בוועדה או בזכאות.')
    if (topOfficial.length > 0) {
      lines.push(`מקורות רשמיים מרכזיים: ${topOfficial.slice(0, 3).map((item) => item.title || 'מקור רשמי').join(' | ')}.`)
    }
    return lines
  }

  return []
}

function normalizeResponseLanguage(value) {
  return String(value || '').trim().toLowerCase() === 'en' ? 'en' : 'he'
}

function localizedSourceOrgLabel(sourceOrg = '', language = 'he') {
  const normalized = String(sourceOrg || '').trim().toLowerCase()
  const isEnglish = normalizeResponseLanguage(language) === 'en'
  if (normalized === 'idf' || normalized === 'mod' || normalized === 'mod_rehab') {
    return isEnglish ? 'Ministry of Defense Rehabilitation Department' : 'אגף השיקום'
  }
  if (normalized === 'btl') return isEnglish ? 'National Insurance Institute' : 'ביטוח לאומי'
  if (normalized === 'gov' || normalized === 'health_ministry') return isEnglish ? 'Gov.il / official government source' : 'Gov.il / מקור ממשלתי רשמי'
  if (normalized === 'nevo') return isEnglish ? 'Official regulations database' : 'מאגר תקנות רשמי'
  return isEnglish ? 'Official source' : 'מקור רשמי'
}

function extractRegulationReference(...values) {
  for (const value of values) {
    const text = String(value || '')
    const match = text.match(/(?:תקנה|סעיף)\s*([\dא-ת()./\-]+)/i)
    if (match?.[1]) {
      const prefix = /סעיף/i.test(match[0]) ? 'סעיף' : 'תקנה'
      return `${prefix} ${match[1]}`
    }
  }
  return ''
}

function detectOfficialMatchType(question = '', officialHits = [], confidenceScore = 0) {
  const normalizedQuestion = normalizeString(question)
  const topHit = toArray(officialHits)[0]
  if (!topHit) return 'closest'
  const haystack = normalizeString(`${topHit?.title || ''} ${topHit?.summary || ''} ${topHit?.topic || ''} ${topHit?.url || ''}`)
  if (normalizedQuestion && haystack.includes(normalizedQuestion)) return 'exact'
  if (confidenceScore >= 0.72) return 'exact'
  if (confidenceScore >= 0.4) return 'possible'
  return 'closest'
}

function inferEvidenceState(topHit, matchType = 'possible') {
  const requiredDocuments = Array.isArray(topHit?.requiredDocuments) ? topHit.requiredDocuments : []
  if (requiredDocuments.length > 0) return 'missing_supporting_evidence'
  if (matchType === 'exact') return 'supported'
  return 'possible'
}

function takeLeadingSentence(text = '', maxLength = 220) {
  const normalized = normalizeString(text)
  if (!normalized) return ''
  const sentence = normalized.split(/(?<=[.!?。]|[.!?]\s|[.]\s|[。])/).find((part) => normalizeString(part)) || normalized
  if (sentence.length <= maxLength) return sentence
  return `${sentence.slice(0, Math.max(0, maxLength - 1)).trim()}…`
}

function buildSimpleOfficialAnswer({
  topHit = null,
  question = '',
  summary = '',
  claimTrackLabel = '',
  sourceLabel = '',
  claimTrack = '',
  language = 'he',
} = {}) {
  const normalizedLanguage = normalizeResponseLanguage(language)
  const intent = detectKnowledgeIntent(question)
  const normalizedTrack = normalizeClaimTrack(claimTrack)

  if (intent === 'vehicle') {
    if (normalizedLanguage === 'en') {
      if (normalizedTrack === 'btl') {
        return 'This question is mainly about mobility rights through National Insurance, such as a mobility allowance, vehicle benefits, driving accessories, or a parking badge.'
      }
      if (normalizedTrack === 'idf') {
        return 'This question is mainly about rehabilitation transportation rights through the Ministry of Defense, such as a medical vehicle, mobility support, or driving accessories.'
      }
      return 'This question is mainly about mobility and vehicle rights, such as mobility benefits, vehicle adaptations, driving accessories, or a parking badge.'
    }

    if (normalizedTrack === 'btl') {
      return 'השאלה שלך נוגעת בעיקר לזכויות ניידות דרך ביטוח לאומי, כמו גמלת ניידות, זכאות לרכב, אביזרי נהיגה או תג חניה.'
    }
    if (normalizedTrack === 'idf') {
      return 'השאלה שלך נוגעת בעיקר לזכויות תחבורה ורכב דרך אגף השיקום, כמו רכב רפואי, ניידות, אביזרי נהיגה או התאמות מתאימות.'
    }
    return 'השאלה שלך נוגעת בעיקר לזכויות רכב וניידות, כמו ניידות, התאמות רכב, אביזרי נהיגה או תג חניה.'
  }
  if (summary) return takeLeadingSentence(summary, normalizedLanguage === 'en' ? 260 : 220)
  if (topHit) {
    if (normalizedLanguage !== 'en') {
      if (intent === 'vehicle') {
        return `מצאתי מקורות רשמיים על רכב, ניידות והתאמות רכב במסלול ${claimTrackLabel || 'הפעיל'}. עכשיו אפשר להבין מה רלוונטי במקרה שלך ואילו מסמכים כדאי להכין.`
      }
      if (intent === 'committee') {
        return `מצאתי מקורות רשמיים על ועדה רפואית במסלול ${claimTrackLabel || 'הפעיל'}. עכשיו אפשר למקד אילו מסמכים, בדיקות ושלבים חשוב להשלים לפני הוועדה.`
      }
      if (intent === 'documents') {
        return `מצאתי מקורות רשמיים על מסמכים ובדיקות במסלול ${claimTrackLabel || 'הפעיל'}. עכשיו אפשר להבין מה נדרש, מה חסר, ואיזה מסמך יחזק את התיק.`
      }
      if (intent === 'appeal') {
        return `מצאתי מקורות רשמיים על ערעור במסלול ${claimTrackLabel || 'הפעיל'}. עכשיו אפשר לבדוק מועדים, מסמכים נדרשים והשלב הבא בתהליך.`
      }
    }
    return normalizedLanguage === 'en'
      ? `An official source relevant to "${question}" was found for the ${claimTrackLabel || 'active'} track.`
      : `מצאתי מקור רשמי רלוונטי לשאלה "${question}" במסלול ${claimTrackLabel || 'הפעיל'}.`
  }
  return normalizedLanguage === 'en'
    ? `No direct official answer was found yet. MEDLEX will show the closest official sources and what to check next.`
    : 'לא נמצאה כרגע תשובה רשמית ישירה. MEDLEX יציג את המקורות הרשמיים הקרובים ביותר ומה כדאי לבדוק עכשיו.'
}

function buildSimpleWhatItMeans({
  topHit = null,
  question = '',
  claimTrack = '',
  sourceLabel = '',
  language = 'he',
} = {}) {
  const normalizedLanguage = normalizeResponseLanguage(language)
  const intent = detectKnowledgeIntent(question)
  const normalizedTrack = normalizeClaimTrack(claimTrack)

  if (intent === 'vehicle') {
    if (normalizedLanguage === 'en') {
      return normalizedTrack === 'btl'
        ? 'In practice, this means you should check whether your medical condition can support a mobility claim and which committee, forms, and tests National Insurance expects.'
        : normalizedTrack === 'idf'
          ? 'In practice, this means you should check whether your injury can support transportation or medical vehicle assistance through the Rehabilitation Department, and what documents are needed.'
          : 'In practice, this means you should clarify whether the issue is mobility, a medical vehicle, driving accessories, or a parking badge, and which track handles it.'
    }

    return normalizedTrack === 'btl'
      ? 'בפועל זה אומר שכדאי לבדוק אם המצב הרפואי שלך תומך בתביעת ניידות, ואיזו ועדה, טפסים ובדיקות ביטוח לאומי דורש.'
      : normalizedTrack === 'idf'
        ? 'בפועל זה אומר שכדאי לבדוק אם הפגיעה שלך יכולה לתמוך בסיוע תחבורתי או רכב רפואי דרך אגף השיקום, ואילו מסמכים צריך לצרף.'
        : 'בפועל זה אומר שכדאי לדייק אם מדובר בניידות, רכב רפואי, אביזרי נהיגה או תג חניה, ואיזה מסלול מטפל בזה.'
  }

  if (topHit) {
    return normalizedLanguage === 'en'
      ? `The identified information comes from ${sourceLabel} and helps clarify which conditions, documents, or official steps matter for the active track.`
      : `המידע שזוהה מגיע מ${sourceLabel} ויכול לכוון את המשתמש מה לבדוק ואיזה מסמכים או תנאים רלוונטיים למסלול הפעיל.`
  }

  return normalizedLanguage === 'en'
    ? 'Refine the question with a body area, committee type, form, or benefit type to focus the official search.'
    : 'כדאי לדייק איבר, סוג ועדה, טופס או מסלול כדי למקד את החיפוש למקור הרשמי המתאים.'
}

function isWeakKnowledgeTitle(title = '') {
  const normalized = normalizeString(title).toLowerCase()
  if (!normalized) return true
  if (normalized.length < 7) return true
  return [
    'medical care',
    'services',
    'service',
    'dictionary',
    'glossary',
    'מקור רשמי',
    'מידע רשמי',
    'home',
    'overview',
    'general information',
    'official information',
  ].includes(normalized)
}

function shouldUseIntentTitle(title = '', question = '') {
  const normalizedTitle = normalizeString(title).toLowerCase()
  const normalizedQuestion = normalizeString(question).toLowerCase()
  if (isWeakKnowledgeTitle(title)) return true
  if (!normalizedTitle || !normalizedQuestion) return false
  if (normalizedQuestion.includes(normalizedTitle) && normalizedTitle.split(/\s+/).length <= 3) return true
  return false
}

function buildKnowledgeIntentTitle(question = '', claimTrack = 'general', language = 'he') {
  const normalizedLanguage = normalizeResponseLanguage(language)
  const claimTrackLabel = mapClaimTrackLabel(claimTrack)
  const intent = detectKnowledgeIntent(question)

  if (normalizedLanguage === 'en') {
    if (intent === 'vehicle') return `Vehicle, mobility, and adaptations - ${claimTrackLabel}`
    if (intent === 'committee') return `Medical committee guidance - ${claimTrackLabel}`
    if (intent === 'documents') return `Required documents and medical evidence - ${claimTrackLabel}`
    if (intent === 'appeal') return `Appeal process guidance - ${claimTrackLabel}`
    return `Official information for "${question}"`
  }

  if (intent === 'vehicle') return `רכב, ניידות והתאמות רכב במסלול ${claimTrackLabel}`
  if (intent === 'committee') return `ועדה רפואית והיערכות במסלול ${claimTrackLabel}`
  if (intent === 'documents') return `מסמכים רפואיים ותנאים נדרשים במסלול ${claimTrackLabel}`
  if (intent === 'appeal') return `ערעור והמשך טיפול במסלול ${claimTrackLabel}`
  return `מידע רשמי עבור "${question}"`
}

function buildKnowledgeMissingList({
  topHit = null,
  firstRegulationHit = null,
  question = '',
  language = 'he',
} = {}) {
  const normalizedLanguage = normalizeResponseLanguage(language)
  const explicitMissing = uniqStrings([
    ...toArray(topHit?.requiredDocuments),
    ...toArray(firstRegulationHit?.requiredDocuments),
    ...toArray(topHit?.missingItems),
    ...toArray(firstRegulationHit?.missingItems),
  ]).slice(0, 6)

  if (explicitMissing.length > 0) {
    return explicitMissing
  }

  const text = normalizeString(`${topHit?.summary || ''} ${topHit?.snippet || ''} ${firstRegulationHit?.summary || ''}`).toLowerCase()
  const inferredMissing = []

  if (/ועדה|committee/.test(normalizeString(question).toLowerCase())) {
    inferredMissing.push(
      normalizedLanguage === 'en'
        ? 'Check whether a current medical summary is required before the committee'
        : 'בדוק אם נדרש סיכום רפואי עדכני לפני הוועדה',
    )
  }
  if (/טופס|form|application/.test(text)) {
    inferredMissing.push(
      normalizedLanguage === 'en'
        ? 'Check whether there is a required official form'
        : 'בדוק אם חסר טופס רשמי נדרש',
    )
  }
  if (/בדיקה|mri|ct|emg|report|סיכום|אישור/.test(text)) {
    inferredMissing.push(
      normalizedLanguage === 'en'
        ? 'Check whether an updated test or supporting medical report is required'
        : 'בדוק אם חסרה בדיקה עדכנית או חוות דעת רפואית תומכת',
    )
  }

  return uniqStrings(inferredMissing).slice(0, 4)
}

function buildKnowledgeNextStepList({
  topHit = null,
  officialHits = [],
  question = '',
  language = 'he',
} = {}) {
  const normalizedLanguage = normalizeResponseLanguage(language)
  return uniqStrings([
    topHit?.url
      ? normalizedLanguage === 'en'
        ? 'Open the official source and read the full eligibility conditions'
        : 'פתח את המקור הרשמי ובדוק את תנאי הזכאות המלאים'
      : '',
    officialHits.length > 1
      ? normalizedLanguage === 'en'
        ? 'Compare the first two official sources to avoid missing conditions or exceptions'
        : 'עבר גם על שני המקורות הרשמיים הראשונים כדי לא לפספס תנאים או חריגים'
      : '',
    /ועדה|committee/i.test(question)
      ? normalizedLanguage === 'en'
        ? 'Check what documents and committee type are relevant to your case'
        : 'בדוק אילו מסמכים וסוג ועדה רלוונטיים למקרה שלך'
      : '',
    /רכב|ניידות|vehicle|mobility/i.test(question)
      ? normalizedLanguage === 'en'
        ? 'Check whether the issue is mobility, vehicle adaptation, driving accessories, or a parking badge'
        : 'בדוק אם מדובר בניידות, התאמת רכב, אביזרי נהיגה או תג חניה'
      : '',
    !topHit
      ? normalizedLanguage === 'en'
        ? 'Refine the question with a body area, document, test, form, or committee type'
        : 'דייק את השאלה עם איבר, מסמך, בדיקה, טופס או סוג ועדה'
      : '',
  ]).slice(0, 4)
}

function buildKnowledgeDoctorQuestions({
  question = '',
  topHit = null,
  language = 'he',
} = {}) {
  const normalizedLanguage = normalizeResponseLanguage(language)
  const text = normalizeString(`${question} ${topHit?.summary || ''} ${topHit?.topic || ''}`).toLowerCase()
  return uniqStrings([
    /ועדה|committee/.test(text)
      ? normalizedLanguage === 'en'
        ? 'Can you write clearly how the condition limits daily functioning?'
        : 'האם אפשר לנסח בצורה ברורה איך הפגיעה מגבילה תפקוד יומיומי?'
      : '',
    /כאב|pain|נימול|חולשה|movement|תנועה/.test(text)
      ? normalizedLanguage === 'en'
        ? 'Can you document severity, frequency, and objective findings?'
        : 'האם אפשר לציין חומרה, תדירות וממצאים אובייקטיביים?'
      : '',
    /בדיקה|mri|ct|emg|hearing|vision|report/.test(text)
      ? normalizedLanguage === 'en'
        ? 'Is an updated test or specialist opinion needed now?'
        : 'האם נדרשת עכשיו בדיקה עדכנית או חוות דעת מומחה?'
      : '',
  ]).slice(0, 4)
}

function buildStructuredKnowledgeResponse({
  question = '',
  claimTrack = 'not_started',
  officialHits = [],
  regulationHits = [],
  confidence = { score: 0, level: 'low' },
  context = {},
  language = 'he',
} = {}) {
  const topHit = toArray(officialHits)[0] || null
  const firstRegulationHit =
    toArray(regulationHits)[0] ||
    toArray(officialHits).find((item) => item?.sourceType === 'local_regulation' || /regulation|תקנה|סעיף/i.test(`${item?.title || ''} ${item?.summary || ''}`)) ||
    null
  const normalizedLanguage = normalizeResponseLanguage(language)
  const sourceLabel = localizedSourceOrgLabel(topHit?.authority || topHit?.sourceOrg || claimTrack, normalizedLanguage)
  const summary = normalizeString(topHit?.summary || topHit?.snippet)
  const regulationReference =
    extractRegulationReference(topHit?.title, topHit?.summary, topHit?.url) ||
    extractRegulationReference(firstRegulationHit?.title, firstRegulationHit?.summary, firstRegulationHit?.url) ||
    normalizeString(firstRegulationHit?.title) ||
    (normalizedLanguage === 'en' ? 'Official disability regulations' : 'תקנות הנכים')
  const title = !shouldUseIntentTitle(topHit?.title, question)
    ? topHit.title
    : buildKnowledgeIntentTitle(question, claimTrack, normalizedLanguage)
  const matchType = detectOfficialMatchType(question, officialHits, Number(confidence?.score || 0))
  const evidenceState = inferEvidenceState(topHit, matchType)
  const plainAnswer = buildSimpleOfficialAnswer({
    topHit,
    question,
    summary,
    claimTrackLabel: context?.claimTrackLabel || mapClaimTrackLabel(claimTrack),
    sourceLabel,
    claimTrack,
    language: normalizedLanguage,
  })
  const whatItMeans = buildSimpleWhatItMeans({
    topHit,
    question,
    claimTrack,
    sourceLabel,
    language: normalizedLanguage,
  })
  const whyItMatters = topHit
    ? normalizedLanguage === 'en'
      ? regulationReference
        ? `This matters because ${sourceLabel} may connect your case to ${regulationReference}, eligibility conditions, or required procedural steps.`
        : `This matters because ${sourceLabel} may affect eligibility, required documents, payments, timelines, or committee preparation.`
      : regulationReference
        ? `זה חשוב כי ${sourceLabel} עשוי לקשור את המקרה שלך אל ${regulationReference}, תנאי זכאות או שלבים נדרשים בתהליך.`
        : `זה חשוב כי ${sourceLabel} עשוי להשפיע על זכאות, מסמכים נדרשים, תשלומים, לוחות זמנים או הכנה לוועדה.`
    : normalizedLanguage === 'en'
      ? 'Without an exact official match, the closest indexed source is still useful for narrowing the next step.'
      : 'גם בלי התאמה רשמית מדויקת, המקור הרשמי הקרוב ביותר עדיין עוזר לכוון את הצעד הבא.'
  const eligibilityChecks = uniqStrings([
    context?.claimTrackLabel ? (normalizedLanguage === 'en' ? `Confirm the track is ${context.claimTrackLabel}` : `בדוק שהמסלול הוא ${context.claimTrackLabel}`) : '',
    context?.processStageLabel && context.processStageLabel !== 'שלב לא ידוע'
      ? normalizedLanguage === 'en'
        ? `Confirm the current process stage is ${context.processStageLabel}`
        : `בדוק שהשלב בתהליך הוא ${context.processStageLabel}`
      : '',
    /ועדה|committee/i.test(question) ? (normalizedLanguage === 'en' ? 'Check whether this is a medical committee, appeals committee, or mobility committee' : 'בדוק אם מדובר בוועדה רפואית, ועדת ערר או ועדת ניידות') : '',
    /רכב|ניידות|vehicle|mobility/i.test(question) ? (normalizedLanguage === 'en' ? 'Check whether this is about mobility, vehicle adaptation, driving accessories, or a parking badge' : 'בדוק אם מדובר בניידות, התאמת רכב, אביזרי נהיגה או תג חניה') : '',
  ]).slice(0, 4)
  const requiredDocuments = buildKnowledgeMissingList({
    topHit,
    firstRegulationHit,
    question,
    language: normalizedLanguage,
  })
  const whatIsMissing = requiredDocuments[0]
    ? requiredDocuments[0]
    : normalizedLanguage === 'en'
      ? 'No single missing supporting item was identified in the official source. Review the conditions and linked documents.'
      : 'לא זוהה חסר חד-משמעי במקור הרשמי. כדאי לעבור על התנאים והמסמכים המקושרים.'
  const nextSteps = buildKnowledgeNextStepList({
    topHit,
    officialHits,
    question,
    language: normalizedLanguage,
  })
  const doctorQuestions = buildKnowledgeDoctorQuestions({
    question,
    topHit,
    language: normalizedLanguage,
  })
  const relatedTopics = uniqStrings([
    ...toArray(context?.bodyAreas || []),
    ...toArray(context?.documentDomains || []),
    ...tokenizeQuestion(question),
  ]).slice(0, 8)

  return {
    title,
    authority: sourceLabel,
    plain_answer: plainAnswer,
    what_it_means: whatItMeans,
    why_it_matters: whyItMatters,
    what_is_missing: whatIsMissing,
    eligibility_checks: eligibilityChecks,
    required_documents: requiredDocuments,
    next_steps: nextSteps,
    doctor_questions: doctorQuestions,
    related_topics: relatedTopics,
    confidence_score: Number(confidence?.score || 0),
    official_source: topHit?.url || firstRegulationHit?.url || '/api/regulations/local/html',
    regulation_reference: regulationReference,
    match_type: matchType,
    evidence_state: evidenceState,
  }
}

async function withKnowledgeTimeout(task, timeoutMs = 6000, fallbackValue = null) {
  let timer = null
  try {
    return await Promise.race([
      task(),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(fallbackValue), timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function getExpandedOfficialIndexResults(query = '', limit = 120, forceRefresh = false) {
  const variants = buildOfficialKnowledgeQueryVariants(query)
  const queries = variants.length > 0 ? variants : [normalizeString(query)]
  const mergedMap = new Map()

  for (const variant of queries) {
    if (!normalizeString(variant)) continue
    const result = await getOfficialKnowledgeIndex({
      query: variant,
      limit: Math.max(limit, 120),
      forceRefresh,
    }).catch(() => ({ items: [], total: 0, generatedAt: nowIso(), cached: true }))

    for (const item of toArray(result.items)) {
      const key = normalizeString(item?.url)
      if (!key || mergedMap.has(key)) continue
      mergedMap.set(key, item)
    }
  }

  return [...mergedMap.values()]
}

function splitRightsCatalogByAuthority(items = []) {
  return {
    idf: items.filter(
      (item) =>
        Array.isArray(item.authorities) &&
        item.authorities.length === 1 &&
        item.authorities.includes('idf'),
    ),
    btl: items.filter(
      (item) =>
        Array.isArray(item.authorities) &&
        item.authorities.length === 1 &&
        item.authorities.includes('btl'),
    ),
    shared: items.filter(
      (item) =>
        Array.isArray(item.authorities) &&
        item.authorities.includes('idf') &&
        item.authorities.includes('btl'),
    ),
  }
}

function buildRightEntry(item, percent) {
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    minPercent: item.minPercent,
    thresholdLabel: item.thresholdLabel,
    description: item.description,
    authorities: item.authorities,
    sourceUrl: item.sourceUrl,
    estimateText:
      item.estimateText ||
      item.estimate?.find((band) => percent >= band.min && percent <= band.max)?.amountText ||
      '',
  }
}

function splitEligibleAndMissingByAuthority(entries = []) {
  const byAuthority = {
    idf: { eligible: [], missing: [] },
    btl: { eligible: [], missing: [] },
    shared: { eligible: [], missing: [] },
  }

  for (const entry of entries) {
    const authorities = Array.isArray(entry.authorities) ? entry.authorities : []
    const key = authorities.length > 1 ? 'shared' : authorities[0]
    if (!key || !byAuthority[key]) continue
    if (entry.missingPercent > 0) byAuthority[key].missing.push(entry)
    else byAuthority[key].eligible.push(entry)
  }

  return byAuthority
}

function calculateRightsForPercentAndTrack(percentInput, claimTrackInput = 'not_started') {
  const percent = Math.max(0, Math.min(100, Number(percentInput) || 0))
  const claimTrack = normalizeClaimTrack(claimTrackInput)
  const eligible = []
  const missing = []

  for (const item of RIGHTS_CATALOG) {
    if (!isRightRelevantToTrack(item.authorities, claimTrack)) continue

    const entry = buildRightEntry(item, percent)
    if (percent >= item.minPercent) {
      eligible.push(entry)
    } else {
      missing.push({
        ...entry,
        missingPercent: item.minPercent - percent,
      })
    }
  }

  const byAuthority = splitEligibleAndMissingByAuthority([...eligible, ...missing])

  return {
    percent,
    claimTrack,
    claimTrackLabel: mapClaimTrackLabel(claimTrack),
    eligible,
    missing,
    byAuthority,
  }
}

router.get('/overview', async (_req, res) => {
  const db = await readComputedCasePrepState(_req, 'manual_recheck')
  res.json({
    dbFile: getCasePrepDbFilePath(),
    caseProfile: db.caseProfile,
    ...computeOverview(db),
    caseState: computeCaseState(db),
  })
})

router.get('/profile', async (req, res) => {
  const db = await readCasePrepState(req)
  res.json(db.caseProfile)
})

router.patch('/profile', async (req, res) => {
  const patch = req.body || {}
  if (isCasePrepSupabaseEnabled()) {
    try {
      const profile = await writeProfileSupabase(req, patch)
      return res.json(profile)
    } catch (error) {
      if (!isRecoverableSupabaseWriteError(error)) {
        throw error
      }
    }
  }
  const db = await mutateComputedCasePrepState(req, 'case_track_changed', (draft) => {
    draft.caseProfile = normalizeProfilePatch(patch, draft.caseProfile)
  })
  res.json(db.caseProfile)
})

router.get('/dashboard', async (req, res) => {
  const db = await readComputedCasePrepState(req, 'manual_recheck')
  res.json(await buildDashboardPayload(req, db))
})

router.get('/case-state', async (req, res) => {
  const db = await readComputedCasePrepState(req, 'manual_recheck')
  const officialSync = await buildOfficialIntegrationStatus(resolveClaimTrackFromRequest(req, db))
  res.json({
    caseState: computeCaseState(db),
    gaps: db.gaps || [],
    regulationMatches: db.regulationMatches || [],
    tasks: (db.tasks || []).filter((task) => isRuleBackedTaskForUi(task)).map(serializeTaskForClient),
    recentChanges: db.activityLog || [],
    trust: {
      ...recomputeDashboardSummary(db).trustBar,
      sourceState: officialSync.sourceState,
      officialIntegration: officialSync.officialIntegration,
      analysisTransparency: officialSync.analysisTransparency,
      officialSync,
    },
  })
})

router.post('/case-state/refresh', async (req, res) => {
  const db = await readComputedCasePrepState(req, 'manual_recheck')
  res.json({
    ok: true,
    caseState: computeCaseState(db),
    dashboard: await buildDashboardPayload(req, db),
  })
})

router.get('/integrations/official-status', async (req, res) => {
  const db = await readCasePrepState(req)
  const claimTrack = resolveClaimTrackFromRequest(req, db)
  res.json(await buildOfficialIntegrationStatus(claimTrack))
})

router.get('/search', async (req, res) => {
  const query = normalizeString(req.query?.q)
  const db = await readComputedCasePrepState(req, 'manual_recheck')
  const grouped = buildSearchResults(db, query)
  const knowledgeArticles = KNOWLEDGE_ARTICLES
    .map((item) => ({
      id: item.id,
      title: item.title,
      subtitle: item.summary,
      route: 'knowledge',
      score: normalizeString(`${item.title} ${item.summary}`).includes(normalizeString(query)) ? 2 : 0,
    }))
    .filter((item) => item.score > 0)
    .slice(0, 6)
  res.json({
    query,
    groups: {
      'בתיק שלך': grouped.groups.caseData,
      משימות: grouped.groups.tasks,
      תקנות: grouped.groups.regulations,
      מסמכים: grouped.groups.documents,
      'מרכז ידע': [...grouped.groups.knowledge, ...knowledgeArticles].slice(0, 8),
    },
  })
})

router.get('/onboarding', async (req, res) => {
  const db = await readCasePrepState(req)
  res.json(db.onboarding)
})

router.patch('/onboarding', async (req, res) => {
  const patch = req.body || {}
  try {
    if (isCasePrepSupabaseEnabled()) {
      const onboarding = await writeOnboardingSupabase(req, patch)
      return res.json(onboarding)
    }
  } catch (error) {
    if (!isRecoverableSupabaseWriteError(error)) {
      throw error
    }
  }

  const db = await mutateComputedCasePrepState(req, 'case_stage_changed', (draft) => {
    draft.onboarding = normalizeOnboardingPatch(patch, draft.onboarding || {})

    // Sync selected onboarding fields into profile for continuity.
    draft.caseProfile = normalizeProfilePatch(
      {
        claimantName: patch.claimantName,
        injuryDate: patch.injuryDate,
        serviceType: patch.serviceType,
        injuryDescription: patch.injuryDescription,
        hearingDate: patch.committeePlannedDate,
        unitName: patch.militaryUnit,
        dischargeDate: patch.dischargeDate,
        claimStatus: patch.claimTrack,
        existingDisabilityPercent: patch.existingDisabilityPercent,
      },
      draft.caseProfile,
    )
  })
  res.json(db.onboarding)
})

router.post('/profile/basic', async (req, res) => {
  const payload = req.body || {}
  const profilePatch = {
    claimantName: payload.claimantName,
  }
  const onboardingPatch = {
    idNumber: payload.idNumber,
    birthDate: payload.birthDate,
    maritalStatus: payload.maritalStatus,
    childrenCount: payload.childrenCount,
    city: payload.city,
    employmentStatus: payload.employmentStatus,
    ageYears: payload.ageYears,
    currentStep: payload.currentStep,
  }

  if (isCasePrepSupabaseEnabled()) {
    try {
      const [profile, onboarding] = await Promise.all([
        writeProfileSupabase(req, profilePatch),
        writeOnboardingSupabase(req, onboardingPatch),
      ])
      return res.status(201).json({ profile, onboarding })
    } catch (error) {
      if (!isRecoverableSupabaseWriteError(error)) {
        throw error
      }
    }
  }

  let nextProfile = null
  let nextOnboarding = null
  const db = await mutateComputedCasePrepState(req, 'case_stage_changed', (draft) => {
    draft.caseProfile = normalizeProfilePatch(profilePatch, draft.caseProfile)
    draft.onboarding = normalizeOnboardingPatch(onboardingPatch, draft.onboarding || {})
    nextProfile = draft.caseProfile
    nextOnboarding = draft.onboarding
  })

  return res.status(201).json({ profile: nextProfile, onboarding: nextOnboarding, caseState: computeCaseState(db) })
})

router.get('/alerts', async (req, res) => {
  const db = await readCasePrepState(req)
  res.json({ items: buildSystemAlerts(db) })
})

router.post('/alerts', async (req, res) => {
  const payload = normalizeAlertPayload(req.body || {})
  if (!payload.title) {
    return res.status(400).json({ error: 'title is required' })
  }
  if (isCasePrepSupabaseEnabled()) {
    const created = await createAlertSupabase(req, payload)
    return res.status(201).json(created)
  }
  let created = null
  await updateCasePrepDb((draft) => {
    created = {
      id: randomUUID(),
      ...payload,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    draft.alerts.unshift(created)
  })
  res.status(201).json(created)
})

router.patch('/alerts/:id', async (req, res) => {
  const { id } = req.params
  const patch = req.body || {}
  if (isCasePrepSupabaseEnabled()) {
    const updated = await updateAlertSupabase(req, id, patch)
    if (!updated) return res.status(404).json({ error: 'alert not found' })
    return res.json(updated)
  }
  let updated = null
  await updateCasePrepDb((draft) => {
    draft.alerts = draft.alerts.map((alert) => {
      if (alert.id !== id) return alert
      updated = {
        ...alert,
        ...normalizeAlertPayload({ ...alert, ...patch }),
        updatedAt: nowIso(),
      }
      return updated
    })
  })
  if (!updated) return res.status(404).json({ error: 'alert not found' })
  res.json(updated)
})

router.delete('/alerts/:id', async (req, res) => {
  const { id } = req.params
  if (isCasePrepSupabaseEnabled()) {
    await deleteAlertSupabase(req, id)
    return res.status(204).send()
  }
  await updateCasePrepDb((draft) => {
    draft.alerts = draft.alerts.filter((alert) => alert.id !== id)
  })
  res.status(204).send()
})

router.get('/calendar-events', async (req, res) => {
  const db = await readCasePrepState(req)
  const items = [...db.calendarEvents].sort((a, b) =>
    `${a.date || ''}T${a.time || ''}`.localeCompare(`${b.date || ''}T${b.time || ''}`),
  )
  res.json({ items })
})

router.post('/calendar-events', async (req, res) => {
  const payload = normalizeCalendarEventPayload(req.body || {})
  if (!payload.title) return res.status(400).json({ error: 'title is required' })
  if (!payload.date) return res.status(400).json({ error: 'date is required' })
  if (isCasePrepSupabaseEnabled()) {
    const created = await createCalendarEventSupabase(req, payload)
    return res.status(201).json(created)
  }
  let created = null
  await updateCasePrepDb((draft) => {
    created = {
      id: randomUUID(),
      ...payload,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    draft.calendarEvents.push(created)
    if (payload.eventType === 'committee') {
      draft.caseProfile = normalizeProfilePatch({ hearingDate: payload.date }, draft.caseProfile)
    }
  })
  res.status(201).json(created)
})

router.patch('/calendar-events/:id', async (req, res) => {
  const { id } = req.params
  const patch = req.body || {}
  if (isCasePrepSupabaseEnabled()) {
    const updated = await updateCalendarEventSupabase(req, id, patch)
    if (!updated) return res.status(404).json({ error: 'calendar event not found' })
    return res.json(updated)
  }
  let updatedEvent = null
  await updateCasePrepDb((draft) => {
    draft.calendarEvents = draft.calendarEvents.map((event) => {
      if (event.id !== id) return event
      updatedEvent = {
        ...event,
        ...normalizeCalendarEventPayload({ ...event, ...patch }),
        updatedAt: nowIso(),
      }
      return updatedEvent
    })
    if (updatedEvent?.eventType === 'committee' && updatedEvent?.date) {
      draft.caseProfile = normalizeProfilePatch({ hearingDate: updatedEvent.date }, draft.caseProfile)
    }
  })
  if (!updatedEvent) return res.status(404).json({ error: 'calendar event not found' })
  res.json(updatedEvent)
})

router.delete('/calendar-events/:id', async (req, res) => {
  const { id } = req.params
  if (isCasePrepSupabaseEnabled()) {
    await deleteCalendarEventSupabase(req, id)
    return res.status(204).send()
  }
  await updateCasePrepDb((draft) => {
    draft.calendarEvents = draft.calendarEvents.filter((event) => event.id !== id)
  })
  res.status(204).send()
})

router.get('/committee-prep', async (req, res) => {
  const db = await readComputedCasePrepState(req, 'manual_recheck')
  res.json(syncCommitteePrepState('default-case', db))
})

router.post('/committee-prep/sync', async (req, res) => {
  const db = await readComputedCasePrepState(req, 'manual_recheck')
  res.json(syncCommitteePrepState('default-case', db))
})

router.patch('/committee-prep', async (req, res) => {
  const patch = req.body || {}
  const db = await mutateComputedCasePrepState(req, 'case_stage_changed', (draft) => {
    const nextChecklist =
      patch.checklist !== undefined
        ? normalizeCommitteeChecklistItems(patch.checklist, ensureCommitteeChecklist(draft))
        : draft.committeePrep.checklist

    draft.committeePrep = {
      ...draft.committeePrep,
      checklist: Array.isArray(nextChecklist) ? nextChecklist : draft.committeePrep.checklist,
      keyPoints:
        patch.keyPoints !== undefined ? uniqStrings(patch.keyPoints) : draft.committeePrep.keyPoints,
      lastCommitteeFeedback:
        patch.lastCommitteeFeedback !== undefined
          ? {
              rating: normalizeNullableNumber(patch.lastCommitteeFeedback?.rating),
              whatHappened: normalizeString(patch.lastCommitteeFeedback?.whatHappened),
              resultsExpectedAt: normalizeString(patch.lastCommitteeFeedback?.resultsExpectedAt),
              updatedAt: nowIso(),
            }
          : draft.committeePrep.lastCommitteeFeedback,
      updatedAt: nowIso(),
    }
  })
  res.json(syncCommitteePrepState('default-case', db))
})

router.patch('/committee-prep/checklist/:id', async (req, res) => {
  const { id } = req.params
  const patch = req.body || {}
  let found = false
  const db = await mutateComputedCasePrepState(req, 'task_completed', (draft) => {
    const current = ensureCommitteeChecklist(draft)
    draft.committeePrep.checklist = current.map((item) => {
      if (item.id !== id) return item
      found = true
      return {
        ...item,
        checked: patch.checked !== undefined ? Boolean(patch.checked) : item.checked,
        note: normalizeString(patch.note ?? item.note),
        updatedAt: nowIso(),
      }
    })
    draft.committeePrep.updatedAt = nowIso()
  })
  if (!found) return res.status(404).json({ error: 'checklist item not found' })
  res.json(syncCommitteePrepState('default-case', db))
})

router.put('/committee-prep/answers/:questionId', async (req, res) => {
  const questionId = normalizeString(req.params.questionId)
  const answerText = normalizeString(req.body?.answerText)
  if (!questionId) return res.status(400).json({ error: 'questionId is required' })
  if (!answerText) return res.status(400).json({ error: 'answerText is required' })

  let savedAnswer = null
  let questionExists = false
  const db = await mutateComputedCasePrepState(req, 'case_stage_changed', (draft) => {
    const synced = syncCommitteePrepState('default-case', draft)
    const question = toArray(synced.questions).find((item) => item.id === questionId)
    if (!question) {
      return
    }
    questionExists = true
    const evaluation = evaluateCommitteeAnswer(question, answerText)
    const nextAnswer = normalizeCommitteeAnswerRecord({
      id: toArray(draft.committeePrep.answers).find((item) => normalizeString(item.questionId) === questionId)?.id || randomUUID(),
      caseId: 'default-case',
      questionId,
      answerText,
      aiFeedback: evaluation.feedback,
      answerQuality: evaluation.category,
      answerQualityScore: evaluation.score,
      lastUpdatedAt: nowIso(),
    })
    draft.committeePrep.answers = [
      nextAnswer,
      ...toArray(draft.committeePrep.answers).filter((item) => normalizeString(item.questionId) !== questionId),
    ]
    draft.committeePrep.practiceSessions = [
      {
        id: randomUUID(),
        question: question.questionText,
        answer: answerText,
        feedback: [evaluation.feedback],
        createdAt: nowIso(),
        updatedAt: nowIso(),
      },
      ...toArray(draft.committeePrep.practiceSessions),
    ].slice(0, 30)
    draft.committeePrep.updatedAt = nowIso()
    savedAnswer = nextAnswer
  })
  if (!questionExists) return res.status(404).json({ error: 'question not found' })

  const response = syncCommitteePrepState('default-case', db)
  const answer = toArray(response.answers).find((item) => item.questionId === questionId) || savedAnswer
  res.json({
    answer,
    committeePrep: response,
  })
})

router.post('/committee-prep/answers/:questionId/refine', async (req, res) => {
  const questionId = normalizeString(req.params.questionId)
  const mode = normalizeString(req.body?.mode || 'improve')
  const answerText = normalizeString(req.body?.answerText)
  const db = await readComputedCasePrepState(req, 'manual_recheck')
  const synced = syncCommitteePrepState('default-case', db)
  const question = toArray(synced.questions).find((item) => item.id === questionId)
  if (!question) return res.status(404).json({ error: 'question not found' })

  const refinedText = buildCommitteeAnswerRefinement({
    question,
    answerText: answerText || toArray(synced.answers).find((item) => item.questionId === questionId)?.answerText || '',
    mode,
    db,
  })

  res.json({
    questionId,
    mode,
    refinedText,
  })
})

router.post('/committee-prep/simulation/start', async (req, res) => {
  const db = await readComputedCasePrepState(req, 'manual_recheck')
  const synced = syncCommitteePrepState('default-case', db)
  const questionPool = toArray(synced.questions).slice(0, 6)
  if (questionPool.length === 0) {
    return res.status(400).json({ error: 'simulation requires generated questions' })
  }
  const session = {
    id: randomUUID(),
    caseId: 'default-case',
    startedAt: nowIso(),
    completedAt: '',
    score: null,
    currentQuestionId: questionPool[0]?.id || '',
    questionIds: questionPool.map((item) => item.id),
  }
  committeeSimulationSessions.set(session.id, session)
  const currentQuestion = toArray(synced.questions).find((item) => item.id === session.currentQuestionId) || synced.questions?.[0] || null
  if (!currentQuestion) {
    return res.status(400).json({ error: 'simulation requires generated questions' })
  }

  res.status(201).json({
    session,
    question: currentQuestion,
    committeePrep: synced,
  })
})

router.post('/committee-prep/simulation/answer', async (req, res) => {
  const sessionId = normalizeString(req.body?.sessionId)
  const answerText = normalizeString(req.body?.answerText)
  if (!sessionId) return res.status(400).json({ error: 'sessionId is required' })
  if (!answerText) return res.status(400).json({ error: 'answerText is required' })

  const session = committeeSimulationSessions.get(sessionId)
  if (!session) return res.status(404).json({ error: 'simulation session not found' })

  const currentState = await readComputedCasePrepState(req, 'manual_recheck')
  const syncedBeforeSave = syncCommitteePrepState('default-case', currentState)
  const currentQuestionId =
    normalizeString(req.body?.questionId) ||
    normalizeString(session.currentQuestionId) ||
    normalizeString(session.questionIds?.[0])
  const question = toArray(syncedBeforeSave.questions).find((item) => item.id === currentQuestionId)
  if (!question) return res.status(404).json({ error: 'question not found' })

  const evaluation = evaluateCommitteeAnswer(question, answerText)
  const turn = {
    id: randomUUID(),
    sessionId,
    questionId: currentQuestionId,
    userAnswer: answerText,
    aiFeedback: evaluation.feedback,
    score: evaluation.score,
    createdAt: nowIso(),
  }
  const questionIds = toArray(session.questionIds)
  const currentIndex = Math.max(0, questionIds.findIndex((item) => item === currentQuestionId))
  const nextQuestionId = normalizeString(questionIds[currentIndex + 1])
  const previousTurns = toArray(currentState.committeePrep?.simulationTurns).filter((item) => item.sessionId === sessionId)
  const updatedSession = {
    ...session,
    currentQuestionId: nextQuestionId,
    completedAt: nextQuestionId ? '' : nowIso(),
    score: clampPercent(
      [evaluation.score, ...previousTurns.map((item) => Number(item.score || 0))].reduce((acc, value) => acc + Number(value || 0), 0) /
        Math.max(1, previousTurns.length + 1),
    ),
  }
  committeeSimulationSessions.set(sessionId, updatedSession)

  const db = await mutateComputedCasePrepState(req, 'case_stage_changed', (draft) => {
    draft.committeePrep.simulationTurns = [turn, ...toArray(draft.committeePrep.simulationTurns)].slice(0, 60)
    const answerRecord = normalizeCommitteeAnswerRecord({
      id: toArray(draft.committeePrep.answers).find((item) => normalizeString(item.questionId) === currentQuestionId)?.id || randomUUID(),
      caseId: 'default-case',
      questionId: currentQuestionId,
      answerText,
      aiFeedback: evaluation.feedback,
      answerQuality: evaluation.category,
      answerQualityScore: evaluation.score,
      lastUpdatedAt: nowIso(),
    })
    draft.committeePrep.answers = [
      answerRecord,
      ...toArray(draft.committeePrep.answers).filter((item) => normalizeString(item.questionId) !== currentQuestionId),
    ]
    draft.committeePrep.practiceSessions = [
      {
        id: randomUUID(),
        question: question.questionText,
        answer: answerText,
        feedback: [evaluation.feedback],
        createdAt: nowIso(),
        updatedAt: nowIso(),
      },
      ...toArray(draft.committeePrep.practiceSessions),
    ].slice(0, 30)
    draft.committeePrep.updatedAt = nowIso()
  })

  const synced = syncCommitteePrepState('default-case', db)
  const nextQuestion = toArray(synced.questions).find((item) => item.id === nextQuestionId) || null
  res.json({
    turn,
    session: updatedSession,
    nextQuestion,
    done: !nextQuestion,
    committeePrep: synced,
  })
})

router.post('/committee-prep/summary/regenerate', async (req, res) => {
  const tone = normalizeString(req.body?.tone || 'default')
  const db = await mutateComputedCasePrepState(req, 'manual_recheck', (draft) => {
    draft.committeePrep.generatedSummary = generateShortSummary('default-case', draft, { tone })
    draft.committeePrep.updatedAt = nowIso()
  })
  const response = syncCommitteePrepState('default-case', db)
  res.json({
    summary: response.generatedSummary,
    committeePrep: response,
  })
})

router.post('/committee-prep/practice-session', async (req, res) => {
  const payload = req.body || {}
  const question = normalizeString(payload.question)
  const answer = normalizeString(payload.answer)
  if (!question) return res.status(400).json({ error: 'question is required' })
  if (!answer) return res.status(400).json({ error: 'answer is required' })

  let created = null
  await mutateComputedCasePrepState(req, 'case_stage_changed', (draft) => {
    const feedback = []
    if (answer.length >= 40) feedback.push('תשובה מפורטת יחסית - טוב.')
    else feedback.push('כדאי להרחיב עם דוגמאות קונקרטיות.')
    if (!/[0-9]/.test(answer)) feedback.push('כדאי לציין משך/תדירות/עוצמה אם רלוונטי.')
    if (!/שינה|הליכה|עבודה|ישיבה|אחיזה|תפקוד/.test(answer)) {
      feedback.push('כדאי להסביר איך זה פוגע בתפקוד יומיומי.')
    }

    created = {
      id: randomUUID(),
      question,
      answer,
      feedback,
      createdAt: nowIso(),
    }
    draft.committeePrep.practiceSessions = [created, ...(draft.committeePrep.practiceSessions || [])]
    draft.committeePrep.updatedAt = nowIso()
  })

  res.status(201).json(created)
})

router.post('/committee-prep/after-committee', async (req, res) => {
  const payload = req.body || {}
  const resultsExpectedAt = normalizeString(payload.resultsExpectedAt) || toDateOnlyIso(21)
  const whatHappened = normalizeString(payload.whatHappened)
  const rating = normalizeNullableNumber(payload.rating)

  if (isCasePrepSupabaseEnabled()) {
    await createTaskSupabase(req, {
      title: 'המתן/י לתוצאות הוועדה',
      description: 'מעקב אחרי פרסום החלטת הוועדה ובדיקת צעדי המשך/ערעור/מימוש זכויות.',
      status: 'todo',
      priority: 'medium',
      taskType: 'committee_followup',
      origin: 'after_committee_flow',
      dueDate: resultsExpectedAt,
    })
    await createCalendarEventSupabase(req, {
      title: 'בדיקת תוצאות ועדה',
      eventType: 'committee',
      date: resultsExpectedAt,
      time: '09:00',
      notes: 'תזכורת לבדוק אם פורסמו תוצאות ועדה רפואית.',
      reminder: '1d',
      status: 'planned',
    })
  }

  const db = await mutateComputedCasePrepState(req, 'case_stage_changed', (draft) => {
    draft.committeePrep.lastCommitteeFeedback = {
      rating,
      whatHappened,
      resultsExpectedAt,
      updatedAt: nowIso(),
    }
    draft.committeePrep.updatedAt = nowIso()
    if (!isCasePrepSupabaseEnabled()) {
      draft.tasks.unshift({
        id: randomUUID(),
        title: 'המתן/י לתוצאות הוועדה',
        shortDescription: 'מעקב אחרי פרסום החלטת הוועדה ובדיקת צעדי המשך.',
        fullReason: 'אחרי ועדה רפואית חשוב לעקוב אחרי תוצאות, ערעור אפשרי ומימוש זכויות בהתאם להחלטה.',
        whatToDo: 'בדוק אם פורסמו תוצאות הוועדה והמשך לפי החלטה, ערעור או מימוש זכויות.',
        status: 'open',
        priority: 'medium',
        sourceType: 'case_stage_rule',
        taskType: 'committee_followup',
        origin: 'after_committee_flow',
        relatedBodyPart: '',
        regulationHint: '',
        sourceCategory: '',
        dueDate: resultsExpectedAt,
        linkedEventId: '',
        notes: '',
        createdAt: nowIso(),
        updatedAt: nowIso(),
      })

      draft.calendarEvents.push({
        id: randomUUID(),
        title: 'בדיקת תוצאות ועדה',
        eventType: 'committee',
        date: resultsExpectedAt,
        time: '09:00',
        location: '',
        doctorName: '',
        specialty: '',
        relatedBodyPart: '',
        notes: 'תזכורת לבדוק אם פורסמו תוצאות ועדה רפואית.',
        reminder: '1d',
        status: 'planned',
        followUpNeeded: null,
        followUpSummary: '',
        resultDateEstimate: '',
        createdAt: nowIso(),
        updatedAt: nowIso(),
      })
    }
  })

  res.json({
    ok: true,
    committeePrep: db.committeePrep,
    dashboard: await buildDashboardPayload(req, db),
  })
})

router.get('/rights/catalog', async (_req, res) => {
  const claimTrack = normalizeClaimTrack(_req.query?.claimTrack)
  const items = RIGHTS_CATALOG.filter((item) => isRightRelevantToTrack(item.authorities, claimTrack))
  res.json({
    claimTrack,
    claimTrackLabel: mapClaimTrackLabel(claimTrack),
    items,
    groups: splitRightsCatalogByAuthority(items),
  })
})

router.post('/rights/calculate', async (req, res) => {
  let result = null
  const db = await updateCasePrepDb((draft) => {
    const fallbackTrack = normalizeClaimTrack(
      draft.rightsState?.currentClaimTrack || draft.onboarding?.claimTrack || draft.caseProfile?.claimStatus,
    )
    const claimTrack = normalizeClaimTrack(req.body?.claimTrack || fallbackTrack)
    const hasPercentInput = req.body?.percent !== undefined && req.body?.percent !== null && req.body?.percent !== ''
    const fallbackPercent =
      draft.rightsState?.currentDisabilityPercent ?? draft.caseProfile?.existingDisabilityPercent ?? 0
    const percent = hasPercentInput ? req.body?.percent : fallbackPercent

    result = calculateRightsForPercentAndTrack(percent, claimTrack)

    draft.rightsState = {
      ...draft.rightsState,
      currentDisabilityPercent: result.percent,
      currentClaimTrack: result.claimTrack,
      lastCalculation: {
        ...result,
        calculatedAt: nowIso(),
      },
      updatedAt: nowIso(),
    }
  })
  res.json(db.rightsState.lastCalculation)
})

router.get('/rights/state', async (req, res) => {
  const db = await readCasePrepState(req)
  res.json(db.rightsState)
})

router.get('/contacts-info', async (req, res) => {
  const db = await readCasePrepState(req)
  const claimTrack = resolveClaimTrackFromRequest(req, db)
  res.json({
    claimTrack,
    claimTrackLabel: mapClaimTrackLabel(claimTrack),
    contacts: CONTACTS_DIRECTORY.filter((item) => isItemRelevantToTrack(item, claimTrack)),
    usefulLinks: [
      { id: 'mod-rehab-site', title: 'אגף השיקום', url: 'https://www.shikum.mod.gov.il', authorities: ['idf'] },
      { id: 'mod-site', title: 'משרד הביטחון', url: 'https://www.mod.gov.il', authorities: ['idf'] },
      { id: 'btl-site', title: 'ביטוח לאומי', url: 'https://www.btl.gov.il', authorities: ['btl'] },
    ].filter((item) => isItemRelevantToTrack(item, claimTrack)),
    organizations: SUPPORT_RESOURCES.filter((item) => isItemRelevantToTrack(item, claimTrack)),
    knowledgeBase: KNOWLEDGE_ARTICLES.filter((item) => isItemRelevantToTrack(item, claimTrack)),
    faq: FAQ_ITEMS.filter((item) => isItemRelevantToTrack(item, claimTrack)),
  })
})

router.get('/knowledge/external-sources', async (req, res) => {
  const db = await readCasePrepState(req)
  const claimTrack = resolveClaimTrackFromRequest(req, db)
  const includeExtended = String(req.query?.includeExtended || '').toLowerCase() === '1'
  try {
    const official = await getOfficialKnowledgeIndex({ query: '', limit: 220 })
    const mergedMap = new Map()
    mergedMap.set('/api/regulations/local/html', {
      id: 'local-disability-regulations',
      title: 'תקנות הנכים (מבחנים לקביעת דרגות נכות) - קובץ מקומי',
      url: '/api/regulations/local/html',
      authority: 'gov',
      sourceType: 'local_regulation',
      topic: 'תקנות וסעיפים רשמיים',
      verifiedAt: nowIso().slice(0, 10),
    })
    for (const item of VERIFIED_EXTERNAL_SOURCES) {
      mergedMap.set(item.url, item)
    }
    for (const item of official.items) {
      if (!mergedMap.has(item.url)) {
        mergedMap.set(item.url, item)
      }
    }
    const mergedByTrack = [...mergedMap.values()].filter((item) => isItemRelevantToTrack(item, claimTrack))
    const mergedItems = includeExtended ? mergedByTrack : filterTrustedOfficialSources(mergedByTrack)
    res.json({
      claimTrack,
      claimTrackLabel: mapClaimTrackLabel(claimTrack),
      items: mergedItems,
      generatedAt: official.generatedAt,
      total: official.total,
      filteredTotal: mergedItems.length,
      cached: official.cached,
      sourcePolicy: {
        strictOfficial: !includeExtended,
        trustedDomains: TRUSTED_OFFICIAL_DOMAIN_SUFFIXES,
      },
    })
  } catch {
    const fallbackByTrack = VERIFIED_EXTERNAL_SOURCES.filter((item) => isItemRelevantToTrack(item, claimTrack))
    const fallbackItems = includeExtended ? fallbackByTrack : filterTrustedOfficialSources(fallbackByTrack)
    res.json({
      claimTrack,
      claimTrackLabel: mapClaimTrackLabel(claimTrack),
      items: fallbackItems,
      generatedAt: nowIso(),
      total: VERIFIED_EXTERNAL_SOURCES.length,
      filteredTotal: fallbackItems.length,
      cached: true,
      sourcePolicy: {
        strictOfficial: !includeExtended,
        trustedDomains: TRUSTED_OFFICIAL_DOMAIN_SUFFIXES,
      },
    })
  }
})

router.get('/knowledge/official-index', async (req, res) => {
  const query = normalizeString(req.query?.q)
  const limit = Math.max(1, Math.min(300, Number(req.query?.limit) || 120))
  const forceRefresh = String(req.query?.refresh || '').toLowerCase() === '1'
  const db = await readCasePrepState(req)
  const claimTrack = resolveClaimTrackFromRequest(req, db)
  const userContext = buildKnowledgeUserContext(db, claimTrack)
  const searchQueries = buildStatusAwareKnowledgeQueries(query, userContext)
  const questionTokens = tokenizeQuestion(query)
  try {
    if (forceRefresh) {
      await reindexOfficialKnowledge({ forceRefresh: true, maxPages: 280 }).catch(() => null)
    }

    const searchGroups = await Promise.all(
      searchQueries.map((queryText) =>
        searchOfficialKnowledge({
          query: queryText,
          limit,
        }).catch(() => ({ items: [], sourcePolicy: {} })),
      ),
    )
    const mergedSearchHits = searchGroups.flatMap((entry) => toArray(entry?.items))
    const searchPolicy = searchGroups.find((entry) => entry?.sourcePolicy)?.sourcePolicy || {}

    const resultGroups = await Promise.all(
      searchQueries.map((queryText) =>
        getOfficialKnowledgeIndex({
          query: queryText,
          limit,
          forceRefresh,
        }).catch(() => ({ items: [], total: 0, generatedAt: nowIso(), cached: true })),
      ),
    )
    const result = {
      items: resultGroups.flatMap((entry) => toArray(entry.items)),
      total: resultGroups.reduce((sum, entry) => sum + Number(entry.total || 0), 0),
      generatedAt: resultGroups[0]?.generatedAt || nowIso(),
      cached: resultGroups.every((entry) => Boolean(entry.cached)),
    }
    const expandedFallbackGroups =
      query && toArray(result.items).length < Math.min(limit, 8)
        ? await Promise.all(searchQueries.map((queryText) => getExpandedOfficialIndexResults(queryText, limit, forceRefresh).catch(() => [])))
        : []
    const expandedFallbackItems =
      expandedFallbackGroups.length > 0
        ? expandedFallbackGroups.flatMap((entry) => toArray(entry))
        : toArray(result.items)
    const byTrack = dedupeOfficialItemsByUrl(
      [
        ...mergedSearchHits,
        ...expandedFallbackItems.filter((item) => isItemRelevantToTrack(item, claimTrack)),
      ].filter((item) => {
        const org = String(item?.sourceOrg || item?.authority || '').toLowerCase()
        if (claimTrack === 'idf') return ['mod_rehab', 'mod', 'gov', 'health_ministry', 'nevo', 'idf'].includes(org)
        if (claimTrack === 'btl') return ['btl', 'gov', 'health_ministry', 'nevo'].includes(org)
        return true
      }),
    )
    const filteredItems = filterTrustedOfficialSources(byTrack)
      .map((item) => ({
        ...item,
        contextScore: scoreOfficialHitForUserContext(item, questionTokens, userContext),
      }))
      .filter((item, index, arr) => arr.findIndex((x) => normalizeString(x.url) === normalizeString(item.url)) === index)
      .sort((a, b) => Number(b.contextScore || 0) - Number(a.contextScore || 0))
      .slice(0, limit)
    return res.json({
      ...result,
      claimTrack,
      claimTrackLabel: mapClaimTrackLabel(claimTrack),
      userContext: {
        processStage: userContext.processStage,
        processStageLabel: userContext.processStageLabel,
      },
      filteredTotal: filteredItems.length,
      rawFilteredTotal: byTrack.length,
      items: filteredItems,
      sourcePolicy: {
        strictOfficial: true,
        trustedDomains: TRUSTED_OFFICIAL_DOMAIN_SUFFIXES,
        vectorStore: isOfficialKnowledgeLayerEnabled(),
        localStore: true,
        persistence: searchPolicy?.persistence || (isOfficialKnowledgeLayerEnabled() ? 'vector_store' : 'local_store'),
      },
    })
  } catch (error) {
    res.status(502).json({
      error: 'failed to load official knowledge index',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

router.get('/knowledge/search', async (req, res) => {
  const query = normalizeString(req.query?.q)
  const limit = Math.max(1, Math.min(50, Number(req.query?.limit) || 12))
  const filters = {
    sourceOrg: normalizeString(req.query?.source_org),
    pageType: normalizeString(req.query?.page_type),
    audience: normalizeString(req.query?.audience),
    bodySystem: normalizeString(req.query?.body_system),
    injuryType: normalizeString(req.query?.injury_type),
    benefitType: normalizeString(req.query?.benefit_type),
  }

  if (!query) {
    return res.status(400).json({ error: 'q is required' })
  }

  try {
    const result = await searchOfficialKnowledge({ query, filters, limit })
    return res.json({
      query,
      total: result.total || 0,
      items: toArray(result.items).map((item) => ({
        id: item.id,
        title: item.title,
        summary: item.summary || '',
        sourceUrl: item.url,
        sourceOrganization: mapSourceOrgLabel(item.sourceOrg),
        sourceOrg: item.sourceOrg,
        pageType: item.pageType,
        audience: item.audience,
        confidenceScore: Number(item.confidenceScore || 0),
        citation: {
          title: item.title,
          url: item.url,
          sourceOrg: mapSourceOrgLabel(item.sourceOrg),
        },
      })),
      sourcePolicy: result.sourcePolicy || {
        officialOnly: true,
        trustedDomains: TRUSTED_OFFICIAL_DOMAIN_SUFFIXES,
      },
      backend: {
        vectorStoreEnabled: Boolean(result.enabled),
      },
    })
  } catch (error) {
    return res.status(502).json({
      error: 'knowledge_search_failed',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

router.get('/knowledge/source/:id', async (req, res) => {
  const id = normalizeString(req.params?.id)
  if (!id) return res.status(400).json({ error: 'source id is required' })
  try {
    const source = await getOfficialKnowledgeSourceById(id)
    if (!source) return res.status(404).json({ error: 'source not found' })
    return res.json({
      ...source,
      sourceOrgLabel: mapSourceOrgLabel(source.sourceOrg),
      citation: {
        title: source.title,
        url: source.url,
        sourceOrg: mapSourceOrgLabel(source.sourceOrg),
      },
    })
  } catch (error) {
    return res.status(502).json({
      error: 'knowledge_source_fetch_failed',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

router.post('/knowledge/suggest-from-document', async (req, res) => {
  const payload = req.body || {}
  const title = normalizeString(payload.title)
  const summaryText = normalizeString(payload.summaryText)
  const findings = normalizeString(payload.findings)
  const rawText = normalizeString(payload.rawText)
  const tags = toArray(payload.tags || payload.keywords)

  if (!title && !summaryText && !findings && !rawText && tags.length === 0) {
    return res.status(400).json({ error: 'document payload is required' })
  }

  try {
    const suggestion = await suggestFromDocumentUsingOfficialKnowledge({
      title,
      summaryText,
      findings,
      rawText,
      tags,
    })
    const shouldCreateTasks = payload.createTasks === true
    const createdTasks = shouldCreateTasks
      ? await persistOfficialKnowledgeTasks(req, suggestion.generatedTasks || [])
      : []

    return res.json({
      relatedOfficialInformation: suggestion.relatedOfficialInformation || [],
      generatedTasks: suggestion.generatedTasks || [],
      createdTasks,
      medicalFindings: suggestion.medicalFindings || [],
      sourcePolicy: suggestion.sourcePolicy || {
        officialOnly: true,
        trustedDomains: TRUSTED_OFFICIAL_DOMAIN_SUFFIXES,
      },
    })
  } catch (error) {
    return res.status(502).json({
      error: 'knowledge_suggest_failed',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

router.get('/knowledge/admin/stats', async (_req, res) => {
  try {
    const stats = await getOfficialKnowledgeAdminStats()
    return res.json(stats)
  } catch (error) {
    return res.status(502).json({
      error: 'knowledge_admin_stats_failed',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

router.post('/knowledge/reindex', async (req, res) => {
  const expectedToken = normalizeString(process.env.KNOWLEDGE_REINDEX_TOKEN)
  const incomingToken = normalizeString(req.headers['x-knowledge-token'] || req.body?.token)
  if (expectedToken && incomingToken !== expectedToken) {
    return res.status(403).json({ error: 'forbidden' })
  }

  try {
    await ensureOfficialKnowledgeSchema()
    const result = await reindexOfficialKnowledge({
      forceRefresh: req.body?.forceRefresh !== false,
      maxPages: Math.max(1, Math.min(500, Number(req.body?.maxPages) || 280)),
    })
    return res.status(202).json(result)
  } catch (error) {
    return res.status(502).json({
      error: 'knowledge_reindex_failed',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

async function buildKnowledgeAnswerPayload(req, question, options = {}) {
  const normalizedQuestion = normalizeString(question)
  if (!normalizedQuestion) {
    throw new Error(JSON.stringify({ error: 'question is required' }))
  }
  const db = await readCasePrepState(req)
  const requestedClaimTrack = normalizeClaimTrack(options.claimTrack || resolveClaimTrackFromRequest(req, db))
  const claimTrack = options.claimTrack || hasProvidedClaimTrack(req)
    ? normalizeClaimTrack(requestedClaimTrack)
    : resolveKnowledgeClaimTrack(requestedClaimTrack, normalizedQuestion)
  const strictOfficial = typeof options.strictOfficial === 'boolean' ? options.strictOfficial : req.body?.strictOfficial !== false
  const responseLanguage = normalizeResponseLanguage(options.language || req.body?.language)
  const userContext = buildKnowledgeUserContext(db, claimTrack)
  const inferredTrack = inferClaimTrackFromQuestion(normalizedQuestion)
  const needsTrackClarification =
    normalizeClaimTrack(requestedClaimTrack) === 'not_started' &&
    normalizeClaimTrack(inferredTrack) === 'not_started'
  const tokens = tokenizeQuestion(normalizedQuestion)
  const searchQueries = buildStatusAwareKnowledgeQueries(normalizedQuestion, userContext)
  const [officialIndexGroups, officialExpandedGroups] = await Promise.all([
    Promise.all(
      searchQueries.map((queryText) =>
        withKnowledgeTimeout(
          () => getOfficialKnowledgeIndex({ query: queryText, limit: 80 }).catch(() => ({ items: [], total: 0 })),
          4500,
          { items: [], total: 0 },
        ),
      ),
    ),
    Promise.all(
      searchQueries.map((queryText) =>
        withKnowledgeTimeout(() => getExpandedOfficialIndexResults(queryText, 80, false).catch(() => []), 5000, []),
      ),
    ),
  ])
  const officialIndex = {
    items: officialIndexGroups.flatMap((entry) => toArray(entry?.items)),
    total: officialIndexGroups.reduce((sum, entry) => sum + Number(entry?.total || 0), 0),
  }
  const officialExpandedIndex = officialExpandedGroups.flatMap((entry) => toArray(entry))
  const officialSearchGroups = await Promise.all(
    searchQueries.map((queryText) =>
      withKnowledgeTimeout(
        () => searchOfficialKnowledge({ query: queryText, limit: 12 }).catch(() => ({ items: [], sourcePolicy: {} })),
        5000,
        { items: [], sourcePolicy: {} },
      ),
    ),
  )
  const localRegulationGroups = await Promise.all(
    searchQueries.map((queryText) =>
      withKnowledgeTimeout(
        () => searchLocalRegulation(queryText, { limit: 2 }).catch(() => ({ results: [] })),
        3500,
        { results: [] },
      ),
    ),
  )
  const officialSearchHits = officialSearchGroups.flatMap((entry) => toArray(entry?.items))
  const searchPolicy = officialSearchGroups.find((entry) => entry?.sourcePolicy)?.sourcePolicy || {}

  let regulationHits = localRegulationGroups
    .flatMap((entry) => toArray(entry?.results))
    .map((item) => {
      const regulationReference = extractRegulationReference(item?.text, item?.snippet)
      return {
        id: `local-reg-${normalizeString(item?.id) || randomUUID()}`,
        authority: 'nevo',
        title: regulationReference || `תקנות הנכים · ${normalizedQuestion}`,
        summary: normalizeString(item?.snippet || item?.text),
        topic: 'regulations',
        url: '/api/regulations/local/html',
        sourceType: 'local_regulation',
        verifiedAt: nowIso().slice(0, 10),
      }
    })
  const vectorHitsRaw = toArray(officialSearchHits)
    .filter((item) => isSourceOrgRelevantToTrack(item.sourceOrg, claimTrack))
    .map((item) => ({
      id: item.id,
      authority: item.sourceOrg,
      title: item.title,
      topic: item.pageType || '',
      url: item.url,
      sourceType: 'official_vector',
      verifiedAt: nowIso().slice(0, 10),
    }))

  const officialHitsRaw = [
    ...regulationHits,
    ...toArray(officialIndex?.items).filter((item) => isItemRelevantToTrack(item, claimTrack)),
    ...toArray(officialExpandedIndex).filter((item) => isItemRelevantToTrack(item, claimTrack)),
    ...vectorHitsRaw,
  ]
    .filter((item) => normalizeString(item?.url))
    .filter((item, index, arr) => arr.findIndex((x) => normalizeString(x.url) === normalizeString(item.url)) === index)
  const officialHits = filterTrustedOfficialSources(officialHitsRaw)
    .map((item) => ({
      ...item,
      contextScore: scoreOfficialHitForUserContext(item, tokens, userContext),
    }))
    .sort((a, b) => Number(b.contextScore || 0) - Number(a.contextScore || 0))
    .slice(0, 12)

  if (regulationHits.length === 0) {
    const fallbackRegulationQueries = uniqStrings([
      normalizedQuestion,
      ...toArray(userContext.bodyAreas),
      ...toArray(userContext.documentDomains),
      ...officialHits.slice(0, 2).map((item) => item.title),
      ...officialHits.slice(0, 2).map((item) => item.topic),
    ]).slice(0, 5)

    const fallbackRegulationGroups = await Promise.all(
      fallbackRegulationQueries.map((queryText) =>
        withKnowledgeTimeout(
          () => searchLocalRegulation(queryText, { limit: 1 }).catch(() => ({ results: [] })),
          3000,
          { results: [] },
        ),
      ),
    )

    regulationHits = fallbackRegulationGroups
      .flatMap((entry) => toArray(entry?.results))
      .map((item) => {
        const regulationReference = extractRegulationReference(item?.text, item?.snippet)
        return {
          id: `local-reg-fallback-${normalizeString(item?.id) || randomUUID()}`,
          authority: 'nevo',
          title: regulationReference || 'תקנות הנכים',
          summary: normalizeString(item?.snippet || item?.text),
          topic: 'regulations',
          url: '/api/regulations/local/html',
          sourceType: 'local_regulation',
          verifiedAt: nowIso().slice(0, 10),
        }
      })
  }

  const rightsHints = RIGHTS_CATALOG
    .filter((item) => isRightRelevantToTrack(item.authorities, claimTrack))
    .map((item) => ({ item, score: scoreQuestionRelevance(item, tokens) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((entry) => entry.item)

  const faqHints = FAQ_ITEMS
    .filter((item) => isItemRelevantToTrack(item, claimTrack))
    .map((item) => ({ item, score: scoreQuestionRelevance(item, tokens) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((entry) => entry.item)

  const confidence = inferKnowledgeConfidence({
    regulationHits: regulationHits.length,
    officialHits: officialHits.length,
    rightsHits: strictOfficial ? 0 : rightsHints.length,
    faqHits: strictOfficial ? 0 : faqHints.length,
  })

  const lines = []
  lines.push(`מענה רשמי למסלול ${mapClaimTrackLabel(claimTrack)}:`)
  lines.push(`שלב בתיק: ${userContext.processStageLabel}.`)
  lines.push('מדיניות מקור: מקורות רשמיים בלבד של אגף השיקום, ביטוח לאומי ומקורות ממשלתיים פתוחים רלוונטיים.')

  if (!strictOfficial && rightsHints.length > 0) {
    const rightsText = rightsHints.map((item) => item.title).join(' | ')
    lines.push(`זכויות רלוונטיות שנמצאו: ${rightsText}.`)
  }

  if (!strictOfficial && faqHints.length > 0) {
    lines.push(`שאלות נפוצות רלוונטיות: ${faqHints.map((item) => item.question).join(' | ')}`)
  }

  if (officialHits.length > 0) lines.push('נמצאו מקורות רשמיים תומכים, עם קישור ישיר לכל מקור.')
  else lines.push('לא נמצאה תשובה רשמית ישירה, לכן מוצגים המקורות הרשמיים הקרובים ביותר לשאלה בניסוח הנוכחי.')
  lines.push(
    ...buildIntentSpecificOfficialSummary({
      question: normalizedQuestion,
      officialHits,
      rightsHints,
      context: userContext,
    }),
  )
  lines.push(...buildOfficialAnswerLines(officialHits, userContext))
  if (strictOfficial && officialHits.length === 0) {
    lines.push('כדי לדייק עוד יותר, כדאי לציין איבר, בדיקה, סוג ועדה או סוג טופס. בינתיים מוצגים המקורות הרשמיים הקרובים ביותר שנמצאו.')
  }

  lines.push('הערה: זהו מענה מידע רשמי מונגש. הוא לא מחליף ייעוץ רפואי, משפטי או בדיקה פרטנית של התיק.')

  const baseSources = [
    ...officialHits.map((item) => ({
      id: item.id,
      authority: item.authority || 'other',
      title: item.title || 'מקור רשמי',
      topic: item.topic || '',
      snippet: '',
      url: item.url,
      sourceType: item.sourceType || 'official',
      verifiedAt: item.verifiedAt || '',
    })),
  ]
  const sources = strictOfficial
    ? baseSources
    : [
        ...baseSources,
        ...rightsHints.map((item) => ({
          id: `right-${item.id}`,
          authority: item.authorities?.join(',') || 'shared',
          title: item.title,
          topic: 'זכות והטבה',
          snippet: item.description || '',
          url: item.sourceUrl || '',
          sourceType: 'rights_catalog',
        })),
      ]

  const structured = buildStructuredKnowledgeResponse({
    question: normalizedQuestion,
    claimTrack,
    officialHits,
    regulationHits,
    confidence,
    context: userContext,
    language: responseLanguage,
  })
  const queryStatus =
    officialHits.length === 0
      ? 'missing'
      : confidence.score < 0.45
        ? 'low_confidence'
        : 'answered'
  await logOfficialKnowledgeQuery({
    query: normalizedQuestion,
    claimTrack,
    processStage: userContext.processStage,
    confidenceScore: confidence.score,
    resultCount: officialHits.length,
    hadExact: officialHits.some(
      (item) =>
        normalizeString(item?.title).includes(normalizedQuestion) || normalizeString(item?.url).includes(normalizedQuestion),
    ),
    hadRelated: officialHits.length > 0,
    status: queryStatus,
    clarificationNeeded: officialHits.length === 0 || confidence.score < 0.55,
    sourceIds: sources.map((item) => item.id),
    topicKey: detectKnowledgeIntent(normalizedQuestion) !== 'general' ? detectKnowledgeIntent(normalizedQuestion) : normalizedQuestion,
  }).catch(() => null)

  return {
    question: normalizedQuestion,
    requestedClaimTrack,
    inferredClaimTrack: inferredTrack,
    claimTrack,
    claimTrackLabel: mapClaimTrackLabel(claimTrack),
    route_resolution: {
      requested: normalizeClaimTrack(requestedClaimTrack),
      inferredFromQuestion: normalizeClaimTrack(inferredTrack),
      final: claimTrack,
      finalLabel: mapClaimTrackLabel(claimTrack),
      needsClarification: needsTrackClarification,
    },
    userContext: {
      claimTrack: userContext.claimTrack,
      claimTrackLabel: userContext.claimTrackLabel,
      processStage: userContext.processStage,
      processStageLabel: userContext.processStageLabel,
      injuryTypes: userContext.injuryTypes,
      bodyAreas: userContext.bodyAreas,
      documentDomains: userContext.documentDomains,
      disabilityPercent: userContext.disabilityPercent,
    },
    confidence,
    title: structured.title,
    authority: structured.authority,
    plain_answer: structured.plain_answer,
    what_it_means: structured.what_it_means,
    why_it_matters: structured.why_it_matters,
    what_is_missing: structured.what_is_missing,
    eligibility_checks: structured.eligibility_checks,
    required_documents: structured.required_documents,
    next_steps: structured.next_steps,
    doctor_questions: structured.doctor_questions,
    related_topics: structured.related_topics,
    confidence_score: structured.confidence_score,
    official_source: structured.official_source,
    regulation_reference: structured.regulation_reference,
    match_type: structured.match_type,
    evidence_state: structured.evidence_state,
    answer: lines.join('\n'),
    highlights: {
      regulationHits: regulationHits.length,
      officialHits: officialHits.length,
      rightsHits: strictOfficial ? 0 : rightsHints.length,
      faqHits: strictOfficial ? 0 : faqHints.length,
    },
    sources: sources.filter((item) => normalizeString(item.url)).slice(0, 12),
    sourcePolicy: {
      strictOfficial,
      checkedOfficialKnowledge: true,
      trustedDomains: TRUSTED_OFFICIAL_DOMAIN_SUFFIXES,
      regulationHits: regulationHits.length,
      officialHits: officialHits.length,
      hadRawOfficialHits: officialHitsRaw.length > 0,
      statusAware: true,
      vectorStore: isOfficialKnowledgeLayerEnabled(),
      localStore: true,
      persistence: searchPolicy?.persistence || (isOfficialKnowledgeLayerEnabled() ? 'vector_store' : 'local_store'),
    },
  }
}

async function buildKnowledgeSyncStatus() {
  const stats = await getOfficialKnowledgeAdminStats()
  const runtime = getOfficialKnowledgeRuntimeStatus()
  return {
    ok: true,
    indexedSources: Number(stats?.indexedPagesCount || 0),
    ready: Number(stats?.indexedPagesCount || 0) > 0,
    lastCrawlTime: stats?.lastCrawlTime || '',
    lastPriorityCrawlTime: stats?.lastPriorityCrawlTime || '',
    runtime: {
      enabled: Boolean(runtime?.enabled ?? true),
      localStoreEnabled: Boolean(runtime?.localStoreEnabled ?? true),
      vectorStoreEnabled: Boolean(runtime?.vectorStoreEnabled),
      schedulerStarted: Boolean(runtime?.schedulerStarted),
      lastReindexStartedAt: runtime?.lastReindexStartedAt || '',
      lastReindexFinishedAt: runtime?.lastReindexFinishedAt || '',
      lastReindexError: runtime?.lastReindexError || '',
    },
    failedPages: toArray(stats?.failedPages).slice(0, 10),
    lowConfidenceQueries: toArray(stats?.lowConfidenceQueries).slice(0, 10),
    topUserQueries: toArray(stats?.topUserQueries).slice(0, 10),
  }
}

router.get('/knowledge/sync-status', async (_req, res) => {
  try {
    const payload = await buildKnowledgeSyncStatus()
    return res.json(payload)
  } catch (error) {
    return res.status(502).json({
      error: 'knowledge_sync_status_failed',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

router.post('/knowledge/sync', async (req, res) => {
  const expectedToken = normalizeString(process.env.KNOWLEDGE_REINDEX_TOKEN)
  const incomingToken = normalizeString(req.headers['x-knowledge-token'] || req.body?.token)
  if (expectedToken && incomingToken !== expectedToken) {
    return res.status(403).json({ error: 'forbidden' })
  }

  try {
    await ensureOfficialKnowledgeSchema()
    const result = await reindexOfficialKnowledge({
      forceRefresh: req.body?.forceRefresh !== false,
      maxPages: Math.max(1, Math.min(500, Number(req.body?.maxPages) || 120)),
    })
    const status = await buildKnowledgeSyncStatus()
    return res.status(202).json({
      ok: true,
      sync: result,
      status,
    })
  } catch (error) {
    return res.status(502).json({
      error: 'knowledge_sync_failed',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

router.get('/knowledge/source-catalog', async (req, res) => {
  try {
    const query = normalizeString(req.query?.q)
    const topic = normalizeString(req.query?.topic).toLowerCase()
    const limit = Math.max(1, Math.min(100, Number(req.query?.limit) || 40))
    const db = await readCasePrepState(req)
    const claimTrack = normalizeClaimTrack(req.query?.claimTrack || resolveClaimTrackFromRequest(req, db))
    const index = await getOfficialKnowledgeIndex({
      query,
      limit: Math.max(limit, 120),
      forceRefresh: false,
    }).catch(() => ({ items: [], total: 0, generatedAt: '', cached: true }))

    const items = toArray(index?.items)
      .filter((item) => isItemRelevantToTrack(item, claimTrack))
      .filter((item) => !topic || normalizeString(item?.topic).toLowerCase().includes(topic))
      .slice(0, limit)
      .map((item) => ({
        id: item.id,
        title: normalizeString(item.title || 'מקור רשמי'),
        authority: item.authority || item.sourceOrg || 'other',
        authorityLabel: mapSourceOrgLabel(item.authority || item.sourceOrg || 'other'),
        topic: item.topic || '',
        url: item.url || '',
        verifiedAt: item.verifiedAt || '',
        sourceType: item.sourceType || 'official',
      }))

    return res.json({
      ok: true,
      query,
      topic,
      claimTrack,
      claimTrackLabel: mapClaimTrackLabel(claimTrack),
      total: items.length,
      items,
    })
  } catch (error) {
    return res.status(502).json({
      error: 'knowledge_source_catalog_failed',
      details: error instanceof Error ? error.message : String(error),
    })
  }
})

router.post('/knowledge/query', async (req, res) => {
  const question = normalizeString(req.body?.question)
  if (!question) return res.status(400).json({ error: 'question is required' })

  try {
    const result = await buildKnowledgeAnswerPayload(req, question, {
      claimTrack: req.body?.claimTrack,
      strictOfficial: req.body?.strictOfficial !== false,
      language: req.body?.language,
    })
    const sync = await buildKnowledgeSyncStatus().catch(() => ({ ok: false, ready: false, indexedSources: 0 }))
    return res.json({
      ok: true,
      route: result.route_resolution,
      sync,
      answer: {
        title: result.title,
        short: result.plain_answer,
        practicalMeaning: result.what_it_means,
        whyItMatters: result.why_it_matters,
        missingToRefine: result.what_is_missing,
        nextSteps: result.next_steps,
        requiredDocuments: result.required_documents,
        doctorQuestions: result.doctor_questions,
        relatedTopics: result.related_topics,
        confidence: result.confidence,
        regulationReference: result.regulation_reference,
      },
      userContext: result.userContext,
      sources: result.sources,
      sourcePolicy: result.sourcePolicy,
      raw: result,
    })
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error)
    return res.status(502).json({
      error: 'knowledge_query_failed',
      details,
    })
  }
})

router.post('/knowledge/ask', async (req, res) => {
  const question = normalizeString(req.body?.question)
  if (!question) return res.status(400).json({ error: 'question is required' })

  try {
    const result = await buildKnowledgeAnswerPayload(req, question)
    return res.json(result)
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error)
    try {
      const parsed = JSON.parse(details)
      return res.status(400).json(parsed)
    } catch {
      return res.status(502).json({ error: 'knowledge_ask_failed', details })
    }
  }
})

router.get('/documents', async (req, res) => {
  const db = await readComputedCasePrepState(req, 'manual_recheck')
  res.json({ items: buildDocumentsForClient(db) })
})

router.post('/documents', async (req, res) => {
  const payload = normalizeDocumentPayload(req.body || {})
  if (!payload.title) {
    return res.status(400).json({ error: 'title is required' })
  }
  const ai = aiClassifyDocument(payload, null)
  const structuredData = buildStructuredDocumentProfile({
    rawText: normalizeString(payload.documentText || payload.summaryText || payload.findings),
    suggested: {
      title: payload.title,
      category: payload.category || ai.category,
      specialty: payload.specialty || ai.specialty,
      summaryText: payload.summaryText,
      findings: payload.findings,
      source: payload.source,
    },
    ai,
    guidance: {
      missingEvidence: [],
      recommendations: payload.recommendations || [],
    },
  })
  const enrichedPayload = {
    ...payload,
    userId: payload.userId || getCasePrepOwnerUserId(req),
    caseId: payload.caseId || 'default-case',
    fileName: payload.fileName || payload.title,
    type: ai.documentType,
    category: payload.category || ai.category,
    specialty: payload.specialty || ai.specialty,
    summaryText: payload.summaryText || ai.aiSummary,
    analysisSummary: payload.analysisSummary || payload.summaryText || ai.aiSummary,
    ocrStatus: payload.ocrStatus || 'completed',
    aiStatus: payload.aiStatus || 'completed',
    bodyAreas: uniqStrings([...toArray(payload.bodyAreas), ...toArray(structuredData.bodyAreas)]),
    medicalFindings: uniqStrings([
      ...toArray(payload.medicalFindings),
      ...toArray(structuredData.diagnoses),
      ...toArray(structuredData.objectiveFindings),
    ]).slice(0, 6),
    evidenceStrength: payload.evidenceStrength || 'medium',
    tags: ai.aiTags,
    processingStatus: payload.processingStatus || 'analyzed',
    documentText: payload.documentText || '',
    scanMethod: payload.scanMethod || 'manual',
    scanTextLength: payload.scanTextLength ?? normalizeString(payload.documentText).length,
    documentTypeConfidence: payload.documentTypeConfidence ?? ai.confidence,
    categoryConfidence: payload.categoryConfidence ?? ai.confidence,
    providerName: payload.providerName || structuredData.providerName,
    doctorName: payload.doctorName || structuredData.doctorName,
    laterality: payload.laterality || structuredData.laterality,
    severityLabel: payload.severityLabel || structuredData.severityLabel,
    medicalDomains: uniqStrings([...toArray(payload.medicalDomains), ...toArray(structuredData.medicalDomains)]),
    diagnoses: uniqStrings([...toArray(payload.diagnoses), ...toArray(structuredData.diagnoses)]),
    symptoms: uniqStrings([...toArray(payload.symptoms), ...toArray(structuredData.symptoms)]),
    objectiveFindings: uniqStrings([...toArray(payload.objectiveFindings), ...toArray(structuredData.objectiveFindings)]),
    functionalImpact: uniqStrings([...toArray(payload.functionalImpact), ...toArray(structuredData.functionalImpact)]),
    recommendations: uniqStrings([...toArray(payload.recommendations), ...toArray(structuredData.recommendations)]),
    doctorPrepPrompts: uniqStrings([...toArray(payload.doctorPrepPrompts), ...toArray(structuredData.doctorPrepPrompts)]),
    structuredData,
  }
  if (isCasePrepSupabaseEnabled()) {
    try {
      const created = await createDocumentSupabase(req, enrichedPayload, null)
      return res.status(201).json({ ...created, ai })
    } catch (error) {
      if (!isRecoverableSupabaseWriteError(error)) throw error
      const created = await createDocumentLocal(req, enrichedPayload, null, enrichedPayload.title || 'מסמך רפואי')
      return res.status(201).json({ ...created, ai, persistence: 'local_fallback' })
    }
  }

  const created = await createDocumentLocal(req, enrichedPayload, null, enrichedPayload.title || 'מסמך רפואי')
  return res.status(201).json({ ...created, ai })
})

router.delete('/documents/:id', async (req, res) => {
  const { id } = req.params
  if (!id) {
    return res.status(400).json({ error: 'document id is required' })
  }

  if (isCasePrepSupabaseEnabled()) {
    const deleted = await deleteDocumentSupabase(req, id)
    if (!deleted) return res.status(404).json({ error: 'document not found' })
    return res.status(204).send()
  }

  let found = false
  await mutateComputedCasePrepState(req, 'manual_recheck', (draft) => {
    const next = draft.documents.filter((doc) => {
      const keep = doc.id !== id
      if (!keep) found = true
      return keep
    })
    draft.documents = next
  })
  if (!found) {
    return res.status(404).json({ error: 'document not found' })
  }
  return res.status(204).send()
})

router.patch('/documents/:id', async (req, res) => {
  const { id } = req.params
  const payload = normalizeDocumentPayload(req.body || {})
  if (!id) return res.status(400).json({ error: 'document id is required' })

  if (isCasePrepSupabaseEnabled()) {
    return res.status(501).json({ error: 'document updates are not connected yet' })
  }

  let updatedDocument = null
  const db = await mutateComputedCasePrepState(req, 'document_analysis_completed', (draft) => {
    draft.documents = toArray(draft.documents).map((document) => {
      if (document.id !== id) return document
      const mergedDocument = {
        ...document,
        ...payload,
        title: payload.title || document.title,
        category: payload.category || document.category,
        specialty: payload.specialty || document.specialty,
        documentDate: payload.documentDate || document.documentDate,
        source: payload.source || document.source,
        summaryText: payload.summaryText || document.summaryText,
        findings: payload.findings || document.findings,
        documentText: payload.documentText || document.documentText || '',
      }
      const rebuiltStructured = buildStructuredDocumentProfile({
        rawText: normalizeString(mergedDocument.documentText),
        suggested: {
          title: mergedDocument.title,
          category: mergedDocument.category,
          specialty: mergedDocument.specialty,
          summaryText: mergedDocument.summaryText,
          findings: mergedDocument.findings,
          source: mergedDocument.source,
        },
        ai: {
          confidence: Number(payload.documentTypeConfidence || document.documentTypeConfidence || payload.categoryConfidence || document.categoryConfidence || 0),
          category: mergedDocument.category,
        },
        guidance: {
          missingEvidence: toArray(payload.missingEvidence || document.missingEvidence),
          recommendations: toArray(payload.recommendations || document.recommendations),
        },
      })
      updatedDocument = {
        ...mergedDocument,
        analysisSummary: payload.analysisSummary || payload.summaryText || document.analysisSummary || document.summaryText,
        providerName: payload.providerName || rebuiltStructured.providerName,
        doctorName: payload.doctorName || rebuiltStructured.doctorName,
        laterality: payload.laterality || rebuiltStructured.laterality,
        severityLabel: payload.severityLabel || rebuiltStructured.severityLabel,
        bodyAreas: uniqStrings([...toArray(mergedDocument.bodyAreas), ...toArray(rebuiltStructured.bodyAreas)]),
        medicalFindings: uniqStrings([
          ...toArray(mergedDocument.medicalFindings),
          ...toArray(rebuiltStructured.diagnoses),
          ...toArray(rebuiltStructured.objectiveFindings),
        ]).slice(0, 8),
        medicalDomains: uniqStrings([...toArray(mergedDocument.medicalDomains), ...toArray(rebuiltStructured.medicalDomains)]),
        diagnoses: uniqStrings([...toArray(mergedDocument.diagnoses), ...toArray(rebuiltStructured.diagnoses)]),
        symptoms: uniqStrings([...toArray(mergedDocument.symptoms), ...toArray(rebuiltStructured.symptoms)]),
        objectiveFindings: uniqStrings([
          ...toArray(mergedDocument.objectiveFindings),
          ...toArray(rebuiltStructured.objectiveFindings),
        ]),
        functionalImpact: uniqStrings([
          ...toArray(mergedDocument.functionalImpact),
          ...toArray(rebuiltStructured.functionalImpact),
        ]),
        recommendations: uniqStrings([
          ...toArray(mergedDocument.recommendations),
          ...toArray(rebuiltStructured.recommendations),
        ]),
        doctorPrepPrompts: uniqStrings([
          ...toArray(mergedDocument.doctorPrepPrompts),
          ...toArray(rebuiltStructured.doctorPrepPrompts),
        ]),
        structuredData: {
          ...rebuiltStructured,
          ...(mergedDocument.structuredData && typeof mergedDocument.structuredData === 'object'
            ? mergedDocument.structuredData
            : {}),
          bodyAreas: uniqStrings([...toArray(rebuiltStructured.bodyAreas), ...toArray(mergedDocument.structuredData?.bodyAreas)]),
          diagnoses: uniqStrings([...toArray(rebuiltStructured.diagnoses), ...toArray(mergedDocument.structuredData?.diagnoses)]),
          objectiveFindings: uniqStrings([
            ...toArray(rebuiltStructured.objectiveFindings),
            ...toArray(mergedDocument.structuredData?.objectiveFindings),
          ]),
          functionalImpact: uniqStrings([
            ...toArray(rebuiltStructured.functionalImpact),
            ...toArray(mergedDocument.structuredData?.functionalImpact),
          ]),
        },
        updatedAt: nowIso(),
      }
      return updatedDocument
    })
    if (updatedDocument) {
      draft.activityLog = [
        {
          id: randomUUID(),
          type: 'document_updated',
          title: 'עודכן מסמך רפואי',
          description: updatedDocument.title || 'מסמך רפואי',
          relatedDocumentId: updatedDocument.id,
          sourceTransparency: 'מקור: מסמך שהועלה',
          createdAt: nowIso(),
        },
        ...(Array.isArray(draft.activityLog) ? draft.activityLog : []),
      ].slice(0, 160)
    }
  })

  if (!updatedDocument) {
    return res.status(404).json({ error: 'document not found' })
  }

  const documents = buildDocumentsForClient(db)
  const serialized = documents.find((document) => document.id === updatedDocument.id) || updatedDocument
  return res.json(serialized)
})

router.post('/documents/upload', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'file is required' })
  }

  const payload = normalizeDocumentPayload(req.body || {})
  const auto = await buildDocumentAutofill(payload, req.file)
  const ownerUserId = getCasePrepOwnerUserId(req)
  const resolvedFolderLabel = inferDocumentFolderFromCategory(auto.suggested.category || auto.ai?.category || 'כללי')
  const targetDir = path.join(
    uploadsDir,
    sanitizeStorageSegment(ownerUserId),
    sanitizeStorageSegment(resolvedFolderLabel, 'general'),
  )
  let finalStoredPath = req.file.path
  try {
    await fs.mkdir(targetDir, { recursive: true })
    finalStoredPath = path.join(targetDir, req.file.filename)
    if (finalStoredPath !== req.file.path) {
      await fs.rename(req.file.path, finalStoredPath)
    }
  } catch {
    finalStoredPath = req.file.path
  }

  const title = auto.suggested.title || req.file.originalname
  const ocrStatus = auto?.scan?.textLength > 0 ? 'completed' : 'failed'
  const aiStatus = auto?.ai ? 'completed' : 'failed'
  const structuredData = auto.structuredData || {}
  const derivedMedicalFindings = uniqStrings([
    ...splitDocumentInsights(auto.suggested.findings || auto.suggested.summaryText),
    ...toArray(structuredData.diagnoses),
    ...toArray(structuredData.objectiveFindings),
    ...toArray(structuredData.symptoms),
  ]).slice(0, 8)
  const fileInfo = {
    originalName: req.file.originalname,
    storedName: req.file.filename,
    mimeType: req.file.mimetype,
    sizeBytes: req.file.size,
    relativePath: path.relative(process.cwd(), finalStoredPath),
    folder: resolvedFolderLabel,
  }

  if (isCasePrepSupabaseEnabled()) {
    const documentPayload = {
        ...payload,
        userId: ownerUserId,
        caseId: payload.caseId || 'default-case',
        title,
        fileName: req.file.originalname,
        type: inferDocumentFileType({ file: fileInfo }),
        category: auto.suggested.category,
        specialty: auto.suggested.specialty,
        documentDate: auto.suggested.documentDate,
        source: auto.suggested.source,
        summaryText: auto.suggested.summaryText,
        findings: auto.suggested.findings,
        ocrStatus,
        aiStatus,
        analysisSummary: auto.suggested.summaryText || auto.suggested.findings || auto.ai?.aiSummary,
        bodyAreas: uniqStrings([...toArray(payload.bodyAreas), ...toArray(structuredData.bodyAreas)]),
        medicalFindings: derivedMedicalFindings,
        evidenceStrength: auto?.guidance?.quality?.score >= 75 ? 'strong' : auto?.guidance?.quality?.score >= 45 ? 'medium' : 'weak',
        tags: auto.ai.aiTags,
        processingStatus:
          ocrStatus === 'failed' || auto?.guidance?.quality?.level === 'low' ? 'requires_review' : 'analyzed',
        documentText: auto.rawText || normalizeScannedText(payload.documentText || ''),
        extractedText: auto.rawText || normalizeScannedText(payload.documentText || ''),
        scanMethod: auto?.scan?.method || 'none',
        scanTextLength: auto?.scan?.textLength || 0,
        documentTypeConfidence: auto?.ai?.confidence || null,
        categoryConfidence: auto?.ai?.confidence || null,
        providerName: structuredData.providerName || auto.suggested.source,
        doctorName: structuredData.doctorName || '',
        laterality: structuredData.laterality || '',
        severityLabel: structuredData.severityLabel || '',
        medicalDomains: toArray(structuredData.medicalDomains),
        diagnoses: toArray(structuredData.diagnoses),
        symptoms: toArray(structuredData.symptoms),
        objectiveFindings: toArray(structuredData.objectiveFindings),
        functionalImpact: toArray(structuredData.functionalImpact),
        recommendations: toArray(structuredData.recommendations),
        doctorPrepPrompts: toArray(structuredData.doctorPrepPrompts),
        missingEvidence: toArray(structuredData.missingEvidence),
        structuredData,
      }
    try {
      const created = await createDocumentSupabase(req, documentPayload, fileInfo)
      const officialKnowledgeTasks = await persistOfficialKnowledgeTasks(req, auto?.officialKnowledge?.generatedTasks || [])
      return res.status(201).json({
        ...created,
        ai: auto.ai,
        auto,
        relatedOfficialInformation: auto?.officialKnowledge?.relatedOfficialInformation || [],
        generatedOfficialTasks: officialKnowledgeTasks,
      })
    } catch (error) {
      if (!isRecoverableSupabaseWriteError(error)) throw error
      const created = await createDocumentLocal(req, documentPayload, fileInfo, title || req.file.originalname || 'מסמך רפואי')
      return res.status(201).json({
        ...created,
        ai: auto.ai,
        auto,
        relatedOfficialInformation: auto?.officialKnowledge?.relatedOfficialInformation || [],
        generatedOfficialTasks: [],
        persistence: 'local_fallback',
      })
    }
  }

  let created = null
  await mutateComputedCasePrepState(req, 'document_uploaded', (draft) => {
    created = {
      id: randomUUID(),
      ...payload,
      userId: ownerUserId,
      caseId: payload.caseId || 'default-case',
      title,
      fileName: req.file.originalname,
      type: inferDocumentFileType({ file: fileInfo }),
      category: auto.suggested.category,
      specialty: auto.suggested.specialty,
      documentDate: auto.suggested.documentDate,
      source: auto.suggested.source,
      summaryText: auto.suggested.summaryText,
      findings: auto.suggested.findings,
      ocrStatus,
      aiStatus,
      analysisSummary: auto.suggested.summaryText || auto.suggested.findings || auto.ai?.aiSummary,
      bodyAreas: uniqStrings([...toArray(payload.bodyAreas), ...toArray(structuredData.bodyAreas)]),
      medicalFindings: derivedMedicalFindings,
      evidenceStrength: auto?.guidance?.quality?.score >= 75 ? 'strong' : auto?.guidance?.quality?.score >= 45 ? 'medium' : 'weak',
      tags: auto.ai.aiTags,
      processingStatus:
        ocrStatus === 'failed' || auto?.guidance?.quality?.level === 'low' ? 'requires_review' : 'analyzed',
      documentText: auto.rawText || normalizeScannedText(payload.documentText || ''),
      extractedText: auto.rawText || normalizeScannedText(payload.documentText || ''),
      scanMethod: auto?.scan?.method || 'none',
      scanTextLength: auto?.scan?.textLength || 0,
      documentTypeConfidence: auto?.ai?.confidence || null,
      categoryConfidence: auto?.ai?.confidence || null,
      providerName: structuredData.providerName || auto.suggested.source,
      doctorName: structuredData.doctorName || '',
      laterality: structuredData.laterality || '',
      severityLabel: structuredData.severityLabel || '',
      medicalDomains: toArray(structuredData.medicalDomains),
      diagnoses: toArray(structuredData.diagnoses),
      symptoms: toArray(structuredData.symptoms),
      objectiveFindings: toArray(structuredData.objectiveFindings),
      functionalImpact: toArray(structuredData.functionalImpact),
      recommendations: toArray(structuredData.recommendations),
      doctorPrepPrompts: toArray(structuredData.doctorPrepPrompts),
      missingEvidence: toArray(structuredData.missingEvidence),
      structuredData,
      file: fileInfo,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    draft.documents.unshift(created)
    draft.activityLog = [
      {
        id: randomUUID(),
        type: 'document_uploaded',
        title: 'נותח מסמך חדש',
        description: created.title || req.file.originalname || 'מסמך רפואי',
        relatedDocumentId: created.id,
        sourceTransparency: 'מקור: מסמך שהועלה',
        createdAt: nowIso(),
      },
      {
        id: randomUUID(),
        type: 'ocr_completed',
        title: 'הושלם OCR למסמך',
        description: created.title || req.file.originalname || 'מסמך רפואי',
        relatedDocumentId: created.id,
        sourceTransparency: 'מקור: מסמך שהועלה',
        createdAt: nowIso(),
      },
      {
        id: randomUUID(),
        type: 'ai_analysis_completed',
        title: 'הושלם ניתוח AI למסמך',
        description: created.title || req.file.originalname || 'מסמך רפואי',
        relatedDocumentId: created.id,
        sourceTransparency: 'מבוסס על ניתוח פנימי בלבד',
        createdAt: nowIso(),
      },
      ...(Array.isArray(draft.activityLog) ? draft.activityLog : []),
    ].slice(0, 160)
  })
  const officialKnowledgeTasks = await persistOfficialKnowledgeTasks(req, auto?.officialKnowledge?.generatedTasks || [])
  return res.status(201).json({
    ...created,
    ai: auto.ai,
    auto,
    relatedOfficialInformation: auto?.officialKnowledge?.relatedOfficialInformation || [],
    generatedOfficialTasks: officialKnowledgeTasks,
  })
})

router.post('/documents/scan', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'file is required' })
  }

  const payload = normalizeDocumentPayload(req.body || {})
  try {
    const auto = await buildDocumentAutofill(payload, req.file)
    return res.json({
      ...auto,
      relatedOfficialInformation: auto?.officialKnowledge?.relatedOfficialInformation || [],
    })
  } finally {
    // Scan endpoint is preview-only: remove temp file after extracting.
    await fs.unlink(req.file.path).catch(() => {})
  }
})

router.get('/body-journal', async (req, res) => {
  const db = await readComputedCasePrepState(req, 'manual_recheck')
  res.json({ items: db.bodyJournal })
})

router.post('/body-journal', async (req, res) => {
  const payload = normalizeBodyJournalPayload(req.body || {})
  if (!payload.bodyPart) {
    return res.status(400).json({ error: 'bodyPart is required' })
  }
  if (!payload.symptomType) {
    return res.status(400).json({ error: 'symptomType is required' })
  }
  if (isCasePrepSupabaseEnabled()) {
    try {
      const created = await createBodyEntrySupabase(req, payload)
      return res.status(201).json(created)
    } catch (error) {
      if (!isRecoverableSupabaseWriteError(error)) throw error
      const created = await createBodyEntryLocal(req, payload)
      return res.status(201).json({ ...created, persistence: 'local_fallback' })
    }
  }

  const created = await createBodyEntryLocal(req, payload)
  return res.status(201).json(created)
})

router.patch('/body-journal/:id', async (req, res) => {
  const { id } = req.params
  if (!id) return res.status(400).json({ error: 'body journal id is required' })
  const payload = normalizeBodyJournalPayload(req.body || {})

  if (isCasePrepSupabaseEnabled()) {
    return res.status(501).json({ error: 'body journal updates are not connected yet' })
  }

  let updated = null
  await mutateComputedCasePrepState(req, 'body_map_entry_added', (draft) => {
    draft.bodyJournal = toArray(draft.bodyJournal).map((entry) => {
      if (entry.id !== id) return entry
      updated = {
        ...entry,
        ...payload,
        occurredAt: payload.occurredAt || entry.occurredAt || nowIso(),
        updatedAt: nowIso(),
      }
      return updated
    })

    if (updated) {
      draft.activityLog = [
        {
          id: randomUUID(),
          type: 'body_map_entry_updated',
          title: 'עודכן דיווח במפת הגוף',
          description: `${updated.bodyPart || 'אזור גוף'} · ${updated.symptomType || 'סימפטום'} · עוצמה ${updated.severity || 0}/10`,
          relatedBodyMapEntryId: updated.id,
          sourceTransparency: 'מקור: דיווח במפת גוף',
          createdAt: nowIso(),
        },
        ...(Array.isArray(draft.activityLog) ? draft.activityLog : []),
      ].slice(0, 160)
    }
  })

  if (!updated) {
    return res.status(404).json({ error: 'body journal entry not found' })
  }

  return res.json(updated)
})

router.delete('/body-journal/:id', async (req, res) => {
  const { id } = req.params
  if (isCasePrepSupabaseEnabled()) {
    await deleteBodyEntrySupabase(req, id)
    return res.status(204).send()
  }
  await mutateComputedCasePrepState(req, 'manual_recheck', (draft) => {
    draft.bodyJournal = draft.bodyJournal.filter((entry) => entry.id !== id)
  })
  res.status(204).send()
})

router.get('/tasks', async (req, res) => {
  const db = await readComputedCasePrepState(req, 'manual_recheck')
  res.json({ items: (db.tasks || []).filter((task) => isRuleBackedTaskForUi(task)).map(serializeTaskForClient) })
})

router.post('/tasks', async (req, res) => {
  const payload = normalizeTaskPayload(req.body || {})
  if (!payload.title) {
    return res.status(400).json({ error: 'title is required' })
  }
  if (isCasePrepSupabaseEnabled()) {
    try {
      const created = await createTaskSupabase(req, payload)
      return res.status(201).json(created)
    } catch (error) {
      if (!isRecoverableSupabaseWriteError(error)) throw error
      const created = await createTaskLocal(req, payload)
      return res.status(201).json({ ...created, persistence: 'local_fallback' })
    }
  }
  const created = await createTaskLocal(req, payload)
  res.status(201).json(created)
})

router.patch('/tasks/:id', async (req, res) => {
  const { id } = req.params
  const patch = req.body || {}
  const requestedCanonicalKey = normalizeString(patch.canonicalKey)
  const staleTaskFallback = () =>
    serializeTaskForClient(
      normalizeTaskRecord({
        id,
        canonicalKey: requestedCanonicalKey,
        title: normalizeString(patch.title) || 'משימה',
        shortDescription: 'המשימה רועננה מחדש במערכת.',
        fullReason: 'המערכת עדכנה מחדש את רשימת המשימות בזמן הפעולה.',
        whatToDo: 'רענן את רשימת המשימות כדי לראות את המצב המעודכן.',
        sourceType: 'manual_action',
        status: normalizeString(patch.status) || 'completed',
        closureReason:
          normalizeString(patch.closureReason) ||
          'המשימה עודכנה אחרי רענון מערכת ולכן לא נשמרה רשומת המקור הקודמת.',
      }),
    )
  if (isCasePrepSupabaseEnabled()) {
    const updated = await updateTaskSupabase(req, id, patch)
    if (!updated) {
      return res.json(staleTaskFallback())
    }
    return res.json(updated)
  }
  let updatedTask = null
  await mutateComputedCasePrepState(req, 'task_completed', (draft) => {
    draft.tasks = draft.tasks.map((task) => {
      const normalizedTask = normalizeTaskRecord(task)
      const matchesRequestedTask =
        normalizedTask.id === id ||
        (requestedCanonicalKey && normalizedTask.canonicalKey === requestedCanonicalKey)
      if (!matchesRequestedTask || updatedTask) return task
      updatedTask = {
        ...normalizedTask,
        ...normalizeTaskPayload({ ...normalizedTask, ...patch }),
        closureReason:
          normalizeString(patch.closureReason) ||
          (normalizeString(patch.status).toLowerCase() === 'completed' ? 'הושלמה ידנית על ידי המשתמש' : normalizeString(task.closureReason)),
        updatedAt: nowIso(),
      }
      return updatedTask
    })
  })
  if (!updatedTask) {
    if (requestedCanonicalKey) {
      const refreshed = await readComputedCasePrepState(req, 'manual_recheck')
      const matchedTask = toArray(refreshed.tasks).find((task) => {
        const normalizedTask = normalizeTaskRecord(task)
        return normalizedTask.id === id || normalizedTask.canonicalKey === requestedCanonicalKey
      })
      if (matchedTask) {
        return res.json(serializeTaskForClient(matchedTask))
      }
      return res.json(staleTaskFallback())
    }
    return res.json(staleTaskFallback())
  }
  return res.json(serializeTaskForClient(updatedTask))
})

router.put('/tasks/update', async (req, res) => {
  const id = normalizeString(req.body?.id)
  if (!id) return res.status(400).json({ error: 'id is required' })
  const patch = { ...(req.body || {}) }
  delete patch.id

  if (isCasePrepSupabaseEnabled()) {
    const updated = await updateTaskSupabase(req, id, patch)
    if (!updated) return res.status(404).json({ error: 'task not found' })
    return res.json(updated)
  }

  let updatedTask = null
  await mutateComputedCasePrepState(req, 'task_completed', (draft) => {
    draft.tasks = draft.tasks.map((task) => {
      if (task.id !== id) return task
      updatedTask = {
        ...task,
        ...normalizeTaskPayload({ ...task, ...patch }),
        closureReason:
          normalizeString(patch.closureReason) ||
          (normalizeString(patch.status).toLowerCase() === 'completed' ? 'הושלמה ידנית על ידי המשתמש' : normalizeString(task.closureReason)),
        updatedAt: nowIso(),
      }
      return updatedTask
    })
  })
  if (!updatedTask) return res.status(404).json({ error: 'task not found' })
  return res.json(serializeTaskForClient(updatedTask))
})

router.delete('/tasks/:id', async (req, res) => {
  const { id } = req.params
  if (isCasePrepSupabaseEnabled()) {
    await deleteTaskSupabase(req, id)
    return res.status(204).send()
  }
  await mutateComputedCasePrepState(req, 'manual_recheck', (draft) => {
    draft.tasks = draft.tasks.filter((task) => task.id !== id)
  })
  res.status(204).send()
})

router.post('/analyze', async (req, res) => {
  const db = await readComputedCasePrepState(req, 'document_analysis_completed')
  const claimTrack = resolveClaimTrackFromDb(db)
  const engine = await buildAnalysisEngineSnapshot(db, claimTrack)
  const dashboard = recomputeDashboardSummary(db)
  const generatedTasks = dashboard.openTasks.filter((task) => normalizeString(task.createdByRuleId))

  res.json({
    generatedCount: generatedTasks.length,
    tasks: generatedTasks.map(serializeTaskForClient),
    overview: computeOverview(db),
    engine,
    caseState: computeCaseState(db),
    gaps: db.gaps || [],
  })
})

router.post('/tasks/recheck', async (req, res) => {
  const db = await readComputedCasePrepState(req, 'manual_recheck')
  res.json({
    ok: true,
    tasks: (db.tasks || []).filter((task) => isRuleBackedTaskForUi(task)).map(serializeTaskForClient),
    caseState: computeCaseState(db),
    gaps: db.gaps || [],
  })
})

router.post('/documents/analyze', async (req, res) => {
  req.url = '/analyze'
  return router.handle(req, res)
})

router.post('/symptoms', async (req, res) => {
  req.url = '/body-journal'
  return router.handle(req, res)
})

const simulationSessions = new Map()
const SIMULATION_SESSION_TTL_MS = 2 * 60 * 60 * 1000
const MAX_SIMULATION_TURNS = 8
const MAX_OPEN_CONVERSATION_TURNS = 14

function pruneSimulationSessions() {
  const now = Date.now()
  for (const [sessionId, session] of simulationSessions.entries()) {
    if (!session?.updatedAt || now - session.updatedAt > SIMULATION_SESSION_TTL_MS) {
      simulationSessions.delete(sessionId)
    }
  }
}

function shortDate(value) {
  if (!value) return ''
  const text = String(value)
  return text.length >= 10 ? text.slice(0, 10) : text
}

function mapClaimTrackLabel(claimTrack) {
  if (claimTrack === 'idf') return 'אגף השיקום'
  if (claimTrack === 'btl') return 'ביטוח לאומי'
  if (claimTrack === 'both') return 'אגף השיקום וביטוח לאומי'
  return 'טרם נבחר מסלול'
}

function mapSourceOrgLabel(sourceOrg) {
  const value = normalizeString(sourceOrg).toLowerCase()
  if (value === 'mod_rehab') return 'אגף השיקום'
  if (value === 'mod') return 'משרד הביטחון'
  if (value === 'btl') return 'ביטוח לאומי'
  if (value === 'health_ministry') return 'משרד הבריאות'
  if (value === 'nevo') return 'Nevo (חוק ותקנות)'
  if (value === 'gov') return 'Gov.il'
  return sourceOrg || 'מקור רשמי'
}

function isSourceOrgRelevantToTrack(sourceOrg, claimTrack) {
  const org = normalizeString(sourceOrg).toLowerCase()
  const track = normalizeClaimTrack(claimTrack)
  if (track === 'idf') return ['mod_rehab', 'mod', 'gov', 'health_ministry', 'nevo'].includes(org)
  if (track === 'btl') return ['btl', 'gov', 'health_ministry', 'nevo'].includes(org)
  return true
}

function normalizeSimulationMode(value) {
  const mode = normalizeString(value).toLowerCase()
  if (mode === 'chat' || mode === 'open') return mode
  return 'voice'
}

function buildSimulationContext(state, claimTrackOverride = '') {
  const docs = toArray(state.documents)
  const tasks = toArray(state.tasks)
  const bodyJournal = toArray(state.bodyJournal)
  const onboarding = state.onboarding || {}
  const profile = state.caseProfile || {}
  const claimTrack = normalizeClaimTrack(claimTrackOverride || onboarding.claimTrack || profile.claimStatus)

  const sortedDocs = [...docs].sort((a, b) => {
    const left = Date.parse(b.updatedAt || b.documentDate || b.createdAt || '')
    const right = Date.parse(a.updatedAt || a.documentDate || a.createdAt || '')
    return (Number.isFinite(left) ? left : 0) - (Number.isFinite(right) ? right : 0)
  })
  const openTasks = tasks.filter((task) => task.status !== 'done')
  const topSymptoms = [...bodyJournal]
    .sort((a, b) => (Number(b.severity) || 0) - (Number(a.severity) || 0))
    .slice(0, 3)
  const topDocs = sortedDocs.slice(0, 4)
  const committeeEvent = getUpcomingCommitteeEvent(state)
  const docCount = docs.length
  const bodyEntryCount = bodyJournal.length
  const openTaskCount = openTasks.length

  const topicTokens = uniqStrings([
    ...toArray(onboarding.injuryTypes),
    ...docs.map((doc) => doc.category),
    ...docs.map((doc) => doc.specialty),
    ...openTasks.map((task) => task.sourceCategory),
    ...openTasks.map((task) => task.title),
    ...topSymptoms.map((entry) => entry.bodyPart),
  ]).slice(0, 40)

  const highPriorityMissing = openTasks
    .filter(
      (task) =>
        task.priority === 'high' ||
        /חסר|בדיקה|מסמך|חוות דעת|אורתופד|נוירולוג|emg|mri|ct/i.test(`${task.title || ''} ${task.description || ''}`),
    )
    .map((task) => normalizeString(task.title))
    .filter(Boolean)
  const criticalMissing = (highPriorityMissing.length > 0 ? highPriorityMissing : openTasks.map((task) => normalizeString(task.title)))
    .filter(Boolean)
    .slice(0, 5)

  return {
    claimantName: profile.claimantName || '',
    claimTrack,
    claimTrackLabel: mapClaimTrackLabel(claimTrack),
    processStage: onboarding.processStage || '',
    committeeDate: shortDate(committeeEvent?.date || profile.hearingDate || onboarding.committeePlannedDate),
    injuryDescription: profile.injuryDescription || '',
    topDocs,
    openTasks,
    topSymptoms,
    topics: topicTokens,
    docCount,
    bodyEntryCount,
    openTaskCount,
    criticalMissing,
  }
}

async function buildOfficialTrackReferences(context) {
  const authorityLabel = (authority) => {
    if (authority === 'idf') return 'משרד הביטחון'
    if (authority === 'btl') return 'ביטוח לאומי'
    if (authority === 'gov') return 'Gov.il'
    if (authority === 'shared') return 'מקור משותף'
    return 'מקור רשמי'
  }

  const trackFallbackOfficialSources = () => {
    const normalizedTrack = normalizeClaimTrack(context?.claimTrack)
    const seed = []

    const modSource = VERIFIED_EXTERNAL_SOURCES.find(
      (item) => String(item.url || '').includes('shikum.mod.gov.il') || String(item.url || '').includes('mod.gov.il'),
    )
    const btlSource = VERIFIED_EXTERNAL_SOURCES.find((item) => String(item.url || '').includes('btl.gov.il'))
    const govSource = VERIFIED_EXTERNAL_SOURCES.find((item) => item.authority === 'gov')

    if (normalizedTrack === 'idf' || normalizedTrack === 'both' || normalizedTrack === 'not_started') {
      if (modSource) seed.push(modSource)
    }
    if (normalizedTrack === 'btl' || normalizedTrack === 'both' || normalizedTrack === 'not_started') {
      if (btlSource) seed.push(btlSource)
    }
    if (govSource) seed.push(govSource)

    return seed
  }

  const mappedRefs = []
  try {
    const query = uniqStrings(context.topics || []).slice(0, 3).join(' ')
    if (isOfficialKnowledgeLayerEnabled() && query) {
      const vectorHits = await searchOfficialKnowledge({ query, limit: 6 }).catch(() => ({ items: [] }))
      mappedRefs.push(
        ...toArray(vectorHits?.items)
          .filter((item) => isSourceOrgRelevantToTrack(item.sourceOrg, context.claimTrack))
          .slice(0, 2)
          .map((item) => ({
            title: item.title || 'מקור רשמי',
            query: item.pageType || '',
            snippet: `${item.summary || 'הנחיה רשמית'} • ${item.url}`,
            sourceTitle: mapSourceOrgLabel(item.sourceOrg),
            authority: item.sourceOrg || '',
            sourceType: 'official_vector',
            url: item.url || '',
          })),
      )
    }
    const official = await getOfficialKnowledgeIndex({ query, limit: 40 })
    const filtered = filterTrustedOfficialSources(
      (official.items || []).filter((item) => isItemRelevantToTrack(item, context.claimTrack)),
    )
    mappedRefs.push(
      ...filtered.slice(0, 3).map((item) => ({
        title: item.title || 'מקור רשמי',
        query: item.topic || '',
        snippet: `${item.topic || 'מידע רשמי'} • ${item.url}`,
        sourceTitle: authorityLabel(item.authority),
        authority: item.authority || '',
        sourceType: 'official_index',
        url: item.url || '',
      })),
    )
  } catch {
    // Keep fallback-only mode below.
  }

  mappedRefs.push(
    ...trackFallbackOfficialSources().map((item) => ({
      title: item.title || 'מקור רשמי',
      query: item.topic || '',
      snippet: `${item.topic || 'עדכון רשמי'} • ${item.url}`,
      sourceTitle: authorityLabel(item.authority),
      authority: item.authority || '',
      sourceType: item.sourceType || 'verified_official',
      url: item.url || '',
    })),
  )

  const deduped = []
  const seen = new Set()
  for (const ref of mappedRefs) {
    const key = `${normalizeString(ref.url)}|${normalizeString(ref.title)}`
    if (!key || seen.has(key)) continue
    seen.add(key)
    deduped.push(ref)
    if (deduped.length >= 3) break
  }
  return deduped
}

async function buildRegulationReferences(context) {
  const refs = []
  const queryCandidates = uniqStrings([
    ...context.topics,
    ...context.openTasks.map((task) => task.sourceCategory),
  ]).slice(0, 5)

  for (const query of queryCandidates) {
    if (!query || query.length > 40) continue
    try {
      const result = await searchLocalRegulation(query, { limit: 1 })
      const hit = result?.results?.[0]
      if (!hit) continue
      refs.push({
        title: `תקנות נכות - ${query}`,
        query,
        snippet: String(hit.snippet || '').slice(0, 180),
        sourceTitle: result?.sourceTitle || 'תקנות הנכים',
        authority: 'gov',
        sourceType: 'local_regulation',
        url: '/api/regulations/local/html',
      })
      if (refs.length >= 3) break
    } catch {
      // Best effort, no hard failure for simulation.
    }
  }

  return refs
}

function buildSimulationQuestionPool(context, simulationMode = 'voice') {
  if (simulationMode === 'open') {
    return [
      'על מה חשוב לך לדבר עכשיו לקראת הוועדה הרפואית?',
      'איזה תסמין או קושי מטריד אותך הכי הרבה כרגע?',
      'איזה מסמך יש לך בתיק שתרצה/י שאעזור לנסח ממנו נקודות לוועדה?',
      'מה לדעתך הוועדה לא מבינה מספיק לגבי המצב שלך?',
      'תרצה/י שנתרגל עכשיו ניסוח קצר של 3 נקודות מרכזיות להצגה?',
      'מה המסמך או הבדיקה שהכי דחוף להשלים כרגע כדי לחזק את התיק?',
    ]
  }

  const pool = []

  pool.push('ספר/י לי בקצרה על הפגיעה המרכזית וההשפעה שלה ביום-יום.')

  if (context.topSymptoms[0]) {
    const symptom = context.topSymptoms[0]
    pool.push(
      `בוא/י נתמקד ב-${symptom.bodyPart}. איך הכאב/הסימפטום שם מורגש במהלך יום רגיל, ומה העוצמה שלו בסקאלה 1-10?`,
    )
  }

  if (context.topDocs[0]) {
    const doc = context.topDocs[0]
    pool.push(
      `במסמך "${doc.title || 'מסמך רפואי'}" מתועד ${doc.category || 'תחום רפואי'}. תאר/י מה המגבלה התפקודית העיקרית שהמסמך הזה מוכיח.`,
    )
  }

  pool.push('מה מחמיר את המצב שלך, ומה מקל עליו? תן/י דוגמה קונקרטית מהשבוע האחרון.')
  pool.push('איך הפגיעה משפיעה על עבודה, שינה, נהיגה או פעולות בסיסיות בבית?')
  pool.push('איזה טיפולים/בדיקות ביצעת עד היום, ומה התוצאה בפועל על התפקוד?')

  if (context.openTasks[0]) {
    pool.push(
      `יש בתיק משימה פתוחה: "${context.openTasks[0].title}". למה היא עדיין פתוחה ומה החסם המרכזי להשלמתה?`,
    )
  }
  if (context.criticalMissing[0]) {
    pool.push(`פער מרכזי בתיק כרגע: "${context.criticalMissing[0]}". איך זה משפיע על ההצגה שלך בוועדה?`)
  }

  pool.push('אם הוועדה תשאל למה מגיעה החמרה, איך תסביר/י את ההחמרה בצורה מדויקת וקצרה?')
  pool.push('איזה מסמך או בדיקה הכי מחזקים את הטענה שלך, ואיזה מסמך עדיין חסר?')

  return uniqStrings(pool)
}

function evaluateSimulationAnswer(answer) {
  const text = String(answer || '')
  const lower = text.toLowerCase()
  const features = [
    {
      id: 'severity',
      label: 'עוצמה מספרית (למשל 7 מתוך 10)',
      hit: /\b10\b|\b[0-9]\b|מתוך|עוצמה|דרגה/.test(lower),
    },
    {
      id: 'duration',
      label: 'משך זמן (שבועות/חודשים/מאז תאריך)',
      hit: /מאז|משך|שבוע|חודש|שנה|ימים|שעות|דקות/.test(lower),
    },
    {
      id: 'frequency',
      label: 'תדירות (יומי/קבוע/לסירוגין)',
      hit: /תדירות|יומי|כל יום|קבוע|לסירוגין|פעמים/.test(lower),
    },
    {
      id: 'functional',
      label: 'השפעה תפקודית ברורה',
      hit: /לא יכול|לא מצליח|מגביל|קושי|עבודה|שינה|נהיגה|הליכה|תפקוד/.test(lower),
    },
    {
      id: 'triggers',
      label: 'מה מחמיר/מה מקל',
      hit: /מחמיר|מחריף|מקל|מאמץ|ישיבה|עמידה|קור|מגע|תרופה|מנוחה/.test(lower),
    },
  ]

  const covered = features.filter((feature) => feature.hit)
  const missing = features.filter((feature) => !feature.hit).map((feature) => feature.label)
  const lengthScore = text.length >= 90 ? 2 : text.length >= 45 ? 1 : 0
  const score = covered.length + lengthScore

  let level = 'weak'
  if (score >= 6) level = 'strong'
  else if (score >= 4) level = 'partial'

  return { level, score, missing }
}

function buildDoctorFeedback(context, answer, evaluation) {
  const leadByLevel = {
    weak: 'אני צריך תשובה יותר מדויקת כמו בוועדה רפואית.',
    partial: 'בסיס טוב, אבל חסרים פרטים שהוועדה מחפשת.',
    strong: 'תשובה טובה מאוד, מדויקת ועם היגיון רפואי-תפקודי.',
  }

  const missingText =
    evaluation.missing.length > 0
      ? `כדי לחזק: ${evaluation.missing.slice(0, 3).join(' | ')}.`
      : 'המשיכ/י באותו קו: נתונים מדידים ודוגמאות תפקודיות.'

  const sourceHint = context.regulationRefs?.[0]?.snippet
    ? `בהתאם לתקנות: ${context.regulationRefs[0].snippet}`
    : ''
  const regulationLanguageHint =
    'שפת תקנות נכים מומלצת: עוצמה מספרית, תדירות, משך זמן, מגבלה תפקודית ברורה וקישור למסמך רפואי.'
  const caseCoverage = `תמונת תיק: ${context.docCount || 0} מסמכים, ${context.bodyEntryCount || 0} דיווחי תסמינים, ${context.openTaskCount || 0} משימות פתוחות.`
  const criticalGap = context.criticalMissing?.[0] ? `פער מרכזי כרגע: ${context.criticalMissing[0]}.` : ''

  return [
    leadByLevel[evaluation.level],
    missingText,
    regulationLanguageHint,
    caseCoverage,
    criticalGap,
    sourceHint,
  ]
    .filter(Boolean)
    .join('\n')
}

function buildOpenConversationDoctorReply(context, answer, evaluation) {
  const cleanAnswer = normalizeString(answer)
  const answerEcho = cleanAnswer
    ? `שמעתי ממך: "${cleanAnswer.slice(0, 170)}${cleanAnswer.length > 170 ? '…' : ''}"`
    : ''
  const symptomAnchor = context?.topSymptoms?.[0]?.bodyPart
    ? `מוקד רפואי מוביל לפי התיק: ${context.topSymptoms[0].bodyPart}.`
    : 'נכוון את השיחה לתפקוד היומיומי ולפגיעה המרכזית שלך.'

  const docAnchor = context?.topDocs?.[0]?.title
    ? `נשתמש גם במסמך: "${context.topDocs[0].title}" כדי לחזק ניסוח רפואי מדויק.`
    : ''

  const regulationAnchor = context?.regulationRefs?.[0]?.snippet
    ? `עוגן מתקנות הנכים: ${context.regulationRefs[0].snippet}`
    : 'עוגן לתקנות: חשוב לתאר עוצמה, תדירות, משך והגבלה תפקודית באופן מדיד.'

  const improvementHint =
    evaluation.level === 'strong'
      ? 'הכיוון שלך חזק. נוסיף רק נתון תדירות ודוגמה תפקודית קצרה.'
      : evaluation.level === 'partial'
        ? 'כדי לשדרג: הוסף/י מספרים ברורים (1-10), תדירות, ומה בפועל כבר אי אפשר לבצע כרגיל.'
        : 'כדי שאנסח איתך כמו רופא ועדה, תן/י 3 נתונים מדידים: עוצמה, תדירות, ומגבלה תפקודית.'
  const suggestedMedicalLine =
    'ניסוח רפואי מומלץ: "הכאב בעוצמה X/10, מופיע Y פעמים ביום/בשבוע, ומגביל אותי ב-Z באופן קבוע".'
  const caseCoverage = `אני מחובר לתיק שלך: ${context.docCount || 0} מסמכים, ${context.bodyEntryCount || 0} דיווחי תסמינים, ${context.openTaskCount || 0} משימות פתוחות.`
  const criticalGap = context.criticalMissing?.[0] ? `השלמה דחופה לחיזוק התיק: ${context.criticalMissing[0]}.` : ''

  return [answerEcho, symptomAnchor, docAnchor, improvementHint, suggestedMedicalLine, regulationAnchor, caseCoverage, criticalGap]
    .filter(Boolean)
    .join('\n')
}

function buildOpenConversationFollowUp(context, turns = 0) {
  const options = [
    'מה הדבר הראשון שהיית רוצה שהוועדה תבין לגביך בתוך חצי דקה?',
    'תן/י לי דוגמה מאתמול שממחישה את ההגבלה התפקודית בפועל.',
    'מה מחמיר את המצב ומה מקל עליו, ובאיזו תדירות זה קורה?',
    context?.topDocs?.[0]?.title
      ? `נעבור על "${context.topDocs[0].title}"? מה המשפט הכי חשוב ממנו להצגה בוועדה?`
      : 'איזה מסמך חסר כרגע בתיק כדי לחזק את הטענה הרפואית שלך?',
  ].filter(Boolean)
  return options[turns % options.length]
}

function buildOpeningMessage(context, simulationMode = 'voice') {
  const namePrefix = context.claimantName ? `${context.claimantName}, ` : ''
  const track = context.claimTrackLabel || 'המסלול שלך'
  const dateText = context.committeeDate ? ` מועד ועדה מתוכנן: ${context.committeeDate}.` : ''

  if (simulationMode === 'open') {
    return `שלום ${namePrefix}אני ד"ר ועדה בסוכן AI רפואי. זו שיחה פתוחה: אפשר לשאול חופשי על התיק שלך, תקנות הנכים, וניסוח נכון לוועדה. אני מחובר/ת לכלל התיק: ${context.docCount || 0} מסמכים ו-${context.bodyEntryCount || 0} דיווחי תסמינים. המסלול שלך: ${track}.${dateText}`
  }

  return `שלום ${namePrefix}אני ד"ר ועדה בסימולציה רפואית. ננהל שיחה כמו בוועדה רפואית, עם שאלות ממוקדות לתפקוד היומיומי ולמסמכים בתיק, בניסוח שמתאים לשפת תקנות הנכים. מחובר/ת לתיק שלך: ${context.docCount || 0} מסמכים ו-${context.bodyEntryCount || 0} דיווחי תסמינים. המסלול שלך: ${track}.${dateText}`
}

function getSessionById(sessionId) {
  if (!sessionId) return null
  const session = simulationSessions.get(sessionId)
  if (!session) return null
  session.updatedAt = Date.now()
  return session
}

router.post('/simulation/start', async (req, res) => {
  pruneSimulationSessions()
  const state = await readCasePrepState(req)
  const claimTrack = resolveClaimTrackFromRequest(req, state)
  const simulationMode = normalizeSimulationMode(req.body?.simulationMode)
  const context = buildSimulationContext(state, claimTrack)
  const [regulationRefs, officialRefs] = await Promise.all([
    buildRegulationReferences(context),
    buildOfficialTrackReferences(context),
  ])
  context.regulationRefs = [...officialRefs, ...regulationRefs].slice(0, 5)

  const questionPool = buildSimulationQuestionPool(context, simulationMode)
  const firstQuestion = questionPool[0] || 'תאר/י בקצרה את הפגיעה העיקרית וההשפעה היומיומית שלה.'

  const sessionId = randomUUID()
  simulationSessions.set(sessionId, {
    id: sessionId,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    turns: 0,
    nextQuestionIndex: 1,
    mode: simulationMode,
    questionPool,
    context,
  })

  return res.status(201).json({
    sessionId,
    doctor: {
      name: 'ד"ר ועדה AI',
      role: simulationMode === 'open' ? 'רופא מלווה לשיחה פתוחה (AI)' : 'רופא ועדה רפואית (סימולציה)',
    },
    openingMessage: buildOpeningMessage(context, simulationMode),
    question: firstQuestion,
    references: context.regulationRefs,
    mode: simulationMode,
    context: {
      claimantName: context.claimantName,
      relatedTopics: context.topics.slice(0, 8),
      committeeDate: context.committeeDate,
      docCount: context.docCount || 0,
      bodyEntryCount: context.bodyEntryCount || 0,
      openTaskCount: context.openTaskCount || 0,
    },
  })
})

router.post('/simulation/answer', async (req, res) => {
  pruneSimulationSessions()
  const answer = normalizeString(req.body?.answer)
  const sessionId = normalizeString(req.body?.sessionId)
  const requestedModeRaw = normalizeString(req.body?.simulationMode).toLowerCase()
  const requestedMode = requestedModeRaw ? normalizeSimulationMode(requestedModeRaw) : ''
  if (!answer) return res.status(400).json({ error: 'answer is required' })

  let session = getSessionById(sessionId)
  if (!session) {
    const state = await readCasePrepState(req)
    const claimTrack = resolveClaimTrackFromRequest(req, state)
    const context = buildSimulationContext(state, claimTrack)
    const [regulationRefs, officialRefs] = await Promise.all([
      buildRegulationReferences(context),
      buildOfficialTrackReferences(context),
    ])
    context.regulationRefs = [...officialRefs, ...regulationRefs].slice(0, 5)
    const initialMode = normalizeSimulationMode(requestedMode || 'voice')
    const questionPool = buildSimulationQuestionPool(context, initialMode)
    session = {
      id: randomUUID(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      turns: 0,
      nextQuestionIndex: 0,
      mode: initialMode,
      questionPool,
      context,
    }
    simulationSessions.set(session.id, session)
  }

  session.mode = normalizeSimulationMode(requestedMode || session.mode || 'voice')
  const evaluation = evaluateSimulationAnswer(answer)
  const feedback =
    session.mode === 'open'
      ? buildOpenConversationDoctorReply(session.context, answer, evaluation)
      : buildDoctorFeedback(session.context, answer, evaluation)

  const nextQuestion =
    session.mode === 'open'
      ? buildOpenConversationFollowUp(session.context, session.turns)
      : session.questionPool[session.nextQuestionIndex] ||
        'תודה. נסכם: מה שלושת הנקודות הכי חשובות שאת/ה רוצה שהוועדה תזכור?'

  session.turns += 1
  session.nextQuestionIndex += 1
  session.updatedAt = Date.now()
  simulationSessions.set(session.id, session)

  const maxTurns = session.mode === 'open' ? MAX_OPEN_CONVERSATION_TURNS : MAX_SIMULATION_TURNS
  const done = session.turns >= maxTurns
  const references = toArray(session.context.regulationRefs).slice(0, 3)

  return res.status(201).json({
    sessionId: session.id,
    mode: session.mode,
    level: evaluation.level,
    feedback,
    doctorReply: feedback,
    nextQuestion:
      done
        ? session.mode === 'open'
          ? 'השיחה נסגרה זמנית. אפשר להתחיל שיחה פתוחה חדשה בכל רגע.'
          : 'הסימולציה הסתיימה. אפשר לייצא סיכום הכנה.'
        : nextQuestion,
    done,
    references,
  })
})

router.post('/seed-demo', async (req, res) => {
  const seeded = await updateCasePrepDb((draft) => {
    draft.caseProfile = {
      claimantName: 'משתמש לדוגמה',
      authority: 'idf',
      hearingDate: toDateOnlyIso(14),
      injuryDate: '2025-07-14',
      serviceType: 'לוחם',
      injuryDescription: 'פגיעת ברך ימין ונימול ביד שמאל לאחר פעילות מבצעית.',
      unitName: 'גדוד דוגמה 101',
      dischargeDate: '2025-12-01',
      claimStatus: 'idf',
      existingDisabilityPercent: 45,
      hasFamilySupport: true,
      hasRepresentation: false,
      notes: 'מטרת הדמו: הדגמת ניתוח מסמכים, משימות, לוח שנה והכנה לוועדה רפואית.',
      updatedAt: nowIso(),
    }

    draft.onboarding = normalizeOnboardingPatch(
      {
        completed: true,
        currentStep: 9,
        personaStage: 'before_committee',
        idNumber: '123456789',
        birthDate: '1994-04-12',
        ageYears: 31,
        childrenCount: 2,
        maritalStatus: 'נשוי',
        city: 'ראשון לציון',
        employmentStatus: 'עובד חלקית',
        processStage: 'before_first_committee',
        injuryTypes: ['אורתופדי', 'נוירולוגי'],
        functionalDifficulties: ['קושי בהליכה', 'קושי בבישול'],
        dailyDifficultyLevel: 6,
        primaryGoal: 'העלאת אחוזי נכות',
        helpNeeds: ['ניתוח מסמכים רפואיים', 'מעקב תסמינים יומיומי', 'הכנה לוועדה רפואית'],
        injuryAreas: ['ברך', 'ידיים'],
        hasExistingDisabilityPercent: true,
        existingDisabilityPercent: 45,
        committeePlannedDate: toDateOnlyIso(14),
        militaryUnit: 'גדוד דוגמה 101',
        dischargeDate: '2025-12-01',
        supportType: 'משפחה',
        claimTrack: 'idf',
        skippedUploadStep: false,
      },
      draft.onboarding || {},
    )

    if (draft.documents.length === 0) {
      draft.documents.push(
        {
          id: randomUUID(),
          title: 'סיכום ביקור אורתופד',
          category: 'אורתופדיה',
          specialty: 'אורתופדיה',
          documentDate: '2026-02-10',
          source: 'קופת חולים',
          summaryText:
            'כאבי ברך ימין והגבלת תנועה. ללא מדידת טווחי תנועה במעלות. כאב בהליכה ממושכת.',
          findings: 'רגישות בברך ימין.',
          tags: ['ברך', 'כאב', 'הליכה'],
          processingStatus: 'manual',
          file: null,
          createdAt: nowIso(),
          updatedAt: nowIso(),
        },
        {
          id: randomUUID(),
          title: 'סיכום נוירולוג',
          category: 'נוירולוגיה',
          specialty: 'נוירולוגיה',
          documentDate: '2026-02-12',
          source: 'קופת חולים',
          summaryText: 'נימול ביד שמאל. לא תועדו רפלקסים מלאים ולא צוין דירוג חומרה.',
          findings: 'תחושה ירודה ביד שמאל.',
          tags: ['נימול', 'עצב', 'יד שמאל'],
          processingStatus: 'manual',
          file: null,
          createdAt: nowIso(),
          updatedAt: nowIso(),
        },
      )
    }
    if (draft.bodyJournal.length === 0) {
      draft.bodyJournal.push({
        id: randomUUID(),
        bodyPart: 'כף יד שמאל',
        symptomType: 'נימול',
        severity: 8,
        bodySide: 'שמאל',
        bodyView: 'קדמי',
        timing: 'לסירוגין',
        frequency: ['יומי', 'קשור לפעילות'],
        painQualities: [],
        neuroSymptoms: ['נימול', 'עקצוצים'],
        functionalLimits: ['אובדן אחיזה'],
        vascularSymptoms: [],
        trigger: 'לאחר עבודה עם מחשב',
        reliefFactors: 'מנוחה קצרה',
        duration: '30-60 דקות',
        trend: 'worse',
        note: 'לפעמים מקרין לאמה.',
        affectsFunction: 'קושי באחיזה וכתיבה',
        attachments: [],
        occurredAt: nowIso(),
        createdAt: nowIso(),
        updatedAt: nowIso(),
      })
    }

    if (draft.tasks.length === 0) {
      draft.tasks.push(
        {
          id: randomUUID(),
          title: 'השלם חוות דעת אורטופד לגב/ברך',
          description:
            'לבקש תיעוד טווחי תנועה במעלות, כאב בתנועה והשפעה תפקודית (הליכה/עמידה).',
          status: 'todo',
          priority: 'high',
          taskType: 'medical_document',
          origin: 'seed',
          relatedBodyPart: 'ברך ימין',
          regulationHint: 'בדוק התאמה לתקנות אורתופדיה וטווחי תנועה.',
          sourceCategory: 'אורתופדיה',
          dueDate: toDateOnlyIso(7),
          linkedEventId: '',
          notes: '',
          createdAt: nowIso(),
          updatedAt: nowIso(),
        },
        {
          id: randomUUID(),
          title: 'קבע תור EMG ליד שמאל',
          description: 'בדיקת הולכה עצבית לתיעוד נימול/עקצוצים ביד שמאל.',
          status: 'todo',
          priority: 'high',
          taskType: 'appointment',
          origin: 'seed',
          relatedBodyPart: 'כף יד שמאל',
          regulationHint: 'תיעוד אובייקטיבי יכול לחזק טענה עצבית.',
          sourceCategory: 'נוירולוגיה',
          dueDate: toDateOnlyIso(10),
          linkedEventId: '',
          notes: '',
          createdAt: nowIso(),
          updatedAt: nowIso(),
        },
        {
          id: randomUUID(),
          title: 'עדכן תסמינים יומיומיים',
          description: 'תיעוד קצר של כאב/נימול/הגבלות בימים שלפני הוועדה.',
          status: 'in_progress',
          priority: 'medium',
          taskType: 'body_tracking',
          origin: 'seed',
          relatedBodyPart: '',
          regulationHint: '',
          sourceCategory: '',
          dueDate: toDateOnlyIso(0),
          linkedEventId: '',
          notes: '',
          createdAt: nowIso(),
          updatedAt: nowIso(),
        },
      )
    }

    if (draft.calendarEvents.length === 0) {
      draft.calendarEvents.push(
        {
          id: randomUUID(),
          title: 'ועדה רפואית - אגף השיקום',
          eventType: 'committee',
          date: toDateOnlyIso(14),
          time: '10:30',
          location: 'תל אביב, אגף השיקום',
          doctorName: '',
          specialty: '',
          relatedBodyPart: '',
          notes: 'להגיע 15 דקות מוקדם עם כל המסמכים.',
          reminder: '1d',
          status: 'planned',
          followUpNeeded: null,
          followUpSummary: '',
          resultDateEstimate: toDateOnlyIso(35),
          createdAt: nowIso(),
          updatedAt: nowIso(),
        },
        {
          id: randomUUID(),
          title: 'בדיקת EMG',
          eventType: 'test',
          date: toDateOnlyIso(9),
          time: '08:45',
          location: 'מרפאת עצבים - תל השומר',
          doctorName: '',
          specialty: 'נוירולוגיה',
          relatedBodyPart: 'כף יד שמאל',
          notes: 'להביא סיכום נוירולוגי קודם.',
          reminder: '1d',
          status: 'planned',
          followUpNeeded: null,
          followUpSummary: '',
          resultDateEstimate: '',
          createdAt: nowIso(),
          updatedAt: nowIso(),
        },
      )
    }

    if (draft.alerts.length === 0) {
      draft.alerts.push({
        id: randomUUID(),
        title: 'חסר מסמך מומחה אורתופד',
        message: 'נמצא פער בתיעוד לקראת הוועדה. מומלץ להעלות חוות דעת מומחה.',
        severity: 'important',
        actionLabel: 'פתור עכשיו',
        actionPath: '/documents',
        source: 'seed',
        status: 'open',
        dueDate: toDateOnlyIso(7),
        createdAt: nowIso(),
        updatedAt: nowIso(),
      })
    }

    const checklist = ensureCommitteeChecklist(draft)
    draft.committeePrep = {
      ...draft.committeePrep,
      checklist: checklist.map((item) => ({
        ...item,
        checked: ['docs_uploaded', 'symptoms_recent', 'rights_known'].includes(item.id)
          ? true
          : item.checked,
        note: item.note || '',
        updatedAt: nowIso(),
      })),
      keyPoints:
        draft.committeePrep.keyPoints?.length > 0
          ? draft.committeePrep.keyPoints
          : [
              'הכאב בברך מחמיר בהליכה ממושכת ועלייה במדרגות',
              'נימול ביד שמאל פוגע באחיזה ובעבודה מול מחשב',
              'הסימפטומים מופיעים באופן יומיומי/לסירוגין',
            ],
      practiceSessions: draft.committeePrep.practiceSessions || [],
      lastCommitteeFeedback: draft.committeePrep.lastCommitteeFeedback || null,
      updatedAt: nowIso(),
    }

    draft.rightsState = {
      ...draft.rightsState,
      currentDisabilityPercent: 45,
      currentClaimTrack: 'idf',
      lastCalculation: {
        ...calculateRightsForPercentAndTrack(45, 'idf'),
        calculatedAt: nowIso(),
      },
      favorites:
        draft.rightsState.favorites?.length > 0
          ? draft.rightsState.favorites
          : ['idf_disability_compensation', 'idf_education_rehabilitation'],
      updatedAt: nowIso(),
    }
  })
  if (isCasePrepSupabaseEnabled()) {
    await seedSupabaseFromLocalState(req, seeded)
  }
  const responseDb = isCasePrepSupabaseEnabled() ? await readCasePrepState(req) : seeded
  res.json({
    ok: true,
    storage: isCasePrepSupabaseEnabled() ? 'supabase+local-aux' : 'local-json',
    overview: computeOverview(responseDb),
    dashboard: await buildDashboardPayload(req, responseDb),
    committeePrep: {
      ...responseDb.committeePrep,
      checklist: computeCommitteeChecklistStatus(responseDb),
    },
  })
})

export default router
