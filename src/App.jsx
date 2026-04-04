import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  Brain,
  ChartColumn,
  CheckCircle2,
  ClipboardList,
  FileText,
  LayoutDashboard,
  ListChecks,
  PersonStanding,
  Scale,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react'
import bodyReferenceImage from './Gemini_Generated_Image_9wxp7a9wxp7a9wxp.png'
import CasePrepWorkspace from './CasePrepWorkspace.jsx'
import PremiumShell from './components/premium/PremiumShell.jsx'
import { isSupabaseConfigured, supabase } from './lib/supabaseClient.js'
import './App.css'

const BODY_IMAGE_FALLBACK_SRC = bodyReferenceImage
const BODY_IMAGE_USER_PATH = '/body-map-reference.png'
const BODY_IMAGE_DEFAULT_RATIO = 704 / 1472
const BODY_IMAGE_SPLIT_RATIO_THRESHOLD = 0.92
const SPLIT_IMAGE_LEFT_BY_VIEW = { front: '7.5%', back: '-106.1%' }
const APP_LOGO_WORDMARK_PATH = '/medlex-logo.png'
const APP_LOGO_ICON_PATH = '/medlex-logo-icon.png'
const APP_LOGO_FALLBACK_PATH = '/my-doke-logo.svg'
const DOCTOR_SIMULATION_BG_PATH = '/doctor-simulation-bg.png'

const HOTSPOTS = [
  { id: 'head', name: 'ראש', x: 39.2, y: 9.5, w: 16.1, h: 8.4 },
  { id: 'neck', name: 'צוואר', x: 44.3, y: 16.6, w: 11.2, h: 5.3 },
  { id: 'chest', name: 'חזה', x: 32.1, y: 19.4, w: 35.8, h: 11.5 },
  { id: 'abdomen', name: 'בטן', x: 35.8, y: 29.8, w: 28.4, h: 11.5 },
  { id: 'pelvis', name: 'אגן', x: 35.1, y: 39.0, w: 30.0, h: 11.5 },
  { id: 'left-upper-arm', name: 'זרוע שמאל', x: 19.9, y: 20.7, w: 21.6, h: 17.9 },
  { id: 'right-upper-arm', name: 'זרוע ימין', x: 58.5, y: 20.7, w: 21.6, h: 17.9 },
  { id: 'left-forearm', name: 'אמה שמאל', x: 13.9, y: 35.3, w: 19.0, h: 18.5 },
  { id: 'right-forearm', name: 'אמה ימין', x: 67.0, y: 35.3, w: 19.0, h: 18.5 },
  { id: 'left-hand', name: 'כף יד שמאל', x: 11.1, y: 50.3, w: 20.2, h: 10.3 },
  { id: 'right-hand', name: 'כף יד ימין', x: 68.8, y: 50.3, w: 14.5, h: 8.8 },
  { id: 'left-thigh', name: 'ירך שמאל', x: 30.1, y: 41.2, w: 19.9, h: 29.9 },
  { id: 'right-thigh', name: 'ירך ימין', x: 50.0, y: 41.2, w: 19.9, h: 29.9 },
  { id: 'left-shin', name: 'שוק שמאל', x: 32.7, y: 69.7, w: 14.9, h: 20.7 },
  { id: 'right-shin', name: 'שוק ימין', x: 52.4, y: 69.7, w: 14.9, h: 20.7 },
  { id: 'left-foot', name: 'כף רגל שמאל', x: 31.5, y: 90.2, w: 18.2, h: 3.0 },
  { id: 'right-foot', name: 'כף רגל ימין', x: 50.3, y: 90.2, w: 12.5, h: 3.0 },
]

const SPLIT_HOTSPOT_COORDS = {
  front: {
    head: { x: 41.9, y: 17.8, w: 16.9, h: 7.5 },
    neck: { x: 47.2, y: 24.2, w: 11.8, h: 4.7 },
    chest: { x: 34.4, y: 26.7, w: 37.6, h: 10.3 },
    abdomen: { x: 38.3, y: 36.0, w: 29.8, h: 10.3 },
    pelvis: { x: 37.6, y: 44.2, w: 31.5, h: 10.3 },
    'left-upper-arm': { x: 21.6, y: 27.8, w: 22.7, h: 16.0 },
    'right-upper-arm': { x: 62.1, y: 27.8, w: 22.7, h: 16.0 },
    'left-forearm': { x: 15.3, y: 40.9, w: 19.9, h: 16.6 },
    'right-forearm': { x: 71.1, y: 40.9, w: 19.9, h: 16.6 },
    'left-hand': { x: 12.4, y: 54.3, w: 21.2, h: 9.2 },
    'right-hand': { x: 72.9, y: 54.3, w: 15.2, h: 7.9 },
    'left-thigh': { x: 32.3, y: 46.2, w: 20.9, h: 26.8 },
    'right-thigh': { x: 53.2, y: 46.2, w: 20.9, h: 26.8 },
    'left-shin': { x: 35.0, y: 71.7, w: 15.6, h: 18.5 },
    'right-shin': { x: 55.7, y: 71.7, w: 15.6, h: 18.5 },
    'left-foot': { x: 33.8, y: 90.1, w: 19.1, h: 2.7 },
    'right-foot': { x: 53.5, y: 90.1, w: 13.1, h: 2.7 },
  },
  back: {
    head: { x: 42.0, y: 16.9, w: 16.7, h: 7.5 },
    neck: { x: 47.3, y: 23.3, w: 11.6, h: 4.7 },
    chest: { x: 34.6, y: 25.8, w: 37.2, h: 10.3 },
    abdomen: { x: 38.4, y: 35.1, w: 29.5, h: 10.3 },
    pelvis: { x: 37.7, y: 43.3, w: 31.2, h: 10.3 },
    'left-upper-arm': { x: 21.9, y: 27.0, w: 22.5, h: 16.0 },
    'right-upper-arm': { x: 62.0, y: 27.0, w: 22.5, h: 16.0 },
    'left-forearm': { x: 15.7, y: 40.0, w: 19.8, h: 16.6 },
    'right-forearm': { x: 70.8, y: 40.0, w: 19.8, h: 16.6 },
    'left-hand': { x: 12.7, y: 53.4, w: 21.0, h: 9.2 },
    'right-hand': { x: 72.7, y: 53.4, w: 15.1, h: 7.9 },
    'left-thigh': { x: 32.5, y: 45.3, w: 20.7, h: 26.8 },
    'right-thigh': { x: 53.2, y: 45.3, w: 20.7, h: 26.8 },
    'left-shin': { x: 35.2, y: 70.8, w: 15.5, h: 18.5 },
    'right-shin': { x: 55.7, y: 70.8, w: 15.5, h: 18.5 },
    'left-foot': { x: 33.9, y: 89.2, w: 18.9, h: 2.7 },
    'right-foot': { x: 53.5, y: 89.2, w: 13.0, h: 2.7 },
  },
}

const HOTSPOT_STYLE_OVERRIDES = {
  head: { radius: '50%', clip: 'ellipse(47% 49% at 50% 50%)' },
  neck: { radius: '999px', clip: 'ellipse(34% 44% at 50% 52%)' },
  chest: { radius: '40% 40% 34% 34% / 24% 24% 48% 48%', clip: 'ellipse(46% 44% at 50% 50%)' },
  abdomen: { radius: '38% 38% 44% 44% / 24% 24% 58% 58%', clip: 'ellipse(42% 46% at 50% 52%)' },
  pelvis: { radius: '34% 34% 46% 46% / 26% 26% 62% 62%', clip: 'ellipse(43% 45% at 50% 52%)' },
  'left-upper-arm': { radius: '999px', rotate: '-12deg', clip: 'ellipse(27% 47% at 52% 50%)' },
  'right-upper-arm': { radius: '999px', rotate: '12deg', clip: 'ellipse(27% 47% at 48% 50%)' },
  'left-forearm': { radius: '999px', rotate: '-13deg', clip: 'ellipse(27% 47% at 54% 50%)' },
  'right-forearm': { radius: '999px', rotate: '13deg', clip: 'ellipse(27% 47% at 46% 50%)' },
  'left-hand': {
    radius: '42% 42% 48% 48% / 46% 46% 54% 54%',
    rotate: '-10deg',
    clip: 'ellipse(40% 40% at 52% 52%)',
  },
  'right-hand': {
    radius: '42% 42% 48% 48% / 46% 46% 54% 54%',
    rotate: '10deg',
    clip: 'ellipse(42% 42% at 48% 52%)',
  },
  'left-thigh': { radius: '999px', clip: 'ellipse(36% 47% at 50% 50%)' },
  'right-thigh': { radius: '999px', clip: 'ellipse(36% 47% at 50% 50%)' },
  'left-shin': { radius: '999px', clip: 'ellipse(34% 47% at 50% 50%)' },
  'right-shin': { radius: '999px', clip: 'ellipse(34% 47% at 50% 50%)' },
  'left-foot': { radius: '48% 52% 42% 40% / 52% 52% 48% 48%', clip: 'ellipse(48% 52% at 50% 55%)' },
  'right-foot': { radius: '52% 48% 40% 42% / 52% 52% 48% 48%', clip: 'ellipse(48% 52% at 50% 55%)' },
}

const BODY_MAP_SYMPTOM_TAGS = ['כאב', 'נימול', 'חולשה', 'הגבלה', 'נפיחות', 'תחושת שריפה', 'רדימות']
const BODY_MAP_ONSET_OPTIONS = ['מיד לאחר האירוע', 'ימים לאחר האירוע', 'שבועות לאחר האירוע', 'כרוני']
const BODY_MAP_FREQUENCY_OPTIONS = ['יומי', 'מספר פעמים ביום', 'מספר פעמים בשבוע', 'לסירוגין']
const BODY_MAP_IMPACT_OPTIONS = ['משפיע על עבודה', 'משפיע על תפקוד יומיומי', 'משפיע על שינה']

function symptomSuggestionsForZone(zone) {
  const label = String(zone?.label || '')
  if (/ברך/.test(label)) return ['כאב', 'נוקשות', 'חוסר יציבות', 'נפיחות', 'הגבלה בתנועה', 'חולשה']
  if (/גב/.test(label)) return ['כאב מקרין', 'הגבלה בכיפוף', 'התכווצות שרירים', 'כאב כרוני', 'הגבלה ביציבה']
  if (/כתף/.test(label)) return ['הגבלת טווח תנועה', 'כאב בהרמה', 'חולשה', 'סימנים עצביים']
  if (/צוואר/.test(label)) return ['כאב מקרין', 'נוקשות', 'סחרחורת', 'נימול', 'הגבלה בסיבוב']
  if (/יד|אמה|מרפק|כף יד|אצבע/.test(label)) return ['נימול', 'חולשה', 'תחושת שריפה', 'הגבלת אחיזה', 'כאב']
  if (/ירך|שוק|רגל|קרסול|כף רגל/.test(label)) return ['כאב', 'חולשה', 'הגבלה בהליכה', 'נפיחות', 'חוסר יציבות']
  if (/חזה|בטן/.test(label)) return ['כאב', 'רגישות', 'החמרה במאמץ', 'קושי בנשימה']
  if (/אגן/.test(label)) return ['כאב', 'הגבלה בישיבה', 'הגבלה בעמידה', 'כאב מקרין']
  if (/ראש/.test(label)) return ['כאב', 'סחרחורת', 'לחץ', 'רגישות', 'החמרה בריכוז']
  return ['כאב', 'הגבלה בתנועה', 'חולשה', 'נימול', 'כאב כרוני']
}

const BODY_ZONE_DEFINITIONS = [
  {
    id: 'head',
    label: 'ראש',
    bodyParts: ['ראש', 'קרקפת', 'מצח', 'עין', 'אוזן', 'לסת'],
    views: {
      front: { x: 39.8, y: 9.2, w: 15.8, h: 8.3, radius: '50%', clip: 'ellipse(47% 49% at 50% 50%)' },
      back: { x: 40.1, y: 9.4, w: 15.8, h: 8.3, radius: '50%', clip: 'ellipse(47% 49% at 50% 50%)' },
    },
  },
  {
    id: 'neck',
    label: 'צוואר',
    bodyParts: ['צוואר', 'גרון'],
    views: {
      front: { x: 44.4, y: 16.2, w: 10.8, h: 5.1, radius: '999px', clip: 'ellipse(34% 44% at 50% 52%)' },
      back: { x: 44.6, y: 16.4, w: 10.8, h: 5.1, radius: '999px', clip: 'ellipse(34% 44% at 50% 52%)' },
    },
  },
  {
    id: 'right-shoulder',
    label: 'כתף ימין',
    bodyParts: ['כתף ימין', 'זרוע ימין'],
    views: {
      front: { x: 58.4, y: 20.1, w: 15.2, h: 9.6, radius: '40% 48% 44% 46% / 42% 44% 54% 56%' },
      back: { x: 57.8, y: 20.2, w: 15.2, h: 9.6, radius: '40% 48% 44% 46% / 42% 44% 54% 56%' },
    },
  },
  {
    id: 'left-shoulder',
    label: 'כתף שמאל',
    bodyParts: ['כתף שמאל', 'זרוע שמאל'],
    views: {
      front: { x: 26.4, y: 20.1, w: 15.2, h: 9.6, radius: '48% 40% 46% 44% / 44% 42% 56% 54%' },
      back: { x: 26.8, y: 20.2, w: 15.2, h: 9.6, radius: '48% 40% 46% 44% / 44% 42% 56% 54%' },
    },
  },
  {
    id: 'right-elbow',
    label: 'מרפק ימין',
    bodyParts: ['מרפק ימין', 'אמה ימין', 'שורש כף יד ימין'],
    views: {
      front: { x: 68.6, y: 39.1, w: 11.8, h: 9.6, radius: '999px', rotate: '8deg', clip: 'ellipse(38% 46% at 50% 50%)' },
      back: { x: 68.1, y: 38.9, w: 11.8, h: 9.6, radius: '999px', rotate: '8deg', clip: 'ellipse(38% 46% at 50% 50%)' },
    },
  },
  {
    id: 'left-elbow',
    label: 'מרפק שמאל',
    bodyParts: ['מרפק שמאל', 'אמה שמאל', 'שורש כף יד שמאל'],
    views: {
      front: { x: 19.6, y: 39.1, w: 11.8, h: 9.6, radius: '999px', rotate: '-8deg', clip: 'ellipse(38% 46% at 50% 50%)' },
      back: { x: 20.1, y: 38.9, w: 11.8, h: 9.6, radius: '999px', rotate: '-8deg', clip: 'ellipse(38% 46% at 50% 50%)' },
    },
  },
  {
    id: 'right-hand',
    label: 'כף יד ימין',
    bodyParts: ['כף יד ימין', 'אצבע 1 יד ימין', 'אצבע 2 יד ימין', 'אצבע 3 יד ימין', 'אצבע 4 יד ימין', 'אצבע 5 יד ימין'],
    views: {
      front: {
        x: 69.1,
        y: 50.2,
        w: 14.4,
        h: 8.8,
        radius: '42% 42% 48% 48% / 46% 46% 54% 54%',
        rotate: '10deg',
        clip: 'ellipse(42% 42% at 48% 52%)',
      },
      back: {
        x: 69.0,
        y: 50.2,
        w: 14.4,
        h: 8.8,
        radius: '42% 42% 48% 48% / 46% 46% 54% 54%',
        rotate: '10deg',
        clip: 'ellipse(42% 42% at 48% 52%)',
      },
    },
  },
  {
    id: 'left-hand',
    label: 'כף יד שמאל',
    bodyParts: ['כף יד שמאל', 'אצבע 1 יד שמאל', 'אצבע 2 יד שמאל', 'אצבע 3 יד שמאל', 'אצבע 4 יד שמאל', 'אצבע 5 יד שמאל'],
    views: {
      front: {
        x: 10.8,
        y: 50.2,
        w: 14.4,
        h: 8.8,
        radius: '42% 42% 48% 48% / 46% 46% 54% 54%',
        rotate: '-10deg',
        clip: 'ellipse(42% 42% at 52% 52%)',
      },
      back: {
        x: 10.9,
        y: 50.2,
        w: 14.4,
        h: 8.8,
        radius: '42% 42% 48% 48% / 46% 46% 54% 54%',
        rotate: '-10deg',
        clip: 'ellipse(42% 42% at 52% 52%)',
      },
    },
  },
  {
    id: 'upper-back',
    label: 'גב עליון',
    bodyParts: ['גב עליון', 'עמוד שדרה חזי', 'שכמה'],
    views: {
      back: { x: 33.6, y: 24.2, w: 34.6, h: 12.1, radius: '42% 42% 34% 34% / 24% 24% 48% 48%', clip: 'ellipse(46% 44% at 50% 50%)' },
    },
  },
  {
    id: 'lower-back',
    label: 'גב תחתון',
    bodyParts: ['גב תחתון', 'עמוד שדרה מותני', 'אגן'],
    views: {
      back: { x: 36.4, y: 35.8, w: 29.2, h: 12.6, radius: '38% 38% 44% 44% / 24% 24% 58% 58%', clip: 'ellipse(42% 46% at 50% 52%)' },
    },
  },
  {
    id: 'chest',
    label: 'חזה',
    bodyParts: ['חזה', 'צלעות'],
    views: {
      front: { x: 32.1, y: 19.4, w: 35.8, h: 11.5, radius: '40% 40% 34% 34% / 24% 24% 48% 48%', clip: 'ellipse(46% 44% at 50% 50%)' },
    },
  },
  {
    id: 'abdomen',
    label: 'בטן',
    bodyParts: ['בטן', 'אגן', 'מפשעה'],
    views: {
      front: { x: 35.8, y: 29.8, w: 28.4, h: 11.5, radius: '38% 38% 44% 44% / 24% 24% 58% 58%', clip: 'ellipse(42% 46% at 50% 52%)' },
    },
  },
  {
    id: 'right-thigh',
    label: 'ירך ימין',
    bodyParts: ['ירך ימין', 'מפשעה ימין'],
    views: {
      front: { x: 50.2, y: 45.0, w: 18.4, h: 23.6, radius: '999px', clip: 'ellipse(36% 47% at 50% 50%)' },
      back: { x: 50.3, y: 45.1, w: 18.4, h: 23.6, radius: '999px', clip: 'ellipse(36% 47% at 50% 50%)' },
    },
  },
  {
    id: 'left-thigh',
    label: 'ירך שמאל',
    bodyParts: ['ירך שמאל', 'מפשעה שמאל'],
    views: {
      front: { x: 31.4, y: 45.0, w: 18.4, h: 23.6, radius: '999px', clip: 'ellipse(36% 47% at 50% 50%)' },
      back: { x: 31.3, y: 45.1, w: 18.4, h: 23.6, radius: '999px', clip: 'ellipse(36% 47% at 50% 50%)' },
    },
  },
  {
    id: 'right-knee',
    label: 'ברך ימין',
    bodyParts: ['ברך ימין'],
    views: {
      front: { x: 52.6, y: 68.7, w: 14.3, h: 7.8, radius: '44%', clip: 'ellipse(40% 42% at 50% 50%)' },
      back: { x: 52.7, y: 68.7, w: 14.3, h: 7.8, radius: '44%', clip: 'ellipse(40% 42% at 50% 50%)' },
    },
  },
  {
    id: 'left-knee',
    label: 'ברך שמאל',
    bodyParts: ['ברך שמאל'],
    views: {
      front: { x: 33.1, y: 68.7, w: 14.3, h: 7.8, radius: '44%', clip: 'ellipse(40% 42% at 50% 50%)' },
      back: { x: 33.0, y: 68.7, w: 14.3, h: 7.8, radius: '44%', clip: 'ellipse(40% 42% at 50% 50%)' },
    },
  },
  {
    id: 'right-ankle',
    label: 'קרסול ימין',
    bodyParts: ['קרסול ימין', 'שוק ימין'],
    views: {
      front: { x: 54.7, y: 81.6, w: 10.2, h: 6.6, radius: '999px', clip: 'ellipse(40% 46% at 50% 50%)' },
      back: { x: 54.8, y: 81.6, w: 10.2, h: 6.6, radius: '999px', clip: 'ellipse(40% 46% at 50% 50%)' },
    },
  },
  {
    id: 'left-ankle',
    label: 'קרסול שמאל',
    bodyParts: ['קרסול שמאל', 'שוק שמאל'],
    views: {
      front: { x: 35.0, y: 81.6, w: 10.2, h: 6.6, radius: '999px', clip: 'ellipse(40% 46% at 50% 50%)' },
      back: { x: 34.9, y: 81.6, w: 10.2, h: 6.6, radius: '999px', clip: 'ellipse(40% 46% at 50% 50%)' },
    },
  },
  {
    id: 'right-foot',
    label: 'כף רגל ימין',
    bodyParts: ['כף רגל ימין', 'אצבע 1 רגל ימין', 'אצבע 2 רגל ימין', 'אצבע 3 רגל ימין', 'אצבע 4 רגל ימין', 'אצבע 5 רגל ימין'],
    views: {
      front: { x: 50.2, y: 89.8, w: 12.7, h: 3.3, radius: '52% 48% 40% 42% / 52% 52% 48% 48%', clip: 'ellipse(48% 52% at 50% 55%)' },
      back: { x: 50.3, y: 89.8, w: 12.7, h: 3.3, radius: '52% 48% 40% 42% / 52% 52% 48% 48%', clip: 'ellipse(48% 52% at 50% 55%)' },
    },
  },
  {
    id: 'left-foot',
    label: 'כף רגל שמאל',
    bodyParts: ['כף רגל שמאל', 'אצבע 1 רגל שמאל', 'אצבע 2 רגל שמאל', 'אצבע 3 רגל שמאל', 'אצבע 4 רגל שמאל', 'אצבע 5 רגל שמאל'],
    views: {
      front: { x: 31.1, y: 89.8, w: 18.4, h: 3.3, radius: '48% 52% 42% 40% / 52% 52% 48% 48%', clip: 'ellipse(48% 52% at 50% 55%)' },
      back: { x: 31.2, y: 89.8, w: 18.4, h: 3.3, radius: '48% 52% 42% 40% / 52% 52% 48% 48%', clip: 'ellipse(48% 52% at 50% 55%)' },
    },
  },
]

const PRODUCT_ONBOARDING_STEPS = [
  {
    id: 'documents',
    icon: 'documents',
    shortLabel: 'Documents',
    title: 'Upload Medical Documents',
    description:
      'Upload medical reports, tests, diagnoses and summaries. AI will analyze the documents automatically.',
    points: ['PDF, Word and image uploads', 'Detected diagnoses and medical findings', 'Possible regulation matches'],
  },
  {
    id: 'body-map',
    icon: 'body',
    shortLabel: 'Body Map',
    title: 'Body Map',
    description:
      'Mark areas of pain, injury or limitation on a visual body map and capture severity, symptoms and notes.',
    points: ['Front and back body views', 'Pain, injury, numbness and weakness', 'Severity 1 to 10 with notes'],
  },
  {
    id: 'regulations',
    icon: 'regulations',
    shortLabel: 'Regulations',
    title: 'Regulation Matching',
    description:
      'The system automatically matches medical findings to disability regulations and committee criteria.',
    points: ['National Insurance and rehabilitation tracks', 'Matched evidence by regulation section', 'Confidence level for each match'],
  },
  {
    id: 'missing-evidence',
    icon: 'missing',
    shortLabel: 'Missing Evidence',
    title: 'Missing Evidence',
    description:
      'MEDLEX identifies missing critical evidence and explains why each gap matters before the committee review.',
    points: ['Missing exams, wording and proof', 'Legal importance explained clearly', 'Suggested action for every gap'],
  },
  {
    id: 'committee',
    icon: 'committee',
    shortLabel: 'Committee Prep',
    title: 'Medical Committee Preparation',
    description:
      'Prepare for the committee with likely questions, guided answers and AI feedback tailored to your case.',
    points: ['AI simulated committee questions', 'Recommended answers and final tips', 'Committee-ready case summary'],
  },
]

const PRODUCT_ONBOARDING_TRUST_POINTS = [
  'Based on national disability regulations',
  'AI-assisted medical analysis',
  'Structured guidance from intake to committee prep',
]

const PRODUCT_ONBOARDING_OUTCOMES = [
  'A structured medical committee case file',
  'Supporting documents organized in one place',
  'Matched legal regulations with supporting evidence',
  'Preparation guidance before the medical committee',
]

const PRODUCT_ONBOARDING_PANEL_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'documents', label: 'Medical Documents', icon: 'documents' },
  { id: 'body', label: 'Body Map', icon: 'body' },
  { id: 'regulations', label: 'Regulation Matching', icon: 'regulations' },
  { id: 'missing', label: 'Missing Evidence', icon: 'missing' },
  { id: 'committee', label: 'Committee Preparation', icon: 'committee' },
  { id: 'tasks', label: 'Tasks', icon: 'tasks' },
  { id: 'knowledge', label: 'Knowledge Center', icon: 'knowledge' },
]

function ProductOnboardingIcon({ icon }) {
  const commonProps = {
    className: 'medlex-icon',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.8',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
  }

  if (icon === 'documents') {
    return (
      <svg {...commonProps}>
        <path d="M8 3.5h6l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 7 20V5a1.5 1.5 0 0 1 1-1.5Z" />
        <path d="M14 3.5V8h4" />
        <path d="M9.5 12h5" />
        <path d="M9.5 16h5" />
      </svg>
    )
  }
  if (icon === 'body') {
    return (
      <svg {...commonProps}>
        <circle cx="12" cy="5.5" r="2.2" />
        <path d="M9.3 21v-4.2l-.8-3.1a2 2 0 0 1 1.9-2.5h3.2a2 2 0 0 1 1.9 2.5l-.8 3.1V21" />
        <path d="M9.6 10.5 8 14" />
        <path d="m14.4 10.5 1.6 3.5" />
      </svg>
    )
  }
  if (icon === 'regulations') {
    return (
      <svg {...commonProps}>
        <path d="M12 4v15.5" />
        <path d="M7 7.5h10" />
        <path d="m7 7.5-3 4.5a2.3 2.3 0 0 0 2 3.5h2a2.3 2.3 0 0 0 2-3.5Z" />
        <path d="m17 7.5-3 4.5a2.3 2.3 0 0 0 2 3.5h2a2.3 2.3 0 0 0 2-3.5Z" />
      </svg>
    )
  }
  if (icon === 'missing') {
    return (
      <svg {...commonProps}>
        <path d="M12 4 21 20H3Z" />
        <path d="M12 9v5" />
        <circle cx="12" cy="17" r=".7" fill="currentColor" stroke="none" />
      </svg>
    )
  }
  if (icon === 'committee') {
    return (
      <svg {...commonProps}>
        <rect x="6.2" y="4.5" width="11.6" height="15" rx="2.5" />
        <path d="M9.5 9.5h5" />
        <path d="M9.5 13h5" />
        <path d="M12 19.5v-3" />
        <path d="M10.2 21.5h3.6" />
      </svg>
    )
  }
  if (icon === 'dashboard') {
    return (
      <svg {...commonProps}>
        <rect x="4.5" y="4.5" width="6.5" height="6.5" rx="1.5" />
        <rect x="13" y="4.5" width="6.5" height="10" rx="1.5" />
        <rect x="4.5" y="13" width="6.5" height="6.5" rx="1.5" />
        <rect x="13" y="16" width="6.5" height="3.5" rx="1.5" />
      </svg>
    )
  }
  if (icon === 'tasks') {
    return (
      <svg {...commonProps}>
        <path d="M8.2 6.8h9" />
        <path d="M8.2 12h9" />
        <path d="M8.2 17.2h9" />
        <path d="m4.8 6.8.9.9 1.6-1.8" />
        <path d="m4.8 12 .9.9 1.6-1.8" />
        <path d="m4.8 17.2.9.9 1.6-1.8" />
      </svg>
    )
  }
  if (icon === 'knowledge') {
    return (
      <svg {...commonProps}>
        <path d="M6.5 5.5h7a2.5 2.5 0 0 1 2.5 2.5v10a2 2 0 0 0-2-2h-7a2.5 2.5 0 0 0-2.5 2.5V8a2.5 2.5 0 0 1 2.5-2.5Z" />
        <path d="M16 7.2h1.5A2.5 2.5 0 0 1 20 9.7V19a2 2 0 0 0-2-2h-7" />
      </svg>
    )
  }
  return null
}

const PORTAL_PAGES = [
  { id: 'dashboard', label: 'דשבורד', icon: LayoutDashboard },
  { id: 'documents', label: 'מסמכים רפואיים', icon: FileText },
  { id: 'analysis', label: 'ניתוח מסמכים', icon: Brain },
  { id: 'body', label: 'מפת גוף', icon: PersonStanding },
  { id: 'doctorPrep', label: 'הכנה לרופא', icon: Stethoscope },
  { id: 'rights', label: 'התאמה לתקנות', icon: Scale },
  { id: 'tasks', label: 'משימות', icon: ListChecks },
  { id: 'process', label: 'ניתוח תיק', icon: ChartColumn },
  { id: 'committeePrep', label: 'הכנה לוועדה רפואית', icon: ClipboardList },
  { id: 'knowledge', label: 'מרכז ידע', icon: BookOpen },
]

const LOGIN_VALUE_POINTS = [
  'זיהוי חכם של מסמכים, פערים ומשימות',
  'חיבור בין ממצאים רפואיים לתקנות רלוונטיות',
  'הכנה מסודרת לוועדה רפואית ולצעדים הבאים',
]

const LOGIN_FLOW_STEPS = ['כניסה', 'העלאת מסמכים', 'ניתוח חכם', 'הכנה לוועדה']

const LOGIN_TRUST_PANEL_ITEMS = [
  {
    title: 'כמה חסר בתיק שלך',
    helper: 'זיהוי ראשוני של פערים',
  },
  {
    title: 'לאילו תחומים יש ביסוס',
    helper: 'מסמכים, אזורי גוף והתאמות',
  },
  {
    title: 'מה הפעולה הבאה שלך',
    helper: 'הכוונה מעשית וברורה',
  },
]

const APP_NAME = 'MEDLEX'
const APP_FULL_NAME = 'MEDLEX | Medical-Legal Case Intelligence'
const APP_TAGLINE = 'פלטפורמת פרימיום לניהול תיק רפואי-משפטי'
const APP_COPYRIGHT_OWNER = 'MEDLEX'
const USER_SETTINGS_STORAGE_KEY = 'medlex-settings-v1'
const SIDEBAR_STATE_STORAGE_KEY = 'medlex_sidebar_state'
const LEGACY_USER_SETTINGS_STORAGE_KEY = 'my-doke-settings-v1'
const LANGUAGE_META = {
  he: { value: 'he', label: 'עברית', dir: 'rtl', locale: 'he-IL', speechLocale: 'he-IL' },
  en: { value: 'en', label: 'English', dir: 'ltr', locale: 'en-US', speechLocale: 'en-US' },
}

const UI_TRANSLATIONS = {
  he: {
    app: {
      productSubtitle: 'מודיעין רפואי-משפטי',
      searchPlaceholder: 'חפש תקנה / זכות / טופס',
      searchShortPlaceholder: 'כתוב נושא, שאלה או מונח קצר כמו רכב / ועדה / טופס',
      search: 'חפש',
      loading: 'טוען...',
      action: 'פעולה',
      close: 'סגור',
      navigation: 'ניווט',
      profile: 'פרופיל',
      alerts: 'התראות',
      signOut: 'התנתק',
      track: 'מסלול',
      caseStatus: 'סטטוס תיק',
      lastUpdate: 'עדכון אחרון',
      noEmail: 'ללא כתובת דוא"ל',
      copyright: 'כל הזכויות שמורות.',
      settings: 'הגדרות',
      terms: 'תנאי שימוש',
      privacy: 'פרטיות ואבטחה',
      exactMatch: 'התאמה מדויקת',
      possibleMatch: 'התאמה אפשרית',
      missingEvidence: 'חסר ביסוס תומך',
      confidence: 'רמת ביטחון',
      source: 'מקור',
      regulation: 'תקנה',
      openOfficialSource: 'פתח מקור רשמי',
      officialOnly: 'המענה מבוסס רק על מקורות רשמיים למסלול הפעיל',
    },
    sidebar: {
      caseShort: 'תיק',
      caseFlow: 'זרימת התיק',
      caseFlowHelper: 'מעקב חכם אחר שלבי התיק',
      collapse: 'כווץ',
      expand: 'הרחב',
      caseProgress: 'התקדמות התיק',
      documents: 'מסמכים',
      bodyAreas: 'אזורי גוף',
      matches: 'התאמות',
      openTasks: 'משימות פתוחות',
    },
    sticky: {
      caseState: 'מצב תיק',
      readiness: 'מוכנות',
      missing: 'חסר',
      risk: 'סיכון',
      riskLow: 'נמוך',
      riskMedium: 'בינוני',
      riskHigh: 'גבוה',
      uploadDocumentNow: 'העלה מסמך עכשיו',
      openTasks: 'פתח משימות',
      continueAnalysis: 'המשך לניתוח',
      more: 'עוד',
    },
    login: {
      secureStep: 'שלב 1 מתוך 4 · כניסה מאובטחת',
      headline: 'מחזקים את התיק הרפואי שלך בצורה חכמה, מסודרת ומבוססת',
      subtitle: 'המערכת מנתחת מסמכים רפואיים, מזהה פערים, מחברת לתקנות ומכינה אותך נכון לוועדה.',
      startWithGoogle: 'התחל עם Google',
      continueWithoutGoogle: 'דלג והמשך בלי הרשמה',
      continueWithoutGoogleHelper: 'אפשר להמשיך מיד למצב עבודה פתוח גם בלי להתחבר',
      secureFast: 'כניסה מאובטחת ומהירה',
      googleUnavailable: 'התחברות עם Google לא זמינה כרגע',
      noShare: 'לא יתבצע שיתוף ללא אישורך',
      benefitsAria: 'תועלות מרכזיות',
      flowAria: 'שלבי ההתחלה',
      secureLogin: 'כניסה מאובטחת',
      secureItem1: 'מאובטח ברמה מתאימה למידע רגיש',
      secureItem2: 'הנתונים נשמרים בסביבה מוגנת',
      secureItem3: 'שליטה מלאה על מה שמחובר ומה נשמר',
      firstLook: 'מבט ראשון על התיק',
      firstValueTitle: 'מה תקבל כבר מהשלב הראשון',
      firstValueBody: 'כבר לאחר הכניסה המערכת מתחילה לייצר תמונה ברורה יותר של מצב התיק, החוסרים והכיוון הבא.',
    },
    settings: {
      chip: `${APP_NAME} · הגדרות`,
      title: 'הגדרות מערכת וחשבון',
      subtitle: 'מרכז שליטה אישי להגדרות חוויית שימוש, פרטיות ותצורת עבודה.',
      productIdentity: 'זהות מוצר',
      general: 'העדפות כלליות',
      interfaceLanguage: 'שפת ממשק',
      autoAnalyze: 'ניתוח אוטומטי לאחר העלאת מסמך',
      notifications: 'התראות ותקשורת',
      reminders: 'תזכורות לפני ועדה ומשימות קריטיות',
      emailUpdates: 'עדכוני מוצר ומקורות רשמיים במייל',
      accessibility: 'נגישות ותצוגה',
      reduceMotion: 'צמצום אנימציות',
      highContrast: 'ניגודיות גבוהה',
    },
    knowledge: {
      page: 'מרכז ידע רשמי',
      pageSubtitle: 'חיפוש ממוקד למסלול {track}, עם מקורות רשמיים בלבד.',
      queryHelper: 'החיפוש מתבצע אוטומטית תוך כדי הקלדה ומתרחב לפי המסלול והנושא.',
      sourcesTab: 'מקורות רשמיים',
      searchTab: 'תוצאות חיפוש',
      updatesTab: 'עדכוני מקורות',
      responseTitle: 'מענה רשמי לשאלה שלך',
      whatItMeans: 'מה זה אומר',
      whyItMatters: 'למה זה חשוב',
      whatMissing: 'מה חסר לך כרגע',
      whatCheck: 'מה צריך לבדוק',
      whatNext: 'מה צריך לעשות עכשיו',
      fullReasoning: 'נימוק מלא לפי המקורות',
      officialSourcesOnly: 'מוצגים מקורות רשמיים בלבד למסלול {track}: אגף השיקום, ביטוח לאומי ו-Gov.il בהתאם למסלול הפעיל.',
      sourcePoolTitle: 'מאגר מקורות גדולים ורשמיים',
      noSourcesByFilter: 'אין מקורות להצגה לפי הסינון הנבחר.',
      noQuestionYet: 'כתוב שאלה חופשית, למשל: "מה חסר לי כדי לחזק תיק נוירולוגי לפני ועדה?"',
      noCaseResults: 'החיפוש עדיין לא מצא התאמות בתוך התיק שלך.',
      noSearchResults: 'לא נמצאו תוצאות כרגע.',
      sourceUpdatesTitle: 'עדכוני מקורות - אגף השיקום וביטוח לאומי',
      sourceUpdatesSubtitle: 'מאגר משולב של תוכן רשמי, שאלות נפוצות ומקורות מעודכנים לפי המסלול שלך.',
      officialSource: 'מקור רשמי',
      sourceActionTitle: 'פעולה על מקור',
      sourceSection: 'מקור',
      openInContext: 'פתח בהקשר',
      generating: 'מייצר מענה...',
      openSourceAction: 'פתח מקור רשמי',
      exact: 'התאמה מדויקת',
      possible: 'התאמה אפשרית',
      missingSupport: 'חסר ביסוס תומך',
      basedOnInternalOnly: 'מבוסס על ניתוח פנימי בלבד',
    },
  },
  en: {
    app: {
      productSubtitle: 'Medical-Legal Intelligence',
      searchPlaceholder: 'Search regulation / right / form',
      searchShortPlaceholder: 'Type a topic, question, or short term like vehicle / committee / form',
      search: 'Search',
      loading: 'Loading...',
      action: 'Action',
      close: 'Close',
      navigation: 'Navigation',
      profile: 'Profile',
      alerts: 'Alerts',
      signOut: 'Sign out',
      track: 'Track',
      caseStatus: 'Case status',
      lastUpdate: 'Last update',
      noEmail: 'No email address',
      copyright: 'All rights reserved.',
      settings: 'Settings',
      terms: 'Terms of use',
      privacy: 'Privacy & security',
      exactMatch: 'Exact match',
      possibleMatch: 'Possible match',
      missingEvidence: 'Missing supporting evidence',
      confidence: 'Confidence',
      source: 'Source',
      regulation: 'Regulation',
      openOfficialSource: 'Open official source',
      officialOnly: 'This answer is based only on official sources for the active track',
    },
    sidebar: {
      caseShort: 'Case',
      caseFlow: 'Case workflow',
      caseFlowHelper: 'Smart tracking across the case journey',
      collapse: 'Collapse',
      expand: 'Expand',
      caseProgress: 'Case progress',
      documents: 'Documents',
      bodyAreas: 'Body areas',
      matches: 'Matches',
      openTasks: 'Open tasks',
    },
    sticky: {
      caseState: 'Case state',
      readiness: 'Readiness',
      missing: 'Missing',
      risk: 'Risk',
      riskLow: 'Low',
      riskMedium: 'Medium',
      riskHigh: 'High',
      uploadDocumentNow: 'Upload document now',
      openTasks: 'Open tasks',
      continueAnalysis: 'Continue to analysis',
      more: 'More',
    },
    login: {
      secureStep: 'Step 1 of 4 · Secure sign in',
      headline: 'Strengthen your medical case in a smart, structured, evidence-based way',
      subtitle: 'The system analyzes medical documents, detects gaps, maps findings to regulations, and prepares you for committee.',
      startWithGoogle: 'Start with Google',
      continueWithoutGoogle: 'Skip and continue without sign-in',
      continueWithoutGoogleHelper: 'You can continue immediately in open review mode without signing in',
      secureFast: 'Fast, secure sign in',
      googleUnavailable: 'Google sign in is not available right now',
      noShare: 'Nothing is shared without your approval',
      benefitsAria: 'Core benefits',
      flowAria: 'Getting started steps',
      secureLogin: 'Secure sign in',
      secureItem1: 'Protected at a level appropriate for sensitive information',
      secureItem2: 'Data is stored in a protected environment',
      secureItem3: 'Full control over what is connected and stored',
      firstLook: 'First look at your case',
      firstValueTitle: 'What you get from the first step',
      firstValueBody: 'Right after sign in, the system starts building a clearer picture of your case, your gaps, and your next move.',
    },
    settings: {
      chip: `${APP_NAME} · Settings`,
      title: 'System and account settings',
      subtitle: 'Your control center for experience preferences, privacy, and work configuration.',
      productIdentity: 'Product identity',
      general: 'General preferences',
      interfaceLanguage: 'Interface language',
      autoAnalyze: 'Analyze automatically after document upload',
      notifications: 'Notifications and communication',
      reminders: 'Reminders before committee and critical tasks',
      emailUpdates: 'Product and official source updates by email',
      accessibility: 'Accessibility and display',
      reduceMotion: 'Reduce motion',
      highContrast: 'High contrast',
    },
    knowledge: {
      page: 'Official Knowledge Center',
      pageSubtitle: 'Focused search for the {track} track, using official sources only.',
      queryHelper: 'Search runs automatically while you type and expands based on track and topic.',
      sourcesTab: 'Official sources',
      searchTab: 'Search results',
      updatesTab: 'Source updates',
      responseTitle: 'Official answer for your question',
      whatItMeans: 'What it means',
      whyItMatters: 'Why it matters',
      whatMissing: 'What is currently missing',
      whatCheck: 'What to check',
      whatNext: 'What to do now',
      fullReasoning: 'Full source-based reasoning',
      officialSourcesOnly: 'Only official sources are shown for the {track} track: Rehabilitation Department, National Insurance, and whitelisted Gov.il pages.',
      sourcePoolTitle: 'Large official source pool',
      noSourcesByFilter: 'No sources are available for the selected filter.',
      noQuestionYet: 'Ask a free-text question, for example: "What is missing to strengthen my neurological case before committee?"',
      noCaseResults: 'The search has not found matches inside your case yet.',
      noSearchResults: 'No results found right now.',
      sourceUpdatesTitle: 'Source updates - Rehabilitation Department and National Insurance',
      sourceUpdatesSubtitle: 'A combined pool of official content, FAQs, and updated sources for your track.',
      officialSource: 'Official source',
      sourceActionTitle: 'Source action',
      sourceSection: 'Source',
      openInContext: 'Open in context',
      generating: 'Generating answer...',
      openSourceAction: 'Open official source',
      exact: 'Exact match',
      possible: 'Possible match',
      missingSupport: 'Missing supporting evidence',
      basedOnInternalOnly: 'Based on internal analysis only',
    },
  },
}

const CLAIM_TRACK_LABELS_BY_LANGUAGE = {
  he: {
    not_started: 'טרם נבחר מסלול',
    idf: 'אגף השיקום (משרד הביטחון)',
    btl: 'ביטוח לאומי',
    both: 'אגף השיקום וביטוח לאומי',
  },
  en: {
    not_started: 'Track not selected yet',
    idf: 'Rehabilitation Department (Ministry of Defense)',
    btl: 'National Insurance Institute',
    both: 'Rehabilitation Department and National Insurance',
  },
}

const AUTHORITY_LABELS_BY_LANGUAGE = {
  he: {
    idf: 'אגף השיקום',
    mod: 'משרד הביטחון',
    btl: 'ביטוח לאומי',
    gov: 'Gov.il / שירות ממשלתי',
    health_ministry: 'משרד הבריאות',
    nevo: 'נבו',
    shared: 'משותף',
    global: 'בינלאומי',
    other: 'אחר',
  },
  en: {
    idf: 'Rehabilitation Department',
    mod: 'Ministry of Defense',
    btl: 'National Insurance Institute',
    gov: 'Gov.il / Government service',
    health_ministry: 'Ministry of Health',
    nevo: 'Nevo',
    shared: 'Shared',
    global: 'Global',
    other: 'Other',
  },
}
const POLICY_EFFECTIVE_DATE = '04.03.2026'
const TERMS_EFFECTIVE_DATE = '04.03.2026'
const DOCUMENT_CATEGORY_OPTIONS = ['אורתופדיה', 'נוירולוגיה', 'הדמיה', 'בדיקות', 'סיכום רופא', 'אחר']
const DOCUMENT_UPLOAD_MAX_BYTES = 25 * 1024 * 1024
const DOCUMENT_UPLOAD_ACCEPTED_EXTENSIONS = ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png']

const DEFAULT_USER_SETTINGS = {
  language: 'he',
  remindersEnabled: true,
  emailUpdatesEnabled: true,
  autoAnalyzeAfterUpload: true,
  reducedMotion: false,
  highContrast: false,
}

const POLICY_PILLARS = [
  {
    title: 'אבטחת מידע',
    bullets: [
      'הצפנה בתעבורה (TLS) ובהחזקה במאגרי המידע.',
      'הפרדה בין פרופיל משתמש לבין מסמכים ותיעוד תסמינים.',
      'ניהול הרשאות לפי משתמש ומסלול תביעה.',
    ],
  },
  {
    title: 'מדיניות פרטיות',
    bullets: [
      'אין שיתוף צד שלישי ללא צורך תפעולי מפורש.',
      'המידע משמש לתמיכה בתהליך בלבד ולא לשיווק חיצוני.',
      'ניתן לבקש ייצוא נתונים מלא לעיון ובקרה.',
    ],
  },
  {
    title: 'אמינות מקורות',
    bullets: [
      'המערכת משלבת מקורות רשמיים: אגף השיקום, ביטוח לאומי ו-Gov.il.',
      'כל המלצה מוצגת יחד עם מקור רשמי או סימון כהיסק AI.',
      'הפרדה מובנית בין מסלול משרד הביטחון למסלול ביטוח לאומי.',
    ],
  },
  {
    title: 'גבולות AI',
    bullets: [
      'המערכת אינה תחליף לייעוץ רפואי, משפטי או מקצועי.',
      'סימולציית ועדה נועדה לתרגול בלבד ולא לקביעת זכאות מחייבת.',
      'החלטות סופיות מתקבלות רק על ידי הגורמים הרשמיים.',
    ],
  },
]

const TERMS_SECTIONS = [
  {
    id: 'acceptance',
    title: '1. קבלת תנאים',
    bullets: [
      'השימוש במערכת מהווה הסכמה לתנאי השימוש כפי שמפורטים בעמוד זה.',
      `אם אינך מסכים/ה לתנאים, יש להימנע משימוש ב-${APP_NAME}.`,
    ],
  },
  {
    id: 'service-scope',
    title: '2. מהות השירות',
    bullets: [
      `${APP_NAME} הינו כלי לניהול תיק רפואי-משפטי, תיעוד תסמינים, ניתוח מסמכים והכנה לוועדה.`,
      'השירות תומך קבלת החלטות אך אינו מחליף רופא, עו״ד, או גורם מוסמך אחר.',
    ],
  },
  {
    id: 'user-responsibility',
    title: '3. אחריות משתמש',
    bullets: [
      'המשתמש אחראי לנכונות המסמכים, המידע והתיעוד המוזנים למערכת.',
      'יש לעדכן מסמכים בזמן אמת ולוודא התאמה לדרישות הגורמים הרשמיים.',
      'אסור להשתמש במערכת באופן מטעה, פוגעני, או בניגוד לכל דין.',
    ],
  },
  {
    id: 'ai-and-liability',
    title: '4. מגבלות AI ואחריות',
    bullets: [
      'המלצות AI הן המלצות עזר בלבד ואינן התחייבות לתוצאה או לזכאות.',
      'החלטות מחייבות מתקבלות על ידי משרד הביטחון, ביטוח לאומי או ועדות מוסמכות.',
      'למעט חובה שלא ניתן להתנות עליה לפי דין, השירות מסופק כפי שהוא (AS IS).',
    ],
  },
  {
    id: 'ip-rights',
    title: '5. קניין רוחני וזכויות יוצרים',
    bullets: [
      `כל זכויות הקניין הרוחני במוצר, בקוד, בעיצוב, בתוכן ובמיתוג שמורות ל-${APP_COPYRIGHT_OWNER}.`,
      'אין להעתיק, לשכפל, להפיץ, לבצע הנדסה לאחור או שימוש מסחרי ללא אישור בכתב.',
    ],
  },
  {
    id: 'privacy-data',
    title: '6. פרטיות ושמירת מידע',
    bullets: [
      'המידע נשמר לצורך תפעול השירות, ניתוח התיק והצגת המלצות.',
      'ניתן לבקש מחיקה/ייצוא מידע בהתאם למדיניות הפרטיות ולהוראות הדין.',
      'המערכת מפעילה שכבות אבטחה מקובלות בתעשייה.',
    ],
  },
  {
    id: 'changes',
    title: '7. שינוי תנאים',
    bullets: [
      'מפעיל השירות רשאי לעדכן את תנאי השימוש מעת לעת.',
      'התאריך הקובע לעדכון האחרון מופיע בראש עמוד זה.',
    ],
  },
  {
    id: 'contact',
    title: '8. יצירת קשר',
    bullets: [
      `לשאלות בנוגע לתנאים או פרטיות ניתן לפנות דרך עמוד ההגדרות בתוך ${APP_NAME}.`,
    ],
  },
]

const ABOUT_METRICS = [
  { value: '10+', label: 'נפגעים שקיבלו ליווי אישי' },
  { value: '2', label: 'מסלולים מובנים: ביטוח לאומי / משהב״ט' },
  { value: '1', label: 'ממשק שמרכז מסמכים, תסמינים והכנה לוועדה' },
]

const ABOUT_VALUE_PILLARS = [
  {
    title: 'נולד מצורך אמיתי',
    description:
      'המערכת נבנתה אחרי התמודדות אישית עם פציעה קשה וחוסר ודאות מלא בתהליך מול הוועדות.',
  },
  {
    title: 'מוריד עלויות וחיכוך',
    description:
      `${APP_NAME} מחליף תהליך מפוזר ויקר במוצר אחד שמארגן את התיק, מדגיש פערים ומוביל אותך שלב אחר שלב.`,
  },
  {
    title: 'הכוונה לפי מסלול תביעה',
    description:
      'התוכן וההמלצות מותאמים למסלול הפעיל: אגף השיקום (מסלול 1) או ביטוח לאומי (מסלול 2).',
  },
]

const INTRO_TEMP_ERROR = '⚠️ אירעה תקלה זמנית. אנחנו מטפלים בזה. נסה/י שוב בעוד רגע.'

const PROCESS_STAGE_OPTIONS = [
  { value: 'before_first_committee', label: 'לפני ועדה' },
  { value: 'rehab_process', label: 'בתהליך שיקום' },
  { value: 'hospitalized', label: 'באשפוז' },
  { value: 'day_rehab', label: 'בשיקום יום' },
  { value: 'between_surgeries', label: 'בין ניתוחים' },
  { value: 'after_first_committee', label: 'אחרי ועדה' },
  { value: 'appeal', label: 'ערעור' },
  { value: 'worsening', label: 'החמרה' },
  { value: 'new_claim', label: 'תביעה חדשה' },
]

const CLAIM_TRACK_OPTIONS = [
  { value: 'not_started', label: 'לא בחרתי עדיין' },
  { value: 'idf', label: 'אגף השיקום / משרד הביטחון' },
  { value: 'btl', label: 'ביטוח לאומי' },
  { value: 'both', label: 'שניהם' },
]

const CLAIM_TRACK_LABELS = {
  not_started: 'טרם נבחר מסלול',
  idf: 'אגף השיקום (משרד הביטחון)',
  btl: 'ביטוח לאומי',
  both: 'אגף השיקום וביטוח לאומי',
}

const AUTHORITY_LABELS = {
  idf: 'אגף השיקום',
  mod: 'משרד הביטחון',
  btl: 'ביטוח לאומי',
  gov: 'Gov.il / שירות ממשלתי',
  health_ministry: 'משרד הבריאות',
  nevo: 'נבו',
  shared: 'משותף',
  global: 'בינלאומי',
  other: 'אחר',
}

const INJURY_TYPES = ['אורתופדי', 'נוירולוגי', 'נפשי', 'כלי דם', 'שמיעה', 'כאב כרוני']
const FUNCTIONAL_DIFFICULTIES = ['קושי בלבוש', 'קושי בהליכה', 'קושי בבישול', 'קושי בקניות', 'זקוק לליווי']
const PAIN_TYPE_OPTIONS = [
  'כאב חד',
  'כאב עמום',
  'כאב שורף',
  'כאב דוקר',
  'כאב לוחץ',
  'כאב פועם',
  'כאב מקרין',
  'כאב עצבי (נוירופתי)',
  'כאב שרירי',
  'כאב מפרקי',
  'כאב כרוני',
  'כאב התקפי',
]
const PAIN_TRACKING_TYPE_OPTIONS = ['חד', 'עמום', 'שורף', 'דוקר', 'לוחץ', 'פועם', 'מקרין']
const PAIN_SEVERITY_LEVEL_OPTIONS = ['קל', 'בינוני', 'קשה']
const PAIN_SEVERITY_TO_SCORE = {
  קל: 3,
  בינוני: 6,
  קשה: 9,
}
const SEVERITY_LEVEL_OPTIONS = ['קל', 'בינוני', 'קשה']
const FREQUENCY_OPTIONS = ['קבוע', 'יומי', 'שבועי', 'לסירוגין', 'בהתקפים']
const SIDE_OPTIONS = ['ימין', 'שמאל', 'דו צדדי', 'קו אמצע']
const TRIGGER_OPTIONS = ['תנועה', 'מאמץ', 'עמידה', 'הליכה', 'ריצה', 'הרמה', 'שינוי תנוחה', 'מגע', 'לחץ', 'קור', 'חום', 'לילה']
const MOVEMENT_STATE_OPTIONS = ['כיפוף', 'יישור', 'סיבוב', 'הרמה', 'אחיזה', 'דריכה']
const FULL_BODY_PARTS = [
  'ראש',
  'קרקפת',
  'מצח',
  'עין',
  'אוזן',
  'אף',
  'פה',
  'לסת',
  'שיניים',
  'לשון',
  'צוואר',
  'גרון',
  'כתף',
  'זרוע עליונה',
  'מרפק',
  'אמה',
  'שורש כף יד',
  'כף יד',
  'אצבע 1 יד',
  'אצבע 2 יד',
  'אצבע 3 יד',
  'אצבע 4 יד',
  'אצבע 5 יד',
  'חזה',
  'צלעות',
  'לב',
  'ריאות',
  'גב עליון',
  'עמוד שדרה חזי',
  'גב תחתון',
  'עמוד שדרה מותני',
  'בטן',
  'אגן',
  'מפשעה',
  'ישבן',
  'ירך',
  'ברך',
  'שוק',
  'קרסול',
  'כף רגל',
  'אצבע 1 רגל',
  'אצבע 2 רגל',
  'אצבע 3 רגל',
  'אצבע 4 רגל',
  'אצבע 5 רגל',
]
const GENERAL_INJURY_OPTIONS = [
  'כאב',
  'כאב כרוני',
  'כאב בתנועה',
  'כאב במנוחה',
  'נימול',
  'ירידה בתחושה',
  'אובדן תחושה',
  'חולשה',
  'שיתוק חלקי',
  'שיתוק מלא',
  'רגישות יתר',
  'קור מקומי',
  'נפיחות',
  'בצקת',
  'אדמומיות',
  'ירידה בכוח',
  'קושי בתנועה',
  'קושי בשימוש',
  'קושי באחיזה',
  'ירידה ביציבות',
  'נוקשות',
  'הגבלת תנועה',
  'כאב מקרין',
]
const NEURO_INJURY_OPTIONS = [
  'פגיעה עצבית',
  'פגיעה בעצב אולנרי',
  'פגיעה בעצב מדיאני',
  'פגיעה בעצב רדיאלי',
  'פגיעה עצבית תחושתית',
  'פגיעה עצבית מוטורית',
  'פגיעה עצבית משולבת',
  'נוירופתיה',
  'פגיעה עצבית טראומתית',
  'פגיעה עצבית לאחר ניתוח',
  'רגישות עצבית',
  'ירידה בהולכה עצבית',
]
const ORTHOPEDIC_INJURY_OPTIONS = [
  'שבר',
  'שבר מאוחה',
  'שבר פתוח',
  'שבר מרוסק',
  'פריקה',
  'תת פריקה',
  'חוסר יציבות מפרקית',
  'קרע רצועה',
  'קרע חלקי רצועה',
  'קרע מלא רצועה',
  'קרע גיד',
  'קרע חלקי גיד',
  'קרע מלא גיד',
  'דלקת מפרק',
  'דלקת גיד',
  'דלקת בורסה',
  'שחיקת סחוס',
  'היצרות מפרק',
  'ניוון מפרקי',
  'שינוי מבני',
  'עיוות',
]
const MUSCLE_TENDON_INJURY_OPTIONS = [
  'קרע שריר',
  'מתיחת שריר',
  'חולשת שריר',
  'דלקת שריר',
  'עווית שריר',
  'קשיחות שריר',
  'ירידה במסת שריר',
  'קרע גיד',
  'דלקת גיד',
  'הסתיידות בגיד',
]
const VASCULAR_INJURY_OPTIONS = [
  'פגיעה בעורק',
  'פגיעה בווריד',
  'חסימה עורקית',
  'חסימה ורידית',
  'ירידה בזרימת דם',
  'חוסר דופק',
  'זרימה חלשה',
  'קור בגפה',
  'שינוי צבע',
  'פגיעה כלי דם טראומתית',
]
const SKIN_SCAR_INJURY_OPTIONS = [
  'צלקת',
  'צלקת כואבת',
  'צלקת רגישה',
  'צלקת מכערת',
  'צלקת רחבה',
  'צלקת שקועה',
  'צלקת בולטת',
  'צלקת קלואידית',
  'כווייה',
  'כווייה דרגה 1',
  'כווייה דרגה 2',
  'כווייה דרגה 3',
  'פצע פתוח',
  'פצע כרוני',
  'הידבקויות',
]
const FUNCTIONAL_INJURY_OPTIONS = [
  'קושי בהליכה',
  'קושי בעמידה',
  'קושי בישיבה',
  'קושי בהרמה',
  'קושי באחיזה',
  'קושי בכתיבה',
  'קושי בשימוש ביד',
  'קושי בשימוש ברגל',
  'קושי בעלייה במדרגות',
  'קושי בירידה במדרגות',
  'קושי בשינה',
  'קושי בפעילות יומיומית',
]
const ACCOMPANYING_SYMPTOM_OPTIONS = [
  'נימול',
  'תחושת שריפה',
  'חולשה',
  'ירידה בכוח',
  'רעד',
  'נפיחות',
  'נוקשות',
  'הקרנה לאזור אחר',
  'תחושת זרמים',
  'קושי בטווח תנועה',
  'חוסר יציבות',
]
const FUNCTIONAL_IMPACT_OPTIONS = [
  'קושי בהקלדה',
  'קושי בלבוש עצמי',
  'קושי בנהיגה',
  'פגיעה בשינה',
  'פגיעה בעבודה',
]
const CHRONIC_FREQUENCY_OPTIONS = ['יומי', 'שבועי', 'חודשי']
const DOCTOR_REPORT_PERIOD_OPTIONS = [
  { days: 7, label: 'שבוע' },
  { days: 14, label: 'שבועיים' },
  { days: 21, label: 'שלושה שבועות' },
  { days: 30, label: 'חודש' },
  { days: 60, label: 'חודשיים' },
  { days: 90, label: 'שלושה חודשים' },
  { days: 180, label: 'חצי שנה' },
  { days: 365, label: 'שנה' },
]
const DOCTOR_SPECIALTY_CATALOG = {
  orthopedics: {
    label: 'אורתופדיה',
    keywords: [
      'אורתופד',
      'אורטופד',
      'עצם',
      'מפרק',
      'שבר',
      'רצועה',
      'גיד',
      'עמוד שדרה',
      'גב',
      'ברך',
      'כתף',
      'קרסול',
      'fracture',
      'ligament',
      'tendon',
    ],
    checklist: ['לבקש טווחי תנועה מדויקים', 'לבקש תיאור יציבות מפרקית/מבנית', 'לתעד קושי בעמידה, הליכה והרמה'],
  },
  neurology: {
    label: 'נוירולוגיה',
    keywords: [
      'נוירולוג',
      'עצב',
      'נוירופת',
      'נימול',
      'תחושה',
      'חולשה',
      'זרמים',
      'הקרנה',
      'emg',
      'ncv',
      'radiculopathy',
    ],
    checklist: ['לבקש בדיקה עצבית מלאה', 'לתעד הפרעות תחושה/חולשה לפי צד', 'לציין הקרנות כאב ודפוס יומי'],
  },
  pain: {
    label: 'מרפאת כאב',
    keywords: ['כאב כרוני', 'מרפאת כאב', 'כאב עצבי', 'trigger point', 'כאב', 'החמרה', 'pains'],
    checklist: ['לציין מדרג כאב ממוצע ושיא', 'לתעד טריגרים שמחמירים', 'לפרט אילו טיפולים עוזרים ולכמה זמן'],
  },
  rehab: {
    label: 'רפואת שיקום',
    keywords: ['שיקום', 'פיזיותרפיה', 'ריפוי בעיסוק', 'תפקוד', 'הליכה', 'עמידה', 'rehab'],
    checklist: ['לתאר ירידה תפקודית יומיומית', 'להדגיש פעולות שאינן אפשריות', 'לבקש המלצות לשיקום והמשך מעקב'],
  },
  vascular: {
    label: 'כלי דם',
    keywords: ['כלי דם', 'וסקולרי', 'עורק', 'וריד', 'זרימה', 'בצקת', 'vascular'],
    checklist: ['לדווח שינויי צבע/טמפרטורה', 'לתעד נפיחות, כבדות או נימול בגפה', 'לבקש הערכת זרימה והשלמת בדיקות'],
  },
  dermatology: {
    label: 'עור וצלקות',
    keywords: ['עור', 'צלקת', 'כוויה', 'קלואיד', 'פצע', 'dermatology'],
    checklist: ['לתאר כאב/רגישות בצלקת', 'לתעד השפעה תפקודית של הצלקת', 'לבקש תיאור עומק, היקף ומראה הצלקת'],
  },
  ent: {
    label: 'אא"ג',
    keywords: ['אא"ג', 'אוזן', 'אף', 'גרון', 'סינוס', 'שמיעה', 'ent'],
    checklist: ['לפרט בעיות שמיעה/סחרחורת/נשימה', 'לבקש ממצאים בדוקים עם מדדים', 'לתעד החמרה במאמץ/לילה'],
  },
  ophthalmology: {
    label: 'עיניים',
    keywords: ['עין', 'ראייה', 'שדה ראייה', 'אופתל', 'ophthalmology'],
    checklist: ['לתאר ירידה בראייה יומיומית', 'לציין קושי בקריאה/נהיגה/מסכים', 'לבקש תיעוד חדות ושדה ראייה'],
  },
  cardiology: {
    label: 'קרדיולוגיה',
    keywords: ['לב', 'קרדיולוג', 'דופק', 'כאבים בחזה', 'קוצר נשימה', 'cardio'],
    checklist: ['לתאר עומס שמחמיר תסמינים', 'לפרט אירועי כאב/דופק לא סדיר', 'לבקש סיכום בדיקות עדכניות'],
  },
  pulmonology: {
    label: 'ריאות',
    keywords: ['ריאות', 'נשימה', 'ריאתי', 'pulmonary', 'סטורציה', 'קוצר נשימה'],
    checklist: ['לתאר מגבלות נשימה לפי פעילות', 'לציין תדירות התקפים/החמרות', 'לבקש תיעוד תפקודי נשימתי עדכני'],
  },
  psychiatry: {
    label: 'נפש',
    keywords: ['נפש', 'חרדה', 'דיכאון', 'ptsd', 'טראומה', 'פסיכיאטר'],
    checklist: ['לתאר השפעה יומיומית ותפקודית', 'לפרט הפרעות שינה/ריכוז', 'לבקש סיכום אבחנה והמלצות טיפול'],
  },
  family: {
    label: 'רפואת משפחה',
    keywords: ['כללי', 'משפחה', 'מעקב'],
    checklist: ['לתת תמונת מצב מלאה לפי ציר זמן', 'להביא את רשימת המסמכים האחרונים', 'לבקש הפניות להמשך בירור ממוקד'],
  },
}
const DOCTOR_SPECIALTY_OPTIONS = [
  { value: 'auto', label: 'זיהוי אוטומטי לפי הדיווחים' },
  ...Object.entries(DOCTOR_SPECIALTY_CATALOG).map(([value, config]) => ({ value, label: config.label })),
]
const BODY_PART_GROUPS = [
  {
    title: 'ראש וצוואר (מאגר מלא)',
    parts: FULL_BODY_PARTS.slice(0, 12),
  },
  {
    title: 'גפה עליונה (מאגר מלא)',
    parts: FULL_BODY_PARTS.slice(12, 23),
  },
  {
    title: 'חזה, גב ובטן (מאגר מלא)',
    parts: FULL_BODY_PARTS.slice(23, 32),
  },
  {
    title: 'אגן וגפה תחתונה (מאגר מלא)',
    parts: FULL_BODY_PARTS.slice(32),
  },
  {
    title: 'פירוט לפי צד למפה',
    parts: [
      'כתף ימין',
      'כתף שמאל',
      'זרוע עליונה ימין',
      'זרוע עליונה שמאל',
      'מרפק ימין',
      'מרפק שמאל',
      'אמה ימין',
      'אמה שמאל',
      'שורש כף יד ימין',
      'שורש כף יד שמאל',
      'כף יד ימין',
      'כף יד שמאל',
      'אצבעות יד ימין',
      'אצבעות יד שמאל',
      'ירך ימין',
      'ירך שמאל',
      'ברך ימין',
      'ברך שמאל',
      'שוק ימין',
      'שוק שמאל',
      'קרסול ימין',
      'קרסול שמאל',
      'כף רגל ימין',
      'כף רגל שמאל',
      'אצבעות רגל ימין',
      'אצבעות רגל שמאל',
    ],
  },
]
const HOTSPOT_TO_DEFAULT_BODY_PART = {
  head: 'קרקפת',
  neck: 'צוואר אחורי',
  chest: 'חזה קדמי',
  abdomen: 'בטן תחתונה',
  pelvis: 'אגן ימין',
  'left-upper-arm': 'זרוע עליונה שמאל',
  'right-upper-arm': 'זרוע עליונה ימין',
  'left-forearm': 'אמה שמאל',
  'right-forearm': 'אמה ימין',
  'left-hand': 'כף יד שמאל',
  'right-hand': 'כף יד ימין',
  'left-thigh': 'ירך שמאל',
  'right-thigh': 'ירך ימין',
  'left-shin': 'שוק שמאל',
  'right-shin': 'שוק ימין',
  'left-foot': 'כף רגל שמאל',
  'right-foot': 'כף רגל ימין',
}

const HOTSPOT_TO_DEFAULT_BODY_PART_BACK = {
  head: 'קרקפת',
  neck: 'צוואר אחורי',
  chest: 'גב עליון',
  abdomen: 'גב אמצעי',
  pelvis: 'גב תחתון',
  'left-upper-arm': 'זרוע עליונה שמאל',
  'right-upper-arm': 'זרוע עליונה ימין',
  'left-forearm': 'אמה שמאל',
  'right-forearm': 'אמה ימין',
  'left-hand': 'כף יד שמאל',
  'right-hand': 'כף יד ימין',
  'left-thigh': 'ירך שמאל',
  'right-thigh': 'ירך ימין',
  'left-shin': 'שוק שמאל',
  'right-shin': 'שוק ימין',
  'left-foot': 'כף רגל שמאל',
  'right-foot': 'כף רגל ימין',
}

const HOTSPOT_LABELS_BACK = {
  head: 'ראש (אחורי)',
  neck: 'עורף',
  chest: 'גב עליון',
  abdomen: 'גב אמצעי',
  pelvis: 'גב תחתון',
  'left-upper-arm': 'זרוע שמאל (אחורי)',
  'right-upper-arm': 'זרוע ימין (אחורי)',
  'left-forearm': 'אמה שמאל (אחורי)',
  'right-forearm': 'אמה ימין (אחורי)',
  'left-hand': 'כף יד שמאל (אחורי)',
  'right-hand': 'כף יד ימין (אחורי)',
  'left-thigh': 'ירך שמאל (אחורי)',
  'right-thigh': 'ירך ימין (אחורי)',
  'left-shin': 'שוק שמאל (אחורי)',
  'right-shin': 'שוק ימין (אחורי)',
  'left-foot': 'כף רגל שמאל (אחורי)',
  'right-foot': 'כף רגל ימין (אחורי)',
}

const HOTSPOT_SUBAREAS = {
  head: ['ראש', 'קרקפת', 'מצח', 'עין', 'אוזן', 'אף', 'פה', 'לסת', 'שיניים', 'לשון'],
  neck: ['צוואר', 'גרון'],
  chest: ['חזה', 'צלעות', 'לב', 'ריאות'],
  abdomen: ['בטן'],
  pelvis: ['אגן', 'מפשעה', 'ישבן'],
  'left-upper-arm': ['כתף', 'זרוע עליונה', 'מרפק'],
  'right-upper-arm': ['כתף', 'זרוע עליונה', 'מרפק'],
  'left-forearm': ['אמה', 'שורש כף יד'],
  'right-forearm': ['אמה', 'שורש כף יד'],
  'left-hand': ['כף יד', 'אצבע 1 יד', 'אצבע 2 יד', 'אצבע 3 יד', 'אצבע 4 יד', 'אצבע 5 יד'],
  'right-hand': ['כף יד', 'אצבע 1 יד', 'אצבע 2 יד', 'אצבע 3 יד', 'אצבע 4 יד', 'אצבע 5 יד'],
  'left-thigh': ['ירך', 'ברך'],
  'right-thigh': ['ירך', 'ברך'],
  'left-shin': ['שוק', 'קרסול'],
  'right-shin': ['שוק', 'קרסול'],
  'left-foot': ['כף רגל', 'אצבע 1 רגל', 'אצבע 2 רגל', 'אצבע 3 רגל', 'אצבע 4 רגל', 'אצבע 5 רגל'],
  'right-foot': ['כף רגל', 'אצבע 1 רגל', 'אצבע 2 רגל', 'אצבע 3 רגל', 'אצבע 4 רגל', 'אצבע 5 רגל'],
}

const INJURY_PRIORITY_LABELS = {
  high: 'עדיפות גבוהה',
  medium: 'עדיפות בינונית',
}

const HEAD_PRESETS = [
  {
    id: 'head-concussion',
    label: 'זעזוע מוח / כאב ראש פוסט-טראומטי',
    priority: 'high',
    painType: 'כאב פועם',
    defaultSeverity: 8,
    accompanyingSymptoms: ['חולשה', 'נימול'],
    functionalImpacts: ['פגיעה בעבודה', 'פגיעה בשינה'],
    trigger: 'חשיפה לרעש, מאמץ או מסכים',
    relief: 'מנוחה במקום שקט ונטילת טיפול מותאם',
    note: 'מומלץ לתעד תדירות כאב ראש והחמרה לאורך היום.',
  },
  {
    id: 'head-jaw',
    label: 'כאב לסת / הפרעת מפרק לסת',
    priority: 'medium',
    painType: 'כאב לוחץ',
    defaultSeverity: 6,
    accompanyingSymptoms: ['נוקשות', 'קושי בטווח תנועה'],
    functionalImpacts: ['פגיעה בשינה'],
    trigger: 'לעיסה ממושכת או דיבור רצוף',
    relief: 'מנוחה, תרגילי לסת וחימום מקומי',
  },
  {
    id: 'head-neuro',
    label: 'תסמין עצבי באזור ראש-פנים',
    priority: 'high',
    painType: 'כאב עצבי (נוירופתי)',
    defaultSeverity: 7,
    accompanyingSymptoms: ['תחושת זרמים', 'תחושת שריפה'],
    functionalImpacts: ['פגיעה בעבודה', 'פגיעה בשינה'],
    trigger: 'חשיפה לקור או מגע מקומי',
    relief: 'הימנעות מטריגרים וטיפול מותאם',
  },
]

const NECK_PRESETS = [
  {
    id: 'neck-whiplash',
    label: 'צליפת שוט / מתיחת צוואר',
    priority: 'high',
    painType: 'כאב מקרין',
    defaultSeverity: 7,
    accompanyingSymptoms: ['נוקשות', 'קושי בטווח תנועה'],
    functionalImpacts: ['קושי בנהיגה', 'פגיעה בעבודה'],
    trigger: 'סיבוב מהיר של הצוואר, ישיבה ממושכת',
    relief: 'מנוחה, פיזיותרפיה וחימום עדין',
  },
  {
    id: 'neck-radicular',
    label: 'כאב צווארי עם הקרנה לכתף/יד',
    priority: 'high',
    painType: 'כאב עצבי (נוירופתי)',
    defaultSeverity: 8,
    accompanyingSymptoms: ['הקרנה לאזור אחר', 'ירידה בכוח', 'נימול'],
    functionalImpacts: ['קושי בהקלדה', 'קושי בנהיגה'],
    trigger: 'ישיבה ממושכת מול מחשב או נהיגה',
    relief: 'שינוי תנוחה, מנוחה וטיפול תרופתי מותאם',
  },
]

const CHEST_PRESETS = [
  {
    id: 'chest-rib',
    label: 'חבלה בצלעות / כאב בית חזה',
    priority: 'high',
    painType: 'כאב חד',
    defaultSeverity: 7,
    accompanyingSymptoms: ['נוקשות'],
    functionalImpacts: ['פגיעה בשינה', 'פגיעה בעבודה'],
    trigger: 'נשימה עמוקה, שיעול או הרמה',
    relief: 'מנוחה והימנעות ממאמץ',
  },
  {
    id: 'chest-shoulder-radiation',
    label: 'כאב שרירי קדמי עם הקרנה',
    priority: 'medium',
    painType: 'כאב שרירי',
    defaultSeverity: 6,
    accompanyingSymptoms: ['הקרנה לאזור אחר', 'קושי בטווח תנועה'],
    functionalImpacts: ['פגיעה בעבודה'],
    trigger: 'הרמה ופעילות פלג גוף עליון',
    relief: 'תרגילי שחרור ומנוחה',
  },
]

const ABDOMEN_PRESETS = [
  {
    id: 'abdomen-wall-pain',
    label: 'כאב דופן בטן / צלקת רגישה',
    priority: 'medium',
    painType: 'כאב שורף',
    defaultSeverity: 6,
    accompanyingSymptoms: ['תחושת שריפה', 'נימול'],
    functionalImpacts: ['פגיעה בעבודה', 'פגיעה בשינה'],
    trigger: 'מאמץ בטני, כיפוף ממושך',
    relief: 'מנוחה ותמיכה מקומית',
  },
  {
    id: 'abdomen-neuro-radiation',
    label: 'כאב מוקרן בגב-בטן',
    priority: 'high',
    painType: 'כאב מקרין',
    defaultSeverity: 7,
    accompanyingSymptoms: ['הקרנה לאזור אחר', 'תחושת זרמים'],
    functionalImpacts: ['פגיעה בעבודה'],
    trigger: 'עמידה/ישיבה ממושכת',
    relief: 'שינוי תנוחה ומנוחה',
  },
]

const PELVIS_PRESETS = [
  {
    id: 'pelvis-sacroiliac',
    label: 'כאב אגן / מפרקי SI',
    priority: 'high',
    painType: 'כאב מפרקי',
    defaultSeverity: 8,
    accompanyingSymptoms: ['חוסר יציבות', 'קושי בטווח תנועה'],
    functionalImpacts: ['קושי בנהיגה', 'פגיעה בשינה', 'פגיעה בעבודה'],
    trigger: 'מעבר מישיבה לעמידה והליכה ממושכת',
    relief: 'מנוחה, חגורת תמיכה ופיזיותרפיה',
  },
  {
    id: 'pelvis-hip-radiation',
    label: 'כאב אגן עם הקרנה לרגל',
    priority: 'high',
    painType: 'כאב מקרין',
    defaultSeverity: 7,
    accompanyingSymptoms: ['הקרנה לאזור אחר', 'ירידה בכוח'],
    functionalImpacts: ['קושי בנהיגה', 'פגיעה בעבודה'],
    trigger: 'הליכה, עלייה במדרגות',
    relief: 'מנוחה וטיפול מותאם',
  },
]

const UPPER_ARM_PRESETS = [
  {
    id: 'upper-rotator-cuff',
    label: 'פגיעה בכתף / קרע בגידי מסובבי כתף',
    priority: 'high',
    painType: 'כאב חד',
    defaultSeverity: 8,
    accompanyingSymptoms: ['ירידה בכוח', 'קושי בטווח תנועה'],
    functionalImpacts: ['פגיעה בעבודה', 'קושי בלבוש עצמי'],
    trigger: 'הרמת יד מעל גובה כתף',
    relief: 'מנוחה, פיזיותרפיה וטיפול ייעודי',
  },
  {
    id: 'upper-shoulder-instability',
    label: 'חוסר יציבות כתף',
    priority: 'high',
    painType: 'כאב מפרקי',
    defaultSeverity: 7,
    accompanyingSymptoms: ['חוסר יציבות', 'קושי בטווח תנועה'],
    functionalImpacts: ['קושי בלבוש עצמי', 'פגיעה בעבודה'],
    trigger: 'תנועות חדות, נשיאת משקל',
    relief: 'הגבלת עומס ותרגול יציבות',
  },
]

const FOREARM_PRESETS = [
  {
    id: 'forearm-tendon',
    label: 'דלקת גידים באמה/מרפק',
    priority: 'medium',
    painType: 'כאב דוקר',
    defaultSeverity: 6,
    accompanyingSymptoms: ['נוקשות', 'קושי בטווח תנועה'],
    functionalImpacts: ['קושי בהקלדה', 'פגיעה בעבודה'],
    trigger: 'אחיזה, הקלדה או נשיאת משקל',
    relief: 'מנוחה וקירור מקומי',
  },
  {
    id: 'forearm-nerve',
    label: 'לחץ עצבי באמה',
    priority: 'high',
    painType: 'כאב עצבי (נוירופתי)',
    defaultSeverity: 7,
    accompanyingSymptoms: ['נימול', 'תחושת זרמים', 'ירידה בכוח'],
    functionalImpacts: ['קושי בהקלדה', 'פגיעה בעבודה'],
    trigger: 'כיפוף ממושך של המרפק/שורש כף יד',
    relief: 'הפסקות עומס וקיבוע זמני',
  },
]

const HAND_PRESETS = [
  {
    id: 'hand-carpal',
    label: 'תסמונת התעלה הקרפלית',
    priority: 'high',
    painType: 'כאב עצבי (נוירופתי)',
    defaultSeverity: 7,
    accompanyingSymptoms: ['נימול', 'תחושת שריפה', 'ירידה בכוח'],
    functionalImpacts: ['קושי בהקלדה', 'פגיעה בעבודה'],
    trigger: 'אחיזה ממושכת, שימוש במחשב',
    relief: 'סד לילה, מנוחה וטיפול מותאם',
  },
  {
    id: 'hand-grip',
    label: 'חולשת אחיזה וכאב שורש כף יד',
    priority: 'high',
    painType: 'כאב מפרקי',
    defaultSeverity: 6,
    accompanyingSymptoms: ['ירידה בכוח', 'קושי בטווח תנועה'],
    functionalImpacts: ['קושי בלבוש עצמי', 'קושי בהקלדה', 'פגיעה בעבודה'],
    trigger: 'הרמה ואחיזה של חפצים',
    relief: 'הפחתת עומס ותרגילי חיזוק מותאמים',
  },
]

const THIGH_PRESETS = [
  {
    id: 'thigh-muscle',
    label: 'פגיעת שריר ירך / מתיחה',
    priority: 'medium',
    painType: 'כאב שרירי',
    defaultSeverity: 6,
    accompanyingSymptoms: ['נוקשות', 'קושי בטווח תנועה'],
    functionalImpacts: ['פגיעה בעבודה', 'פגיעה בשינה'],
    trigger: 'הליכה מהירה, עלייה במדרגות',
    relief: 'מנוחה, קירור ופיזיותרפיה',
  },
  {
    id: 'thigh-knee-instability',
    label: 'כאב ברך עם חוסר יציבות',
    priority: 'high',
    painType: 'כאב מפרקי',
    defaultSeverity: 8,
    accompanyingSymptoms: ['חוסר יציבות', 'נפיחות'],
    functionalImpacts: ['קושי בנהיגה', 'פגיעה בעבודה'],
    trigger: 'עמידה ממושכת, מדרגות',
    relief: 'הפחתת עומס ותמיכה אורתופדית',
  },
]

const SHIN_PRESETS = [
  {
    id: 'shin-ankle',
    label: 'כאב שוק/קרסול כרוני',
    priority: 'high',
    painType: 'כאב כרוני',
    defaultSeverity: 7,
    accompanyingSymptoms: ['נפיחות', 'קושי בטווח תנועה'],
    functionalImpacts: ['פגיעה בעבודה', 'פגיעה בשינה'],
    trigger: 'הליכה ממושכת ועמידה',
    relief: 'מנוחה והרמת רגל',
  },
  {
    id: 'shin-neuro',
    label: 'הקרנה עצבית לשוק',
    priority: 'high',
    painType: 'כאב מקרין',
    defaultSeverity: 7,
    accompanyingSymptoms: ['תחושת זרמים', 'נימול', 'ירידה בכוח'],
    functionalImpacts: ['קושי בנהיגה', 'פגיעה בעבודה'],
    trigger: 'ישיבה ממושכת או מאמץ',
    relief: 'שינוי תנוחה ומנוחה',
  },
]

const FOOT_PRESETS = [
  {
    id: 'foot-ankle-instability',
    label: 'נקע קרסול חוזר / חוסר יציבות',
    priority: 'high',
    painType: 'כאב מפרקי',
    defaultSeverity: 7,
    accompanyingSymptoms: ['חוסר יציבות', 'נפיחות'],
    functionalImpacts: ['פגיעה בעבודה', 'פגיעה בשינה'],
    trigger: 'הליכה על משטח לא אחיד',
    relief: 'סד/תמיכה ומנוחה',
  },
  {
    id: 'foot-plantar',
    label: 'כאבים בכף רגל (עומס כרוני)',
    priority: 'medium',
    painType: 'כאב דוקר',
    defaultSeverity: 6,
    accompanyingSymptoms: ['נוקשות'],
    functionalImpacts: ['פגיעה בעבודה'],
    trigger: 'עמידה ממושכת בבוקר/בערב',
    relief: 'הנעלה תומכת ומתיחות',
  },
]

const HOTSPOT_INJURY_PRESETS = {
  head: HEAD_PRESETS,
  neck: NECK_PRESETS,
  chest: CHEST_PRESETS,
  abdomen: ABDOMEN_PRESETS,
  pelvis: PELVIS_PRESETS,
  'left-upper-arm': UPPER_ARM_PRESETS,
  'right-upper-arm': UPPER_ARM_PRESETS,
  'left-forearm': FOREARM_PRESETS,
  'right-forearm': FOREARM_PRESETS,
  'left-hand': HAND_PRESETS,
  'right-hand': HAND_PRESETS,
  'left-thigh': THIGH_PRESETS,
  'right-thigh': THIGH_PRESETS,
  'left-shin': SHIN_PRESETS,
  'right-shin': SHIN_PRESETS,
  'left-foot': FOOT_PRESETS,
  'right-foot': FOOT_PRESETS,
}

function getHotspotIdForDetailedBodyPart(bodyPart) {
  const part = String(bodyPart || '')
  if (!part) return ''
  if (/(קרקפת|מצח|רקה|עין|אוזן|לסת)/.test(part)) return 'head'
  if (/צוואר/.test(part)) return 'neck'
  if (/(כתף|זרוע|מרפק)/.test(part)) return /שמאל/.test(part) ? 'left-upper-arm' : 'right-upper-arm'
  if (/(אמה|שורש כף יד)/.test(part)) return /שמאל/.test(part) ? 'left-forearm' : 'right-forearm'
  if (/(כף יד|אגודל|אצבעות יד)/.test(part)) return /שמאל/.test(part) ? 'left-hand' : 'right-hand'
  if (/(חזה|צלעות)/.test(part)) return 'chest'
  if (/(גב עליון|עמוד שדרה צווארי)/.test(part)) return 'chest'
  if (/(גב אמצעי|עמוד שדרה גבי)/.test(part)) return 'abdomen'
  if (/(גב תחתון|עמוד שדרה מותני)/.test(part)) return 'pelvis'
  if (/בטן/.test(part)) return 'abdomen'
  if (/אגן/.test(part)) return 'pelvis'
  if (/(ירך|ברך)/.test(part)) return /שמאל/.test(part) ? 'left-thigh' : 'right-thigh'
  if (/(שוק|קרסול)/.test(part)) return /שמאל/.test(part) ? 'left-shin' : 'right-shin'
  if (/(כף רגל|אצבעות רגל)/.test(part)) return /שמאל/.test(part) ? 'left-foot' : 'right-foot'
  return ''
}

function hotspotLabelByView(spot, view = 'front') {
  if (!spot) return ''
  if (view === 'back') return HOTSPOT_LABELS_BACK[spot.id] || spot.name
  return spot.name
}

function defaultBodyPartByHotspotAndView(spotId, view = 'front') {
  if (view === 'back') {
    return HOTSPOT_TO_DEFAULT_BODY_PART_BACK[spotId] || HOTSPOT_TO_DEFAULT_BODY_PART[spotId] || ''
  }
  return HOTSPOT_TO_DEFAULT_BODY_PART[spotId] || ''
}

function hotspotsForView(view = 'front', isSplit = false) {
  if (!isSplit) return HOTSPOTS
  const coordsById = view === 'back' ? SPLIT_HOTSPOT_COORDS.back : SPLIT_HOTSPOT_COORDS.front
  return HOTSPOTS.map((spot) => {
    const override = coordsById[spot.id]
    if (!override) return spot
    return { ...spot, ...override }
  })
}

function toArray(value) {
  return Array.isArray(value) ? value : []
}

function uniqueStringList(items = []) {
  return Array.from(new Set(items.filter(Boolean).map((item) => String(item).trim()).filter(Boolean)))
}

function normalizeInjuryPreset(preset) {
  if (!preset) return null
  if (typeof preset === 'string') {
    const label = String(preset).trim()
    if (!label) return null
    return {
      id: label,
      label,
      painType: label.includes('כאב') ? label : '',
    }
  }
  if (typeof preset === 'object') {
    const label = String(preset.label || preset.name || '').trim()
    if (!label) return null
    return {
      ...preset,
      id: preset.id || label,
      label,
    }
  }
  return null
}

function uniqueInjuryPresets(items = []) {
  const seen = new Set()
  const normalized = []
  items.forEach((item) => {
    const preset = normalizeInjuryPreset(item)
    if (!preset) return
    const key = preset.label
    if (seen.has(key)) return
    seen.add(key)
    normalized.push(preset)
  })
  return normalized
}

function defaultSideForHotspot(spotId = '') {
  if (String(spotId).includes('left')) return 'שמאל'
  if (String(spotId).includes('right')) return 'ימין'
  return 'קו אמצע'
}

function inferInjuryDomainsForBodyPart(bodyPart = '') {
  const part = String(bodyPart || '')
  return {
    neural: /(ראש|קרקפת|מצח|עין|אוזן|אף|פה|לסת|שיניים|לשון|צוואר|גרון|גב|עמוד שדרה|כתף|זרוע|מרפק|אמה|כף יד|אצבע|ירך|ברך|שוק|קרסול|כף רגל)/.test(part),
    ortho: /(כתף|זרוע|מרפק|אמה|שורש|כף יד|אצבע|חזה|צלעות|גב|עמוד שדרה|אגן|מפשעה|ישבן|ירך|ברך|שוק|קרסול|כף רגל|לסת|צוואר)/.test(part),
    muscle: /(כתף|זרוע|מרפק|אמה|גב|עמוד שדרה|אגן|ישבן|ירך|ברך|שוק|קרסול|כף רגל|צוואר|חזה)/.test(part),
    vascular: /(זרוע|אמה|כף יד|אצבע|ירך|ברך|שוק|קרסול|כף רגל)/.test(part),
    skin: /(קרקפת|מצח|יד|רגל|שוק|ירך|כף|אצבע|צוואר|גב|חזה|בטן|אגן|ישבן|לסת)/.test(part),
  }
}

function possibleInjuriesForBodyPart(bodyPart = '', presets = []) {
  if (!bodyPart) return []
  const domains = inferInjuryDomainsForBodyPart(bodyPart)
  const collected = [
    ...presets,
  ]
  if (domains.neural) collected.push(...NEURO_INJURY_OPTIONS)
  if (domains.ortho) collected.push(...ORTHOPEDIC_INJURY_OPTIONS)
  if (domains.muscle) collected.push(...MUSCLE_TENDON_INJURY_OPTIONS)
  if (domains.vascular) collected.push(...VASCULAR_INJURY_OPTIONS)
  if (domains.skin) collected.push(...SKIN_SCAR_INJURY_OPTIONS)
  collected.push(...GENERAL_INJURY_OPTIONS, ...FUNCTIONAL_INJURY_OPTIONS)
  return uniqueInjuryPresets(collected)
}

function mapSupabaseUser(user) {
  if (!user) return null
  const metadata = user.user_metadata || {}
  return {
    id: user.id,
    email: user.email || '',
    name: metadata.full_name || metadata.name || metadata.given_name || 'משתמש',
    picture: metadata.avatar_url || metadata.picture || '',
    emailVerified: Boolean(user.email_confirmed_at),
  }
}

function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 250)
}

function downloadHtmlFile(filename, html) {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 250)
}

function openPrintWindow(html) {
  if (typeof window === 'undefined') return false
  const printWindow = window.open('', '_blank')
  if (!printWindow) return false
  printWindow.document.open()
  printWindow.document.write(html)
  printWindow.document.close()
  window.setTimeout(() => {
    try {
      printWindow.focus()
      printWindow.print()
    } catch {
      // noop
    }
  }, 220)
  return true
}

function toTimestamp(value) {
  const timestamp = Date.parse(String(value || ''))
  return Number.isFinite(timestamp) ? timestamp : null
}

function bodyJournalEntryTimestamp(entry) {
  return toTimestamp(entry?.occurredAt || entry?.updatedAt || entry?.createdAt || '')
}

function documentTimestamp(doc) {
  return toTimestamp(doc?.documentDate || doc?.updatedAt || doc?.createdAt || '')
}

function splitMultiValueText(value) {
  return String(value || '')
    .split(/[,|;/]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function incrementCounter(counter, value) {
  const label = String(value || '').trim()
  if (!label) return
  counter[label] = (counter[label] || 0) + 1
}

function topItemsFromCounter(counter, limit = 5) {
  return Object.entries(counter)
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1]
      return String(a[0]).localeCompare(String(b[0]), 'he')
    })
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }))
}

function countKeywordHits(text, keywords = []) {
  const normalized = String(text || '').toLowerCase()
  if (!normalized) return 0
  return keywords.reduce((acc, keyword) => (normalized.includes(String(keyword || '').toLowerCase()) ? acc + 1 : acc), 0)
}

function bodyJournalEntrySearchText(entry) {
  return [
    entry?.bodyPart,
    entry?.symptomType,
    entry?.trigger,
    entry?.note,
    entry?.reliefFactors,
    entry?.duration,
    entry?.affectsFunction,
    ...(Array.isArray(entry?.painQualities) ? entry.painQualities : []),
    ...(Array.isArray(entry?.frequency) ? entry.frequency : []),
    ...(Array.isArray(entry?.functionalLimits) ? entry.functionalLimits : []),
    ...(Array.isArray(entry?.neuroSymptoms) ? entry.neuroSymptoms : []),
    ...(Array.isArray(entry?.vascularSymptoms) ? entry.vascularSymptoms : []),
  ]
    .filter(Boolean)
    .join(' ')
}

function documentSearchText(doc) {
  return [
    doc?.title,
    doc?.category,
    doc?.specialty,
    doc?.summaryText,
    doc?.findings,
    ...(Array.isArray(doc?.tags) ? doc.tags : []),
  ]
    .filter(Boolean)
    .join(' ')
}

function normalizeDoctorSpecialtyChoice(value) {
  const normalized = String(value || '').trim()
  if (normalized === 'auto') return 'auto'
  if (DOCTOR_SPECIALTY_CATALOG[normalized]) return normalized
  return 'auto'
}

function doctorSpecialtyById(id) {
  return DOCTOR_SPECIALTY_CATALOG[id] || DOCTOR_SPECIALTY_CATALOG.family
}

function inferDoctorSpecialtyFromData(entries = [], documents = []) {
  const specialtyIds = Object.keys(DOCTOR_SPECIALTY_CATALOG).filter((id) => id !== 'family')
  const scores = specialtyIds.reduce((acc, id) => ({ ...acc, [id]: 0 }), {})

  entries.forEach((entry) => {
    const text = bodyJournalEntrySearchText(entry)
    specialtyIds.forEach((id) => {
      scores[id] += countKeywordHits(text, doctorSpecialtyById(id).keywords) * 2
    })
  })

  documents.forEach((doc) => {
    const text = documentSearchText(doc)
    specialtyIds.forEach((id) => {
      scores[id] += countKeywordHits(text, doctorSpecialtyById(id).keywords) * 3
    })
  })

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1])
  const top = ranked[0] || ['family', 0]
  const second = ranked[1] || ['family', 0]
  const topScore = Number(top[1]) || 0
  const secondScore = Number(second[1]) || 0
  if (topScore <= 0) {
    return { id: 'family', label: doctorSpecialtyById('family').label, confidenceLabel: 'בסיסי', score: 0 }
  }
  const confidenceLabel = topScore >= 12 && topScore - secondScore >= 4 ? 'גבוהה' : topScore >= 6 ? 'בינונית' : 'בסיסית'
  return {
    id: top[0],
    label: doctorSpecialtyById(top[0]).label,
    confidenceLabel,
    score: topScore,
  }
}

function entryMatchesDoctorSpecialty(entry, specialtyId) {
  if (!specialtyId || specialtyId === 'family') return true
  const specialty = doctorSpecialtyById(specialtyId)
  return countKeywordHits(bodyJournalEntrySearchText(entry), specialty.keywords) > 0
}

function documentMatchesDoctorSpecialty(doc, specialtyId) {
  if (!specialtyId || specialtyId === 'family') return true
  const specialty = doctorSpecialtyById(specialtyId)
  return countKeywordHits(documentSearchText(doc), specialty.keywords) > 0
}

function severityTrendFromEntries(entries = []) {
  const points = entries
    .map((entry) => ({
      ts: bodyJournalEntryTimestamp(entry),
      severity: Number(entry?.severity) || 0,
    }))
    .filter((item) => item.ts !== null && item.severity > 0)
    .sort((a, b) => a.ts - b.ts)
  if (points.length < 4) return { label: 'אין מספיק נתונים למגמה', delta: 0 }
  const middle = Math.floor(points.length / 2)
  const firstHalf = points.slice(0, middle)
  const secondHalf = points.slice(middle)
  const firstAvg = firstHalf.reduce((acc, item) => acc + item.severity, 0) / Math.max(1, firstHalf.length)
  const secondAvg = secondHalf.reduce((acc, item) => acc + item.severity, 0) / Math.max(1, secondHalf.length)
  const delta = Number((secondAvg - firstAvg).toFixed(1))
  if (delta >= 1) return { label: `מגמת החמרה (+${delta})`, delta }
  if (delta <= -1) return { label: `מגמת שיפור (${delta})`, delta }
  return { label: 'מגמה יציבה', delta }
}

function snippet(value, max = 110) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (raw.length <= max) return raw
  return `${raw.slice(0, max - 1).trim()}…`
}

function collectDoctorMilestones(entries = [], documents = []) {
  const KEYWORDS = ['ניתוח', 'אשפוז', 'שיקום', 'שיקום יום', 'mri', 'ct', 'emg', 'ncv', 'פיזיותרפיה', 'ועדה']
  const result = []

  entries.forEach((entry) => {
    const text = bodyJournalEntrySearchText(entry)
    if (!KEYWORDS.some((keyword) => text.toLowerCase().includes(keyword))) return
    result.push({
      date: entry?.occurredAt || entry?.updatedAt || '',
      source: 'יומן',
      text: snippet(entry?.note || `${entry?.bodyPart || 'אזור לא צוין'} · ${entry?.symptomType || 'סימפטום'}`),
    })
  })

  documents.forEach((doc) => {
    const text = documentSearchText(doc)
    if (!KEYWORDS.some((keyword) => text.toLowerCase().includes(keyword))) return
    result.push({
      date: doc?.documentDate || doc?.updatedAt || '',
      source: 'מסמך',
      text: snippet(doc?.title || doc?.summaryText || doc?.findings || 'מסמך רפואי'),
    })
  })

  const seen = new Set()
  return result
    .sort((a, b) => (toTimestamp(b.date) || 0) - (toTimestamp(a.date) || 0))
    .filter((item) => {
      const key = `${item.source}:${item.text}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 8)
}

function doctorReportPeriodLabel(days) {
  const match = DOCTOR_REPORT_PERIOD_OPTIONS.find((option) => option.days === Number(days))
  if (match) return match.label
  return `${Number(days) || 30} ימים`
}

function buildDoctorVisitReport({
  entries = [],
  documents = [],
  profile = null,
  userName = '',
  claimTrack = 'not_started',
  periodDays = 30,
  specialtyChoice = 'auto',
}) {
  const boundedDays = Math.max(7, Math.min(365, Number(periodDays) || 30))
  const now = Date.now()
  const cutoff = now - boundedDays * 24 * 60 * 60 * 1000
  const sortedEntries = [...entries].sort(
    (a, b) => (bodyJournalEntryTimestamp(b) || 0) - (bodyJournalEntryTimestamp(a) || 0),
  )
  const rangedEntries = sortedEntries.filter((entry) => {
    const ts = bodyJournalEntryTimestamp(entry)
    return ts !== null && ts >= cutoff
  })
  const scopedEntries = rangedEntries.length > 0 ? rangedEntries : sortedEntries.slice(0, 80)
  const sortedDocs = [...documents].sort((a, b) => (documentTimestamp(b) || 0) - (documentTimestamp(a) || 0))
  const rangedDocs = sortedDocs.filter((doc) => {
    const ts = documentTimestamp(doc)
    return ts !== null && ts >= cutoff
  })
  const scopedDocs = rangedDocs.length > 0 ? rangedDocs : sortedDocs.slice(0, 20)

  const inferredSpecialty = inferDoctorSpecialtyFromData(scopedEntries, scopedDocs)
  const normalizedChoice = normalizeDoctorSpecialtyChoice(specialtyChoice)
  const selectedSpecialtyId = normalizedChoice === 'auto' ? inferredSpecialty.id : normalizedChoice
  const selectedSpecialty = doctorSpecialtyById(selectedSpecialtyId)

  const matchingEntries = scopedEntries.filter((entry) => entryMatchesDoctorSpecialty(entry, selectedSpecialtyId))
  const reportEntries = matchingEntries.length > 0 ? matchingEntries : scopedEntries
  const matchingDocs = scopedDocs.filter((doc) => documentMatchesDoctorSpecialty(doc, selectedSpecialtyId))
  const reportDocs = matchingDocs.length > 0 ? matchingDocs : scopedDocs

  const severityValues = reportEntries.map((entry) => Number(entry?.severity) || 0).filter((value) => value > 0)
  const avgSeverity = severityValues.length > 0 ? (severityValues.reduce((acc, value) => acc + value, 0) / severityValues.length).toFixed(1) : '0.0'
  const maxSeverity = severityValues.length > 0 ? Math.max(...severityValues) : 0
  const trend = severityTrendFromEntries(reportEntries)

  const bodyPartCounter = {}
  const symptomCounter = {}
  const triggerCounter = {}
  const functionalCounter = {}
  const qualityCounter = {}

  reportEntries.forEach((entry) => {
    incrementCounter(bodyPartCounter, entry?.bodyPart || 'כללי')
    incrementCounter(symptomCounter, entry?.symptomType || 'כאב')
    splitMultiValueText(entry?.trigger).forEach((item) => incrementCounter(triggerCounter, item))
    ;[...(Array.isArray(entry?.functionalLimits) ? entry.functionalLimits : []), ...splitMultiValueText(entry?.affectsFunction)].forEach(
      (item) => incrementCounter(functionalCounter, item),
    )
    ;(Array.isArray(entry?.painQualities) ? entry.painQualities : []).forEach((item) => incrementCounter(qualityCounter, item))
  })

  const topBodyParts = topItemsFromCounter(bodyPartCounter, 4)
  const topSymptoms = topItemsFromCounter(symptomCounter, 4)
  const topTriggers = topItemsFromCounter(triggerCounter, 4)
  const topFunctional = topItemsFromCounter(functionalCounter, 4)
  const topQualities = topItemsFromCounter(qualityCounter, 4)
  const milestones = collectDoctorMilestones(reportEntries, reportDocs)

  const dates = reportEntries
    .map((entry) => bodyJournalEntryTimestamp(entry))
    .filter((value) => value !== null)
    .sort((a, b) => a - b)
  const dateRangeLabel =
    dates.length > 0
      ? `${new Date(dates[0]).toLocaleDateString('he-IL')} - ${new Date(dates[dates.length - 1]).toLocaleDateString('he-IL')}`
      : doctorReportPeriodLabel(boundedDays)

  const focusBullets = [
    `בטווח ${doctorReportPeriodLabel(boundedDays)} נרשמו ${reportEntries.length} דיווחים רלוונטיים לרופא ${selectedSpecialty.label}.`,
    `עוצמת כאב ממוצעת: ${avgSeverity}/10 (שיא: ${maxSeverity}/10) · ${trend.label}.`,
    topBodyParts.length > 0 ? `האיברים המרכזיים: ${topBodyParts.map((item) => `${item.label} (${item.count})`).join(', ')}.` : '',
    topTriggers.length > 0 ? `החמרה בעיקר ב: ${topTriggers.map((item) => item.label).join(', ')}.` : '',
    topFunctional.length > 0 ? `פגיעה תפקודית מובילה: ${topFunctional.map((item) => item.label).join(', ')}.` : '',
    ...selectedSpecialty.checklist.slice(0, 3),
  ].filter(Boolean)

  const timelineItemsHtml =
    reportEntries.length > 0
      ? reportEntries
          .slice(0, 16)
          .map(
            (entry, index) =>
              `<li><strong>${index + 1}. ${escapeHtml(entry.bodyPart || 'כללי')}</strong><span>${escapeHtml(entry.symptomType || 'כאב')} · ${escapeHtml(entry.severity || 0)}/10</span><small>${escapeHtml(formatDateDisplay(entry.occurredAt || entry.updatedAt, '-'))}</small></li>`,
          )
          .join('')
      : '<li>אין דיווחים בטווח שנבחר.</li>'

  const docsItemsHtml =
    reportDocs.length > 0
      ? reportDocs
          .slice(0, 8)
          .map(
            (doc, index) =>
              `<li>${index + 1}. ${escapeHtml(doc.title || 'מסמך רפואי')} · ${escapeHtml(doc.specialty || doc.category || 'כללי')} · ${escapeHtml(formatDateDisplay(doc.documentDate || doc.updatedAt, '-'))}</li>`,
          )
          .join('')
      : '<li>אין מסמכים רלוונטיים בטווח שנבחר.</li>'

  const milestonesHtml =
    milestones.length > 0
      ? milestones
          .map(
            (item, index) =>
              `<li>${index + 1}. ${escapeHtml(formatDateDisplay(item.date, '-'))} · ${escapeHtml(item.source)} · ${escapeHtml(item.text)}</li>`,
          )
          .join('')
      : '<li>לא זוהו ניתוחים/אשפוזים/אירועים קליניים בולטים בטווח זה.</li>'

  const listFromItems = (items) => (items.length > 0 ? items.map((item) => `<li>${escapeHtml(item.label)} (${escapeHtml(item.count)})</li>`).join('') : '<li>אין נתונים מספיקים</li>')
  const focusBulletsHtml = focusBullets.map((item) => `<li>${escapeHtml(item)}</li>`).join('')
  const claimantName = profile?.claimantName || userName || 'מטופל/ת'
  const fileDate = new Date().toISOString().slice(0, 10)
  const fileName = `doctor-visit-report-${selectedSpecialtyId}-${boundedDays}d-${fileDate}.html`

  const html = `<!doctype html>
<html lang="he" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>פלט לרופא לפני ביקור</title>
  <style>
    body { margin: 0; font-family: Assistant, "Noto Sans Hebrew", Arial, sans-serif; color: #0f172a; background: #edf2f8; }
    .report { width: min(980px, calc(100% - 40px)); margin: 20px auto; display: grid; gap: 14px; }
    .card { border-radius: 14px; border: 1px solid #d7e0ec; background: #fff; padding: 16px; }
    .hero { background: linear-gradient(125deg, #0f2f5b 0%, #174b8e 55%, #0b7a74 100%); color: #fff; border: none; }
    h1 { margin: 0 0 4px; font-size: 28px; }
    h2 { margin: 0 0 8px; font-size: 19px; color: #0f2f5b; }
    p { margin: 0; line-height: 1.6; }
    ul { margin: 8px 0 0; padding-right: 18px; display: grid; gap: 6px; }
    .meta { margin-top: 10px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .meta div { border: 1px solid rgba(255,255,255,0.24); border-radius: 10px; padding: 8px 10px; background: rgba(255,255,255,0.08); }
    .meta span { display: block; opacity: 0.82; font-size: 12px; }
    .meta strong { font-size: 14px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
    .kpi { border: 1px solid #d7e0ec; border-radius: 12px; background: #f8fbff; padding: 10px; }
    .kpi span { display: block; color: #475569; font-size: 12px; }
    .kpi strong { font-size: 20px; color: #0f2f5b; }
    .split { display: grid; grid-template-columns: 1.1fr 0.9fr; gap: 10px; }
    .timeline { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
    .timeline li { border: 1px solid #d7e0ec; border-radius: 10px; padding: 8px; display: grid; gap: 2px; background: #fff; }
    .timeline li span, .timeline li small { color: #475569; }
    .tags-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .tags-grid article { border: 1px solid #d7e0ec; border-radius: 10px; background: #f8fbff; padding: 10px; }
    .tags-grid h3 { margin: 0 0 6px; font-size: 15px; color: #0f2f5b; }
    .footnote { color: #475569; font-size: 12px; }
    @media print {
      body { background: #fff; }
      .report { width: 100%; margin: 0; gap: 10px; }
      .card { break-inside: avoid; box-shadow: none; }
    }
    @media (max-width: 880px) {
      .meta, .kpi-grid, .split, .tags-grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <main class="report">
    <section class="card hero">
      <h1>פלט לפני ביקור רופא</h1>
      <p>הופק אוטומטית מתוך דיווחי המעקב כדי להגיע לפגישה מסודרת ומדויקת.</p>
      <div class="meta">
        <div><span>שם מטופל/ת</span><strong>${escapeHtml(claimantName)}</strong></div>
        <div><span>תאריך הפקה</span><strong>${escapeHtml(new Date().toLocaleString('he-IL'))}</strong></div>
        <div><span>מסלול</span><strong>${escapeHtml(claimTrackLabel(claimTrack))}</strong></div>
        <div><span>סוג רופא</span><strong>${escapeHtml(selectedSpecialty.label)}</strong></div>
        <div><span>תקופת מעקב</span><strong>${escapeHtml(doctorReportPeriodLabel(boundedDays))}</strong></div>
        <div><span>טווח תאריכים בדוח</span><strong>${escapeHtml(dateRangeLabel)}</strong></div>
      </div>
    </section>

    <section class="card">
      <h2>תמונת מצב מהירה</h2>
      <div class="kpi-grid">
        <article class="kpi"><span>דיווחים רלוונטיים</span><strong>${escapeHtml(reportEntries.length)}</strong></article>
        <article class="kpi"><span>כאב ממוצע</span><strong>${escapeHtml(avgSeverity)}/10</strong></article>
        <article class="kpi"><span>שיא כאב</span><strong>${escapeHtml(maxSeverity)}/10</strong></article>
        <article class="kpi"><span>מגמה</span><strong>${escapeHtml(trend.label)}</strong></article>
      </div>
    </section>

    <section class="card split">
      <article>
        <h2>מה חשוב להגיד לרופא</h2>
        <ul>${focusBulletsHtml}</ul>
      </article>
      <article>
        <h2>ניתוחים/אשפוזים ואירועים קליניים</h2>
        <ul>${milestonesHtml}</ul>
      </article>
    </section>

    <section class="card tags-grid">
      <article>
        <h3>איברים בולטים</h3>
        <ul>${listFromItems(topBodyParts)}</ul>
      </article>
      <article>
        <h3>סימפטומים שכיחים</h3>
        <ul>${listFromItems(topSymptoms)}</ul>
      </article>
      <article>
        <h3>טריגרים להחמרה</h3>
        <ul>${listFromItems(topTriggers)}</ul>
      </article>
      <article>
        <h3>מגבלות תפקודיות</h3>
        <ul>${listFromItems(topFunctional)}</ul>
      </article>
      <article>
        <h3>אופי כאב מדווח</h3>
        <ul>${listFromItems(topQualities)}</ul>
      </article>
      <article>
        <h3>מסמכים תומכים אחרונים</h3>
        <ul>${docsItemsHtml}</ul>
      </article>
    </section>

    <section class="card">
      <h2>ציר זמן תמציתי</h2>
      <ul class="timeline">${timelineItemsHtml}</ul>
    </section>

    <section class="card">
      <p class="footnote">המסמך מבוסס על תיעוד משתמש והצלבה אוטומטית, ואינו תחליף לייעוץ רפואי מקצועי.</p>
    </section>
  </main>
</body>
</html>`

  return {
    fileName,
    html,
    inferredSpecialty,
    selectedSpecialty: { id: selectedSpecialtyId, label: selectedSpecialty.label },
    summary: {
      periodLabel: doctorReportPeriodLabel(boundedDays),
      entryCount: reportEntries.length,
      avgSeverity,
      maxSeverity,
      trendLabel: trend.label,
      topBodyParts,
      topSymptoms,
      topTriggers,
      topFunctional,
      focusBullets,
    },
  }
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isTransientApiError(error) {
  const raw = error instanceof Error ? error.message : String(error || '')
  if (!raw) return false
  if (raw.includes('Failed to fetch') || raw.includes('NetworkError') || raw.includes('network')) return true
  return /^HTTP (429|500|502|503|504)\b/.test(raw)
}

async function withRetry(task, options = {}) {
  const retries = Math.max(0, Number(options.retries) || 0)
  const delayMs = Math.max(150, Number(options.delayMs) || 450)

  let lastError = null
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await task()
    } catch (error) {
      lastError = error
      const canRetry = attempt < retries && isTransientApiError(error)
      if (!canRetry) break
      await sleepMs(delayMs * (attempt + 1))
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError || 'request failed'))
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatDate(dateIso) {
  if (!dateIso) return '-'
  try {
    return new Date(dateIso).toLocaleDateString('he-IL')
  } catch {
    return dateIso
  }
}

function createEmptySymptomForm() {
  return {
    painType: 'כאב כרוני',
    side: '',
    severity: 5,
    accompanyingSymptoms: [],
    injuryTags: [],
    movementStates: [],
    painPattern: 'קבוע',
    frequencyTags: [],
    timesPerDay: '',
    startDate: '',
    trigger: '',
    relief: '',
    worseAtNight: false,
    worseAtCold: false,
    worseAtEffort: false,
    standingMinutes: '',
    walkingMeters: '',
    liftingKg: '',
    functionalImpacts: [],
    freeFunctionalNote: '',
  }
}

function formatDateDisplay(dateIso, fallback = '-', locale = 'he-IL') {
  if (!dateIso) return fallback
  try {
    return new Date(dateIso).toLocaleDateString(locale)
  } catch {
    return fallback
  }
}

function normalizeClaimTrack(value) {
  if (value === 'idf' || value === 'btl' || value === 'both' || value === 'not_started') return value
  return 'not_started'
}

function getLanguageMeta(language = 'he') {
  return LANGUAGE_META[String(language || '').trim().toLowerCase()] || LANGUAGE_META.he
}

function getNestedUiCopy(language = 'he', key = '') {
  const normalizedLanguage = getLanguageMeta(language).value
  const path = String(key || '').split('.').filter(Boolean)
  let cursor = UI_TRANSLATIONS[normalizedLanguage]
  for (const part of path) {
    if (cursor && typeof cursor === 'object' && part in cursor) {
      cursor = cursor[part]
    } else {
      cursor = undefined
      break
    }
  }
  if (cursor !== undefined) return cursor

  cursor = UI_TRANSLATIONS.he
  for (const part of path) {
    if (cursor && typeof cursor === 'object' && part in cursor) {
      cursor = cursor[part]
    } else {
      return key
    }
  }
  return cursor ?? key
}

function uiText(language = 'he', key = '', replacements = {}) {
  const template = getNestedUiCopy(language, key)
  if (typeof template !== 'string') return template
  return template.replace(/\{(\w+)\}/g, (_match, name) => String(replacements?.[name] ?? ''))
}

function getUserSettingsStorageKey(userId = 'anonymous') {
  const normalizedId = String(userId || 'anonymous').trim() || 'anonymous'
  return `${USER_SETTINGS_STORAGE_KEY}:${normalizedId}`
}

function claimTrackLabel(value, language = 'he') {
  const normalizedLanguage = getLanguageMeta(language).value
  const labels = CLAIM_TRACK_LABELS_BY_LANGUAGE[normalizedLanguage] || CLAIM_TRACK_LABELS_BY_LANGUAGE.he
  return labels[normalizeClaimTrack(value)] || labels.not_started
}

function authorityLabel(value, language = 'he') {
  const normalizedLanguage = getLanguageMeta(language).value
  const labels = AUTHORITY_LABELS_BY_LANGUAGE[normalizedLanguage] || AUTHORITY_LABELS_BY_LANGUAGE.he
  return labels[String(value || '').trim()] || labels.other
}

function normalizeOnboardingTrackChoice(value) {
  const normalized = normalizeClaimTrack(value)
  if (normalized === 'idf' || normalized === 'btl') return normalized
  return 'not_started'
}

function inferDocumentFolderFromCategory(categoryLabel) {
  const normalized = String(categoryLabel || '').trim().toLowerCase()
  if (!normalized) return 'כללי'
  if (normalized.includes('נוירו')) return 'נוירולוגיה'
  if (normalized.includes('אורתו') || normalized.includes('אורטו') || normalized.includes('עצם')) {
    return 'אורתופדיה'
  }
  if (normalized.includes('עין') || normalized.includes('ראי')) return 'עיניים'
  if (normalized.includes('נפש') || normalized.includes('psy') || normalized.includes('ptsd')) return 'נפש'
  if (normalized.includes('כלי דם') || normalized.includes('וסק')) return 'כלי דם'
  return String(categoryLabel || '').trim() || 'כללי'
}

function resolveDocumentFolderName(doc) {
  return String(doc?.file?.folder || inferDocumentFolderFromCategory(doc?.category || doc?.specialty)).trim() || 'כללי'
}

function onboardingRouteByTrack(track) {
  const normalized = normalizeOnboardingTrackChoice(track)
  if (normalized === 'idf') {
    return {
      pathNumber: 1,
      pathLabel: 'מסלול 1 - אגף השיקום',
      landingPage: 'committeePrep',
    }
  }
  if (normalized === 'btl') {
    return {
      pathNumber: 2,
      pathLabel: 'מסלול 2 - ביטוח לאומי',
      landingPage: 'rights',
    }
  }
  return {
    pathNumber: 0,
    pathLabel: 'טרם נבחר מסלול',
    landingPage: 'dashboard',
  }
}

function extractDomain(url) {
  try {
    return new URL(String(url || '')).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function formatOfficialSourceDomain(domain = '') {
  const normalized = String(domain || '').trim().replace(/^\./, '')
  if (!normalized) return ''
  if (normalized === 'shikum.mod.gov.il') return 'אגף השיקום'
  if (normalized === 'mod.gov.il') return 'משרד הביטחון'
  if (normalized === 'btl.gov.il') return 'ביטוח לאומי'
  if (normalized === 'gov.il') return 'Gov.il'
  if (normalized === 'health.gov.il') return 'משרד הבריאות'
  if (normalized === 'nevo.co.il') return 'נבו'
  return normalized
}

const OFFICIAL_RESOURCE_LINKS = [
  {
    id: 'rehabilitation-home',
    title: 'אגף השיקום',
    description: 'מידע רשמי על זכויות, מסלולי טיפול והכנה לוועדה עבור פצועי צה"ל ונכי צה"ל.',
    url: 'https://shikum.mod.gov.il/',
    tracks: ['idf', 'both', 'all'],
  },
  {
    id: 'btl-disability-home',
    title: 'ביטוח לאומי - נכות כללית',
    description: 'עמוד הכניסה הרשמי לזכויות, תביעה, ועדות רפואיות ומסמכים נדרשים.',
    url: 'https://www.btl.gov.il/benefits/Disability/Pages/default.aspx',
    tracks: ['btl', 'both', 'all'],
  },
  {
    id: 'btl-medical-percent',
    title: 'קביעת אחוז הנכות הרפואית',
    description: 'הסבר רשמי על אופן קביעת דרגת הנכות הרפואית ועל המבחנים הרפואיים.',
    url: 'https://www.btl.gov.il/benefits/Disability/Pages/%D7%A7%D7%91%D7%99%D7%A2%D7%AA%20%D7%90%D7%97%D7%95%D7%96%20%D7%94%D7%A0%D7%9B%D7%95%D7%AA%20%D7%94%D7%A8%D7%A4%D7%95%D7%90%D7%99%D7%AA.aspx',
    tracks: ['btl', 'both', 'all'],
  },
  {
    id: 'btl-guided-hand',
    title: 'יד מכוונת',
    description: 'שירות הכוונה חינמי של ביטוח לאומי להכנה לוועדה רפואית.',
    url: 'https://www.btl.gov.il/benefits/Disability/Pages/%D7%99%D7%93%20%D7%9E%D7%9B%D7%95%D7%95%D7%A0%D7%AA.aspx',
    tracks: ['btl', 'both', 'all'],
  },
  {
    id: 'btl-forms',
    title: 'טפסי נכות ביטוח לאומי',
    description: 'טפסים רשמיים להגשת תביעה, מסמכים משלימים ועדכון מידע בתיק.',
    url: 'https://www.btl.gov.il/benefits/Disability/Pages/%D7%98%D7%A4%D7%A1%D7%99%D7%9D.aspx',
    tracks: ['btl', 'both', 'all'],
  },
]

function getOfficialResourceLinks(track = '') {
  const normalizedTrack = normalizeClaimTrack(track)
  return OFFICIAL_RESOURCE_LINKS.filter((item) => {
    if (normalizedTrack === 'not_started') return item.tracks.includes('all')
    return item.tracks.includes(normalizedTrack) || item.tracks.includes('all')
  })
}

function formatTrustedDomainsList(domains = []) {
  return uniqStrings(toArray(domains).map((domain) => formatOfficialSourceDomain(domain)).filter(Boolean)).join(' · ')
}

function formatKnowledgeSourceTitle(title = '') {
  const normalized = String(title || '').trim()
  if (!normalized) return 'מקור רשמי'
  const lower = normalized.toLowerCase()
  if (lower === 'medical vehicle') return 'רכב רפואי'
  if (lower === 'medical vehicle abroad') return 'רכב רפואי בחו״ל'
  if (lower === 'accessories') return 'אביזרי נהיגה'
  if (lower === 'discount') return 'הנחות תחבורה ורכב'
  if (lower === 'fare') return 'החזרי נסיעה'
  if (lower === 'taxi') return 'מוניות והסעות'
  if (lower === 'clinic') return 'מרפאות ושירותים רפואיים'
  if (lower === 'medical') return 'שירותים רפואיים'
  return normalized
}

function knowledgeConfidenceLabel(level = '', language = 'he') {
  const normalized = String(level || '').trim().toLowerCase()
  const isEnglish = getLanguageMeta(language).value === 'en'
  if (normalized === 'high') return isEnglish ? 'High' : 'גבוהה'
  if (normalized === 'medium') return isEnglish ? 'Medium' : 'בינונית'
  if (normalized === 'low') return isEnglish ? 'Low' : 'נמוכה'
  return isEnglish ? 'Unknown' : 'לא ידועה'
}

function knowledgeConfidenceTone(level = '') {
  const normalized = String(level || '').trim().toLowerCase()
  if (normalized === 'high') return 'success'
  if (normalized === 'medium') return 'warning'
  return 'danger'
}

function mapKnowledgeSourceTypeLabel(value = '', language = 'he') {
  const normalized = String(value || '').trim().toLowerCase()
  const isEnglish = getLanguageMeta(language).value === 'en'
  if (normalized === 'official_vector') return isEnglish ? 'Internal official index' : 'מאגר רשמי פנימי'
  if (normalized === 'official') return isEnglish ? 'Official page' : 'עמוד רשמי'
  if (normalized === 'rights_catalog') return isEnglish ? 'Internal rights catalog' : 'קטלוג זכויות פנימי'
  return isEnglish ? 'Official source' : 'מקור רשמי'
}

function portalPageLabel(pageId, language = 'he') {
  const isEnglish = getLanguageMeta(language).value === 'en'
  const labels = {
    dashboard: isEnglish ? 'Dashboard' : 'דשבורד',
    documents: isEnglish ? 'Medical Documents' : 'מסמכים רפואיים',
    analysis: isEnglish ? 'Document Analysis' : 'ניתוח מסמכים',
    body: isEnglish ? 'Body Map' : 'מפת גוף',
    doctorPrep: isEnglish ? 'Doctor Prep' : 'הכנה לרופא',
    rights: isEnglish ? 'Regulation Matching' : 'התאמה לתקנות',
    tasks: isEnglish ? 'Tasks' : 'משימות',
    process: isEnglish ? 'Case Analysis' : 'ניתוח תיק',
    committeePrep: isEnglish ? 'Medical Committee Prep' : 'הכנה לוועדה רפואית',
    knowledge: isEnglish ? 'Knowledge Center' : 'מרכז ידע',
  }
  return labels[pageId] || pageId
}

function knowledgeMatchStateTone(matchType = '', evidenceState = '') {
  const normalizedMatch = String(matchType || '').trim().toLowerCase()
  const normalizedEvidence = String(evidenceState || '').trim().toLowerCase()
  if (normalizedMatch === 'exact') return 'success'
  if (normalizedEvidence === 'missing_supporting_evidence') return 'danger'
  return 'warning'
}

function knowledgeMatchStateLabel(matchType = '', evidenceState = '', language = 'he') {
  const normalizedMatch = String(matchType || '').trim().toLowerCase()
  const normalizedEvidence = String(evidenceState || '').trim().toLowerCase()
  if (normalizedMatch === 'exact') return uiText(language, 'knowledge.exact')
  if (normalizedEvidence === 'missing_supporting_evidence') return uiText(language, 'knowledge.missingSupport')
  return uiText(language, 'knowledge.possible')
}

function inferSourceAuthority(source) {
  const direct = String(source?.authority || '').trim()
  if (direct) return direct
  const url = String(source?.url || '').toLowerCase()
  if (url.includes('shikum.mod.gov.il') || url.includes('mod.gov.il')) return 'idf'
  if (url.includes('btl.gov.il')) return 'btl'
  if (url.includes('gov.il')) return 'gov'
  if (url.includes('kolzchut.org.il')) return 'shared'
  return 'other'
}

function stableItemKey(item, index) {
  const primary = item?.id || item?.url || item?.website || item?.title || item?.question || item?.phone || 'item'
  return `${String(primary)}-${index}`
}

function getTaskStatusKey(task) {
  const status = String(task?.status || '').trim().toLowerCase()
  if (status === 'done') return 'completed'
  return status || 'open'
}

function isTaskCompleted(task) {
  const status = getTaskStatusKey(task)
  return status === 'completed' || status === 'not_relevant'
}

function isTaskActionable(task) {
  const status = getTaskStatusKey(task)
  return status === 'open' || status === 'in_progress' || status === 'waiting_for_data'
}

function isTaskRuleBacked(task) {
  const hasRule = Boolean(String(task?.createdByRuleId || '').trim())
  const hasSource = Boolean(
    String(task?.sourceReferenceId || '').trim() ||
      String(task?.relatedDocumentId || '').trim() ||
      String(task?.relatedRegulationId || '').trim() ||
      String(task?.relatedBodyMapEntryId || '').trim(),
  )
  return hasRule && hasSource
}

function taskStatusLabel(task) {
  if (task?.statusLabel) return task.statusLabel
  const status = getTaskStatusKey(task)
  if (status === 'completed') return 'הושלמה'
  if (status === 'in_progress') return 'בתהליך'
  if (status === 'not_relevant') return 'לא רלוונטית'
  if (status === 'waiting_for_data') return 'ממתינה לנתון נוסף'
  return 'פתוחה'
}

function taskPriorityLabel(task) {
  if (task?.priorityLabel) return task.priorityLabel
  const priority = String(task?.priority || '').trim().toLowerCase()
  if (priority === 'high' || priority === 'critical') return 'גבוהה'
  if (priority === 'low') return 'נמוכה'
  return 'בינונית'
}

function taskReasonText(task) {
  return task?.fullReason || task?.description || task?.shortDescription || 'המערכת זיהתה פער שמונע מהתיק להיות חזק ומבוסס יותר.'
}

function taskActionText(task) {
  return task?.whatToDo || task?.shortDescription || task?.description || 'בדוק את מקור הפער ובצע את הפעולה המוצעת.'
}

function taskSourceText(task) {
  return (
    task?.sourceTransparency ||
    taskCategoryLabel(task?.sourceCategory || task?.sourceType || task?.taskType) ||
    'מבוסס על ניתוח פנימי בלבד'
  )
}

function taskPrimaryRoute(task) {
  const sourceType = String(task?.sourceType || '').trim()
  const taskType = String(task?.taskType || '').trim()
  if (sourceType === 'body_map_entry' || taskType === 'symptom_followup') return 'body'
  if (sourceType === 'regulation_match' || taskType === 'regulation_support') return 'rights'
  if (sourceType === 'case_stage_rule' || taskType === 'committee_followup') return 'committeePrep'
  return 'documents'
}

function taskCategoryLabel(value) {
  const normalized = String(value || '').trim().toLowerCase()
  if (!normalized) return 'כללי'
  if (normalized === 'uploaded_document') return 'מסמכים רפואיים'
  if (normalized === 'body_map_entry') return 'מפת גוף'
  if (normalized === 'regulation_match') return 'התאמה לתקנות'
  if (normalized === 'missing_evidence_rule') return 'פערי ראיות'
  if (normalized === 'case_stage_rule') return 'שלב התיק'
  if (normalized === 'document_followup') return 'השלמת מסמכים'
  if (normalized === 'symptom_followup') return 'תמיכה בתסמינים'
  if (normalized === 'regulation_support') return 'חיזוק תקנה'
  if (normalized === 'committee_followup') return 'הכנה לוועדה'
  return String(value || '').trim() || 'כללי'
}

function normalizeAnalysisKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

function analysisSourceLabel(sourceType) {
  const source = String(sourceType || '').trim().toLowerCase()
  if (source === 'body_map_entry') return 'מקור: מפת גוף + ניתוח מסמך'
  if (source === 'regulation_match') return 'מקור: התאמה לתקנה + ניתוח ראיות'
  if (source === 'missing_evidence_rule') return 'מקור: מנוע פערים פנימי'
  if (source === 'case_stage_rule') return 'מקור: שלב תיק + מנוע הכנה לוועדה'
  if (source === 'uploaded_document') return 'מקור: מסמך שהועלה'
  return 'מקור: ניתוח פנימי'
}

function buildBodyPartKeywords(bodyPart) {
  const part = String(bodyPart || '').trim()
  if (!part) return []
  const cleaned = part.replace(/\b(ימין|שמאל|קדמי|אחורי)\b/g, '').trim()
  return [...new Set([part, cleaned].filter(Boolean))]
}

function normalizeAttachmentToken(value) {
  return String(value || '').trim().toLowerCase()
}

function attachmentIdsByPrefix(attachments = [], prefix = '') {
  const normalizedPrefix = `${String(prefix || '').trim().toLowerCase()}:`
  return uniqueStringList(
    toArray(attachments)
      .map((item) => String(item || '').trim())
      .filter(Boolean)
      .map((item) => {
        const normalized = normalizeAttachmentToken(item)
        if (!normalized.startsWith(normalizedPrefix)) return ''
        return item.slice(item.indexOf(':') + 1).trim()
      }),
  )
}

function bodyZoneTerms(zone) {
  if (!zone) return []
  return uniqueStringList([zone.label, ...(Array.isArray(zone.bodyParts) ? zone.bodyParts : [])])
}

function bodyZoneMatchesText(zone, text) {
  const haystack = normalizeAnalysisKey(text)
  if (!haystack) return false
  return bodyZoneTerms(zone).some((term) => haystack.includes(normalizeAnalysisKey(term)))
}

function bodyZoneMatchesBodyPart(zone, bodyPart) {
  const text = String(bodyPart || '').trim()
  if (!text || !zone) return false
  return bodyZoneTerms(zone).some((term) => text.includes(term) || term.includes(text))
}

function bodyZoneByBodyPart(bodyPart = '') {
  return BODY_ZONE_DEFINITIONS.find((zone) => bodyZoneMatchesBodyPart(zone, bodyPart)) || null
}

function docRelatedToBodyPart(doc, bodyPart) {
  if (!doc || !bodyPart) return false
  const keywords = buildBodyPartKeywords(bodyPart)
  const haystack = [
    doc.title,
    doc.category,
    doc.specialty,
    doc.summaryText,
    doc.findings,
    ...(Array.isArray(doc.tags) ? doc.tags : []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return keywords.some((keyword) => haystack.includes(keyword.toLowerCase()))
}

function bodyAreaDescriptionForPart(bodyPart) {
  const part = String(bodyPart || '')
  if (!part) return ''
  if (/(כתף|זרוע|מרפק|שורש כף יד|כף יד|אגודל|אצבעות יד)/.test(part)) {
    const side = part.includes('שמאל') ? 'שמאל' : 'ימין'
    return `כולל כתף, זרוע, מרפק, שורש כף היד ואצבעות (${side}).`
  }
  if (/(ירך|ברך|שוק|קרסול|כף רגל|אצבעות רגל)/.test(part)) {
    return 'כולל מפרקי הירך, הברך, הקרסול וכף הרגל.'
  }
  if (/(גב|עמוד שדרה)/.test(part)) {
    return 'כולל תיעוד כאב, הקרנה ומגבלות תפקודיות לאורך עמוד השדרה.'
  }
  if (/(ראש|קרקפת|מצח|רקה|עין|אוזן|לסת|צוואר)/.test(part)) {
    return 'כולל תסמינים עצביים, תחושתיים ותפקודיים באזור ראש-צוואר.'
  }
  if (/(בטן|אגן)/.test(part)) {
    return 'כולל תלונות כאב, מגבלות תנועה והשפעה תפקודית באזור בטן-אגן.'
  }
  return 'כולל תיעוד רפואי, מסמכים ותקנות רלוונטיות לאזור שנבחר.'
}

function getInjuryPresetsForArea(bodyPart, hotspotId) {
  const resolvedHotspotId = hotspotId || getHotspotIdForDetailedBodyPart(bodyPart)
  if (!resolvedHotspotId) return []
  return HOTSPOT_INJURY_PRESETS[resolvedHotspotId] || []
}

function classifyHeatSeverity(maxSeverity) {
  const value = Number(maxSeverity) || 0
  if (value >= 8) return 'severe'
  if (value >= 5) return 'medium'
  if (value > 0) return 'mild'
  return 'none'
}

function heatTintForSeverity(maxSeverity) {
  const level = classifyHeatSeverity(maxSeverity)
  if (level === 'severe') return 'rgba(220, 38, 38, 0.38)'
  if (level === 'medium') return 'rgba(245, 158, 11, 0.28)'
  if (level === 'mild') return 'rgba(250, 204, 21, 0.2)'
  return 'transparent'
}

function processStageLabel(stage) {
  const map = {
    before_first_committee: 'לפני ועדה ראשונה',
    rehab_process: 'בתהליך שיקום',
    after_first_committee: 'אחרי ועדה ראשונה',
    appeal: 'בערעור',
    worsening: 'בהליך החמרת מצב',
    new_claim: 'בתביעה חדשה',
    hospitalized: 'באשפוז',
    between_surgeries: 'בין ניתוחים',
    day_rehab: 'בשיקום יום',
    before_appeal: 'לפני ערעור',
    after_appeal: 'אחרי ערעור',
    periodic_review: 'בדיקה תקופתית',
  }
  return map[stage] || 'טרם נקבע שלב ועדה'
}

function shouldForceIntroPreview() {
  if (typeof window === 'undefined') return false
  try {
    return new URLSearchParams(window.location.search).get('intro') === '1'
  } catch {
    return false
  }
}

function shouldEnablePublicReviewMode() {
  if (typeof window === 'undefined') return false
  try {
    const params = new URLSearchParams(window.location.search)
    const value = String(params.get('preview') || params.get('public') || '').toLowerCase()
    return ['1', 'true', 'yes', 'open'].includes(value)
  } catch {
    return false
  }
}

function detectCompactDeviceExperience() {
  if (typeof window === 'undefined') return false
  try {
    const ua = String(window.navigator?.userAgent || '').toLowerCase()
    const touchPoints = Number(window.navigator?.maxTouchPoints || 0)
    const isMobileUa = /iphone|ipad|ipod|android|mobile|phone|tablet/.test(ua)
    const compactViewport = window.matchMedia('(max-width: 980px)').matches
    const coarsePointer = window.matchMedia('(pointer: coarse)').matches
    return compactViewport || isMobileUa || touchPoints > 0 || coarsePointer
  } catch {
    return false
  }
}

const PUBLIC_REVIEW_USER = Object.freeze({
  id: 'public-review-user',
  email: 'review@medlex.local',
  name: 'MEDLEX Preview',
})

function extractApiErrorMessage(error, fallbackMessage) {
  const raw = error instanceof Error ? error.message : String(error || '')
  if (!raw) return fallbackMessage

  try {
    const parsed = JSON.parse(raw)
    if (typeof parsed?.error === 'string' && parsed.error.trim()) return parsed.error.trim()
    if (typeof parsed?.message === 'string' && parsed.message.trim()) return parsed.message.trim()
    if (typeof parsed?.details === 'string' && parsed.details.trim()) return parsed.details.trim()
  } catch {
    // Not JSON payload, continue with raw message heuristics.
  }

  if (raw.includes('Failed to fetch') || raw.includes('NetworkError')) {
    return 'לא הצלחנו להתחבר לשרת הסימולציה. בדוק שהשרת רץ (npm run server) ונסה שוב.'
  }

  if (raw.startsWith('HTTP ')) {
    return `שירות הסימולציה לא זמין כרגע (${raw}). נסה שוב בעוד רגע.`
  }

  return raw
}

function BrandMark({ compact = false }) {
  const preferredLogoSrc = compact ? APP_LOGO_ICON_PATH : APP_LOGO_WORDMARK_PATH
  const [logoSrc, setLogoSrc] = useState(preferredLogoSrc)

  useEffect(() => {
    setLogoSrc(preferredLogoSrc)
  }, [preferredLogoSrc])

  const showTextFallback = !compact && logoSrc === APP_LOGO_FALLBACK_PATH

  return (
    <div
      className={[
        'brand-mark',
        compact ? 'is-compact' : '',
        !compact && !showTextFallback ? 'is-wordmark' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={`${APP_NAME} logo`}
    >
      <img
        src={logoSrc}
        alt={compact ? `${APP_NAME} icon` : `${APP_NAME} logo`}
        className="brand-mark-glyph"
        onError={() => {
          if (logoSrc === APP_LOGO_FALLBACK_PATH) return
          setLogoSrc(APP_LOGO_FALLBACK_PATH)
        }}
      />
      {showTextFallback ? (
        <span className="brand-mark-text">
          <strong>{APP_NAME}</strong>
          <small>פלטפורמת תיק אמינה</small>
        </span>
      ) : null}
    </div>
  )
}

function App() {
  const isPublicReviewMode = shouldEnablePublicReviewMode()
  const [authUser, setAuthUser] = useState(() => (isPublicReviewMode ? { ...PUBLIC_REVIEW_USER } : null))
  const [authError, setAuthError] = useState('')
  const [authStatus, setAuthStatus] = useState('')
  const [authLoading, setAuthLoading] = useState(!isPublicReviewMode)

  const [setupLoading, setSetupLoading] = useState(false)
  const [requiresIntro, setRequiresIntro] = useState(false)
  const [introStage, setIntroStage] = useState('product')
  const [introBusy, setIntroBusy] = useState(false)
  const [introError, setIntroError] = useState('')
  const [profileSnapshot, setProfileSnapshot] = useState(null)
  const [dashboardState, setDashboardState] = useState({
    loading: false,
    error: '',
    data: null,
    domainsBreakdown: [],
  })

  const [wizardStep, setWizardStep] = useState(1)
  const [wizardForm, setWizardForm] = useState({
    claimantName: '',
    idNumber: '',
    birthDate: '',
    maritalStatus: '',
    childrenCount: '',
    familySupport: '',
    city: '',
    employmentStatus: '',
    claimTrack: 'not_started',
    processStage: '',
    injuryTypes: [],
    injuryDate: '',
    functionalDifficulties: [],
    dailyDifficultyLevel: 5,
  })

  const [activePage, setActivePage] = useState('dashboard')
  const [isMobileSidebarViewport, setIsMobileSidebarViewport] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia('(max-width: 980px)').matches
  })
  const [isCompactDevice, setIsCompactDevice] = useState(() => detectCompactDeviceExperience())
  const [navDrawerOpen, setNavDrawerOpen] = useState(() => {
    if (typeof window === 'undefined') return true
    const saved = window.localStorage.getItem(SIDEBAR_STATE_STORAGE_KEY)
    if (saved === 'open') return true
    if (saved === 'closed') return false
    return !window.matchMedia('(max-width: 980px)').matches
  })

  const [analysisData, setAnalysisData] = useState({
    covered: [],
    gray: [],
    missingTasks: [],
    generatedCount: 0,
    documents: [],
    regulationMatches: [],
    gaps: [],
    bodyEntries: [],
    error: '',
    updatedAt: '',
    engine: {
      lastRunAt: '',
      mappedDocuments: 0,
      references: [],
      claimTrack: 'not_started',
    },
  })
  const [analysisBusy, setAnalysisBusy] = useState(false)
  const [committeePrepState, setCommitteePrepState] = useState({
    loading: false,
    error: '',
    data: null,
  })
  const [committeePrepBusyItem, setCommitteePrepBusyItem] = useState('')
  const [processState, setProcessState] = useState({
    loading: false,
    error: '',
    docCount: 0,
    openTaskCount: 0,
    bodyEntryCount: 0,
    coveredCategoryCount: 0,
    processStage: '',
    tasks: [],
    caseState: null,
    gaps: [],
    recentChanges: [],
  })

  const [simulationMessages, setSimulationMessages] = useState([])
  const [simulationInput, setSimulationInput] = useState('')
  const [simulationBusy, setSimulationBusy] = useState(false)
  const [simulationSessionId, setSimulationSessionId] = useState('')
  const [simulationReferences, setSimulationReferences] = useState([])
  const [simulationMode, setSimulationMode] = useState('open')
  const [simulationChannel, setSimulationChannel] = useState('voice')
  const [simulationError, setSimulationError] = useState('')
  const [voiceSupported, setVoiceSupported] = useState(false)
  const [voiceDetectionDone, setVoiceDetectionDone] = useState(false)
  const [voiceListening, setVoiceListening] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const [doctorStageImageMissing, setDoctorStageImageMissing] = useState(false)
  const recognitionRef = useRef(null)
  const submitSimulationAnswerRef = useRef(null)
  const lastSpokenAssistantTextRef = useRef('')
  const lastSubmittedVoiceAnswerRef = useRef('')
  const simulationModeRef = useRef('open')
  const simulationChannelRef = useRef('voice')
  const simulationBusyRef = useRef(false)
  const voiceListeningRef = useRef(false)
  const sidebarRef = useRef(null)
  const lastAutoKnowledgeQueryRef = useRef('')
  const bodyMapReportCardRef = useRef(null)
  const bodyMapHistoryCardRef = useRef(null)
  const [sidebarScrollIndicator, setSidebarScrollIndicator] = useState({
    visible: false,
    height: 0,
    offset: 0,
  })

  const [libraryDocs, setLibraryDocs] = useState([])
  const [libraryFilters, setLibraryFilters] = useState({
    category: '',
    quality: '',
    dateFrom: '',
    query: '',
  })

  const [knowledge, setKnowledge] = useState({
    results: [],
    contacts: [],
    links: [],
    organizations: [],
    knowledgeBase: [],
    faq: [],
    sources: [],
    caseSearchGroups: {},
    loading: false,
  })
  const [knowledgeAssistant, setKnowledgeAssistant] = useState({
    loading: false,
    error: '',
    answer: '',
    title: '',
    authority: '',
    plainAnswer: '',
    whatItMeans: '',
    whyItMatters: '',
    whatIsMissing: '',
    eligibilityChecks: [],
    requiredDocuments: [],
    nextSteps: [],
    relatedTopics: [],
    confidence: null,
    confidenceScore: 0,
    matchType: '',
    evidenceState: '',
    officialSourceUrl: '',
    regulationReference: '',
    routeResolution: null,
    sources: [],
    sourcePolicy: null,
  })
  const [knowledgeActionModal, setKnowledgeActionModal] = useState(null)
  const [knowledgeQuery, setKnowledgeQuery] = useState('')
  const [knowledgeView, setKnowledgeView] = useState('search')
  const [knowledgeSourceFilter, setKnowledgeSourceFilter] = useState('all')
  const [rightsLoading, setRightsLoading] = useState(false)
  const [rightsBusy, setRightsBusy] = useState(false)
  const [rightsError, setRightsError] = useState('')
  const [rightsActionFeedback, setRightsActionFeedback] = useState('')
  const [rightsBusyAction, setRightsBusyAction] = useState('')
  const [rightsTrack, setRightsTrack] = useState('not_started')
  const [rightsPercentInput, setRightsPercentInput] = useState('')
  const [rightsCatalogGroups, setRightsCatalogGroups] = useState({ idf: [], btl: [], shared: [] })
  const [rightsCalculation, setRightsCalculation] = useState(null)
  const [userSettings, setUserSettings] = useState(DEFAULT_USER_SETTINGS)
  const currentLanguage = getLanguageMeta(userSettings.language).value
  const currentDirection = getLanguageMeta(userSettings.language).dir
  const currentLocale = getLanguageMeta(userSettings.language).locale
  const [documentsQuery, setDocumentsQuery] = useState('')
  const [documentsFolderFilter, setDocumentsFolderFilter] = useState('all')
  const [documentsTypeFilter, setDocumentsTypeFilter] = useState('all')
  const [documentsViewMode, setDocumentsViewMode] = useState('table')
  const [documentsPreview, setDocumentsPreview] = useState(null)
  const [documentUploadModalOpen, setDocumentUploadModalOpen] = useState(false)
  const [documentUploadFile, setDocumentUploadFile] = useState(null)
  const [documentUploadFiles, setDocumentUploadFiles] = useState([])
  const [documentUploadForm, setDocumentUploadForm] = useState({
    title: '',
    category: '',
    specialty: '',
    documentDate: '',
    source: '',
    summaryText: '',
    findings: '',
  })
  const [documentScanResult, setDocumentScanResult] = useState(null)
  const [documentUploadBusy, setDocumentUploadBusy] = useState(false)
  const [documentUploadError, setDocumentUploadError] = useState('')
  const [documentUploadStatus, setDocumentUploadStatus] = useState('')
  const [documentUploadStage, setDocumentUploadStage] = useState('')
  const [documentUploadProgress, setDocumentUploadProgress] = useState(0)
  const [documentUploadDropActive, setDocumentUploadDropActive] = useState(false)
  const [documentsActionFeedback, setDocumentsActionFeedback] = useState('')
  const [documentUploadAdvancedOpen, setDocumentUploadAdvancedOpen] = useState(false)
  const [recentDocumentInsight, setRecentDocumentInsight] = useState(null)
  const [documentMetaSaving, setDocumentMetaSaving] = useState(false)
  const [painLinkedDocumentId, setPainLinkedDocumentId] = useState('')
  const [painFormError, setPainFormError] = useState('')
  const [dailyPainForm, setDailyPainForm] = useState({
    score: 5,
    sleepQuality: 'בסדר',
    functionLevel: 'בינוני',
    treatment: '',
  })
  const [doctorReportPeriodDays, setDoctorReportPeriodDays] = useState(30)
  const [doctorReportSpecialty, setDoctorReportSpecialty] = useState('auto')
  const [selectedTimelineDay, setSelectedTimelineDay] = useState('')
  const [committeeStepIndex, setCommitteeStepIndex] = useState(0)
  const [committeePrepTab, setCommitteePrepTab] = useState('simulation')
  const [committeePrepActionBusy, setCommitteePrepActionBusy] = useState('')
  const [committeePrepActionFeedback, setCommitteePrepActionFeedback] = useState('')
  const [committeeQuestionDrafts, setCommitteeQuestionDrafts] = useState({})
  const [activeCommitteeQuestionId, setActiveCommitteeQuestionId] = useState('')
  const [committeeSimulationState, setCommitteeSimulationState] = useState({
    sessionId: '',
    questionId: '',
    answerText: '',
    feedback: '',
    qualityLabel: '',
    qualityScore: null,
    done: false,
  })
  const [tasksActionFeedback, setTasksActionFeedback] = useState('')
  const [tasksPriorityFilter, setTasksPriorityFilter] = useState('all')
  const [tasksCategoryFilter, setTasksCategoryFilter] = useState('all')
  const [tasksStatusFilter, setTasksStatusFilter] = useState('open')

  const [selectedPart, setSelectedPart] = useState('')
  const [hoveredPart, setHoveredPart] = useState('')
  const [bodyPartSearch, setBodyPartSearch] = useState('')
  const [imageError, setImageError] = useState(false)
  const [bodyJournal, setBodyJournal] = useState([])
  const [bodyMapDocs, setBodyMapDocs] = useState([])
  const [bodyMapProfile, setBodyMapProfile] = useState(null)
  const [bodyMapOnboarding, setBodyMapOnboarding] = useState(null)
  const [bodyMapRegulation, setBodyMapRegulation] = useState({ loading: false, item: null, items: [], query: '' })
  const [bodyMapView, setBodyMapView] = useState('front')
  const [bodyMapAdvanced, setBodyMapAdvanced] = useState(false)
  const [bodyMapSecondaryTab, setBodyMapSecondaryTab] = useState('trends')
  const [bodyMapExtraOpen, setBodyMapExtraOpen] = useState(false)
  const [bodyMapQuickTime, setBodyMapQuickTime] = useState('today')
  const [bodyMapQuickCompare, setBodyMapQuickCompare] = useState('new')
  const [bodyMapActionFeedback, setBodyMapActionFeedback] = useState('')
  const [bodyMapBusyAction, setBodyMapBusyAction] = useState('')
  const [bodyMapLinkDialog, setBodyMapLinkDialog] = useState({ zoneId: '', entryId: '', documentId: '' })
  const [bodyImageSrc, setBodyImageSrc] = useState(BODY_IMAGE_USER_PATH)
  const [bodyImageIsSplit, setBodyImageIsSplit] = useState(false)
  const [bodyImageFrameRatio, setBodyImageFrameRatio] = useState(BODY_IMAGE_DEFAULT_RATIO)
  const [symptomEditorOpen, setSymptomEditorOpen] = useState(false)
  const [symptomForm, setSymptomForm] = useState(createEmptySymptomForm())
  const [selectedBodyZoneId, setSelectedBodyZoneId] = useState('')

  const selectedHotspot = useMemo(
    () => {
      if (selectedBodyZoneId) {
        const byId = HOTSPOTS.find((spot) => spot.id === selectedBodyZoneId)
        if (byId) return byId
      }
      if (!selectedPart) return null
      const byName = HOTSPOTS.find((spot) => spot.name === selectedPart)
      if (byName) return byName
      const hotspotId = getHotspotIdForDetailedBodyPart(selectedPart)
      return HOTSPOTS.find((spot) => spot.id === hotspotId) ?? null
    },
    [selectedBodyZoneId, selectedPart],
  )
  const visibleHotspots = useMemo(() => hotspotsForView(bodyMapView, bodyImageIsSplit), [bodyMapView, bodyImageIsSplit])

  const filteredBodyPartGroups = useMemo(() => {
    const q = bodyPartSearch.trim()
    if (!q) return BODY_PART_GROUPS
    return BODY_PART_GROUPS.map((group) => ({
      ...group,
      parts: group.parts.filter((part) => part.includes(q)),
    })).filter((group) => group.parts.length > 0)
  }, [bodyPartSearch])

  const selectedAreaSymptoms = useMemo(() => {
    if (!selectedPart) return []
    const keywords = buildBodyPartKeywords(selectedPart).map((k) => k.toLowerCase())
    return bodyJournal.filter((entry) =>
      keywords.some((keyword) => String(entry.bodyPart || '').toLowerCase().includes(keyword)),
    )
  }, [bodyJournal, selectedPart])

  const selectedAreaDocuments = useMemo(() => {
    if (!selectedPart) return []
    return bodyMapDocs.filter((doc) => docRelatedToBodyPart(doc, selectedPart)).slice(0, 6)
  }, [bodyMapDocs, selectedPart])

  const selectedInjuryPresets = useMemo(
    () => getInjuryPresetsForArea(selectedPart, selectedBodyZoneId || selectedHotspot?.id),
    [selectedBodyZoneId, selectedPart, selectedHotspot],
  )
  const selectedSubAreas = useMemo(() => {
    const hotspotId = selectedBodyZoneId || selectedHotspot?.id || getHotspotIdForDetailedBodyPart(selectedPart)
    return HOTSPOT_SUBAREAS[hotspotId] || []
  }, [selectedBodyZoneId, selectedHotspot, selectedPart])
  const regulationLookupQuery = useMemo(
    () => uniqueStringList([selectedPart, ...selectedSubAreas.slice(0, 2)]).join(' '),
    [selectedPart, selectedSubAreas],
  )
  const selectedPossibleInjuries = useMemo(
    () => possibleInjuriesForBodyPart(selectedPart, selectedInjuryPresets),
    [selectedPart, selectedInjuryPresets],
  )

  const hotspotHeatStats = useMemo(() => {
    const seed = {}
    HOTSPOTS.forEach((spot) => {
      seed[spot.id] = { sum: 0, count: 0, max: 0 }
    })

    bodyJournal.forEach((entry) => {
      const hotspotId = getHotspotIdForDetailedBodyPart(entry.bodyPart)
      if (!hotspotId || !seed[hotspotId]) return
      const severity = Math.max(0, Math.min(10, Number(entry.severity) || 0))
      if (severity <= 0) return
      seed[hotspotId].sum += severity
      seed[hotspotId].count += 1
      seed[hotspotId].max = Math.max(seed[hotspotId].max, severity)
    })

    return Object.entries(seed).reduce((acc, [hotspotId, stats]) => {
      if (stats.count <= 0) return acc
      acc[hotspotId] = {
        count: stats.count,
        max: stats.max,
        avg: Number((stats.sum / stats.count).toFixed(1)),
        level: classifyHeatSeverity(stats.max),
      }
      return acc
    }, {})
  }, [bodyJournal])

  const medicalProfileUpdatedDate = useMemo(() => {
    const dates = [
      ...bodyJournal.map((entry) => entry.updatedAt || entry.occurredAt || ''),
      ...bodyMapDocs.map((doc) => doc.updatedAt || doc.createdAt || ''),
      bodyMapOnboarding?.updatedAt || '',
      bodyMapProfile?.updatedAt || '',
    ]
      .filter(Boolean)
      .map((value) => Date.parse(value))
      .filter((value) => Number.isFinite(value))
      .sort((a, b) => b - a)
    if (dates.length === 0) return '12.02.2026'
    return new Date(dates[0]).toLocaleDateString('he-IL')
  }, [bodyJournal, bodyMapDocs, bodyMapOnboarding, bodyMapProfile])

  const filteredLibraryDocs = useMemo(() => {
    return libraryDocs.filter((doc) => {
      const categoryMatch = !libraryFilters.category || doc.category === libraryFilters.category
      const queryMatch =
        !libraryFilters.query ||
        `${doc.title || ''} ${doc.specialty || ''} ${doc.summaryText || ''}`
          .toLowerCase()
          .includes(libraryFilters.query.toLowerCase())
      const dateMatch = !libraryFilters.dateFrom || (doc.documentDate || '') >= libraryFilters.dateFrom
      const qualityScore = qualityScoreForDoc(doc)
      const qualityMatch =
        !libraryFilters.quality ||
        (libraryFilters.quality === 'high' && qualityScore >= 75) ||
        (libraryFilters.quality === 'medium' && qualityScore >= 45 && qualityScore < 75) ||
        (libraryFilters.quality === 'low' && qualityScore < 45)
      return categoryMatch && queryMatch && dateMatch && qualityMatch
    })
  }, [libraryDocs, libraryFilters])

  function documentUiStatus(doc) {
    const explicit = String(doc?.statusKey || '').trim().toLowerCase()
    if (explicit) return explicit
    const ocrStatus = String(doc?.ocrStatus || '').trim().toLowerCase()
    const aiStatus = String(doc?.aiStatus || '').trim().toLowerCase()
    if (ocrStatus === 'failed' || aiStatus === 'failed') return 'error'
    if (ocrStatus === 'pending' || ocrStatus === 'processing' || aiStatus === 'pending' || aiStatus === 'analyzing') {
      return 'processing'
    }
    if (!doc?.analysisSummary && !doc?.summaryText && !doc?.findings) return 'missing_data'
    return 'analyzed'
  }

  function documentUiStatusLabel(status) {
    if (status === 'analyzed') return 'נותח'
    if (status === 'processing') return 'בתהליך OCR'
    if (status === 'requires_review') return 'דורש בדיקה'
    if (status === 'missing_data') return 'חסר מידע'
    return 'שגיאה'
  }

  function documentUiStatusDescription(doc) {
    const status = documentUiStatus(doc)
    if (status === 'processing') {
      return `OCR: ${doc?.ocrStatus === 'completed' ? 'הושלם' : 'בתהליך'} · AI: ${doc?.aiStatus === 'completed' ? 'הושלם' : 'ממתין'}`
    }
    if (status === 'requires_review') {
      return 'יש במסמך בסיס רפואי חלקי, אבל נדרשת בדיקה ידנית או מסמך ברור/עדכני יותר לפני שאפשר להישען עליו.'
    }
    if (status === 'missing_data') return 'המסמך נשמר אך חסרים ממצאים או סיכום קצרים להצגה.'
    if (status === 'error') return 'לא הצלחנו לנתח את המסמך. נסה להעלות שוב או קובץ ברור יותר.'
    return 'OCR, ניתוח AI ומנוע התקנות הושלמו למסמך זה.'
  }

  function documentEvidenceStrengthLabel(value) {
    const normalized = String(value || '').trim().toLowerCase()
    if (normalized === 'strong') return 'גבוהה'
    if (normalized === 'medium') return 'בינונית'
    if (normalized === 'weak') return 'נמוכה'
    return 'לא ידוע'
  }

  function documentStructuredData(doc = {}) {
    return doc?.structuredData && typeof doc.structuredData === 'object' ? doc.structuredData : {}
  }

  function documentConfidenceLabel(value) {
    const score = Number(value || 0)
    if (!Number.isFinite(score) || score <= 0) return 'לא ידוע'
    if (score <= 1) return `${Math.round(score * 100)}%`
    return `${Math.round(score)}%`
  }

  function documentListItems(items = [], emptyLabel = 'אין מידע זמין עדיין') {
    const normalized = Array.isArray(items) ? items.map((item) => String(item || '').trim()).filter(Boolean) : []
    return normalized.length > 0 ? normalized : [emptyLabel]
  }

  function normalizeDocumentTitle(title = '') {
    const text = String(title || '').trim()
    if (!text) return 'מסמך רפואי'
    if (text.length <= 72) return text
    return `${text.slice(0, 69)}...`
  }

  function documentUploadStageLabel(stage = '') {
    if (stage === 'uploading') return 'מעלה קובץ'
    if (stage === 'ocr_processing') return 'מעבד OCR'
    if (stage === 'ai_analysis') return 'מריץ ניתוח AI'
    if (stage === 'rule_engine') return 'מפעיל מנוע חוקים'
    if (stage === 'completed') return 'הושלם'
    if (stage === 'error') return 'שגיאה'
    return 'מוכן להעלאה'
  }

  function documentPipelineSteps(doc = {}) {
    const status = documentUiStatus(doc)
    const ocrStatus = String(doc?.ocrStatus || '').trim().toLowerCase()
    const aiStatus = String(doc?.aiStatus || '').trim().toLowerCase()
    return [
      { id: 'upload', label: 'העלאה', state: 'completed' },
      { id: 'ocr', label: 'OCR', state: ocrStatus === 'failed' ? 'error' : ocrStatus === 'completed' ? 'completed' : 'pending' },
      { id: 'ai', label: 'AI', state: aiStatus === 'failed' ? 'error' : aiStatus === 'completed' ? 'completed' : 'pending' },
      {
        id: 'evidence',
        label: 'זיהוי ראיות',
        state: Array.isArray(doc.medicalFindings) && doc.medicalFindings.length > 0 ? 'completed' : status === 'error' ? 'error' : 'pending',
      },
      {
        id: 'regulations',
        label: 'התאמה לתקנות',
        state: Array.isArray(doc.linkedRegulations) && doc.linkedRegulations.length > 0 ? 'completed' : status === 'error' ? 'error' : 'pending',
      },
      {
        id: 'tasks',
        label: 'משימות',
        state: Array.isArray(doc.linkedTasks) && doc.linkedTasks.length > 0 ? 'completed' : 'pending',
      },
    ]
  }

  function documentTrustState(doc = {}) {
    const status = documentUiStatus(doc)
    if (status === 'error') {
      return {
        tone: 'critical',
        title: currentLanguage === 'en' ? 'We could not analyze this document' : 'לא הצלחנו לנתח את המסמך',
        description:
          currentLanguage === 'en'
            ? 'Try uploading it again or use a clearer file.'
            : 'נסה להעלות שוב או קובץ ברור יותר.',
      }
    }
    if (status === 'missing_data') {
      return {
        tone: 'warning',
        title: currentLanguage === 'en' ? 'Partial detection only' : 'זיהוי חלקי בלבד',
        description:
          currentLanguage === 'en'
            ? 'Scan quality is low or too little structured medical text was detected. Re-uploading a clearer file will improve the case.'
            : 'איכות הסריקה נמוכה או שזוהה מעט מדי טקסט רפואי מובנה. העלאה מחדש של קובץ ברור יותר תחזק את התיק.',
      }
    }
    if (status === 'requires_review') {
      return {
        tone: 'warning',
        title: currentLanguage === 'en' ? 'Needs review' : 'דורש בדיקה אנושית',
        description:
          currentLanguage === 'en'
            ? 'The system found relevant signals, but the document still needs clearer support before it can strongly back the case.'
            : 'המערכת זיהתה כיוון רלוונטי, אבל עדיין חסרה במסמך בהירות מספקת כדי להישען עליו חזק בתיק.',
      }
    }
    if (status === 'processing') {
      return {
        tone: 'info',
        title: currentLanguage === 'en' ? 'The document is still being processed' : 'המסמך עדיין בתהליך עיבוד',
        description:
          currentLanguage === 'en'
            ? 'OCR and AI analysis are still running. The results shown here are not final yet.'
            : 'OCR וניתוח ה-AI עדיין רצים. התוצאות שמוצגות כאן עדיין אינן סופיות.',
      }
    }
    return {
      tone: 'success',
      title: currentLanguage === 'en' ? 'Analysis completed' : 'הניתוח הושלם',
      description:
        currentLanguage === 'en'
          ? 'The system found enough structured evidence to connect the document to the case flow.'
          : 'המערכת זיהתה מספיק מידע מובנה כדי לחבר את המסמך לזרימת התיק.',
    }
  }

  function documentNeedsCareMessage(doc = {}) {
    const trust = documentTrustState(doc)
    if (trust.tone === 'critical' || trust.tone === 'warning') {
      return trust.description
    }
    return doc.analysisSummary || 'המסמך נותח ומוכן להמשך טיפול.'
  }

  function renderActionMenu(items = [], label = uiText(currentLanguage, 'sticky.more')) {
    const visibleItems = items.filter((item) => item && item.label && (!item.hidden))
    if (visibleItems.length === 0) return null
    return (
      <details className="row-action-menu secondary-action-menu">
        <summary>{label}</summary>
        {visibleItems.map((item) =>
          item.href ? (
            <a key={item.label} href={item.href} target={item.target || '_self'} rel={item.rel || undefined}>
              {item.label}
            </a>
          ) : (
            <button
              key={item.label}
              type="button"
              className={item.danger ? 'is-danger' : ''}
              disabled={item.disabled}
              onClick={(event) => {
                const parent = event.currentTarget.closest('details')
                if (parent) parent.removeAttribute('open')
                item.onClick?.()
              }}
            >
              {item.label}
            </button>
          ),
        )}
      </details>
    )
  }

  const systemGapItems = useMemo(() => {
    const fromAnalysis = Array.isArray(analysisData.missingTasks)
      ? analysisData.missingTasks
          .map((task) => String(task?.title || task?.description || '').trim())
          .filter(Boolean)
      : []
    const fromOpenTasks = Array.isArray(processState.tasks)
      ? processState.tasks
          .filter((task) => isTaskActionable(task))
          .map((task) => String(task?.title || '').trim())
          .filter(Boolean)
      : []
    return [...new Set([...fromAnalysis, ...fromOpenTasks])].slice(0, 3)
  }, [analysisData.missingTasks, processState.tasks])

  const documentsTypeOptions = useMemo(() => {
    return [...new Set([...DOCUMENT_CATEGORY_OPTIONS, ...bodyMapDocs.map((doc) => String(doc.category || '').trim())].filter(Boolean))]
  }, [bodyMapDocs])

  const filteredDocuments = useMemo(() => {
    const q = documentsQuery.trim().toLowerCase()

    return bodyMapDocs.filter((doc) => {
      const text = [
        doc.title,
        doc.fileName,
        doc.category,
        doc.specialty,
        doc.type,
        doc.summaryText,
        doc.findings,
        doc.analysisSummary,
        doc.documentText,
        doc.providerName,
        doc.doctorName,
        doc.laterality,
        ...(Array.isArray(doc.medicalDomains) ? doc.medicalDomains : []),
        ...(Array.isArray(doc.diagnoses) ? doc.diagnoses : []),
        ...(Array.isArray(doc.symptoms) ? doc.symptoms : []),
        ...(Array.isArray(doc.objectiveFindings) ? doc.objectiveFindings : []),
        ...(Array.isArray(doc.functionalImpact) ? doc.functionalImpact : []),
        doc.documentDate,
        ...(Array.isArray(doc.medicalFindings) ? doc.medicalFindings : []),
        ...(Array.isArray(doc.linkedRegulations) ? doc.linkedRegulations.map((item) => item.title) : []),
        ...(Array.isArray(doc.linkedTasks) ? doc.linkedTasks.map((item) => item.title) : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      const queryMatch = !q || text.includes(q)
      const typeValue = String(doc.category || '').trim()
      const typeMatch = documentsTypeFilter === 'all' || typeValue === documentsTypeFilter
      return queryMatch && typeMatch
    })
  }, [bodyMapDocs, documentsQuery, documentsTypeFilter])

  const documentSearchGroups = useMemo(() => {
    const query = documentsQuery.trim().toLowerCase()
    if (!query) return []

    const docItems = filteredDocuments.slice(0, 6).map((doc) => ({
      id: `doc-${doc.id}`,
      title: normalizeDocumentTitle(doc.title || doc.fileName),
      subtitle: `${doc.category || doc.type || 'מסמך'} · ${formatDateDisplay(doc.documentDate || doc.uploadedAt || doc.createdAt, '-')}`,
      action: () => setDocumentsPreview(doc),
    }))

    const findingItems = filteredDocuments
      .flatMap((doc) =>
        (Array.isArray(doc.medicalFindings) ? doc.medicalFindings : [])
          .filter((item) => String(item).toLowerCase().includes(query))
          .map((item, index) => ({
            id: `finding-${doc.id}-${index}`,
            title: item,
            subtitle: doc.title || doc.fileName || 'מסמך רפואי',
            action: () => setDocumentsPreview(doc),
          })),
      )
      .slice(0, 6)

    const regulationItems = filteredDocuments
      .flatMap((doc) =>
        (Array.isArray(doc.linkedRegulations) ? doc.linkedRegulations : [])
          .filter((item) => String(item.title || '').toLowerCase().includes(query))
          .map((item) => ({
            id: `reg-${doc.id}-${item.id}`,
            title: item.title,
            subtitle: `${doc.title || doc.fileName || 'מסמך'} · עוצמת התאמה ${documentEvidenceStrengthLabel(item.evidenceStrength)}`,
            action: () => {
              setActivePage('rights')
            },
          })),
      )
      .slice(0, 6)

    const taskItems = filteredDocuments
      .flatMap((doc) =>
        (Array.isArray(doc.linkedTasks) ? doc.linkedTasks : [])
          .filter((item) => String(`${item.title || ''} ${taskReasonText(item)}`).toLowerCase().includes(query))
          .map((item) => ({
            id: `task-${doc.id}-${item.id}`,
            title: item.title,
            subtitle: taskReasonText(item),
            action: () => {
              setActivePage('tasks')
            },
          })),
      )
      .slice(0, 6)

    return [
      { key: 'documents', title: 'מסמכים', items: docItems },
      { key: 'findings', title: 'ממצאים', items: findingItems },
      { key: 'regulations', title: 'תקנות', items: regulationItems },
      { key: 'tasks', title: 'משימות', items: taskItems },
    ].filter((group) => group.items.length > 0)
  }, [documentsQuery, filteredDocuments])

  const documentsByFolder = useMemo(() => {
    const groups = new Map()
    bodyMapDocs.forEach((doc) => {
      const folder = String(doc.category || doc.specialty || 'אחר').trim() || 'אחר'
      const existing = groups.get(folder) || { id: folder, name: folder, count: 0, latestAt: '' }
      const nextDate = doc.documentDate || doc.uploadedAt || doc.updatedAt || doc.createdAt || ''
      const latestAt =
        Date.parse(nextDate || '') > Date.parse(existing.latestAt || '') ? nextDate : existing.latestAt
      groups.set(folder, {
        ...existing,
        count: existing.count + 1,
        latestAt,
      })
    })
    return [...groups.values()].sort((a, b) => b.count - a.count)
  }, [bodyMapDocs])

  const analysisTriage = useMemo(() => {
    const documents = Array.isArray(analysisData.documents) && analysisData.documents.length > 0 ? analysisData.documents : bodyMapDocs
    const regulationMatches = Array.isArray(analysisData.regulationMatches) ? analysisData.regulationMatches : []
    const gaps = Array.isArray(analysisData.gaps) ? analysisData.gaps : processState.gaps
    const bodyEntries = Array.isArray(analysisData.bodyEntries) && analysisData.bodyEntries.length > 0 ? analysisData.bodyEntries : bodyJournal
    const tasks = Array.isArray(processState.tasks) ? processState.tasks.filter((task) => isTaskRuleBacked(task)) : []
    const documentsById = new Map(documents.map((doc) => [doc.id, doc]))
    const bodyEntriesById = new Map(bodyEntries.map((entry) => [entry.id, entry]))
    const regulationMatchesById = new Map(
      regulationMatches.flatMap((match) => [
        [match.id, match],
        [match.regulationId, match],
      ]),
    )

    const findLinkedTasks = ({ documentIds = [], regulationIds = [], bodyMapEntryIds = [], ruleId = '', sourceReferenceIds = [] }) =>
      tasks.filter((task) => {
        const taskSourceRefs = Array.isArray(task.sourceReferenceIds) ? task.sourceReferenceIds : []
        return (
          (ruleId && task.createdByRuleId === ruleId) ||
          documentIds.some((id) => id && (task.relatedDocumentId === id || taskSourceRefs.includes(id) || task.sourceReferenceId === id)) ||
          regulationIds.some((id) => id && (task.relatedRegulationId === id || taskSourceRefs.includes(id) || task.sourceReferenceId === id)) ||
          bodyMapEntryIds.some((id) => id && (task.relatedBodyMapEntryId === id || taskSourceRefs.includes(id) || task.sourceReferenceId === id)) ||
          sourceReferenceIds.some((id) => id && (taskSourceRefs.includes(id) || task.sourceReferenceId === id))
        )
      })

    const dedupeItems = (items = []) => {
      const map = new Map()
      items.forEach((item) => {
        const signature = [
          normalizeAnalysisKey(item.title),
          normalizeAnalysisKey(item.sourceType),
          normalizeAnalysisKey((item.relatedDocumentIds || []).join('|')),
          normalizeAnalysisKey((item.relatedBodyMapEntryIds || []).join('|')),
          normalizeAnalysisKey((item.relatedRegulationIds || []).join('|')),
          normalizeAnalysisKey(item.missingEvidence),
        ].join('::')
        if (!map.has(signature)) map.set(signature, item)
      })
      return [...map.values()]
    }

    const criticalItemsRaw = gaps
      .filter((gap) => gap.severity === 'high')
      .map((gap) => {
        const documentIds = [gap.relatedDocumentId, ...(gap.sourceReferenceIds || [])].filter((id) => documentsById.has(id))
        const bodyMapEntryIds = [gap.relatedBodyMapEntryId, ...(gap.sourceReferenceIds || [])].filter((id) => bodyEntriesById.has(id))
        const regulationIds = [gap.relatedRegulationId, ...(gap.sourceReferenceIds || [])].filter((id) => regulationMatchesById.has(id))
        const linkedTasks = findLinkedTasks({
          documentIds,
          regulationIds,
          bodyMapEntryIds,
          ruleId: gap.createdByRuleId,
          sourceReferenceIds: gap.sourceReferenceIds || [],
        })
        const bodyAreaLabel =
          bodyMapEntryIds.map((id) => bodyEntriesById.get(id)?.bodyPart).filter(Boolean)[0] ||
          bodyEntries.find((entry) => entry.id === gap.relatedBodyMapEntryId)?.bodyPart ||
          ''
        const nextActionKind =
          linkedTasks.length > 0
            ? 'open_tasks'
            : gap.sourceType === 'regulation_match'
              ? 'open_regulations'
              : 'upload_document'
        return {
          id: gap.id,
          caseId: 'default-case',
          type: 'CRITICAL',
          title: gap.title,
          summary: gap.suggestedAction,
          whyItMatters: gap.whyItMatters,
          missingEvidence: gap.suggestedAction,
          sourceType: gap.sourceType,
          sourceReferenceId: (gap.sourceReferenceIds || [])[0] || gap.relatedDocumentId || gap.relatedBodyMapEntryId || gap.relatedRegulationId || '',
          relatedDocumentIds: documentIds,
          relatedBodyMapEntryIds: bodyMapEntryIds,
          relatedRegulationIds: regulationIds,
          confidence: 0.92,
          nextRecommendedAction: nextActionKind,
          createdByRuleId: gap.createdByRuleId,
          linkedTasks,
          supportingDocuments: documentIds.map((id) => documentsById.get(id)).filter(Boolean),
          linkedRegulations: regulationIds.map((id) => regulationMatchesById.get(id)).filter(Boolean),
          blocks:
            gap.sourceType === 'regulation_match'
              ? 'מעכב חיזוק התאמה לתקנות'
              : gap.sourceType === 'body_map_entry'
                ? `מעכב ביסוס של ${bodyAreaLabel || 'האזור המסומן'} מול מסמכים רפואיים`
                : gap.sourceType === 'case_stage_rule'
                  ? 'מעכב התקדמות להכנה לוועדה'
                  : 'מעכב חיזוק תיק והשלמת ראיות',
          sourceLabel: analysisSourceLabel(gap.sourceType),
          priorityLabel: 'גבוהה',
          nextActionText:
            nextActionKind === 'open_tasks'
              ? 'פתח את המשימות הפעילות שנוצרו מהפער הזה'
              : nextActionKind === 'open_regulations'
                ? 'פתח את מסך התאמה לתקנות וחזק את הראיה לסעיף'
                : 'העלה מסמך רפואי תומך או מסמך עדכני יותר',
          bodyAreaLabel,
        }
      })

    const criticalItems = dedupeItems(criticalItemsRaw)
    const criticalReferenceKeys = new Set(
      criticalItems.flatMap((item) => [
        ...(item.relatedDocumentIds || []).map((value) => `doc:${value}`),
        ...(item.relatedBodyMapEntryIds || []).map((value) => `body:${value}`),
        ...(item.relatedRegulationIds || []).map((value) => `reg:${value}`),
      ]),
    )

    const grayFromGaps = gaps
      .filter((gap) => gap.severity !== 'high')
      .map((gap) => {
        const documentIds = [gap.relatedDocumentId, ...(gap.sourceReferenceIds || [])].filter((id) => documentsById.has(id))
        const bodyMapEntryIds = [gap.relatedBodyMapEntryId, ...(gap.sourceReferenceIds || [])].filter((id) => bodyEntriesById.has(id))
        const regulationIds = [gap.relatedRegulationId, ...(gap.sourceReferenceIds || [])].filter((id) => regulationMatchesById.has(id))
        const signatureConflict = [
          ...documentIds.map((id) => `doc:${id}`),
          ...bodyMapEntryIds.map((id) => `body:${id}`),
          ...regulationIds.map((id) => `reg:${id}`),
        ].some((key) => criticalReferenceKeys.has(key))
        if (signatureConflict) return null
        return {
          id: gap.id,
          caseId: 'default-case',
          type: 'GRAY',
          title: gap.title,
          summary: gap.whyItMatters,
          whyItMatters: gap.whyItMatters,
          missingEvidence: gap.suggestedAction,
          sourceType: gap.sourceType,
          sourceReferenceId: (gap.sourceReferenceIds || [])[0] || '',
          relatedDocumentIds: documentIds,
          relatedBodyMapEntryIds: bodyMapEntryIds,
          relatedRegulationIds: regulationIds,
          confidence: 0.61,
          nextRecommendedAction: gap.sourceType === 'regulation_match' ? 'open_regulations' : 'upload_document',
          createdByRuleId: gap.createdByRuleId,
          linkedTasks: findLinkedTasks({
            documentIds,
            regulationIds,
            bodyMapEntryIds,
            ruleId: gap.createdByRuleId,
            sourceReferenceIds: gap.sourceReferenceIds || [],
          }),
          supportingDocuments: documentIds.map((id) => documentsById.get(id)).filter(Boolean),
          linkedRegulations: regulationIds.map((id) => regulationMatchesById.get(id)).filter(Boolean),
          currentEvidenceLevel: 'חלקי',
          strengthenText: gap.suggestedAction,
          regulationRelevance:
            regulationIds.map((id) => regulationMatchesById.get(id)?.regulationTitle || regulationMatchesById.get(id)?.domainLabel).filter(Boolean)[0] ||
            'אין תקנה משויכת עדיין',
          sourceLabel: analysisSourceLabel(gap.sourceType),
        }
      })
      .filter(Boolean)

    const grayFromDocuments = documents
      .filter((doc) => {
        if (!doc?.analysisSummary && !doc?.summaryText && !doc?.findings) return false
        const hasStrongMatch = regulationMatches.some(
          (match) => (match.relatedDocumentIds || []).includes(doc.id) && match.evidenceStrength === 'strong',
        )
        const isCoveredByCritical = criticalReferenceKeys.has(`doc:${doc.id}`)
        return !hasStrongMatch && !isCoveredByCritical
      })
      .slice(0, 4)
      .map((doc) => ({
        id: `doc-gray-${doc.id}`,
        caseId: 'default-case',
        type: 'GRAY',
        title: doc.category || doc.title || 'מסמך רפואי',
        summary: 'קיימים ממצאים במסמך, אבל עדיין אין ביסוס מספק מול תקנה או תיאור תפקודי מלא.',
        whyItMatters: doc.analysisSummary || doc.summaryText || 'נמצא בסיס חלקי שדורש חיזוק נוסף.',
        missingEvidence: 'השלם מסמך תומך, ניסוח תפקודי או חוות דעת ממוקדת כדי לחזק את התחום.',
        sourceType: 'uploaded_document',
        sourceReferenceId: doc.id,
        relatedDocumentIds: [doc.id],
        relatedBodyMapEntryIds: [],
        relatedRegulationIds: [],
        confidence: 0.54,
        nextRecommendedAction: 'upload_document',
        createdByRuleId: '',
        linkedTasks: findLinkedTasks({ documentIds: [doc.id] }),
        supportingDocuments: [doc],
        linkedRegulations: [],
        currentEvidenceLevel: 'חלקי',
        strengthenText: 'הוסף מסמך תומך או בקש מהרופא ניסוח ממוקד יותר.',
        regulationRelevance: 'לא זוהתה תקנה חזקה מספיק',
        sourceLabel: analysisSourceLabel('uploaded_document'),
      }))

    const grayItems = dedupeItems([...grayFromGaps, ...grayFromDocuments])

    const strongItems = dedupeItems(
      regulationMatches
        .filter((match) => match.evidenceStrength === 'strong')
        .map((match) => {
          const documentIds = Array.isArray(match.relatedDocumentIds) ? match.relatedDocumentIds.filter(Boolean) : []
          const bodyMapEntryIds = Array.isArray(match.relatedBodyMapEntryIds) ? match.relatedBodyMapEntryIds.filter(Boolean) : []
          const linkedTasks = findLinkedTasks({
            documentIds,
            regulationIds: [match.id, match.regulationId].filter(Boolean),
            bodyMapEntryIds,
          })
          return {
            id: match.id,
            caseId: 'default-case',
            type: 'STRONG',
            title: match.domainLabel || match.regulationTitle,
            summary: 'תחום מגובה במסמכים רפואיים ובקישור יציב למנוע התאמה לתקנות.',
            whyItMatters: `זוהתה התאמה יציבה ל-${match.regulationTitle || match.domainLabel} עם ראיות מספקות.`,
            missingEvidence: '',
            sourceType: 'regulation_match',
            sourceReferenceId: match.id || match.regulationId || '',
            relatedDocumentIds: documentIds,
            relatedBodyMapEntryIds: bodyMapEntryIds,
            relatedRegulationIds: [match.regulationId || match.id].filter(Boolean),
            confidence: Number(match.confidence || 0.85),
            nextRecommendedAction: 'view_source',
            createdByRuleId: '',
            linkedTasks,
            supportingDocuments: documentIds.map((id) => documentsById.get(id)).filter(Boolean),
            linkedRegulations: [match],
            linkedRegulationMatchCount: 1,
            sourceLabel: analysisSourceLabel('regulation_match'),
          }
        }),
    )

    const nextAction =
      criticalItems.length > 0
        ? criticalItems[0].linkedTasks.length > 0
          ? {
              title: 'הפעולה המומלצת עכשיו',
              description: 'סגור משימות חיזוק פתוחות כדי להסיר חסמים קריטיים מהתיק.',
              ctaLabel: 'פתח משימות',
              secondaryLabel: 'צפה בניתוח המלא',
              action: 'tasks',
            }
          : {
              title: 'הפעולה המומלצת עכשיו',
              description: 'העלה מסמך תומך לפער הקריטי הבא כדי לקדם את התיק.',
              ctaLabel: 'העלה מסמך תומך',
              secondaryLabel: 'צפה בניתוח המלא',
              action: 'documents',
            }
        : grayItems.length > strongItems.length
          ? {
              title: 'הפעולה המומלצת עכשיו',
              description: 'חזק תחום רפואי חסר ביסוס לפני המעבר להתאמות תקנה מתקדמות.',
              ctaLabel: 'פתח התאמה לתקנות',
              secondaryLabel: 'צפה בניתוח המלא',
              action: 'rights',
            }
          : {
              title: 'הפעולה המומלצת עכשיו',
              description: 'הניתוח יציב יחסית. אפשר להמשיך לשלב הבא ולעבור על התאמות התקנה.',
              ctaLabel: 'פתח התאמה לתקנות',
              secondaryLabel: 'צפה בניתוח המלא',
              action: 'rights',
            }

    return {
      criticalItems,
      grayItems,
      strongItems,
      nextAction,
      counts: {
        critical: criticalItems.length,
        gray: grayItems.length,
        strong: strongItems.length,
      },
    }
  }, [
    analysisData.documents,
    analysisData.regulationMatches,
    analysisData.gaps,
    analysisData.bodyEntries,
    bodyMapDocs,
    bodyJournal,
    processState.gaps,
    processState.tasks,
  ])

  const documentAnalysisScreenData = useMemo(() => {
    const documents = Array.isArray(analysisData.documents) && analysisData.documents.length > 0 ? analysisData.documents : bodyMapDocs
    const regulationMatches = Array.isArray(analysisData.regulationMatches) ? analysisData.regulationMatches : []
    const tasks = Array.isArray(processState.tasks) ? processState.tasks.filter((task) => isTaskRuleBacked(task)) : []
    const gaps = Array.isArray(processState.gaps) ? processState.gaps : []
    const findingsFromText = (text) =>
      uniqueStringList(
        String(text || '')
          .split(/[\n•]+|(?<=[.!?])\s+/u)
          .map((item) => String(item || '').trim())
          .filter((item) => item.length >= 4),
      )
    const normalizedArea = (value) => normalizeAnalysisKey(String(value || ''))
    const bodyAreasFor = (doc) =>
      uniqueStringList([...(Array.isArray(doc.detectedBodyAreas) ? doc.detectedBodyAreas : []), ...(Array.isArray(doc.bodyAreas) ? doc.bodyAreas : [])]).slice(0, 6)
    const findingsFor = (doc) =>
      uniqueStringList([
        ...(Array.isArray(doc.medicalFindings) ? doc.medicalFindings : []),
        ...findingsFromText(doc.analysisSummary || doc.summaryText || doc.findings || ''),
      ]).slice(0, 6)
    const statusForDocument = (doc) => {
      const key = String(doc.statusKey || '').trim().toLowerCase()
      if (key === 'analyzed') return { label: 'נותח', tone: 'success' }
      if (key === 'processing') return { label: 'בניתוח', tone: 'primary' }
      return { label: 'דורש בדיקה', tone: 'warning' }
    }
    const confidencePercentFor = (doc, regulation) => {
      const regulationConfidence = Number(regulation?.confidence || 0)
      if (regulationConfidence > 0) return Math.max(1, Math.min(99, Math.round(regulationConfidence * 100)))
      const strength = String(regulation?.evidenceStrength || doc.evidenceStrength || '').trim().toLowerCase()
      if (strength === 'strong') return 86
      if (strength === 'medium') return 68
      return 44
    }

    const sections = documents.map((doc, index) => {
      const documentId = String(doc.id || `analysis-doc-${index}`).trim()
      const linkedRegulations = Array.isArray(doc.linkedRegulations) && doc.linkedRegulations.length > 0
        ? doc.linkedRegulations
        : regulationMatches.filter((match) => Array.isArray(match.relatedDocumentIds) && match.relatedDocumentIds.includes(documentId))
      const linkedTasks = Array.isArray(doc.linkedTasks) && doc.linkedTasks.length > 0
        ? doc.linkedTasks
        : tasks.filter((task) => {
            const sourceRefs = Array.isArray(task.sourceReferenceIds) ? task.sourceReferenceIds : []
            return task.relatedDocumentId === documentId || task.sourceReferenceId === documentId || sourceRefs.includes(documentId)
          })
      const relatedGaps = gaps.filter((gap) => {
        const sourceRefs = Array.isArray(gap.sourceReferenceIds) ? gap.sourceReferenceIds : []
        return gap.relatedDocumentId === documentId || sourceRefs.includes(documentId)
      })
      const detectedBodyAreas = bodyAreasFor(doc)
      const rawFindings = findingsFor(doc)
      const findings = rawFindings.map((finding, findingIndex) => {
        const normalizedFinding = normalizeAnalysisKey(finding)
        const bodyAreaLabel =
          detectedBodyAreas.find((area) => {
            const areaKey = normalizedArea(area)
            return areaKey && (normalizedFinding.includes(areaKey) || areaKey.includes(normalizedFinding))
          }) ||
          detectedBodyAreas[findingIndex] ||
          detectedBodyAreas[0] ||
          ''
        const matchedRegulations = linkedRegulations.filter((regulation) => {
          const title = normalizeAnalysisKey(regulation.title || regulation.regulationTitle || '')
          const areaKey = normalizedArea(bodyAreaLabel)
          return (
            !bodyAreaLabel ||
            title.includes(areaKey) ||
            Array.isArray(regulation.relatedBodyAreas) && regulation.relatedBodyAreas.some((area) => normalizedArea(area) === areaKey)
          )
        })
        const relatedGap = relatedGaps.find((gap) => {
          const gapText = normalizeAnalysisKey(`${gap.title || ''} ${gap.whyItMatters || ''} ${gap.suggestedAction || ''}`)
          const areaKey = normalizedArea(bodyAreaLabel)
          return gapText.includes(normalizedFinding) || (areaKey && gapText.includes(areaKey))
        }) || relatedGaps[0] || null
        const relatedTask = linkedTasks.find((task) => {
          const taskText = normalizeAnalysisKey(`${task.title || ''} ${task.fullReason || ''} ${task.shortDescription || ''}`)
          const areaKey = normalizedArea(bodyAreaLabel)
          return taskText.includes(normalizedFinding) || (areaKey && taskText.includes(areaKey))
        }) || linkedTasks[0] || null
        const leadingRegulation = matchedRegulations[0] || linkedRegulations[0] || null
        const confidencePercent = confidencePercentFor(doc, leadingRegulation)
        const confidenceTone = confidencePercent > 80 ? 'success' : confidencePercent >= 50 ? 'warning' : 'danger'
        return {
          id: `${documentId}-finding-${findingIndex}`,
          caseId: 'default-case',
          type: confidencePercent >= 80 ? 'STRONG' : confidencePercent >= 50 ? 'GRAY' : 'CRITICAL',
          title: finding,
          summary: doc.analysisSummary || finding,
          whyItMatters:
            relatedGap?.whyItMatters ||
            (leadingRegulation?.title
              ? `הממצא עשוי לחזק ${leadingRegulation.title} אם יוצג עם ראיה רפואית מדויקת.`
              : 'הממצא דורש בדיקה האם יש לו השפעה רפואית-משפטית על התיק.'),
          missingEvidence:
            relatedGap?.suggestedAction ||
            (leadingRegulation?.evidenceStrength === 'weak'
              ? 'כדאי להוסיף מסמך משלים או ניסוח רפואי מדויק יותר.'
              : bodyAreaLabel
                ? `כדאי לוודא שיש תיעוד רפואי ברור ל-${bodyAreaLabel}.`
                : 'כדאי לבדוק אם נדרש מסמך תומך נוסף.'),
          sourceType: 'uploaded_document',
          sourceReferenceId: documentId,
          relatedDocumentIds: [documentId],
          relatedBodyMapEntryIds: [],
          relatedRegulationIds: leadingRegulation?.regulationId ? [leadingRegulation.regulationId] : [],
          confidence: confidencePercent / 100,
          confidencePercent,
          confidenceTone,
          bodyAreaLabel,
          legalRelevance: leadingRegulation?.title ? `ייתכן קשר ל-${leadingRegulation.title}` : 'טרם זוהתה תקנה קשורה באופן ברור',
          evidenceSource: doc.evidenceText || doc.findings || doc.summaryText || finding,
          explanation:
            bodyAreaLabel
              ? `המערכת זיהתה אזכור ל-${bodyAreaLabel} במסמך ${normalizeDocumentTitle(doc.title || doc.fileName)}.`
              : `המערכת זיהתה ניסוח רפואי חוזר במסמך ${normalizeDocumentTitle(doc.title || doc.fileName)}.`,
          linkedRegulations: matchedRegulations,
          linkedTasks: relatedTask ? [relatedTask] : [],
          createdByRuleId: relatedGap?.createdByRuleId || relatedTask?.createdByRuleId || '',
          nextActionText:
            leadingRegulation?.title
              ? `בדוק את הקשר בין הממצא לבין ${leadingRegulation.title}.`
              : 'בדוק אם כדאי לקשר את הממצא למפת הגוף או למסמך תומך נוסף.',
          document: doc,
        }
      })
      const primaryFinding = findings[0] || null
      const primaryMissingText =
        relatedGaps[0]?.title ||
        linkedTasks[0]?.title ||
        findings.find((item) => item.type !== 'STRONG')?.missingEvidence ||
        ''
      const checklistItems = [
        {
          id: `${documentId}-uploaded`,
          tone: 'success',
          text: `מסמך ${normalizeDocumentTitle(doc.title || doc.fileName || 'רפואי')} הועלה`,
        },
        ...(primaryFinding
          ? [
              {
                id: `${documentId}-finding`,
                tone: 'success',
                text: `זוהה ${primaryFinding.title}`,
              },
            ]
          : []),
        ...(primaryMissingText
          ? [
              {
                id: `${documentId}-missing`,
                tone: 'warning',
                text: primaryMissingText,
              },
            ]
          : []),
      ]

      return {
        id: documentId,
        document: doc,
        title: normalizeDocumentTitle(doc.title || doc.fileName || 'מסמך רפואי'),
        dateLabel: formatDateDisplay(doc.documentDate || doc.uploadedAt, '-'),
        sourceLabel: doc.source || 'לא צוין מקור',
        documentTypeLabel: doc.category || doc.type || 'מסמך רפואי',
        status: statusForDocument(doc),
        findings,
        linkedTasks,
        linkedRegulations,
        checklistItems,
      }
    })

    return {
      documents: sections,
      summary: {
        documentsCount: sections.length,
        findingsCount: sections.reduce((sum, section) => sum + section.findings.length, 0),
        reviewNeededCount: sections.filter((section) => section.status.tone === 'warning').length,
        analyzedCount: sections.filter((section) => section.status.label === 'נותח').length,
      },
    }
  }, [
    analysisData.documents,
    analysisData.regulationMatches,
    bodyMapDocs,
    processState.gaps,
    processState.tasks,
  ])

  const weeklyTasks = useMemo(() => {
    const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 }
    return [...processState.tasks]
      .filter((task) => isTaskActionable(task))
      .sort((a, b) => {
        const byPriority = (priorityOrder[a.priority] ?? 9) - (priorityOrder[b.priority] ?? 9)
        if (byPriority !== 0) return byPriority
        return String(a.dueDate || '').localeCompare(String(b.dueDate || ''))
      })
      .slice(0, 6)
  }, [processState.tasks])

  const activityLogItems = useMemo(() => {
    const docEvents = bodyMapDocs.slice(0, 8).map((doc) => ({
      id: `doc-${doc.id}`,
      type: 'מסמך',
      text: `הועלה מסמך: ${doc.title || 'מסמך רפואי'}`,
      at: doc.updatedAt || doc.createdAt || '',
    }))
    const symptomEvents = bodyJournal.slice(0, 8).map((entry) => ({
      id: `symptom-${entry.id}`,
      type: 'כאב',
      text: `עודכן כאב ב-${entry.bodyPart || 'אזור לא ידוע'} (${entry.symptomType || 'כאב'})`,
      at: entry.occurredAt || entry.updatedAt || entry.createdAt || '',
    }))
    const taskEvents = processState.tasks.slice(0, 8).map((task) => ({
      id: `task-${task.id}`,
      type: 'משימה',
      text: `${isTaskCompleted(task) ? 'הושלמה' : 'עודכנה'} משימה: ${task.title || 'משימה'}`,
      at: task.updatedAt || task.createdAt || '',
    }))

    return [...docEvents, ...symptomEvents, ...taskEvents]
      .sort((a, b) => Date.parse(b.at || '') - Date.parse(a.at || ''))
      .slice(0, 10)
  }, [bodyMapDocs, bodyJournal, processState.tasks])

  const worseningSignals = useMemo(() => {
    const byPart = new Map()
    bodyJournal
      .slice()
      .sort((a, b) => Date.parse(b.occurredAt || b.updatedAt || '') - Date.parse(a.occurredAt || a.updatedAt || ''))
      .forEach((entry) => {
        const key = String(entry.bodyPart || '').trim() || 'לא צוין'
        if (!byPart.has(key)) byPart.set(key, [])
        byPart.get(key).push(entry)
      })

    const signals = []
    byPart.forEach((entries, bodyPart) => {
      if (entries.length < 2) return
      const latest = entries[0]
      const previous = entries[1]
      const latestSeverity = Number(latest?.severity) || 0
      const prevSeverity = Number(previous?.severity) || 0
      if (latestSeverity - prevSeverity >= 2) {
        signals.push({
          bodyPart,
          latestSeverity,
          previousSeverity: prevSeverity,
          delta: latestSeverity - prevSeverity,
          latestAt: latest?.occurredAt || latest?.updatedAt || '',
          latestEntry: latest,
        })
      }
    })

    return signals.sort((a, b) => b.delta - a.delta).slice(0, 5)
  }, [bodyJournal])

  const bodyMapZoneItems = useMemo(() => {
    const regulationMatches = Array.isArray(analysisData.regulationMatches) ? analysisData.regulationMatches : []
    const openTasks = Array.isArray(processState.tasks)
      ? processState.tasks.filter((task) => isTaskActionable(task) && isTaskRuleBacked(task))
      : []
    const gaps = Array.isArray(processState.gaps) ? processState.gaps : []

    return BODY_ZONE_DEFINITIONS.map((zone) => {
      const entries = bodyJournal
        .filter((entry) => bodyZoneMatchesBodyPart(zone, entry.bodyPart))
        .sort((a, b) => (bodyJournalEntryTimestamp(b) || 0) - (bodyJournalEntryTimestamp(a) || 0))
      const latestEntry = entries[0] || null
      const entryIds = entries.map((entry) => entry.id)
      const entryDocumentIds = uniqueStringList(entries.flatMap((entry) => attachmentIdsByPrefix(entry.attachments, 'document')))
      const entryRegulationIds = uniqueStringList(entries.flatMap((entry) => attachmentIdsByPrefix(entry.attachments, 'regulation')))
      const supportingDocuments = bodyMapDocs
        .filter((doc) => entryDocumentIds.includes(doc.id) || bodyZoneMatchesText(zone, [
          doc.title,
          doc.category,
          doc.specialty,
          doc.summaryText,
          doc.findings,
          ...(Array.isArray(doc.medicalFindings) ? doc.medicalFindings : []),
          ...(Array.isArray(doc.detectedBodyAreas) ? doc.detectedBodyAreas : []),
        ].filter(Boolean).join(' ')))
        .sort((a, b) => (documentTimestamp(b) || 0) - (documentTimestamp(a) || 0))
      const documentIds = supportingDocuments.map((doc) => doc.id)
      const relatedRegulations = regulationMatches.filter((match) => {
        const regulationId = String(match.regulationId || match.id || '').trim()
        if (entryRegulationIds.includes(regulationId) || entryRegulationIds.includes(String(match.id || '').trim())) return true
        if ((match.relatedBodyMapEntryIds || []).some((id) => entryIds.includes(id))) return true
        if ((match.relatedDocumentIds || []).some((id) => documentIds.includes(id))) return true
        return bodyZoneMatchesText(zone, `${match.domainLabel || ''} ${match.regulationTitle || ''}`)
      })
      const zoneTasks = openTasks.filter((task) => {
        const references = toArray(task.sourceReferenceIds)
        return (
          entryIds.includes(task.relatedBodyMapEntryId) ||
          documentIds.includes(task.relatedDocumentId) ||
          references.some((id) => entryIds.includes(id) || documentIds.includes(id)) ||
          bodyZoneMatchesText(zone, `${task.title || ''} ${task.fullReason || ''} ${task.relatedEvidenceLabel || ''}`)
        )
      })
      const criticalGaps = gaps.filter((gap) => {
        if (String(gap.severity || '').toLowerCase() !== 'high') return false
        return (
          entryIds.includes(gap.relatedBodyMapEntryId) ||
          documentIds.includes(gap.relatedDocumentId) ||
          bodyZoneMatchesText(zone, `${gap.title || ''} ${gap.summary || ''} ${gap.missingEvidence || ''}`)
        )
      })

      const functionalSignals = entries.filter(
        (entry) =>
          String(entry.affectsFunction || '').trim() ||
          toArray(entry.functionalLimits).length > 0 ||
          /תפקוד|הליכה|עמידה|אחיזה|הרמה/.test(String(entry.note || '')),
      ).length
      const doctorWordingSignals =
        supportingDocuments.filter((doc) => doc.hasFunctionalDescription).length +
        entries.filter((entry) => String(entry.note || '').trim().length >= 28).length
      const evidenceScore =
        supportingDocuments.length * 2 +
        relatedRegulations.filter((item) => item.evidenceStrength === 'strong').length * 2 +
        relatedRegulations.filter((item) => item.evidenceStrength === 'medium').length +
        functionalSignals +
        doctorWordingSignals
      const evidenceStrength = entries.length === 0 ? 'none' : evidenceScore >= 6 ? 'strong' : evidenceScore >= 3 ? 'medium' : 'weak'
      const state =
        entries.length === 0
          ? 'none'
          : criticalGaps.length > 0 || zoneTasks.some((task) => ['high', 'critical'].includes(String(task.priority || '').toLowerCase()))
            ? 'critical'
            : evidenceStrength === 'strong' || evidenceStrength === 'medium'
              ? 'supported'
              : 'reported'

      return {
        ...zone,
        entries,
        latestEntry,
        supportingDocuments,
        relatedRegulations,
        zoneTasks,
        criticalGaps,
        evidenceStrength,
        state,
        linkedDocumentIds: entryDocumentIds,
        linkedRegulationIds: entryRegulationIds,
        documentsCount: supportingDocuments.length,
        regulationsCount: relatedRegulations.length,
        latestAt: latestEntry?.occurredAt || latestEntry?.updatedAt || '',
        symptomTags: uniqueStringList([
          ...(Array.isArray(latestEntry?.painQualities) ? latestEntry.painQualities : []),
          ...(Array.isArray(latestEntry?.neuroSymptoms) ? latestEntry.neuroSymptoms : []),
          latestEntry?.symptomType,
        ]).slice(0, 4),
        startedLabel: String(latestEntry?.timing || '').trim() || 'טרם צוין',
      }
    })
  }, [analysisData.regulationMatches, bodyJournal, bodyMapDocs, processState.gaps, processState.tasks])

  const selectedBodyZone = useMemo(() => {
    if (selectedBodyZoneId) {
      return bodyMapZoneItems.find((item) => item.id === selectedBodyZoneId) || null
    }
    if (selectedPart) {
      const byPart = bodyZoneByBodyPart(selectedPart)
      if (byPart) {
        return bodyMapZoneItems.find((item) => item.id === byPart.id) || null
      }
    }
    return null
  }, [bodyMapZoneItems, selectedBodyZoneId, selectedPart])

  const bodyMapVisibleZones = useMemo(
    () => bodyMapZoneItems.filter((zone) => zone.views?.[bodyMapView]),
    [bodyMapView, bodyMapZoneItems],
  )

  const activeClaimTrack = useMemo(() => {
    const candidates = [
      rightsTrack,
      wizardForm.claimTrack,
      bodyMapOnboarding?.claimTrack,
      profileSnapshot?.claimStatus,
      dashboardState.data?.claimTrack,
    ]
    for (const candidate of candidates) {
      const normalized = normalizeClaimTrack(candidate)
      if (normalized !== 'not_started') return normalized
    }
    return 'not_started'
  }, [
    rightsTrack,
    wizardForm.claimTrack,
    bodyMapOnboarding?.claimTrack,
    profileSnapshot?.claimStatus,
    dashboardState.data?.claimTrack,
  ])

  const doctorPrepScreenData = useMemo(() => {
    const documents = [...bodyMapDocs].sort((a, b) => (documentTimestamp(b) || 0) - (documentTimestamp(a) || 0))
    const regulationMatches = Array.isArray(analysisData.regulationMatches) ? analysisData.regulationMatches : []
    const openTasks = Array.isArray(processState.tasks)
      ? processState.tasks.filter((task) => isTaskActionable(task) && isTaskRuleBacked(task))
      : []
    const gaps = Array.isArray(processState.gaps) ? processState.gaps : []
    const report = buildDoctorVisitReport({
      entries: bodyJournal,
      documents,
      profile: profileSnapshot,
      userName: authUser?.name || '',
      claimTrack: activeClaimTrack,
      periodDays: doctorReportPeriodDays,
      specialtyChoice: doctorReportSpecialty,
    })
    const summary = report?.summary || {}
    const selectedSpecialty = report?.selectedSpecialty || { label: 'רופא מטפל' }

    const doctorPrompts = uniqueStringList([
      ...documents.flatMap((doc) => (Array.isArray(doc.doctorPrepPrompts) ? doc.doctorPrepPrompts : [])),
      ...gaps
        .filter((gap) => ['high', 'medium'].includes(String(gap.severity || '').toLowerCase()))
        .map((gap) => `בקש/י מהרופא להתייחס במפורש ל: ${gap.suggestedAction || gap.title}`),
      ...openTasks
        .filter((task) => /רופא|בדיקה|מסמך|תפקוד|תחושה|כוח/.test(String(`${task.title || ''} ${task.shortDescription || ''}`)))
        .map((task) => taskActionText(task)),
    ]).slice(0, 8)

    const missingItems = uniqueStringList([
      ...gaps.map((gap) => gap.title || gap.suggestedAction || ''),
      ...regulationMatches.flatMap((match) => (Array.isArray(match.missingItems) ? match.missingItems : [])),
      ...openTasks.map((task) => task.title || ''),
    ]).slice(0, 6)

    const strongestDocuments = documents
      .filter((doc) => documentTrustState(doc).tone === 'success' || documentEvidenceStrengthLabel(doc.evidenceStrength) === 'חזק')
      .slice(0, 4)

    const strongRegulations = regulationMatches
      .filter((match) => String(match.evidenceStrength || '').toLowerCase() === 'strong')
      .slice(0, 4)

    const functionalSignals = uniqueStringList([
      ...documents.flatMap((doc) => (Array.isArray(doc.functionalImpact) ? doc.functionalImpact : [])),
      ...bodyJournal.flatMap((entry) => [
        ...(Array.isArray(entry.functionalLimits) ? entry.functionalLimits : []),
        ...splitMultiValueText(entry.affectsFunction),
      ]),
    ]).slice(0, 6)

    const openingStatementParts = [
      `אני מגיע/ה כדי לעשות סדר רפואי סביב ${selectedSpecialty.label}.`,
      summary.topBodyParts?.length
        ? `האזור המרכזי שמפריע לי הוא ${summary.topBodyParts.map((item) => item.label).slice(0, 2).join(' ו')}.`
        : '',
      summary.topSymptoms?.length
        ? `התסמינים שחוזרים אצלי הם ${summary.topSymptoms.map((item) => item.label).slice(0, 3).join(', ')}.`
        : '',
      functionalSignals.length > 0
        ? `זה משפיע לי בפועל על ${functionalSignals.slice(0, 3).join(', ')}.`
        : '',
      summary.trendLabel ? `בחודשים האחרונים המגמה היא ${summary.trendLabel}.` : '',
    ].filter(Boolean)

    const speakToDoctor = uniqueStringList([
      ...(Array.isArray(summary.focusBullets) ? summary.focusBullets : []),
      summary.topSymptoms?.length
        ? `חשוב להסביר שהתסמינים המרכזיים הם ${summary.topSymptoms.map((item) => item.label).slice(0, 3).join(', ')} ולא רק לומר "כואב לי".`
        : '',
      functionalSignals.length > 0
        ? `חשוב לתאר איך זה משפיע על תפקוד יומיומי: ${functionalSignals.slice(0, 3).join(', ')}.`
        : '',
    ]).slice(0, 6)

    const askDoctorToWrite = uniqueStringList([
      ...doctorPrompts,
      summary.topBodyParts?.length
        ? `בקש/י מהרופא לציין במפורש באילו איברים קיימת המגבלה: ${summary.topBodyParts.map((item) => item.label).slice(0, 3).join(', ')}.`
        : '',
      summary.maxSeverity > 0
        ? `בקש/י לתאר את חומרת הכאב או ההגבלה, כולל עוצמה ותדירות, ולא רק אבחנה כללית.`
        : '',
      functionalSignals.length > 0
        ? `בקש/י מהרופא לקשור בין הממצא הרפואי לבין הפגיעה בפעולות יום־יום: ${functionalSignals.slice(0, 2).join(', ')}.`
        : '',
    ]).slice(0, 6)

    const regulationSupport = uniqueStringList([
      ...strongRegulations.map((item) => {
        const regulationName = item.regulationTitle || item.domainLabel || item.id
        const regulationRef = item.regulationId || item.id
        return `יש בתיק התאמה ראשונית ל${regulationRef}: ${regulationName}. כדאי שהרופא יתאר ממצא רפואי + הגבלה תפקודית שתומכים בזה.`
      }),
      ...regulationMatches
        .filter((match) => Array.isArray(match.missingItems) && match.missingItems.length > 0)
        .slice(0, 2)
        .map((match) => {
          const regulationName = match.regulationTitle || match.domainLabel || match.id
          return `ביחס ל${regulationName}, עדיין חסר: ${(match.missingItems || []).slice(0, 2).join(', ')}.`
        }),
    ]).slice(0, 5)

    return {
      report,
      doctorPrompts,
      missingItems,
      strongestDocuments,
      strongRegulations,
      functionalSignals,
      openingStatement: openingStatementParts.join(' '),
      speakToDoctor,
      askDoctorToWrite,
      regulationSupport,
      empty: documents.length === 0 && bodyJournal.length === 0,
    }
  }, [
    activeClaimTrack,
    analysisData.regulationMatches,
    authUser?.name,
    bodyJournal,
    bodyMapDocs,
    doctorReportPeriodDays,
    doctorReportSpecialty,
    processState.gaps,
    processState.tasks,
    profileSnapshot,
  ])

  const reportedBodyZones = useMemo(() => {
    const stateRank = { critical: 0, reported: 1, supported: 2, none: 3 }
    return bodyMapZoneItems
      .filter((zone) => zone.entries.length > 0)
      .sort((a, b) => {
        const byState = (stateRank[a.state] ?? 9) - (stateRank[b.state] ?? 9)
        if (byState !== 0) return byState
        return (bodyJournalEntryTimestamp(b.latestEntry) || 0) - (bodyJournalEntryTimestamp(a.latestEntry) || 0)
      })
  }, [bodyMapZoneItems])

  const recentBodyHistory = useMemo(
    () =>
      [...bodyJournal]
        .sort((a, b) => (bodyJournalEntryTimestamp(b) || 0) - (bodyJournalEntryTimestamp(a) || 0))
        .slice(0, 6),
    [bodyJournal],
  )

  const regulationScreenData = useMemo(() => {
    const regulationMatches = Array.isArray(analysisData.regulationMatches) ? analysisData.regulationMatches : []
    const openTasks = Array.isArray(processState.tasks) ? processState.tasks.filter((task) => isTaskActionable(task)) : []
    const gaps = Array.isArray(processState.gaps) ? processState.gaps : []
    const engineRefs = Array.isArray(analysisData.engine?.references) ? analysisData.engine.references : []
    const cardsByKey = new Map()

    regulationMatches.forEach((match) => {
      const relatedDocumentIds = uniqueStringList(match.relatedDocumentIds || [])
      const relatedBodyMapEntryIds = uniqueStringList(match.relatedBodyMapEntryIds || [])
      const relatedDocs = bodyMapDocs.filter((doc) => relatedDocumentIds.includes(doc.id))
      const relatedEntries = bodyJournal.filter((entry) => relatedBodyMapEntryIds.includes(entry.id))
      const bodyAreas = uniqueStringList([
        ...relatedEntries.map((entry) => entry.bodyPart),
        ...relatedDocs.flatMap((doc) => (Array.isArray(doc.detectedBodyAreas) ? doc.detectedBodyAreas : [])),
      ])
      const canonicalKey = [
        String(match.regulationId || match.id || '').trim(),
        normalizeAnalysisKey(bodyAreas.join('|')),
        normalizeAnalysisKey(relatedDocumentIds.sort().join('|')),
      ]
        .filter(Boolean)
        .join('::')

      const existing = cardsByKey.get(canonicalKey) || {
        id: canonicalKey || String(match.id || match.regulationId || match.regulationTitle || Math.random()),
        regulationId: String(match.regulationId || '').trim(),
        title: match.regulationTitle || match.domainLabel || 'תקנה רלוונטית',
        category: match.domainLabel || 'כללי',
        authority: match.authority || 'shared',
        description: match.description || '',
        sourceTitle: match.sourceTitle || 'מאגר תקנות פנימי',
        sourceUrl: match.sourceUrl || '',
        evidenceStrength: match.evidenceStrength || 'weak',
        matchLevel: match.matchLevel || 'possible',
        confidence: Number(match.confidence || 0),
        requiredDocuments: [],
        missingRequiredDocuments: [],
        missingItems: [],
        severityLevel: String(match.severityLevel || '').trim(),
        severityMapping: match.severityMapping || {},
        nextAction: match.nextAction || '',
        documentIds: [],
        bodyEntryIds: [],
        bodyAreas: [],
        reasons: [],
        references: [],
      }

      existing.documentIds = uniqueStringList([...existing.documentIds, ...relatedDocumentIds])
      existing.bodyEntryIds = uniqueStringList([...existing.bodyEntryIds, ...relatedBodyMapEntryIds])
      existing.bodyAreas = uniqueStringList([...existing.bodyAreas, ...bodyAreas])
      existing.sourceUrl = existing.sourceUrl || match.sourceUrl || ''
      existing.requiredDocuments = uniqueStringList([...existing.requiredDocuments, ...toArray(match.requiredDocuments)])
      existing.missingRequiredDocuments = uniqueStringList([...existing.missingRequiredDocuments, ...toArray(match.missingRequiredDocuments)])
      existing.missingItems = uniqueStringList([...existing.missingItems, ...toArray(match.missingItems)])
      existing.severityLevel = existing.severityLevel || String(match.severityLevel || '').trim()
      existing.nextAction = existing.nextAction || match.nextAction || ''
      existing.references = [...existing.references, match]
      existing.reasons = uniqueStringList([
        ...existing.reasons,
        ...engineRefs
          .filter(
            (ref) =>
              String(ref.regulationId || '').trim() === String(match.regulationId || '').trim() ||
              String(ref.regulationTitle || '').trim() === String(match.regulationTitle || '').trim(),
          )
          .map((ref) =>
            [
              ref.documentTitle ? `זוהה מסמך "${ref.documentTitle}"` : '',
              ref.sourceCategory ? `בתחום ${ref.sourceCategory}` : '',
              ref.regulationTitle ? `שעשוי להיות רלוונטי ל-${ref.regulationTitle}` : '',
            ]
              .filter(Boolean)
              .join(' '),
          ),
      ])

      if (match.evidenceStrength === 'strong' || existing.evidenceStrength === 'strong') {
        existing.evidenceStrength = 'strong'
      } else if (match.evidenceStrength === 'medium' || existing.evidenceStrength === 'medium') {
        existing.evidenceStrength = 'medium'
      } else {
        existing.evidenceStrength = 'weak'
      }
      if (match.matchLevel === 'exact' || existing.matchLevel === 'exact') {
        existing.matchLevel = 'exact'
      } else if (match.matchLevel === 'partial' || existing.matchLevel === 'partial') {
        existing.matchLevel = 'partial'
      } else {
        existing.matchLevel = 'possible'
      }
      existing.confidence = Math.max(existing.confidence, Number(match.confidence || 0))
      cardsByKey.set(canonicalKey, existing)
    })

    const cards = [...cardsByKey.values()]
      .map((item) => {
        const supportingDocuments = bodyMapDocs.filter((doc) => item.documentIds.includes(doc.id))
        const relatedEntries = bodyJournal.filter((entry) => item.bodyEntryIds.includes(entry.id))
        const linkedTasks = openTasks.filter((task) => {
          const sourceIds = toArray(task.sourceReferenceIds)
          return (
            String(task.relatedRegulationId || '').trim() === item.regulationId ||
            String(task.sourceReferenceId || '').trim() === item.regulationId ||
            sourceIds.includes(item.regulationId) ||
            sourceIds.includes(item.id) ||
            String(task.regulationHint || '').includes(item.title)
          )
        })
        const linkedGaps = gaps.filter((gap) => {
          const sourceIds = toArray(gap.sourceReferenceIds)
          return (
            String(gap.relatedRegulationId || '').trim() === item.regulationId ||
            sourceIds.includes(item.regulationId) ||
            sourceIds.includes(item.id) ||
            String(`${gap.title || ''} ${gap.summary || ''}`).includes(item.title)
          )
        })
        const missingEvidence =
          linkedGaps[0]?.title ||
          linkedTasks[0]?.title ||
          item.missingItems[0] ||
          (supportingDocuments.length === 0
            ? 'עדיין אין מסמך רפואי מקושר לסעיף זה'
            : item.evidenceStrength === 'weak'
              ? 'נדרש מסמך רפואי נוסף או ניסוח מדויק יותר לחיזוק ההתאמה'
              : 'לא זוהו פערים מהותיים כרגע')
        const evidenceSummary =
          supportingDocuments.length > 0 ? 'ראיות רפואיות תומכות' : 'התאמה ראשונית המבוססת על ניתוח פנימי בלבד'
        const matchPercent =
          item.matchLevel === 'exact'
            ? Math.max(82, Math.round(item.confidence * 100) || 88)
            : item.matchLevel === 'partial'
              ? Math.max(54, Math.round(item.confidence * 100) || 67)
              : Math.max(28, Math.round(item.confidence * 100) || 38)

        return {
          ...item,
          supportingDocuments,
          relatedEntries,
          linkedTasks,
          linkedGaps,
          missingEvidence,
          evidenceSummary,
          matchPercent,
          matchLevelLabel:
            item.matchLevel === 'exact' ? 'התאמה מדויקת' : item.matchLevel === 'partial' ? 'התאמה חלקית' : 'התאמה אפשרית',
          bodyAreaLabel: item.bodyAreas[0] || relatedEntries[0]?.bodyPart || '',
          explanation:
            item.reasons[0] ||
            [
              item.bodyAreas[0] ? `זוהתה פגיעה באזור ${item.bodyAreas[0]}` : '',
              supportingDocuments[0]?.title ? `במסמך "${supportingDocuments[0].title}"` : '',
              item.title ? `והיא עשויה להיות רלוונטית ל-${item.title}` : '',
            ]
              .filter(Boolean)
              .join(' '),
        }
      })
      .sort((a, b) => b.matchPercent - a.matchPercent)

    return {
      cards,
      summary: {
        regulationsCount: cards.length,
        supportingEvidenceCount: new Set(cards.flatMap((card) => card.supportingDocuments.map((doc) => doc.id))).size,
        openGapsCount: cards.filter(
          (card) =>
            card.linkedTasks.length > 0 ||
            card.linkedGaps.length > 0 ||
            card.supportingDocuments.length === 0 ||
            card.evidenceStrength === 'weak',
        ).length,
      },
    }
  }, [analysisData.engine?.references, analysisData.regulationMatches, bodyJournal, bodyMapDocs, processState.gaps, processState.tasks])

  function normalizeSpeechText(text) {
    return String(text || '')
      .replace(/[🟢🟡🔴✅❌⚠️📄🎯]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  }

  function speakAssistantText(text) {
    if (simulationChannelRef.current !== 'voice' || typeof window === 'undefined' || !window.speechSynthesis) return
    const cleanText = normalizeSpeechText(text)
    if (!cleanText) return

    const utterance = new SpeechSynthesisUtterance(cleanText)
    utterance.lang = 'he-IL'
    utterance.rate = 0.95
    utterance.pitch = 1

    const voices = window.speechSynthesis.getVoices()
    const hebrewVoice = voices.find((voice) => String(voice.lang || '').toLowerCase().startsWith('he'))
    if (hebrewVoice) utterance.voice = hebrewVoice
    utterance.onend = () => {
      if (simulationChannelRef.current !== 'voice') return
      if (!voiceSupported) return
      if (simulationBusyRef.current || voiceListeningRef.current) return
      setTimeout(() => {
        if (simulationChannelRef.current === 'voice' && !simulationBusyRef.current) {
          startVoiceCapture()
        }
      }, 220)
    }

    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(utterance)
  }

  const processFlow = useMemo(() => {
    const docsTarget = 6
    const bodyTarget = 5
    const collectionDone = processState.docCount >= docsTarget
    const symptomsDone = processState.bodyEntryCount >= bodyTarget
    const regulationsDone = processState.coveredCategoryCount >= 2
    const draftDone = processState.docCount >= 3 && processState.openTaskCount <= 3
    const submitted =
      processState.processStage === 'after_first_committee' || processState.processStage === 'after_appeal'
    const followupDone = processState.openTaskCount === 0 && processState.docCount > 0

    return [
      {
        id: 'collect',
        title: 'איסוף מסמכים',
        complete: collectionDone,
        summary: `יש ${processState.docCount} מסמכים בתיק`,
        missing: collectionDone ? 'השלב הושלם' : `חסרים לפחות ${Math.max(0, docsTarget - processState.docCount)} מסמכים`,
        next: 'העלה מסמכי MRI/CT/סיכום מומחה עדכניים',
      },
      {
        id: 'symptoms',
        title: 'תיעוד פגיעות ותסמינים',
        complete: symptomsDone,
        summary: `יש ${processState.bodyEntryCount} תיעודי תסמינים`,
        missing: symptomsDone ? 'השלב הושלם' : 'אין מספיק רצף תיעוד לתמיכה בוועדה',
        next: 'מלא לפחות 5 רשומות תסמינים לפי אזור ועוצמה',
      },
      {
        id: 'regulations',
        title: 'התאמה לתקנות',
        complete: regulationsDone,
        summary: `זוהו ${processState.coveredCategoryCount} תחומים מכוסים`,
        missing: regulationsDone ? 'יש כיסוי ראשוני לתקנות' : 'עדיין חסר כיסוי לסעיפי תקנות מרכזיים',
        next: 'הרץ ניתוח מסמכים ובדוק סעיפים אפורים',
      },
      {
        id: 'draft',
        title: 'טיוטת מכתב והכנה',
        complete: draftDone,
        summary: `${processState.openTaskCount} משימות פתוחות`,
        missing: draftDone ? 'יש בסיס מוכן לטיוטה' : 'יש יותר מדי פערים פתוחים לפני טיוטה מסודרת',
        next: 'סגור משימות קריטיות לפני יצירת מסמך הגשה',
      },
      {
        id: 'submit',
        title: 'הגשה / ועדה',
        complete: submitted,
        summary: submitted ? 'השלב נמצא אחרי ועדה/ערעור' : 'לפני ועדה/הגשה',
        missing: submitted ? 'השלב הושלם' : 'טרם בוצעה הגשה מלאה או ועדה',
        next: 'הכן חבילת ועדה מלאה ושלח בזמן',
      },
      {
        id: 'follow',
        title: 'מעקב ועדכונים',
        complete: followupDone,
        summary: `משימות פתוחות: ${processState.openTaskCount}`,
        missing: followupDone ? 'אין פערים פתוחים כרגע' : 'נדרש מעקב פעיל אחרי תוצאות והשלמות',
        next: 'עבור על משימות השבוע והגדר תזכורות',
      },
    ]
  }, [processState])

  const processCompletionPercent = useMemo(() => {
    const done = processFlow.filter((step) => step.complete).length
    return Math.round((done / processFlow.length) * 100)
  }, [processFlow])

  const sidebarProgressPercent = useMemo(() => {
    const documentsRatio = Math.min(Number(processState.docCount || 0) / 6, 1)
    const bodyRatio = Math.min(Number(processState.bodyEntryCount || 0) / 5, 1)
    const regulationMatchesCount = Number(processState.caseState?.strongMatchesCount || 0) + Number(processState.caseState?.weakMatchesCount || 0)
    const regulationRatio = Math.min(regulationMatchesCount / 3, 1)
    const completedTasksCount = Number(
      processState.caseState?.completedTasksCount ||
        (Array.isArray(processState.tasks) ? processState.tasks.filter((task) => isTaskCompleted(task)).length : 0),
    )
    const openTasksCount = Number(
      processState.caseState?.openTasksCount ||
        (Array.isArray(processState.tasks) ? processState.tasks.filter((task) => isTaskActionable(task)).length : 0),
    )
    const tasksRatio = completedTasksCount + openTasksCount > 0 ? completedTasksCount / (completedTasksCount + openTasksCount) : 0
    return Math.round(((documentsRatio + bodyRatio + regulationRatio + tasksRatio) / 4) * 100)
  }, [processState])
  const sidebarCollapsedDesktop = !navDrawerOpen && !isMobileSidebarViewport

  async function apiFetch(path, options = {}) {
    const { timeoutMs = 15000, ...restOptions } = options
    const headers = new Headers(options.headers || {})
    if (authUser?.id) headers.set('x-case-prep-user-id', authUser.id)
    if (restOptions.body && !headers.has('Content-Type') && !(restOptions.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json')
    }

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs)
    let response
    try {
      response = await fetch(path, { ...restOptions, headers, signal: controller.signal })
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw new Error(JSON.stringify({ error: 'timeout', message: 'הבקשה לקחה יותר מדי זמן. נסה שוב בעוד רגע.' }))
      }
      throw error
    } finally {
      window.clearTimeout(timeoutId)
    }
    if (!response.ok) {
      const text = await response.text()
      throw new Error(text || `HTTP ${response.status}`)
    }
    if (response.status === 204) return null
    return response.json()
  }

  async function apiFetchWithFallback(paths, options = {}) {
    const orderedPaths = Array.isArray(paths) ? paths.filter(Boolean) : []
    let lastError = null

    for (const path of orderedPaths) {
      try {
        return await apiFetch(path, options)
      } catch (error) {
        lastError = error
      }
    }

    throw lastError instanceof Error ? lastError : new Error('request failed')
  }

  useEffect(() => {
    let active = true

    if (isPublicReviewMode) {
      setAuthError('')
      setAuthStatus('')
      setAuthUser((prev) => prev || { ...PUBLIC_REVIEW_USER })
      setAuthLoading(false)
      return undefined
    }

    if (!isSupabaseConfigured || !supabase) {
      setAuthError('Supabase Auth לא מוגדר. בדוק .env.local (URL + Publishable Key).')
      setAuthLoading(false)
      return undefined
    }

    setAuthStatus('טוען סשן...')
    setAuthError('')

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return
        if (error) setAuthError(error.message)
        setAuthUser(mapSupabaseUser(data.session?.user || null))
      })
      .finally(() => {
        if (!active) return
        setAuthLoading(false)
        setAuthStatus('')
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      setAuthUser(mapSupabaseUser(session?.user || null))
      setAuthLoading(false)
      setAuthStatus('')
      setAuthError('')
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [isPublicReviewMode])

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const scopedKey = getUserSettingsStorageKey(authUser?.id || 'anonymous')
      const raw =
        window.localStorage.getItem(scopedKey) ||
        window.localStorage.getItem(USER_SETTINGS_STORAGE_KEY) ||
        window.localStorage.getItem(LEGACY_USER_SETTINGS_STORAGE_KEY)
      if (!raw) return
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object') return
      setUserSettings((prev) => ({ ...prev, ...parsed }))
    } catch {
      // Keep defaults if localStorage is unavailable or corrupted.
    }
  }, [authUser?.id])

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      const scopedKey = getUserSettingsStorageKey(authUser?.id || 'anonymous')
      window.localStorage.setItem(scopedKey, JSON.stringify(userSettings))
    } catch {
      // Best-effort persistence.
    }
  }, [authUser?.id, userSettings])

  useEffect(() => {
    if (typeof document === 'undefined') return
    document.documentElement.lang = currentLanguage
    document.documentElement.dir = currentDirection
    document.body.dir = currentDirection
    document.body.lang = currentLanguage
  }, [currentDirection, currentLanguage])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const SpeechRecognitionApi = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognitionApi) {
      setVoiceSupported(false)
      setVoiceDetectionDone(true)
      return undefined
    }

    setVoiceSupported(true)
    setVoiceDetectionDone(true)
    const recognition = new SpeechRecognitionApi()
    recognition.lang = getLanguageMeta(currentLanguage).speechLocale
    recognition.interimResults = true
    recognition.continuous = false
    recognition.maxAlternatives = 1

    recognition.onstart = () => {
      setVoiceListening(true)
      setVoiceError('')
    }
    recognition.onend = () => {
      setVoiceListening(false)
    }
    recognition.onerror = (event) => {
      setVoiceListening(false)
      const errorCode = String(event?.error || '')
      if (errorCode === 'not-allowed' || errorCode === 'service-not-allowed') {
        setVoiceError('אין הרשאת מיקרופון בדפדפן. אפשר לעבור לצ׳אט פתוח ולהמשיך מייד.')
        return
      }
      if (errorCode === 'audio-capture') {
        setVoiceError('לא זוהה מיקרופון פעיל. אפשר לעבור לצ׳אט פתוח ולהמשיך.')
        return
      }
      setVoiceError('לא הצלחנו להאזין כרגע למיקרופון. אפשר להקליד כרגיל או לעבור לצ׳אט פתוח.')
    }
    recognition.onresult = (event) => {
      let transcript = ''
      let finalTranscript = ''
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const part = event.results[index][0]?.transcript || ''
        transcript += part
        if (event.results[index].isFinal) {
          finalTranscript += `${part} `
        }
      }
      const normalizedTranscript = transcript.trim()
      setSimulationInput(normalizedTranscript)

      const normalizedFinal = finalTranscript.trim()
      if (
        normalizedFinal &&
        simulationChannelRef.current === 'voice' &&
        !simulationBusyRef.current &&
        normalizedFinal !== lastSubmittedVoiceAnswerRef.current
      ) {
        lastSubmittedVoiceAnswerRef.current = normalizedFinal
        void submitSimulationAnswerRef.current?.(normalizedFinal)
      }
    }

    recognitionRef.current = recognition

    return () => {
      try {
        recognition.stop()
      } catch {
        // noop
      }
      recognitionRef.current = null
    }
  }, [])

  useEffect(() => {
    if (recognitionRef.current) {
      recognitionRef.current.lang = getLanguageMeta(currentLanguage).speechLocale
    }
  }, [currentLanguage])

  useEffect(() => {
    if (!authUser?.id) return

    if (isPublicReviewMode) {
      const forceIntroPreview = shouldForceIntroPreview()
      setSetupLoading(false)
      setRequiresIntro(forceIntroPreview)
      setIntroStage('product')
      setWizardStep(1)
      setWizardForm((prev) => ({
        ...prev,
        claimantName: prev.claimantName || PUBLIC_REVIEW_USER.name,
      }))
      return
    }

    let active = true
    setSetupLoading(true)
    const forceIntroPreview = shouldForceIntroPreview()

    Promise.all([
      apiFetch('/api/profile').catch(() => ({})),
      apiFetch('/api/onboarding').catch(() => ({})),
    ])
      .then(([profileData, onboardingData]) => {
        if (!active) return
        setProfileSnapshot(profileData || null)

        const completed = Boolean(onboardingData?.completed)
        const needsIntro = !completed

        setRequiresIntro(forceIntroPreview ? true : needsIntro)
        setIntroStage(forceIntroPreview ? 'product' : (Number(onboardingData?.currentStep) || 1) <= 1 ? 'product' : 'wizard')

        setWizardForm((prev) => ({
          ...prev,
          claimantName: profileData?.claimantName || authUser.name || '',
          idNumber: onboardingData?.idNumber || '',
          birthDate: onboardingData?.birthDate || '',
          maritalStatus: onboardingData?.maritalStatus || '',
          childrenCount:
            onboardingData?.childrenCount === null || onboardingData?.childrenCount === undefined
              ? ''
              : String(onboardingData.childrenCount),
          familySupport:
            profileData?.hasFamilySupport === true
              ? 'yes'
              : profileData?.hasFamilySupport === false
                ? 'no'
                : '',
          city: onboardingData?.city || '',
          employmentStatus: onboardingData?.employmentStatus || '',
          claimTrack: normalizeOnboardingTrackChoice(onboardingData?.claimTrack),
          processStage: onboardingData?.processStage || '',
          injuryTypes: Array.isArray(onboardingData?.injuryTypes) ? onboardingData.injuryTypes : [],
          injuryDate: profileData?.injuryDate || '',
          functionalDifficulties: Array.isArray(onboardingData?.functionalDifficulties)
            ? onboardingData.functionalDifficulties
            : [],
          dailyDifficultyLevel: Number(onboardingData?.dailyDifficultyLevel) || 5,
        }))

        const persistedStep = Number(onboardingData?.currentStep) || 2
        setWizardStep(forceIntroPreview ? 1 : Math.max(1, Math.min(4, persistedStep - 1)))
      })
      .catch(() => {
        if (!active) return
        setRequiresIntro(true)
        setIntroStage('product')
      })
      .finally(() => {
        if (!active) return
        setSetupLoading(false)
      })

    return () => {
      active = false
    }
  }, [authUser?.id, isPublicReviewMode])

  useEffect(() => {
    if (!authUser?.id || requiresIntro) return

    if (activePage === 'pain') {
      setBodyMapAdvanced(true)
    }

    if (activePage === 'committeePrep') {
      void Promise.all([loadCommitteePrepData(), loadProcessData(), loadAnalysisData(), loadDashboardData()])
    }
    if (activePage === 'knowledge') {
      void loadKnowledgeBase('')
    }
    if (activePage === 'rights') {
      void loadRightsData(activeClaimTrack)
      if ((analysisData.engine?.references || []).length === 0) {
        void runAnalysis().catch(() => null)
      }
    }
    if (activePage === 'body' || activePage === 'pain' || activePage === 'documents') {
      void loadBodyJournal()
      void loadBodyMapSupportData()
    }
  }, [activePage, authUser?.id, requiresIntro, activeClaimTrack])

  useEffect(() => {
    if (!authUser?.id || requiresIntro) return
    void Promise.all([loadDashboardData(), loadProcessData(), loadAnalysisData(), loadBodyMapSupportData(), loadBodyJournal()])
  }, [authUser?.id, requiresIntro, activeClaimTrack])

  useEffect(() => {
    if (!documentsActionFeedback) return
    const timer = setTimeout(() => setDocumentsActionFeedback(''), 5000)
    return () => clearTimeout(timer)
  }, [documentsActionFeedback])

  useEffect(() => {
    if (!voiceDetectionDone) return
    if (voiceSupported) return
    if (simulationChannel !== 'voice') return
    setSimulationChannel('chat')
    setSimulationError('מצב קול לא נתמך בדפדפן זה. עברנו אוטומטית לצ׳אט פתוח.')
  }, [voiceDetectionDone, voiceSupported, simulationChannel])

  useEffect(() => {
    simulationModeRef.current = simulationMode
  }, [simulationMode])

  useEffect(() => {
    simulationChannelRef.current = simulationChannel
  }, [simulationChannel])

  useEffect(() => {
    simulationBusyRef.current = simulationBusy
  }, [simulationBusy])

  useEffect(() => {
    voiceListeningRef.current = voiceListening
  }, [voiceListening])

  useEffect(() => {
    if (simulationChannel !== 'voice') return
    const lastAssistant = [...simulationMessages].reverse().find((message) => message.role === 'assistant')
    if (!lastAssistant?.text) return
    if (lastSpokenAssistantTextRef.current === lastAssistant.text) return
    lastSpokenAssistantTextRef.current = lastAssistant.text
    speakAssistantText(lastAssistant.text)
  }, [simulationMessages, simulationChannel])

  useEffect(() => {
    if (simulationChannel === 'voice') {
      lastSpokenAssistantTextRef.current = ''
      return
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
    stopVoiceCapture()
  }, [simulationChannel])

  useEffect(() => {
    if (rightsTrack !== 'not_started') return
    if (activeClaimTrack === 'not_started') return
    setRightsTrack(activeClaimTrack)
  }, [rightsTrack, activeClaimTrack])

  useEffect(() => {
    if (knowledgeView === 'sources' || knowledgeView === 'search' || knowledgeView === 'updates') return
    setKnowledgeView('search')
  }, [knowledgeView])

  useEffect(() => {
    const normalizedTrack = normalizeClaimTrack(activeClaimTrack)
    const allowed =
      normalizedTrack === 'idf'
        ? ['idf']
        : normalizedTrack === 'btl'
          ? ['btl']
          : ['idf', 'btl']
    if (knowledgeSourceFilter === 'all' || allowed.includes(knowledgeSourceFilter)) return
    setKnowledgeSourceFilter('all')
  }, [activeClaimTrack, knowledgeSourceFilter])

  useEffect(() => {
    if (!navDrawerOpen) return
    const handleEscape = (event) => {
      if (event.key !== 'Escape') return
      closeNavDrawer()
    }
    window.addEventListener('keydown', handleEscape)
    return () => {
      window.removeEventListener('keydown', handleEscape)
    }
  }, [navDrawerOpen])

  useEffect(() => {
    if (!authUser?.id || requiresIntro || !selectedPart) {
      setBodyMapRegulation({ loading: false, item: null, items: [], query: '' })
      return
    }

    let active = true
    const query = regulationLookupQuery || selectedPart
    setBodyMapRegulation({ loading: true, item: null, items: [], query })
    apiFetch(`/api/regulations/local/search?q=${encodeURIComponent(query)}&limit=8`)
      .then((result) => {
        if (!active) return
        const hits = Array.isArray(result?.results) ? result.results : []
        setBodyMapRegulation({
          loading: false,
          item: hits[0] || null,
          items: hits,
          query,
        })
      })
      .catch(() => {
        if (!active) return
        setBodyMapRegulation({ loading: false, item: null, items: [], query })
      })

    return () => {
      active = false
    }
  }, [authUser?.id, requiresIntro, selectedPart, regulationLookupQuery])

  async function signInWithGoogle() {
    if (!supabase) return
    setAuthError('')
    setAuthStatus('מעביר להתחברות Google...')

    try {
      await fetch('/api/auth/google', { method: 'POST' })
    } catch {
      // best effort only
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${(import.meta.env.VITE_APP_URL || window.location.origin).replace(/\/$/, '')}/`,
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    })
    if (error) {
      setAuthError(error.message)
      setAuthStatus('')
    }
  }

  async function signOut() {
    if (isPublicReviewMode) {
      if (typeof window !== 'undefined') {
        const next = new URL(window.location.href)
        next.searchParams.delete('preview')
        next.searchParams.delete('public')
        window.location.href = next.toString()
      }
      return
    }

    if (supabase) {
      const { error } = await supabase.auth.signOut()
      if (error) {
        setAuthError(error.message)
        return
      }
    }
    setAuthUser(null)
    setRequiresIntro(false)
    setIntroStage('product')
    setIntroBusy(false)
    setIntroError('')
    setProfileSnapshot(null)
    setDashboardState({
      loading: false,
      error: '',
      data: null,
      domainsBreakdown: [],
    })
    setAuthStatus('')
    setActivePage('dashboard')
    setSimulationMessages([])
    setSimulationReferences([])
    setSimulationSessionId('')
    setSimulationMode('open')
    setSimulationChannel('voice')
    setSimulationError('')
    setSimulationInput('')
    setVoiceListening(false)
    setVoiceError('')
    setKnowledgeView('search')
    setKnowledgeSourceFilter('all')
    setRightsLoading(false)
    setRightsBusy(false)
    setRightsError('')
    setRightsTrack('not_started')
    setRightsPercentInput('')
    setRightsCatalogGroups({ idf: [], btl: [], shared: [] })
    setRightsCalculation(null)
    setDocumentUploadFiles([])
    setCommitteePrepTab('simulation')
    setTasksActionFeedback('')
    setTasksPriorityFilter('all')
    setTasksCategoryFilter('all')
    setTasksStatusFilter('open')
    setCommitteePrepState({ loading: false, error: '', data: null })
    setCommitteePrepBusyItem('')
  }

  function continueWithoutGoogle() {
    if (typeof window === 'undefined') return
    const next = new URL(window.location.href)
    next.searchParams.set('preview', '1')
    next.searchParams.set('intro', '1')
    next.searchParams.delete('public')
    window.location.href = next.toString()
  }

  function openNavDrawer() {
    setNavDrawerOpen(true)
  }

  function closeNavDrawer() {
    setNavDrawerOpen(false)
  }

  function toggleNavDrawer() {
    setNavDrawerOpen((current) => !current)
  }

  function updateSidebarScrollIndicator() {
    const node = sidebarRef.current
    if (!node) {
      setSidebarScrollIndicator({ visible: false, height: 0, offset: 0 })
      return
    }

    const { scrollHeight, clientHeight, scrollTop } = node
    if (scrollHeight <= clientHeight + 4) {
      setSidebarScrollIndicator({ visible: false, height: 0, offset: 0 })
      return
    }

    const trackHeight = clientHeight - 24
    const thumbHeight = Math.max(48, (clientHeight / scrollHeight) * trackHeight)
    const maxScroll = Math.max(1, scrollHeight - clientHeight)
    const maxOffset = Math.max(0, trackHeight - thumbHeight)
    const offset = (scrollTop / maxScroll) * maxOffset
    setSidebarScrollIndicator({
      visible: true,
      height: thumbHeight,
      offset,
    })
  }

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const media = window.matchMedia('(max-width: 980px)')
    const updateViewport = (event) => {
      const matches = typeof event?.matches === 'boolean' ? event.matches : media.matches
      setIsMobileSidebarViewport(matches)
      setIsCompactDevice(detectCompactDeviceExperience())
      setNavDrawerOpen((current) => {
        if (matches) return current
        const saved = window.localStorage.getItem(SIDEBAR_STATE_STORAGE_KEY)
        if (saved === 'open') return true
        if (saved === 'closed') return false
        return current
      })
    }
    updateViewport()
    media.addEventListener('change', updateViewport)
    return () => media.removeEventListener('change', updateViewport)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(SIDEBAR_STATE_STORAGE_KEY, navDrawerOpen ? 'open' : 'closed')
  }, [navDrawerOpen])

  useEffect(() => {
    updateSidebarScrollIndicator()
    const node = sidebarRef.current
    if (!node || typeof window === 'undefined') return undefined
    const handleResize = () => updateSidebarScrollIndicator()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [
    navDrawerOpen,
    activePage,
    processState.docCount,
    processState.bodyEntryCount,
    processState.coveredCategoryCount,
    processState.openTaskCount,
    processState.caseState?.completedTasksCount,
    sidebarProgressPercent,
  ])

  function navigateToPage(nextPage) {
    setActivePage(nextPage)
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 980px)').matches) {
      closeNavDrawer()
    }
  }

  async function continueToWizard() {
    setIntroBusy(true)
    setIntroError('')
    // Keep UX smooth: move to questionnaire immediately, then persist progress best-effort.
    setIntroStage('wizard')
    setWizardStep(1)
    try {
      await apiFetch('/api/onboarding', {
        method: 'PATCH',
        body: JSON.stringify({ currentStep: 2 }),
      })
    } catch {
      setIntroError(INTRO_TEMP_ERROR)
    } finally {
      setIntroBusy(false)
    }
  }

  async function retryIntroProgress() {
    setIntroBusy(true)
    setIntroError('')
    try {
      await apiFetch('/api/onboarding', {
        method: 'PATCH',
        body: JSON.stringify({
          currentStep: introStage === 'product' ? 2 : 3,
        }),
      })
    } catch {
      setIntroError(INTRO_TEMP_ERROR)
    } finally {
      setIntroBusy(false)
    }
  }

  function calculateAgeFromBirthDate(dateIso) {
    if (!dateIso) return null
    const birth = new Date(dateIso)
    if (Number.isNaN(birth.getTime())) return null
    const now = new Date()
    let age = now.getFullYear() - birth.getFullYear()
    const m = now.getMonth() - birth.getMonth()
    if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age -= 1
    return age >= 0 && age <= 120 ? age : null
  }

  function toggleWizardArray(field, value) {
    setWizardForm((prev) => {
      const current = Array.isArray(prev[field]) ? prev[field] : []
      const has = current.includes(value)
      return {
        ...prev,
        [field]: has ? current.filter((item) => item !== value) : [...current, value],
      }
    })
  }

  function toggleSymptomArray(field, value) {
    setSymptomForm((prev) => {
      const current = Array.isArray(prev[field]) ? prev[field] : []
      const has = current.includes(value)
      return {
        ...prev,
        [field]: has ? current.filter((item) => item !== value) : [...current, value],
      }
    })
  }

  function updateUserSetting(field, value) {
    setUserSettings((prev) => ({ ...prev, [field]: value }))
  }

  function renderLanguageSwitcher(className = '') {
    return (
      <div className={['language-switcher', className].filter(Boolean).join(' ')} role="group" aria-label="Language switcher">
        {Object.values(LANGUAGE_META).map((item) => (
          <button
            key={item.value}
            type="button"
            className={currentLanguage === item.value ? 'language-switcher-btn is-active' : 'language-switcher-btn'}
            onClick={() => updateUserSetting('language', item.value)}
            aria-pressed={currentLanguage === item.value}
          >
            {item.value.toUpperCase()}
          </button>
        ))}
      </div>
    )
  }

  async function openSimulationMode(mode = 'voice') {
    const resolvedChannel = mode === 'chat' ? 'chat' : 'voice'
    setSimulationChannel(resolvedChannel)
    setSimulationMode('open')
    setActivePage('simulation')
    setSimulationError('')
    if (!simulationSessionId || simulationMessages.length === 0 || simulationModeRef.current !== 'open') {
      await startSimulation('open')
    }
  }

  async function saveWizardStep1() {
    if (!wizardForm.claimantName.trim()) {
      setIntroError('שם מלא הוא שדה חובה.')
      return
    }
    if (!wizardForm.birthDate) {
      setIntroError('תאריך לידה הוא שדה חובה.')
      return
    }

    setIntroBusy(true)
    setIntroError('')
    try {
      const age = calculateAgeFromBirthDate(wizardForm.birthDate)
      await apiFetch('/api/profile/basic', {
        method: 'POST',
        body: JSON.stringify({
          claimantName: wizardForm.claimantName,
          idNumber: wizardForm.idNumber,
          birthDate: wizardForm.birthDate,
          maritalStatus: wizardForm.maritalStatus,
          childrenCount: wizardForm.childrenCount === '' ? null : Number(wizardForm.childrenCount),
          city: wizardForm.city,
          employmentStatus: wizardForm.employmentStatus,
          ageYears: age,
          currentStep: 3,
        }),
      })
      setWizardStep(2)
    } catch {
      setIntroError(INTRO_TEMP_ERROR)
    } finally {
      setIntroBusy(false)
    }
  }

  async function saveWizardStep2() {
    const selectedTrack = normalizeOnboardingTrackChoice(wizardForm.claimTrack)
    if (!selectedTrack || selectedTrack === 'not_started') {
      setIntroError('בחר/י מסלול: ביטוח לאומי או אגף השיקום.')
      return
    }
    if (!wizardForm.processStage) {
      setIntroError('בחר/י שלב בתהליך.')
      return
    }

    setIntroBusy(true)
    setIntroError('')
    try {
      await apiFetch('/api/onboarding', {
        method: 'PATCH',
        body: JSON.stringify({
          claimTrack: selectedTrack,
          processStage: wizardForm.processStage,
          currentStep: 4,
        }),
      })
      setWizardStep(3)
    } catch {
      setIntroError(INTRO_TEMP_ERROR)
    } finally {
      setIntroBusy(false)
    }
  }

  async function saveWizardStep3() {
    if (!wizardForm.injuryTypes.length) {
      setIntroError('בחר/י לפחות סוג פגיעה אחד.')
      return
    }

    setIntroBusy(true)
    setIntroError('')
    try {
      await Promise.all([
        apiFetch('/api/onboarding', {
          method: 'PATCH',
          body: JSON.stringify({
            injuryTypes: wizardForm.injuryTypes,
            currentStep: 5,
          }),
        }),
        apiFetch('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify({ injuryDate: wizardForm.injuryDate }),
        }),
      ])
      setWizardStep(4)
    } catch {
      setIntroError(INTRO_TEMP_ERROR)
    } finally {
      setIntroBusy(false)
    }
  }

  async function saveWizardStep4() {
    setIntroBusy(true)
    setIntroError('')
    try {
      await apiFetch('/api/onboarding', {
        method: 'PATCH',
        body: JSON.stringify({
          functionalDifficulties: wizardForm.functionalDifficulties,
          dailyDifficultyLevel: wizardForm.dailyDifficultyLevel,
          completed: true,
          currentStep: 9,
        }),
      })
      setRequiresIntro(false)
      setActivePage('dashboard')
    } catch {
      setIntroError(INTRO_TEMP_ERROR)
    } finally {
      setIntroBusy(false)
    }
  }

  async function saveQuestionnaire() {
    const selectedTrack = normalizeOnboardingTrackChoice(wizardForm.claimTrack)
    if (selectedTrack === 'not_started') {
      setIntroError('השאלה האחרונה חובה: בחר/י ביטוח לאומי או אגף השיקום.')
      return
    }

    setIntroBusy(true)
    setIntroError('')
    try {
      const age = calculateAgeFromBirthDate(wizardForm.birthDate)
      await Promise.all([
        apiFetch('/api/profile/basic', {
          method: 'POST',
          body: JSON.stringify({
            claimantName: wizardForm.claimantName,
            idNumber: wizardForm.idNumber,
            birthDate: wizardForm.birthDate,
            maritalStatus: wizardForm.maritalStatus,
            childrenCount: wizardForm.childrenCount === '' ? null : Number(wizardForm.childrenCount),
            city: wizardForm.city,
            employmentStatus: wizardForm.employmentStatus,
            ageYears: age,
            currentStep: 3,
          }),
        }),
        apiFetch('/api/onboarding', {
          method: 'PATCH',
          body: JSON.stringify({
            claimTrack: selectedTrack,
            processStage: wizardForm.processStage,
            injuryTypes: wizardForm.injuryTypes,
            completed: true,
            currentStep: 9,
            supportType:
              wizardForm.familySupport === 'yes'
                ? 'משפחה'
                : wizardForm.familySupport === 'no'
                  ? 'ללא'
                  : '',
          }),
        }),
        apiFetch('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify({
            hasFamilySupport:
              wizardForm.familySupport === 'yes'
                ? true
                : wizardForm.familySupport === 'no'
                  ? false
                  : null,
          }),
        }),
      ])
      const routePreview = onboardingRouteByTrack(selectedTrack)
      setRightsTrack(selectedTrack)
      setKnowledgeView('search')
      setRequiresIntro(false)
      setActivePage(routePreview.landingPage)
    } catch {
      setIntroError(INTRO_TEMP_ERROR)
    } finally {
      setIntroBusy(false)
    }
  }

  async function skipQuestionnaire() {
    setIntroBusy(true)
    setIntroError('')
    try {
      await apiFetch('/api/onboarding', {
        method: 'PATCH',
        body: JSON.stringify({
          completed: true,
          currentStep: 9,
        }),
      })
    } catch {
      // Best effort only; user can still continue.
    } finally {
      setIntroBusy(false)
      setRequiresIntro(false)
      setActivePage('documents')
      openDocumentUploadModal()
    }
  }

  function reopenQuestionnaire() {
    setIntroError('')
    setRequiresIntro(true)
    setIntroStage('wizard')
  }

  async function loadProcessData() {
    setProcessState((prev) => ({ ...prev, loading: true, error: '' }))
    try {
      const [docsRes, caseStateRes, bodyRes, onboardingRes] = await Promise.all([
        apiFetch('/api/documents'),
        apiFetch('/api/case-state'),
        apiFetch('/api/body-journal'),
        apiFetch('/api/onboarding'),
      ])
      const docs = Array.isArray(docsRes?.items) ? docsRes.items : []
      const tasks = Array.isArray(caseStateRes?.tasks) ? caseStateRes.tasks.filter((task) => isTaskRuleBacked(task)) : []
      const bodyEntries = Array.isArray(bodyRes?.items) ? bodyRes.items : []
      const coveredCategoryCount = Array.isArray(caseStateRes?.regulationMatches)
        ? caseStateRes.regulationMatches.length
        : new Set(docs.map((doc) => doc.category).filter(Boolean)).size

      setProcessState({
        loading: false,
        error: '',
        docCount: docs.length,
        openTaskCount: tasks.filter((task) => isTaskActionable(task)).length,
        bodyEntryCount: bodyEntries.length,
        coveredCategoryCount,
        processStage: onboardingRes?.processStage || '',
        tasks,
        caseState: caseStateRes?.caseState || null,
        gaps: Array.isArray(caseStateRes?.gaps) ? caseStateRes.gaps : [],
        recentChanges: Array.isArray(caseStateRes?.recentChanges) ? caseStateRes.recentChanges : [],
      })
    } catch (error) {
      setProcessState((prev) => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      }))
    }
  }

  async function loadCommitteePrepData() {
    setCommitteePrepState((prev) => ({ ...prev, loading: true, error: '' }))
    try {
      const prep = await withRetry(
        () =>
          apiFetchWithFallback(['/api/committee-prep', '/api/case-prep/committee-prep']),
        {
          retries: 2,
          delayMs: 500,
        },
      )
      const questions = Array.isArray(prep?.questions) ? prep.questions : []
      const answers = Array.isArray(prep?.answers) ? prep.answers : []
      const nextActiveQuestionId =
        activeCommitteeQuestionId ||
        prep?.simulation?.currentQuestion?.id ||
        questions[0]?.id ||
        ''
      setCommitteePrepState({
        loading: false,
        error: '',
        data: prep || null,
      })
      setActiveCommitteeQuestionId(nextActiveQuestionId)
      setCommitteeQuestionDrafts((prev) => {
        const next = { ...prev }
        answers.forEach((answer) => {
          if (answer?.questionId && !next[answer.questionId]) {
            next[answer.questionId] = answer.answerText || ''
          }
        })
        return next
      })
      setCommitteeSimulationState((prev) => ({
        ...prev,
        sessionId: prep?.simulation?.id || '',
        questionId: prep?.simulation?.currentQuestion?.id || nextActiveQuestionId,
        answerText:
          prev.questionId === (prep?.simulation?.currentQuestion?.id || nextActiveQuestionId)
            ? prev.answerText
            : '',
        done: Boolean(prep?.simulation?.active && !prep?.simulation?.currentQuestion),
      }))
    } catch (error) {
      setCommitteePrepState((prev) => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      }))
    }
  }

  async function toggleCommitteeChecklistItem(itemId, checked) {
    if (!itemId) return
    setCommitteePrepBusyItem(itemId)
    try {
      const checklistPath = `/checklist/${encodeURIComponent(itemId)}`
      const updated = await apiFetchWithFallback(
        [`/api/committee-prep${checklistPath}`, `/api/case-prep/committee-prep${checklistPath}`],
        {
          method: 'PATCH',
          body: JSON.stringify({ checked }),
        },
      )
      setCommitteePrepState({
        loading: false,
        error: '',
        data: updated || null,
      })
    } catch (error) {
      setCommitteePrepState((prev) => ({
        ...prev,
        error: extractApiErrorMessage(error, 'לא הצלחנו לעדכן את רשימת ההכנה כרגע.'),
      }))
    } finally {
      setCommitteePrepBusyItem('')
    }
  }

  function openCommitteeActionPath(pathValue, options = {}) {
    const path = String(pathValue || '').trim()
    if (path === '/documents') {
      const linkedDocument = (Array.isArray(committeePrepState.data?.documents) ? committeePrepState.data.documents : []).find(
        (document) => document.id === options.documentId,
      )
      if (linkedDocument) setDocumentsPreview(linkedDocument)
      setActivePage('documents')
      return
    }
    if (path === '/body') {
      if (options.bodyArea) setSelectedPart(options.bodyArea)
      setActivePage('body')
      return
    }
    if (path === '/rights') {
      setActivePage('rights')
      return
    }
    if (path === '/tasks') {
      setActivePage('tasks')
      return
    }
    if (path === '/committee-prep') {
      setActivePage('committeePrep')
      return
    }
    setCommitteePrepActionFeedback('הפעולה הזו תתחבר בקרוב.')
  }

  async function syncCommitteePrepEngine() {
    setCommitteePrepActionBusy('sync')
    setCommitteePrepActionFeedback('')
    try {
      const prep = await apiFetchWithFallback(['/api/committee-prep/sync', '/api/case-prep/committee-prep/sync'], {
        method: 'POST',
      })
      setCommitteePrepState({
        loading: false,
        error: '',
        data: prep || null,
      })
      setCommitteePrepActionFeedback('ההכנה לוועדה סונכרנה מחדש לפי מצב התיק האחרון.')
      await Promise.all([loadProcessData(), loadDashboardData(), loadAnalysisData()])
    } catch (error) {
      setCommitteePrepState((prev) => ({
        ...prev,
        error: extractApiErrorMessage(error, 'לא הצלחנו לסנכרן את ההכנה לוועדה כרגע.'),
      }))
    } finally {
      setCommitteePrepActionBusy('')
    }
  }

  async function saveCommitteeAnswer(questionId) {
    const answerText = String(committeeQuestionDrafts[questionId] || '').trim()
    if (!questionId || !answerText) {
      setCommitteePrepActionFeedback('כתוב/י תשובה לפני השמירה.')
      return
    }

    setCommitteePrepActionBusy(`answer-${questionId}`)
    setCommitteePrepActionFeedback('')
    try {
      const response = await apiFetchWithFallback(
        [`/api/committee-prep/answers/${encodeURIComponent(questionId)}`, `/api/case-prep/committee-prep/answers/${encodeURIComponent(questionId)}`],
        {
          method: 'PUT',
          body: JSON.stringify({ answerText }),
        },
      )
      setCommitteePrepState({
        loading: false,
        error: '',
        data: response?.committeePrep || committeePrepState.data,
      })
      setCommitteePrepActionFeedback('התשובה נשמרה ונבדקה מול נתוני התיק.')
      await Promise.all([loadProcessData(), loadDashboardData()])
    } catch (error) {
      setCommitteePrepState((prev) => ({
        ...prev,
        error: extractApiErrorMessage(error, 'לא הצלחנו לשמור את התשובה כרגע.'),
      }))
    } finally {
      setCommitteePrepActionBusy('')
    }
  }

  async function refineCommitteeAnswer(questionId, mode) {
    const answerText = String(committeeQuestionDrafts[questionId] || '').trim()
    setCommitteePrepActionBusy(`refine-${questionId}-${mode}`)
    setCommitteePrepActionFeedback('')
    try {
      const response = await apiFetchWithFallback(
        [`/api/committee-prep/answers/${encodeURIComponent(questionId)}/refine`, `/api/case-prep/committee-prep/answers/${encodeURIComponent(questionId)}/refine`],
        {
          method: 'POST',
          body: JSON.stringify({ mode, answerText }),
        },
      )
      if (response?.refinedText) {
        setCommitteeQuestionDrafts((prev) => ({
          ...prev,
          [questionId]: response.refinedText,
        }))
        setCommitteePrepActionFeedback('הנוסח עודכן לפי הבקשה.')
      }
    } catch (error) {
      setCommitteePrepState((prev) => ({
        ...prev,
        error: extractApiErrorMessage(error, 'לא הצלחנו לשפר את התשובה כרגע.'),
      }))
    } finally {
      setCommitteePrepActionBusy('')
    }
  }

  async function improveCommitteeSimulationAnswer(questionId) {
    const answerText = String(committeeSimulationState.answerText || '').trim()
    if (!questionId || !answerText) {
      setCommitteePrepActionFeedback('כתוב/י תשובה כדי לקבל ניסוח משופר.')
      return
    }

    setCommitteePrepActionBusy(`simulation-refine-${questionId}`)
    setCommitteePrepActionFeedback('')
    try {
      const response = await apiFetchWithFallback(
        [`/api/committee-prep/answers/${encodeURIComponent(questionId)}/refine`, `/api/case-prep/committee-prep/answers/${encodeURIComponent(questionId)}/refine`],
        {
          method: 'POST',
          body: JSON.stringify({ mode: 'improve', answerText }),
        },
      )
      if (response?.refinedText) {
        setCommitteeSimulationState((prev) => ({
          ...prev,
          answerText: response.refinedText,
        }))
        setCommitteePrepActionFeedback('המערכת הציעה ניסוח משופר לתשובה.')
      }
    } catch (error) {
      setCommitteePrepState((prev) => ({
        ...prev,
        error: extractApiErrorMessage(error, 'לא הצלחנו לייצר ניסוח משופר כרגע.'),
      }))
    } finally {
      setCommitteePrepActionBusy('')
    }
  }

  async function regenerateCommitteeSummary(tone = 'default') {
    setCommitteePrepActionBusy(`summary-${tone}`)
    setCommitteePrepActionFeedback('')
    try {
      const response = await apiFetchWithFallback(
        ['/api/committee-prep/summary/regenerate', '/api/case-prep/committee-prep/summary/regenerate'],
        {
          method: 'POST',
          body: JSON.stringify({ tone }),
        },
      )
      setCommitteePrepState({
        loading: false,
        error: '',
        data: response?.committeePrep || committeePrepState.data,
      })
      setCommitteePrepActionFeedback('הסיכום נוצר מחדש לפי נתוני התיק העדכניים.')
    } catch (error) {
      setCommitteePrepState((prev) => ({
        ...prev,
        error: extractApiErrorMessage(error, 'לא הצלחנו ליצור סיכום מחדש כרגע.'),
      }))
    } finally {
      setCommitteePrepActionBusy('')
    }
  }

  async function startCommitteeSimulation() {
    setCommitteePrepActionBusy('simulation-start')
    setCommitteePrepActionFeedback('')
    try {
      const response = await apiFetchWithFallback(
        ['/api/committee-prep/simulation/start', '/api/case-prep/committee-prep/simulation/start'],
        {
          method: 'POST',
        },
      )
      setCommitteePrepState({
        loading: false,
        error: '',
        data: response?.committeePrep || committeePrepState.data,
      })
      setCommitteeSimulationState({
        sessionId: response?.session?.id || '',
        questionId: response?.question?.id || '',
        answerText: '',
        feedback: '',
        qualityLabel: '',
        qualityScore: null,
        done: false,
      })
      setCommitteePrepActionFeedback('הסימולציה התחילה לפי השאלות שנוצרו מהתיק שלך.')
    } catch (error) {
      setCommitteePrepState((prev) => ({
        ...prev,
        error: extractApiErrorMessage(error, 'נדרש מידע נוסף כדי להפעיל סימולציה.'),
      }))
    } finally {
      setCommitteePrepActionBusy('')
    }
  }

  async function submitCommitteeSimulationAnswer() {
    const answerText = String(committeeSimulationState.answerText || '').trim()
    if (!committeeSimulationState.sessionId || !answerText) {
      setCommitteePrepActionFeedback('כתוב/י תשובה לפני השליחה.')
      return
    }

    setCommitteePrepActionBusy('simulation-answer')
    setCommitteePrepActionFeedback('')
    try {
      const response = await apiFetchWithFallback(
        ['/api/committee-prep/simulation/answer', '/api/case-prep/committee-prep/simulation/answer'],
        {
          method: 'POST',
          body: JSON.stringify({
            sessionId: committeeSimulationState.sessionId,
            questionId: committeeSimulationState.questionId,
            answerText,
          }),
        },
      )
      setCommitteePrepState({
        loading: false,
        error: '',
        data: response?.committeePrep || committeePrepState.data,
      })
      setCommitteeSimulationState({
        sessionId: response?.session?.id || committeeSimulationState.sessionId,
        questionId: response?.nextQuestion?.id || '',
        answerText: '',
        feedback: response?.turn?.aiFeedback || '',
        qualityLabel:
          (Array.isArray(response?.committeePrep?.answers)
            ? response.committeePrep.answers.find((item) => item.questionId === committeeSimulationState.questionId)?.answerQuality
            : '') || '',
        qualityScore:
          (Array.isArray(response?.committeePrep?.answers)
            ? response.committeePrep.answers.find((item) => item.questionId === committeeSimulationState.questionId)?.answerQualityScore
            : null) ?? null,
        done: Boolean(response?.done),
      })
      await Promise.all([loadProcessData(), loadDashboardData()])
    } catch (error) {
      setCommitteePrepState((prev) => ({
        ...prev,
        error: extractApiErrorMessage(error, 'לא הצלחנו לבדוק את התשובה כרגע.'),
      }))
    } finally {
      setCommitteePrepActionBusy('')
    }
  }

  async function loadDashboardData() {
    setDashboardState((prev) => ({ ...prev, loading: true, error: '' }))
    try {
      const [dashboardRes, docsRes, profileRes] = await Promise.all([
        apiFetch('/api/dashboard'),
        apiFetch('/api/documents'),
        apiFetch('/api/profile').catch(() => null),
      ])
      const docs = Array.isArray(docsRes?.items) ? docsRes.items : []
      const domainsMap = new Map()
      docs.forEach((doc) => {
        const key = String(doc.category || 'כללי')
        domainsMap.set(key, (domainsMap.get(key) || 0) + 1)
      })
      const domainsBreakdown = [...domainsMap.entries()]
        .map(([domain, count]) => ({ domain, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 4)

      setProfileSnapshot(profileRes || profileSnapshot)
      setDashboardState({
        loading: false,
        error: '',
        data: dashboardRes || null,
        domainsBreakdown,
      })
    } catch (error) {
      setDashboardState((prev) => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      }))
    }
  }

  async function openSourceContext(query) {
    const contextualQuery =
      activeClaimTrack === 'idf'
        ? `${query} משרד הביטחון`
        : activeClaimTrack === 'btl'
          ? `${query} ביטוח לאומי`
          : query
    setActivePage('knowledge')
    setKnowledgeQuery(contextualQuery)
    await loadKnowledgeBase(contextualQuery)
  }

  function openKnowledgeActionModal(item = {}) {
    const title = String(item?.title || item?.section || 'מקור רשמי').trim() || 'מקור רשמי'
    setKnowledgeActionModal({
      title,
      url: String(item?.url || '').trim(),
      authority: AUTHORITY_LABELS[inferSourceAuthority(item)] || 'מקור רשמי',
      topic: String(item?.topic || item?.section || '').trim(),
      contextQuery: title,
    })
  }

  function submitQuickSearch(event) {
    event.preventDefault()
    const query = knowledgeQuery.trim()
    if (!query) return
    setActivePage('knowledge')
    void submitKnowledgeQuery(query)
  }

  async function loadAnalysisData() {
    setAnalysisBusy(true)
    try {
      const [docsRes, caseStateRes, bodyRes] = await Promise.all([
        apiFetch('/api/documents'),
        apiFetch('/api/case-state'),
        apiFetch('/api/body-journal').catch(() => ({ items: [] })),
      ])
      const docs = Array.isArray(docsRes?.items) ? docsRes.items : []
      const tasks = Array.isArray(caseStateRes?.tasks) ? caseStateRes.tasks.filter((task) => isTaskRuleBacked(task)) : []
      const regulationMatches = Array.isArray(caseStateRes?.regulationMatches) ? caseStateRes.regulationMatches : []
      const gaps = Array.isArray(caseStateRes?.gaps) ? caseStateRes.gaps : []
      const bodyEntries = Array.isArray(bodyRes?.items) ? bodyRes.items : []
      const covered = [...new Set(regulationMatches.map((item) => item.domainLabel).filter(Boolean))]
      const gray = gaps
        .filter((item) => item.severity !== 'high')
        .map((item) => item.title)
        .filter(Boolean)
        .slice(0, 8)
      const missingTasks = tasks.filter((task) => isTaskActionable(task)).slice(0, 8)
      setAnalysisData((prev) => ({
        ...prev,
        covered,
        gray,
        missingTasks,
        documents: docs,
        regulationMatches,
        gaps,
        bodyEntries,
        updatedAt: caseStateRes?.caseState?.updatedAt || new Date().toISOString(),
        error: '',
        generatedCount: missingTasks.length,
        engine: {
          ...prev.engine,
          mappedDocuments: Number(caseStateRes?.caseState?.analyzedDocuments) || docs.length,
        },
      }))
    } catch (error) {
      setAnalysisData((prev) => ({
        ...prev,
        error: extractApiErrorMessage(error, 'לא הצלחנו להשלים את ניתוח המסמכים'),
      }))
    } finally {
      setAnalysisBusy(false)
    }
  }

  async function runAnalysis() {
    setAnalysisBusy(true)
    try {
      const result = await apiFetch('/api/documents/analyze', { method: 'POST' })
      await loadAnalysisData()
      setAnalysisData((prev) => ({
        ...prev,
        generatedCount: result?.generatedCount || 0,
        engine: {
          lastRunAt: result?.engine?.lastRunAt || new Date().toISOString(),
          mappedDocuments: Number(result?.engine?.mappedDocuments) || 0,
          references: Array.isArray(result?.engine?.references) ? result.engine.references : [],
          claimTrack: result?.engine?.claimTrack || activeClaimTrack,
        },
      }))
      await Promise.all([loadProcessData(), loadDashboardData()])
    } catch (error) {
      setAnalysisData((prev) => ({
        ...prev,
        error: extractApiErrorMessage(error, 'לא הצלחנו להשלים את ניתוח המסמכים'),
      }))
    } finally {
      setAnalysisBusy(false)
    }
  }

  async function loadLibraryData() {
    const docsRes = await apiFetch('/api/documents')
    setLibraryDocs(Array.isArray(docsRes?.items) ? docsRes.items : [])
  }

  function qualityScoreForDoc(doc) {
    let score = 20
    if (doc.summaryText?.length > 80) score += 35
    if (doc.findings?.length > 30) score += 25
    if (doc.documentDate) score += 10
    if (doc.category) score += 10
    return Math.min(100, score)
  }

  function handleBodyReferenceLoad(event) {
    const naturalWidth = Number(event.currentTarget?.naturalWidth) || 0
    const naturalHeight = Number(event.currentTarget?.naturalHeight) || 0
    const ratio = naturalHeight > 0 ? naturalWidth / naturalHeight : 0
    const isSplit = ratio >= BODY_IMAGE_SPLIT_RATIO_THRESHOLD
    const nextFrameRatio = naturalHeight > 0
      ? (isSplit ? naturalWidth / (naturalHeight * 2) : naturalWidth / naturalHeight)
      : BODY_IMAGE_DEFAULT_RATIO
    setBodyImageIsSplit(isSplit)
    setBodyImageFrameRatio(Number.isFinite(nextFrameRatio) && nextFrameRatio > 0 ? nextFrameRatio : BODY_IMAGE_DEFAULT_RATIO)
    setImageError(false)
  }

  function handleBodyReferenceError() {
    if (bodyImageSrc !== BODY_IMAGE_FALLBACK_SRC) {
      setBodyImageSrc(BODY_IMAGE_FALLBACK_SRC)
      return
    }
    setImageError(true)
  }

  function applyInjuryPreset(preset) {
    if (!preset) return
    setSymptomForm((prev) => ({
      ...createEmptySymptomForm(),
      painType: preset.painType || prev.painType || 'כאב כרוני',
      injuryTags: [preset.label || ''],
      severity: Number(preset.defaultSeverity) || 6,
      accompanyingSymptoms: Array.isArray(preset.accompanyingSymptoms) ? preset.accompanyingSymptoms : [],
      functionalImpacts: Array.isArray(preset.functionalImpacts) ? preset.functionalImpacts : [],
      trigger: preset.trigger || '',
      relief: preset.relief || '',
      freeFunctionalNote: preset.note || '',
    }))
    setSymptomEditorOpen(true)
  }

  function exportCommitteePackage() {
    const lines = [
      `חבילת ועדה - ${APP_NAME}`,
      `תאריך יצוא: ${new Date().toLocaleString('he-IL')}`,
      '',
    ]

    filteredLibraryDocs.forEach((doc, index) => {
      lines.push(`${index + 1}. ${doc.title || 'ללא כותרת'}`)
      lines.push(`   תחום: ${doc.category || '-'}`)
      lines.push(`   תאריך: ${doc.documentDate || '-'}`)
      lines.push(`   איכות: ${qualityScoreForDoc(doc)}%`)
      lines.push(`   תקציר: ${doc.summaryText || '-'}`)
      lines.push('')
    })

    downloadTextFile('committee-package.txt', lines.join('\n'))
  }

  async function exportPreparationOutput(mode = 'committee') {
    try {
      const [docsRes, tasksRes, bodyRes, profileRes, onboardingRes] = await Promise.all([
        apiFetch('/api/documents').catch(() => ({ items: [] })),
        apiFetch('/api/tasks').catch(() => ({ items: [] })),
        apiFetch('/api/body-journal').catch(() => ({ items: [] })),
        apiFetch('/api/profile').catch(() => null),
        apiFetch('/api/onboarding').catch(() => null),
      ])

      const docs = Array.isArray(docsRes?.items) ? docsRes.items : []
      const tasks = Array.isArray(tasksRes?.items) ? tasksRes.items.filter((task) => isTaskActionable(task)) : []
      const symptoms = Array.isArray(bodyRes?.items) ? bodyRes.items : []
      const topSymptoms = [...symptoms]
        .sort((a, b) => (Number(b.severity) || 0) - (Number(a.severity) || 0))
        .slice(0, 6)

      const isDoctor = mode === 'doctor'
      const fileName = isDoctor ? 'doctor-brief.html' : 'committee-brief.html'
      const title = isDoctor ? 'תקציר לפני ביקור רופא' : 'חבילת הכנה לפני ועדה רפואית'
      const lines = [
        `${title} - ${APP_NAME}`,
        `תאריך יצוא: ${new Date().toLocaleString('he-IL')}`,
        `מסלול: ${claimTrackLabel(activeClaimTrack)}`,
        `שם תובע: ${profileRes?.claimantName || authUser?.name || '-'}`,
        `שלב בהליך: ${processStageLabel(onboardingRes?.processStage || '')}`,
        '',
        `מסמכים בתיק: ${docs.length}`,
        `משימות פתוחות: ${tasks.length}`,
        `סימפטומים מתועדים: ${symptoms.length}`,
        '',
        'סימפטומים בולטים:',
      ]

      if (topSymptoms.length > 0) {
        topSymptoms.forEach((entry, idx) => {
          lines.push(
            `${idx + 1}. ${entry.bodyPart || '-'} · ${entry.symptomType || 'כאב'} · עוצמה ${entry.severity || 0}/10 · ${formatDateDisplay(entry.occurredAt, '-')}`,
          )
        })
      } else {
        lines.push('אין תיעוד סימפטומים עדיין.')
      }

      lines.push('', 'מסמכים אחרונים:')
      if (docs.length > 0) {
        docs.slice(0, 8).forEach((doc, idx) => {
          lines.push(
            `${idx + 1}. ${doc.title || 'ללא כותרת'} | תחום: ${doc.category || '-'} | תאריך: ${doc.documentDate || '-'}`,
          )
        })
      } else {
        lines.push('אין מסמכים בתיק.')
      }

      lines.push('', 'משימות להשלמה:')
      if (tasks.length > 0) {
        tasks.slice(0, 10).forEach((task, idx) => {
          lines.push(`${idx + 1}. ${task.title} ${task.dueDate ? `| יעד: ${task.dueDate}` : ''}`)
        })
      } else {
        lines.push('אין משימות פתוחות כרגע.')
      }

      if (!isDoctor) {
        const engineRefs = Array.isArray(analysisData.engine?.references) ? analysisData.engine.references : []
        lines.push('', 'חיבורי מסמך ↔ תקנה:')
        if (engineRefs.length > 0) {
          engineRefs.slice(0, 8).forEach((ref, idx) => {
            lines.push(`${idx + 1}. ${ref.documentTitle || 'מסמך'} → ${ref.regulationTitle || 'סעיף תקנה'}`)
          })
        } else {
          lines.push('טרם זוהו חיבורים. מומלץ להריץ ניתוח מסמכים מחדש.')
        }
      }

      const symptomItemsHtml =
        topSymptoms.length > 0
          ? topSymptoms
              .map(
                (entry, idx) =>
                  `<li>${idx + 1}. ${escapeHtml(entry.bodyPart || '-')} · ${escapeHtml(entry.symptomType || 'כאב')} · עוצמה ${escapeHtml(entry.severity || 0)}/10 · ${escapeHtml(formatDateDisplay(entry.occurredAt, '-'))}</li>`,
              )
              .join('')
          : '<li>אין תיעוד סימפטומים עדיין.</li>'

      const docsItemsHtml =
        docs.length > 0
          ? docs
              .slice(0, 8)
              .map(
                (doc, idx) =>
                  `<li>${idx + 1}. ${escapeHtml(doc.title || 'ללא כותרת')} | תחום: ${escapeHtml(doc.category || '-')} | תאריך: ${escapeHtml(doc.documentDate || '-')}</li>`,
              )
              .join('')
          : '<li>אין מסמכים בתיק.</li>'

      const taskItemsHtml =
        tasks.length > 0
          ? tasks
              .slice(0, 10)
              .map(
                (task, idx) =>
                  `<li>${idx + 1}. ${escapeHtml(task.title)}${task.dueDate ? ` | יעד: ${escapeHtml(task.dueDate)}` : ''}</li>`,
              )
              .join('')
          : '<li>אין משימות פתוחות כרגע.</li>'

      const engineRefs = Array.isArray(analysisData.engine?.references) ? analysisData.engine.references : []
      const refsSectionHtml = !isDoctor
        ? `
          <section>
            <h2>חיבורי מסמך ↔ תקנה</h2>
            <ul>
              ${
                engineRefs.length > 0
                  ? engineRefs
                      .slice(0, 8)
                      .map(
                        (ref, idx) =>
                          `<li>${idx + 1}. ${escapeHtml(ref.documentTitle || 'מסמך')} → ${escapeHtml(ref.regulationTitle || 'סעיף תקנה')}</li>`,
                      )
                      .join('')
                  : '<li>טרם זוהו חיבורים. מומלץ להריץ ניתוח מסמכים מחדש.</li>'
              }
            </ul>
          </section>
        `
        : ''

      const html = `<!doctype html>
<html lang="he" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} - ${escapeHtml(APP_NAME)}</title>
  <style>
    body { font-family: Assistant, "Noto Sans Hebrew", Arial, sans-serif; margin: 24px; color: #0f172a; background: #f8fafc; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; margin-bottom: 14px; }
    h1 { margin: 0 0 6px; font-size: 24px; }
    h2 { margin: 0 0 8px; font-size: 18px; color: #1e293b; }
    p { margin: 4px 0; line-height: 1.6; }
    ul { margin: 8px 0 0; padding-right: 20px; }
    li { margin: 6px 0; line-height: 1.55; }
    .meta { color: #334155; }
  </style>
</head>
<body>
  <section class="card">
    <h1>${escapeHtml(title)}</h1>
    <p class="meta"><strong>מערכת:</strong> ${escapeHtml(APP_NAME)}</p>
    <p class="meta"><strong>תאריך יצוא:</strong> ${escapeHtml(new Date().toLocaleString('he-IL'))}</p>
    <p class="meta"><strong>מסלול:</strong> ${escapeHtml(claimTrackLabel(activeClaimTrack))}</p>
    <p class="meta"><strong>שם תובע:</strong> ${escapeHtml(profileRes?.claimantName || authUser?.name || '-')}</p>
    <p class="meta"><strong>שלב בהליך:</strong> ${escapeHtml(processStageLabel(onboardingRes?.processStage || ''))}</p>
  </section>

  <section class="card">
    <h2>תמונת מצב</h2>
    <p>מסמכים בתיק: <strong>${escapeHtml(docs.length)}</strong></p>
    <p>משימות פתוחות: <strong>${escapeHtml(tasks.length)}</strong></p>
    <p>סימפטומים מתועדים: <strong>${escapeHtml(symptoms.length)}</strong></p>
  </section>

  <section class="card">
    <h2>סימפטומים בולטים</h2>
    <ul>${symptomItemsHtml}</ul>
  </section>

  <section class="card">
    <h2>מסמכים אחרונים</h2>
    <ul>${docsItemsHtml}</ul>
  </section>

  <section class="card">
    <h2>משימות להשלמה</h2>
    <ul>${taskItemsHtml}</ul>
  </section>

  ${refsSectionHtml}
</body>
</html>`

      downloadHtmlFile(fileName, html)
    } catch {
      downloadTextFile(
        'prep-export-error.txt',
        `לא הצלחנו לייצא כרגע. זמן ניסיון: ${new Date().toLocaleString('he-IL')}`,
      )
    }
  }

  async function loadKnowledgeBase(query) {
    setKnowledge((prev) => ({ ...prev, loading: true }))
    try {
      const normalizedQuery = query || ''
      const claimTrack = activeClaimTrack
      const normalizedTrack = normalizeClaimTrack(claimTrack)
      const allowedAuthorities =
        normalizedTrack === 'idf'
          ? ['idf']
          : normalizedTrack === 'btl'
            ? ['btl']
            : ['idf', 'btl']
      const isAllowedAuthority = (item) => {
        const authorities = Array.isArray(item?.authorities)
          ? item.authorities.map((value) => String(value || '').toLowerCase())
          : []
        if (authorities.length > 0) {
          return authorities.some((authority) => allowedAuthorities.includes(authority))
        }
        return allowedAuthorities.includes(inferSourceAuthority(item))
      }
      const officialSearchLimit = normalizedQuery.trim() ? 260 : 140
      const [contactsResult, sourcesResult, officialSearch, caseSearchResult] = await Promise.all([
        apiFetch(`/api/contacts-info?claimTrack=${encodeURIComponent(claimTrack)}`, { timeoutMs: 7000 }),
        apiFetch(`/api/knowledge/external-sources?claimTrack=${encodeURIComponent(claimTrack)}`, { timeoutMs: 7000 }),
        apiFetch(
          `/api/knowledge/official-index?q=${encodeURIComponent(normalizedQuery)}&limit=${officialSearchLimit}&claimTrack=${encodeURIComponent(claimTrack)}`,
          { timeoutMs: 7000 },
        ).catch(() => ({ items: [] })),
        apiFetch(`/api/search?q=${encodeURIComponent(normalizedQuery)}`, { timeoutMs: 7000 }).catch(() => ({ groups: {} })),
      ])

      const officialResults = Array.isArray(officialSearch?.items)
        ? officialSearch.items
            .filter((item) => isAllowedAuthority(item))
            .map((item) => ({
              id: item.id,
              title: formatKnowledgeSourceTitle(item.title),
              section: item.topic,
              snippet: `${AUTHORITY_LABELS[item.authority] || 'מקור רשמי'} • ${item.topic}`,
              url: item.url,
              sourceType: item.sourceType || 'official',
              authority: inferSourceAuthority(item),
            }))
        : []
      const externalSourcesRaw = Array.isArray(sourcesResult?.items) ? sourcesResult.items : []
      const authorityOrder = { idf: 1, btl: 2, gov: 3, shared: 4, global: 5, other: 6 }
      const externalSources = externalSourcesRaw
        .filter((item) => isAllowedAuthority(item))
        .map((item) => ({
          ...item,
          authority: inferSourceAuthority(item),
          domain:
            extractDomain(item.url) ||
            (String(item.url || '').startsWith('/api/regulations/local/') ? 'תקנות-מקומי' : ''),
        }))
        .sort((a, b) => {
          const byAuthority = (authorityOrder[a.authority] || 99) - (authorityOrder[b.authority] || 99)
          if (byAuthority !== 0) return byAuthority
          return String(a.title || '').localeCompare(String(b.title || ''), 'he')
        })

      setKnowledge({
        loading: false,
        results: officialResults,
        contacts: Array.isArray(contactsResult?.contacts) ? contactsResult.contacts : [],
        links: Array.isArray(contactsResult?.usefulLinks) ? contactsResult.usefulLinks.filter((item) => isAllowedAuthority(item)) : [],
        organizations: Array.isArray(contactsResult?.organizations)
          ? contactsResult.organizations.filter((item) => isAllowedAuthority(item))
          : [],
        knowledgeBase: Array.isArray(contactsResult?.knowledgeBase)
          ? contactsResult.knowledgeBase.filter((item) => isAllowedAuthority(item))
          : [],
        faq: Array.isArray(contactsResult?.faq) ? contactsResult.faq.filter((item) => isAllowedAuthority(item)) : [],
        sources: externalSources.slice(0, 180),
        caseSearchGroups: caseSearchResult?.groups || {},
      })
    } catch {
      setKnowledge((prev) => ({ ...prev, loading: false }))
    }
  }

  async function askKnowledgeQuestion(queryText) {
    const question = String(queryText || '').trim()
    if (!question) return

    setKnowledgeAssistant({
      loading: true,
      error: '',
      answer: '',
      title: '',
      authority: '',
      plainAnswer: '',
      whatItMeans: '',
      whyItMatters: '',
      whatIsMissing: '',
      eligibilityChecks: [],
      requiredDocuments: [],
      nextSteps: [],
      relatedTopics: [],
      confidence: null,
      confidenceScore: 0,
      matchType: '',
      evidenceState: '',
      officialSourceUrl: '',
      regulationReference: '',
      routeResolution: null,
      sources: [],
      sourcePolicy: null,
    })
    try {
      const answer = await apiFetch('/api/knowledge/ask', {
        method: 'POST',
        timeoutMs: 8000,
        body: JSON.stringify({
          question,
          claimTrack: activeClaimTrack,
          strictOfficial: true,
          language: currentLanguage,
        }),
      })
      setKnowledgeAssistant({
        loading: false,
        error: '',
        answer: answer?.answer || '',
        title: formatKnowledgeSourceTitle(answer?.title || ''),
        authority: answer?.authority || '',
        plainAnswer: answer?.plain_answer || '',
        whatItMeans: answer?.what_it_means || '',
        whyItMatters: answer?.why_it_matters || '',
        whatIsMissing: answer?.what_is_missing || '',
        eligibilityChecks: Array.isArray(answer?.eligibility_checks) ? answer.eligibility_checks : [],
        requiredDocuments: Array.isArray(answer?.required_documents) ? answer.required_documents : [],
        nextSteps: Array.isArray(answer?.next_steps) ? answer.next_steps : [],
        relatedTopics: Array.isArray(answer?.related_topics) ? answer.related_topics : [],
        confidence: answer?.confidence || null,
        confidenceScore: Number(answer?.confidence_score || 0),
        matchType: String(answer?.match_type || '').trim().toLowerCase(),
        evidenceState: String(answer?.evidence_state || '').trim().toLowerCase(),
        officialSourceUrl: String(answer?.official_source || '').trim(),
        regulationReference: String(answer?.regulation_reference || '').trim(),
        routeResolution: answer?.route_resolution || null,
        sources: Array.isArray(answer?.sources) ? answer.sources : [],
        sourcePolicy: answer?.sourcePolicy || null,
      })
    } catch (error) {
      setKnowledgeAssistant({
        loading: false,
        error: extractApiErrorMessage(error, 'לא הצלחנו לייצר מענה כרגע. נסה/י שוב בעוד רגע.'),
        answer: '',
        title: '',
        authority: '',
        plainAnswer: '',
        whatItMeans: '',
        whyItMatters: '',
        whatIsMissing: '',
        eligibilityChecks: [],
        requiredDocuments: [],
        nextSteps: [],
        relatedTopics: [],
        confidence: null,
        confidenceScore: 0,
        matchType: '',
        evidenceState: '',
        officialSourceUrl: '',
        regulationReference: '',
        routeResolution: null,
        sources: [],
        sourcePolicy: null,
      })
    }
  }

  async function runKnowledgeQuery(queryText) {
    const q = String(queryText || '').trim()
    if (!q) return
    await Promise.allSettled([loadKnowledgeBase(q), askKnowledgeQuestion(q)])
  }

  async function submitKnowledgeQuery(queryText) {
    const q = String(queryText || '').trim()
    if (q.length < 2) return
    lastAutoKnowledgeQueryRef.current = q
    await runKnowledgeQuery(q)
  }

  useEffect(() => {
    if (activePage !== 'knowledge') return undefined
    const query = String(knowledgeQuery || '').trim()
    if (query.length < 2) return undefined

    const timer = window.setTimeout(() => {
      if (lastAutoKnowledgeQueryRef.current === query) return
      lastAutoKnowledgeQueryRef.current = query
      void runKnowledgeQuery(query)
    }, 300)

    return () => window.clearTimeout(timer)
  }, [activePage, knowledgeQuery, activeClaimTrack])

  useEffect(() => {
    lastAutoKnowledgeQueryRef.current = ''
  }, [activeClaimTrack])

  async function loadRightsData(preferredTrack = '') {
    const requestedTrack = normalizeClaimTrack(preferredTrack || rightsTrack || activeClaimTrack || wizardForm.claimTrack)
    setRightsLoading(true)
    setRightsError('')

    try {
      const state = await apiFetch('/api/rights/state').catch(() => null)
      const resolvedTrack = normalizeClaimTrack(
        requestedTrack ||
          state?.currentClaimTrack ||
          state?.lastCalculation?.claimTrack ||
          wizardForm.claimTrack,
      )

      const catalog = await apiFetch(`/api/rights/catalog?claimTrack=${encodeURIComponent(resolvedTrack)}`)
      setRightsCatalogGroups(catalog?.groups || { idf: [], btl: [], shared: [] })
      setRightsTrack(resolvedTrack)

      const persistedPercent = state?.currentDisabilityPercent ?? state?.lastCalculation?.percent ?? 0
      setRightsPercentInput(String(persistedPercent))

      if (
        state?.lastCalculation &&
        state.lastCalculation.claimTrack === resolvedTrack &&
        Number(state.lastCalculation.percent) === Number(persistedPercent)
      ) {
        setRightsCalculation(state.lastCalculation)
        return
      }

      const calculation = await apiFetch('/api/rights/calculate', {
        method: 'POST',
        body: JSON.stringify({
          percent: persistedPercent,
          claimTrack: resolvedTrack,
        }),
      })
      setRightsCalculation(calculation)
    } catch (error) {
      setRightsError(extractApiErrorMessage(error, 'לא הצלחנו לטעון זכויות כרגע. נסה שוב בעוד רגע.'))
    } finally {
      setRightsLoading(false)
    }
  }

  async function recalculateRights() {
    setRightsBusy(true)
    setRightsError('')
    try {
      const calculation = await apiFetch('/api/rights/calculate', {
        method: 'POST',
        body: JSON.stringify({
          percent: rightsPercentInput,
          claimTrack: rightsTrack,
        }),
      })
      setRightsCalculation(calculation)
    } catch (error) {
      setRightsError(extractApiErrorMessage(error, 'לא הצלחנו לחשב זכויות כרגע. נסה שוב.'))
    } finally {
      setRightsBusy(false)
    }
  }

  async function startSimulation(modeOverride = '') {
    setSimulationBusy(true)
    setSimulationError('')
    setVoiceError('')
    lastSubmittedVoiceAnswerRef.current = ''
    lastSpokenAssistantTextRef.current = ''
    const requestedMode =
      typeof modeOverride === 'string' && modeOverride
        ? modeOverride
        : simulationModeRef.current || simulationMode
    try {
      const start = await withRetry(
        () =>
          apiFetch('/api/simulation/start', {
            method: 'POST',
            body: JSON.stringify({ claimTrack: activeClaimTrack, simulationMode: requestedMode }),
          }),
        { retries: 1, delayMs: 600 },
      )
      setSimulationSessionId(start?.sessionId || '')
      setSimulationReferences(Array.isArray(start?.references) ? start.references : [])
      const isOpenConversation = (start?.mode || requestedMode) === 'open'
      const nextMessages = []
      if (isOpenConversation) {
        const combinedOpening = [start?.openingMessage, start?.question ? `אפשר להתחיל מכל נושא. אם נוח, נתחיל מ: ${start.question}` : '']
          .filter(Boolean)
          .join('\n\n')
        if (combinedOpening) {
          nextMessages.push({ role: 'assistant', text: combinedOpening })
        }
      } else {
        if (start?.openingMessage) {
          nextMessages.push({ role: 'assistant', text: start.openingMessage })
        }
        nextMessages.push({
          role: 'assistant',
          text: start?.question || 'בוא/י נתחיל. ספר/י בקצרה על הפגיעה העיקרית.',
        })
      }
      setSimulationMessages(nextMessages)
    } catch (error) {
      const message = extractApiErrorMessage(error, 'לא הצלחנו להתחיל סימולציה כרגע. נסה/י שוב בעוד רגע.')
      setSimulationError(message)
      setSimulationMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: `⚠️ ${message}`,
        },
      ])
    } finally {
      setSimulationBusy(false)
    }
  }

  async function submitSimulationAnswer(answerText) {
    const answer = String(answerText || '').trim()
    if (!answer || simulationBusy) return

    if (simulationChannelRef.current === 'voice') {
      lastSubmittedVoiceAnswerRef.current = answer
    }

    if (voiceListening) {
      stopVoiceCapture()
    }

    const previousQuestion = [...simulationMessages].reverse().find((m) => m.role === 'assistant')?.text || ''

    setSimulationInput('')
    setSimulationBusy(true)
    setSimulationError('')
    setSimulationMessages((prev) => [...prev, { role: 'user', text: answer }])

    try {
      const feedback = await withRetry(
        () =>
          apiFetch('/api/simulation/answer', {
            method: 'POST',
            body: JSON.stringify({
              sessionId: simulationSessionId,
              answer,
              claimTrack: activeClaimTrack,
              simulationMode: simulationModeRef.current,
            }),
          }),
        { retries: 1, delayMs: 550 },
      )
      setSimulationSessionId(feedback?.sessionId || simulationSessionId)
      setSimulationReferences(Array.isArray(feedback?.references) ? feedback.references : [])
      await apiFetchWithFallback(
        ['/api/committee-prep/practice-session', '/api/case-prep/committee-prep/practice-session'],
        {
          method: 'POST',
          body: JSON.stringify({ question: previousQuestion, answer }),
        },
      ).catch(() => null)

      const isOpenConversation = (feedback?.mode || simulationModeRef.current) === 'open'
      const levelLabel =
        feedback?.level === 'strong' ? '🟢 חזק' : feedback?.level === 'partial' ? '🟡 חלקי' : '🔴 תשובה חלשה'
      const primaryReply = feedback?.doctorReply || `${levelLabel}\n${feedback?.feedback || ''}`
      const openModeReply = [
        primaryReply,
        !feedback?.done && feedback?.nextQuestion ? `נוכל להמשיך מכאן גם עם: ${feedback.nextQuestion}` : '',
      ]
        .filter(Boolean)
        .join('\n\n')

      setSimulationMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: isOpenConversation ? openModeReply : primaryReply,
        },
        ...(!isOpenConversation
          ? [{ role: 'assistant', text: feedback?.nextQuestion || 'תודה. נמשיך לשאלה הבאה.' }]
          : []),
      ])
    } catch (error) {
      const message = extractApiErrorMessage(error, 'לא הצלחנו לשלוח את התשובה כרגע. נסה/י שוב.')
      setSimulationError(message)
      setSimulationMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: `⚠️ ${message}`,
        },
      ])
    } finally {
      setSimulationBusy(false)
    }
  }

  async function sendSimulationAnswer(event) {
    event.preventDefault()
    await submitSimulationAnswer(simulationInput)
  }

  useEffect(() => {
    submitSimulationAnswerRef.current = submitSimulationAnswer
  }, [submitSimulationAnswer])

  function startVoiceCapture() {
    if (simulationChannelRef.current !== 'voice') return
    if (!voiceSupported || !recognitionRef.current) {
      setVoiceError('הדפדפן לא תומך בזיהוי קול. אפשר להקליד כרגיל.')
      return
    }
    if (voiceListening || simulationBusyRef.current) return
    setVoiceError('')
    try {
      recognitionRef.current.start()
    } catch {
      setVoiceError('לא הצלחנו להתחיל האזנה. נסה/י שוב.')
    }
  }

  function switchToChatMode() {
    setSimulationChannel('chat')
    setSimulationMode('open')
    setSimulationError('')
    setVoiceError('')
    stopVoiceCapture()
  }

  function stopVoiceCapture() {
    if (!recognitionRef.current) return
    try {
      recognitionRef.current.stop()
    } catch {
      // noop
    }
  }

  function readLastDoctorMessage() {
    const lastAssistant = [...simulationMessages].reverse().find((message) => message.role === 'assistant')
    if (!lastAssistant?.text) return
    speakAssistantText(lastAssistant.text)
  }

  function exportSimulationSummary() {
    const content = simulationMessages
      .map((msg) => `${msg.role === 'assistant' ? 'מערכת' : 'משתמש'}: ${msg.text}`)
      .join('\n\n')
    downloadTextFile('committee-simulation-summary.txt', content || 'אין תוכן סימולציה לייצוא')
  }

  async function loadBodyJournal() {
    const res = await apiFetch('/api/body-journal')
    setBodyJournal(Array.isArray(res?.items) ? res.items : [])
  }

  async function loadBodyMapSupportData() {
    try {
      const [docsRes, profileRes, onboardingRes] = await Promise.all([
        apiFetch('/api/documents'),
        apiFetch('/api/profile'),
        apiFetch('/api/onboarding'),
      ])
      setBodyMapDocs(Array.isArray(docsRes?.items) ? docsRes.items : [])
      setBodyMapProfile(profileRes || null)
      setBodyMapOnboarding(onboardingRes || null)
    } catch {
      setBodyMapDocs([])
      setBodyMapProfile(null)
      setBodyMapOnboarding(null)
    }
  }

  function openDoctorWordingHelper(topic, supportingText = '') {
    const prompt = supportingText
      ? `נסח ניסוח רפואי מדויק לרופא עבור ${topic}. הקשר: ${supportingText}`
      : `נסח ניסוח רפואי מדויק לרופא עבור ${topic}`
    setKnowledgeQuery(prompt)
    setKnowledgeView('search')
    setActivePage('knowledge')
    void submitKnowledgeQuery(prompt)
  }

  async function updateBodyJournalEntry(entryId, payload) {
    if (!entryId) return null
    return apiFetch(`/api/body-journal/${entryId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    })
  }

  async function refreshBodyMapSurface() {
    await Promise.all([loadBodyJournal(), loadBodyMapSupportData(), loadAnalysisData(), loadProcessData(), loadDashboardData()])
  }

  async function saveSymptom() {
    if (!selectedPart) return

    const frequency = [...symptomForm.frequencyTags]
    if (symptomForm.timesPerDay) {
      frequency.push(`מספר פעמים ביום: ${symptomForm.timesPerDay}`)
    }

    const functionalMetrics = [
      symptomForm.standingMinutes ? `קושי בעמידה מעל ${symptomForm.standingMinutes} דקות` : '',
      symptomForm.walkingMeters ? `קושי בהליכה מעל ${symptomForm.walkingMeters} מטר` : '',
      symptomForm.liftingKg ? `קושי בהרמת חפצים מעל ${symptomForm.liftingKg} ק"ג` : '',
    ].filter(Boolean)

    const functionalLimits = [...functionalMetrics, ...symptomForm.functionalImpacts].filter(Boolean)

    const aggravatingFlags = [
      symptomForm.worseAtCold ? 'מחמיר בקור' : '',
      symptomForm.worseAtEffort ? 'מחמיר במאמץ' : '',
      symptomForm.worseAtNight ? 'מחמיר בלילה' : '',
    ].filter(Boolean)

    const noteParts = [
      symptomForm.side ? `צד: ${symptomForm.side}` : '',
      symptomForm.startDate ? `ממתי: ${symptomForm.startDate}` : '',
      symptomForm.injuryTags.length ? `פגיעות מסומנות: ${symptomForm.injuryTags.join(', ')}` : '',
      symptomForm.movementStates.length ? `מצבי תנועה מחמירים: ${symptomForm.movementStates.join(', ')}` : '',
      aggravatingFlags.length ? `מאפייני החמרה: ${aggravatingFlags.join(', ')}` : '',
      symptomForm.freeFunctionalNote ? `הערה תפקודית: ${symptomForm.freeFunctionalNote}` : '',
    ].filter(Boolean)

    await apiFetch('/api/symptoms', {
      method: 'POST',
      body: JSON.stringify({
        bodyPart: selectedPart,
        symptomType: symptomForm.painType || 'כאב כרוני',
        severity: symptomForm.severity,
        timing: symptomForm.painPattern,
        frequency,
        painQualities: uniqueStringList([symptomForm.painType, ...symptomForm.injuryTags]),
        neuroSymptoms: symptomForm.accompanyingSymptoms,
        vascularSymptoms: symptomForm.accompanyingSymptoms.includes('נפיחות') ? ['נפיחות'] : [],
        functionalLimits,
        trigger: [symptomForm.trigger, ...aggravatingFlags].filter(Boolean).join(' | '),
        reliefFactors: symptomForm.relief || '',
        duration: symptomForm.startDate ? `מאז ${symptomForm.startDate}` : '',
        affectsFunction: functionalLimits.join(' | '),
        note: noteParts.join(' | '),
      }),
    })
    setSymptomEditorOpen(false)
    setSymptomForm(createEmptySymptomForm())
    await loadBodyJournal()
  }

  async function createTasksFromSystemRecommendation() {
    try {
      await apiFetch('/api/tasks/recheck', { method: 'POST' })
      await Promise.all([loadProcessData(), loadDashboardData(), loadAnalysisData()])
      setDocumentsActionFeedback('מנוע החוקים רענן את הפערים והמשימות לפי מצב התיק הנוכחי.')
      setActivePage('tasks')
    } catch {
      setDocumentsActionFeedback('לא הצלחנו לרענן את המשימות כרגע.')
    }
  }

  async function createTasksFromDocumentGuidance(guidance, docTitle = '', options = {}) {
    const shouldRefresh = options.refresh !== false

    try {
      await apiFetch('/api/tasks/recheck', { method: 'POST' })
      setDocumentsActionFeedback(
        docTitle ? `מנוע החוקים עודכן אחרי ניתוח המסמך "${docTitle}".` : 'מנוע החוקים עודכן אחרי ניתוח המסמך.',
      )
      if (shouldRefresh) {
        await Promise.all([loadProcessData(), loadDashboardData(), loadAnalysisData()])
      }
    } catch {
      setDocumentsActionFeedback('לא הצלחנו ליצור משימות אוטומטיות כרגע.')
    }
  }

  async function createRegulationSupportTask(regulationTitle = '', reason = '') {
    const resolvedTitle = String(regulationTitle || '').trim() || 'סעיף תקנה'
    const resolvedReason = String(reason || '').trim()
    const regulationMatch = (Array.isArray(analysisData.regulationMatches) ? analysisData.regulationMatches : []).find((item) => {
      const title = String(item.regulationTitle || item.domainLabel || '').trim()
      return title === resolvedTitle || title.includes(resolvedTitle) || resolvedTitle.includes(title)
    })
    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: `העלה מסמך רפואי תומך לתקנה זו: ${resolvedTitle}`,
          shortDescription:
            resolvedReason ||
            'נדרש מסמך רפואי נוסף או ניסוח רפואי מדויק כדי לחזק את ההתאמה לסעיף.',
          fullReason:
            resolvedReason ||
            'נדרש מסמך רפואי נוסף או ניסוח רפואי מדויק כדי לחזק את ההתאמה לסעיף.',
          whatToDo: 'פתח את מסך התאמה לתקנות ובדוק אילו ראיות או ניסוחים חסרים לסעיף.',
          priority: 'high',
          sourceType: 'regulation_match',
          sourceReferenceId: regulationMatch?.id || regulationMatch?.regulationId || resolvedTitle,
          relatedRegulationId: regulationMatch?.regulationId || '',
          relatedDocumentId: regulationMatch?.relatedDocumentIds?.[0] || '',
          relatedBodyMapEntryId: regulationMatch?.relatedBodyMapEntryIds?.[0] || '',
          taskType: 'regulation_support',
          regulationHint: resolvedTitle,
          createdByRuleId: 'rule_weak_regulation_match',
          autoClosable: true,
          resolutionConditionSummary: 'המשימה תיסגר כאשר תתווסף ראיה רפואית מספקת לתקנה זו.',
        }),
      })
      setRightsActionFeedback(`נוצרה משימת חיזוק לסעיף ${resolvedTitle}.`)
      await Promise.all([loadProcessData(), loadDashboardData(), loadAnalysisData()])
      setActivePage('tasks')
    } catch {
      setRightsActionFeedback('לא הצלחנו ליצור משימת חיזוק תקנה כרגע.')
    }
  }

  function scrollToAnalysisSection(sectionId) {
    if (typeof document === 'undefined') return
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function openAnalysisItemSource(item) {
    if (!item) return
    const firstDocId = Array.isArray(item.relatedDocumentIds) ? item.relatedDocumentIds[0] : ''
    const linkedDoc = bodyMapDocs.find((doc) => doc.id === firstDocId)
    if (linkedDoc) {
      setDocumentsPreview(linkedDoc)
      setActivePage('documents')
      return
    }

    const firstBodyEntryId = Array.isArray(item.relatedBodyMapEntryIds) ? item.relatedBodyMapEntryIds[0] : ''
    const linkedBodyEntry = bodyJournal.find((entry) => entry.id === firstBodyEntryId)
    if (linkedBodyEntry) {
      setSelectedPart(linkedBodyEntry.bodyPart || '')
      setActivePage('body')
      return
    }

    const firstRegulationId = Array.isArray(item.relatedRegulationIds) ? item.relatedRegulationIds[0] : ''
    if (firstRegulationId || item.sourceType === 'regulation_match') {
      setActivePage('rights')
      return
    }

    if (Array.isArray(item.linkedTasks) && item.linkedTasks.length > 0) {
      setActivePage('tasks')
      return
    }

    setDocumentsActionFeedback('המקור המלא יוצג בקרוב.')
  }

  function uploadSupportingDocumentForAnalysisItem(item) {
    if (!item) return
    const categoryHint =
      bodyMapDocs.find((doc) => item.relatedDocumentIds?.includes(doc.id))?.category ||
      item.title ||
      ''
    setDocumentUploadForm((prev) => ({
      ...prev,
      category: prev.category || categoryHint,
      title: prev.title || item.title || '',
    }))
    setActivePage('documents')
    openDocumentUploadModal()
  }

  async function createTaskFromAnalysisItem(item) {
    if (!item?.createdByRuleId) {
      setDocumentsActionFeedback('יצירת משימה מהפריט הזה תתחבר בקרוב.')
      return
    }

    if (Array.isArray(item.linkedTasks) && item.linkedTasks.length > 0) {
      setActivePage('tasks')
      return
    }

    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: item.title,
          shortDescription: item.missingEvidence || item.summary,
          fullReason: item.whyItMatters || item.summary,
          whatToDo: item.nextActionText || item.missingEvidence || item.summary,
          priority: item.type === 'CRITICAL' ? 'high' : 'medium',
          sourceType: item.sourceType || 'missing_evidence_rule',
          sourceReferenceId: item.sourceReferenceId || '',
          relatedDocumentId: item.relatedDocumentIds?.[0] || '',
          relatedRegulationId: item.relatedRegulationIds?.[0] || '',
          relatedBodyMapEntryId: item.relatedBodyMapEntryIds?.[0] || '',
          createdByRuleId: item.createdByRuleId,
          taskType:
            item.sourceType === 'regulation_match'
              ? 'regulation_support'
              : item.sourceType === 'body_map_entry'
                ? 'symptom_followup'
                : 'document_followup',
          sourceCategory: item.sourceType || 'analysis',
          autoClosable: true,
          resolutionConditionSummary: 'המשימה תיסגר כאשר הראיה הדרושה תתווסף או כאשר תנאי הניתוח ייפתר.',
        }),
      })
      await Promise.all([loadProcessData(), loadDashboardData(), loadAnalysisData()])
      setDocumentsActionFeedback(`נוצרה משימה חדשה עבור "${item.title}".`)
    } catch {
      setDocumentsActionFeedback('לא הצלחנו ליצור משימה מהפריט הזה כרגע.')
    }
  }

  function resetDocumentUploadState({ keepModal = false } = {}) {
    if (!keepModal) setDocumentUploadModalOpen(false)
    setDocumentUploadAdvancedOpen(false)
    setDocumentUploadDropActive(false)
    setDocumentUploadFile(null)
    setDocumentUploadFiles([])
    setDocumentUploadForm({
      title: '',
      category: '',
      specialty: '',
      documentDate: '',
      source: '',
      summaryText: '',
      findings: '',
    })
    setDocumentScanResult(null)
    setDocumentUploadError('')
    setDocumentUploadStatus('')
    setDocumentUploadStage('')
    setDocumentUploadProgress(0)
  }

  function openDocumentUploadModal() {
    resetDocumentUploadState({ keepModal: true })
    setDocumentUploadModalOpen(true)
  }

  function applyDocumentUploadSelection(fileList, source = 'העלאה ידנית') {
    const candidates = Array.from(fileList || []).slice(0, 30)
    const validFiles = candidates.filter((file) => {
      const extension = String(file?.name || '')
        .split('.')
        .pop()
        ?.toLowerCase()
      return (
        extension &&
        DOCUMENT_UPLOAD_ACCEPTED_EXTENSIONS.includes(extension) &&
        Number(file?.size || 0) <= DOCUMENT_UPLOAD_MAX_BYTES
      )
    })
    const invalidCount = candidates.length - validFiles.length
    const nextFiles = validFiles
    const nextFile = nextFiles[0] || null
    setDocumentUploadDropActive(false)
    setDocumentUploadFiles(nextFiles)
    setDocumentUploadFile(nextFile)
    setDocumentScanResult(null)
    setDocumentUploadError('')
    setDocumentUploadStage('')
    setDocumentUploadProgress(0)
    if (invalidCount > 0) {
      setDocumentUploadError('חלק מהקבצים לא נבחרו: נתמכים רק PDF, DOC, DOCX, JPG, PNG ועד 25MB לקובץ.')
    }
    if (nextFiles.length > 1) {
      setDocumentUploadStatus(`נבחרו ${nextFiles.length} קבצים ב${source}. המערכת תעלה אותם בתור ותסרוק אוטומטית.`)
    } else {
      setDocumentUploadStatus(nextFile ? `נבחר קובץ ב${source}: ${nextFile.name}. לחץ על "העלה, סרוק ושמור בתיקייה".` : '')
    }
  }

  function handleDocumentUploadDragOver(event) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDocumentUploadDropActive(true)
  }

  function handleDocumentUploadDragLeave(event) {
    event.preventDefault()
    const relatedTarget = event.relatedTarget
    if (relatedTarget instanceof Node && event.currentTarget.contains(relatedTarget)) return
    setDocumentUploadDropActive(false)
  }

  function handleDocumentUploadDrop(event) {
    event.preventDefault()
    event.stopPropagation()
    const droppedFiles = event.dataTransfer?.files
    if (!droppedFiles?.length) {
      setDocumentUploadDropActive(false)
      return
    }
    applyDocumentUploadSelection(droppedFiles, 'העלאה בגרירה')
  }

  function applyDocumentScanSuggestedFields(suggested = {}) {
    if (!suggested || typeof suggested !== 'object') return
    setDocumentUploadForm((prev) => ({
      ...prev,
      title: suggested.title || prev.title,
      category: suggested.category || prev.category,
      specialty: suggested.specialty || prev.specialty,
      documentDate: suggested.documentDate || prev.documentDate,
      source: suggested.source || prev.source,
      summaryText: suggested.summaryText || prev.summaryText,
      findings: suggested.findings || prev.findings,
    }))
  }

  async function scanCurrentUploadDocument() {
    const fileToScan = documentUploadFiles[0] || documentUploadFile
    if (!fileToScan) {
      setDocumentUploadError('יש לבחור קובץ לפני סריקה.')
      return
    }

    setDocumentUploadBusy(true)
    setDocumentUploadError('')
    setDocumentUploadStatus('')

    try {
      const formData = new FormData()
      formData.append('file', fileToScan)
      Object.entries(documentUploadForm).forEach(([key, value]) => {
        if (String(value || '').trim()) formData.append(key, String(value))
      })

      const scan = await apiFetchWithFallback(['/api/documents/scan', '/api/case-prep/documents/scan'], {
        method: 'POST',
        body: formData,
      })
      setDocumentScanResult(scan || null)
      setRecentDocumentInsight(scan || null)
      applyDocumentScanSuggestedFields(scan?.suggested || {})

      const qualityLabel = scan?.guidance?.quality?.label || ''
      const folder = scan?.ai?.folder || inferDocumentFolderFromCategory(scan?.suggested?.category || '')
      setDocumentUploadStatus(
        qualityLabel
          ? `הסריקה הושלמה. איכות מסמך: ${qualityLabel}. תיקייה מוצעת: ${folder}.`
          : `הסריקה הושלמה. תיקייה מוצעת: ${folder}.`,
      )
    } catch (error) {
      setDocumentUploadError(extractApiErrorMessage(error, 'לא הצלחנו לנתח את המסמך. נסה להעלות שוב או קובץ ברור יותר.'))
    } finally {
      setDocumentUploadBusy(false)
    }
  }

  async function uploadCurrentDocument() {
    const queue = documentUploadFiles.length > 0 ? documentUploadFiles : documentUploadFile ? [documentUploadFile] : []
    if (queue.length === 0) {
      setDocumentUploadError('יש לבחור קובץ לפני שמירה.')
      return
    }

    setDocumentUploadBusy(true)
    setDocumentUploadError('')
    setDocumentUploadStatus('')
    setDocumentUploadStage('uploading')
    setDocumentUploadProgress(12)

    try {
      let processed = 0
      let lastCreated = null

      for (const file of queue) {
        setDocumentUploadStatus(
          queue.length > 1
            ? `מעלה ${processed + 1} מתוך ${queue.length}: ${file.name}`
            : `מעלה: ${file.name}`,
        )
        setDocumentUploadStage('uploading')
        setDocumentUploadProgress(Math.max(12, Math.round((processed / queue.length) * 100)))
        const formData = new FormData()
        formData.append('file', file)
        Object.entries(documentUploadForm).forEach(([key, value]) => {
          if (String(value || '').trim()) formData.append(key, String(value))
        })

        const created = await apiFetchWithFallback(['/api/documents/upload', '/api/case-prep/documents/upload'], {
          method: 'POST',
          body: formData,
        })
        setDocumentUploadStage('ocr_processing')
        setDocumentUploadProgress(Math.max(35, Math.round(((processed + 0.35) / queue.length) * 100)))
        setDocumentUploadStage('ai_analysis')
        setDocumentUploadProgress(Math.max(62, Math.round(((processed + 0.7) / queue.length) * 100)))
        lastCreated = created
        setRecentDocumentInsight(created?.auto || null)
        await createTasksFromDocumentGuidance(
          created?.auto?.guidance || created?.guidance,
          created?.title || file?.name || '',
          { refresh: false },
        )
        processed += 1
        setDocumentUploadProgress(Math.max(78, Math.round((processed / queue.length) * 100)))
      }

      if (userSettings.autoAnalyzeAfterUpload) {
        setDocumentUploadStage('rule_engine')
        setDocumentUploadProgress(90)
        await runAnalysis().catch(() => null)
      }

      await Promise.all([
        loadBodyMapSupportData(),
        loadProcessData(),
        loadDashboardData(),
        loadCommitteePrepData(),
        loadAnalysisData(),
      ])

      const created = lastCreated || null
      const savedFolder =
        created?.file?.folder ||
        created?.auto?.ai?.folder ||
        inferDocumentFolderFromCategory(created?.category || created?.specialty)
      const resolvedTitle = created?.title || created?.auto?.suggested?.title || queue[0]?.name || 'מסמך רפואי'
      const ruleHint =
        created?.auto?.guidance?.rule?.label || created?.auto?.guidance?.regulationMatch?.regulationTitle || ''
      setDocumentUploadStage('completed')
      setDocumentUploadProgress(100)
      if (queue.length > 1) {
        setDocumentsActionFeedback(`${queue.length} מסמכים נשמרו בהצלחה וסונכרנו למערכת.`)
      } else {
        setDocumentsActionFeedback(
          ruleHint
            ? `נשמר "${resolvedTitle}" בתיקיית "${savedFolder}". המסמך חובר לדרישה: ${ruleHint}.`
            : `נשמר "${resolvedTitle}" בתיקיית "${savedFolder}" וחובר אוטומטית למנוע הפערים והמשימות.`,
        )
      }
      resetDocumentUploadState()
    } catch (error) {
      setDocumentUploadStage('error')
      setDocumentUploadError(extractApiErrorMessage(error, 'לא הצלחנו לנתח את המסמך. נסה להעלות שוב או קובץ ברור יותר.'))
    } finally {
      setDocumentUploadBusy(false)
    }
  }

  async function saveDocumentMetadata() {
    if (!documentsPreview?.id) return
    setDocumentMetaSaving(true)
    try {
      const updated = await apiFetch(`/api/documents/${documentsPreview.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: documentsPreview.title,
          category: documentsPreview.category,
          documentDate: documentsPreview.documentDate,
          source: documentsPreview.source,
        }),
      })
      setDocumentsPreview(updated || documentsPreview)
      await Promise.all([loadBodyMapSupportData(), loadProcessData(), loadDashboardData(), loadAnalysisData()])
      setDocumentsActionFeedback('פרטי המסמך עודכנו בהצלחה.')
    } catch (error) {
      setDocumentsActionFeedback(extractApiErrorMessage(error, 'עדכון פרטי המסמך לא מחובר כרגע.'))
    } finally {
      setDocumentMetaSaving(false)
    }
  }

  async function createDocumentTask(doc, mode) {
    const title = doc?.title || 'מסמך רפואי'
    const byMode =
      mode === 'missing'
        ? {
            taskTitle: `חסר מסמך: ${title}`,
            taskDescription: 'נדרש להשלים מסמך כדי לחזק את התיק לקראת ועדה.',
            priority: 'high',
          }
        : mode === 'new_version'
          ? {
              taskTitle: `עדכון גרסה למסמך: ${title}`,
              taskDescription: 'מומלץ לצרף גרסה עדכנית יותר לפני הוועדה.',
              priority: 'medium',
            }
          : {
              taskTitle: `בדיקה ידנית למסמך: ${title}`,
              taskDescription: 'נדרש מעבר ידני על המסמך מול תקנות רלוונטיות.',
              priority: 'medium',
            }
    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: byMode.taskTitle,
          shortDescription: byMode.taskDescription,
          fullReason: byMode.taskDescription,
          whatToDo: byMode.taskDescription,
          priority: byMode.priority,
          sourceType: 'uploaded_document',
          relatedDocumentId: doc?.id || '',
          taskType: 'medical_document',
        }),
      })
      await loadProcessData()
      setDocumentsActionFeedback('המשימה נוספה בהצלחה.')
    } catch {
      setDocumentsActionFeedback('לא הצלחנו להוסיף משימה כרגע.')
    }
  }

  async function deleteDocument(doc) {
    if (!doc?.id) return
    const approved = typeof window === 'undefined' ? true : window.confirm(`למחוק את המסמך "${doc.title || 'מסמך'}"?`)
    if (!approved) return
    try {
      await apiFetch(`/api/documents/${doc.id}`, { method: 'DELETE' })
      setDocumentsPreview(null)
      await Promise.all([loadBodyMapSupportData(), loadProcessData(), loadDashboardData(), loadAnalysisData()])
      setDocumentsActionFeedback('המסמך נמחק בהצלחה.')
    } catch {
      setDocumentsActionFeedback('לא הצלחנו למחוק את המסמך כרגע.')
    }
  }

  async function toggleTaskDone(task, checked) {
    if (!task?.id) return
    let closureReason = ''
    if (checked) {
      const approved = typeof window === 'undefined' ? true : window.confirm(`לסמן את "${task.title || 'המשימה'}" כהושלמה?`)
      if (!approved) return
      closureReason =
        typeof window === 'undefined'
          ? 'המסמך או הפעולה הושלמו'
          : window.prompt('מה הושלם בפועל?', 'המסמך או הפעולה הושלמו') || 'המסמך או הפעולה הושלמו'
    }
    try {
      setTasksActionFeedback('')
      await apiFetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: checked ? 'completed' : 'open',
          closureReason,
          canonicalKey: task.canonicalKey || '',
        }),
      })
      await Promise.all([loadProcessData(), loadDashboardData(), loadAnalysisData()])
      setTasksActionFeedback(checked ? 'המשימה סומנה כהושלמה.' : 'המשימה נפתחה מחדש.')
    } catch {
      setTasksActionFeedback('לא הצלחנו לעדכן את המשימה כרגע.')
    }
  }

  async function createWorseningTask(signal) {
    if (!signal?.bodyPart) return
    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: `החמרה מדווחת באזור ${signal.bodyPart}`,
          shortDescription: `נרשמה עלייה בעוצמת כאב מ-${signal.previousSeverity} ל-${signal.latestSeverity}.`,
          fullReason: `נרשמה עלייה בעוצמת כאב מ-${signal.previousSeverity} ל-${signal.latestSeverity}. מומלץ לתעד בביקור הבא.`,
          whatToDo: 'עדכן במפת הגוף את ההחמרה והעלה מסמך רפואי תומך אם קיים.',
          priority: 'high',
          sourceType: 'body_map_entry',
          taskType: 'symptom_followup',
          relatedBodyPart: signal.bodyPart,
        }),
      })
      setDocumentsActionFeedback(`נוספה משימת החמרה עבור ${signal.bodyPart}.`)
      await Promise.all([loadProcessData(), loadDashboardData(), loadAnalysisData()])
    } catch {
      setDocumentsActionFeedback('לא הצלחנו ליצור משימת החמרה כרגע.')
    }
  }

  function applyPainTemplate(entry) {
    if (!entry) return
    setSelectedPart(entry.bodyPart || selectedPart)
    setSymptomForm((prev) => ({
      ...prev,
      painType: entry.symptomType || prev.painType,
      severity: Number(entry.severity) || prev.severity,
      painPattern: entry.timing || prev.painPattern,
      trigger: entry.trigger || '',
      relief: entry.reliefFactors || '',
      freeFunctionalNote: entry.note || '',
    }))
  }

  function severityLabelFromScore(score) {
    const value = Number(score) || 0
    if (value >= 8) return 'קשה'
    if (value >= 6) return 'בינוני'
    return 'קל'
  }

  function renderSystemRecommendationCard({ compact = false } = {}) {
    const lines = systemGapItems.length > 0 ? systemGapItems : ['EMG עדכני', 'חוות דעת אורתופד', 'סיכום נוירולוג']
    return (
      <section className={compact ? 'system-recommendation is-compact' : 'system-recommendation'}>
        <p className="panel-label">המלצת מערכת</p>
        <h3>כדי לחזק את התיק, מומלץ להוסיף:</h3>
        <ul>
          {lines.map((item, idx) => (
            <li key={`${item}-${idx}`}>{item}</li>
          ))}
        </ul>
        <div className="system-recommendation-actions">
          <button type="button" className="secondary" onClick={() => void createTasksFromSystemRecommendation()}>
            צור משימות
          </button>
          <button type="button" className="secondary" onClick={() => setActivePage('documents')}>
            העלה מסמך
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setKnowledgeQuery(`הסבר המלצה: ${lines.join(', ')}`)
              setActivePage('knowledge')
            }}
          >
            הסבר
          </button>
        </div>
      </section>
    )
  }

  function renderLoginPage() {
    const loginHelperText = isSupabaseConfigured ? uiText(currentLanguage, 'login.secureFast') : uiText(currentLanguage, 'login.googleUnavailable')

    return (
      <div className={`auth-shell auth-shell-login-premium dir-${currentDirection} lang-${currentLanguage}`} dir={currentDirection}>
        <section className="auth-screen-card auth-screen-login auth-screen-login-premium" aria-labelledby="auth-login-title">
          <div className="auth-login-grid">
            <div className="auth-login-main">
              <div className="auth-login-toprow">
                <div className="auth-login-brand">
                  <div className="auth-login-brand-icon">
                    <BrandMark compact />
                  </div>
                  <div className="auth-login-brand-copy">
                    <strong>{APP_NAME}</strong>
                    <span>{currentLanguage === 'en' ? 'Smart medical-legal intelligence' : 'מודיעין רפואי־משפטי חכם'}</span>
                  </div>
                </div>
                <div className="auth-login-toprow-actions">
                  {renderLanguageSwitcher()}
                  <p className="auth-login-progress-chip">{uiText(currentLanguage, 'login.secureStep')}</p>
                </div>
              </div>

              <div className="auth-login-copy">
                <h1 id="auth-login-title">{uiText(currentLanguage, 'login.headline')}</h1>
                <p className="auth-login-subtitle">{uiText(currentLanguage, 'login.subtitle')}</p>
              </div>

              <ul className="auth-login-value-list" aria-label={uiText(currentLanguage, 'login.benefitsAria')}>
                {LOGIN_VALUE_POINTS.map((point) => (
                  <li key={point}>
                    <CheckCircle2 size={18} strokeWidth={2.3} aria-hidden="true" />
                    <span>
                      {currentLanguage === 'en'
                        ? point === LOGIN_VALUE_POINTS[0]
                          ? 'Smart detection of documents, gaps, and tasks'
                          : point === LOGIN_VALUE_POINTS[1]
                            ? 'Connect medical findings to relevant regulations'
                            : 'Structured preparation for committee and next steps'
                        : point}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="auth-login-cta-block">
                <button
                  type="button"
                  className="auth-primary-cta auth-google-cta auth-google-cta-premium"
                  onClick={signInWithGoogle}
                  disabled={authLoading || !isSupabaseConfigured}
                >
                  {authLoading ? (
                    'טוען...'
                  ) : (
                    <>
                      <span className="auth-google-logo" aria-hidden="true">
                        <svg viewBox="0 0 24 24" focusable="false">
                          <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.3-2.04 3.01l3.3 2.56c1.92-1.77 3.03-4.38 3.03-7.48 0-.71-.06-1.4-.18-2.05H12Z" />
                          <path fill="#34A853" d="M12 22c2.73 0 5.02-.91 6.7-2.47l-3.3-2.56c-.91.61-2.08.98-3.4.98-2.61 0-4.82-1.76-5.61-4.12l-3.42 2.64A10 10 0 0 0 12 22Z" />
                          <path fill="#4A90E2" d="M6.39 13.83A5.98 5.98 0 0 1 6.08 12c0-.64.11-1.26.31-1.83L2.97 7.53A10 10 0 0 0 2 12c0 1.61.38 3.14.97 4.47l3.42-2.64Z" />
                          <path fill="#FBBC05" d="M12 6.04c1.48 0 2.81.51 3.86 1.52l2.9-2.9C17.01 3 14.72 2 12 2a10 10 0 0 0-9.03 5.53l3.42 2.64C7.18 7.8 9.39 6.04 12 6.04Z" />
                        </svg>
                      </span>
                      <span>{uiText(currentLanguage, 'login.startWithGoogle')}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="auth-login-fallback-cta"
                  onClick={continueWithoutGoogle}
                >
                  {uiText(currentLanguage, 'login.continueWithoutGoogle')}
                </button>
                <p className="auth-login-skip-note">לא רוצה להירשם עכשיו? אפשר לדלג ולהיכנס ישירות למערכת.</p>
                <p className="auth-cta-subnote">{loginHelperText}</p>
                <p className="auth-login-fallback-note">{uiText(currentLanguage, 'login.continueWithoutGoogleHelper')}</p>
                <p className="auth-login-privacy-note">{uiText(currentLanguage, 'login.noShare')}</p>
              </div>

              <div className="auth-login-flow-pills" aria-label={uiText(currentLanguage, 'login.flowAria')}>
                {LOGIN_FLOW_STEPS.map((step, index) => (
                  <span key={step} className={index === 0 ? 'is-active' : ''}>
                    {index + 1}.{' '}
                    {currentLanguage === 'en'
                      ? step === LOGIN_FLOW_STEPS[0]
                        ? 'Sign in'
                        : step === LOGIN_FLOW_STEPS[1]
                          ? 'Upload documents'
                          : step === LOGIN_FLOW_STEPS[2]
                            ? 'Smart analysis'
                            : 'Committee prep'
                      : step}
                  </span>
                ))}
              </div>

              <section className="auth-login-secure-note" aria-label={uiText(currentLanguage, 'login.secureLogin')}>
                <div className="auth-login-secure-head">
                  <ShieldCheck size={18} strokeWidth={2.2} aria-hidden="true" />
                  <strong>{uiText(currentLanguage, 'login.secureLogin')}</strong>
                </div>
                <ul>
                  <li>{uiText(currentLanguage, 'login.secureItem1')}</li>
                  <li>{uiText(currentLanguage, 'login.secureItem2')}</li>
                  <li>{uiText(currentLanguage, 'login.secureItem3')}</li>
                </ul>
              </section>

              {!authError ? <p className="auth-muted">{authStatus || ''}</p> : null}
              {authError ? <p className="auth-error">{authError}</p> : null}
              <p className="auth-copyright">© {new Date().getFullYear()} {APP_COPYRIGHT_OWNER}. {uiText(currentLanguage, 'app.copyright')}</p>
            </div>

            <aside className="auth-login-side" aria-label={uiText(currentLanguage, 'login.firstValueTitle')}>
              <div className="auth-login-trust-panel">
                <p className="auth-screen-chip auth-screen-chip-soft">{uiText(currentLanguage, 'login.firstLook')}</p>
                <h2>{uiText(currentLanguage, 'login.firstValueTitle')}</h2>
                <p className="auth-login-side-copy">{uiText(currentLanguage, 'login.firstValueBody')}</p>

                <div className="auth-login-trust-grid">
                  {LOGIN_TRUST_PANEL_ITEMS.map((item, index) => (
                    <article key={item.title} className="auth-login-trust-card">
                      <span className="auth-login-trust-index">{String(index + 1).padStart(2, '0')}</span>
                      <strong>
                        {currentLanguage === 'en'
                          ? index === 0
                            ? 'How much is missing in your case'
                            : index === 1
                              ? 'Which areas already have support'
                              : 'What your next action is'
                          : item.title}
                      </strong>
                      <p>
                        {currentLanguage === 'en'
                          ? index === 0
                            ? 'Initial gap detection'
                            : index === 1
                              ? 'Documents, body areas, and matches'
                              : 'Practical and clear guidance'
                          : item.helper}
                      </p>
                    </article>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        </section>
      </div>
    )
  }

  function renderProductOnboarding() {
    const stepFlow = [
      { id: 'documents', label: 'מסמכים רפואיים', icon: 'documents' },
      { id: 'body', label: 'מפת גוף', icon: 'body' },
      { id: 'regulations', label: 'תקנות', icon: 'regulations' },
      { id: 'missing', label: 'חוסרים', icon: 'missing' },
      { id: 'committee', label: 'ועדה', icon: 'committee' },
    ]
    const valuePoints = [
      'מזהה חוסרים בתיק הרפואי לפני שהם הופכים לבעיה.',
      'מחבר בין מסמכים לממצאים ולתקנות רלוונטיות.',
      'עוזר להתכונן לוועדה רפואית בצורה ברורה ומדויקת.',
      'שומר תיעוד מסודר לאורך זמן בין רופאים, בדיקות ווועדה.',
    ]
    const heroPreviews = [
      { label: 'מוכנות תיק', value: '64%', tone: 'primary' },
      { label: 'מסמכים לחיזוק', value: '3', tone: 'warning' },
      { label: 'AI insight', value: 'זוהו פערים', tone: 'neutral' },
    ]

    return (
      <main className="auth-shell">
        <section className="auth-screen-card auth-screen-product auth-product-step" aria-labelledby="auth-product-title">
          <div className="auth-product-step-top">
            <div className="auth-product-step-brand">
              <p className="auth-screen-chip">{APP_NAME}</p>
              <p className="auth-screen-step">שלב 2 מתוך 4</p>
              <p className="auth-product-step-kicker">בדיקה ראשונית של התיק</p>
            </div>
            <button type="button" className="app-signout-btn auth-screen-signout" onClick={signOut}>
              התנתק
            </button>
          </div>

          <div className="auth-product-step-progress" aria-hidden="true">
            <div className="auth-product-step-progress-fill" />
          </div>

          <section className="auth-product-step-hero">
            <p className="auth-product-step-label">MEDLEX</p>
            <h1 id="auth-product-title">תיק רפואי מסודר לוועדה, בלי לפספס פרטים חשובים</h1>
            <p className="auth-screen-subtitle">
              מזהה מסמכים חסרים, מקשר לתקנות, ועוזר לך להציג את המצב הרפואי בצורה ברורה, מדויקת ומוכנה יותר לוועדה.
            </p>
            <div className="auth-product-step-preview" aria-label="תצוגה מקדימה של מצב התיק">
              {heroPreviews.map((preview) => (
                <div key={preview.label} className={`auth-product-step-preview-item is-${preview.tone}`}>
                  <span>{preview.label}</span>
                  <strong>{preview.value}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className="auth-product-step-flow" aria-label="שלבי העבודה במערכת">
            {stepFlow.map((step, index) => (
              <div key={step.id} className="auth-product-step-flow-item">
                <span className="auth-product-step-flow-icon" aria-hidden="true">
                  <ProductOnboardingIcon icon={step.icon} />
                </span>
                <strong>{step.label}</strong>
                {index < stepFlow.length - 1 ? <span className="auth-product-step-flow-arrow" aria-hidden="true">←</span> : null}
              </div>
            ))}
          </section>

          <div className="auth-product-step-grid">
            <section className="auth-product-step-maincard">
              <h2>מה המערכת תעשה עבורך כבר בהתחלה</h2>
              <ul className="auth-product-step-points">
                {valuePoints.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>

              <div className="auth-product-step-actions">
                <button
                  type="button"
                  className="auth-primary-cta auth-primary-cta-xl"
                  onClick={continueToWizard}
                  disabled={introBusy || setupLoading}
                >
                  {introBusy ? 'טוען...' : 'התחל לבנות תיק מסודר'}
                </button>
                <p>כ־10 דקות להגדרה ראשונית</p>
                <div className="auth-product-step-trust" aria-label="הבטחת אמון">
                  <span>המידע נשמר באופן מאובטח</span>
                  <span>המערכת אינה מחליפה ייעוץ רפואי</span>
                </div>
              </div>
            </section>

            <aside className="auth-product-step-side" aria-label="מה קורה בשלב הבא">
              <h3>מה תראה מיד אחר כך</h3>
              <ol>
                <li>סיכום ראשון של מצב התיק והמסמכים הקיימים.</li>
                <li>כיוון למסלול הרלוונטי: ביטוח לאומי או אגף השיקום.</li>
                <li>צעדים ברורים להמשך: מסמכים, תיעוד גוף, תקנות והכנה לוועדה.</li>
              </ol>
            </aside>
          </div>

          {introError ? (
            <div className="auth-error-block" role="alert">
              <p className="auth-error">{introError}</p>
              <button type="button" className="auth-retry-btn" onClick={retryIntroProgress} disabled={introBusy}>
                🔄 נסה שוב
              </button>
            </div>
          ) : null}
          <p className="auth-copyright">© {new Date().getFullYear()} {APP_COPYRIGHT_OWNER}. כל הזכויות שמורות.</p>
        </section>
      </main>
    )
  }

  function renderWizardStep() {
    const routePreview = onboardingRouteByTrack(wizardForm.claimTrack)

    return (
      <main className="auth-shell">
        <section className="auth-screen-card auth-screen-product" aria-labelledby="auth-wizard-title">
          <div className="auth-screen-top">
            <div>
              <p className="auth-screen-chip">{APP_NAME}</p>
              <p className="auth-screen-step">שלב 3 מתוך 4: שאלון משתמש</p>
            </div>
            <button type="button" className="app-signout-btn auth-screen-signout" onClick={signOut}>
              התנתק
            </button>
          </div>

          <h1 id="auth-wizard-title">שאלון אפיון אישי</h1>
          <p className="auth-screen-subtitle">
            נמלא יחד פרטים קצרים כדי להבין את מצבך ולהתאים עבורך זרימת עבודה מדויקת יותר.
          </p>
          <p className="auth-screen-subtitle">
            בסיום נשאל האם התיק מול אגף השיקום או ביטוח לאומי. לפי הבחירה תיכנס/י למסלול 1 (אגף השיקום) או מסלול 2
            (ביטוח לאומי) ותתחיל/י את התהליך המותאם.
          </p>

          <div className="wizard-form-layout">
            <section className="wizard-form-section">
              <h2>פרטים בסיסיים</h2>
              <div className="wizard-grid">
                <label>
                  שם מלא (מ-Gmail)
                  <input value={wizardForm.claimantName} readOnly />
                </label>
                <label>
                  מספר טלפון
                  <input
                    type="tel"
                    inputMode="tel"
                    placeholder="05X-XXXXXXX"
                    value={wizardForm.idNumber}
                    onChange={(e) => setWizardForm((p) => ({ ...p, idNumber: e.target.value }))}
                  />
                </label>
                <label>
                  תאריך לידה
                  <input
                    type="date"
                    value={wizardForm.birthDate}
                    onChange={(e) => setWizardForm((p) => ({ ...p, birthDate: e.target.value }))}
                  />
                </label>
                <label>
                  השלב בהליך השיקום
                  <select
                    value={wizardForm.processStage}
                    onChange={(e) => setWizardForm((p) => ({ ...p, processStage: e.target.value }))}
                  >
                    <option value="">לא בחרתי כרגע</option>
                    {PROCESS_STAGE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="wizard-help">לדוגמה: לפני ועדה, בתהליך שיקום, באשפוז, בשיקום יום או בין ניתוחים.</p>
              </div>
            </section>

            <section className="wizard-form-section">
              <h2>רקע משפחתי ותעסוקתי</h2>
              <div className="wizard-grid">
                <label>
                  מצב משפחתי
                  <select
                    value={wizardForm.maritalStatus}
                    onChange={(e) => setWizardForm((p) => ({ ...p, maritalStatus: e.target.value }))}
                  >
                    <option value="">בחר</option>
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
                    value={wizardForm.childrenCount}
                    onChange={(e) => setWizardForm((p) => ({ ...p, childrenCount: e.target.value }))}
                  />
                </label>
                <label>
                  תמיכה משפחתית
                  <select
                    value={wizardForm.familySupport}
                    onChange={(e) => setWizardForm((p) => ({ ...p, familySupport: e.target.value }))}
                  >
                    <option value="">לא צוין</option>
                    <option value="yes">יש</option>
                    <option value="no">אין</option>
                  </select>
                </label>
                <label>
                  אזור מגורים
                  <input
                    value={wizardForm.city}
                    onChange={(e) => setWizardForm((p) => ({ ...p, city: e.target.value }))}
                  />
                </label>
                <label>
                  מצב תעסוקתי
                  <select
                    value={wizardForm.employmentStatus}
                    onChange={(e) => setWizardForm((p) => ({ ...p, employmentStatus: e.target.value }))}
                  >
                    <option value="">בחר</option>
                    <option value="עובד במשרה מלאה">עובד/ת במשרה מלאה</option>
                    <option value="עובד חלקית">עובד/ת חלקית</option>
                    <option value="לא עובד">לא עובד/ת</option>
                    <option value="סטודנט">סטודנט/ית</option>
                  </select>
                </label>
              </div>
            </section>

            <section className="wizard-form-section wizard-final-question">
              <p className="wizard-final-kicker">שאלה אחרונה (חובה)</p>
              <h2>לאיזה גוף מגישים את התביעה?</h2>
              <p className="wizard-help">בחירה זו קובעת את מסלול העבודה וההתאמות שיופיעו לך מיד אחרי השמירה.</p>
              <div className="wizard-track-grid" role="radiogroup" aria-label="בחירת מסלול תביעה">
                <button
                  type="button"
                  role="radio"
                  className={wizardForm.claimTrack === 'btl' ? 'wizard-track-btn is-active' : 'wizard-track-btn'}
                  aria-checked={wizardForm.claimTrack === 'btl'}
                  onClick={() => setWizardForm((p) => ({ ...p, claimTrack: 'btl' }))}
                >
                  <strong>ביטוח לאומי</strong>
                  <small>מסלול 2: זכויות, חישובי אחוזים ותיעדוף דרישות ביטוח לאומי.</small>
                </button>
                <button
                  type="button"
                  role="radio"
                  className={wizardForm.claimTrack === 'idf' ? 'wizard-track-btn is-active' : 'wizard-track-btn'}
                  aria-checked={wizardForm.claimTrack === 'idf'}
                  onClick={() => setWizardForm((p) => ({ ...p, claimTrack: 'idf' }))}
                >
                  <strong>אגף השיקום</strong>
                  <small>מסלול 1: הכנה לוועדה, חיזוק מסמכים וניהול תיק אגף השיקום.</small>
                </button>
              </div>
              <p className="wizard-route-preview">
                נבחר כרגע: <strong>{routePreview.pathNumber > 0 ? routePreview.pathLabel : 'טרם נבחר'}</strong>
              </p>
            </section>
          </div>

          <div className="wizard-actions">
            <button type="button" className="secondary" onClick={() => setIntroStage('product')}>
              חזור
            </button>
            <button type="button" className="secondary" onClick={skipQuestionnaire} disabled={introBusy}>
              דלג לעכשיו
            </button>
            <button type="button" onClick={saveQuestionnaire} disabled={introBusy}>
              {introBusy ? 'שומר...' : 'שמור והמשך'}
            </button>
          </div>
          {introError ? (
            <div className="auth-error-block" role="alert">
              <p className="auth-error">{introError}</p>
              <button type="button" className="auth-retry-btn" onClick={retryIntroProgress} disabled={introBusy}>
                🔄 נסה שוב
              </button>
            </div>
          ) : null}
          <p className="auth-copyright">© {new Date().getFullYear()} {APP_COPYRIGHT_OWNER}. כל הזכויות שמורות.</p>
        </section>
      </main>
    )
  }

  function renderDocumentsPage() {
    const hasDocuments = filteredDocuments.length > 0
    const actionableTasks = toArray(processState.tasks).filter((task) => isTaskActionable(task) && isTaskRuleBacked(task))
    const nextDocumentTask =
      actionableTasks.find((task) => taskPrimaryRoute(task) === 'documents') ||
      actionableTasks.find((task) => getTaskStatusKey(task) === 'waiting_for_data') ||
      null
    const openTasksCount =
      Number(processState.caseState?.openTasksCount || 0) ||
      toArray(processState.tasks).filter((task) => !isTaskCompleted(task)).length
    const totalLinkedTasks = bodyMapDocs.reduce((sum, doc) => sum + (Array.isArray(doc.linkedTasks) ? doc.linkedTasks.length : 0), 0)
    const totalLinkedRegulations = bodyMapDocs.reduce(
      (sum, doc) => sum + (Array.isArray(doc.linkedRegulations) ? doc.linkedRegulations.length : 0),
      0,
    )
    const analyzedCount = bodyMapDocs.filter((doc) => documentUiStatus(doc) === 'analyzed').length
    const selectedFileNames = documentUploadFiles.slice(0, 4).map((file) => file.name)
    const cameraCaptureSupported = typeof navigator !== 'undefined' && /iphone|ipad|ipod|android/i.test(navigator.userAgent)

    function downloadDocument(doc) {
      const safeFilename = String(doc.fileName || doc.title || 'document').replace(/[^\p{L}\p{N}._-]+/gu, '_')
      const docContent =
        [
          `כותרת: ${doc.title || doc.fileName || 'מסמך רפואי'}`,
          `קטגוריה: ${doc.category || doc.type || '-'}`,
          `תאריך: ${formatDateDisplay(doc.documentDate || doc.uploadedAt || doc.createdAt, '-')}`,
          '',
          doc.analysisSummary || '',
          doc.findings || '',
        ]
          .filter(Boolean)
          .join('\n') || 'אין תוכן לייצוא כרגע.'
      downloadTextFile(`${safeFilename}.txt`, docContent)
    }

    function requestDocumentReplace(doc) {
      setDocumentsActionFeedback(`החלפת קובץ עבור "${doc.title || 'מסמך'}" תתחבר בקרוב.`)
    }

    function handleDocumentsNextAction() {
      if (!hasDocuments || nextDocumentTask) {
        openDocumentUploadModal()
        return
      }
      if (openTasksCount > 0) {
        setActivePage('tasks')
        return
      }
      setActivePage('analysis')
    }

    return (
      <main className="app-shell premium-page-shell">
        <section className="documents-page documents-center-page">
          <div className="page-head-row">
            <div>
              <p className="auth-screen-chip">מרכז מסמכים</p>
              <h1>מסמכים רפואיים</h1>
              <p>מעלים מסמך, מזהים מה חסר, ומחברים אותו לתיק בצורה מסודרת.</p>
            </div>
            <div className="page-head-actions">
              <button type="button" className="auth-primary-cta" onClick={() => openDocumentUploadModal()}>
                העלה מסמך
              </button>
            </div>
          </div>

          <section className="documents-primary-summary" aria-label="מצב מסמכים נוכחי">
            <div className="documents-primary-summary-copy">
              <span className="documents-primary-summary-kicker">מצב המסמכים בתיק</span>
              <h2>{mainBlockerLabel}</h2>
              <p>
                {nextDocumentTask
                  ? `${taskActionText(nextDocumentTask)}`
                  : hasDocuments
                    ? 'המסמכים כבר בתיק. עכשיו בודקים מה חזק, מה חלש, ומה דורש השלמה.'
                    : 'העלה מסמך ראשון כדי להתחיל בניתוח, זיהוי פערים והתאמה לתקנות.'}
              </p>
            </div>
            <div className="documents-primary-summary-meta">
              <article className="documents-primary-stat">
                <span>מוכנות תיק</span>
                <strong>{readinessPercent}%</strong>
              </article>
              <article className="documents-primary-stat">
                <span>חסרים קריטיים</span>
                <strong>{criticalGapCount}</strong>
              </article>
              <article className="documents-primary-stat">
                <span>מסמכים שנותחו</span>
                <strong>{analyzedCount}</strong>
              </article>
            </div>
          </section>

          <section className="documents-controls-bar" aria-label="חיפוש וסינון מסמכים">
            <label className="documents-search-field">
              <span>חיפוש</span>
              <input
                value={documentsQuery}
                onChange={(event) => setDocumentsQuery(event.target.value)}
                placeholder="חפש מסמך / ממצא / תאריך / סוג מסמך"
              />
            </label>
            <label>
              <span>קטגוריה</span>
              <select value={documentsTypeFilter} onChange={(event) => setDocumentsTypeFilter(event.target.value)}>
                <option value="all">כל הקטגוריות</option>
                {documentsTypeOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          </section>

          <section className="documents-dropzone-card" aria-label="העלאת מסמכים">
              <div className="documents-section-head">
                <div>
                  <h2>העלה מסמך חדש</h2>
                  <p>גרור קובץ או בחר מהמחשב. המערכת תסרוק, תנתח ותזהה פערים.</p>
                </div>
              <div className="documents-dropzone-meta">
                <span>PDF / DOC / DOCX / JPG / PNG</span>
                <span>עד 25MB</span>
              </div>
            </div>

            <div
              className={documentUploadDropActive ? 'doc-upload-dropzone is-active' : 'doc-upload-dropzone'}
              onDragOver={handleDocumentUploadDragOver}
              onDragLeave={handleDocumentUploadDragLeave}
              onDrop={handleDocumentUploadDrop}
            >
              <span className="doc-upload-dropzone-label">העלאת מסמך</span>
              <strong>גרור לכאן מסמך רפואי כדי להתחיל ניתוח אוטומטי</strong>
              <p>המסמך יישמר בתיק וייכנס לבדיקה, חוסרים והתאמה לתקנות.</p>
              <input
                id="documents-upload-file-input-inline"
                className="doc-upload-file-input"
                type="file"
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                multiple
                onChange={(event) => applyDocumentUploadSelection(event.target.files, 'העלאה ידנית')}
              />
              <div className="doc-upload-dropzone-actions">
                <label htmlFor="documents-upload-file-input-inline" className="doc-upload-file-trigger">
                  בחר קבצים
                </label>
                <input
                  id="documents-upload-camera-input-inline"
                  className="doc-upload-file-input"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(event) => applyDocumentUploadSelection(event.target.files, 'צילום מהטלפון')}
                />
                <label htmlFor="documents-upload-camera-input-inline" className="secondary documents-camera-trigger">
                  צלם מסמך
                </label>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void uploadCurrentDocument()}
                  disabled={documentUploadBusy || (!documentUploadFile && documentUploadFiles.length === 0)}
                >
                  {documentUploadBusy ? 'מעלה...' : 'העלה מסמך'}
                </button>
              </div>
              <small className="documents-inline-hint">
                {cameraCaptureSupported
                  ? 'אפשר גם לצלם מסמך ישירות מהטלפון.'
                  : 'אפשר להשתמש בכפתור "צלם מסמך" כדי להעלות מסמך ישירות.'}
              </small>
            </div>

            <article className="documents-upload-inline-status">
              <strong>{documentUploadStageLabel(documentUploadStage)}</strong>
              <small>
                {selectedFileNames.length > 0
                  ? selectedFileNames.join(' · ')
                  : 'הקובץ שתעלה כאן יעבור OCR, ניתוח AI, התאמה לתקנות וזיהוי חוסרים.'}
              </small>
            </article>

            <details
              className="doc-upload-advanced"
              open={documentUploadAdvancedOpen}
              onToggle={(event) => setDocumentUploadAdvancedOpen(event.currentTarget.open)}
            >
              <summary>עריכת שדות ידנית</summary>
              <div className="doc-upload-grid">
                <label>
                  כותרת מסמך
                  <input
                    value={documentUploadForm.title}
                    onChange={(event) => setDocumentUploadForm((prev) => ({ ...prev, title: event.target.value }))}
                    placeholder="ברירת מחדל: זיהוי אוטומטי"
                  />
                </label>
                <label>
                  קטגוריה
                  <select
                    value={documentUploadForm.category}
                    onChange={(event) => setDocumentUploadForm((prev) => ({ ...prev, category: event.target.value }))}
                  >
                    <option value="">זיהוי אוטומטי</option>
                    {DOCUMENT_CATEGORY_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  תאריך מסמך
                  <input
                    type="date"
                    value={documentUploadForm.documentDate}
                    onChange={(event) => setDocumentUploadForm((prev) => ({ ...prev, documentDate: event.target.value }))}
                  />
                </label>
                <label>
                  מקור
                  <input
                    value={documentUploadForm.source}
                    onChange={(event) => setDocumentUploadForm((prev) => ({ ...prev, source: event.target.value }))}
                    placeholder="בית חולים / קופת חולים"
                  />
                </label>
              </div>
            </details>

            {documentUploadStatus ? <p className="auth-success">{documentUploadStatus}</p> : null}
            {documentUploadError ? <p className="auth-error">{documentUploadError}</p> : null}
            {documentsActionFeedback ? <p className="auth-success">{documentsActionFeedback}</p> : null}
          </section>

          {!hasDocuments ? (
            <section className="empty-state-card">
              <h3>אין עדיין מסמכים</h3>
              <p className="empty-state-arrow">⬇</p>
              <p>העלה מסמך ראשון כדי להתחיל ניתוח</p>
              <button type="button" className="auth-primary-cta" onClick={() => document.getElementById('documents-upload-file-input-inline')?.click()}>
                העלה מסמך
              </button>
            </section>
          ) : (
            <section className="documents-results-section">
              <div className="documents-section-head">
                <div>
                  <h2>המסמכים שלך</h2>
                </div>
              </div>

              <section className="documents-cards-grid">
                {filteredDocuments.map((doc) => (
                  <article
                    key={doc.id}
                    className="documents-evidence-card is-clickable"
                    role="button"
                    tabIndex={0}
                    onClick={() => setDocumentsPreview(doc)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setDocumentsPreview(doc)
                      }
                    }}
                  >
                    {(() => {
                      const trust = documentTrustState(doc)
                      return (
                        <div className={`documents-trust-banner is-${trust.tone}`}>
                          <strong>{trust.title}</strong>
                          <small>{trust.description}</small>
                        </div>
                      )
                    })()}
                    <div className="documents-evidence-head">
                      <div>
                        <strong>{normalizeDocumentTitle(doc.title || doc.fileName)}</strong>
                        <small>{doc.type || doc.category || 'מסמך'} · {formatDateDisplay(doc.documentDate || doc.uploadedAt || doc.createdAt, '-')}</small>
                      </div>
                      <span className={`status-badge is-${documentUiStatus(doc)}`}>{documentUiStatusLabel(documentUiStatus(doc))}</span>
                    </div>
                    <p>{documentNeedsCareMessage(doc)}</p>
                    <div className="documents-evidence-meta">
                      <small><strong>קטגוריה:</strong> {doc.category || 'אחר'}</small>
                      <small><strong>עוצמת ראיה:</strong> {documentEvidenceStrengthLabel(doc.evidenceStrength)}</small>
                      <small><strong>תקנות קשורות:</strong> {doc.linkedRegulations?.length || 0}</small>
                    </div>
                    <small className="documents-card-hint">לחץ לפתיחת ניתוח המסמך</small>
                  </article>
                ))}
              </section>
            </section>
          )}

          {documentsPreview ? (
            <div className="part-modal-backdrop" role="presentation" onClick={() => setDocumentsPreview(null)}>
              <section className="part-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
                <p className="modal-chip">AI Analysis Panel</p>
                <h2>{normalizeDocumentTitle(documentsPreview.title || documentsPreview.fileName)}</h2>
                <p className="auth-muted">{documentsPreview.category || documentsPreview.type || 'ללא קטגוריה'} · {formatDateDisplay(documentsPreview.documentDate || documentsPreview.uploadedAt || documentsPreview.createdAt, '-')}</p>
                <div className="documents-analysis-panel">
                  <section className={`documents-analysis-section documents-trust-section is-${documentTrustState(documentsPreview).tone}`}>
                    <h3>{documentTrustState(documentsPreview).title}</h3>
                    <p>{documentTrustState(documentsPreview).description}</p>
                    {documentTrustState(documentsPreview).tone !== 'success' ? (
                        <small>במצב כזה המערכת מציגה רק נתונים מובנים ובטוחים יחסית, ולא מסתמכת על OCR שבור.</small>
                    ) : null}
                  </section>
                  <section className="documents-analysis-section">
                    <h3>פרופיל המסמך</h3>
                    <div className="documents-kv-grid">
                      <small><strong>סוג מסמך:</strong> {documentsPreview.type || documentsPreview.category || 'לא זוהה'}</small>
                      <small><strong>תחום רפואי:</strong> {documentListItems(documentsPreview.medicalDomains, 'טרם זוהה').join(' · ')}</small>
                      <small><strong>מקור רפואי:</strong> {documentsPreview.providerName || documentsPreview.source || 'לא זוהה'}</small>
                      <small><strong>רופא/ה:</strong> {documentsPreview.doctorName || 'לא זוהה'}</small>
                      <small><strong>איברים קשורים:</strong> {documentListItems(documentsPreview.detectedBodyAreas, 'לא זוהו').join(' · ')}</small>
                      <small><strong>צד:</strong> {documentsPreview.laterality || 'לא זוהה'}</small>
                      <small><strong>רמת חומרה:</strong> {documentsPreview.severityLabel || 'טרם זוהתה'}</small>
                      <small><strong>ביטחון בסיווג:</strong> {documentConfidenceLabel(documentsPreview.documentTypeConfidence || documentsPreview.categoryConfidence)}</small>
                    </div>
                  </section>
                  <section className="documents-analysis-section">
                    <h3>מה זוהה רפואית</h3>
                    <ul className="doc-guidance-list">
                      {documentListItems(
                        [
                          ...(Array.isArray(documentsPreview.diagnoses) ? documentsPreview.diagnoses : []),
                          ...(Array.isArray(documentsPreview.objectiveFindings) ? documentsPreview.objectiveFindings : []),
                          ...(Array.isArray(documentsPreview.medicalFindings) ? documentsPreview.medicalFindings : []),
                        ],
                        documentTrustState(documentsPreview).tone === 'success'
                          ? 'לא זוהו ממצאים מספקים במסמך זה.'
                          : 'הזיהוי עדיין חלקי, ולכן לא מוצג כאן ממצא רפואי סופי.',
                      ).map((item, index) => <li key={`${item}-${index}`}>{item}</li>)
                      }
                    </ul>
                  </section>
                  <section className="documents-analysis-section">
                    <h3>משמעות תפקודית ורפואית</h3>
                    <ul className="doc-guidance-list">
                      {documentListItems(
                        [
                          ...(Array.isArray(documentsPreview.symptoms) ? documentsPreview.symptoms : []),
                          ...(Array.isArray(documentsPreview.functionalImpact) ? documentsPreview.functionalImpact : []),
                        ],
                        'עדיין לא זוהתה במסמך השפעה תפקודית ברורה.',
                      ).map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}
                    </ul>
                  </section>
                  <section className="documents-analysis-section">
                    <h3>התאמה אפשרית לתקנות</h3>
                    <ul className="doc-guidance-list">
                      {(documentsPreview.linkedRegulations || []).length > 0 ? (
                        documentsPreview.linkedRegulations.map((item) => (
                          <li key={item.id}>
                            <strong>{item.title}</strong>
                            <small>
                              {item.matchLevel === 'exact'
                                ? 'התאמה מדויקת'
                                : item.matchLevel === 'partial'
                                  ? 'התאמה חלקית'
                                  : 'התאמה אפשרית'}{' '}
                              · עוצמת ראיה {documentEvidenceStrengthLabel(item.evidenceStrength)}
                            </small>
                          </li>
                        ))
                      ) : (
                        <li>לא נמצאה התאמה ברורה לתקנה כרגע.</li>
                      )}
                    </ul>
                  </section>
                  <section className="documents-analysis-section">
                    <h3>מה חסר כדי לחזק את התיק</h3>
                    <ul className="doc-guidance-list">
                      {documentListItems(
                        [
                          ...(Array.isArray(documentsPreview.missingEvidence) ? documentsPreview.missingEvidence : []),
                          ...(Array.isArray(documentsPreview.linkedRegulations)
                            ? documentsPreview.linkedRegulations.flatMap((item) => item.missingItems || [])
                            : []),
                        ],
                        'לא זוהו כרגע חסרים מהותיים במסמך זה.',
                      ).map((item, index) => (
                        <li key={`${item}-${index}`}>{item}</li>
                      ))}
                    </ul>
                  </section>
                  <section className="documents-analysis-section">
                    <h3>מה לבקש מהרופא בביקור הבא</h3>
                    <ul className="doc-guidance-list">
                      {documentListItems(
                        documentsPreview.doctorPrepPrompts,
                        'כרגע אין הנחיה ייעודית לרופא. אפשר להמשיך למפת הגוף או למשימות.',
                      ).map((item, index) => (
                        <li key={`${item}-${index}`}>{item}</li>
                      ))}
                    </ul>
                  </section>
                  <section className="documents-analysis-section">
                    <h3>טקסט שחולץ מהמסמך</h3>
                    <div className="documents-extracted-text">
                      <p>{documentsPreview.documentText || 'עדיין לא נשמר טקסט שחולץ למסמך זה.'}</p>
                    </div>
                  </section>
                  <section className="documents-analysis-section">
                    <h3>חוזק הראיה במסמך</h3>
                    <p>{documentEvidenceStrengthLabel(documentsPreview.evidenceStrength)}</p>
                    <small>{documentUiStatusDescription(documentsPreview)}</small>
                  </section>
                  <section className="documents-analysis-section">
                    <h3>צינור עיבוד</h3>
                    <div className="documents-pipeline-list">
                      {documentPipelineSteps(documentsPreview).map((step) => (
                        <span key={step.id} className={`documents-pipeline-pill is-${step.state}`}>
                          {step.label}
                        </span>
                      ))}
                    </div>
                  </section>
                  <section className="documents-analysis-section">
                    <h3>משימות שנוצרו מהמסמך</h3>
                    <ul className="doc-guidance-list">
                      {(documentsPreview.linkedTasks || []).length > 0 ? (
                        documentsPreview.linkedTasks.map((task) => (
                          <li key={task.id}>
                            <strong>{task.title}</strong>
                            <small>{taskReasonText(task)}</small>
                          </li>
                        ))
                      ) : (
                        <li>אין משימות שנוצרו ישירות מהמסמך הזה.</li>
                      )}
                    </ul>
                  </section>
                  <section className="documents-analysis-section">
                    <h3>עריכת פרטי מסמך</h3>
                    <div className="doc-upload-grid">
                      <label>
                        כותרת
                        <input
                          value={documentsPreview.title || ''}
                          onChange={(event) => setDocumentsPreview((prev) => (prev ? { ...prev, title: event.target.value } : prev))}
                        />
                      </label>
                      <label>
                        קטגוריה
                        <select
                          value={documentsPreview.category || ''}
                          onChange={(event) => setDocumentsPreview((prev) => (prev ? { ...prev, category: event.target.value } : prev))}
                        >
                          <option value="">בחר קטגוריה</option>
                          {DOCUMENT_CATEGORY_OPTIONS.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        תאריך
                        <input
                          type="date"
                          value={documentsPreview.documentDate || ''}
                          onChange={(event) => setDocumentsPreview((prev) => (prev ? { ...prev, documentDate: event.target.value } : prev))}
                        />
                      </label>
                      <label>
                        מקור
                        <input
                          value={documentsPreview.source || ''}
                          onChange={(event) => setDocumentsPreview((prev) => (prev ? { ...prev, source: event.target.value } : prev))}
                        />
                      </label>
                    </div>
                  </section>
                </div>
                <div className="wizard-actions">
                  <button type="button" onClick={() => void saveDocumentMetadata()} disabled={documentMetaSaving}>
                    {documentMetaSaving ? 'שומר...' : 'שמור פרטים'}
                  </button>
                  <button type="button" className="secondary" onClick={() => setActivePage('rights')}>
                    פתח התאמה לתקנות
                  </button>
                  <button type="button" className="secondary" onClick={() => setDocumentsPreview(null)}>
                    סגור
                  </button>
                </div>
              </section>
            </div>
          ) : null}

          {documentUploadModalOpen ? (
            <div className="part-modal-backdrop" role="presentation" onClick={() => resetDocumentUploadState()}>
              <section
                className="part-modal documents-upload-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="documents-upload-title"
                onClick={(event) => event.stopPropagation()}
              >
                <p className="modal-chip">העלאה וסריקה</p>
                <h2 id="documents-upload-title">סריקת מסמך ושמירה לתיקייה</h2>
                <p className="auth-muted">
                  בלחיצה אחת המערכת סורקת, נותנת שם אוטומטי, משייכת לתיקייה ומחברת למשימות/פערים.
                </p>

                <div className="doc-upload-grid is-single">
                  <div
                    className={documentUploadDropActive ? 'doc-upload-dropzone is-active' : 'doc-upload-dropzone'}
                    onDragOver={handleDocumentUploadDragOver}
                    onDragLeave={handleDocumentUploadDragLeave}
                    onDrop={handleDocumentUploadDrop}
                  >
                    <span className="doc-upload-dropzone-label">קובץ</span>
                    <strong>גרור לכאן מסמכים רפואיים או בחר ידנית</strong>
                    <p>PDF / JPG / PNG / DOC / DOCX / TXT</p>
                    <input
                      id="documents-upload-file-input"
                      className="doc-upload-file-input"
                      type="file"
                      accept=".pdf,image/*,.doc,.docx,.txt"
                      multiple
                      onChange={(event) => applyDocumentUploadSelection(event.target.files, 'העלאה ידנית')}
                    />
                    <div className="doc-upload-dropzone-actions">
                      <label htmlFor="documents-upload-file-input" className="doc-upload-file-trigger">
                        בחר קבצים מהמחשב
                      </label>
                      {documentUploadFile || documentUploadFiles.length > 1 ? (
                        <button type="button" className="secondary" onClick={() => applyDocumentUploadSelection([], 'ניקוי בחירה')}>
                          נקה בחירה
                        </button>
                      ) : null}
                    </div>
                    <small className="auth-muted">
                      ניתן לגרור או לבחור עד 30 קבצים יחד. הסריקה והשיוך מתבצעים אוטומטית לכל קובץ.
                    </small>
                    {documentUploadFiles.length > 1 ? (
                      <small className="auth-muted">
                        קבצים נבחרים: {documentUploadFiles.slice(0, 4).map((file) => file.name).join(' · ')}
                        {documentUploadFiles.length > 4 ? ` · ועוד ${documentUploadFiles.length - 4}` : ''}
                      </small>
                    ) : null}
                  </div>
                </div>

                <details
                  className="doc-upload-advanced"
                  open={documentUploadAdvancedOpen}
                  onToggle={(event) => setDocumentUploadAdvancedOpen(event.currentTarget.open)}
                >
                  <summary>פרטים ידניים (אופציונלי)</summary>
                  <div className="doc-upload-grid">
                    <label>
                      כותרת מסמך
                      <input
                        value={documentUploadForm.title}
                        onChange={(event) => setDocumentUploadForm((prev) => ({ ...prev, title: event.target.value }))}
                        placeholder="ברירת מחדל: זיהוי אוטומטי"
                      />
                    </label>
                    <label>
                      קטגוריה
                      <input
                        value={documentUploadForm.category}
                        onChange={(event) => setDocumentUploadForm((prev) => ({ ...prev, category: event.target.value }))}
                        placeholder="ברירת מחדל: זיהוי אוטומטי"
                      />
                    </label>
                    <label>
                      תאריך מסמך
                      <input
                        type="date"
                        value={documentUploadForm.documentDate}
                        onChange={(event) =>
                          setDocumentUploadForm((prev) => ({ ...prev, documentDate: event.target.value }))
                        }
                      />
                    </label>
                    <label>
                      מקור
                      <input
                        value={documentUploadForm.source}
                        onChange={(event) => setDocumentUploadForm((prev) => ({ ...prev, source: event.target.value }))}
                        placeholder="בית חולים / קופת חולים"
                      />
                    </label>
                  </div>
                </details>

                <div className="wizard-actions">
                  <button
                    type="button"
                    onClick={() => void uploadCurrentDocument()}
                    disabled={documentUploadBusy || (!documentUploadFile && documentUploadFiles.length === 0)}
                  >
                    {documentUploadBusy
                      ? 'מעלה וסורק...'
                      : documentUploadFiles.length > 1
                        ? `העלה ${documentUploadFiles.length} קבצים`
                        : 'העלה, סרוק ושמור בתיקייה'}
                  </button>
                  <button type="button" className="secondary" onClick={() => resetDocumentUploadState()}>
                    סגור
                  </button>
                </div>

                {documentUploadStatus ? <p className="auth-success">{documentUploadStatus}</p> : null}
                {documentUploadError ? <p className="auth-error">{documentUploadError}</p> : null}

                {documentScanResult ? (
                  <section className="doc-scan-summary">
                    <h3>תוצאות סריקה</h3>
                    <p>
                      סוג מסמך: <strong>{documentScanResult.ai?.documentType || 'כללי'}</strong> · תיקייה:{' '}
                      <strong>
                        {documentScanResult.ai?.folder ||
                          inferDocumentFolderFromCategory(documentScanResult.suggested?.category || '')}
                      </strong>
                    </p>
                    <p>
                      איכות מסמך:{' '}
                      <strong>
                        {documentScanResult.guidance?.quality?.label || '-'} ({documentScanResult.guidance?.quality?.score ?? 0}%)
                      </strong>
                    </p>
                    <div className="documents-kv-grid">
                      <small><strong>תחום רפואי:</strong> {documentListItems(documentScanResult.structuredData?.medicalDomains, 'טרם זוהה').join(' · ')}</small>
                      <small><strong>איבר:</strong> {documentListItems(documentScanResult.structuredData?.bodyAreas, 'טרם זוהה').join(' · ')}</small>
                      <small><strong>צד:</strong> {documentScanResult.structuredData?.laterality || 'לא זוהה'}</small>
                      <small><strong>מוסד/מקור:</strong> {documentScanResult.structuredData?.providerName || documentScanResult.suggested?.source || 'לא זוהה'}</small>
                    </div>
                    {Array.isArray(documentScanResult.structuredData?.documentInsights) &&
                    documentScanResult.structuredData.documentInsights.length > 0 ? (
                      <>
                        <p className="panel-label">מה זוהה במסמך</p>
                        <ul className="doc-guidance-list">
                          {documentScanResult.structuredData.documentInsights.slice(0, 4).map((item, idx) => (
                            <li key={`${item}-${idx}`}>{item}</li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                    {Array.isArray(documentScanResult.guidance?.missingEvidence) &&
                    documentScanResult.guidance.missingEvidence.length > 0 ? (
                      <>
                        <p className="panel-label">פערים שזוהו</p>
                        <ul className="doc-guidance-list">
                          {documentScanResult.guidance.missingEvidence.slice(0, 3).map((item, idx) => (
                            <li key={`${item}-${idx}`}>{item}</li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                    {Array.isArray(documentScanResult.guidance?.recommendations) &&
                    documentScanResult.guidance.recommendations.length > 0 ? (
                      <>
                        <p className="panel-label">מה לבקש בביקור הבא</p>
                        <ul className="doc-guidance-list">
                          {documentScanResult.guidance.recommendations.slice(0, 3).map((item, idx) => (
                            <li key={`${item}-${idx}`}>{item}</li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                  </section>
                ) : null}
              </section>
            </div>
          ) : null}
        </section>
      </main>
    )
  }

  function renderPainTrackingPage() {
    const timeline = [...bodyJournal]
      .sort((a, b) => Date.parse(b.occurredAt || b.updatedAt || '') - Date.parse(a.occurredAt || a.updatedAt || ''))
      .slice(0, 30)
    const dayMs = 24 * 60 * 60 * 1000
    const weeklyTimeline = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(Date.now() - index * dayMs)
      const key = date.toISOString().slice(0, 10)
      const dayEntries = timeline.filter((entry) => String(entry.occurredAt || entry.updatedAt || '').slice(0, 10) === key)
      const avg = dayEntries.length > 0 ? Math.round(dayEntries.reduce((acc, entry) => acc + (Number(entry.severity) || 0), 0) / dayEntries.length) : null
      return { key, label: date.toLocaleDateString('he-IL', { weekday: 'short', day: '2-digit', month: '2-digit' }), avg, entries: dayEntries }
    })
    const activeDay = selectedTimelineDay || weeklyTimeline[0]?.key || ''
    const activeDayData = weeklyTimeline.find((item) => item.key === activeDay) || weeklyTimeline[0]

    async function submitDailyUpdate() {
      setPainFormError('')
      try {
        await apiFetch('/api/symptoms', {
          method: 'POST',
          body: JSON.stringify({
            bodyPart: selectedPart || 'כללי',
            symptomType: 'עדכון יומי',
            severity: Number(dailyPainForm.score) || 0,
            timing: 'יומי',
            frequency: ['יומי'],
            painQualities: ['כאב יומי'],
            trigger: '',
            reliefFactors: dailyPainForm.treatment || '',
            note: `שינה: ${dailyPainForm.sleepQuality} | תפקוד: ${dailyPainForm.functionLevel} | טיפול: ${dailyPainForm.treatment || '-'}`,
          }),
        })
        setSelectedTimelineDay(new Date().toISOString().slice(0, 10))
        await loadBodyJournal()
      } catch (error) {
        setPainFormError(extractApiErrorMessage(error, 'לא הצלחנו לשמור עדכון יומי. נסה/י שוב.'))
      }
    }

    function duplicateFromYesterday() {
      const yesterdayEntry = timeline[0]
      if (!yesterdayEntry) return
      setDailyPainForm((prev) => ({
        ...prev,
        score: Number(yesterdayEntry.severity) || prev.score,
      }))
    }

    function exportMonthlyReport() {
      const lines = timeline
        .slice(0, 30)
        .map((entry) => `${formatDateDisplay(entry.occurredAt || entry.updatedAt, '-')} | ${entry.bodyPart || 'כללי'} | ${entry.symptomType || 'כאב'} | ${entry.severity || 0}/10`)
      downloadTextFile('pain-monthly-report.txt', lines.join('\n') || 'אין נתוני כאב לייצוא.')
    }

    return (
      <main className="app-shell premium-page-shell">
        <section className="pain-page">
          <div className="page-head-row">
            <div>
              <h1>מעקב כאב</h1>
              <p>יומן יומי לתיעוד תפקוד, כאב והשפעה</p>
            </div>
            <div className="page-head-actions">
              <button type="button" className="secondary" onClick={() => void submitDailyUpdate()}>
                עדכון יומי
              </button>
              <button type="button" className="secondary" onClick={exportMonthlyReport}>
                דו״ח חודשי
              </button>
            </div>
          </div>

          <section className="pain-to-bodymap-card">
            <p className="panel-label">תיעוד החמרה</p>
            <p className="auth-muted">
              תיעוד החמרה לפי אזור, קישור מסמכים והצלבה מול תקנות מתבצעים במסך מפת גוף.
            </p>
            <button type="button" className="secondary" onClick={() => setActivePage('body')}>
              עבור למפת גוף
            </button>
          </section>

          <section className="pain-today-card">
            <h3>היום</h3>
            <div className="pain-today-grid">
              <label>
                כאב (0-10)
                <input
                  type="range"
                  min="0"
                  max="10"
                  value={dailyPainForm.score}
                  onChange={(event) => setDailyPainForm((prev) => ({ ...prev, score: Number(event.target.value) }))}
                />
                <strong>{dailyPainForm.score}</strong>
              </label>
              <label>
                שינה
                <select
                  value={dailyPainForm.sleepQuality}
                  onChange={(event) => setDailyPainForm((prev) => ({ ...prev, sleepQuality: event.target.value }))}
                >
                  <option value="גרוע">גרוע</option>
                  <option value="בסדר">בסדר</option>
                  <option value="טוב">טוב</option>
                </select>
              </label>
              <label>
                תפקוד
                <select
                  value={dailyPainForm.functionLevel}
                  onChange={(event) => setDailyPainForm((prev) => ({ ...prev, functionLevel: event.target.value }))}
                >
                  <option value="נמוך">נמוך</option>
                  <option value="בינוני">בינוני</option>
                  <option value="גבוה">גבוה</option>
                </select>
              </label>
              <label>
                תרופות/טיפול
                <input
                  value={dailyPainForm.treatment}
                  onChange={(event) => setDailyPainForm((prev) => ({ ...prev, treatment: event.target.value }))}
                  placeholder="אופציונלי"
                />
              </label>
            </div>
            <div className="pain-today-actions">
              <button type="button" className="auth-primary-cta" onClick={() => void submitDailyUpdate()}>
                שמור עדכון
              </button>
              <button type="button" className="secondary" onClick={duplicateFromYesterday}>
                שכפל מאתמול
              </button>
            </div>
            {painFormError ? <p className="auth-error">{painFormError}</p> : null}
          </section>

          <section className="pain-week-card">
            <h3>ציר זמן שבועי</h3>
            <div className="pain-week-grid">
              {weeklyTimeline.map((day) => (
                <button
                  key={day.key}
                  type="button"
                  className={activeDay === day.key ? 'pain-day-chip is-active' : 'pain-day-chip'}
                  onClick={() => setSelectedTimelineDay(day.key)}
                >
                  <span>{day.label}</span>
                  <strong>{day.avg !== null ? `${day.avg}/10` : '-'}</strong>
                </button>
              ))}
            </div>
            <ul className="pain-timeline">
              {activeDayData?.entries?.map((entry) => (
                <li key={entry.id}>
                  <strong>{entry.bodyPart || 'כללי'}</strong>
                  <span>{entry.symptomType || 'כאב'} · {entry.severity || 0}/10</span>
                  <small>{formatDateDisplay(entry.occurredAt || entry.updatedAt, '-')}</small>
                </li>
              ))}
              {!activeDayData?.entries || activeDayData.entries.length === 0 ? <li>אין דיווחים ביום זה.</li> : null}
            </ul>
          </section>

          {renderSystemRecommendationCard({ compact: true })}
        </section>
      </main>
    )
  }

  function renderBodyMapPageSimple() {
    const selectedZone = selectedBodyZone
    const reportedZonesCount = reportedBodyZones.length
    const criticalZonesCount = reportedBodyZones.filter((zone) => zone.state === 'critical').length
    const supportedZonesCount = reportedBodyZones.filter((zone) => zone.state === 'supported').length
    const chronicZonesCount = reportedBodyZones.filter((zone) => {
      const oldestTs = zone.entries
        .map((entry) => bodyJournalEntryTimestamp(entry))
        .filter((value) => value !== null)
        .sort((a, b) => a - b)[0]
      if (oldestTs && Date.now() - oldestTs >= 1000 * 60 * 60 * 24 * 45) return true
      return /כרוני/.test(String(`${zone.latestEntry?.timing || ''} ${zone.latestEntry?.note || ''}`))
    }).length
    const functionalLimitationsCount = reportedBodyZones.filter((zone) =>
      zone.entries.some(
        (entry) =>
          String(entry.affectsFunction || '').trim() ||
          (Array.isArray(entry.functionalLimits) && entry.functionalLimits.length > 0),
      ),
    ).length
    const worseningZonesCount = worseningSignals.length
    const selectedZoneRegulations =
      selectedZone && selectedZone.relatedRegulations.length > 0
        ? selectedZone.relatedRegulations
        : Array.isArray(bodyMapRegulation.items)
          ? bodyMapRegulation.items
          : []
    const selectedZonePrimaryRegulation = selectedZoneRegulations[0] || null
    const selectedZoneTasks = selectedZone?.zoneTasks || []
    const bodyMapIsLoading = !bodyMapActionFeedback && processState.loading && bodyJournal.length === 0 && bodyMapDocs.length === 0
    const linkDialogZone = bodyMapZoneItems.find((zone) => zone.id === bodyMapLinkDialog.zoneId) || null
    const bodyFrameClassName = [
      'bodymap-intelligence-frame',
      bodyMapView === 'back' ? 'is-back' : 'is-front',
      bodyImageIsSplit ? 'is-split' : 'is-single',
      !bodyMapIsLoading ? 'is-loaded' : '',
    ].join(' ')
    const bodyFrameStyle = {
      '--body-frame-ratio': String(bodyImageFrameRatio),
      '--split-image-left': bodyMapView === 'back' ? SPLIT_IMAGE_LEFT_BY_VIEW.back : SPLIT_IMAGE_LEFT_BY_VIEW.front,
    }
    const bodyZoneStateLabel = {
      none: 'לא סומן',
      reported: 'מדווח',
      supported: 'נתמך',
      critical: 'קריטי',
    }
    const bodyZoneStateExplanation = {
      none: 'אין עדיין דיווחים או מסמכים תומכים באזור הזה.',
      reported: 'המשתמש דיווח על פגיעה אך חסרה עדיין תמיכה מספקת.',
      supported: 'קיים חיבור בין הדיווח למסמכים או לתקנות רלוונטיות.',
      critical: 'יש פער מהותי שחוסם חיזוק מלא של האזור בתיק.',
    }
    const evidenceStrengthLabel = { none: 'טרם הוערך', weak: 'חלש', medium: 'בינוני', strong: 'חזק' }
    const selectedQuickOptionPresets = selectedPossibleInjuries.slice(0, 8)
    const selectedZoneSymptomSuggestions = symptomSuggestionsForZone(selectedZone)

    function zoneMarkerState(zone) {
      const latestSeverity = Number(zone?.latestEntry?.severity) || 0
      const isWorsening = worseningSignals.some((item) => item.bodyPart === zone?.label)
      const isHistorical =
        zone?.latestEntry && Date.now() - (bodyJournalEntryTimestamp(zone.latestEntry) || Date.now()) > 1000 * 60 * 60 * 24 * 90
      if (isHistorical) return { tone: 'historical', size: latestSeverity >= 7 ? 'lg' : latestSeverity >= 4 ? 'md' : 'sm', label: 'היסטורי' }
      if (latestSeverity >= 8 || zone?.state === 'critical') return { tone: 'severe', size: 'lg', label: 'חמור' }
      if (isWorsening) return { tone: 'worsening', size: latestSeverity >= 6 ? 'lg' : 'md', label: 'החמרה' }
      return { tone: 'stable', size: latestSeverity >= 6 ? 'md' : 'sm', label: 'יציב' }
    }

    function toggleFunctionalImpact(label) {
      setSymptomForm((prev) => ({
        ...prev,
        functionalImpacts: prev.functionalImpacts.includes(label)
          ? prev.functionalImpacts.filter((item) => item !== label)
          : [...prev.functionalImpacts, label],
      }))
    }

    function summarizeInjuryPreset(preset) {
      if (!preset) return 'לחץ כדי למלא את הטופס בהתאם לאזור הזה.'
      const hints = uniqueStringList([
        preset.painType,
        ...(Array.isArray(preset.accompanyingSymptoms) ? preset.accompanyingSymptoms.slice(0, 2) : []),
        ...(Array.isArray(preset.functionalImpacts) ? preset.functionalImpacts.slice(0, 1) : []),
      ])
      return hints.length > 0 ? hints.join(' · ') : 'לחץ כדי למלא את הטופס בהתאם לאזור הזה.'
    }

    function buildSymptomFormFromZone(zone) {
      const latestEntry = zone?.latestEntry || null
      const defaultSide = zone?.label?.includes('ימין') ? 'ימין' : zone?.label?.includes('שמאל') ? 'שמאל' : 'קו אמצע'
      if (!latestEntry) {
        return {
          ...createEmptySymptomForm(),
          side: defaultSide,
          painType: zone?.symptomTags?.[0] || 'כאב כרוני',
          injuryTags: uniqueStringList(zone?.symptomTags || []).slice(0, 4),
          severity: 5,
        }
      }

      const painQualities = Array.isArray(latestEntry.painQualities) ? latestEntry.painQualities : []
      const neuroSymptoms = Array.isArray(latestEntry.neuroSymptoms) ? latestEntry.neuroSymptoms : []
      const functionalLimits = Array.isArray(latestEntry.functionalLimits) ? latestEntry.functionalLimits : []

      return {
        ...createEmptySymptomForm(),
        painType: latestEntry.symptomType || painQualities[0] || 'כאב כרוני',
        side: latestEntry.bodySide || defaultSide,
        severity: Math.max(0, Math.min(10, Number(latestEntry.severity) || 5)),
        accompanyingSymptoms: uniqueStringList(neuroSymptoms),
        injuryTags: uniqueStringList([latestEntry.symptomType, ...painQualities]).slice(0, 5),
        painPattern: latestEntry.timing || 'קבוע',
        frequencyTags: Array.isArray(latestEntry.frequency) ? latestEntry.frequency : [],
        trigger: latestEntry.trigger || '',
        relief: latestEntry.reliefFactors || '',
        functionalImpacts: uniqueStringList(functionalLimits),
        freeFunctionalNote: latestEntry.note || '',
      }
    }

    function selectZone(zone, options = {}) {
      if (!zone) return
      const shouldOpenEditor = options.openEditor !== false
      setSelectedPart(zone.label)
      setPainFormError('')
      setBodyMapActionFeedback('')
      setSymptomForm(buildSymptomFormFromZone(zone))
      if (!painLinkedDocumentId && zone.supportingDocuments[0]?.id) {
        setPainLinkedDocumentId(zone.supportingDocuments[0].id)
      }
      if (shouldOpenEditor) {
        setSymptomEditorOpen(true)
        window.requestAnimationFrame(() => {
          bodyMapReportCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        })
      }
    }

    function toggleSymptomTag(tag) {
      setSymptomForm((prev) => {
        const nextInjuryTags = prev.injuryTags.includes(tag)
          ? prev.injuryTags.filter((item) => item !== tag)
          : [...prev.injuryTags, tag]
        const isNeuroTag = ['נימול', 'חולשה', 'תחושת שריפה', 'רדימות'].includes(tag)
        const nextNeuroSymptoms = isNeuroTag
          ? prev.accompanyingSymptoms.includes(tag)
            ? prev.accompanyingSymptoms.filter((item) => item !== tag)
            : [...prev.accompanyingSymptoms, tag]
          : prev.accompanyingSymptoms

        return {
          ...prev,
          injuryTags: nextInjuryTags,
          accompanyingSymptoms: nextNeuroSymptoms,
          painType: tag === 'כאב' ? 'כאב כרוני' : prev.painType || tag,
        }
      })
    }

    async function saveBodyMapEntry() {
      if (!selectedZone) {
        setPainFormError('יש לבחור אזור בגוף לפני שמירה.')
        return
      }

      setPainFormError('')
      setBodyMapActionFeedback('')
      setBodyMapBusyAction('save-entry')
      const linkedDoc = bodyMapDocs.find((doc) => doc.id === painLinkedDocumentId)
      const noteParts = [
        symptomForm.freeFunctionalNote ? `הערה: ${symptomForm.freeFunctionalNote}` : '',
        symptomForm.injuryTags.length > 0 ? `תגיות: ${symptomForm.injuryTags.join(', ')}` : '',
        symptomForm.functionalImpacts.length > 0 ? `השפעה: ${symptomForm.functionalImpacts.join(', ')}` : '',
        linkedDoc ? `מסמך מקושר: ${linkedDoc.title || linkedDoc.fileName || 'מסמך רפואי'}` : '',
      ].filter(Boolean)

      try {
        await apiFetch('/api/body-journal', {
          method: 'POST',
          body: JSON.stringify({
            bodyPart: selectedZone.label,
            symptomType: symptomForm.painType || symptomForm.injuryTags[0] || 'כאב',
            severity: symptomForm.severity,
            bodySide: symptomForm.side,
            bodyView: bodyMapView,
            timing: symptomForm.painPattern || BODY_MAP_ONSET_OPTIONS[0],
            frequency: symptomForm.frequencyTags.length > 0 ? symptomForm.frequencyTags : ['יומי'],
            painQualities: uniqueStringList([symptomForm.painType, ...symptomForm.injuryTags]),
            neuroSymptoms: uniqueStringList(symptomForm.accompanyingSymptoms),
            functionalLimits: uniqueStringList([
              ...(symptomForm.injuryTags.includes('הגבלה') ? ['הגבלה בתפקוד'] : []),
              ...symptomForm.functionalImpacts,
            ]),
            trigger: symptomForm.trigger || '',
            reliefFactors: symptomForm.relief || '',
            affectsFunction:
              symptomForm.functionalImpacts.length > 0
                ? symptomForm.functionalImpacts.join(' | ')
                : symptomForm.injuryTags.includes('הגבלה')
                  ? 'קיימת הגבלה תפקודית מדווחת'
                  : '',
            note: noteParts.join(' | '),
            attachments: [
              painLinkedDocumentId ? `document:${painLinkedDocumentId}` : '',
              selectedZonePrimaryRegulation?.regulationId ? `regulation:${selectedZonePrimaryRegulation.regulationId}` : '',
            ].filter(Boolean),
          }),
        })
        setSymptomForm((prev) => ({ ...createEmptySymptomForm(), side: prev.side }))
        setPainLinkedDocumentId('')
        setBodyMapActionFeedback(`הדיווח עבור ${selectedZone.label} נשמר והוזרם למנוע הניתוח.`)
        await refreshBodyMapSurface()
      } catch (error) {
        setPainFormError(extractApiErrorMessage(error, 'לא הצלחנו לשמור את הדיווח. נסה/י שוב.'))
      } finally {
        setBodyMapBusyAction('')
      }
    }

    async function handleLinkDocument(zone, documentId) {
      if (!zone?.latestEntry?.id) return
      if (!documentId) {
        setDocumentUploadForm((prev) => ({
          ...prev,
          title: prev.title || `מסמך תומך - ${zone.label}`,
          category: prev.category || (zone.label.includes('יד') || zone.label.includes('כתף') || zone.label.includes('ברך') ? 'אורתופדיה' : ''),
        }))
        setActivePage('documents')
        openDocumentUploadModal()
        return
      }

      setBodyMapBusyAction(`link-document-${zone.id}`)
      setBodyMapActionFeedback('')
      try {
        const nextAttachments = uniqueStringList([...(zone.latestEntry.attachments || []), `document:${documentId}`])
        await updateBodyJournalEntry(zone.latestEntry.id, { ...zone.latestEntry, attachments: nextAttachments })
        setBodyMapLinkDialog({ zoneId: '', entryId: '', documentId: '' })
        setBodyMapActionFeedback(`המסמך קושר לאזור ${zone.label}.`)
        await refreshBodyMapSurface()
      } catch (error) {
        setPainFormError(extractApiErrorMessage(error, 'לא הצלחנו לקשר את המסמך כרגע.'))
      } finally {
        setBodyMapBusyAction('')
      }
    }

    async function handleLinkRegulation(zone) {
      if (!zone?.latestEntry?.id) return
      const regulation = zone.relatedRegulations[0] || selectedZonePrimaryRegulation
      if (!regulation?.regulationId) {
        setSelectedPart(zone.label)
        setActivePage('rights')
        return
      }

      setBodyMapBusyAction(`link-regulation-${zone.id}`)
      setBodyMapActionFeedback('')
      try {
        const nextAttachments = uniqueStringList([
          ...(zone.latestEntry.attachments || []),
          `regulation:${regulation.regulationId}`,
        ])
        await updateBodyJournalEntry(zone.latestEntry.id, { ...zone.latestEntry, attachments: nextAttachments })
        setBodyMapActionFeedback(`האזור ${zone.label} קושר ל-${regulation.title || regulation.regulationTitle || 'תקנה רלוונטית'}.`)
        await refreshBodyMapSurface()
      } catch (error) {
        setPainFormError(extractApiErrorMessage(error, 'לא הצלחנו לקשר את האזור לתקנה כרגע.'))
      } finally {
        setBodyMapBusyAction('')
      }
    }

    async function handleCreateZoneTask(zone) {
      if (!zone?.latestEntry?.id) return
      if (zone.zoneTasks.length > 0) {
        setActivePage('tasks')
        return
      }

      const hasWeakRegulation = zone.relatedRegulations.some((item) => item.evidenceStrength === 'weak')
      const hasNeurologicalSignal = zone.symptomTags.some((tag) => ['נימול', 'חולשה', 'תחושת שריפה', 'רדימות'].includes(tag))
      const hasSupportingDocument = zone.supportingDocuments.length > 0
      const createdByRuleId = !hasSupportingDocument
        ? 'rule_body_map_not_supported'
        : hasWeakRegulation
          ? 'rule_weak_regulation_match'
          : hasNeurologicalSignal
            ? 'rule_missing_neurological_evidence'
            : 'rule_missing_functional_description'
      const title = !hasSupportingDocument
        ? `העלה מסמך תומך עבור ${zone.label}`
        : hasWeakRegulation
          ? `חזק התאמה לתקנה עבור ${zone.label}`
          : hasNeurologicalSignal
            ? `השלם תיעוד נוירולוגי עבור ${zone.label}`
            : `השלם תיאור תפקודי עבור ${zone.label}`

      setBodyMapBusyAction(`task-${zone.id}`)
      setBodyMapActionFeedback('')
      try {
        await apiFetch('/api/tasks', {
          method: 'POST',
          body: JSON.stringify({
            title,
            shortDescription: zone.state === 'critical' ? 'האזור דורש חיזוק כדי שלא יישאר פער פתוח בתיק.' : 'נדרש חיזוק נוסף של האזור.',
            fullReason: zone.criticalGaps[0]?.title || bodyZoneStateExplanation[zone.state],
            whatToDo: !hasSupportingDocument
              ? 'העלה מסמך רפואי עדכני או סיכום רופא המתייחס ישירות לאזור שסומן.'
              : hasWeakRegulation
                ? 'פתח את מסך התאמה לתקנות ובדוק אילו ניסוחים או ראיות חסרים.'
                : hasNeurologicalSignal
                  ? 'בקש בדיקה נוירולוגית או תיעוד כוח/תחושה/רפלקסים.'
                  : 'בקש תיאור של ההשפעה התפקודית על הליכה, עמידה, אחיזה או תנועה.',
            priority: zone.state === 'critical' ? 'high' : 'medium',
            sourceType: hasWeakRegulation ? 'regulation_match' : 'body_map_entry',
            sourceReferenceId: zone.latestEntry.id,
            relatedBodyMapEntryId: zone.latestEntry.id,
            relatedDocumentId: zone.supportingDocuments[0]?.id || '',
            relatedRegulationId: zone.relatedRegulations[0]?.regulationId || '',
            createdByRuleId,
            taskType: hasWeakRegulation ? 'regulation_support' : 'symptom_followup',
            autoClosable: true,
            resolutionConditionSummary: 'המשימה תיסגר כאשר האזור יקבל מסמך, תיעוד או חיזוק תקנתי מתאים.',
          }),
        })
        setBodyMapActionFeedback(`נוצרה משימה עבור ${zone.label}.`)
        await refreshBodyMapSurface()
      } catch (error) {
        setPainFormError(extractApiErrorMessage(error, 'לא הצלחנו ליצור משימה כרגע.'))
      } finally {
        setBodyMapBusyAction('')
      }
    }

    function handleViewZoneSource(zone) {
      if (!zone) return
      selectZone(zone)
      if (zone.supportingDocuments[0]) {
        setDocumentsPreview(zone.supportingDocuments[0])
        setActivePage('documents')
      }
    }

    function focusBodyMapAction() {
      window.requestAnimationFrame(() => {
        bodyMapReportCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    }

    function openZoneHistory(zone) {
      if (!zone) return
      selectZone(zone, { openEditor: false })
      window.requestAnimationFrame(() => {
        bodyMapHistoryCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    }

    function openZoneTrend(zone) {
      if (!zone) return
      setBodyMapSecondaryTab('trends')
      openZoneHistory(zone)
    }

    function openZoneRegulations(zone) {
      if (!zone) return
      selectZone(zone, { openEditor: false })
      setActivePage('rights')
    }

    function getZoneHoverMenuPlacement(coords) {
      const centerX = coords.x + coords.w / 2
      const centerY = coords.y + coords.h / 2
      if (coords.x <= 24) {
        return {
          left: `${coords.x + coords.w + 1.4}%`,
          top: `${centerY}%`,
          mode: 'inline-right',
        }
      }
      if (coords.x + coords.w >= 76) {
        return {
          left: `${coords.x - 1.4}%`,
          top: `${centerY}%`,
          mode: 'inline-left',
        }
      }
      if (coords.y <= 18) {
        return {
          left: `${centerX}%`,
          top: `${coords.y + coords.h + 1.2}%`,
          mode: 'below',
        }
      }
      return {
        left: `${centerX}%`,
        top: `${Math.max(6, coords.y - 1.1)}%`,
        mode: 'above',
      }
    }

    function getZoneMarkerPosition(coords) {
      const centerX = coords.x + coords.w / 2
      if (coords.y <= 18 && centerX >= 32 && centerX <= 68) {
        return {
          left: `${coords.x + coords.w - 1.4}%`,
          top: `${coords.y + coords.h + 0.3}%`,
        }
      }
      if (coords.x <= 24) {
        return {
          left: `${coords.x + coords.w - 1.6}%`,
          top: `${coords.y + 1.6}%`,
        }
      }
      if (coords.x + coords.w >= 76) {
        return {
          left: `${coords.x + 1.6}%`,
          top: `${coords.y + 1.6}%`,
        }
      }
      return {
        left: `${coords.x + coords.w - 1.3}%`,
        top: `${coords.y + 1.5}%`,
      }
    }

    function applyZoneSymptom(zone, symptomLabel) {
      if (!zone) return
      selectZone(zone)
      setSymptomForm((prev) => ({
        ...prev,
        painType: symptomLabel,
        injuryTags: prev.injuryTags.includes(symptomLabel) ? prev.injuryTags : [...prev.injuryTags, symptomLabel].slice(0, 6),
      }))
    }

    const selectedZoneRegulationInsight = selectedZone
      ? selectedZonePrimaryRegulation
        ? `${selectedZone.label} עשוי להיות רלוונטי ל-${selectedZonePrimaryRegulation.title || selectedZonePrimaryRegulation.regulationTitle || 'סעיף תקנה מתאים'}. כדאי לוודא תיאור תפקודי ברור ומסמך רפואי עדכני.`
        : Number(selectedZone.latestEntry?.severity || 0) >= 7 || /כרוני/.test(String(selectedZone.latestEntry?.timing || ''))
          ? `${selectedZone.label} עם תיעוד מתמשך או בעוצמה גבוהה עשוי להצדיק בדיקה תקנתית. רצוי לחבר אותו למסמך רפואי שמתאר השפעה תפקודית.`
          : 'כרגע אין התאמה תקנתית ברורה, אבל תיעוד עקבי של חומרה, תדירות ותפקוד יוכל לחזק את האזור בהמשך.'
      : ''

    return (
      <main className="app-shell premium-page-shell">
        <section className="bodymap-intelligence-page">
          <section className="guided-primary-summary" aria-label="מצב מפת גוף">
            <div className="guided-primary-summary-copy">
              <span className="guided-primary-summary-kicker">מפת גוף</span>
              <h1>מפת גוף: תיעוד כאב ותפקוד לאורך זמן</h1>
              <p>
                {criticalZonesCount > 0
                  ? `יש כרגע ${criticalZonesCount} אזורי פגיעה עם פערים מהותיים שדורשים חיזוק במסמכים או בתיעוד.`
                  : reportedZonesCount > 0
                    ? `תועדו כבר ${reportedZonesCount} אזורי פגיעה. עכשיו מוודאים שלכל אזור יש תיאור תפקודי ומסמך תומך.`
                    : 'עדיין לא תועדו אזורי פגיעה. התחלה מדויקת כאן תחזק את הרופא, המסמכים והוועדה.'}
              </p>
            </div>
            <div className="guided-primary-summary-meta">
              <article className="guided-primary-stat">
                <strong>{reportedZonesCount}</strong>
                <span>אזורים מתועדים</span>
              </article>
              <article className="guided-primary-stat">
                <strong>{criticalZonesCount}</strong>
                <span>חסרים קריטיים</span>
              </article>
              <article className="guided-primary-stat">
                <strong>{supportedZonesCount}</strong>
                <span>אזורים נתמכים</span>
              </article>
              <button type="button" className="auth-primary-cta guided-primary-cta" onClick={focusBodyMapAction}>
                {selectedZone ? `המשך ל${selectedZone.label}` : 'המשך לתיעוד'}
              </button>
            </div>
          </section>

          {bodyMapIsLoading ? (
            <section className="bodymap-loading-grid" aria-label="טעינת מפת גוף">
              <div className="bodymap-skeleton-card" />
              <div className="bodymap-skeleton-card is-tall" />
            </section>
          ) : (
            <>
              <div className="bodymap-intelligence-grid">
                <div className="bodymap-intelligence-left">
                  <article className="bodymap-intelligence-card bodymap-zone-summary-card">
                    <div className="bodymap-card-head">
                      <div>
                        <span className="bodymap-kicker">ריכוז מצב הגוף</span>
                        <h2>{selectedZone?.label ? `מיקוד נוכחי: ${selectedZone.label}` : 'תמונה קלינית של מצב הגוף'}</h2>
                      </div>
                      {selectedZone ? (
                        <span className={`bodymap-zone-state-badge is-${selectedZone.state}`}>{bodyZoneStateLabel[selectedZone.state]}</span>
                      ) : null}
                    </div>
                    <p className="bodymap-helper">
                      {selectedZone ? bodyZoneStateExplanation[selectedZone.state] : 'בחר אזור בגוף כדי להוסיף דיווח מהיר, לעקוב אחרי מגמות ולזהות מה דורש חיזוק בתיק.'}
                    </p>
                    <div className="bodymap-zone-metrics bodymap-zone-metrics-summary">
                      <article>
                        <span>אזורים פעילים</span>
                        <strong>{reportedZonesCount}</strong>
                      </article>
                      <article>
                        <span>אזורים כרוניים</span>
                        <strong>{chronicZonesCount}</strong>
                      </article>
                      <article>
                        <span>מגמות החמרה</span>
                        <strong>{worseningZonesCount}</strong>
                      </article>
                      <article>
                        <span>הגבלות תפקוד</span>
                        <strong>{functionalLimitationsCount}</strong>
                      </article>
                    </div>
                    <div className="bodymap-summary-list">
                      <div>
                        <strong>מה כבר חזק</strong>
                        <small>{supportedZonesCount > 0 ? `${supportedZonesCount} אזורים כבר נתמכים במסמכים או בתקנות` : 'עדיין אין אזור שמגובה מספיק'}</small>
                      </div>
                      <div>
                        <strong>מה עדיין חסר</strong>
                        <small>{criticalZonesCount > 0 ? `${criticalZonesCount} אזורים עדיין דורשים חיזוק מסמכי או תפקודי` : 'אין כרגע פערים קריטיים במפת הגוף'}</small>
                      </div>
                      <div>
                        <strong>מה מומלץ להשלים</strong>
                        <small>{selectedZone ? selectedZoneRegulationInsight : 'בחר אזור כדי לראות אילו מסמכים, מגבלות ותסמינים כדאי להשלים.'}</small>
                      </div>
                    </div>
                    <div className="bodymap-summary-actions">
                      <button type="button" className="auth-primary-cta" onClick={() => void exportPreparationOutput('doctor')}>
                        הפק סיכום לרופא
                      </button>
                    </div>
                  </article>

                  <article
                    ref={bodyMapReportCardRef}
                    className={symptomEditorOpen ? 'bodymap-intelligence-card bodymap-report-card is-open' : 'bodymap-intelligence-card bodymap-report-card'}
                  >
                    <div className="bodymap-card-head">
                      <div>
                        <span className="bodymap-kicker">תיעוד פגיעה</span>
                        <h2>{selectedZone ? `פגיעות ב${selectedZone.label}` : 'עוצמה, סימפטומים וקישור לראיות'}</h2>
                      </div>
                      {selectedZone ? <span className="bodymap-regulation-chip">האזור פתוח לעריכה</span> : null}
                    </div>
                    <p className="bodymap-helper">
                      {selectedZone
                        ? 'האזור נבחר. עדכן כאן סוג תסמין, עוצמה והקשר למסמך תומך.'
                        : 'לחץ על אזור במודל הגוף כדי לפתוח את הפגיעות של אותו אזור.'}
                    </p>

                    {selectedZone ? (
                      <>
                        <section className="bodymap-quick-options" aria-label={`אפשרויות רלוונטיות ל${selectedZone.label}`}>
                        <div className="bodymap-quick-options-head">
                          <div>
                            <span>בחר פגיעה רלוונטית ל{selectedZone.label}</span>
                            <small>לחיצה ממלאה את הטופס במהירות לפי האיבר שבחרת.</small>
                          </div>
                          {selectedSubAreas.length > 0 ? (
                            <div className="bodymap-subareas-list">
                              {selectedSubAreas.slice(0, 3).map((area) => (
                                <span key={area}>{area}</span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                        {selectedQuickOptionPresets.length > 0 ? (
                          <div className="bodymap-quick-options-grid">
                            {selectedQuickOptionPresets.map((preset) => (
                              <button
                                key={`${selectedZone.id}-${preset.id || preset.label}`}
                                type="button"
                                className="bodymap-quick-option-card"
                                onClick={() => applyInjuryPreset(preset)}
                              >
                                <strong>{preset.label}</strong>
                                <small>{summarizeInjuryPreset(preset)}</small>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="bodymap-quick-options-empty">
                            <strong>עדיין אין הצעות ממוקדות לאזור הזה</strong>
                            <small>אפשר להמשיך ידנית ולסמן כאב, הגבלה, נימול או תיאור חופשי.</small>
                          </div>
                        )}
                        </section>

                        <label className="bodymap-field">
                          <span>עוצמת כאב</span>
                          <input
                            type="range"
                            min="0"
                            max="10"
                            value={symptomForm.severity}
                            onChange={(event) => setSymptomForm((prev) => ({ ...prev, severity: Number(event.target.value) || 0 }))}
                          />
                          <div className="bodymap-severity-row">
                            <small>קל</small>
                            <strong>{symptomForm.severity}/10</strong>
                            <small>חמור</small>
                          </div>
                        </label>

                        <div className="bodymap-tags-field">
                          <span>תסמינים נפוצים באזור</span>
                          <div className="bodymap-tag-list">
                            {selectedZoneSymptomSuggestions.map((tag) => {
                              const isActive =
                                symptomForm.injuryTags.includes(tag) ||
                                symptomForm.accompanyingSymptoms.includes(tag) ||
                                symptomForm.painType === tag
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  className={isActive ? 'bodymap-tag-pill is-active' : 'bodymap-tag-pill'}
                                  onClick={() =>
                                    setSymptomForm((prev) => ({
                                      ...prev,
                                      painType: tag,
                                      injuryTags: prev.injuryTags.includes(tag) ? prev.injuryTags : [...prev.injuryTags, tag].slice(0, 6),
                                    }))
                                  }
                                >
                                  {tag}
                                </button>
                              )
                            })}
                          </div>
                        </div>

                        <div className="bodymap-tags-field">
                          <span>תגיות סימפטום נוספות</span>
                          <div className="bodymap-tag-list">
                            {BODY_MAP_SYMPTOM_TAGS.map((tag) => {
                              const isActive =
                                symptomForm.injuryTags.includes(tag) ||
                                symptomForm.accompanyingSymptoms.includes(tag) ||
                                (tag === 'כאב' && symptomForm.painType)
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  className={isActive ? 'bodymap-tag-pill is-active' : 'bodymap-tag-pill'}
                                  onClick={() => toggleSymptomTag(tag)}
                                >
                                  {tag}
                                </button>
                              )
                            })}
                          </div>
                        </div>

                        <div className="bodymap-onset-field">
                          <span>תדירות</span>
                          <div className="bodymap-option-grid">
                            {BODY_MAP_FREQUENCY_OPTIONS.map((option) => (
                              <button
                                key={option}
                                type="button"
                                className={symptomForm.frequencyTags.includes(option) ? 'bodymap-option-pill is-active' : 'bodymap-option-pill'}
                                onClick={() =>
                                  setSymptomForm((prev) => ({
                                    ...prev,
                                    frequencyTags: [option],
                                  }))
                                }
                              >
                                {option}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="bodymap-onset-field">
                          <span>מתי התחיל</span>
                          <div className="bodymap-option-grid">
                            {BODY_MAP_ONSET_OPTIONS.map((option) => (
                              <button
                                key={option}
                                type="button"
                                className={symptomForm.painPattern === option ? 'bodymap-option-pill is-active' : 'bodymap-option-pill'}
                                onClick={() => setSymptomForm((prev) => ({ ...prev, painPattern: option }))}
                              >
                                {option}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="bodymap-tags-field">
                          <span>השפעה תפקודית</span>
                          <div className="bodymap-tag-list">
                            {BODY_MAP_IMPACT_OPTIONS.map((option) => (
                              <button
                                key={option}
                                type="button"
                                className={symptomForm.functionalImpacts.includes(option) ? 'bodymap-tag-pill is-active' : 'bodymap-tag-pill'}
                                onClick={() => toggleFunctionalImpact(option)}
                              >
                                {option}
                              </button>
                            ))}
                          </div>
                        </div>

                        <label className="bodymap-field">
                          <span>קישור למסמך</span>
                          <select value={painLinkedDocumentId} onChange={(event) => setPainLinkedDocumentId(event.target.value)}>
                            <option value="">בחר מסמך תומך</option>
                            {(selectedZone.supportingDocuments.length ? selectedZone.supportingDocuments : bodyMapDocs).map((doc) => (
                              <option key={doc.id} value={doc.id}>
                                {normalizeDocumentTitle(doc.title || doc.fileName)} · {formatDateDisplay(doc.documentDate || doc.uploadedAt, '-')}
                              </option>
                            ))}
                          </select>
                          <small>{`${selectedZone.documentsCount} מסמכים מזוהים באזור הזה`}</small>
                        </label>

                        <label className="bodymap-field">
                          <span>הערה קצרה</span>
                          <textarea
                            rows="3"
                            value={symptomForm.freeFunctionalNote}
                            onChange={(event) => setSymptomForm((prev) => ({ ...prev, freeFunctionalNote: event.target.value.slice(0, 180) }))}
                            placeholder="לדוגמה: כאב בכף יד ימין, 7/10, מגביל אחיזה והקלדה."
                          />
                        </label>

                        <div className="bodymap-context-strip">
                          <span>עוצמת ראיה: <strong>{evidenceStrengthLabel[selectedZone.evidenceStrength]}</strong></span>
                          <span>מסמכים: <strong>{selectedZone.documentsCount}</strong></span>
                          <span>משימות פתוחות: <strong>{selectedZoneTasks.length}</strong></span>
                        </div>

                        <div className="bodymap-primary-actions">
                          <button
                            type="button"
                            className="auth-primary-cta"
                            onClick={() => void saveBodyMapEntry()}
                            disabled={bodyMapBusyAction === 'save-entry'}
                          >
                            {bodyMapBusyAction === 'save-entry' ? 'שומר...' : 'שמור דיווח'}
                          </button>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() =>
                              openDoctorWordingHelper(
                                selectedZone.label || 'אזור פגיעה',
                                selectedZone.latestEntry?.note || selectedZone.latestEntry?.symptomType || '',
                              )
                            }
                          >
                            הצע ניסוח לרופא
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="bodymap-selection-empty">
                        <strong>בחר איבר בגוף כדי להתחיל</strong>
                        <small>אחרי הלחיצה נפתח כאן רק התוכן הרלוונטי לאותו איבר: סוגי פגיעה, עוצמה, מסמכים ופעולות.</small>
                      </div>
                    )}
                  </article>

                  {selectedZone ? (
                    <article className="bodymap-intelligence-card bodymap-selected-source-card">
                      <div className="bodymap-card-head">
                        <div>
                          <span className="bodymap-kicker">מסמכים, מגמה ותקנות</span>
                          <h2>מה מחזק את {selectedZone.label}</h2>
                        </div>
                      </div>
                      <div className="bodymap-regulation-insight">
                        <strong>רלוונטיות אפשרית לתקנות</strong>
                        <p>{selectedZoneRegulationInsight}</p>
                      </div>
                      <ul className="bodymap-source-list">
                        <li>
                          <strong>מקור דיווח</strong>
                          <span>{selectedZone.latestEntry?.symptomType || 'לא צוין'} · {selectedZone.latestEntry?.severity || 0}/10</span>
                        </li>
                        <li>
                          <strong>מסמכים תומכים</strong>
                          <span>{selectedZone.documentsCount > 0 ? `${selectedZone.documentsCount} מסמכים מזוהים` : 'עדיין אין מסמך תומך'}</span>
                        </li>
                        <li>
                          <strong>תקנה מובילה</strong>
                          <span>{selectedZonePrimaryRegulation?.title || selectedZonePrimaryRegulation?.regulationTitle || 'טרם זוהתה'}</span>
                        </li>
                        <li>
                          <strong>משימות קשורות</strong>
                          <span>{selectedZoneTasks.length > 0 ? `${selectedZoneTasks.length} משימות פתוחות` : 'אין כרגע משימות פתוחות לאזור זה'}</span>
                        </li>
                      </ul>
                    </article>
                  ) : (
                    <article className="bodymap-intelligence-card bodymap-empty-card">
                      <h3>עדיין לא דווחו אזורי פגיעה</h3>
                      <p>סמן אזור בגוף כדי להתחיל לתעד את הפגיעה.</p>
                    </article>
                  )}
                </div>

                <div className="bodymap-intelligence-right">
                  <article className="bodymap-intelligence-card bodymap-model-card">
                    <div className="bodymap-card-head">
                      <div>
                        <span className="bodymap-kicker">מודל אינטראקטיבי</span>
                        <h2>{bodyMapView === 'front' ? 'גוף קדמי' : 'גוף אחורי'}</h2>
                      </div>
                      <div className="body-map-controls body-map-controls-inline" role="tablist" aria-label="בחירת צד גוף">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={bodyMapView === 'front'}
                          className={bodyMapView === 'front' ? 'viewer-primary-action is-active' : 'viewer-primary-action'}
                          onClick={() => setBodyMapView('front')}
                        >
                          גוף קדמי
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={bodyMapView === 'back'}
                          className={bodyMapView === 'back' ? 'viewer-primary-action is-active' : 'viewer-primary-action'}
                          onClick={() => setBodyMapView('back')}
                        >
                          גוף אחורי
                        </button>
                      </div>
                    </div>

                    <div className={bodyFrameClassName} style={bodyFrameStyle}>
                      <img
                        className="body-reference-image"
                        src={bodyImageSrc}
                        alt="מפת גוף אינטראקטיבית"
                        onError={handleBodyReferenceError}
                        onLoad={handleBodyReferenceLoad}
                      />
                      <div className="hotspot-layer bodymap-zone-layer" aria-label="אזורי גוף לבחירה">
                        {bodyMapVisibleZones.map((zone) => {
                          const coords = zone.views[bodyMapView]
                          if (!coords) return null
                          const isSelected = selectedZone?.id === zone.id
                          const isHovered = hoveredPart === zone.label
                          const marker = zoneMarkerState(zone)
                          const markerPosition = getZoneMarkerPosition(coords)
                          const hoverSymptoms = symptomSuggestionsForZone(zone).slice(0, 3)
                          const hoverMenuPlacement = getZoneHoverMenuPlacement(coords)
                          return (
                            <div key={zone.id}>
                              <button
                                type="button"
                                className={`bodymap-zone-button is-${zone.state}${isSelected ? ' is-selected' : ''}`}
                                style={{
                                  left: `${coords.x}%`,
                                  top: `${coords.y}%`,
                                  width: `${coords.w}%`,
                                  height: `${coords.h}%`,
                                  '--hotspot-radius': coords.radius || '12px',
                                  '--hotspot-rotate': coords.rotate || '0deg',
                                  '--hotspot-clip': coords.clip || 'none',
                                }}
                                onClick={() => selectZone(zone)}
                                onPointerEnter={() => setHoveredPart(zone.label)}
                                onPointerLeave={() => setHoveredPart('')}
                                aria-label={`בחר אזור: ${zone.label}`}
                              >
                                <span className="hotspot-label">{zone.label}</span>
                              </button>
                              {zone.latestEntry ? (
                                <span
                                  className={`bodymap-zone-marker is-${marker.tone} is-${marker.size}`}
                                  style={markerPosition}
                                  aria-label={`${zone.label}: ${marker.label}`}
                                >
                                  <span className="bodymap-zone-marker-core" />
                                </span>
                              ) : null}
                              {(isHovered || isSelected) ? (
                                <div
                                  className={`bodymap-zone-hover-menu is-${hoverMenuPlacement.mode}`}
                                  style={hoverMenuPlacement}
                                  onPointerEnter={() => setHoveredPart(zone.label)}
                                  onPointerLeave={() => setHoveredPart('')}
                                >
                                  {hoverSymptoms.map((symptom) => (
                                    <button key={`${zone.id}-${symptom}`} type="button" onClick={() => applyZoneSymptom(zone, symptom)}>
                                      {symptom}
                                    </button>
                                  ))}
                                  <button type="button" className="is-subtle" onClick={() => openZoneHistory(zone)}>צפה קודמים</button>
                                </div>
                              ) : null}
                            </div>
                          )
                        })}
                      </div>
                      {imageError ? (
                        <div className="image-missing" role="status" aria-live="polite">
                          <p>לא הצלחנו לטעון את תמונת הרקע.</p>
                        </div>
                      ) : null}
                    </div>

                    <div className="bodymap-zone-legend">
                      <span><i className="is-none" /> לא סומן</span>
                      <span><i className="is-reported" /> מדווח</span>
                      <span><i className="is-supported" /> נתמך</span>
                      <span><i className="is-critical" /> קריטי</span>
                    </div>
                  </article>

                  <article ref={bodyMapHistoryCardRef} className="bodymap-intelligence-card bodymap-history-panel">
                    <div className="bodymap-card-head">
                      <div>
                        <span className="bodymap-kicker">ציר זמן</span>
                        <h2>דיווחים אחרונים</h2>
                      </div>
                    </div>
                    {recentBodyHistory.length > 0 ? (
                      <ul className="bodymap-history-list">
                        {recentBodyHistory.map((entry) => (
                          <li
                            key={entry.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              const zone = bodyMapZoneItems.find((item) => bodyZoneMatchesBodyPart(item, entry.bodyPart))
                              if (zone) selectZone(zone, { openEditor: false })
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault()
                                const zone = bodyMapZoneItems.find((item) => bodyZoneMatchesBodyPart(item, entry.bodyPart))
                                if (zone) selectZone(zone, { openEditor: false })
                              }
                            }}
                          >
                            <small>{formatDateDisplay(entry.occurredAt || entry.updatedAt, '-')}</small>
                            <strong>{entry.bodyPart || 'אזור לא צוין'}</strong>
                            <span>{entry.severity || 0}/10 · {entry.symptomType || 'תסמין'} · {snippet(entry.note || '', 28) || 'ללא הערה נוספת'}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="bodymap-empty-card">
                        <h3>עדיין לא דווחו אזורי פגיעה</h3>
                        <p>סמן אזור בגוף כדי להתחיל לתעד את הפגיעה.</p>
                      </div>
                    )}
                  </article>
                </div>
              </div>

            </>
          )}

          {bodyMapLinkDialog.zoneId ? (
            <div className="part-modal-backdrop" role="presentation" onClick={() => setBodyMapLinkDialog({ zoneId: '', entryId: '', documentId: '' })}>
              <section className="part-modal bodymap-link-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
                <p className="modal-chip">קישור מסמך</p>
                <h2>{linkDialogZone?.label || 'אזור פגיעה'}</h2>
                <p className="auth-muted">בחר מסמך קיים כדי לקשר אותו לדיווח האחרון באזור הזה.</p>
                <label className="bodymap-field">
                  <span>מסמך</span>
                  <select
                    value={bodyMapLinkDialog.documentId}
                    onChange={(event) =>
                      setBodyMapLinkDialog((prev) => ({ ...prev, documentId: event.target.value }))
                    }
                  >
                    <option value="">בחר מסמך</option>
                    {bodyMapDocs.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {normalizeDocumentTitle(doc.title || doc.fileName)} · {formatDateDisplay(doc.documentDate || doc.uploadedAt, '-')}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="wizard-actions">
                  <button
                    type="button"
                    onClick={() => void handleLinkDocument(linkDialogZone, bodyMapLinkDialog.documentId)}
                    disabled={!bodyMapLinkDialog.documentId || bodyMapBusyAction === `link-document-${bodyMapLinkDialog.zoneId}`}
                  >
                    {bodyMapBusyAction === `link-document-${bodyMapLinkDialog.zoneId}` ? 'מקשר...' : 'שמור קישור'}
                  </button>
                  <button type="button" className="secondary" onClick={() => setBodyMapLinkDialog({ zoneId: '', entryId: '', documentId: '' })}>
                    סגור
                  </button>
                </div>
              </section>
            </div>
          ) : null}

          {bodyMapActionFeedback ? <p className="auth-success">{bodyMapActionFeedback}</p> : null}
          {painFormError ? <p className="auth-error">{painFormError}</p> : null}
        </section>
      </main>
    )
  }
  function renderProcessPage() {
    const priorityWeight = { critical: 1, high: 2, medium: 3, low: 4 }
    const weeklyTasks = [...processState.tasks]
      .filter((task) => isTaskActionable(task))
      .sort((a, b) => (priorityWeight[a.priority] || 9) - (priorityWeight[b.priority] || 9))
      .slice(0, 3)

    return (
      <main className="app-shell">
        <section className="auth-screen-card analysis-page">
          <div className="auth-screen-top">
            <div>
              <p className="auth-screen-chip">תהליך אמיתי</p>
              <h1>ניתוח תיק</h1>
              <p className="auth-screen-subtitle">מה הושלם, מה חסר, ומה הצעד הבא בדרך לוועדה.</p>
            </div>
            <button type="button" className="auth-primary-cta" onClick={loadProcessData} disabled={processState.loading}>
              {processState.loading ? 'מרענן...' : 'רענן תהליך'}
            </button>
          </div>

          <div className="wizard-progress">
            <div className="wizard-progress-track" aria-hidden="true">
              <div className="wizard-progress-fill" style={{ width: `${processCompletionPercent}%` }} />
            </div>
            <p>התקדמות כללית בתהליך: {processCompletionPercent}%</p>
          </div>

          <div className="process-step-list">
            {processFlow.map((step, index) => (
              <article key={step.id} className={step.complete ? 'process-step-card is-complete' : 'process-step-card'}>
                <p className="process-step-index">שלב {index + 1}</p>
                <h2>{step.title}</h2>
                <p className="process-step-summary">{step.summary}</p>
                <p className="process-step-missing">
                  <strong>מה חסר:</strong> {step.missing}
                </p>
                <p className="process-step-next">
                  <strong>הצעד הבא:</strong> {step.next}
                </p>
              </article>
            ))}
          </div>

          <section className="panel-card">
            <p className="panel-label">מה לעשות השבוע</p>
            {weeklyTasks.length > 0 ? (
              <div className="cp-list">
                {weeklyTasks.map((task) => (
                  <div key={task.id} className="cp-list-item">
                    <div className="cp-list-main">
                      <strong>{task.title}</strong>
                      <p>{taskActionText(task)}</p>
                    </div>
                    <div className="cp-row-actions">
                      <button type="button" className="secondary" onClick={() => setActivePage('committeePrep')}>
                        עבור למוכנות לוועדה
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="auth-muted">אין משימות פתוחות לשבוע זה.</p>
            )}
          </section>

          {processState.error ? <p className="auth-error">{processState.error}</p> : null}
        </section>
      </main>
    )
  }

  function renderAnalysisPage() {
    const { nextAction } = analysisTriage
    const { documents: documentSections, summary } = documentAnalysisScreenData
    const bodyAreasCount = new Set(
      documentSections.flatMap((section) => section.findings.map((finding) => finding.bodyAreaLabel)).filter(Boolean),
    ).size
    const regulationMatchesCount = Array.isArray(analysisData.regulationMatches) ? analysisData.regulationMatches.length : 0
    const openTasksCount = Array.isArray(processState.tasks) ? processState.tasks.filter((task) => isTaskActionable(task)).length : 0
    const caseProgress = processState.caseState?.completionPercent || 0

    function openDocumentAnalysisSource(doc) {
      if (!doc) return
      setDocumentsPreview(doc)
      setActivePage('documents')
    }

    function openFindingInBodyMap(finding) {
      if (!finding?.bodyAreaLabel) return
      setSelectedPart(finding.bodyAreaLabel)
      setActivePage('body')
    }

    function openFindingRegulations(finding) {
      if (finding?.bodyAreaLabel) setSelectedPart(finding.bodyAreaLabel)
      setActivePage('rights')
    }

    function handleAnalysisPrimaryAction() {
      if (nextAction.action === 'tasks') {
        setActivePage('tasks')
        return
      }
      if (nextAction.action === 'documents') {
        openDocumentUploadModal()
        setActivePage('documents')
        return
      }
      setActivePage('rights')
    }

    function continueFindingCare(finding) {
      if (Array.isArray(finding?.linkedTasks) && finding.linkedTasks.length > 0) {
        setActivePage('tasks')
        return
      }
      if (finding?.createdByRuleId) {
        void createTaskFromAnalysisItem(finding)
        return
      }
      if (finding?.bodyAreaLabel) {
        openFindingRegulations(finding)
        return
      }
      openDocumentAnalysisSource(finding?.document)
    }

    function renderFindingCard(finding) {
      const summaryText =
        finding.legalRelevance && !String(finding.legalRelevance).includes('לא זוהתה')
          ? finding.legalRelevance
          : finding.whyItMatters
      const actionText = finding.nextActionText || finding.missingEvidence || 'בדוק את הממצא והמשך לטיפול הבא בתיק.'

      return (
        <article key={finding.id} className={`analysis-finding-card is-${finding.confidenceTone}`}>
          <div className="analysis-finding-head">
            <div>
              <strong>{`אבחון: ${finding.title}`}</strong>
              <p className="analysis-finding-subtitle">{summaryText}</p>
            </div>
            <span className={`analysis-confidence-pill is-${finding.confidenceTone}`}>
              רמת ביטחון {finding.confidencePercent}%
            </span>
          </div>

          <div className="analysis-finding-chip-row">
            <span className="analysis-inline-chip">זוהה: {finding.bodyAreaLabel || 'ממצא רפואי'}</span>
            <span className="analysis-inline-chip">מקור: {normalizeDocumentTitle(finding.document?.title || finding.document?.fileName)}</span>
            {finding.relatedRegulationIds?.[0] ? <span className="analysis-inline-chip">תקנה: {finding.relatedRegulationIds[0]}</span> : null}
          </div>

          <div className="analysis-finding-summary-card">
            <p><strong>למה זה חשוב:</strong> {finding.legalRelevance}</p>
            <p><strong>מה חסר:</strong> {finding.missingEvidence}</p>
            <p><strong>מה עושים עכשיו:</strong> {actionText}</p>
            <p><strong>ראיה תומכת:</strong> {snippet(finding.evidenceSource, 140)}</p>
          </div>

          <button
            type="button"
            className="analysis-finding-primary"
            onClick={() => continueFindingCare(finding)}
          >
            המשך טיפול
          </button>

          <details className="analysis-finding-details">
            <summary>פרטים נוספים</summary>
            <div className="analysis-finding-detail-grid">
              <div className="analysis-source-block">
                <span className="panel-label">טקסט שהמערכת זיהתה</span>
                <p>{snippet(finding.evidenceSource, 220)}</p>
              </div>

              <div className="analysis-explanation-block">
                <span className="panel-label">למה המערכת זיהתה זאת</span>
                <p>{finding.explanation}</p>
              </div>
            </div>
          </details>
        </article>
      )
    }

    if (analysisBusy) {
      return (
        <main className="app-shell premium-page-shell">
          <section className="dashboard-home-page analysis-refactor-page">
            <div className="analysis-executive-layout">
              <section className="analysis-main-column">
                <div className="analysis-summary-grid">
                  {[1, 2, 3].map((item) => <div key={item} className="analysis-skeleton-card" />)}
                </div>
                {[1, 2, 3].map((item) => (
                  <section key={item} className="analysis-section-block">
                    <div className="analysis-skeleton-card is-wide" />
                    <div className="analysis-insights-grid">
                      {[1, 2].map((child) => <div key={child} className="analysis-skeleton-card" />)}
                    </div>
                  </section>
                ))}
              </section>
              <aside className="analysis-progress-panel">
                <div className="analysis-skeleton-card is-tall" />
              </aside>
            </div>
          </section>
        </main>
      )
    }

    if (analysisData.error) {
      return (
        <main className="app-shell premium-page-shell">
          <section className="dashboard-home-page analysis-refactor-page">
            <section className="analysis-empty-state">
              <span className="guided-primary-summary-kicker">ניתוח מסמכים</span>
              <h1>לא הצלחנו להשלים את ניתוח המסמכים</h1>
              <p>{analysisData.error}</p>
              <button type="button" className="auth-primary-cta" onClick={() => void runAnalysis()}>
                נסה שוב
              </button>
            </section>
          </section>
        </main>
      )
    }

    if ((analysisData.documents || []).length === 0) {
      return (
        <main className="app-shell premium-page-shell">
          <section className="dashboard-home-page analysis-refactor-page">
            <section className="analysis-empty-state">
              <span className="guided-primary-summary-kicker">ניתוח מסמכים</span>
              <h1>עדיין אין ניתוח זמין</h1>
              <p>העלה מסמכים רפואיים כדי שהמערכת תוכל לזהות ממצאים ולנתח את חוזק התיק</p>
              <button type="button" className="auth-primary-cta" onClick={() => setActivePage('documents')}>
                העלה מסמך
              </button>
            </section>
          </section>
        </main>
      )
    }

    return (
      <main className="app-shell premium-page-shell">
        <section className="dashboard-home-page analysis-refactor-page">
          <div className="analysis-executive-layout">
            <section className="analysis-main-column">
              <div className="page-head-row">
                <div>
                  <h1>ניתוח מסמכים</h1>
                  <p>המערכת מפרקת כל מסמך לממצאים רפואיים, רמת ביטחון, משמעות משפטית ופעולות חיזוק ישירות לתיק.</p>
                </div>
                <div className="page-head-actions">
                  <button type="button" className="auth-primary-cta" onClick={runAnalysis}>
                    נתח מחדש
                  </button>
                </div>
              </div>

              <section className="analysis-document-summary-grid">
                <article className="analysis-summary-card is-strong">
                  <strong>{summary.documentsCount}</strong>
                  <span>מסמכים בניתוח</span>
                  <small>מסמכים עם שכבת AI פעילה ומטא-דאטה רפואי-משפטי</small>
                </article>
                <article className="analysis-summary-card is-gray">
                  <strong>{summary.findingsCount}</strong>
                  <span>ממצאים שזוהו</span>
                  <small>כאב, הגבלה, אזורי גוף והתאמות אפשריות מתוך המסמכים</small>
                </article>
                <article className="analysis-summary-card is-critical">
                  <strong>{summary.reviewNeededCount}</strong>
                  <span>דורשים בדיקה</span>
                  <small>מסמכים או ממצאים שעדיין זקוקים לחיזוק או אימות נוסף</small>
                </article>
              </section>

              <section className="analysis-next-action-strip">
                <div>
                  <p className="panel-label">הפעולה המומלצת עכשיו</p>
                  <h2>{nextAction.description}</h2>
                  <p className="analysis-next-action-helper">
                    {summary.reviewNeededCount > 0
                      ? `יש ${summary.reviewNeededCount} ממצאים או מסמכים שעדיין דורשים חיזוק לפני שאפשר לסמוך עליהם בתיק.`
                      : 'כרגע הניתוח נראה יציב יותר, ואפשר להמשיך למסך הבא עם תמונה ברורה יותר.'}
                  </p>
                </div>
                <div className="analysis-primary-actions">
                  <button type="button" className="auth-primary-cta" onClick={handleAnalysisPrimaryAction}>
                    {nextAction.ctaLabel}
                  </button>
                </div>
              </section>

              <div className="analysis-document-sections">
                {documentSections.map((section) => (
                  <section key={section.id} className="analysis-document-section">
                    <div className="analysis-document-header">
                      <div className="analysis-document-copy">
                        <div className="analysis-document-title-row">
                          <h2>{section.title}</h2>
                          <span className={`analysis-document-status is-${section.status.tone}`}>{section.status.label}</span>
                        </div>
                        <div className="analysis-document-meta">
                          <small><strong>תאריך:</strong> {section.dateLabel}</small>
                          <small><strong>מקור:</strong> {section.sourceLabel}</small>
                          <small><strong>סוג מסמך:</strong> {section.documentTypeLabel}</small>
                        </div>
                        {section.checklistItems?.length ? (
                          <ul className="analysis-document-checklist" aria-label="סטטוס מהיר למסמך">
                            {section.checklistItems.map((item) => (
                              <li key={item.id} className={item.tone === 'warning' ? 'is-warning' : 'is-success'}>
                                <span aria-hidden="true">{item.tone === 'warning' ? '⚠' : '✔'}</span>
                                <small>{item.text}</small>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                      <div className="analysis-document-actions">
                        <button type="button" className="auth-primary-cta is-small" onClick={() => openDocumentAnalysisSource(section.document)}>
                          פתח מסמך
                        </button>
                      </div>
                    </div>

                    {section.findings.length > 0 ? (
                      <div className="analysis-findings-stack">
                        {section.findings.map(renderFindingCard)}
                      </div>
                    ) : (
                      <div className="analysis-group-empty">
                        <strong>לא זוהו ממצאים רפואיים</strong>
                        <p>ייתכן שהמסמך אינו מכיל מידע רפואי רלוונטי</p>
                      </div>
                    )}
                  </section>
                ))}
              </div>
            </section>

            <aside className="analysis-progress-panel">
              <div className="analysis-progress-head">
                <h3>סיכום ניתוח</h3>
                <small>הנתונים מתעדכנים לפי הרצת ה־AI האחרונה</small>
              </div>
              <div className="analysis-progress-bar">
                <div className="analysis-progress-bar-fill" style={{ width: `${caseProgress}%` }} />
              </div>
              <strong className="analysis-progress-percent">{caseProgress}%</strong>
              <div className="analysis-progress-metrics">
                <small><strong>מסמכים מנותחים:</strong> {summary.analyzedCount}</small>
                <small><strong>ממצאים:</strong> {summary.findingsCount}</small>
                <small><strong>אזורי גוף:</strong> {bodyAreasCount}</small>
                <small><strong>התאמות לתקנות:</strong> {regulationMatchesCount}</small>
                <small><strong>משימות פתוחות:</strong> {openTasksCount}</small>
              </div>
              <section className="analysis-side-note">
                <span className="panel-label">מה זה אומר משפטית</span>
                <p>המסך הזה מתרגם טקסט רפואי גולמי למשמעות אפשרית מול מפת הגוף, התקנות ומנוע המשימות.</p>
              </section>
            </aside>
          </div>
        </section>
      </main>
    )
  }

  function renderCommitteePrepPageV2() {
    const prep = committeePrepState.data || {}
    const stages = Array.isArray(prep.stages) ? prep.stages : []
    const summary = prep.generatedSummary || {}
    const questions = Array.isArray(prep.questions) ? prep.questions : []
    const answers = Array.isArray(prep.answers) ? prep.answers : []
    const blockingIssues = Array.isArray(prep.blockingIssues) ? prep.blockingIssues : []
    const finalTips = Array.isArray(prep.finalTips) ? prep.finalTips : []
    const checklist = Array.isArray(prep.checklist) ? prep.checklist : []
    const strongAreas = Array.isArray(prep.strongAreas) ? prep.strongAreas : []
    const documents = Array.isArray(prep.documents) ? prep.documents : []
    const openTasks = Array.isArray(prep.openTasks) ? prep.openTasks : []
    const stats = prep.stats || {}
    const suggestedStepIndex = stages.findIndex((stage) => stage.status !== 'הושלם')
    const clampedIndex = Math.max(
      0,
      Math.min(stages.length - 1, committeeStepIndex || (suggestedStepIndex >= 0 ? suggestedStepIndex : 0)),
    )
    const activeStep = stages[clampedIndex] || null
    const activeQuestion =
      questions.find((question) => question.id === activeCommitteeQuestionId) ||
      questions[0] ||
      null
    const currentAnswerRecord = answers.find((answer) => answer.questionId === activeQuestion?.id) || null
    const currentAnswerText =
      committeeQuestionDrafts[activeQuestion?.id] ??
      currentAnswerRecord?.answerText ??
      ''
    const simulationQuestion =
      questions.find((question) => question.id === committeeSimulationState.questionId) ||
      prep.simulation?.currentQuestion ||
      questions[0] ||
      null
    const primaryBlockingIssue = blockingIssues[0] || null
    const officialResourceLinks = getOfficialResourceLinks(activeClaimTrack)
    const bodyMapReady = Boolean(prep.bodyMapReady || processState.bodyEntryCount > 0)
    const documentsReady = Boolean(prep.documentsReady || (Number(stats.analyzedDocuments || 0) > 0))
    const missingMedicalDocument = blockingIssues.some((item) =>
      /מסמך|תיעוד|בדיקה|חוות דעת|סיכום/.test(String(`${item?.title || ''} ${item?.shortWhy || ''}`)),
    )
    const missingFunctionalDescription = blockingIssues.some((item) =>
      /תפקוד|תפקודית|פונקציונלי|פונקציונלית/.test(String(`${item?.title || ''} ${item?.shortWhy || ''}`)),
    )
    const readinessChecklistItems = [
      { id: 'documents', label: 'מסמכים', ready: documentsReady },
      { id: 'body-map', label: 'מפת גוף', ready: bodyMapReady },
      { id: 'medical-doc-gap', label: 'חסר מסמך רפואי', ready: !missingMedicalDocument },
      { id: 'functional-gap', label: 'חסר תיאור תפקודי', ready: !missingFunctionalDescription },
    ]
    const primaryTabButton =
      committeePrepTab === 'simulation'
        ? {
            label: committeeSimulationState.sessionId ? 'שלח תשובה' : 'התחל סימולציה',
            action: committeeSimulationState.sessionId ? () => void submitCommitteeSimulationAnswer() : () => void startCommitteeSimulation(),
            busyKey: committeeSimulationState.sessionId ? 'simulation-answer' : 'simulation-start',
            disabled: committeeSimulationState.sessionId ? !String(committeeSimulationState.answerText || '').trim() : false,
          }
        : committeePrepTab === 'questions'
          ? {
              label: questions.length > 0 ? 'התחל לענות' : 'סנכרן הכנה לוועדה',
              action: questions.length > 0
                ? () => {
                    setCommitteePrepTab('answers')
                    if (activeQuestion?.id) setActiveCommitteeQuestionId(activeQuestion.id)
                  }
                : () => void syncCommitteePrepEngine(),
              busyKey: questions.length > 0 ? '' : 'sync',
              disabled: false,
            }
          : committeePrepTab === 'answers'
            ? {
                label: 'שמור תשובה',
                action: () => void saveCommitteeAnswer(activeQuestion?.id || ''),
                busyKey: activeQuestion?.id ? `answer-${activeQuestion.id}` : '',
                disabled: !activeQuestion || !String(currentAnswerText || '').trim(),
              }
            : committeePrepTab === 'summary60'
              ? {
                  label: 'צור סיכום מחדש',
                  action: () => void regenerateCommitteeSummary('default'),
                  busyKey: 'summary-default',
                  disabled: false,
                }
              : {
                  label: primaryBlockingIssue ? 'עבור למשימות' : 'ייצא תיק',
                  action: primaryBlockingIssue
                    ? () => openCommitteeActionPath(primaryBlockingIssue.actionPath, {})
                    : () => exportCommitteePackage(),
                  busyKey: '',
                  disabled: false,
                }

    function saveAndExit() {
      setActivePage('dashboard')
    }

    function openQuestionSource(question) {
      if (!question) return
      const linkedDocument = toArray(question.relatedEvidence).find((item) => item.type === 'document')
      openCommitteeActionPath(
        question.sourceType === 'body_map_entry'
          ? '/body'
          : question.sourceType === 'regulation_match'
            ? '/rights'
            : '/documents',
        {
          bodyArea: question.bodyArea,
          documentId: linkedDocument?.id || '',
        },
      )
    }

    return (
      <main className="app-shell premium-page-shell">
        <section className="committee-flow-page">
          <div className="page-head-row">
            <div>
              <h1>הכנה לוועדה רפואית</h1>
              <p>תהליך מסודר עד תיק ועדה מוכן</p>
            </div>
            <div className="page-head-actions">
              <button type="button" className="secondary" onClick={() => void syncCommitteePrepEngine()} disabled={committeePrepActionBusy === 'sync'}>
                {committeePrepActionBusy === 'sync' ? 'מסנכרן...' : 'סנכרן הכנה'}
              </button>
              <button type="button" className="secondary" onClick={saveAndExit}>
                שמור וצא
              </button>
            </div>
          </div>

          <section className="committee-top-summary">
            <article className="committee-summary-card is-primary">
              <p className="panel-label">אחוז מוכנות</p>
              <strong className="committee-summary-value ltr-num">{stats.readinessPercent || 0}%</strong>
              <p>הציון מחושב לפי מסמכים, מפת גוף, תקנות, שאלות פתוחות ומשימות.</p>
            </article>
            <article className="committee-summary-card">
              <p className="panel-label">מסמכים שנותחו</p>
              <strong className="committee-summary-value ltr-num">{stats.analyzedDocuments || 0}</strong>
              <p>מתוך {stats.documents || 0} מסמכים בתיק.</p>
            </article>
            <article className="committee-summary-card">
              <p className="panel-label">שאלות שנוצרו</p>
              <strong className="committee-summary-value ltr-num">{stats.generatedQuestions || 0}</strong>
              <p>נוצרו לפי המסמכים, התקנות ומפת הגוף.</p>
            </article>
            <article className="committee-summary-card">
              <p className="panel-label">משימות פתוחות</p>
              <strong className="committee-summary-value ltr-num">{stats.openTasks || 0}</strong>
              <p>משימות פתוחות שחלקן עדיין חוסמות תיק חזק.</p>
            </article>
          </section>

          <div className="wizard-progress committee-summary-progress">
            <div className="wizard-progress-track" aria-hidden="true">
              <div className="wizard-progress-fill" style={{ width: `${stats.readinessPercent || 0}%` }} />
            </div>
            <small>הנתונים מתעדכנים לפי הניתוח האחרון</small>
          </div>

          <section className="committee-readiness-checklist" aria-label="צ'קליסט מוכנות מהיר">
            <strong className="committee-readiness-title">{`${stats.readinessPercent || 0}% מוכנות`}</strong>
            <div className="committee-readiness-items">
              {readinessChecklistItems.map((item) => (
                <div
                  key={item.id}
                  className={item.ready ? 'committee-readiness-item is-ready' : 'committee-readiness-item is-missing'}
                >
                  <span aria-hidden="true">{item.ready ? '✔' : '✖'}</span>
                  <small>{item.label}</small>
                </div>
              ))}
            </div>
          </section>

          <div className="committee-step-tabs" role="tablist" aria-label="שלבי הכנה">
            {stages.map((step, index) => (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={index === clampedIndex}
                className={index === clampedIndex ? 'committee-step-tab is-active' : 'committee-step-tab'}
                onClick={() => setCommitteeStepIndex(index)}
              >
                <span>{index + 1}</span>
                <strong>{step.title}</strong>
                <small className="committee-step-status">{step.status}</small>
              </button>
            ))}
          </div>

          {committeePrepState.loading ? (
            <section className="committee-skeleton-grid" aria-label="טעינת הכנה לוועדה">
              <div className="committee-skeleton-card" />
              <div className="committee-skeleton-card" />
              <div className="committee-skeleton-card is-tall" />
            </section>
          ) : committeePrepState.error ? (
            <section className="committee-empty-card">
              <h3>לא הצלחנו לטעון את הכנת הוועדה</h3>
              <p>{committeePrepState.error}</p>
              <button type="button" className="auth-primary-cta" onClick={() => void loadCommitteePrepData()}>
                נסה שוב
              </button>
            </section>
          ) : (
            <>
              <article className="committee-step-card-main committee-stage-overview">
                <div className="committee-stage-meta">
                  <div>
                    <p className="panel-label">שלב {clampedIndex + 1} מתוך {stages.length || 5}</p>
                    <h2>{activeStep?.title || 'הכנה לוועדה'}</h2>
                    <p>{activeStep?.helperText || 'המערכת מסנכרנת את מצב ההכנה לפי כל רכיבי התיק.'}</p>
                  </div>
                  <span className="status-badge">{activeStep?.status || 'בתהליך'}</span>
                </div>
                {checklist.length > 0 ? (
                  <div className="committee-inline-checklist">
                    {checklist.slice(0, 4).map((item) => (
                      <label key={item.id}>
                        <input
                          type="checkbox"
                          checked={Boolean(item.checked)}
                          onChange={(event) => {
                            void toggleCommitteeChecklistItem(item.id, event.target.checked)
                          }}
                          disabled={committeePrepBusyItem === item.id}
                        />
                        <span>{item.title}</span>
                        <small>{item.autoHint}</small>
                      </label>
                    ))}
                  </div>
                ) : null}
              </article>

              <section className="committee-next-action-strip">
                <div>
                  <p className="panel-label">הפעולה המומלצת עכשיו</p>
                  <h3>
                    {primaryBlockingIssue
                      ? primaryBlockingIssue.title
                      : questions.length === 0
                        ? 'סנכרן הכנה לוועדה כדי ליצור שאלות ותשובות'
                        : answers.length < 2
                          ? 'התחל לנסח תשובות לשאלות המרכזיות של הוועדה'
                          : 'אפשר לעבור לשלב הבא ולהכין ייצוא תיק'}
                  </h3>
                  <p>
                    {primaryBlockingIssue
                      ? primaryBlockingIssue.shortWhy
                      : questions.length === 0
                        ? 'המערכת תמשוך נתונים מהמסמכים, התקנות, מפת הגוף והמשימות.'
                        : answers.length < 2
                          ? 'שתי תשובות טובות לפחות משפרות משמעותית את תחושת המוכנות לוועדה.'
                          : 'המערכת מזהה מוכנות טובה יחסית, עם חסמים נמוכים.'}
                  </p>
                </div>
                <button
                  type="button"
                  className="auth-primary-cta"
                  onClick={() =>
                    primaryBlockingIssue
                      ? openCommitteeActionPath(primaryBlockingIssue.actionPath, {})
                      : questions.length === 0
                        ? void syncCommitteePrepEngine()
                        : answers.length < 2
                          ? setCommitteePrepTab('answers')
                          : exportCommitteePackage()
                  }
                >
                  {primaryBlockingIssue
                    ? primaryBlockingIssue.directAction
                    : questions.length === 0
                      ? 'סנכרן הכנה לוועדה'
                      : answers.length < 2
                        ? 'עבור לתשובות שלי'
                        : 'ייצא תיק'}
                </button>
              </section>

              <section className="committee-ai-hub-inline committee-tab-shell">
                <p className="panel-label">מנוע הכנה דינמי</p>
                <h3>הכנה חכמה לוועדה שמבוססת על מצב התיק העדכני</h3>
                <p className="auth-muted">
                  מסלול: <strong>{claimTrackLabel(activeClaimTrack)}</strong> ·
                  {' '}התוכן במסך נוצר מהמסמכים, מפת הגוף, התקנות, המשימות והתשובות שלך.
                </p>
                <div className="committee-ai-tabs" role="tablist" aria-label="מרכז הכנה לוועדה">
                  {[
                    { id: 'simulation', label: 'סימולציה' },
                    { id: 'questions', label: 'שאלות צפויות' },
                    { id: 'answers', label: 'התשובות שלי' },
                    { id: 'summary60', label: 'סיכום 60 שניות' },
                    { id: 'tips', label: 'טיפים אחרונים' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={committeePrepTab === tab.id ? 'committee-ai-tab is-active' : 'committee-ai-tab'}
                      onClick={() => setCommitteePrepTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {committeePrepTab === 'simulation' ? (
                  <div className="committee-ai-tab-panel">
                    {questions.length === 0 ? (
                      <div className="committee-empty-card">
                        <h3>נדרש מידע נוסף כדי להפעיל סימולציה</h3>
                        <p>העלה מסמכים רפואיים או סנכרן את ההכנה לוועדה כדי לייצר שאלות רלוונטיות.</p>
                        <button type="button" className="secondary" onClick={() => void syncCommitteePrepEngine()}>
                          סנכרן הכנה לוועדה
                        </button>
                      </div>
                    ) : (
                      <div className="committee-simulation-card">
                        <div className="committee-card-head">
                          <div>
                            <p className="panel-label">שאלת ועדה</p>
                            <h4>{simulationQuestion?.questionText || 'עדיין לא נבחרה שאלה'}</h4>
                          </div>
                          {simulationQuestion?.relevanceLabel ? (
                            <span className="status-badge">{simulationQuestion.relevanceLabel}</span>
                          ) : null}
                        </div>
                        {simulationQuestion ? (
                          <>
                            <p className="committee-source-line">
                              {simulationQuestion.whyGenerated}
                              {simulationQuestion.bodyArea ? ` · אזור גוף: ${simulationQuestion.bodyArea}` : ''}
                              {simulationQuestion.regulationId ? ` · תקנה: ${simulationQuestion.regulationId}` : ''}
                            </p>
                            <textarea
                              value={committeeSimulationState.answerText}
                              onChange={(event) =>
                                setCommitteeSimulationState((prev) => ({
                                  ...prev,
                                  questionId: simulationQuestion.id,
                                  answerText: event.target.value,
                                }))
                              }
                              rows={5}
                              placeholder="כתוב/י כאן את התשובה שלך לוועדה"
                            />
                          </>
                        ) : null}
                        {committeeSimulationState.feedback ? (
                          <div className="committee-feedback-card">
                            <strong>
                              {committeeSimulationState.qualityLabel || 'פידבק AI'}
                              {committeeSimulationState.qualityScore !== null ? ` · ${committeeSimulationState.qualityScore}%` : ''}
                            </strong>
                            <p>{committeeSimulationState.feedback}</p>
                          </div>
                        ) : null}
                        <div className="committee-ai-actions">
                          <button
                            type="button"
                            className="auth-primary-cta"
                            onClick={primaryTabButton.action}
                            disabled={primaryTabButton.disabled || committeePrepActionBusy === primaryTabButton.busyKey}
                          >
                            {committeePrepActionBusy === primaryTabButton.busyKey ? 'שולח...' : primaryTabButton.label}
                          </button>
                          {committeeSimulationState.sessionId ? (
                            renderActionMenu([
                              {
                                label: 'נסה שוב',
                                onClick: () =>
                                  setCommitteeSimulationState((prev) => ({
                                    ...prev,
                                    answerText: '',
                                    feedback: '',
                                  })),
                              },
                              {
                                label: 'קבל ניסוח משופר',
                                onClick: () => void improveCommitteeSimulationAnswer(simulationQuestion?.id || ''),
                                disabled: !String(committeeSimulationState.answerText || '').trim(),
                              },
                              {
                                label: 'עבור לשאלה הבאה',
                                onClick: () =>
                                  setCommitteeSimulationState((prev) => ({
                                    ...prev,
                                    questionId: questions.find((question) => question.id !== simulationQuestion?.id)?.id || '',
                                    answerText: '',
                                    feedback: '',
                                  })),
                                disabled: questions.length <= 1,
                              },
                            ])
                          ) : null}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}

                {committeePrepTab === 'questions' ? (
                  <div className="committee-ai-tab-panel">
                    {questions.length === 0 ? (
                      <div className="committee-empty-card">
                        <h3>עדיין לא נוצרו שאלות לוועדה</h3>
                        <p>העלה מסמכים רפואיים כדי שהמערכת תוכל ליצור שאלות רלוונטיות מתוך התיק.</p>
                        <button type="button" className="auth-primary-cta" onClick={() => void syncCommitteePrepEngine()}>
                          סנכרן הכנה לוועדה
                        </button>
                      </div>
                    ) : (
                      <div className="committee-question-list">
                        {questions.map((question) => (
                          <article key={question.id} className="committee-question-card">
                            <div className="committee-card-head">
                              <div>
                                <h4>{question.questionText}</h4>
                                <p>{question.whyGenerated}</p>
                              </div>
                              <span className="status-badge">{question.relevanceLabel}</span>
                            </div>
                            <div className="committee-question-meta">
                              {question.bodyArea ? <small><strong>אזור גוף:</strong> {question.bodyArea}</small> : null}
                              {question.relatedEvidence?.length > 0 ? (
                                <small><strong>ראיות קשורות:</strong> {question.relatedEvidence.map((item) => item.label).join(' · ')}</small>
                              ) : null}
                            </div>
                            <div className="committee-ai-actions">
                              <button
                                type="button"
                                className="auth-primary-cta is-small"
                                onClick={() => {
                                  setActiveCommitteeQuestionId(question.id)
                                  setCommitteePrepTab('answers')
                                }}
                              >
                                עבור לתשובה
                              </button>
                              {renderActionMenu([{ label: 'פתח מקור', onClick: () => openQuestionSource(question) }])}
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {committeePrepTab === 'answers' ? (
                  <div className="committee-ai-tab-panel">
                    {questions.length === 0 ? (
                      <div className="committee-empty-card">
                        <h3>עדיין לא נכתבו תשובות</h3>
                        <p>ברגע שייוצרו שאלות מהתיק, תוכל/י לנסח כאן תשובות ולשפר אותן.</p>
                        <button type="button" className="auth-primary-cta" onClick={() => void syncCommitteePrepEngine()}>
                          התחל לענות
                        </button>
                      </div>
                    ) : (
                      <div className="committee-answer-editor">
                        <div className="committee-answer-sidebar">
                          {questions.map((question) => {
                            const answer = answers.find((item) => item.questionId === question.id)
                            return (
                              <button
                                key={question.id}
                                type="button"
                                className={question.id === activeQuestion?.id ? 'committee-answer-link is-active' : 'committee-answer-link'}
                                onClick={() => setActiveCommitteeQuestionId(question.id)}
                              >
                                <strong>{snippet(question.questionText, 52)}</strong>
                                <small>{answer?.answerQuality || 'טרם נענה'}</small>
                              </button>
                            )
                          })}
                        </div>
                        <div className="committee-answer-main">
                          {activeQuestion ? (
                            <>
                              <div className="committee-card-head">
                                <div>
                                  <p className="panel-label">תשובה לשאלה</p>
                                  <h4>{activeQuestion.questionText}</h4>
                                </div>
                                {currentAnswerRecord?.answerQuality ? (
                                  <span className="status-badge">
                                    {currentAnswerRecord.answerQuality}
                                    {currentAnswerRecord.answerQualityScore !== null ? ` · ${currentAnswerRecord.answerQualityScore}%` : ''}
                                  </span>
                                ) : null}
                              </div>
                              <p className="committee-source-line">
                                {activeQuestion.whyGenerated}
                                {activeQuestion.bodyArea ? ` · אזור גוף: ${activeQuestion.bodyArea}` : ''}
                              </p>
                              <textarea
                                value={currentAnswerText}
                                onChange={(event) =>
                                  setCommitteeQuestionDrafts((prev) => ({
                                    ...prev,
                                    [activeQuestion.id]: event.target.value,
                                  }))
                                }
                                rows={7}
                                placeholder="כתוב/י כאן תשובה קצרה, ברורה ומחוברת למסמכים ולהשפעה התפקודית"
                              />
                              {currentAnswerRecord?.aiFeedback ? (
                                <div className="committee-feedback-card">
                                  <strong>פידבק אחרון</strong>
                                  <p>{currentAnswerRecord.aiFeedback}</p>
                                </div>
                              ) : null}
                              <div className="committee-ai-actions">
                                <button
                                  type="button"
                                  className="auth-primary-cta"
                                  onClick={primaryTabButton.action}
                                  disabled={primaryTabButton.disabled || committeePrepActionBusy === primaryTabButton.busyKey}
                                >
                                  {committeePrepActionBusy === primaryTabButton.busyKey ? 'שומר...' : primaryTabButton.label}
                                </button>
                                {renderActionMenu([
                                  { label: 'שפר עם AI', onClick: () => void refineCommitteeAnswer(activeQuestion.id, 'improve') },
                                  { label: 'קצר תשובה', onClick: () => void refineCommitteeAnswer(activeQuestion.id, 'shorten') },
                                  { label: 'הוסף דגש רפואי', onClick: () => void refineCommitteeAnswer(activeQuestion.id, 'medical') },
                                  { label: 'הוסף דגש תפקודי', onClick: () => void refineCommitteeAnswer(activeQuestion.id, 'functional') },
                                ])}
                              </div>
                            </>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}

                {committeePrepTab === 'summary60' ? (
                  <div className="committee-ai-tab-panel">
                    <div className="committee-summary-variants">
                      {[
                        { id: 'short', label: 'גרסה קצרה', text: summary.short },
                        { id: 'medium', label: 'גרסה בינונית', text: summary.medium },
                        { id: 'full', label: 'גרסה מלאה', text: summary.full },
                      ].map((variant) => (
                        <article key={variant.id} className="committee-summary-variant">
                          <div className="committee-card-head">
                            <h4>{variant.label}</h4>
                          </div>
                          <p>{variant.text || 'הסיכום יופיע כאן אחרי סנכרון המסך.'}</p>
                        </article>
                      ))}
                    </div>
                    <div className="committee-ai-actions">
                      <button
                        type="button"
                        className="auth-primary-cta"
                        onClick={primaryTabButton.action}
                        disabled={committeePrepActionBusy === primaryTabButton.busyKey}
                      >
                        {committeePrepActionBusy === primaryTabButton.busyKey ? 'יוצר...' : primaryTabButton.label}
                      </button>
                      {renderActionMenu([
                        { label: 'קצר יותר', onClick: () => void regenerateCommitteeSummary('shorten') },
                        { label: 'חדד רפואית', onClick: () => void regenerateCommitteeSummary('medical') },
                        { label: 'חדד תפקודית', onClick: () => void regenerateCommitteeSummary('functional') },
                      ])}
                    </div>
                  </div>
                ) : null}

                {committeePrepTab === 'tips' ? (
                  <div className="committee-ai-tab-panel">
                    <div className="committee-tip-grid">
                      {finalTips.map((tip) => (
                        <article key={tip.id} className="committee-tip-card">
                          <div className="committee-card-head">
                            <h4>{tip.title}</h4>
                            <span className="status-badge">{tip.severity === 'high' ? 'חשוב' : 'מומלץ'}</span>
                          </div>
                          <p>{tip.description}</p>
                          <small>{tip.source}</small>
                        </article>
                      ))}
                      {finalTips.length === 0 ? (
                        <div className="committee-empty-card">
                          <h3>אין כרגע טיפים נוספים</h3>
                          <p>המערכת לא זיהתה כרגע חסמים חריגים. אפשר להמשיך לייצוא או לתרגל תשובות.</p>
                        </div>
                      ) : null}
                    </div>
                    <div className="committee-ai-actions">
                      <button type="button" className="auth-primary-cta" onClick={primaryTabButton.action}>
                        {primaryTabButton.label}
                      </button>
                      {primaryBlockingIssue
                        ? renderActionMenu([
                            {
                              label: primaryBlockingIssue.directAction,
                              onClick: () => openCommitteeActionPath(primaryBlockingIssue.actionPath, {}),
                            },
                          ])
                        : null}
                    </div>
                  </div>
                ) : null}
              </section>

              <section className="panel-card">
                <p className="panel-label">כדי לחזק את התיק, מומלץ להשלים</p>
                {blockingIssues.length > 0 ? (
                  <div className="committee-blocking-list">
                    {blockingIssues.map((issue) => (
                      <article key={issue.id} className="committee-blocking-card">
                        <div>
                          <h4>{issue.title}</h4>
                          <p>{issue.shortWhy}</p>
                          <small>{issue.source}</small>
                        </div>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => openCommitteeActionPath(issue.actionPath, {})}
                        >
                          {issue.directAction}
                        </button>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="committee-empty-card">
                    <h3>אין כרגע חסמים פתוחים לפני הוועדה</h3>
                    <p>המערכת לא זיהתה כרגע פריטים דחופים שחוסמים את חוזק התיק.</p>
                  </div>
                )}
              </section>

              <section className="panel-card committee-bottom-insights">
                <div>
                  <p className="panel-label">אזורים חזקים בתיק</p>
                  {strongAreas.length > 0 ? (
                    <ul className="analysis-engine-list">
                      {strongAreas.map((area) => (
                        <li key={area.id}>
                          <strong>{area.title}</strong>
                          {area.bodyAreas?.length > 0 ? ` · ${area.bodyAreas.join(' / ')}` : ''}
                          {area.supportingDocuments?.[0] ? ` · ${area.supportingDocuments[0]}` : ''}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="auth-muted">עדיין לא זוהו תחומים חזקים מובהקים בתיק.</p>
                  )}
                </div>
                <div>
                  <p className="panel-label">קישורים ופעולות מהירות</p>
                  <div className="committee-bottom-actions">
                    <button type="button" className="secondary" onClick={() => setActivePage('documents')}>
                      עבור למסמכים
                    </button>
                    <button type="button" className="secondary" onClick={() => setActivePage('tasks')}>
                      פתח משימות
                    </button>
                    <button type="button" className="secondary" onClick={exportCommitteePackage}>
                      ייצא תיק
                    </button>
                  </div>
                  <div className="committee-resource-list" aria-label="מקורות רשמיים למסלול">
                    {officialResourceLinks.slice(0, 4).map((link) => (
                      <article key={link.id} className="committee-resource-item">
                        <div>
                          <strong>{link.title}</strong>
                          <small>{link.description}</small>
                        </div>
                        <a href={link.url} target="_blank" rel="noreferrer" className="secondary">
                          פתח מקור רשמי
                        </a>
                      </article>
                    ))}
                  </div>
                  <p className="auth-muted">
                    עודכן לאחרונה: {prep.lastSyncedAt ? formatDateDisplay(prep.lastSyncedAt, '-') : '-'} ·
                    {' '}מסמכים בתיק: {documents.length}
                  </p>
                </div>
              </section>

              {committeePrepActionFeedback ? <p className="auth-muted">{committeePrepActionFeedback}</p> : null}
            </>
          )}
        </section>
      </main>
    )
  }

  function renderCommitteePrepPage() {
    const checklist = Array.isArray(committeePrepState.data?.checklist) ? committeePrepState.data.checklist : []
    const checkedCount = checklist.filter((item) => item.checked).length
    const progressPercent = checklist.length > 0 ? Math.round((checkedCount / checklist.length) * 100) : 0
    const upcoming = committeePrepState.data?.upcomingCommittee || null
    const practiceSessions = Array.isArray(committeePrepState.data?.practiceSessions)
      ? committeePrepState.data.practiceSessions
      : []
    const openTasks = Array.isArray(processState.tasks) ? processState.tasks.filter((task) => isTaskActionable(task)) : []
    const focusedTasks = openTasks
      .sort((a, b) => {
        const byPriority = (a.priority === 'high' ? 1 : a.priority === 'medium' ? 2 : 3) - (b.priority === 'high' ? 1 : b.priority === 'medium' ? 2 : 3)
        if (byPriority !== 0) return byPriority
        return String(a.dueDate || '').localeCompare(String(b.dueDate || ''))
      })
      .slice(0, 6)
    const engineRefs = Array.isArray(analysisData.engine?.references) ? analysisData.engine.references.slice(0, 4) : []
    const trackSyncLabel =
      activeClaimTrack === 'idf'
        ? 'סנכרון מול תקנות הנכים + מקורות משרד הביטחון'
        : activeClaimTrack === 'btl'
          ? 'סנכרון מול תקנות הנכים + מקורות ביטוח לאומי'
          : 'סנכרון מול תקנות הנכים ומקורות רשמיים לפי המסלול'
    const committeeWizardSteps = [
      {
        id: 'docs',
        title: 'מסמכים',
        goal: 'לוודא שכל המסמכים הקריטיים זמינים ועדכניים.',
        example: 'לדוגמה: MRI/EMG/חוות דעת מומחה.',
        complete: processState.docCount >= 3,
        cta: () => setActivePage('documents'),
      },
      {
        id: 'body',
        title: 'מפת גוף',
        goal: 'לתעד אזורי פגיעה ותסמינים עקביים.',
        example: 'לדוגמה: תיעוד כאב לפי אזור ותדירות.',
        complete: processState.bodyEntryCount >= 3,
        cta: () => setActivePage('body'),
      },
      {
        id: 'summary',
        title: 'סיכומים',
        goal: 'לייצר תמונת מצב ברורה לוועדה.',
        example: 'לדוגמה: תמצית מסמכים + פערים פתוחים.',
        complete: Number(analysisData.engine?.mappedDocuments) > 0,
        cta: () => void createTasksFromSystemRecommendation(),
      },
      {
        id: 'simulation',
        title: 'שיחה עם סוכן AI',
        goal: 'לתרגל מענה ממוקד לשאלות ועדה.',
        example: 'לדוגמה: שיחה פתוחה קולית או צ׳אט פתוח עם AI.',
        complete: practiceSessions.length > 0,
        cta: () => void openSimulationMode('voice'),
      },
      {
        id: 'export',
        title: 'ייצוא',
        goal: 'להכין תיק ועדה מלא להגשה.',
        example: 'לדוגמה: ייצוא סיכום וצ׳קליסט.',
        complete: progressPercent >= 80,
        cta: () => exportCommitteePackage(),
      },
    ]
    const activeWizardStep = committeeWizardSteps.findIndex((step) => !step.complete)
    const currentWizardStep = activeWizardStep >= 0 ? committeeWizardSteps[activeWizardStep] : committeeWizardSteps[committeeWizardSteps.length - 1]

    return (
      <main className="app-shell">
        <section className="auth-screen-card analysis-page committee-prep-page">
          <section className="guided-primary-summary" aria-label="מצב הכנה לוועדה">
            <div className="guided-primary-summary-copy">
              <span className="guided-primary-summary-kicker">הכנה לוועדה</span>
              <h1>הכנה לוועדה: מצב מוכנות, חסמים והשלב הבא</h1>
              <p>
                {focusedTasks.length > 0
                  ? `יש עוד ${focusedTasks.length} משימות פתוחות לפני הוועדה, והשלב הנוכחי הוא ${currentWizardStep?.title || 'המשך הכנה'}.`
                  : currentWizardStep
                    ? `השלב הנוכחי שלך הוא ${currentWizardStep.title}.`
                    : 'הצ׳קליסט כמעט הושלם, והשלב הבא הוא תרגול וייצוא הסיכום לוועדה.'}
              </p>
            </div>
            <div className="guided-primary-summary-meta">
              <article className="guided-primary-stat">
                <strong className="ltr-num">{progressPercent}%</strong>
                <span>מוכנות</span>
              </article>
              <article className="guided-primary-stat">
                <strong>{focusedTasks.length}</strong>
                <span>חסרים קריטיים</span>
              </article>
              <article className="guided-primary-stat">
                <strong>{upcoming?.date ? formatDateDisplay(upcoming.date, '-') : '-'}</strong>
                <span>ועדה קרובה</span>
              </article>
              <button
                type="button"
                className="auth-primary-cta guided-primary-cta"
                onClick={() => {
                  if (focusedTasks.length > 0) {
                    setActivePage('tasks')
                    return
                  }
                  void openSimulationMode('voice')
                }}
              >
                {focusedTasks.length > 0 ? 'המשך למשימות' : 'המשך לתרגול עם AI'}
              </button>
            </div>
          </section>

          <section className="committee-wizard-grid" aria-label="שלבי הכנה לוועדה">
            {committeeWizardSteps.map((step, index) => (
              <article
                key={step.id}
                className={index === activeWizardStep ? 'committee-wizard-card is-active' : 'committee-wizard-card'}
              >
                <p className="panel-label">שלב {index + 1} מתוך 5</p>
                <h3>{step.title}</h3>
                <p>{step.goal}</p>
                <p className="auth-muted">{step.example}</p>
                <button type="button" className="secondary" onClick={step.cta}>
                  {step.id === 'export' ? 'ייצא תיק ועדה' : 'פתח שלב'}
                </button>
              </article>
            ))}
          </section>

          <section className="panel-card committee-ai-hub">
            <p className="panel-label">הכנה עם AI</p>
            <h3>התחל/י שיחה פתוחה עם סוכן AI שמכיר את כל התיק</h3>
            <p className="auth-muted">{trackSyncLabel} · חיבור לכל התיק וניסוח לפי תקנות הנכים.</p>
            <div className="committee-ai-grid">
              <button type="button" className="auth-primary-cta" onClick={() => void openSimulationMode('voice')}>
                שיחה פתוחה עם סוכן AI (קול)
              </button>
              <button type="button" className="secondary committee-ai-chat" onClick={() => void openSimulationMode('chat')}>
                צ׳אט פתוח עם סוכן AI
              </button>
            </div>
          </section>

          <div className="committee-checklist-grid">
            {checklist.map((item) => (
              <article key={item.id} className={item.checked ? 'committee-item-card is-done' : 'committee-item-card'}>
                <div className="committee-item-head">
                  <h3>{item.title}</h3>
                  <label className="committee-item-toggle">
                    <input
                      type="checkbox"
                      checked={Boolean(item.checked)}
                      onChange={(event) => {
                        void toggleCommitteeChecklistItem(item.id, event.target.checked)
                      }}
                      disabled={committeePrepBusyItem === item.id}
                    />
                    <span>{item.checked ? 'בוצע' : 'סמן בוצע'}</span>
                  </label>
                </div>
                <p className="auth-muted">{item.autoHint || 'ללא רמז אוטומטי כרגע.'}</p>
              </article>
            ))}
            {checklist.length === 0 ? <p className="auth-muted">אין פריטי הכנה כרגע.</p> : null}
          </div>

          <section className="panel-card">
            <p className="panel-label">משימות להשלמה לפני ועדה</p>
            <div className="cp-list">
              {focusedTasks.map((task) => (
                <div key={task.id} className="cp-list-item">
                  <div className="cp-list-main">
                    <strong>{task.title}</strong>
                    <p>{taskActionText(task)}</p>
                  </div>
                </div>
              ))}
              {focusedTasks.length === 0 ? <p className="auth-muted">אין כרגע משימות פתוחות להשלמה.</p> : null}
            </div>
          </section>

          <section className="panel-card analysis-engine-panel">
            <p className="panel-label">חיבור מסמכים ↔ תקנות ברקע</p>
            <h3>
              מיפוי מסמכים במסלול <span className="ltr-num">{claimTrackLabel(analysisData.engine?.claimTrack || activeClaimTrack)}</span>
            </h3>
            <p className="auth-muted">
              מסמכים שמופו: <strong className="ltr-num">{analysisData.engine?.mappedDocuments || 0}</strong> ·
              ריצה אחרונה:{' '}
              <strong>{analysisData.engine?.lastRunAt ? new Date(analysisData.engine.lastRunAt).toLocaleString('he-IL') : '-'}</strong>
            </p>
            {engineRefs.length > 0 ? (
              <ul className="analysis-engine-list">
                {engineRefs.map((ref, idx) => (
                  <li key={`${ref.documentId || idx}-${idx}`}>
                    <strong>{ref.documentTitle || 'מסמך רפואי'}</strong> → {ref.regulationTitle || 'סעיף תקנה'}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="auth-muted">טרם זוהו קישורים. העלה מסמכים והרץ ניתוח.</p>
            )}
          </section>

          {committeePrepState.loading ? <p className="auth-muted">טוען נתוני הכנה לוועדה...</p> : null}
          {committeePrepState.error ? <p className="auth-error">{committeePrepState.error}</p> : null}
        </section>
      </main>
    )
  }

  function renderSimulationPage() {
    const userTurns = simulationMessages.filter((message) => message.role === 'user').length
    const assistantTurns = simulationMessages.filter((message) => message.role === 'assistant').length
    const simStarted = simulationMessages.length > 0
    const hasReferences = simulationReferences.length > 0
    const simOpeningStatement =
      doctorPrepScreenData.openingStatement ||
      'אני רוצה להסביר בצורה מסודרת מה הבעיה הרפואית המרכזית, איך היא מחמירה, ואיך היא משפיעה בפועל על התפקוד שלי.'
    const simFocusBullets = Array.isArray(doctorPrepScreenData.speakToDoctor)
      ? doctorPrepScreenData.speakToDoctor.slice(0, 3)
      : []
    const simDoctorRequests = Array.isArray(doctorPrepScreenData.askDoctorToWrite)
      ? doctorPrepScreenData.askDoctorToWrite.slice(0, 3)
      : []
    const simMissingPoints = Array.isArray(doctorPrepScreenData.missingItems)
      ? doctorPrepScreenData.missingItems.slice(0, 3)
      : []
    const isVoiceMode = simulationChannel === 'voice'
    const modeLabel = isVoiceMode ? 'שיחה פתוחה קולית' : 'צ׳אט פתוח'
    const simEmptyStateText = isVoiceMode
      ? 'לחץ על "התחל שיחה פתוחה" כדי להתחיל שיחה קולית פתוחה עם סוכן AI.'
      : 'לחץ על "התחל שיחה פתוחה" והתחל/י לכתוב חופשי על הוועדה, המסמכים או התסמינים.'
    const simStartBtnText = simulationBusy
      ? 'מפעיל שיחה...'
      : simStarted
        ? 'התחל שיחה מחדש'
        : 'התחל שיחה פתוחה'
    const stageModeTitle = 'שיחה פתוחה עם סוכן רפואי AI'
    const stageModeLine = isVoiceMode
      ? 'שיחה קולית פתוחה, חופשית ומבוססת על התיק האישי שלך ועל תקנות הנכים.'
      : 'צ׳אט פתוח וחופשי, מבוסס על התיק האישי שלך ועל תקנות הנכים.'
    const trackSourceSyncLine =
      activeClaimTrack === 'idf'
        ? 'מקורות רשמיים מסונכרנים למסלול משרד הביטחון + תקנות הנכים'
        : activeClaimTrack === 'btl'
          ? 'מקורות רשמיים מסונכרנים למסלול ביטוח לאומי + תקנות הנכים'
          : 'מקורות רשמיים מסונכרנים למסלול הלקוח + תקנות הנכים'

    return (
      <main className="app-shell">
        <section className="auth-screen-card analysis-page simulation-page-clean">
          <div className="auth-screen-top">
            <div>
              <p className="auth-screen-chip">הכנה לוועדה AI</p>
              <h1>הכנה לוועדה/רופא עם סוכן AI</h1>
              <p className="auth-screen-subtitle">
                שיחה פתוחה ברמה גבוהה על המסמכים, התסמינים וההכנה האישית שלך לוועדה, בשפה רפואית ובשפת תקנות הנכים.
              </p>
            </div>
          </div>

          <section className="sim-doctor-stage" aria-label="הדמיית רופא AI">
            {!doctorStageImageMissing ? (
              <img
                src={DOCTOR_SIMULATION_BG_PATH}
                alt=""
                className="sim-doctor-stage-image"
                onError={() => setDoctorStageImageMissing(true)}
              />
            ) : (
              <div className="sim-doctor-stage-fallback" aria-hidden="true" />
            )}
            <div className="sim-doctor-stage-overlay">
              <strong>{stageModeTitle}</strong>
              <p>{stageModeLine}</p>
            </div>
          </section>

          <div className="sim-journey-bar" aria-label="שלבי שיחה עם סוכן AI">
            <div className={simulationMode ? 'sim-step is-active' : 'sim-step'}>
              <span>1</span>
              <strong>פתיחת שיחה</strong>
            </div>
            <div className={simStarted ? 'sim-step is-active' : 'sim-step'}>
              <span>2</span>
              <strong>התחלת שיחה</strong>
            </div>
            <div className={userTurns > 0 ? 'sim-step is-active' : 'sim-step'}>
              <span>3</span>
              <strong>תרגול תשובות</strong>
            </div>
            <div className={assistantTurns > 1 ? 'sim-step is-active' : 'sim-step'}>
              <span>4</span>
              <strong>ייצוא סיכום</strong>
            </div>
          </div>

          <div className="sim-mode-switch" role="tablist" aria-label="בחירת ערוץ שיחה">
            <button
              type="button"
              role="tab"
              aria-selected={isVoiceMode}
              className={isVoiceMode ? 'sim-mode-btn is-active' : 'sim-mode-btn'}
              onClick={() => {
                setSimulationChannel('voice')
                setSimulationMode('open')
                setSimulationError('')
                setVoiceError('')
              }}
            >
              שיחה קולית
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!isVoiceMode}
              className={!isVoiceMode ? 'sim-mode-btn is-active' : 'sim-mode-btn'}
              onClick={() => {
                setSimulationChannel('chat')
                setSimulationMode('open')
                setSimulationError('')
                setVoiceError('')
                stopVoiceCapture()
              }}
            >
              צ׳אט פתוח
            </button>
          </div>

          <section className="sim-context-panel" aria-label="מסגרת שיחה מומלצת">
            <div className="sim-context-main">
              <p className="panel-label">מסגרת שיחה מומלצת</p>
              <h3>כך כדאי לפתוח את השיחה עם הרופא או עם סוכן ה־AI</h3>
              <p>{simOpeningStatement}</p>
            </div>
            <div className="sim-context-grid">
              <article className="sim-context-card">
                <h4>מה להדגיש</h4>
                <ul>
                  {simFocusBullets.map((item, index) => (
                    <li key={`${item}-${index}`}>{item}</li>
                  ))}
                  {simFocusBullets.length === 0 ? <li>תאר/י מה כואב, מתי זה מחמיר, ואיך זה משפיע על היום־יום.</li> : null}
                </ul>
              </article>
              <article className="sim-context-card">
                <h4>מה לבקש לכתוב</h4>
                <ul>
                  {simDoctorRequests.map((item, index) => (
                    <li key={`${item}-${index}`}>{item}</li>
                  ))}
                  {simDoctorRequests.length === 0 ? <li>בקש/י תיאור רפואי ברור של ממצא, חומרה, תדירות והשפעה תפקודית.</li> : null}
                </ul>
              </article>
              <article className="sim-context-card is-warning">
                <h4>מה עדיין חסר</h4>
                <ul>
                  {simMissingPoints.map((item, index) => (
                    <li key={`${item}-${index}`}>{item}</li>
                  ))}
                  {simMissingPoints.length === 0 ? <li>כרגע אין חסר בולט. המיקוד הוא בניסוח מדויק וחיזוק הקשר בין ממצא לתפקוד.</li> : null}
                </ul>
              </article>
            </div>
          </section>

          <section className="sim-status-row">
            <div className="sim-status-pill">
              <span>מסלול</span>
              <strong>{claimTrackLabel(activeClaimTrack)}</strong>
            </div>
            <div className="sim-status-pill">
              <span>סנכרון מקורות</span>
              <strong>{trackSourceSyncLine}</strong>
            </div>
            <div className="sim-status-pill">
              <span>מצב</span>
              <strong>{modeLabel}</strong>
            </div>
            <div className="sim-status-pill">
              <span>כיסוי תיק</span>
              <strong>{processState.docCount} מסמכים · {processState.bodyEntryCount} דיווחים</strong>
            </div>
            <div className="sim-status-pill">
              <span>שאלות רופא</span>
              <strong>{assistantTurns}</strong>
            </div>
            <div className="sim-status-pill">
              <span>תשובות משתמש</span>
              <strong>{userTurns}</strong>
            </div>
            <div className="sim-status-pill">
              <span>מקורות תקנות</span>
              <strong>{hasReferences ? simulationReferences.length : 0}</strong>
            </div>
          </section>

          {simulationError ? <p className="auth-error">{simulationError}</p> : null}

          <section className="sim-primary-actions">
            <button type="button" className="auth-primary-cta" onClick={startSimulation} disabled={simulationBusy}>
              {simStartBtnText}
            </button>
            <button type="button" className="secondary" onClick={exportSimulationSummary}>
              📄 צור סיכום הכנה לוועדה
            </button>
          </section>

          <div className="sim-layout-grid">
            <section className="sim-main-column">
              <div className="sim-chat-box" role="log" aria-live="polite">
                {simulationMessages.map((message, index) => (
                  <div key={`${message.role}-${index}`} className={message.role === 'user' ? 'sim-msg user' : 'sim-msg bot'}>
                    {message.text}
                  </div>
                ))}
                {simulationMessages.length === 0 ? (
                  <p className="auth-muted">{simEmptyStateText}</p>
                ) : null}
              </div>

              <form className="sim-input-row" onSubmit={sendSimulationAnswer}>
                <input
                  value={simulationInput}
                  onChange={(e) => setSimulationInput(e.target.value)}
                  placeholder={
                    isVoiceMode
                      ? 'אפשר לדבר או לכתוב כאן תשובה ולשלוח ידנית...'
                      : 'כתוב/כתבי שאלה או נושא חופשי שחשוב לך לפתוח...'
                  }
                />
                <button type="submit" disabled={simulationBusy || !simulationInput.trim()}>
                  {isVoiceMode ? 'שלח ידנית' : 'שלח הודעה'}
                </button>
              </form>
            </section>

            <aside className="sim-side-column">
              {isVoiceMode ? (
                <>
                  <div className="sim-voice-toolbar">
                    <div className="cp-row-actions">
                      <button type="button" className="secondary" onClick={startVoiceCapture} disabled={!voiceSupported || voiceListening}>
                        🎙️ התחל להקשיב לי
                      </button>
                      <button type="button" className="secondary" onClick={stopVoiceCapture} disabled={!voiceListening}>
                        ⏹ עצור האזנה
                      </button>
                      <button type="button" className="secondary" onClick={readLastDoctorMessage} disabled={!simulationMessages.length}>
                        🔊 חזור על שאלת הרופא
                      </button>
                    </div>
                  </div>
                  <p className="sim-voice-status">
                    {voiceSupported
                      ? voiceListening
                        ? 'המיקרופון פעיל. דבר/י חופשי, והתשובה תישלח אוטומטית.'
                        : 'הרופא מדבר בקול, ואז המערכת מאזינה לתשובה שלך.'
                      : 'הדפדפן לא תומך בזיהוי קול. אפשר לעבור למצב צ׳אט.'}
                  </p>
                  {simulationInput ? <p className="sim-live-transcript">תמלול חי: {simulationInput}</p> : null}
                  {voiceError ? (
                    <div className="sim-voice-error-box">
                      <p className="auth-error">{voiceError}</p>
                      <button type="button" className="secondary" onClick={switchToChatMode}>
                        עבור לצ׳אט פתוח
                      </button>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="sim-text-mode-note">
                  <p className="auth-muted">
                    במצב צ׳אט פתוח אפשר לשאול חופשי כל שאלה לגבי ועדה, מסמכים, ניסוח לרופא או הכנה להצגה.
                  </p>
                </div>
              )}

              {simulationReferences.length > 0 ? (
                <section className="sim-reference-panel">
                  <h2>מקורות רלוונטיים לשיחה (תקנות + אתרים רשמיים)</h2>
                  <ul>
                    {simulationReferences.map((reference, index) => (
                      <li key={`${reference.title || 'ref'}-${index}`}>
                        <strong>{reference.title || 'תקנה רלוונטית'}</strong>
                        <p>{reference.snippet || reference.query || ''}</p>
                        {reference.url ? (
                          <a href={reference.url} target="_blank" rel="noreferrer">
                            פתח מקור רשמי
                          </a>
                        ) : null}
                        <p className="sim-reference-meta">
                          {reference.sourceTitle || 'מקור רשמי'}
                          {reference.authority ? ` · ${AUTHORITY_LABELS[reference.authority] || reference.authority}` : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </aside>
          </div>
        </section>
      </main>
    )
  }

  function renderLibraryPage() {
    return (
      <main className="app-shell">
        <section className="auth-screen-card analysis-page">
          <div className="auth-screen-top">
            <div>
              <p className="auth-screen-chip">דף 10</p>
              <h1>ספריית מסמכים</h1>
            </div>
            <button type="button" className="auth-primary-cta" onClick={exportCommitteePackage}>
              📦 הורד חבילה לוועדה
            </button>
          </div>

          <div className="wizard-grid">
            <label>
              תחום
              <input
                value={libraryFilters.category}
                onChange={(e) => setLibraryFilters((p) => ({ ...p, category: e.target.value }))}
                placeholder="למשל: אורתופדי"
              />
            </label>
            <label>
              איכות
              <select
                value={libraryFilters.quality}
                onChange={(e) => setLibraryFilters((p) => ({ ...p, quality: e.target.value }))}
              >
                <option value="">הכל</option>
                <option value="high">גבוהה</option>
                <option value="medium">בינונית</option>
                <option value="low">נמוכה</option>
              </select>
            </label>
            <label>
              מתאריך
              <input
                type="date"
                value={libraryFilters.dateFrom}
                onChange={(e) => setLibraryFilters((p) => ({ ...p, dateFrom: e.target.value }))}
              />
            </label>
            <label>
              חיפוש
              <input
                value={libraryFilters.query}
                onChange={(e) => setLibraryFilters((p) => ({ ...p, query: e.target.value }))}
                placeholder="מסמך / תחום / ממצא"
              />
            </label>
          </div>

          <div className="docs-table-wrap">
            <table className="docs-table">
              <thead>
                <tr>
                  <th>סוג מסמך</th>
                  <th>תאריך</th>
                  <th>תחום</th>
                  <th>איכות</th>
                  <th>תקנה מותאמת</th>
                  <th>מקור</th>
                </tr>
              </thead>
              <tbody>
                {filteredLibraryDocs.map((doc) => (
                  <tr key={doc.id}>
                    <td>{doc.title || '-'}</td>
                    <td>{doc.documentDate || '-'}</td>
                    <td>{doc.category || '-'}</td>
                    <td>{qualityScoreForDoc(doc)}%</td>
                    <td>{doc.specialty || '-'}</td>
                    <td>
                      <button
                        type="button"
                        className="analysis-source-btn"
                        onClick={() => void openSourceContext(`${doc.category || ''} ${doc.specialty || ''}`.trim())}
                      >
                        הצג מקור
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredLibraryDocs.length === 0 ? (
                  <tr>
                    <td colSpan={6}>אין מסמכים להצגה לפי הסינון.</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    )
  }

  function renderRightsPage() {
    const { cards: regulationCards, summary } = regulationScreenData
    const openTasksCount =
      Number(processState.caseState?.openTasksCount || 0) ||
      toArray(processState.tasks).filter((task) => !isTaskCompleted(task)).length
    const rightsMainBlocker =
      summary.openGapsCount > 0
        ? `${summary.openGapsCount} פערים עדיין מחלישים את ההתאמה לתקנות`
        : summary.supportingEvidenceCount === 0
          ? 'עדיין חסר ביסוס מסמכי מספיק מול התקנות'
          : summary.regulationsCount > 0
            ? 'זוהו תקנות רלוונטיות והשלב הבא הוא חיזוק הראיות'
            : 'עדיין לא זוהו תקנות רלוונטיות לתיק'

    function regulationStrengthClass(card) {
      const key = String(card?.evidenceStrength || '').trim().toLowerCase()
      if (key === 'strong') return 'is-strong'
      if (key === 'medium') return 'is-medium'
      return 'is-weak'
    }

    function regulationStrengthLabel(card) {
      const key = String(card?.matchLevel || '').trim().toLowerCase()
      if (key === 'exact') return 'התאמה מדויקת'
      if (key === 'partial') return 'התאמה חלקית'
      return 'התאמה אפשרית'
    }

    function regulationBadgeLabel(card) {
      const rawId = String(card?.regulationId || '').trim()
      if (!rawId) return ''
      return rawId.startsWith('תקנה') ? rawId : `תקנה ${rawId}`
    }

    function regulationImportanceText(card) {
      if (card?.supportingDocuments?.length > 0) {
        return 'המסמך הרפואי המקושר מחזק את הקשר בין הפגיעה לתקנה.'
      }
      return 'ללא מסמך רפואי מקושר, הקשר בין הפגיעה לתקנה עדיין חלקי ודורש חיזוק.'
    }

    function regulationSourceBadgeText(card) {
      const sourceTitle = String(card?.sourceTitle || '').trim()
      if (/אגף|שיקום|משרד הביטחון/.test(sourceTitle)) return 'מקור: אגף השיקום'
      if (/ביטוח|ביטוח לאומי|ביטוח\s*לאומי/.test(sourceTitle)) return 'מקור: ביטוח לאומי'
      if (/gov|ממשלתי/.test(sourceTitle.toLowerCase())) return 'מקור: Gov.il'
      return `מקור: ${sourceTitle || 'מאגר תקנות פנימי'}`
    }

    function regulationAuthorityLabel(card) {
      const authority = String(card?.authority || '').trim().toLowerCase()
      if (authority === 'idf') return 'אגף השיקום'
      if (authority === 'btl') return 'ביטוח לאומי'
      return 'אגף השיקום / ביטוח לאומי'
    }

    function regulationOfficialText(card) {
      const raw = String(card?.description || '').trim()
      if (raw) return raw
      return `${card?.title || 'תקנה רלוונטית'}${regulationBadgeLabel(card) ? ` (${regulationBadgeLabel(card)})` : ''}`
    }

    function regulationDisabilityPercentText(card) {
      const severityMap = card?.severityMapping && typeof card.severityMapping === 'object' ? card.severityMapping : {}
      const severityEntries = Object.entries(severityMap).filter(([, value]) => String(value || '').trim())
      if (severityEntries.length > 0) {
        return severityEntries
          .map(([level, value]) => {
            const normalized = String(level).trim().toLowerCase()
            const label = normalized === 'low' ? 'קל' : normalized === 'medium' ? 'בינוני' : normalized === 'high' ? 'גבוה' : level
            return `${label}: ${value}`
          })
          .join(' · ')
      }
      return 'אחוזי נכות רשמיים עדיין לא הוזנו לסעיף זה במערכת.'
    }

    function viewSupportingDocuments(card) {
      if (!card) return
      if (card.supportingDocuments[0]) {
        setDocumentsPreview(card.supportingDocuments[0])
      }
      setDocumentsQuery(card.supportingDocuments[0]?.title || card.bodyAreaLabel || card.title)
      setActivePage('documents')
    }

    function addSupportingDocument(card) {
      setDocumentUploadForm((prev) => ({
        ...prev,
        title: prev.title || `מסמך תומך - ${card.title}`,
        category: prev.category || card.category || '',
      }))
      setActivePage('documents')
      openDocumentUploadModal()
    }

    function viewBodyMapForRegulation(card) {
      const linkedEntry = card.relatedEntries[0] || null
      const bodyArea = linkedEntry?.bodyPart || card.bodyAreaLabel || ''
      if (bodyArea) setSelectedPart(bodyArea)
      setActivePage('body')
    }

    async function createMissingEvidenceTask(card) {
      if (!card) return
      setRightsActionFeedback('')
      setRightsBusyAction(card.id)
      try {
        await createRegulationSupportTask(card.title, card.missingEvidence)
      } finally {
        setRightsBusyAction('')
      }
    }

    function regulationPrimaryAction(card) {
      if (card.supportingDocuments.length === 0) {
        return {
          label: 'הוסף מסמך תומך',
          onClick: () => addSupportingDocument(card),
        }
      }
      if (card.linkedTasks.length > 0 || card.linkedGaps.length > 0) {
        return {
          label: 'צור משימה',
          onClick: () => void createMissingEvidenceTask(card),
        }
      }
      return {
        label: 'צפה במסמכים תומכים',
        onClick: () => viewSupportingDocuments(card),
      }
    }

    return (
      <main className="app-shell premium-page-shell">
        <section className="dashboard-home-page rights-refactor-page rights-intelligence-page">
          <section className="guided-primary-summary" aria-label="מצב התאמה לתקנות">
            <div className="guided-primary-summary-copy">
              <span className="guided-primary-summary-kicker">התאמה לתקנות</span>
              <h1>התאמה לתקנות: מה רלוונטי לתיק ומה עדיין חסר</h1>
              <p>{rightsMainBlocker}</p>
            </div>
            <div className="guided-primary-summary-meta">
              <article className="guided-primary-stat">
                <strong>{summary.regulationsCount}</strong>
                <span>תקנות רלוונטיות</span>
              </article>
              <article className="guided-primary-stat">
                <strong>{summary.openGapsCount}</strong>
                <span>חסרים קריטיים</span>
              </article>
              <article className="guided-primary-stat">
                <strong>{summary.supportingEvidenceCount}</strong>
                <span>ראיות תומכות</span>
              </article>
              <button
                type="button"
                className="auth-primary-cta guided-primary-cta"
                onClick={() => setActivePage(openTasksCount > 0 ? 'tasks' : summary.supportingEvidenceCount === 0 ? 'documents' : 'doctorPrep')}
              >
                {openTasksCount > 0 ? 'המשך למשימות' : summary.supportingEvidenceCount === 0 ? 'המשך למסמכים' : 'המשך להכנה לרופא'}
              </button>
            </div>
          </section>

          {regulationCards.length === 0 ? (
            <section className="empty-state-card rights-empty-state">
              <h3>לא זוהו תקנות רלוונטיות</h3>
              <p>העלה מסמכים נוספים או עדכן אזורי פגיעה</p>
              <button
                type="button"
                className="auth-primary-cta"
                onClick={() => {
                  setActivePage('documents')
                  openDocumentUploadModal()
                }}
              >
                העלה מסמך
              </button>
            </section>
          ) : (
            <section className="rights-cards-grid">
              {regulationCards.map((card) => (
                <article key={card.id} className={`rights-regulation-card ${regulationStrengthClass(card)}`}>
                  <div className="rights-regulation-head">
                    <div>
                      <strong>{card.title}</strong>
                      {regulationBadgeLabel(card) ? (
                        <span className="rights-regulation-badge">{regulationBadgeLabel(card)}</span>
                      ) : null}
                      <span className="rights-source-badge">{regulationSourceBadgeText(card)}</span>
                      <p className="rights-regulation-category">{card.category}</p>
                    </div>
                    <div className="rights-regulation-strength">
                      <span className={`rights-strength-pill ${regulationStrengthClass(card)}`}>{card.matchPercent}%</span>
                      <small>רמת התאמה · {regulationStrengthLabel(card)}</small>
                    </div>
                  </div>

                  <div className="rights-regulation-grid">
                    <div className="rights-regulation-block">
                      <span className="panel-label">רשות ותקנה</span>
                      <p>{regulationAuthorityLabel(card)}</p>
                      <small>{regulationBadgeLabel(card) || 'ללא מזהה תקנה מפורש'}</small>
                    </div>
                    <div className="rights-regulation-block">
                      <span className="panel-label">נוסח הסעיף</span>
                      <p>{regulationOfficialText(card)}</p>
                      <small>כך הסעיף נשמר כרגע במאגר התקנות של המערכת.</small>
                    </div>
                    <div className="rights-regulation-block">
                      <span className="panel-label">סיכום ראיות</span>
                      <p>{card.evidenceSummary}</p>
                      <small>{card.supportingDocuments.length} מסמכים תומכים</small>
                    </div>
                    <div className="rights-regulation-block">
                      <span className="panel-label">אחוזי נכות / חומרה</span>
                      <p>{regulationDisabilityPercentText(card)}</p>
                      <small>
                        {card.severityLevel
                          ? `רמת החומרה שזוהתה כרגע: ${card.severityLevel}`
                          : 'כאשר יוזנו אחוזים רשמיים לסעיף, הם יוצגו כאן.'}
                      </small>
                    </div>
                    <div className="rights-regulation-block">
                      <span className="panel-label">מה חסר</span>
                      <p>{card.missingEvidence}</p>
                      <small>{card.linkedTasks.length > 0 || card.linkedGaps.length > 0 ? 'קיים פער פתוח הקשור לסעיף זה' : 'לא זוהתה חסימה קריטית'}</small>
                    </div>
                  </div>

                  <div className="rights-regulation-docs">
                    <span className="panel-label">מסמכים תומכים</span>
                    <div className="rights-doc-pill-row">
                      {card.supportingDocuments.length > 0 ? (
                        card.supportingDocuments.slice(0, 4).map((doc) => (
                          <span key={doc.id} className="rights-doc-pill">
                            {normalizeDocumentTitle(doc.title || doc.fileName)}
                          </span>
                        ))
                      ) : (
                        <span className="rights-doc-pill is-empty">עדיין אין מסמך רפואי מקושר לסעיף זה</span>
                      )}
                    </div>
                  </div>

                  <div className="rights-regulation-docs">
                    <span className="panel-label">מה נדרש כדי לחזק</span>
                    <div className="rights-doc-pill-row">
                      {card.requiredDocuments?.length > 0 ? (
                        card.requiredDocuments.slice(0, 3).map((item) => (
                          <span key={item} className="rights-doc-pill">
                            {item}
                          </span>
                        ))
                      ) : card.missingItems?.length > 0 ? (
                        card.missingItems.slice(0, 3).map((item) => (
                          <span key={item} className="rights-doc-pill is-empty">
                            {item}
                          </span>
                        ))
                      ) : (
                        <span className="rights-doc-pill">לא זוהו חוסרים קריטיים</span>
                      )}
                    </div>
                  </div>

                  <div className="rights-importance-note">
                    <strong>למה זה חשוב:</strong>
                    <span>{regulationImportanceText(card)}</span>
                  </div>

                  <div className="rights-importance-note">
                    <strong>מה הפעולה הבאה:</strong>
                    <span>{card.nextAction || 'עבור למסך משימות כדי להשלים חוסרים הקשורים לתקנה זו.'}</span>
                  </div>

                  <div className="analysis-card-actions">
                    <button
                      type="button"
                      className="auth-primary-cta task-primary-cta"
                      onClick={regulationPrimaryAction(card).onClick}
                      disabled={rightsBusyAction === card.id && regulationPrimaryAction(card).label === 'צור משימה'}
                    >
                      {rightsBusyAction === card.id && regulationPrimaryAction(card).label === 'צור משימה'
                        ? 'יוצר...'
                        : regulationPrimaryAction(card).label}
                    </button>
                    {card.sourceUrl ? (
                      <a href={card.sourceUrl} target="_blank" rel="noreferrer" className="analysis-source-btn">
                        {uiText(currentLanguage, 'app.openOfficialSource')}
                      </a>
                    ) : null}
                  </div>
                </article>
              ))}
            </section>
          )}
          {rightsActionFeedback ? <p className="auth-success">{rightsActionFeedback}</p> : null}
          {rightsLoading ? <p className="auth-muted">טוען נתוני תקנות...</p> : null}
          {rightsError ? <p className="auth-error">{rightsError}</p> : null}
        </section>
      </main>
    )
  }

  function renderKnowledgePage() {
    const normalizedTrack = normalizeClaimTrack(activeClaimTrack)
    const localizedTrackLabel = claimTrackLabel(activeClaimTrack, currentLanguage)
    const allowedAuthorities =
      normalizedTrack === 'idf'
        ? ['idf', 'gov']
        : normalizedTrack === 'btl'
          ? ['btl', 'gov']
          : ['idf', 'btl', 'gov']
    const sourceFilterOptions = [
      { value: 'all', label: currentLanguage === 'en' ? 'All' : 'הכול' },
      ...allowedAuthorities.map((authority) => ({
        value: authority,
        label: authorityLabel(authority, currentLanguage),
      })),
    ]
    const sourceItems = Array.isArray(knowledge.sources) ? knowledge.sources : []
    const sourceStats = sourceItems.reduce(
      (acc, item) => {
        const authority = inferSourceAuthority(item)
        acc.total += 1
        acc[authority] = (acc[authority] || 0) + 1
        return acc
      },
      { total: 0, idf: 0, btl: 0, gov: 0, shared: 0, global: 0, other: 0 },
    )
    const visibleSources = sourceItems
      .filter((item) => {
        const authority = inferSourceAuthority(item)
        return knowledgeSourceFilter === 'all' || authority === knowledgeSourceFilter
      })
      .slice(0, 120)
    const visibleKnowledgeResults = Array.isArray(knowledge.results) ? knowledge.results.slice(0, 80) : []
    const contactItems = Array.isArray(knowledge.contacts) ? knowledge.contacts : []
    const linkItems = Array.isArray(knowledge.links) ? knowledge.links : []
    const organizationItems = Array.isArray(knowledge.organizations) ? knowledge.organizations : []
    const knowledgeArticles = Array.isArray(knowledge.knowledgeBase) ? knowledge.knowledgeBase : []
    const faqItems = Array.isArray(knowledge.faq) ? knowledge.faq : []
    const caseSearchGroups = knowledge.caseSearchGroups || {}
    const latestSourceUpdates = [...sourceItems]
      .sort((a, b) => String(b.verifiedAt || '').localeCompare(String(a.verifiedAt || '')))
      .slice(0, 10)

    return (
      <main className="app-shell">
        <section className="auth-screen-card analysis-page knowledge-page-clean">
          <div className="auth-screen-top">
            <div>
              <p className="auth-screen-chip">דף 11</p>
              <h1>{uiText(currentLanguage, 'knowledge.page')}</h1>
              <p className="auth-screen-subtitle">
                {uiText(currentLanguage, 'knowledge.pageSubtitle', { track: localizedTrackLabel.split('(')[0].trim() })}
              </p>
            </div>
            <div className="sim-input-row compact knowledge-query-row">
              <input
                value={knowledgeQuery}
                onChange={(e) => setKnowledgeQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  void submitKnowledgeQuery(knowledgeQuery)
                }}
                placeholder={uiText(currentLanguage, 'app.searchShortPlaceholder')}
              />
              <button
                type="button"
                className="knowledge-submit-btn"
                onClick={() => void submitKnowledgeQuery(knowledgeQuery)}
                disabled={knowledgeAssistant.loading || String(knowledgeQuery || '').trim().length < 2}
              >
                {knowledgeAssistant.loading ? 'מחפש…' : 'חפש'}
              </button>
            </div>
            <p className="knowledge-query-helper">{uiText(currentLanguage, 'knowledge.queryHelper')}</p>
          </div>

          <div className="knowledge-view-switch" role="tablist" aria-label="בחירת תצוגה במרכז הידע">
            <button
              type="button"
              role="tab"
              aria-selected={knowledgeView === 'sources'}
              className={knowledgeView === 'sources' ? 'knowledge-view-btn is-active' : 'knowledge-view-btn'}
              onClick={() => setKnowledgeView('sources')}
            >
              {uiText(currentLanguage, 'knowledge.sourcesTab')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={knowledgeView === 'search'}
              className={knowledgeView === 'search' ? 'knowledge-view-btn is-active' : 'knowledge-view-btn'}
              onClick={() => setKnowledgeView('search')}
            >
              {uiText(currentLanguage, 'knowledge.searchTab')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={knowledgeView === 'updates'}
              className={knowledgeView === 'updates' ? 'knowledge-view-btn is-active' : 'knowledge-view-btn'}
              onClick={() => setKnowledgeView('updates')}
            >
              {uiText(currentLanguage, 'knowledge.updatesTab')}
            </button>
          </div>

          {knowledgeView === 'sources' ? (
            <section className="sources-panel knowledge-sources-clean">
              <div className="sources-clean-header">
                <h2>{uiText(currentLanguage, 'knowledge.sourcePoolTitle')}</h2>
                <p className="auth-muted">
                  {uiText(currentLanguage, 'knowledge.officialSourcesOnly', { track: localizedTrackLabel.split('(')[0].trim() })}
                </p>
              </div>

              <div className="sources-stats-grid">
                <article className="source-stat-card">
                  <p>{currentLanguage === 'en' ? 'Total sources' : 'סה״כ מקורות'}</p>
                  <strong>{sourceStats.total}</strong>
                </article>
                <article className="source-stat-card">
                  <p>{authorityLabel('idf', currentLanguage)}</p>
                  <strong>{sourceStats.idf}</strong>
                </article>
                <article className="source-stat-card">
                  <p>{authorityLabel('btl', currentLanguage)}</p>
                  <strong>{sourceStats.btl}</strong>
                </article>
                <article className="source-stat-card">
                  <p>Gov.il</p>
                  <strong>{sourceStats.gov}</strong>
                </article>
                <article className="source-stat-card">
                  <p>{currentLanguage === 'en' ? 'Track focus' : 'מותאם מסלול'}</p>
                  <strong>{normalizedTrack === 'idf' ? authorityLabel('idf', currentLanguage) : normalizedTrack === 'btl' ? authorityLabel('btl', currentLanguage) : currentLanguage === 'en' ? 'Rehabilitation Department + National Insurance' : 'אגף השיקום + ביטוח לאומי'}</strong>
                </article>
              </div>

              <div className="source-filter-row" role="tablist" aria-label="סינון מקורות">
                {sourceFilterOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="tab"
                    aria-selected={knowledgeSourceFilter === option.value}
                    className={knowledgeSourceFilter === option.value ? 'source-filter-btn is-active' : 'source-filter-btn'}
                    onClick={() => setKnowledgeSourceFilter(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              <div className="sources-grid sources-grid-clean">
                {visibleSources.map((source, index) => {
                  const authority = inferSourceAuthority(source)
                  return (
                    <article key={stableItemKey(source, index)} className="source-item">
                      <div className="source-head">
                        <p className="source-meta">
                          {authorityLabel(authority, currentLanguage) || authority} · {currentLanguage === 'en' ? 'verified on' : 'אומת בתאריך'} {source.verifiedAt}
                        </p>
                        <span className="source-domain-chip">
                          {formatOfficialSourceDomain(source.domain || extractDomain(source.url))}
                        </span>
                      </div>
                      <h3>{formatKnowledgeSourceTitle(source.title)}</h3>
                      <p>{source.topic}</p>
                      <button type="button" className="knowledge-action-btn" onClick={() => openKnowledgeActionModal(source)}>
                        פתח מקור
                      </button>
                    </article>
                  )
                })}
                {visibleSources.length === 0 ? <p className="auth-muted">{uiText(currentLanguage, 'knowledge.noSourcesByFilter')}</p> : null}
              </div>
            </section>
          ) : null}

          {knowledgeView === 'search' ? (
            <>
              <section className="knowledge-answer-panel">
                <div className="knowledge-answer-head">
                  <h2>{uiText(currentLanguage, 'knowledge.responseTitle')}</h2>
                  {knowledgeAssistant.confidence ? (
                    <span className={`source-domain-chip is-${knowledgeConfidenceTone(knowledgeAssistant.confidence.level)}`}>
                      {uiText(currentLanguage, 'app.confidence')} {knowledgeConfidenceLabel(knowledgeAssistant.confidence.level, currentLanguage)} · {Math.round((knowledgeAssistant.confidence.score || 0) * 100)}%
                    </span>
                  ) : null}
                </div>
                {knowledgeAssistant.sourcePolicy?.strictOfficial ? (
                  <p className="knowledge-policy-note">
                    {uiText(currentLanguage, 'app.officialOnly')} ({localizedTrackLabel}):{' '}
                    {Array.isArray(knowledgeAssistant.sourcePolicy?.trustedDomains)
                      ? formatTrustedDomainsList(knowledgeAssistant.sourcePolicy.trustedDomains)
                      : uiText(currentLanguage, 'knowledge.officialSource')}
                    .
                  </p>
                ) : null}
                {knowledgeAssistant.loading ? <p className="auth-muted">{uiText(currentLanguage, 'knowledge.generating')}</p> : null}
                {knowledgeAssistant.error ? <p className="auth-error">{knowledgeAssistant.error}</p> : null}
                {knowledgeAssistant.plainAnswer || knowledgeAssistant.answer ? (
                  <>
                    <div className="knowledge-answer-summary">
                      <div>
                        <p className="knowledge-answer-kicker">{uiText(currentLanguage, 'knowledge.whatItMeans')}</p>
                        <h3>{formatKnowledgeSourceTitle(knowledgeAssistant.title || (currentLanguage === 'en' ? 'Official answer' : 'מענה רשמי'))}</h3>
                      </div>
                      <div className="knowledge-answer-meta-chips">
                        {knowledgeAssistant.routeResolution?.finalLabel ? (
                          <span className="knowledge-answer-authority">
                            מסלול: {knowledgeAssistant.routeResolution.finalLabel}
                          </span>
                        ) : null}
                        {knowledgeAssistant.authority ? (
                          <span className="knowledge-answer-authority">{knowledgeAssistant.authority}</span>
                        ) : null}
                        {(knowledgeAssistant.matchType || knowledgeAssistant.evidenceState) ? (
                          <span className={`source-domain-chip is-${knowledgeMatchStateTone(knowledgeAssistant.matchType, knowledgeAssistant.evidenceState)}`}>
                            {knowledgeMatchStateLabel(knowledgeAssistant.matchType, knowledgeAssistant.evidenceState, currentLanguage)}
                          </span>
                        ) : null}
                        {knowledgeAssistant.regulationReference ? (
                          <span className="source-domain-chip">{uiText(currentLanguage, 'app.regulation')}: {knowledgeAssistant.regulationReference}</span>
                        ) : null}
                      </div>
                    </div>

                    {knowledgeAssistant.plainAnswer ? (
                      <p className="knowledge-answer-lead">{knowledgeAssistant.plainAnswer}</p>
                    ) : null}

                    {knowledgeAssistant.routeResolution?.needsClarification ? (
                      <p className="knowledge-policy-note">
                        כדי לדייק עוד יותר, כדאי לציין אם השאלה היא על אגף השיקום או על ביטוח לאומי.
                      </p>
                    ) : null}

                    <div className="knowledge-answer-grid">
                      <article className="knowledge-answer-card">
                        <h4>{uiText(currentLanguage, 'knowledge.whatItMeans')}</h4>
                        <p>{knowledgeAssistant.whatItMeans || knowledgeAssistant.plainAnswer || (currentLanguage === 'en' ? 'This official information may be relevant to your track, documents, or committee preparation.' : 'המידע הרשמי הזה עשוי להיות רלוונטי למסלול שלך, למסמכים החסרים או להכנה לוועדה.')}</p>
                      </article>
                      <article className="knowledge-answer-card">
                        <h4>{uiText(currentLanguage, 'knowledge.whatMissing')}</h4>
                        {knowledgeAssistant.requiredDocuments.length > 0 ? (
                          <ul>
                            {knowledgeAssistant.requiredDocuments.slice(0, 4).map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        ) : (
                          <p>{currentLanguage === 'en' ? 'No single missing item was identified from the official source. Review the required conditions and documents in the source.' : 'לא זוהה חסר חד-משמעי מתוך המקור הרשמי שנמצא. כדאי לעבור על התנאים והמסמכים הנדרשים במקור.'}</p>
                        )}
                      </article>
                      <article className="knowledge-answer-card">
                        <h4>{uiText(currentLanguage, 'knowledge.whyItMatters')}</h4>
                        <p>{knowledgeAssistant.whyItMatters || knowledgeAssistant.whatItMeans || (currentLanguage === 'en' ? 'This official information may affect eligibility, medical support, or committee preparation.' : 'המידע שזוהה עשוי להשפיע על הזכאות, הביסוס הרפואי או ההכנה לוועדה.')}</p>
                      </article>
                      <article className="knowledge-answer-card">
                        <h4>{uiText(currentLanguage, 'knowledge.whatCheck')}</h4>
                        {knowledgeAssistant.eligibilityChecks.length > 0 ? (
                          <ul>
                            {knowledgeAssistant.eligibilityChecks.slice(0, 4).map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        ) : (
                          <p>{currentLanguage === 'en' ? 'Check the track, process stage, and whether the question is about a document, committee, vehicle, payment, or appeal.' : 'בדוק את המסלול, שלב התהליך והאם השאלה מתייחסת למסמך, ועדה, רכב, תגמול או ערעור.'}</p>
                        )}
                      </article>
                      <article className="knowledge-answer-card">
                        <h4>{uiText(currentLanguage, 'knowledge.whatNext')}</h4>
                        {knowledgeAssistant.nextSteps.length > 0 ? (
                          <ul>
                            {knowledgeAssistant.nextSteps.slice(0, 3).map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        ) : (
                          <p>{currentLanguage === 'en' ? 'Open the first official source and review which conditions and documents apply to your track.' : 'פתח את המקור הרשמי הראשון ובדוק אילו תנאים ומסמכים נדרשים למסלול שלך.'}</p>
                        )}
                      </article>
                    </div>

                    {knowledgeAssistant.officialSourceUrl ? (
                      <div className="knowledge-answer-primary-action">
                        <a href={knowledgeAssistant.officialSourceUrl} target="_blank" rel="noreferrer" className="analysis-source-btn">
                          {uiText(currentLanguage, 'app.openOfficialSource')}
                        </a>
                      </div>
                    ) : null}

                    {knowledgeAssistant.relatedTopics.length > 0 ? (
                      <div className="knowledge-related-topics">
                        {knowledgeAssistant.relatedTopics.slice(0, 8).map((topic) => (
                          <span key={topic} className="wizard-chip">
                            {topic}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    <details className="knowledge-raw-answer">
                      <summary>{uiText(currentLanguage, 'knowledge.fullReasoning')}</summary>
                      <p className="knowledge-answer-text">{knowledgeAssistant.answer}</p>
                    </details>
                  </>
                ) : (
                  <p className="auth-muted">{uiText(currentLanguage, 'knowledge.noQuestionYet')}</p>
                )}
                {knowledgeAssistant.sources.length > 0 ? (
                  <ul className="knowledge-answer-sources">
                    {knowledgeAssistant.sources.map((source, index) => (
                      <li key={stableItemKey(source, index)}>
                        <div className="knowledge-source-row">
                          <div>
                            <a href={source.url} target="_blank" rel="noreferrer">
                              {formatKnowledgeSourceTitle(source.title)}
                            </a>
                            <small>
                              {authorityLabel(inferSourceAuthority(source), currentLanguage) || uiText(currentLanguage, 'knowledge.officialSource')} ·{' '}
                              {formatOfficialSourceDomain(extractDomain(source.url)) ||
                                (String(source.url || '').startsWith('/api/regulations/local/') ? (currentLanguage === 'en' ? 'Local regulations' : 'תקנות מקומיות') : currentLanguage === 'en' ? 'No domain' : 'ללא דומיין')} ·{' '}
                              {mapKnowledgeSourceTypeLabel(source.sourceType || 'official', currentLanguage)}
                            </small>
                          </div>
                          <button type="button" className="knowledge-action-btn" onClick={() => openKnowledgeActionModal(source)}>
                            {uiText(currentLanguage, 'app.action')}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>

              <section className="dashboard-panel-card">
                <div className="dashboard-panel-head">
                  <h3>{currentLanguage === 'en' ? 'Results from your case and the system' : 'תוצאות מתוך התיק והמערכת'}</h3>
                </div>
                <div className="cp-list">
                  {Object.entries(caseSearchGroups).map(([groupTitle, items]) => (
                    <div key={groupTitle} className="cp-list-item">
                      <div className="cp-list-main">
                        <strong>{groupTitle}</strong>
                        <p>
                          {Array.isArray(items) && items.length > 0
                            ? items.map((item) => item.title).slice(0, 4).join(' · ')
                            : 'אין תוצאות בקבוצה זו'}
                        </p>
                      </div>
                    </div>
                  ))}
                  {Object.keys(caseSearchGroups).length === 0 ? (
                    <p className="auth-muted">{uiText(currentLanguage, 'knowledge.noCaseResults')}</p>
                  ) : null}
                </div>
              </section>

              <div className="knowledge-cats">
                {['תהליך ועדה', 'ערעור', 'החמרת מצב', 'זכויות', 'תקנות'].map((cat) => (
                  <span key={cat} className="wizard-chip">
                    {cat}
                  </span>
                ))}
              </div>

              <div className="knowledge-quick-grid">
                <article className="auth-slide-card">
                  <h2>קישורים רשמיים</h2>
                  <ul>
                    {linkItems.map((link, index) => (
                      <li key={stableItemKey(link, index)}>
                        <a href={link.url} target="_blank" rel="noreferrer">
                          {link.title}
                        </a>
                      </li>
                    ))}
                    {linkItems.length === 0 ? <li className="auth-muted">{currentLanguage === 'en' ? 'No links available right now.' : 'אין קישורים כרגע.'}</li> : null}
                  </ul>
                </article>
                <article className="auth-slide-card">
                  <h2>מוקדי קשר</h2>
                  <ul>
                    {contactItems.map((contact, index) => (
                      <li key={stableItemKey(contact, index)}>{contact.title} · {contact.phone}</li>
                    ))}
                    {contactItems.length === 0 ? <li className="auth-muted">{currentLanguage === 'en' ? 'No contact points right now.' : 'אין מוקדים כרגע.'}</li> : null}
                  </ul>
                </article>
                <article className="auth-slide-card">
                  <h2>עמותות וגורמי סיוע</h2>
                  <ul>
                    {organizationItems.map((item, index) => (
                      <li key={stableItemKey(item, index)}>
                        {item.title}
                        {item.website ? (
                          <>
                            {' '}
                            ·{' '}
                            <a href={item.website} target="_blank" rel="noreferrer">
                              אתר
                            </a>
                          </>
                        ) : null}
                      </li>
                    ))}
                    {organizationItems.length === 0 ? <li className="auth-muted">{currentLanguage === 'en' ? 'No support organizations for the selected track.' : 'אין גורמי סיוע למסלול הנבחר.'}</li> : null}
                  </ul>
                </article>
              </div>

              <div className="cp-list">
                {knowledge.loading ? <p className="auth-muted">{uiText(currentLanguage, 'app.loading')}</p> : null}
                {visibleKnowledgeResults.map((result, index) => (
                  <div key={stableItemKey(result, index)} className="cp-list-item">
                    <div className="cp-list-main">
                      <strong>{formatKnowledgeSourceTitle(result.title || result.section || 'סעיף')}</strong>
                      <p>{result.snippet || result.text || ''}</p>
                    </div>
                    <button type="button" className="knowledge-action-btn" onClick={() => openKnowledgeActionModal(result)}>
                      {uiText(currentLanguage, 'app.action')}
                    </button>
                  </div>
                ))}
                {!knowledge.loading && visibleKnowledgeResults.length === 0 ? (
                  <p className="auth-muted">{uiText(currentLanguage, 'knowledge.noSearchResults')}</p>
                ) : null}
              </div>
            </>
          ) : null}

          {knowledgeView === 'updates' ? (
            <section className="rights-updates-panel">
              <div className="rights-updates-head">
                <h2>{uiText(currentLanguage, 'knowledge.sourceUpdatesTitle')}</h2>
                <p className="auth-muted">{uiText(currentLanguage, 'knowledge.sourceUpdatesSubtitle')}</p>
              </div>

              <div className="rights-updates-grid">
                <article className="rights-update-card">
                  <h3>מאמרי ידע רשמיים</h3>
                  <ul>
                    {knowledgeArticles.map((article, index) => (
                      <li key={stableItemKey(article, index)}>
                        <strong>{article.title}</strong>
                        <p>{article.summary || article.category || ''}</p>
                      </li>
                    ))}
                    {knowledgeArticles.length === 0 ? <li className="auth-muted">{currentLanguage === 'en' ? 'No official articles available right now.' : 'אין מאמרים זמינים כרגע.'}</li> : null}
                  </ul>
                </article>

                <article className="rights-update-card">
                  <h3>שאלות נפוצות</h3>
                  <ul>
                    {faqItems.map((item, index) => (
                      <li key={stableItemKey(item, index)}>
                        <strong>{item.question}</strong>
                        <p>{item.answer}</p>
                      </li>
                    ))}
                    {faqItems.length === 0 ? <li className="auth-muted">{currentLanguage === 'en' ? 'No FAQ available right now.' : 'אין FAQ זמין כרגע.'}</li> : null}
                  </ul>
                </article>

                <article className="rights-update-card">
                  <h3>עדכונים אחרונים ממקורות רשמיים</h3>
                  <ul>
                    {latestSourceUpdates.map((item, index) => (
                      <li key={stableItemKey(item, index)}>
                        <a href={item.url} target="_blank" rel="noreferrer">
                          {item.title}
                        </a>
                        <p>
                          {authorityLabel(inferSourceAuthority(item), currentLanguage) || uiText(currentLanguage, 'knowledge.officialSource')} · {currentLanguage === 'en' ? 'updated' : 'עודכן'} {item.verifiedAt || '-'}
                        </p>
                      </li>
                    ))}
                    {latestSourceUpdates.length === 0 ? <li className="auth-muted">{currentLanguage === 'en' ? 'No updates to display right now.' : 'אין עדכונים להצגה כרגע.'}</li> : null}
                  </ul>
                </article>
              </div>
            </section>
          ) : null}

          {knowledgeActionModal ? (
            <div className="part-modal-backdrop" role="presentation" onClick={() => setKnowledgeActionModal(null)}>
              <section className="part-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
                <p className="modal-chip">{uiText(currentLanguage, 'knowledge.sourceActionTitle')}</p>
                <h2>{formatKnowledgeSourceTitle(knowledgeActionModal.title)}</h2>
                <div className="modal-section">
                  <h3>{uiText(currentLanguage, 'knowledge.sourceSection')}</h3>
                  <p className="modal-text">
                    {(() => {
                      const normalizedAuthorityLabel = authorityLabel(knowledgeActionModal.authority, currentLanguage)
                      return normalizedAuthorityLabel === authorityLabel('other', currentLanguage)
                        ? knowledgeActionModal.authority
                        : normalizedAuthorityLabel
                    })()}
                    {knowledgeActionModal.topic ? ` · ${knowledgeActionModal.topic}` : ''}
                  </p>
                </div>
                <div className="modal-grid">
                  {knowledgeActionModal.url ? (
                    <a href={knowledgeActionModal.url} target="_blank" rel="noreferrer" className="analysis-source-btn">
                      {uiText(currentLanguage, 'knowledge.openSourceAction')}
                    </a>
                  ) : null}
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      const contextualQuery = knowledgeActionModal.contextQuery
                      setKnowledgeActionModal(null)
                      void openSourceContext(contextualQuery)
                    }}
                  >
                    {uiText(currentLanguage, 'knowledge.openInContext')}
                  </button>
                  <button type="button" className="secondary" onClick={() => setKnowledgeActionModal(null)}>
                    {uiText(currentLanguage, 'app.close')}
                  </button>
                </div>
              </section>
            </div>
          ) : null}
        </section>
      </main>
    )
  }

  function renderTermsPage() {
    return (
      <main className="app-shell premium-page-shell">
        <section className="auth-screen-card analysis-page terms-page">
          <div className="auth-screen-top">
            <div>
              <p className="auth-screen-chip">משפטי · {APP_NAME}</p>
              <h1>תנאי שימוש</h1>
              <p className="auth-screen-subtitle">
                תנאים אלה מגדירים את כללי השימוש במערכת, אחריות הצדדים, זכויות יוצרים ומגבלות השירות.
              </p>
            </div>
            <div className="policy-track-pill">
              עודכן לאחרונה: <strong>{TERMS_EFFECTIVE_DATE}</strong>
            </div>
          </div>

          <div className="terms-meta-grid">
            <div className="policy-meta-item">
              <span>שם המוצר</span>
              <strong>{APP_NAME}</strong>
            </div>
            <div className="policy-meta-item">
              <span>תוקף תנאים</span>
              <strong>{TERMS_EFFECTIVE_DATE}</strong>
            </div>
            <div className="policy-meta-item">
              <span>בעלות</span>
              <strong>© {new Date().getFullYear()} {APP_COPYRIGHT_OWNER}</strong>
            </div>
          </div>

          <div className="terms-grid">
            {TERMS_SECTIONS.map((section) => (
              <article key={section.id} className="policy-card terms-card">
                <h2>{section.title}</h2>
                <ul>
                  {section.bullets.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <section className="policy-actions">
            <button type="button" className="secondary" onClick={() => setActivePage('policy')}>
              מדיניות פרטיות ואבטחה
            </button>
            <button type="button" className="secondary" onClick={() => setActivePage('settings')}>
              הגדרות מערכת
            </button>
            <button type="button" className="secondary" onClick={() => setActivePage('committeePrep')}>
              חזור להכנה לוועדה
            </button>
          </section>
        </section>
      </main>
    )
  }

  function renderPolicyPage() {
    return (
      <main className="app-shell premium-page-shell">
        <section className="auth-screen-card analysis-page policy-page">
          <div className="auth-screen-top">
            <div>
              <p className="auth-screen-chip">מרכז אמון · {APP_NAME}</p>
              <h1>מדיניות, פרטיות ושקיפות</h1>
              <p className="auth-screen-subtitle">
                עמוד המדיניות של {APP_NAME} נכתב במבנה הנהוג במוצרי SaaS מובילים: שקוף, פרקטי, ומבוסס אחריות מוצרית.
              </p>
            </div>
            <div className="policy-track-pill">
              מסלול פעיל: <strong>{claimTrackLabel(activeClaimTrack)}</strong>
            </div>
          </div>

          <div className="policy-meta-grid">
            <div className="policy-meta-item">
              <span>שם המוצר</span>
              <strong>{APP_NAME}</strong>
            </div>
            <div className="policy-meta-item">
              <span>תוקף מדיניות</span>
              <strong>{POLICY_EFFECTIVE_DATE}</strong>
            </div>
            <div className="policy-meta-item">
              <span>בעלות וזכויות יוצרים</span>
              <strong>© {new Date().getFullYear()} {APP_COPYRIGHT_OWNER}</strong>
            </div>
          </div>

          <div className="policy-grid">
            {POLICY_PILLARS.map((pillar) => (
              <article key={pillar.title} className="policy-card">
                <h2>{pillar.title}</h2>
                <ul>
                  {pillar.bullets.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <article className="policy-card policy-legal-card">
            <h2>שימוש הוגן, זכויות ותנאים</h2>
            <ul>
              <li>כל זכויות הקניין הרוחני במוצר, בעיצוב ובתוכן שמורות ל-{APP_COPYRIGHT_OWNER}.</li>
              <li>השימוש במערכת מיועד לתמיכת תהליך תביעה בלבד ואינו מחליף ייעוץ רפואי/משפטי.</li>
              <li>מותר שימוש אישי במערכת; שכפול מסחרי או הפצה ללא אישור אסורים.</li>
              <li>המוצר עשוי להציע המלצות AI; ההחלטות המחייבות מתקבלות רק מול הגורמים הרשמיים.</li>
            </ul>
          </article>

          <section className="policy-actions">
            <button type="button" className="secondary" onClick={() => setActivePage('terms')}>
              פתח תנאי שימוש מלאים
            </button>
            <button type="button" className="secondary" onClick={() => setActivePage('settings')}>
              פתח הגדרות מערכת
            </button>
            <button type="button" className="secondary" onClick={() => setActivePage('knowledge')}>
              פתח מרכז ידע ומקורות
            </button>
            <button type="button" className="secondary" onClick={() => setActivePage('simulation')}>
              עבור לסימולציית ועדה
            </button>
            <button type="button" className="secondary" onClick={exportCommitteePackage}>
              ייצוא נתוני תיק (Text)
            </button>
          </section>

          <p className="auth-muted">
            מדיניות זו היא מסגרת מוצרית-תפעולית. לעדכונים משפטיים מחייבים יש להסתמך על פרסומי הרשויות הרשמיות.
          </p>
        </section>
      </main>
    )
  }

  function renderAboutPage() {
    return (
      <main className="app-shell premium-page-shell">
        <section className="auth-screen-card analysis-page about-page">
          <div className="auth-screen-top">
            <div>
              <p className="auth-screen-chip">{APP_NAME} · מי אנחנו</p>
              <h1>מי אנחנו</h1>
              <p className="auth-screen-subtitle">
                פלטפורמה שנבנתה מהשטח, עבור מי שנדרשים להתמודד עם ועדות רפואיות, חוסר ודאות ועלויות ייצוג גבוהות.
              </p>
            </div>
            <div className="policy-track-pill">
              מסלול פעיל: <strong>{claimTrackLabel(activeClaimTrack)}</strong>
            </div>
          </div>

          <section className="about-hero-grid">
            <article className="about-story-card">
              <p className="about-kicker">Founder Story</p>
              <h2>מאחורי המוצר</h2>
              <p>
                אני איילון וייס, שנה ב׳ בלימודי משפטים באוניברסיטת רייכמן. אחרי פציעה קשה בעזה, פגשתי מקרוב את
                חוסר הוודאות ואת העלויות הגבוהות של ליווי משפטי בתהליך.
              </p>
              <p>
                מתוך זה הקמתי את {APP_NAME}: מערכת שעוזרת לנהל תיק רפואי-משפטי בצורה פרקטית, מדויקת ומוכנה לוועדה.
                השתמשתי בה בעצמי, ניגשתי לוועדה לבד, ובמקביל ליוויתי עוד 10 חברים בתהליך דומה.
              </p>
              <blockquote className="about-quote">
                המטרה: לתת לכל נפגע/ת שליטה, בהירות ומסלול עבודה ברור עד רגע הוועדה.
              </blockquote>
              <div className="about-actions">
                <button type="button" className="secondary" onClick={() => setActivePage('committeePrep')}>
                  מעבר למוכנות לוועדה
                </button>
                <button type="button" className="secondary" onClick={() => setActivePage('simulation')}>
                  פתיחת סימולציית AI
                </button>
              </div>
            </article>

            <div className="about-metrics-grid">
              {ABOUT_METRICS.map((item) => (
                <article key={item.label} className="about-metric-card">
                  <strong>{item.value}</strong>
                  <p>{item.label}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="about-values-grid">
            {ABOUT_VALUE_PILLARS.map((item) => (
              <article key={item.title} className="about-value-card">
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </section>

          <section className="about-track-grid">
            <article className="about-track-card">
              <h3>מסלול 1 · אגף השיקום</h3>
              <p>
                הכנה ממוקדת לאגף השיקום, עם סדר פעולות ברור בין מסמכים רפואיים, תיעוד תפקודי וסימולציית ועדה.
              </p>
            </article>
            <article className="about-track-card">
              <h3>מסלול 2 · ביטוח לאומי</h3>
              <p>
                צ׳ק-ליסט, מסמכים ושפה מותאמת לדרישות ביטוח לאומי, כולל הדגשת פערים שכדאי לסגור לפני ועדה.
              </p>
            </article>
          </section>
        </section>
      </main>
    )
  }

  function renderSettingsPage() {
    return (
      <main className="app-shell premium-page-shell">
        <section className="auth-screen-card analysis-page settings-page">
          <div className="auth-screen-top">
            <div>
              <p className="auth-screen-chip">{uiText(currentLanguage, 'settings.chip')}</p>
              <h1>{uiText(currentLanguage, 'settings.title')}</h1>
              <p className="auth-screen-subtitle">{uiText(currentLanguage, 'settings.subtitle')}</p>
            </div>
            <BrandMark compact />
          </div>

          <div className="settings-grid">
            <article className="settings-card">
              <h2>{uiText(currentLanguage, 'settings.productIdentity')}</h2>
              <div className="settings-brand-block">
                <BrandMark />
                <p>{currentLanguage === 'en' ? 'Premium platform for medical-legal case management' : APP_TAGLINE}</p>
                <p className="auth-muted">© {new Date().getFullYear()} {APP_COPYRIGHT_OWNER}. {uiText(currentLanguage, 'app.copyright')}</p>
              </div>
            </article>

            <article className="settings-card">
              <h2>{uiText(currentLanguage, 'settings.general')}</h2>
              <label>
                {uiText(currentLanguage, 'settings.interfaceLanguage')}
                <select
                  value={userSettings.language}
                  onChange={(e) => updateUserSetting('language', e.target.value)}
                >
                  <option value="he">עברית</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label className="settings-toggle">
                <input
                  type="checkbox"
                  checked={Boolean(userSettings.autoAnalyzeAfterUpload)}
                  onChange={(e) => updateUserSetting('autoAnalyzeAfterUpload', e.target.checked)}
                />
                <span>{uiText(currentLanguage, 'settings.autoAnalyze')}</span>
              </label>
            </article>

            <article className="settings-card">
              <h2>{uiText(currentLanguage, 'settings.notifications')}</h2>
              <label className="settings-toggle">
                <input
                  type="checkbox"
                  checked={Boolean(userSettings.remindersEnabled)}
                  onChange={(e) => updateUserSetting('remindersEnabled', e.target.checked)}
                />
                <span>{uiText(currentLanguage, 'settings.reminders')}</span>
              </label>
              <label className="settings-toggle">
                <input
                  type="checkbox"
                  checked={Boolean(userSettings.emailUpdatesEnabled)}
                  onChange={(e) => updateUserSetting('emailUpdatesEnabled', e.target.checked)}
                />
                <span>{uiText(currentLanguage, 'settings.emailUpdates')}</span>
              </label>
            </article>

            <article className="settings-card">
              <h2>{uiText(currentLanguage, 'settings.accessibility')}</h2>
              <label className="settings-toggle">
                <input
                  type="checkbox"
                  checked={Boolean(userSettings.reducedMotion)}
                  onChange={(e) => updateUserSetting('reducedMotion', e.target.checked)}
                />
                <span>{uiText(currentLanguage, 'settings.reduceMotion')}</span>
              </label>
              <label className="settings-toggle">
                <input
                  type="checkbox"
                  checked={Boolean(userSettings.highContrast)}
                  onChange={(e) => updateUserSetting('highContrast', e.target.checked)}
                />
                <span>{uiText(currentLanguage, 'settings.highContrast')}</span>
              </label>
            </article>
          </div>

          <section className="policy-actions">
            <button type="button" className="secondary" onClick={exportCommitteePackage}>
              ייצוא נתוני תיק (Text)
            </button>
            <button type="button" className="secondary" onClick={() => setActivePage('policy')}>
              פתח מדיניות ותנאים
            </button>
            <button type="button" className="secondary" onClick={signOut}>
              התנתקות מאובטחת
            </button>
          </section>
        </section>
      </main>
    )
  }

  function renderPremiumDashboard() {
    const dashboard = dashboardState.data || {}
    const caseState = dashboard?.caseState || processState.caseState || {}
    const nextAction = dashboard?.nextAction || null
    const criticalGaps = Array.isArray(dashboard?.criticalGaps) ? dashboard.criticalGaps : processState.gaps.slice(0, 3)
    const openTasks = Array.isArray(dashboard?.openTasks)
      ? dashboard.openTasks.filter((task) => isTaskRuleBacked(task) && isTaskActionable(task)).slice(0, 4)
      : processState.tasks.filter((task) => isTaskActionable(task)).slice(0, 4)
    const recentChanges = Array.isArray(dashboard?.recentChanges) && dashboard.recentChanges.length > 0
      ? dashboard.recentChanges.slice(0, 8)
      : processState.recentChanges.slice(0, 8)
    const trustBar = dashboard?.trustBar || {}
    const officialSync = trustBar?.officialSync || dashboard?.officialSync || null
    const criticalTasksCount = toArray(processState.tasks).filter(
      (task) => isTaskActionable(task) && ['critical', 'high'].includes(String(task?.priority || '').trim().toLowerCase()),
    ).length
    const criticalDocumentGapsCount = criticalGaps.filter((gap) =>
      /מסמך|תיעוד|בדיקה|חוות דעת|סיכום/.test(String(`${gap?.title || ''} ${gap?.summary || ''} ${gap?.suggestedAction || ''}`)),
    ).length
    const unresolvedCriticalItemsCount = Math.max(
      Number(caseState.criticalGapsCount || 0),
      criticalGaps.length,
      criticalDocumentGapsCount,
    )
    const caseRiskLevel =
      criticalTasksCount >= 2 || unresolvedCriticalItemsCount >= 3
        ? 'גבוה'
        : criticalTasksCount > 0 || unresolvedCriticalItemsCount > 0
          ? 'בינוני'
          : 'נמוך'
    const caseRiskTone =
      caseRiskLevel === 'גבוה' ? 'high' : caseRiskLevel === 'בינוני' ? 'medium' : 'low'
    const recentDocuments = [...bodyMapDocs]
      .sort((a, b) => String(b.documentDate || b.updatedAt || b.uploadedAt || '').localeCompare(String(a.documentDate || a.updatedAt || a.uploadedAt || '')))
      .slice(0, 4)

    function handleDashboardPrimaryAction() {
      const route = nextAction?.route || 'documents'
      setActivePage(route)
      if (route === 'documents') {
        openDocumentUploadModal()
      }
    }

    function isSupportingDocumentGap(gap) {
      return /מסמך|תיעוד|בדיקה|חוות דעת|סיכום|תומך/.test(
        String(`${gap?.title || ''} ${gap?.whyItMatters || ''} ${gap?.suggestedAction || ''}`),
      )
    }

    return (
      <main className="app-shell premium-page-shell">
        <section className="dashboard-home-page dashboard-home-refined">
          <div className="page-head-row">
            <div>
              <h1>מצב התיק שלך</h1>
              <p>כל המסמכים, המשימות, התיעוד הרפואי וההכנה לוועדה מרוכזים כאן כדי שתדע מה חזק, מה חסר, ומה הצעד הבא.</p>
            </div>
            <div className="page-head-actions">
              <button type="button" className="auth-primary-cta" onClick={handleDashboardPrimaryAction}>
                {nextAction?.ctaLabel || 'המשך לשלב הבא'}
              </button>
            </div>
          </div>

          <section className="dashboard-compact-stats" aria-label="סיכום מצב התיק">
            <article className="dashboard-state-metric">
              <span>מסמכים שהועלו</span>
              <strong>{caseState.totalDocuments || processState.docCount || 0}</strong>
              <small>{caseState.analyzedDocuments || 0} נותחו לאחרונה</small>
            </article>
            <article className="dashboard-state-metric">
              <span>מסמכים לחיזוק</span>
              <strong>{criticalDocumentGapsCount}</strong>
              <small>{criticalDocumentGapsCount > 0 ? 'דורשים מסמך משלים או ניסוח רפואי חזק יותר' : 'אין כרגע מסמכים חלשים קריטיים'}</small>
            </article>
            <article className="dashboard-state-metric">
              <span>משימות פתוחות</span>
              <strong>{openTasks.length}</strong>
              <small>{criticalTasksCount > 0 ? `${criticalTasksCount} בעדיפות גבוהה` : 'אין כרגע משימות דחופות'}</small>
            </article>
            <article className="dashboard-state-metric">
              <span>התאמות לתקנות</span>
              <strong>{caseState.strongMatchesCount || 0}</strong>
              <small>{caseState.weakMatchesCount || 0} התאמות עדיין דורשות חיזוק</small>
            </article>
          </section>

          <section className="dashboard-section-card dashboard-next-action dashboard-next-action-compact" aria-label="הצעד הבא המומלץ">
            <div className="dashboard-next-action-copy">
              <span className="dashboard-inline-kicker">הצעד הבא המומלץ</span>
              <strong className="dashboard-next-action-title">{nextAction?.title || 'פתח את התיק'}</strong>
              <p>{nextAction?.why || mainBlockerLabel}</p>
              <small>{nextAction?.description || 'השלם עכשיו את הפריט בעל ההשפעה הגבוהה ביותר על חוזק התיק.'}</small>
            </div>
            <div className="dashboard-next-action-aside">
              <span className={`dashboard-risk-pill is-${caseRiskTone}`}>סיכון: {caseRiskLevel}</span>
              <button type="button" className="auth-primary-cta" onClick={handleDashboardPrimaryAction}>
                {nextAction?.ctaLabel || 'המשך'}
              </button>
            </div>
          </section>

          <section className="dashboard-lower-grid dashboard-primary-grid">
            <article className="dashboard-section-card" aria-label="פערים קריטיים">
              <div className="dashboard-section-head">
                <h3>מה דורש תשומת לב עכשיו</h3>
              </div>
              <ul className="dashboard-list">
                {criticalGaps.slice(0, 3).map((gap) => (
                  <li key={gap.id} className={isSupportingDocumentGap(gap) ? 'dashboard-gap-alert is-warning' : ''}>
                    <strong>{gap.title}</strong>
                    <span>{gap.whyItMatters}</span>
                    <small>{gap.suggestedAction}</small>
                  </li>
                ))}
                {criticalGaps.length === 0 ? <li>אין פערים קריטיים כרגע.</li> : null}
              </ul>
            </article>

            <article className="dashboard-section-card">
              <div className="dashboard-section-head">
                <h3>משימות לטיפול מיידי</h3>
              </div>
              <ul className="dashboard-list">
                {openTasks.slice(0, 3).map((task) => (
                  <li key={task.id}>
                    <strong>{task.title}</strong>
                    <span>{taskReasonText(task)}</span>
                    <small>{taskActionText(task)} · {taskPriorityLabel(task)}</small>
                  </li>
                ))}
                {openTasks.length === 0 ? <li>אין משימות פתוחות כרגע.</li> : null}
              </ul>
            </article>
          </section>

          <section className="dashboard-lower-grid dashboard-secondary-grid">
            <article className="dashboard-section-card">
              <div className="dashboard-section-head">
                <h3>מה השתנה לאחרונה</h3>
              </div>
              <ul className="dashboard-list">
                {recentChanges.slice(0, 5).map((item) => (
                  <li key={item.id}>
                    <strong>{item.title || item.type || 'עדכון מערכת'}</strong>
                    <span>{item.description || item.summary || 'המערכת עדכנה את מצב התיק.'}</span>
                    <small>{formatDateDisplay(item.createdAt || item.at, '-')}</small>
                  </li>
                ))}
                {recentChanges.length === 0 ? <li>עדיין אין פעילות להצגה.</li> : null}
              </ul>
            </article>

            <article className="dashboard-section-card">
              <div className="dashboard-section-head">
                <h3>מסמכים אחרונים</h3>
              </div>
              <ul className="dashboard-list dashboard-documents-preview-list">
                {recentDocuments.map((doc) => (
                  <li key={doc.id}>
                    <strong>{normalizeDocumentTitle(doc.title || doc.fileName)}</strong>
                    <span>{doc.type || doc.category || 'מסמך רפואי'} · {formatDateDisplay(doc.documentDate || doc.uploadedAt || doc.createdAt, '-')}</span>
                    <small>עוצמת ראיה: {documentEvidenceStrengthLabel(doc.evidenceStrength)} · תקנות: {doc.linkedRegulations?.length || 0}</small>
                  </li>
                ))}
                {recentDocuments.length === 0 ? <li>עדיין אין מסמכים להצגה.</li> : null}
              </ul>
            </article>
          </section>

          {officialSync ? (
            <p className="dashboard-inline-note dashboard-footnote">
              {officialSync.publicSourcesLabel || 'מקורות ציבוריים רשמיים'} · {officialSync.freshnessLabel || `עודכן לאחרונה: ${formatDateDisplay(officialSync.generatedAt, 'לא זמין')}`} · {officialSync.privatePersonalDataSyncLabel || 'ללא חיבור לחשבון האישי'}
            </p>
          ) : null}

          {dashboardState.loading ? <p className="auth-muted">טוען נתוני דשבורד...</p> : null}
          {dashboardState.error ? <p className="auth-error">{dashboardState.error}</p> : null}
        </section>
      </main>
    )
  }

  function renderTasksPage() {
    const allTasks = Array.isArray(processState.tasks) ? processState.tasks.filter((task) => isTaskRuleBacked(task)) : []
    const originOptions = Array.from(
      new Set(
        allTasks
          .map((task) => String(task.sourceCategory || task.sourceType || task.taskType || '').trim())
          .filter(Boolean),
      ),
    ).map((value) => ({
      value,
      label: taskCategoryLabel(value),
    }))
    const priorityWeight = { critical: 0, high: 1, medium: 2, low: 3 }

    function taskOriginLabel(task) {
      const sourceType = String(task?.sourceType || task?.sourceCategory || '').trim().toLowerCase()
      if (sourceType === 'uploaded_document') return 'מסמך רפואי'
      if (sourceType === 'body_map_entry') return 'מפת גוף'
      if (sourceType === 'regulation_match') return 'התאמה לתקנות'
      return 'AI'
    }

    function taskDisplayPriority(task) {
      const raw = String(task?.priority || '').trim().toLowerCase()
      if (
        raw === 'high' &&
        (String(task?.sourceType || '').trim().toLowerCase() === 'missing_evidence_rule' ||
          /קריטי|חסר|מסמך תומך/.test(String(task?.title || '')))
      ) {
        return 'critical'
      }
      if (raw === 'high' || raw === 'critical') return 'high'
      if (raw === 'low') return 'low'
      return 'medium'
    }

    function taskDisplayPriorityLabel(task) {
      const priority = taskDisplayPriority(task)
      if (priority === 'critical') return 'קריטי'
      if (priority === 'high') return 'גבוה'
      if (priority === 'low') return 'נמוך'
      return 'בינוני'
    }

    function taskDisplayStatusKey(task) {
      const normalized = String(getTaskStatusKey(task)).trim().toLowerCase()
      if (normalized === 'waiting_for_data') return 'waiting_for_document'
      return normalized || 'open'
    }

    function taskDisplayStatusLabel(task) {
      const status = taskDisplayStatusKey(task)
      if (status === 'completed' || status === 'not_relevant') return 'הושלמה'
      if (status === 'in_progress') return 'בתהליך'
      if (status === 'waiting_for_document') return 'ממתינה למסמך'
      return 'פתוחה'
    }

    function taskDeadlineLabel(task) {
      if (task?.dueDate) return formatDateDisplay(task.dueDate, '-')
      if (String(task?.sourceType || '').trim().toLowerCase() === 'case_stage_rule') return 'לפני הוועדה'
      if (taskDisplayPriority(task) === 'critical') return 'תוך 7 ימים'
      if (taskDisplayPriority(task) === 'high') return 'בתוך השבוע הקרוב'
      return ''
    }

    function isAiGeneratedTask(task) {
      return Boolean(String(task?.createdByRuleId || '').trim())
    }

    const filteredTasks = allTasks
      .filter((task) => {
        const status = taskDisplayStatusKey(task)
        const origin = String(task.sourceCategory || task.sourceType || task.taskType || '').trim()
        if (tasksStatusFilter === 'open' && status !== 'open' && status !== 'waiting_for_document') return false
        if (tasksStatusFilter === 'in_progress' && status !== 'in_progress') return false
        if (tasksStatusFilter === 'done' && status !== 'completed' && status !== 'not_relevant') return false
        if (tasksPriorityFilter !== 'all' && taskDisplayPriority(task) !== tasksPriorityFilter) return false
        if (tasksCategoryFilter !== 'all' && origin !== tasksCategoryFilter) return false
        return true
      })
      .sort((a, b) => {
        const byPriority = (priorityWeight[taskDisplayPriority(a)] ?? 9) - (priorityWeight[taskDisplayPriority(b)] ?? 9)
        if (byPriority !== 0) return byPriority
        return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
      })

    const groupedTasks = {
      open: filteredTasks.filter((task) => {
        const status = taskDisplayStatusKey(task)
        return status === 'open' || status === 'waiting_for_document'
      }),
      inProgress: filteredTasks.filter((task) => taskDisplayStatusKey(task) === 'in_progress'),
      completed: filteredTasks.filter((task) => {
        const status = taskDisplayStatusKey(task)
        return status === 'completed' || status === 'not_relevant'
      }),
    }
    const openTasksCount = groupedTasks.open.length + groupedTasks.inProgress.length
    const criticalTasksCount = filteredTasks.filter((task) => taskDisplayPriority(task) === 'critical').length
    const waitingForDocumentCount = filteredTasks.filter((task) => taskDisplayStatusKey(task) === 'waiting_for_document').length
    const nextTask = groupedTasks.open[0] || groupedTasks.inProgress[0] || groupedTasks.completed[0] || null

    function openTaskSource(task) {
      if (task?.relatedDocumentId) {
        const linkedDoc = bodyMapDocs.find((doc) => doc.id === task.relatedDocumentId)
        if (linkedDoc) {
          setDocumentsPreview(linkedDoc)
          setActivePage('documents')
          return
        }
      }
      if (task?.relatedBodyMapEntryId) {
        const linkedEntry = bodyJournal.find((entry) => entry.id === task.relatedBodyMapEntryId)
        if (linkedEntry?.bodyPart) setSelectedPart(linkedEntry.bodyPart)
      }
      const route = task?.relatedRegulationId ? 'rights' : taskPrimaryRoute(task)
      setActivePage(route)
    }

    function viewTaskDocument(task) {
      if (task?.relatedDocumentId) {
        const linkedDoc = bodyMapDocs.find((doc) => doc.id === task.relatedDocumentId)
        if (linkedDoc) {
          setDocumentsPreview(linkedDoc)
          setActivePage('documents')
          return
        }
      }
      setTasksActionFeedback('לא מחובר כרגע למסמך ספציפי. פתח את מסך המסמכים כדי לאתר ראיה מתאימה.')
      setActivePage('documents')
    }

    function uploadTaskDocument(task) {
      setDocumentUploadForm((prev) => ({
        ...prev,
        title: prev.title || task.title || '',
        category: prev.category || taskOriginLabel(task),
      }))
      setActivePage('documents')
      openDocumentUploadModal()
    }

    function primaryTaskAction(task) {
      const status = taskDisplayStatusKey(task)
      if (status === 'waiting_for_document') {
        return {
          label: 'העלה מסמך',
          onClick: () => uploadTaskDocument(task),
        }
      }
      if (status === 'completed' || status === 'not_relevant') {
        return {
          label: 'פתח מקור',
          onClick: () => openTaskSource(task),
        }
      }
      return {
        label: 'המשך טיפול',
        onClick: () => openTaskSource(task),
      }
    }

    function handleTasksNextAction() {
      if (nextTask) {
        primaryTaskAction(nextTask).onClick()
        return
      }
      setActivePage('doctorPrep')
    }

    function renderTaskSection(title, helperText, tasks, key) {
      if (tasks.length === 0) return null
      return (
        <section key={key} className="tasks-section-group">
          <div className="tasks-section-head">
            <h2>{title}</h2>
            <p>{helperText}</p>
          </div>
          <div className="tasks-cards-grid">
            {tasks.map((task) => (
              <article key={task.id} className={`task-action-card is-${taskDisplayPriority(task)}`}>
                <div className="task-action-head">
                  <div className="task-action-head-copy">
                    <div className="task-title-row">
                      <strong>{task.title || 'משימה'}</strong>
                    </div>
                    <small>{task.shortDescription || taskActionText(task)}</small>
                  </div>
                  <div className="task-action-badges">
                    <span className={`task-priority-badge is-${taskDisplayPriority(task)}`}>{taskDisplayPriorityLabel(task)}</span>
                    <span className={`status-badge is-${taskDisplayStatusKey(task)}`}>{taskDisplayStatusLabel(task)}</span>
                  </div>
                </div>

                <div className="task-action-meta">
                  <small><strong>מקור:</strong> {taskOriginLabel(task)}</small>
                  <small><strong>למה זה חשוב:</strong> {taskReasonText(task)}</small>
                  <small><strong>יעד:</strong> {taskDeadlineLabel(task) || 'לא נקבע יעד'}</small>
                </div>

                <div className="analysis-card-actions">
                  <button type="button" className="auth-primary-cta task-primary-cta" onClick={primaryTaskAction(task).onClick}>
                    {primaryTaskAction(task).label}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )
    }

    return (
      <main className="app-shell premium-page-shell">
        <section className="dashboard-home-page tasks-refactor-page tasks-intelligence-page">
          <section className="guided-primary-summary" aria-label="מצב משימות">
            <div className="guided-primary-summary-copy">
              <span className="guided-primary-summary-kicker">משימות</span>
              <h1>משימות: מה חסר עכשיו כדי להתקדם נכון</h1>
              <p>
                {openTasksCount > 0
                  ? `יש לך ${openTasksCount} משימות פעילות${criticalTasksCount > 0 ? `, מתוכן ${criticalTasksCount} קריטיות` : ''}${waitingForDocumentCount > 0 ? ` ו־${waitingForDocumentCount} ממתינות למסמך` : ''}.`
                  : 'אין כרגע משימות פתוחות, והשלב הבא הוא להמשיך להכנה לרופא או לוועדה.'}
              </p>
            </div>
            <div className="guided-primary-summary-meta">
              <article className="guided-primary-stat">
                <strong>{openTasksCount}</strong>
                <span>משימות פעילות</span>
              </article>
              <article className="guided-primary-stat">
                <strong>{criticalTasksCount}</strong>
                <span>קריטיות</span>
              </article>
              <article className="guided-primary-stat">
                <strong>{waitingForDocumentCount}</strong>
                <span>ממתינות למסמך</span>
              </article>
              <button type="button" className="auth-primary-cta guided-primary-cta" onClick={handleTasksNextAction}>
                {nextTask ? 'המשך למשימה הבאה' : 'המשך להכנה לרופא'}
              </button>
            </div>
          </section>

          <section className="tasks-filter-bar">
            <label>
              עדיפות
              <select value={tasksPriorityFilter} onChange={(event) => setTasksPriorityFilter(event.target.value)}>
                <option value="all">כל העדיפויות</option>
                <option value="critical">קריטי</option>
                <option value="high">גבוה</option>
                <option value="medium">בינוני</option>
                <option value="low">נמוך</option>
              </select>
            </label>
            <label>
              סטטוס
              <select value={tasksStatusFilter} onChange={(event) => setTasksStatusFilter(event.target.value)}>
                <option value="open">משימות פתוחות</option>
                <option value="in_progress">משימות בתהליך</option>
                <option value="done">משימות שהושלמו</option>
                <option value="all">כל הסטטוסים</option>
              </select>
            </label>
            <label>
              מקור
              <select value={tasksCategoryFilter} onChange={(event) => setTasksCategoryFilter(event.target.value)}>
                <option value="all">כל המקורות</option>
                {originOptions.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </section>

          {filteredTasks.length === 0 ? (
            <section className="empty-state-card tasks-empty-state">
              <h3>אין משימות פתוחות</h3>
              <p>המערכת לא זיהתה פערים בתיק</p>
            </section>
          ) : (
            <>
              {renderTaskSection('משימות פתוחות', 'פעולות שדורשות טיפול מיידי או מסמך משלים.', groupedTasks.open, 'open')}
              {renderTaskSection('משימות בתהליך', 'משימות שכבר התחילו ודורשות סגירה מסודרת.', groupedTasks.inProgress, 'in-progress')}
              {renderTaskSection('משימות שהושלמו', 'משימות שנסגרו אחרי השלמת ראיה או אישור ידני.', groupedTasks.completed, 'done')}
            </>
          )}
          {tasksActionFeedback ? <p className="auth-success">{tasksActionFeedback}</p> : null}
        </section>
      </main>
    )
  }

  function renderDoctorPrepPage() {
    const report = doctorPrepScreenData.report
    const summary = report?.summary || {}
    const selectedSpecialty = report?.selectedSpecialty || { label: 'רופא מטפל' }
    const topDoctorMissing = doctorPrepScreenData.missingItems.slice(0, 3)
    const topDoctorPrompts = doctorPrepScreenData.askDoctorToWrite.slice(0, 5)
    const topSpeakPoints = doctorPrepScreenData.speakToDoctor.slice(0, 5)
    const regulationSupport = doctorPrepScreenData.regulationSupport.slice(0, 4)

    if (doctorPrepScreenData.empty) {
      return (
        <main className="app-shell premium-page-shell">
          <section className="dashboard-home-page doctor-prep-page">
            <div className="page-head-row">
              <div>
                <h1>הכנה לרופא</h1>
                <p>כאן מרכזים מה צריך להגיד, מה חסר בתיעוד, ומה כדאי לבקש מהרופא בביקור הבא.</p>
              </div>
              <div className="page-head-actions">
                <button type="button" className="auth-primary-cta" onClick={() => {
                  setActivePage('documents')
                  openDocumentUploadModal()
                }}>
                  העלה מסמך ראשון
                </button>
              </div>
            </div>
            <section className="empty-state-card">
              <h3>עדיין אין מספיק מידע להכנה לרופא</h3>
              <p>העלה מסמך רפואי או תעד סימפטומים במפת הגוף כדי שהמערכת תוכל לבנות דף הכנה אמיתי לביקור.</p>
            </section>
          </section>
        </main>
      )
    }

    return (
      <main className="app-shell premium-page-shell">
        <section className="dashboard-home-page doctor-prep-page">
          <section className="guided-primary-summary" aria-label="הכנה לרופא">
            <div className="guided-primary-summary-copy">
              <span className="guided-primary-summary-kicker">הכנה לרופא</span>
              <h1>הכנה לרופא: מה להגיד, מה לבקש לכתוב, ואיך להגיע מוכן</h1>
              <p>
                {doctorPrepScreenData.missingItems[0]
                  ? `החסם המרכזי כרגע: ${doctorPrepScreenData.missingItems[0]}.`
                  : 'יש כבר בסיס טוב. עכשיו צריך לוודא שהרופא מתאר במפורש את המגבלה, החומרה וההשפעה התפקודית.'}
              </p>
            </div>
            <div className="guided-primary-summary-meta">
              <article className="guided-primary-stat">
                <strong>{selectedSpecialty.label}</strong>
                <span>רופא מומלץ</span>
              </article>
              <article className="guided-primary-stat">
                <strong>{summary.periodLabel || doctorReportPeriodLabel(doctorReportPeriodDays)}</strong>
                <span>טווח מעקב</span>
              </article>
              <article className="guided-primary-stat">
                <strong>{doctorPrepScreenData.missingItems.length}</strong>
                <span>פערים להשלמה</span>
              </article>
              <button type="button" className="auth-primary-cta guided-primary-cta" onClick={() => void openSimulationMode('voice')}>
                התחל תרגול קולי
              </button>
            </div>
          </section>

          <section className="doctor-prep-controls">
            <label>
              סוג רופא
              <select value={doctorReportSpecialty} onChange={(event) => setDoctorReportSpecialty(event.target.value)}>
                <option value="auto">התאם אוטומטית</option>
                {Object.values(DOCTOR_SPECIALTIES).map((specialty) => (
                  <option key={specialty.id} value={specialty.id}>
                    {specialty.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              טווח זמן
              <select value={doctorReportPeriodDays} onChange={(event) => setDoctorReportPeriodDays(Number(event.target.value) || 30)}>
                {DOCTOR_REPORT_PERIOD_OPTIONS.map((option) => (
                  <option key={option.days} value={option.days}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </section>

          <section className="doctor-prep-action-strip" aria-label="פעולות הכנה לרופא">
            <article className="doctor-prep-script-card">
              <div className="doctor-prep-card-head">
                <h2>כך כדאי לפתוח את השיחה עם הרופא</h2>
                <p>ניסוח פתיחה קצר, ברור ומקצועי שמבוסס על התיק, התסמינים והחוסרים שזוהו.</p>
              </div>
              <blockquote className="doctor-prep-opening-quote">
                {doctorPrepScreenData.openingStatement || 'אני רוצה לעשות סדר במצב הרפואי, להסביר מה מפריע לי בפועל, ולוודא שהמסמך הבא יתאר נכון את המגבלה וההשפעה שלה על התפקוד.'}
              </blockquote>
              <div className="doctor-prep-action-row">
                <button type="button" className="auth-primary-cta" onClick={() => void openSimulationMode('voice')}>
                  תרגל עם AI בקול
                </button>
                <button type="button" className="secondary" onClick={() => void openSimulationMode('chat')}>
                  תרגל עם AI בצ׳אט
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    openDoctorWordingHelper(
                      `${selectedSpecialty.label} לפני ביקור`,
                      doctorPrepScreenData.openingStatement,
                    )
                  }
                >
                  דייק ניסוח עם AI
                </button>
                <button type="button" className="secondary" onClick={() => void exportPreparationOutput('doctor')}>
                  הוצא פלט לפני רופא
                </button>
              </div>
            </article>

            <article className="info-card doctor-prep-card doctor-prep-brief-card">
              <div className="doctor-prep-card-head">
                <h2>מה דורש תשומת לב עכשיו</h2>
                <p>שלושת הדברים הכי חשובים לסגור או להגיד בביקור הקרוב.</p>
              </div>
              <ul className="doctor-prep-list is-warning">
                {topDoctorMissing.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
                {topDoctorMissing.length === 0 ? <li>כרגע אין חסר בולט, המיקוד הוא בניסוח רפואי ברור וחזק.</li> : null}
              </ul>
            </article>
          </section>

          <section className="doctor-prep-grid">
            <article className="info-card doctor-prep-card">
              <div className="doctor-prep-card-head">
                <h2>מה חשוב להגיד לרופא במילים פשוטות</h2>
                <p>כך תתאר את הבעיה, את ההחמרה, ואת ההשפעה על היום־יום בלי לפספס פרטים חשובים.</p>
              </div>
              <ul className="doctor-prep-list">
                {topSpeakPoints.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
                {topSpeakPoints.length === 0 ? <li>תאר/י מה כואב, מתי מחמיר, ואיך זה מגביל אותך בעבודה וביום־יום.</li> : null}
              </ul>
            </article>

            <article className="info-card doctor-prep-card">
              <div className="doctor-prep-card-head">
                <h2>מה לבקש מהרופא לכתוב</h2>
                <p>הנחיות ממוקדות למסמך הבא, בשפה רפואית שתומכת בתיק ובבדיקת הוועדה.</p>
              </div>
              <ul className="doctor-prep-list">
                {topDoctorPrompts.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
                {topDoctorPrompts.length === 0 ? <li>בקש/י מהרופא לתאר ממצא, חומרה, תדירות והשפעה תפקודית באופן מפורש.</li> : null}
              </ul>
            </article>

            <article className="info-card doctor-prep-card">
              <div className="doctor-prep-card-head">
                <h2>מה חסר כרגע בתיק</h2>
                <p>פערים שחשוב לסגור בביקור או במסמך הבא.</p>
              </div>
              <ul className="doctor-prep-list is-warning">
                {doctorPrepScreenData.missingItems.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
              </ul>
            </article>

            <article className="info-card doctor-prep-card">
              <div className="doctor-prep-card-head">
                <h2>מה כבר מחזק את התיק</h2>
                <p>מסמכים וסעיפי תקנה שכבר מייצרים בסיס מקצועי שאפשר לבנות עליו בביקור.</p>
              </div>
              <div className="doctor-prep-chip-wrap">
                {doctorPrepScreenData.strongestDocuments.map((doc) => (
                  <span key={doc.id} className="doctor-prep-chip">
                    מסמך: {normalizeDocumentTitle(doc.title || doc.fileName)}
                  </span>
                ))}
                {doctorPrepScreenData.strongRegulations.map((item) => (
                  <span key={item.id} className="doctor-prep-chip is-primary">
                    {item.regulationId || item.id}: {item.regulationTitle || item.domainLabel}
                  </span>
                ))}
                {doctorPrepScreenData.strongestDocuments.length === 0 && doctorPrepScreenData.strongRegulations.length === 0 ? (
                  <span className="doctor-prep-chip">עדיין אין עוגן חזק מספיק</span>
                ) : null}
              </div>
            </article>
          </section>

          <section className="doctor-prep-grid">
            <article className="info-card doctor-prep-card">
              <div className="doctor-prep-card-head">
                <h2>חיבור לתקנות ולתיק</h2>
                <p>מה בתיעוד שלך כבר מתחבר למסלול, ומה כדאי שהרופא יחזק כדי שהקשר יהיה ברור יותר.</p>
              </div>
              <ul className="doctor-prep-list">
                {regulationSupport.map((item, index) => (
                  <li key={`${item}-${index}`}>{item}</li>
                ))}
                {regulationSupport.length === 0 ? (
                  <li>עדיין אין חיבור חזק מספיק בין התסמינים, המסמכים והתקנות. כדאי למקד ממצא רפואי + מגבלה תפקודית.</li>
                ) : null}
              </ul>
            </article>

            <article className="info-card doctor-prep-card">
              <div className="doctor-prep-card-head">
                <h2>השפעה תפקודית שחשוב לתאר</h2>
                <p>כך הרופא יבין לא רק מה כואב, אלא איך זה פוגע ביום־יום.</p>
              </div>
              <div className="doctor-prep-chip-wrap">
                {doctorPrepScreenData.functionalSignals.map((item) => (
                  <span key={item} className="doctor-prep-chip">{item}</span>
                ))}
                {doctorPrepScreenData.functionalSignals.length === 0 ? (
                  <span className="doctor-prep-chip">עדיין אין תיאור תפקודי מספיק</span>
                ) : null}
              </div>
            </article>

            <article className="info-card doctor-prep-card">
              <div className="doctor-prep-card-head">
                <h2>איברים מובילים בשיח עם הרופא</h2>
                <p>האיברים החוזרים ביותר בתיעוד שלך, כדי שלא תשכח מה קריטי להזכיר.</p>
              </div>
              <ul className="doctor-prep-list">
                {(summary.topBodyParts || []).map((item) => (
                  <li key={item.label}>{item.label} ({item.count})</li>
                ))}
              </ul>
            </article>
          </section>
        </section>
      </main>
    )
  }

  function renderFoldersPage() {
    const folderRows = documentsByFolder.length > 0 ? documentsByFolder : [{ id: 'general', name: 'כללי', count: 0, latestAt: '' }]
    return (
      <main className="app-shell premium-page-shell">
        <section className="dashboard-home-page">
          <div className="page-head-row">
            <div>
              <h1>תיקיות</h1>
              <p>ארגון כלל המסמכים לפי תיקיות רפואיות חכמות</p>
            </div>
            <div className="page-head-actions">
              <button type="button" className="secondary" onClick={() => setActivePage('documents')}>
                פתח מסמכים רפואיים
              </button>
            </div>
          </div>

          <section className="documents-folder-grid">
            {folderRows.map((folder) => (
              <button
                key={folder.id}
                type="button"
                className={documentsFolderFilter === folder.name ? 'documents-folder-card is-active' : 'documents-folder-card'}
                onClick={() => {
                  setDocumentsFolderFilter(folder.name)
                  setActivePage('documents')
                }}
              >
                <strong>{folder.name}</strong>
                <p>{folder.count} מסמכים</p>
                <small>עדכון אחרון: {formatDateDisplay(folder.latestAt, '-')}</small>
              </button>
            ))}
          </section>
        </section>
      </main>
    )
  }

  function renderCaseGuidanceStrip() {
    const docsCount = Number(processState.docCount || 0)
    const mappedDocs = Number(analysisData.engine?.mappedDocuments || 0)
    const bodyEntries = Number(processState.bodyEntryCount || 0)
    const openTasks = Array.isArray(processState.tasks)
      ? processState.tasks.filter((task) => isTaskActionable(task))
      : []
    const openTasksCount = openTasks.length
    const highPriorityTask =
      openTasks.find((task) => task.priority === 'critical' || task.priority === 'high') || openTasks[0] || null
    const checklist = Array.isArray(committeePrepState.data?.checklist) ? committeePrepState.data.checklist : []
    const pendingChecklistCount = checklist.filter((item) => !item?.checked).length
    const chosenTrack = normalizeClaimTrack(activeClaimTrack)

    let guidance = {
      actionId: 'review_regulations',
      title: 'המשך חיזוק תיק',
      description: 'התיק מתקדם. זה הזמן לוודא התאמות מול תקנות ולסגור פערים אחרונים.',
      ctaLabel: 'פתח התאמה לתקנות',
      secondaryLabel: 'פתח ניתוח תיק',
      secondaryActionId: 'open_analysis',
    }

    if (chosenTrack === 'not_started') {
      guidance = {
        actionId: 'choose_track',
        title: 'הגדר מסלול תביעה',
        description: 'לפני כל ניתוח עומק, חשוב לבחור מסלול (אגף השיקום / ביטוח לאומי) להתאמה מדויקת.',
        ctaLabel: 'פתח הגדרות מסלול',
        secondaryLabel: 'מרכז ידע למסלולים',
        secondaryActionId: 'open_knowledge',
      }
    } else if (docsCount <= 0) {
      guidance = {
        actionId: 'upload_document',
        title: 'העלה מסמך רפואי ראשון',
        description: 'הצעד הראשון בתהליך: מסמך רפואי מאפשר OCR, מיפוי לתקנות וזיהוי פערים.',
        ctaLabel: 'העלה מסמך',
        secondaryLabel: 'פתח מסך מסמכים',
        secondaryActionId: 'open_documents',
      }
    } else if (mappedDocs <= 0) {
      guidance = {
        actionId: 'run_analysis',
        title: 'בצע מיפוי לתקנות',
        description: 'נמצאו מסמכים בתיק. עכשיו צריך לנתח ולמפות אותם לתקנות כדי לזהות חסרים.',
        ctaLabel: 'נתח תיק עכשיו',
        secondaryLabel: 'פתח התאמה לתקנות',
        secondaryActionId: 'review_regulations',
      }
    } else if (openTasksCount > 0) {
      guidance = {
        actionId: 'complete_tasks',
        title: 'סגור משימות חיזוק פתוחות',
        description: highPriorityTask?.title
          ? `משימה דחופה: ${highPriorityTask.title}`
          : 'יש משימות פתוחות שיחזקו את התיק לפני ועדה.',
        ctaLabel: 'פתח משימות',
        secondaryLabel: 'עבור להכנה לוועדה',
        secondaryActionId: 'continue_committee',
      }
    } else if (bodyEntries < 3) {
      guidance = {
        actionId: 'report_symptom',
        title: 'השלים תיעוד תסמינים במפת גוף',
        description: 'כדי לשקף מצב תפקודי מלא, מומלץ לצבור לפחות 3 דיווחים ממוקדים.',
        ctaLabel: 'דווח תסמין עכשיו',
        secondaryLabel: 'פתח מסמכים',
        secondaryActionId: 'open_documents',
      }
    } else if (pendingChecklistCount > 0) {
      guidance = {
        actionId: 'continue_committee',
        title: 'המשך הכנה לוועדה',
        description: `נותרו ${pendingChecklistCount} פריטים בצ׳ק-ליסט הכנה לוועדה.`,
        ctaLabel: 'המשך להכנה לוועדה',
        secondaryLabel: 'פתח ניתוח תיק',
        secondaryActionId: 'open_analysis',
      }
    }

    function handleGuidanceAction(actionId) {
      if (actionId === 'upload_document') {
        setActivePage('documents')
        openDocumentUploadModal()
        return
      }
      if (actionId === 'run_analysis') {
        setActivePage('analysis')
        void runAnalysis()
        return
      }
      if (actionId === 'complete_tasks') {
        setActivePage('tasks')
        return
      }
      if (actionId === 'report_symptom') {
        setActivePage('body')
        return
      }
      if (actionId === 'continue_committee') {
        setActivePage('committeePrep')
        return
      }
      if (actionId === 'choose_track') {
        setActivePage('settings')
        return
      }
      if (actionId === 'open_analysis') {
        setActivePage('analysis')
        return
      }
      if (actionId === 'open_knowledge') {
        setActivePage('knowledge')
        return
      }
      if (actionId === 'open_documents') {
        setActivePage('documents')
        return
      }
      setActivePage('rights')
    }

    const journeySteps = [
      { id: 'docs', label: 'מסמכים', done: docsCount > 0 },
      { id: 'mapping', label: 'מיפוי לתקנות', done: mappedDocs > 0 },
      { id: 'symptoms', label: 'תיעוד תסמינים', done: bodyEntries > 0 },
      { id: 'tasks', label: 'סגירת משימות', done: openTasksCount === 0 && mappedDocs > 0 },
      {
        id: 'committee',
        label: 'הכנה לוועדה',
        done: checklist.length > 0 && pendingChecklistCount === 0,
      },
    ]

    const currentStepIndex = Math.max(
      0,
      journeySteps.findIndex((step) => !step.done),
    )

    return (
      <section className="case-guidance-strip" aria-label="הפעולה הבאה בתיק">
        <div className="case-guidance-head">
          <p className="panel-label">הפעולה הבאה המומלצת</p>
          <h3>{guidance.title}</h3>
          <p>{guidance.description}</p>
        </div>
        <div className="case-guidance-actions">
          <button
            type="button"
            className="auth-primary-cta"
            onClick={() => handleGuidanceAction(guidance.actionId)}
          >
            {guidance.ctaLabel}
          </button>
          {renderActionMenu([
            {
              label: guidance.secondaryLabel || 'פתח התאמה לתקנות',
              onClick: () => handleGuidanceAction(guidance.secondaryActionId || 'review_regulations'),
            },
          ])}
        </div>
        <div className="case-journey-line" role="list" aria-label="מסע התיק">
          {journeySteps.map((step, index) => (
            <span
              key={step.id}
              role="listitem"
              className={[
                'case-journey-step',
                step.done ? 'is-done' : '',
                !step.done && index === currentStepIndex ? 'is-current' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <small>{String(index + 1).padStart(2, '0')}</small>
              <strong>{step.label}</strong>
            </span>
          ))}
        </div>
      </section>
    )
  }

  function renderActivePageContent() {
    if (activePage === 'dashboard') return renderPremiumDashboard()
    if (activePage === 'documents') return renderDocumentsPage()
    if (activePage === 'pain') return renderBodyMapPageSimple()
    if (activePage === 'analysis') return renderAnalysisPage()
    if (activePage === 'doctorPrep') return renderDoctorPrepPage()
    if (activePage === 'tasks') return renderTasksPage()
    if (activePage === 'process') return renderProcessPage()
    if (activePage === 'folders') return renderFoldersPage()
    if (activePage === 'committeePrep') return renderCommitteePrepPageV2()
    if (activePage === 'upload') return <CasePrepWorkspace selectedBodyPart="" authUserId={authUser.id} forcedPage="documents" hideChrome />
    if (activePage === 'body') return renderBodyMapPageSimple()
    if (activePage === 'simulation') return renderSimulationPage()
    if (activePage === 'rights') return renderRightsPage()
    if (activePage === 'knowledge') return renderKnowledgePage()
    if (activePage === 'terms') return renderTermsPage()
    if (activePage === 'about') return renderAboutPage()
    if (activePage === 'policy') return renderPolicyPage()
    if (activePage === 'settings') return renderSettingsPage()
    return renderPremiumDashboard()
  }

  if (!authUser) {
    return renderLoginPage()
  }

  if (requiresIntro && introStage === 'product') {
    return renderProductOnboarding()
  }

  if (requiresIntro) {
    return renderWizardStep()
  }

  const dashboard = dashboardState.data || {}
  const caseStatus =
    dashboard?.upcomingCommittee
      ? currentLanguage === 'en'
        ? 'In committee'
        : 'בוועדה'
      : processFlow.some((step) => !step.complete)
        ? currentLanguage === 'en'
          ? 'Active'
          : 'פעיל'
        : currentLanguage === 'en'
          ? 'Ready to submit'
          : 'מוכן להגשה'
  const lastUpdate = formatDateDisplay(profileSnapshot?.updatedAt, new Date().toLocaleDateString(currentLocale), currentLocale)
  const topMissingAlert =
    (Array.isArray(dashboard?.alerts) ? dashboard.alerts : []).find((item) => String(item.title || '').includes('חסר')) ||
    null
  const premiumAppClassName = [
    'premium-app',
    'theme-light',
    `lang-${currentLanguage}`,
    `dir-${currentDirection}`,
    isCompactDevice ? 'device-mobile' : 'device-desktop',
    navDrawerOpen ? 'nav-open' : '',
    userSettings.reducedMotion ? 'prefers-reduced-motion' : '',
    userSettings.highContrast ? 'prefers-high-contrast' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const navActivePage =
    activePage === 'simulation'
      ? 'committeePrep'
      : activePage === 'pain'
        ? 'body'
        : activePage === 'upload'
          ? 'documents'
        : activePage
  const activePagePosition = Math.max(
    1,
    PORTAL_PAGES.findIndex((page) => page.id === navActivePage) + 1,
  )
  const hasDocumentSync = Number(processState.docCount || 0) > 0
  const hasRegulationSync = Number(analysisData.engine?.mappedDocuments || 0) > 0
  const hasAiInsight = hasRegulationSync || analysisData.covered.length > 0 || analysisData.gray.length > 0
  const openTasksCount = Number(processState.openTaskCount || 0)
  const mobilePrimaryPages = PORTAL_PAGES.filter((page) =>
    ['dashboard', 'documents', 'doctorPrep', 'tasks', 'committeePrep'].includes(page.id),
  )
  const allCriticalGaps = Array.isArray(dashboard?.criticalGaps)
    ? dashboard.criticalGaps
    : Array.isArray(processState.gaps)
      ? processState.gaps
      : []
  const criticalDocumentGapCount = allCriticalGaps.filter((gap) =>
    /מסמך|תיעוד|בדיקה|חוות דעת|סיכום/.test(String(`${gap?.title || ''} ${gap?.summary || ''} ${gap?.suggestedAction || ''}`)),
  ).length
  const readinessPercent =
    Number(processState.caseState?.completionPercent || dashboard?.completionPercent || 0) ||
    Math.max(0, Math.min(100, sidebarProgressPercent || 0))
  const criticalGapCount = allCriticalGaps.length
  const stickyRiskKey =
    criticalGapCount >= 3 || criticalDocumentGapCount >= 2
      ? 'high'
      : criticalGapCount > 0 || openTasksCount > 0
        ? 'medium'
        : 'low'
  const stickyRiskLabel =
    stickyRiskKey === 'high'
      ? uiText(currentLanguage, 'sticky.riskHigh')
      : stickyRiskKey === 'medium'
        ? uiText(currentLanguage, 'sticky.riskMedium')
        : uiText(currentLanguage, 'sticky.riskLow')
  const stickyMissingLabel =
    criticalDocumentGapCount > 0
      ? currentLanguage === 'en'
        ? `${criticalDocumentGapCount} critical documents`
        : `${criticalDocumentGapCount} מסמכים קריטיים`
      : criticalGapCount > 0
        ? currentLanguage === 'en'
        ? `${criticalGapCount} open gaps`
          : `${criticalGapCount} פערים פתוחים`
        : currentLanguage === 'en'
          ? 'No critical gaps'
          : 'אין פערים קריטיים'
  const mainBlockerLabel =
    topMissingAlert?.message ||
    topMissingAlert?.title ||
    (criticalDocumentGapCount > 0
      ? currentLanguage === 'en'
        ? 'Critical supporting documents are still missing'
        : 'עדיין חסרים מסמכים תומכים קריטיים'
      : openTasksCount > 0
        ? currentLanguage === 'en'
          ? 'Recommended actions are still open'
          : 'עדיין יש פעולות מומלצות פתוחות'
        : currentLanguage === 'en'
          ? 'The case is ready for the next guided step'
          : 'התיק מוכן לשלב הבא בתהליך')
  const stickyCaseBarTitle =
    criticalDocumentGapCount > 0
      ? currentLanguage === 'en'
        ? `${criticalDocumentGapCount} critical documents are still missing before committee`
        : `חסרים ${criticalDocumentGapCount} מסמכים קריטיים לפני ועדה`
      : openTasksCount > 0
        ? currentLanguage === 'en'
          ? `${openTasksCount} open actions are recommended before the next step`
          : `יש ${openTasksCount} פעולות פתוחות שמומלץ להשלים`
      : currentLanguage === 'en'
          ? 'The case is progressing. You can continue to the next step.'
          : 'התיק מתקדם. אפשר להמשיך לשלב הבא'
  const committeeChecklist = Array.isArray(committeePrepState.data?.checklist)
    ? committeePrepState.data.checklist
    : []
  const pendingCommitteeChecklistCount = committeeChecklist.filter((item) => !item?.checked).length
  const sidebarStepMeta = {
    dashboard: {
      description: currentLanguage === 'en' ? 'Case overview and next action' : 'תמונת מצב מלאה והצעד הבא',
      completed: readinessPercent > 0,
      locked: false,
    },
    documents: {
      description: currentLanguage === 'en' ? 'Upload, review, and organize medical evidence' : 'העלאה, סקירה ומיון של מסמכים רפואיים',
      completed: hasDocumentSync,
      locked: false,
    },
    analysis: {
      description: currentLanguage === 'en' ? 'Extract findings and build case understanding' : 'חילוץ ממצאים והבנת תמונת התיק',
      completed: hasAiInsight,
      locked: false,
    },
    body: {
      description: currentLanguage === 'en' ? 'Track symptoms, pain, and daily limitations' : 'תיעוד תסמינים, כאב ומגבלות תפקוד',
      completed: Number(processState.bodyEntryCount || 0) > 0,
      locked: false,
    },
    doctorPrep: {
      description: currentLanguage === 'en' ? 'Prepare a structured summary before a visit' : 'סיכום מסודר לפני ביקור אצל רופא',
      completed: Number(processState.bodyEntryCount || 0) >= 3 || hasDocumentSync,
      locked: false,
    },
    rights: {
      description: currentLanguage === 'en' ? 'Connect findings to regulation sections' : 'חיבור ממצאים לסעיפי תקנות רלוונטיים',
      completed: hasRegulationSync,
      locked: false,
    },
    tasks: {
      description: currentLanguage === 'en' ? 'Close missing evidence and priority actions' : 'סגירת חסרים ופעולות שמחזקות את התיק',
      completed: hasDocumentSync && openTasksCount === 0,
      locked: false,
    },
    process: {
      description: currentLanguage === 'en' ? 'Unified case status across all materials' : 'תמונת תיק מאוחדת מכל המסמכים והפערים',
      completed: processCompletionPercent >= 50,
      locked: false,
    },
    committeePrep: {
      description: currentLanguage === 'en' ? 'Committee-ready answers and preparation flow' : 'הכנה מסודרת ותשובות מוכנות לוועדה',
      completed: committeeChecklist.length > 0 && pendingCommitteeChecklistCount === 0,
      locked: false,
    },
    knowledge: {
      description: currentLanguage === 'en' ? 'Official sources and guided clarification' : 'מקורות רשמיים והכוונה ממוקדת למסלול',
      completed: false,
      locked: false,
    },
  }
  function handleStickyCaseBarAction() {
    if (criticalDocumentGapCount > 0) {
      setActivePage('documents')
      openDocumentUploadModal()
      return
    }
    if (openTasksCount > 0) {
      setActivePage('tasks')
      return
    }
    setActivePage('analysis')
  }

  return (
    <PremiumShell
      className={premiumAppClassName}
      dir={currentDirection}
      headerBrand={(
        <>
          <BrandMark compact />
          <div>
            <strong>{APP_NAME}</strong>
            <p>{uiText(currentLanguage, 'app.productSubtitle')}</p>
          </div>
        </>
      )}
      headerKpis={(
        <>
          {isCompactDevice ? (
            <>
              <span>{uiText(currentLanguage, 'app.track')}: <strong>{claimTrackLabel(activeClaimTrack, currentLanguage)}</strong></span>
              <span>{uiText(currentLanguage, 'app.lastUpdate')}: <strong>{lastUpdate}</strong></span>
            </>
          ) : (
            <>
              <span>{uiText(currentLanguage, 'app.track')}: <strong>{claimTrackLabel(activeClaimTrack, currentLanguage)}</strong></span>
              <span>{uiText(currentLanguage, 'app.lastUpdate')}: <strong>{lastUpdate}</strong></span>
            </>
          )}
        </>
      )}
      headerActions={(
        <>
          {renderLanguageSwitcher('header-language-switcher')}
          <button
            type="button"
            className="premium-header-icon-btn"
            onClick={toggleNavDrawer}
            aria-label={navDrawerOpen ? uiText(currentLanguage, 'sidebar.collapse') : uiText(currentLanguage, 'app.navigation')}
            aria-expanded={navDrawerOpen}
          >
            {uiText(currentLanguage, 'app.navigation')}
          </button>
          {!isCompactDevice ? (
            <form className="app-quick-search" onSubmit={submitQuickSearch}>
              <input
                value={knowledgeQuery}
                onChange={(e) => setKnowledgeQuery(e.target.value)}
                placeholder={uiText(currentLanguage, 'app.searchPlaceholder')}
              />
              <button type="submit">{uiText(currentLanguage, 'app.search')}</button>
            </form>
          ) : null}
          <button type="button" className="premium-header-icon-btn" onClick={() => setActivePage('tasks')} aria-label={uiText(currentLanguage, 'app.alerts')}>
            {uiText(currentLanguage, 'app.alerts')}
          </button>
          <button type="button" className="premium-header-icon-btn" onClick={() => setActivePage('settings')} aria-label={uiText(currentLanguage, 'app.profile')}>
            {uiText(currentLanguage, 'app.profile')}
          </button>
          {!isCompactDevice ? (
            <button type="button" className="app-signout-btn" onClick={signOut}>
              {uiText(currentLanguage, 'app.signOut')}
            </button>
          ) : null}
        </>
      )}
      layoutClassName={[
        'premium-layout',
        navDrawerOpen ? 'is-nav-open' : '',
        sidebarCollapsedDesktop ? 'is-sidebar-collapsed' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      mobileBackdrop={navDrawerOpen && isMobileSidebarViewport ? (
        <button
          type="button"
          className="premium-drawer-backdrop"
          aria-label="סגור ניווט"
          onClick={closeNavDrawer}
        />
      ) : null}
      stepRail={(
        <button
          type="button"
          className={navDrawerOpen ? 'premium-step-rail is-open' : 'premium-step-rail'}
          aria-label={navDrawerOpen ? uiText(currentLanguage, 'sidebar.collapse') : uiText(currentLanguage, 'sidebar.expand')}
          aria-expanded={navDrawerOpen}
          onClick={toggleNavDrawer}
        >
          <span className="premium-step-rail-chevron" aria-hidden="true">{navDrawerOpen ? '›' : '‹'}</span>
        </button>
      )}
      sidebar={(
        <aside
          className={[
            'premium-sidebar',
            navDrawerOpen ? 'is-open' : '',
            sidebarCollapsedDesktop ? 'is-collapsed' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-label="תפריט ראשי"
          ref={sidebarRef}
          onScroll={updateSidebarScrollIndicator}
        >
          <div className="premium-sidebar-head">
            <div className="premium-sidebar-head-copy">
              <strong>{uiText(currentLanguage, 'sidebar.caseFlow')}</strong>
              <small>{mainBlockerLabel}</small>
            </div>
          </div>

          <section className="premium-sidebar-progress" aria-label={uiText(currentLanguage, 'sidebar.caseProgress')}>
            <div className="premium-sidebar-progress-head">
              <strong>{uiText(currentLanguage, 'sidebar.caseProgress')}</strong>
              <span>{sidebarProgressPercent}%</span>
            </div>
            <div className="premium-sidebar-progress-track" aria-hidden="true">
              <div className="premium-sidebar-progress-fill" style={{ width: `${sidebarProgressPercent}%` }} />
            </div>
            <p className="premium-sidebar-progress-meta">
              {stickyMissingLabel} · {currentLanguage === 'en' ? 'Current step' : 'שלב נוכחי'}: {portalPageLabel(navActivePage, currentLanguage)}
            </p>
          </section>

          <nav className="premium-sidebar-nav">
            {PORTAL_PAGES.map((page, index) => (
              <div
                key={page.id}
                className={[
                  sidebarCollapsedDesktop ? 'premium-side-item has-tooltip' : 'premium-side-item',
                  sidebarStepMeta[page.id]?.completed ? 'is-complete' : '',
                  sidebarStepMeta[page.id]?.locked ? 'is-locked' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <button
                  type="button"
                  className={[
                    navActivePage === page.id ? 'premium-side-btn is-active' : 'premium-side-btn',
                    sidebarStepMeta[page.id]?.completed ? 'is-complete' : '',
                    sidebarStepMeta[page.id]?.locked ? 'is-locked' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => {
                    if (sidebarStepMeta[page.id]?.locked) return
                    navigateToPage(page.id)
                  }}
                  aria-disabled={sidebarStepMeta[page.id]?.locked ? 'true' : 'false'}
                  aria-label={portalPageLabel(page.id, currentLanguage)}
                >
                  <span className="premium-side-rail-node" aria-hidden="true" />
                  <span className="premium-side-icon" aria-hidden="true">
                    <page.icon size={18} strokeWidth={2} />
                  </span>
                    <span className="premium-side-copy">
                      <span className="premium-side-label-row">
                        <span className="premium-side-label">{portalPageLabel(page.id, currentLanguage)}</span>
                      {sidebarStepMeta[page.id]?.completed ? (
                        <span className="premium-side-status-badge is-completed" aria-hidden="true">
                          <CheckCircle2 size={14} strokeWidth={2} />
                        </span>
                        ) : null}
                      </span>
                      {navActivePage === page.id ? (
                        <span className="premium-side-description">
                          {sidebarStepMeta[page.id]?.description}
                        </span>
                      ) : null}
                    </span>
                  </button>
                {sidebarCollapsedDesktop ? (
                  <span className="premium-side-tooltip" role="tooltip">
                    {portalPageLabel(page.id, currentLanguage)}
                  </span>
                ) : null}
              </div>
            ))}
          </nav>
        </aside>
      )}
      topBar={null}
      alertBar={null}
      syncBar={null}
      guidance={null}
      aiDock={null}
      mobileNav={isCompactDevice ? (
        <nav className="premium-mobile-nav" aria-label="ניווט מהיר">
          {mobilePrimaryPages.map((page) => (
            <button
              key={page.id}
              type="button"
              className={navActivePage === page.id ? 'premium-mobile-nav-btn is-active' : 'premium-mobile-nav-btn'}
              onClick={() => navigateToPage(page.id)}
            >
              <span className="premium-mobile-nav-icon" aria-hidden="true">
                <page.icon size={18} strokeWidth={2} />
              </span>
              <span>{portalPageLabel(page.id, currentLanguage)}</span>
            </button>
          ))}
        </nav>
      ) : null}
      footer={(
        <footer className="premium-footer">
          <p>© {new Date().getFullYear()} {APP_COPYRIGHT_OWNER}. {uiText(currentLanguage, 'app.copyright')}</p>
          <p>
            <button type="button" className="premium-footer-link" onClick={() => setActivePage('terms')}>
              {uiText(currentLanguage, 'app.terms')}
            </button>
            <span> · </span>
            <button type="button" className="premium-footer-link" onClick={() => setActivePage('policy')}>
              {uiText(currentLanguage, 'app.privacy')}
            </button>
            <span> · </span>
            <button type="button" className="premium-footer-link" onClick={() => setActivePage('settings')}>
              {uiText(currentLanguage, 'app.settings')}
            </button>
          </p>
        </footer>
      )}
    >
      {renderActivePageContent()}
    </PremiumShell>
  )
}

export default App
