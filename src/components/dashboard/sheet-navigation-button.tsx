'use client'

import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { useRouter } from 'next/navigation'

type SheetNavigationButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  href: string
  children: ReactNode
}

/** Navigates to a route that opens its target Sheet from URL query state. */
export function SheetNavigationButton({
  href,
  children,
  type = 'button',
  onClick,
  ...props
}: SheetNavigationButtonProps) {
  const router = useRouter()

  return (
    <button
      {...props}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) router.push(href)
      }}
      type={type}
    >
      {children}
    </button>
  )
}
