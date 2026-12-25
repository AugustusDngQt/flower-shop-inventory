import type { ReactNode } from 'react'

export function PageTitle({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string
  title: ReactNode
  description: string
  action?: ReactNode
}) {
  return (
    <section className="garden-page-title">
      <div className="garden-page-copy">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="welcome-copy">{description}</p>
      </div>
      {action ? <div className="garden-page-action">{action}</div> : null}
    </section>
  )
}
