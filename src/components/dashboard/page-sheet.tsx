'use client'

import type { ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { cn } from 'cn'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'

export function PageSheet({
  open,
  title,
  description,
  eyebrow,
  closeHref,
  onClose,
  side = 'right',
  className,
  children,
}: {
  open: boolean
  title: string
  description: string
  eyebrow: string
  closeHref?: string
  onClose?: () => void
  side?: 'top' | 'right' | 'bottom' | 'left'
  className?: string
  children: ReactNode
}) {
  const router = useRouter()

  return (
    <Sheet
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          if (onClose) onClose()
          else if (closeHref) router.replace(closeHref, { scroll: false })
        }
      }}
      open={open}
    >
      <SheetContent className={cn('page-sheet', className)} showCloseButton side={side}>
        <SheetHeader className="page-sheet-header">
          <p className="eyebrow">{eyebrow}</p>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className="page-sheet-body">{children}</div>
      </SheetContent>
    </Sheet>
  )
}
