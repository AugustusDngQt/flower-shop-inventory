'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react'
import {
  DEFAULT_THEME_ID,
  isThemeId,
  THEME_STORAGE_KEY,
  themeRegistry,
  type ThemeId,
} from '@/lib/themes/registry'

type ThemeContextValue = {
  themeId: ThemeId
  setTheme: (themeId: ThemeId) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)
const THEME_CHANGE_EVENT = 'flower-shop-theme-change'

function subscribeToTheme(listener: () => void) {
  window.addEventListener(THEME_CHANGE_EVENT, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}

function getSavedTheme(): ThemeId {
  try {
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY)
    return savedTheme && isThemeId(savedTheme) ? savedTheme : DEFAULT_THEME_ID
  } catch {
    return DEFAULT_THEME_ID
  }
}

function getThemeVariables(themeId: ThemeId): CSSProperties {
  const { tokens } = themeRegistry[themeId]

  return {
    '--theme-background': tokens.background,
    '--theme-surface': tokens.surface,
    '--theme-surface-muted': tokens.surfaceMuted,
    '--theme-foreground': tokens.foreground,
    '--theme-foreground-muted': tokens.foregroundMuted,
    '--theme-border': tokens.border,
    '--theme-border-strong': tokens.borderStrong,
    '--theme-primary': tokens.primary,
    '--theme-primary-hover': tokens.primaryHover,
    '--theme-primary-link': tokens.primaryLink,
    '--theme-primary-soft': tokens.primarySoft,
    '--theme-on-primary': tokens.onPrimary,
    '--theme-tonal': tokens.tonal,
    '--theme-tonal-hover': tokens.tonalHover,
    '--theme-tonal-foreground': tokens.tonalForeground,
    '--theme-tonal-border': tokens.tonalBorder,
    '--theme-secondary': tokens.secondary,
    '--theme-secondary-hover': tokens.secondaryHover,
    '--theme-secondary-border': tokens.secondaryBorder,
    '--theme-accent': tokens.accent,
    '--theme-success': tokens.success,
    '--theme-success-hover': tokens.successHover,
    '--theme-success-soft': tokens.successSoft,
    '--theme-success-soft-hover': tokens.successSoftHover,
    '--theme-success-foreground': tokens.successForeground,
    '--theme-success-border': tokens.successBorder,
    '--theme-warning': tokens.warning,
    '--theme-warning-soft': tokens.warningSoft,
    '--theme-warning-hover': tokens.warningHover,
    '--theme-warning-foreground': tokens.warningForeground,
    '--theme-warning-border': tokens.warningBorder,
    '--theme-info': tokens.info,
    '--theme-info-soft': tokens.infoSoft,
    '--theme-info-hover': tokens.infoHover,
    '--theme-info-foreground': tokens.infoForeground,
    '--theme-info-border': tokens.infoBorder,
    '--theme-danger': tokens.danger,
    '--theme-danger-hover': tokens.dangerHover,
    '--theme-danger-soft': tokens.dangerSoft,
    '--theme-danger-soft-hover': tokens.dangerSoftHover,
    '--theme-danger-foreground': tokens.dangerForeground,
    '--theme-danger-border': tokens.dangerBorder,
    '--theme-neutral': tokens.neutral,
    '--theme-neutral-foreground': tokens.neutralForeground,
    '--theme-neutral-border': tokens.neutralBorder,
    '--theme-sidebar': tokens.sidebar,
  } as CSSProperties
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const themeId = useSyncExternalStore(subscribeToTheme, getSavedTheme, () => DEFAULT_THEME_ID)

  const setTheme = useCallback((nextThemeId: ThemeId) => {
    window.localStorage.setItem(THEME_STORAGE_KEY, nextThemeId)
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT))
  }, [])

  const contextValue = useMemo(() => ({ themeId, setTheme }), [themeId, setTheme])
  const variables = useMemo(() => getThemeVariables(themeId), [themeId])

  useEffect(() => {
    const root = document.documentElement

    for (const [name, value] of Object.entries(variables)) {
      root.style.setProperty(name, String(value))
    }
  }, [variables])

  return (
    <ThemeContext.Provider value={contextValue}>
      <div className="theme-root" data-theme={themeId} style={variables}>
        {children}
      </div>
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used inside ThemeProvider')
  return context
}
