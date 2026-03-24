import React from 'react'

export default function PremiumShell({
  className = '',
  dir = 'rtl',
  headerBrand,
  headerKpis,
  headerActions,
  layoutClassName = '',
  mobileBackdrop,
  stepRail,
  sidebar,
  topBar,
  alertBar,
  syncBar,
  guidance,
  children,
  aiDock,
  mobileNav,
  footer,
}) {
  return (
    <div className={className} dir={dir}>
      <header className="premium-header">
        <div className="premium-header-brand">{headerBrand}</div>
        <div className="premium-header-kpis">{headerKpis}</div>
        <div className="premium-header-actions">{headerActions}</div>
      </header>

      <div className={layoutClassName}>
        {mobileBackdrop}

        <section className="premium-content">
          {topBar}
          {alertBar}
          {syncBar}
          {guidance}
          {children}
        </section>

        {stepRail}
        {sidebar}
      </div>

      {aiDock}
      {mobileNav}
      {footer}
    </div>
  )
}
