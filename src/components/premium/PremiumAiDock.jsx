import React from 'react'
import { Sparkles, ArrowUpLeft, Bot } from 'lucide-react'

export default function PremiumAiDock({
  title,
  subtitle,
  items = [],
  primaryLabel,
  onPrimaryAction,
  secondaryLabel,
  onSecondaryAction,
}) {
  const visibleItems = items.filter(Boolean).slice(0, 3)

  return (
    <aside className="premium-ai-dock" aria-label={title}>
      <div className="premium-ai-dock-head">
        <div className="premium-ai-dock-badge">
          <Bot size={16} strokeWidth={2.2} />
          <span>AI Guide</span>
        </div>
        <Sparkles size={16} strokeWidth={2.2} />
      </div>

      <div className="premium-ai-dock-copy">
        <strong>{title}</strong>
        <p>{subtitle}</p>
      </div>

      <ul className="premium-ai-dock-list">
        {visibleItems.length > 0 ? (
          visibleItems.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)
        ) : (
          <li>כרגע אין חסם קריטי. אפשר להמשיך בתהליך.</li>
        )}
      </ul>

      <div className="premium-ai-dock-actions">
        <button type="button" className="auth-primary-cta premium-ai-dock-primary" onClick={onPrimaryAction}>
          {primaryLabel}
        </button>
        {secondaryLabel ? (
          <button type="button" className="premium-ai-dock-secondary" onClick={onSecondaryAction}>
            <ArrowUpLeft size={14} strokeWidth={2.2} />
            <span>{secondaryLabel}</span>
          </button>
        ) : null}
      </div>
    </aside>
  )
}
