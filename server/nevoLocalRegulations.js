import fs from 'node:fs/promises'
import path from 'node:path'

import { load } from 'cheerio'
import iconv from 'iconv-lite'

const LOCAL_FILE_NAME =
  'תקנות הנכים (מבחנים לקביעת דרגות נכות), תש_ל-1969.html'

const LOCAL_FILE_PATH = path.resolve(process.cwd(), LOCAL_FILE_NAME)

let cachedDocument = null

function countHebrewChars(value) {
  const match = value.match(/[\u0590-\u05FF]/g)
  return match ? match.length : 0
}

function countHebrewLetters(value) {
  const match = value.match(/[א-ת]/g)
  return match ? match.length : 0
}

function decodeHtmlBuffer(fileBuffer) {
  const utf8 = fileBuffer.toString('utf8')
  const cp1255 = iconv.decode(fileBuffer, 'windows-1255')
  const utf8Score =
    countHebrewLetters(utf8) * 5 -
    (utf8.match(/׳/g)?.length || 0) * 3 -
    (utf8.match(/�/g)?.length || 0) * 6
  const cp1255Score =
    countHebrewLetters(cp1255) * 5 -
    (cp1255.match(/׳/g)?.length || 0) * 3 -
    (cp1255.match(/�/g)?.length || 0) * 6

  // Many Nevo pages declare windows-1255 but local saved files are often UTF-8.
  if (utf8Score !== cp1255Score) {
    return utf8Score > cp1255Score ? utf8 : cp1255
  }

  return countHebrewChars(utf8) >= countHebrewChars(cp1255) ? utf8 : cp1255
}

function normalizeWhitespace(value) {
  return value.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

function buildSnippet(text, query) {
  const queryTerms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)

  if (queryTerms.length === 0) {
    return text.slice(0, 220)
  }

  const haystack = text.toLowerCase()
  let index = -1

  for (const term of queryTerms) {
    const termIndex = haystack.indexOf(term.toLowerCase())
    if (termIndex !== -1 && (index === -1 || termIndex < index)) {
      index = termIndex
    }
  }

  if (index === -1) {
    return text.slice(0, 220)
  }

  const start = Math.max(0, index - 90)
  const end = Math.min(text.length, index + 140)
  const prefix = start > 0 ? '...' : ''
  const suffix = end < text.length ? '...' : ''
  return `${prefix}${text.slice(start, end).trim()}${suffix}`
}

function paragraphScore(text, query) {
  const lower = text.toLowerCase()
  const terms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => term.toLowerCase())

  if (terms.length === 0) {
    return 0
  }

  let score = 0
  for (const term of terms) {
    let from = 0
    while (from < lower.length) {
      const idx = lower.indexOf(term, from)
      if (idx === -1) {
        break
      }
      score += 1
      from = idx + term.length
    }
  }
  return score
}

async function parseLocalRegulationFile() {
  const stat = await fs.stat(LOCAL_FILE_PATH)
  if (
    cachedDocument &&
    cachedDocument.mtimeMs === stat.mtimeMs &&
    cachedDocument.size === stat.size
  ) {
    return cachedDocument
  }

  const fileBuffer = await fs.readFile(LOCAL_FILE_PATH)
  const html = decodeHtmlBuffer(fileBuffer)
  const $ = load(html, { decodeEntities: true })

  $('script, style, object, iframe, ins').remove()

  const title = normalizeWhitespace($('title').first().text()) || LOCAL_FILE_NAME
  const bodyHtml = $('body').html() || html

  const blocks = []
  $('body')
    .find('p, li, h1, h2, h3, h4, td, th, div')
    .each((index, el) => {
      const node = $(el)
      const style = String(node.attr('style') || '').toLowerCase()
      if (style.includes('display:none') || style.includes('mso-hide:all')) {
        return
      }

      const text = normalizeWhitespace(node.text())
      if (!text || text.length < 2) {
        return
      }

      blocks.push({
        id: blocks.length + 1,
        tag: el.tagName?.toLowerCase() || 'div',
        text,
      })

      if (blocks.length > 12000) {
        return false
      }

      return undefined
    })

  const fullText = normalizeWhitespace(blocks.map((block) => block.text).join('\n'))

  cachedDocument = {
    filePath: LOCAL_FILE_PATH,
    fileName: LOCAL_FILE_NAME,
    title,
    html,
    bodyHtml,
    fullText,
    blocks,
    mtimeMs: stat.mtimeMs,
    size: stat.size,
  }

  return cachedDocument
}

export async function getLocalRegulationMeta() {
  const doc = await parseLocalRegulationFile()
  return {
    fileName: doc.fileName,
    filePath: doc.filePath,
    title: doc.title,
    sizeBytes: doc.size,
    blocksCount: doc.blocks.length,
    updatedAt: new Date(doc.mtimeMs).toISOString(),
  }
}

export async function getLocalRegulationContent() {
  const doc = await parseLocalRegulationFile()
  return {
    title: doc.title,
    fileName: doc.fileName,
    fullText: doc.fullText,
    bodyHtml: doc.bodyHtml,
  }
}

export async function searchLocalRegulation(query, { limit = 20 } = {}) {
  const trimmedQuery = String(query || '').trim()
  if (!trimmedQuery) {
    return {
      query: '',
      total: 0,
      results: [],
    }
  }

  let doc
  try {
    doc = await parseLocalRegulationFile()
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error

    return {
      query: trimmedQuery,
      total: 0,
      sourceTitle: 'תקנות הנכים - קובץ מקומי אינו מותקן',
      sourceFile: LOCAL_FILE_NAME,
      sourceUnavailable: true,
      results: [],
    }
  }
  const normalizedQuery = trimmedQuery.toLowerCase()

  const results = doc.blocks
    .map((block) => {
      const score = paragraphScore(block.text, normalizedQuery)
      if (!score) {
        return null
      }
      return {
        id: block.id,
        tag: block.tag,
        score,
        snippet: buildSnippet(block.text, trimmedQuery),
        text: block.text,
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.id - b.id)
    .slice(0, limit)

  return {
    query: trimmedQuery,
    total: results.length,
    sourceTitle: doc.title,
    sourceFile: doc.fileName,
    results,
  }
}

export async function getLocalRegulationHtmlDocument() {
  const doc = await parseLocalRegulationFile()
  return {
    title: doc.title,
    html: doc.html,
  }
}
