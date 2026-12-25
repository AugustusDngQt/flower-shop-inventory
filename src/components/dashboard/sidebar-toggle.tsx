'use client'

import { useState } from 'react'
import { PanelLeft } from 'lucide-react'

export function SidebarToggle() {
  const [collapsed, setCollapsed] = useState(false)

  function toggleSidebar() {
    const nextCollapsed = !collapsed
    const shell = document.querySelector('.garden-shell')
    if (nextCollapsed) shell?.setAttribute('data-sidebar-collapsed', 'true')
    else shell?.removeAttribute('data-sidebar-collapsed')
    setCollapsed(nextCollapsed)
  }

  return (
    <button
      aria-expanded={!collapsed}
      aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
      className="sidebar-toggle"
      onClick={toggleSidebar}
      title={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
      type="button"
    >
      <PanelLeft aria-hidden="true" size={19} />
    </button>
  )
}
