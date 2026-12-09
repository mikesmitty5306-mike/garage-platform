'use client'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

export function MobileMenu({ children }: { children: ReactNode }) {
  return (
    <details key={usePathname()} className="mobile-menu">
      <summary>Menu</summary>
      {children}
    </details>
  )
}
