'use client'

import type { ReactNode } from 'react'
import { ensureIdempotencyKey } from '@/lib/client/idempotency'

export function IdempotentForm({
  action,
  children,
  className,
}: {
  action: (formData: FormData) => void | Promise<void>
  children: ReactNode
  className?: string
}) {
  return (
    <form action={action} className={className} onSubmitCapture={ensureIdempotencyKey}>
      <input name="idempotency_key" type="hidden" defaultValue="" />
      {children}
    </form>
  )
}
