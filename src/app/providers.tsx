import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Toaster } from "@/components/ui/sonner"
import { LembarProvider } from "@/features/lembar"
import {
  applyTheme,
  DARK_THEME,
  hasExplicitTheme,
  LIGHT_THEME,
  readStoredTheme,
  resolveTheme,
  writeStoredTheme,
  type ThemeMode,
} from "@/lib/theme"
import { createDbClient } from "@/services/db/db"
import { createSyncManager } from "@/services/sync/sync"

export interface SafeStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface ServicesContextValue {
  dbClient: ReturnType<typeof createDbClient>
  syncManager: ReturnType<typeof createSyncManager>
  storage: SafeStorage
  ensureDb: () => Promise<unknown>
}

interface ThemeContextValue {
  theme: ThemeMode
  toggleTheme: () => void
}

const ServicesContext = createContext<ServicesContextValue | null>(null)
const ThemeContext = createContext<ThemeContextValue | null>(null)

function createSafeStorage(): SafeStorage {
  return {
    getItem: (key) => {
      try {
        return localStorage.getItem(key)
      } catch {
        return null
      }
    },
    setItem: (key, value) => {
      try {
        localStorage.setItem(key, value)
      } catch {
        // Abaikan bila localStorage diblokir atau penuh.
      }
    },
    removeItem: (key) => {
      try {
        localStorage.removeItem(key)
      } catch {
        // Abaikan bila localStorage diblokir.
      }
    },
  }
}

export function AppProviders({ children }: { children: ReactNode }) {
  const storage = useMemo(() => createSafeStorage(), [])
  const dbClient = useMemo(() => createDbClient(), [])
  const syncManager = useMemo(() => createSyncManager(), [])
  const ensureDb = useCallback(
    () => (dbClient.isReady() ? Promise.resolve() : syncManager.openDatabase(dbClient)),
    [dbClient, syncManager],
  )

  const initialStored = readStoredTheme(storage)
  const hasExplicitChoice = useRef(hasExplicitTheme(initialStored))
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const prefersDark =
      typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-color-scheme: dark)")?.matches)
    return resolveTheme({ stored: initialStored, prefersDark })
  })

  useEffect(() => {
    applyTheme(document, theme)
  }, [theme])

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)")
    if (!media) return
    const onChange = (event: MediaQueryListEvent) => {
      if (hasExplicitChoice.current) return
      setTheme(resolveTheme({ stored: null, prefersDark: event.matches }))
    }
    media.addEventListener("change", onChange)
    return () => media.removeEventListener("change", onChange)
  }, [])

  const toggleTheme = useCallback(() => {
    hasExplicitChoice.current = true
    setTheme((prev) => {
      const next = prev === DARK_THEME ? LIGHT_THEME : DARK_THEME
      writeStoredTheme(storage, next)
      return next
    })
  }, [storage])

  const servicesValue = useMemo<ServicesContextValue>(
    () => ({ dbClient, syncManager, storage, ensureDb }),
    [dbClient, syncManager, storage, ensureDb],
  )

  const themeValue = useMemo<ThemeContextValue>(
    () => ({ theme, toggleTheme }),
    [theme, toggleTheme],
  )

  return (
    <ServicesContext.Provider value={servicesValue}>
      <ThemeContext.Provider value={themeValue}>
        <LembarProvider>{children}</LembarProvider>
        <Toaster theme={theme} />
      </ThemeContext.Provider>
    </ServicesContext.Provider>
  )
}

export function useServices(): ServicesContextValue {
  const ctx = useContext(ServicesContext)
  if (!ctx) throw new Error("useServices harus dipanggil di dalam AppProviders")
  return ctx
}

export function useThemeMode(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error("useThemeMode harus dipanggil di dalam AppProviders")
  return ctx
}
