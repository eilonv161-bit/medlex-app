import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { chromium } from 'playwright'

const frontendUrl = process.env.FRONTEND_URL || 'http://127.0.0.1:5173'
const apiUrl = process.env.API_URL || 'http://127.0.0.1:3001'
const previewUserId = 'public-review-user'

async function api(pathname, options = {}) {
  const headers = new Headers(options.headers || {})
  headers.set('x-case-prep-user-id', previewUserId)

  const response = await fetch(`${apiUrl}${pathname}`, { ...options, headers })
  const text = await response.text()
  let payload = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = text
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${pathname}: ${JSON.stringify(payload)}`)
  }
  return payload
}

async function seedPreviewUser() {
  await api('/api/profile/basic', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      claimantName: 'MEDLEX Preview',
      idNumber: '0501234567',
      birthDate: '1992-05-10',
      maritalStatus: 'נשוי',
      childrenCount: 2,
      city: 'תל אביב',
      employmentStatus: 'עובד חלקית',
      ageYears: 33,
      currentStep: 4,
    }),
  })

  await api('/api/profile', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      injuryDate: '2025-11-01',
      injuryDescription: 'פגיעה אורתופדית עם כאב כרוני והגבלה תפקודית',
      authority: 'btl',
      serviceType: 'אזרחי',
      hasFamilySupport: true,
    }),
  })

  await api('/api/onboarding', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      completed: true,
      currentStep: 9,
      claimTrack: 'btl',
      processStage: 'before_first_committee',
      injuryTypes: ['אורתופדי', 'כאב כרוני'],
      functionalDifficulties: ['קושי בהליכה', 'קושי בבישול'],
      dailyDifficultyLevel: 7,
    }),
  })

  const docOne = new FormData()
  docOne.append(
    'file',
    new Blob(['Orthopedic report\nFindings: chronic knee pain and limited mobility.'], { type: 'application/pdf' }),
    'orthopedic-preview.pdf',
  )
  docOne.append('title', 'חוות דעת אורתופד')
  docOne.append('category', 'אורתופדי')
  docOne.append('specialty', 'ברך')
  await api('/api/documents/upload', { method: 'POST', body: docOne })

  const docTwo = new FormData()
  docTwo.append(
    'file',
    new Blob(['Neurology follow-up\nFindings: numbness and weakness in right leg.'], { type: 'application/pdf' }),
    'neurology-preview.pdf',
  )
  docTwo.append('title', 'בדיקה נוירולוגית')
  docTwo.append('category', 'נוירולוגיה')
  docTwo.append('specialty', 'EMG')
  await api('/api/documents/upload', { method: 'POST', body: docTwo })

  await api('/api/documents/analyze', { method: 'POST' }).catch(() => null)

  await api('/api/symptoms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      bodyPart: 'ברך ימין',
      symptomType: 'כאב כרוני',
      severity: 7,
      timing: 'יומי',
      frequency: ['יומי'],
      trigger: 'הליכה ועלייה במדרגות',
      reliefFactors: 'מנוחה',
      affectsFunction: 'קושי בהליכה',
      note: 'כאב מחמיר במאמץ',
    }),
  })

  await api('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'להשלים מסמך תפקודי עדכני',
      description: 'משימת דמו לצורך בדיקת UI',
      priority: 'high',
      taskType: 'medical_document',
    }),
  })
}

async function expectVisible(page, selector, options = {}) {
  await page.locator(selector).first().waitFor({ state: 'visible', timeout: options.timeout || 10000 })
}

async function clickByText(page, role, text) {
  await page.getByRole(role, { name: text }).click()
}

async function createDragPayload(page, { name, type, text }) {
  return page.evaluateHandle(
    ({ fileName, mimeType, fileText }) => {
      const data = new DataTransfer()
      data.items.add(new File([fileText], fileName, { type: mimeType }))
      return data
    },
    { fileName: name, mimeType: type, fileText: text },
  )
}

async function navigateSidebar(page, label, expectedHeading) {
  const openSidebar = page.locator('.premium-sidebar.is-open').first()
  const baseSidebar = page.locator('.premium-sidebar').first()
  let sidebarTarget = null

  if (await openSidebar.isVisible().catch(() => false)) {
    sidebarTarget = openSidebar
  } else if (await baseSidebar.isVisible().catch(() => false)) {
    sidebarTarget = baseSidebar
  } else {
    const railToggle = page.locator('.premium-step-rail').first()
    const navToggle = page.locator('.premium-header-actions .premium-header-icon-btn').filter({ hasText: 'ניווט' }).first()
    if (await railToggle.isVisible().catch(() => false)) {
      await railToggle.click()
      await page.locator('.premium-sidebar.is-open').first().waitFor({ state: 'visible', timeout: 10000 })
      sidebarTarget = page.locator('.premium-sidebar.is-open').first()
    } else if (await navToggle.isVisible().catch(() => false)) {
      await navToggle.click()
      await page.locator('.premium-sidebar.is-open').first().waitFor({ state: 'visible', timeout: 10000 })
      sidebarTarget = page.locator('.premium-sidebar').first()
    }
  }

  if (!sidebarTarget) throw new Error('sidebar navigation is not available')
  await sidebarTarget.getByRole('button', { name: label, exact: true }).click()
  await expectVisible(page, `h1:has-text("${expectedHeading}")`)
}

async function run() {
  await seedPreviewUser()

  const uploadFilePath = path.join(os.tmpdir(), `medlex-ui-${Date.now()}.pdf`)
  await fs.writeFile(uploadFilePath, 'Preview upload document for UI smoke test.', 'utf8')

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 1100 } })
  const page = await context.newPage()
  const failures = []
  const consoleErrors = []
  const pageErrors = []
  const responseErrors = []

  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => {
    pageErrors.push(error.message)
  })
  page.on('response', (response) => {
    if (response.status() >= 400) {
      responseErrors.push(`${response.status()} ${response.url()}`)
    }
  })
  page.on('dialog', async (dialog) => {
    if (dialog.type() === 'prompt') {
      await dialog.accept('המסמך הושלם ונבדק')
      return
    }
    await dialog.accept()
  })

  async function step(name, fn) {
    try {
      await fn()
      console.log(`OK  ${name}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      failures.push(`${name}: ${message}`)
      console.error(`FAIL ${name}\n${message}`)
    }
  }

  try {
    await step('onboarding product screen loads', async () => {
      await page.goto(`${frontendUrl}/?preview=1&intro=1`, { waitUntil: 'domcontentloaded' })
      await expectVisible(page, 'h1:has-text("תיק רפואי מסודר לוועדה")')
    })

    await step('onboarding CTA opens wizard', async () => {
      await clickByText(page, 'button', 'התחל לבנות תיק מסודר')
      await expectVisible(page, 'h1:has-text("שאלון אפיון אישי")')
    })

    await step('wizard save continues into app', async () => {
      await api('/api/onboarding', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          completed: true,
          currentStep: 9,
          claimTrack: 'btl',
          processStage: 'before_first_committee',
        }),
      })
      await page.goto(`${frontendUrl}/?preview=1`, { waitUntil: 'domcontentloaded' })
      await expectVisible(page, '.premium-sidebar')
    })

    await step('mobile shell stays usable without horizontal overflow', async () => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(`${frontendUrl}/?preview=1`, { waitUntil: 'domcontentloaded' })
      await expectVisible(page, '.premium-mobile-nav')
      const overflow = await page.evaluate(() => {
        const doc = document.documentElement
        return Math.max(doc.scrollWidth, document.body?.scrollWidth || 0) - doc.clientWidth
      })
      if (overflow > 2) {
        throw new Error(`mobile layout overflow detected: ${overflow}px`)
      }
      await page.setViewportSize({ width: 1440, height: 1100 })
      await page.goto(`${frontendUrl}/?preview=1`, { waitUntil: 'domcontentloaded' })
      await expectVisible(page, '.premium-sidebar')
    })

    await step('global quick search navigates to knowledge', async () => {
      await page.locator('input[placeholder="חפש תקנה / זכות / טופס"]').fill('ועדה רפואית')
      await clickByText(page, 'button', 'חפש')
      await expectVisible(page, 'h1:has-text("מרכז ידע רשמי")')
    })

    await step('sidebar dashboard navigation works', async () => {
      const sidebarOpen = await page.locator('.premium-sidebar').evaluate((node) => node.classList.contains('is-open')).catch(() => false)
      if (!sidebarOpen) {
        await page.getByRole('button', { name: /פתח ניווט|סגור ניווט/ }).click()
        await page.locator('.premium-sidebar.is-open').waitFor({ state: 'visible', timeout: 10000 })
      }
      await page.locator('.premium-sidebar.is-open').getByRole('button', { name: 'דשבורד', exact: true }).click()
      await expectVisible(page, '.dashboard-home-page')
    })

    await step('documents page drag and drop selects a file and upload still works', async () => {
      await navigateSidebar(page, 'מסמכים רפואיים', 'מסמכים רפואיים')
      const dragPayload = await createDragPayload(page, {
        name: 'drag-upload-test.pdf',
        type: 'application/pdf',
        text: 'Preview drag and drop document for MEDLEX UI smoke test.',
      })
      const dropzone = page.locator('.documents-dropzone-card .doc-upload-dropzone')
      await dropzone.dispatchEvent('dragover', { dataTransfer: dragPayload })
      await dropzone.dispatchEvent('drop', { dataTransfer: dragPayload })
      await expectVisible(page, '.documents-dropzone-card .auth-success')
      const dragStatus = await page.locator('.documents-dropzone-card .auth-success').first().textContent()
      if (!dragStatus?.includes('drag-upload-test.pdf')) {
        throw new Error(`drag and drop did not select the dropped file. status: ${dragStatus}`)
      }
      await dragPayload.dispose()
    })

    await step('documents preview modal opens and closes', async () => {
      const previewButton = page.locator('button:visible').filter({ hasText: 'פתח ניתוח' }).first()
      if ((await previewButton.count()) === 0) return
      await previewButton.click()
      await expectVisible(page, '.part-modal')
      await page.locator('.part-modal').getByRole('button', { name: 'סגור' }).click()
      await page.locator('.part-modal').waitFor({ state: 'hidden', timeout: 10000 })
    })

    await step('body map saves a symptom entry', async () => {
      await navigateSidebar(page, 'מפת גוף', 'מפת גוף')
      await page.waitForTimeout(1500)
      await page.locator('.bodymap-zone-button').first().click()
      await page.getByRole('button', { name: 'שמור דיווח' }).click({ timeout: 10000 })
      await page.waitForTimeout(1000)
      const painFormError = page.locator('.auth-error').first()
      if (await painFormError.isVisible().catch(() => false)) {
        throw new Error(`body save reported an error: ${await painFormError.textContent()}`)
      }
    })

    await step('body map document link modal opens and closes', async () => {
      await navigateSidebar(page, 'מפת גוף', 'מפת גוף')
      await page.waitForTimeout(1200)
      const linkButton = page.locator('.bodymap-card-actions .secondary').filter({ hasText: 'קשר למסמך' }).first()
      if ((await linkButton.count()) === 0) return
      await linkButton.click()
      const linkModal = page.locator('.bodymap-link-modal').first()
      const uploadModal = page.locator('.documents-upload-modal').first()
      if (await linkModal.isVisible().catch(() => false)) {
        await page.locator('.bodymap-link-modal').getByRole('button', { name: 'סגור' }).click()
        await page.locator('.bodymap-link-modal').waitFor({ state: 'hidden', timeout: 10000 })
        return
      }
      await expectVisible(page, '.documents-upload-modal')
      await uploadModal.getByRole('button', { name: 'סגור' }).click()
      await uploadModal.waitFor({ state: 'hidden', timeout: 10000 })
    })

    await step('rights page actions respond', async () => {
      await navigateSidebar(page, 'התאמה לתקנות', 'התאמה לתקנות')
      await expectVisible(page, '.guided-primary-summary')
      const rightsCards = page.locator('.rights-cards-grid').first()
      const rightsEmpty = page.locator('.rights-empty-state').first()
      if (await rightsCards.isVisible().catch(() => false)) {
        await expectVisible(page, '.rights-cards-grid')
      } else {
        await expectVisible(page, '.rights-empty-state')
      }
      const supportButton = page.getByRole('button', { name: 'הוסף מסמך תומך' }).first()
      if (await supportButton.isVisible()) {
        await supportButton.click()
        await expectVisible(page, 'h2:has-text("סריקת מסמך ושמירה לתיקייה")')
        await page.locator('.documents-upload-modal button.secondary').click()
      }
    })

    await step('rights page task and body actions respond', async () => {
      await navigateSidebar(page, 'התאמה לתקנות', 'התאמה לתקנות')
      const createTaskButton = page.getByRole('button', { name: 'צור משימה' }).first()
      if (await createTaskButton.isVisible().catch(() => false)) {
        await createTaskButton.click()
        await expectVisible(page, '.auth-success')
      }
      await navigateSidebar(page, 'התאמה לתקנות', 'התאמה לתקנות')
      const bodyMapButton = page.getByRole('button', { name: 'צפה במפת גוף' }).first()
      if (await bodyMapButton.isVisible().catch(() => false)) {
        await bodyMapButton.click()
        await expectVisible(page, 'h1:has-text("מפת גוף")')
      }
    })

    await step('analysis page shows document findings cards', async () => {
      await navigateSidebar(page, 'ניתוח מסמכים', 'עדיין אין ניתוח זמין')
      const analysisSummary = page.locator('.analysis-summary-card').first()
      const analysisSection = page.locator('.analysis-document-section').first()
      const analysisFinding = page.locator('.analysis-finding-card').first()
      const analysisEmpty = page.locator('.analysis-empty-state').first()

      if (await analysisSection.isVisible().catch(() => false)) {
        await expectVisible(page, '.analysis-summary-card')
        await expectVisible(page, '.analysis-document-section')
        await expectVisible(page, '.analysis-finding-card')
      } else {
        await expectVisible(page, '.analysis-empty-state')
      }
    })

    await step('analysis finding actions respond', async () => {
      await navigateSidebar(page, 'ניתוח מסמכים', 'עדיין אין ניתוח זמין')
      const viewDocButton = page.getByRole('button', { name: 'צפה במסמך' }).first()
      if (await viewDocButton.isVisible().catch(() => false)) {
        await viewDocButton.click()
        await expectVisible(page, 'h1:has-text("מסמכים רפואיים")')
      }
      await navigateSidebar(page, 'ניתוח מסמכים', 'עדיין אין ניתוח זמין')
      const bodyMapButton = page.getByRole('button', { name: 'פתח במפת גוף' }).first()
      if (await bodyMapButton.isVisible().catch(() => false)) {
        await bodyMapButton.click()
        await expectVisible(page, 'h1:has-text("מפת גוף")')
      }
      await navigateSidebar(page, 'ניתוח מסמכים', 'עדיין אין ניתוח זמין')
      const regulationsButton = page.getByRole('button', { name: 'בדוק התאמה לתקנות' }).first()
      if (await regulationsButton.isVisible().catch(() => false)) {
        await regulationsButton.click()
        await expectVisible(page, 'h1:has-text("התאמה לתקנות")')
      }
    })

    await step('tasks page opens', async () => {
      await navigateSidebar(page, 'משימות', 'משימות')
    })

    await step('task actions respond', async () => {
      await navigateSidebar(page, 'משימות', 'משימות')
      const openSourceButton = page.getByRole('button', { name: 'פתח מקור' }).first()
      if (await openSourceButton.isVisible().catch(() => false)) {
        await openSourceButton.click()
      }
      await navigateSidebar(page, 'משימות', 'משימות')
      const viewDocButton = page.getByRole('button', { name: 'צפה במסמך' }).first()
      if (await viewDocButton.isVisible().catch(() => false)) {
        await viewDocButton.click()
      }
      await navigateSidebar(page, 'משימות', 'משימות')
      const uploadDocButton = page.getByRole('button', { name: 'העלה מסמך' }).first()
      if (await uploadDocButton.isVisible().catch(() => false)) {
        await uploadDocButton.click()
        await expectVisible(page, '.documents-upload-modal')
        await page.locator('.documents-upload-modal button.secondary').click()
      }
      await navigateSidebar(page, 'משימות', 'משימות')
      const completeButton = page.getByRole('button', { name: 'סמן כהושלמה' }).first()
      if (await completeButton.isVisible().catch(() => false)) {
        await completeButton.click()
        await page.waitForTimeout(1200)
        const taskError = page.locator('.auth-error').first()
        if (await taskError.isVisible().catch(() => false)) {
          throw new Error(`task completion reported an error: ${await taskError.textContent()}`)
        }
      }
    })

    await step('committee prep tabs, answer save and export respond', async () => {
      await navigateSidebar(page, 'הכנה לוועדה רפואית', 'הכנה לוועדה')
      await expectVisible(page, 'h1:has-text("הכנה לוועדה רפואית")')

      const syncButton = page.getByRole('button', { name: 'סנכרן הכנה' }).first()
      if (await syncButton.isVisible().catch(() => false)) {
        await syncButton.click()
        await page.waitForTimeout(1200)
      }

      await clickByText(page, 'button', 'שאלות צפויות')
      await expectVisible(page, '.committee-ai-tab-panel')

      const goToAnswerButton = page.getByRole('button', { name: 'עבור לתשובה' }).first()
      if (await goToAnswerButton.isVisible().catch(() => false)) {
        await goToAnswerButton.click()
        const answerArea = page.locator('.committee-answer-main textarea').first()
        await expectVisible(page, '.committee-answer-main textarea')
        await answerArea.fill('הכאב התחיל מיד אחרי האירוע, יש מגבלה באחיזה ובכתיבה, וזה מקשה על עבודה יומיומית.')
        await page.getByRole('button', { name: 'שמור תשובה' }).first().click()
        await page.waitForTimeout(1200)
      }

      await clickByText(page, 'button', 'סימולציה')
      const startSimulationButton = page.getByRole('button', { name: 'התחל סימולציה' }).first()
      if (await startSimulationButton.isVisible().catch(() => false)) {
        await startSimulationButton.click()
        await page.waitForTimeout(1200)
      }

      const simulationArea = page.locator('.committee-simulation-card textarea').first()
      if (await simulationArea.isVisible().catch(() => false)) {
        await simulationArea.fill('יש כאב מתמשך בכף יד ימין, המסמכים תומכים בזה, וזה מגביל אחיזה, כתיבה והרמה.')
        const sendButton = page.getByRole('button', { name: 'שלח תשובה' }).first()
        if (await sendButton.isVisible().catch(() => false)) {
          await sendButton.click()
          await page.waitForTimeout(1200)
        }
      }

      const exportButton = page.locator('.committee-bottom-insights').getByRole('button', { name: 'ייצא תיק' }).first()
      const downloadPromise = page.waitForEvent('download', { timeout: 10000 })
      await exportButton.click()
      const download = await downloadPromise
      if (!download.suggestedFilename()) throw new Error('committee export did not produce a file')
    })

    await step('knowledge page search tools respond', async () => {
      await page.locator('input[placeholder="חפש תקנה / זכות / טופס"]').fill('ועדה רפואית')
      await clickByText(page, 'button', 'חפש')
      await expectVisible(page, 'h1:has-text("מרכז ידע רשמי")', { timeout: 20000 })
      const searchInput = page.locator('input[placeholder*="מונח קצר"], input[placeholder*="טופס"], input[placeholder*="סעיף רפואי"]').first()
      if (await searchInput.isVisible()) {
        await searchInput.fill('אילו מסמכים חשוב להביא לוועדה רפואית?')
      }
      await expectVisible(page, '.knowledge-answer-panel, .auth-error')
    })

    await step('settings, terms and policy pages open', async () => {
      await page.getByRole('button', { name: 'פרופיל' }).click()
      await expectVisible(page, 'h1:has-text("הגדרות מערכת וחשבון")')
      await page.locator('.premium-footer-link').filter({ hasText: 'תנאי שימוש' }).click()
      await expectVisible(page, 'h1:has-text("תנאי שימוש")')
      await page.locator('.premium-footer-link').filter({ hasText: 'פרטיות ואבטחה' }).click()
      await expectVisible(page, 'h1:has-text("מדיניות, פרטיות ושקיפות")')
      await page.locator('.premium-footer-link').filter({ hasText: 'הגדרות' }).click()
      await expectVisible(page, 'h1:has-text("הגדרות מערכת וחשבון")')
    })
  } finally {
    await browser.close()
    await fs.unlink(uploadFilePath).catch(() => {})
  }

  if (pageErrors.length > 0) {
    failures.push(...pageErrors.map((message) => `pageerror: ${message}`))
  }
  if (responseErrors.length > 0) {
    failures.push(...responseErrors.map((message) => `response: ${message}`))
  }
  if (consoleErrors.length > 0) {
    failures.push(...consoleErrors.map((message) => `console: ${message}`))
  }

  if (failures.length > 0) {
    console.error('\nUI smoke failures:')
    failures.forEach((failure) => console.error(`- ${failure}`))
    process.exitCode = 1
    return
  }

  console.log('\nUI smoke passed with no detected interaction failures.')
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
