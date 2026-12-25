'use client'

import { useEffect, useRef } from 'react'
import { Search } from 'lucide-react'

export function DashboardSearch() {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        inputRef.current?.focus()
      }
    }

    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])

  return (
    <form action="/inventory" className="topbar-search" role="search">
      <Search aria-hidden="true" size={18} />
      <input aria-keyshortcuts="Meta+K Control+K" aria-label="Tìm kiếm trong kho" name="q" placeholder="Tìm kiếm" ref={inputRef} type="search" />
      <kbd aria-hidden="true" className="topbar-search-shortcut">⌘ K</kbd>
    </form>
  )
}
