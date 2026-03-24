import React from 'react'
import { AlertTriangle, CheckCircle2, PanelRightOpen, X } from 'lucide-react'

export default function PremiumCaseDrawer({
  open = false,
  title,
  userName,
  userEmail,
  trackLabel,
  stageLabel,
  readinessPercent = 0,
  readinessMeta = '',
  steps = [],
  attentionItems = [],
  onToggle,
  onClose,
  isMobile = false,
}) {
  const visibleAttentionItems = attentionItems.filter(Boolean).slice(0, 3)

  return (
    <>
      {!open ? (
        <button
          type="button"
          className="premium-case-drawer-toggle"
          aria-label={open ? 'סגור סטטוס תיק' : 'פתח סטטוס תיק'}
          aria-expanded={open}
          onClick={onToggle}
        >
          <PanelRightOpen size={18} strokeWidth={2} />
          <span className="premium-case-drawer-toggle-label">{isMobile ? 'תיק' : 'זרימת התיק'}</span>
        </button>
      ) : null}

      {open ? (
        <button
          type="button"
          className="premium-case-drawer-backdrop"
          aria-label="סגור חלונית תיק"
          onClick={onClose}
        />
      ) : null}

      <aside
        className={open ? 'premium-case-drawer is-open' : 'premium-case-drawer'}
        aria-hidden={open ? 'false' : 'true'}
        aria-label={title}
      >
        <div className="premium-case-drawer-head">
          <div className="premium-case-drawer-heading">
            <strong>{title}</strong>
            <span className="premium-case-drawer-kicker">מעקב חכם אחר שלבי התיק</span>
          </div>
          <button
            type="button"
            className="premium-case-drawer-close"
            onClick={onClose}
            aria-label="סגור חלונית תיק"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>

        <section className="premium-case-drawer-card premium-case-drawer-summary">
          <strong>{userName}</strong>
          <span>{userEmail}</span>
          <small>{trackLabel} · {stageLabel}</small>
        </section>

        <section className="premium-case-drawer-card premium-case-drawer-progress-card">
          <div className="premium-case-drawer-progress-head">
            <strong>מוכנות התיק</strong>
            <span>{readinessPercent}%</span>
          </div>
          <div className="premium-case-drawer-progress-track" aria-hidden="true">
            <div
              className="premium-case-drawer-progress-fill"
              style={{ width: `${Math.max(0, Math.min(100, readinessPercent))}%` }}
            />
          </div>
          <small>{readinessMeta}</small>
        </section>

        <section className="premium-case-drawer-card premium-case-drawer-steps-card">
          <div className="premium-case-drawer-section-head">
            <strong>שלבי התיק</strong>
          </div>
          <div className="premium-case-drawer-steps">
            {steps.map((step, index) => {
              const stepIndex = String(index + 1).padStart(2, '0')
              return (
                <div
                  key={step.id}
                  className={[
                    'premium-case-drawer-step',
                    step.active ? 'is-active' : '',
                    step.completed ? 'is-complete' : '',
                    step.locked ? 'is-locked' : '',
                  ].filter(Boolean).join(' ')}
                >
                  <span className="premium-case-drawer-step-copy">
                    <strong>{step.label}</strong>
                    <small>{step.description}</small>
                  </span>
                  <span className="premium-case-drawer-step-meta">
                    {step.completed ? (
                      <span className="premium-case-drawer-step-dot is-complete" aria-hidden="true">
                        <CheckCircle2 size={14} strokeWidth={2} />
                      </span>
                    ) : step.active ? (
                      <span className="premium-case-drawer-step-dot is-active" aria-hidden="true" />
                    ) : null}
                    <span className="premium-case-drawer-step-pill">{stepIndex}</span>
                  </span>
                </div>
              )
            })}
          </div>
        </section>

        {visibleAttentionItems.length > 0 ? (
          <section className="premium-case-drawer-card premium-case-drawer-alerts-card">
            <div className="premium-case-drawer-section-head">
              <strong>דורש תשומת לב</strong>
            </div>
            <div className="premium-case-drawer-alerts">
              {visibleAttentionItems.map((item, index) => (
                <div key={`${item}-${index}`} className="premium-case-drawer-alert">
                  <AlertTriangle size={16} strokeWidth={2} />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </aside>
    </>
  )
}
