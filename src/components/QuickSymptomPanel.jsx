const QUICK_SYMPTOMS = ['כאב', 'נימול', 'חולשה', 'הגבלה']
const QUICK_TIMES = [
  { id: 'now', label: 'עכשיו' },
  { id: 'today', label: 'היום' },
  { id: 'recurring', label: 'חוזר כבר כמה ימים' },
]
const QUICK_COMPARE = [
  { id: 'same', label: 'כמו אתמול' },
  { id: 'worse', label: 'החמיר' },
  { id: 'better', label: 'השתפר' },
  { id: 'new', label: 'חדש' },
]

export default function QuickSymptomPanel({
  symptomType = 'כאב',
  severity = 5,
  timeScope = 'today',
  compareMode = 'new',
  onSymptomChange,
  onSeverityChange,
  onTimeChange,
  onCompareChange,
  onSave,
  saving = false,
}) {
  return (
    <section className="floating-quick-panel">
      <div className="floating-chip-row">
        {QUICK_SYMPTOMS.map((option) => (
          <button
            key={option}
            type="button"
            className={symptomType === option ? 'wizard-chip is-active' : 'wizard-chip'}
            onClick={() => onSymptomChange?.(option)}
          >
            {option}
          </button>
        ))}
      </div>

      <div className="floating-severity-wrap">
        <div className="floating-severity-head">
          <span>עוצמה</span>
          <strong>{severity}/10</strong>
        </div>
        <input
          type="range"
          min="1"
          max="10"
          value={severity}
          onChange={(event) => onSeverityChange?.(Number(event.target.value) || 1)}
        />
      </div>

      <div className="floating-chip-row">
        {QUICK_TIMES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={timeScope === item.id ? 'wizard-chip is-active' : 'wizard-chip'}
            onClick={() => onTimeChange?.(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="floating-chip-row">
        {QUICK_COMPARE.map((item) => (
          <button
            key={item.id}
            type="button"
            className={compareMode === item.id ? 'wizard-chip is-active' : 'wizard-chip'}
            onClick={() => onCompareChange?.(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <button type="button" className="auth-primary-cta floating-save-btn" onClick={() => onSave?.()} disabled={saving}>
        {saving ? 'שומר...' : 'שמור דיווח'}
      </button>
    </section>
  )
}
