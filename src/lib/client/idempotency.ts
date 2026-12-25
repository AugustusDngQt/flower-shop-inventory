import { createUUID } from '@/lib/client/uuid'
import type { FormEvent } from 'react'

export function ensureIdempotencyKey(event: FormEvent<HTMLFormElement>) {
  const field = event.currentTarget.elements.namedItem('idempotency_key')
  if (field instanceof HTMLInputElement && !field.value) {
    field.value = createUUID()
  }
}
