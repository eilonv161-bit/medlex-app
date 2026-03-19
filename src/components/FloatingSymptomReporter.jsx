import { useMemo, useState } from 'react'
import MiniBodyMap from './MiniBodyMap.jsx'
import QuickSymptomPanel from './QuickSymptomPanel.jsx'

const EXTRA_FREQUENCY_OPTIONS = ['יומי', 'שבועי', 'לסירוגין', 'בהתקפים']
const EXTRA_TRIGGER_OPTIONS = ['תנועה', 'מאמץ', 'עמידה', 'הליכה', 'לחץ', 'קור', 'לילה']
const EXTRA_PAIN_TYPES = ['שורף', 'דוקר', 'לוחץ', 'מקרין']

export default function FloatingSymptomReporter({
  bodyImageSrc,
  bodyImageIsSplit,
  bodyImageFrameRatio,
  splitImageLeftByView,
  getHotspotsForView,
  getHotspotLabel,
  resolveBodyPart,
  onSaveReport,
}) {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState('front')
  const [selectedHotspotId, setSelectedHotspotId] = useState('')
  const [symptomType, setSymptomType] = useState('כאב')
  const [severity, setSeverity] = useState(5)
  const [timeScope, setTimeScope] = useState('today')
  const [compareMode, setCompareMode] = useState('new')
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [note, setNote] = useState('')
  const [trigger, setTrigger] = useState('')
  const [frequency, setFrequency] = useState('')
  const [extraPainType, setExtraPainType] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [successTick, setSuccessTick] = useState(0)

  const hotspots = useMemo(() => {
    if (typeof getHotspotsForView !== 'function') return []
    return getHotspotsForView(view)
  }, [getHotspotsForView, view])

  const selectedBodyPart = useMemo(() => {
    if (!selectedHotspotId) return ''
    if (typeof resolveBodyPart !== 'function') return ''
    return resolveBodyPart(selectedHotspotId, view) || ''
  }, [resolveBodyPart, selectedHotspotId, view])

  function resetMiniForm() {
    setSymptomType('כאב')
    setSeverity(5)
    setTimeScope('today')
    setCompareMode('new')
    setDetailsOpen(false)
    setNote('')
    setTrigger('')
    setFrequency('')
    setExtraPainType('')
    setError('')
  }

  async function handleSave() {
    if (!selectedHotspotId || !selectedBodyPart) {
      setError('בחר אזור בגוף לפני שמירה.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await onSaveReport?.({
        hotspotId: selectedHotspotId,
        view,
        bodyPart: selectedBodyPart,
        symptomType,
        severity,
        timeScope,
        compareMode,
        note,
        trigger,
        frequency,
        extraPainType,
      })
      setSuccessTick((prev) => prev + 1)
      resetMiniForm()
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שמירת הדיווח נכשלה. נסה/י שוב.')
    } finally {
      setSaving(false)
    }
  }

  const miniButtonImageClassName = bodyImageIsSplit ? 'floating-trigger-image is-split' : 'floating-trigger-image'

  return (
    <>
      <button type="button" className="floating-reporter-trigger" onClick={() => setOpen((prev) => !prev)} aria-label="דיווח מהיר">
        <span className="floating-trigger-ring" aria-hidden="true">
          <img className={miniButtonImageClassName} src={bodyImageSrc} alt="" />
        </span>
        {successTick > 0 ? <span className="floating-reporter-badge" aria-label="דיווח חדש">{successTick}</span> : null}
      </button>

      {open ? (
        <div className="floating-reporter-overlay" role="presentation" onClick={() => setOpen(false)}>
          <section className="floating-reporter-panel" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <header className="floating-reporter-head">
              <div>
                <h3>דיווח מהיר</h3>
                <p>עדכון כאב/תחושה תוך כמה שניות</p>
              </div>
              <button type="button" className="premium-drawer-close" onClick={() => setOpen(false)}>
                סגור
              </button>
            </header>

            <div className="floating-view-toggle" role="tablist" aria-label="צד גוף">
              <button
                type="button"
                role="tab"
                aria-selected={view === 'front'}
                className={view === 'front' ? 'viewer-primary-action is-active' : 'viewer-primary-action'}
                onClick={() => setView('front')}
              >
                קדמי
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === 'back'}
                className={view === 'back' ? 'viewer-primary-action is-active' : 'viewer-primary-action'}
                onClick={() => setView('back')}
              >
                אחורי
              </button>
            </div>

            <MiniBodyMap
              view={view}
              imageSrc={bodyImageSrc}
              isSplit={bodyImageIsSplit}
              frameRatio={bodyImageFrameRatio}
              splitImageLeftByView={splitImageLeftByView}
              hotspots={hotspots}
              selectedHotspotId={selectedHotspotId}
              onSelectHotspot={(spot) => setSelectedHotspotId(spot.id)}
              getHotspotLabel={getHotspotLabel}
            />

            <p className="floating-selected-area">
              <strong>אזור:</strong> {selectedBodyPart || 'לא נבחר'}
            </p>

            <QuickSymptomPanel
              symptomType={symptomType}
              severity={severity}
              timeScope={timeScope}
              compareMode={compareMode}
              onSymptomChange={setSymptomType}
              onSeverityChange={setSeverity}
              onTimeChange={setTimeScope}
              onCompareChange={setCompareMode}
              onSave={handleSave}
              saving={saving}
            />

            <button type="button" className="floating-details-link" onClick={() => setDetailsOpen((prev) => !prev)}>
              הוסף פרטים
            </button>

            {detailsOpen ? (
              <section className="floating-extra-details">
                <label>
                  הערה קצרה
                  <input value={note} maxLength={140} onChange={(event) => setNote(event.target.value.slice(0, 140))} />
                </label>
                <label>
                  טריגר
                  <select value={trigger} onChange={(event) => setTrigger(event.target.value)}>
                    <option value="">בחר טריגר</option>
                    {EXTRA_TRIGGER_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  תדירות
                  <select value={frequency} onChange={(event) => setFrequency(event.target.value)}>
                    <option value="">בחר תדירות</option>
                    {EXTRA_FREQUENCY_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  סוג כאב נוסף
                  <select value={extraPainType} onChange={(event) => setExtraPainType(event.target.value)}>
                    <option value="">ללא</option>
                    {EXTRA_PAIN_TYPES.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
              </section>
            ) : null}

            {error ? <p className="auth-error">{error}</p> : null}
          </section>
        </div>
      ) : null}
    </>
  )
}
