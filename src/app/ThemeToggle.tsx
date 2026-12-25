import { MoonIcon, SunIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useThemeMode } from "@/app/providers"
import { DARK_THEME } from "@/lib/theme"

export function ThemeToggle() {
  const { theme, toggleTheme } = useThemeMode()
  const isDark = theme === DARK_THEME

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      data-role="theme-toggle"
      aria-label="Ubah tema gelap atau terang"
      title="Ubah tema gelap atau terang"
      aria-pressed={isDark}
      onClick={toggleTheme}
    >
      {isDark ? <MoonIcon aria-hidden="true" /> : <SunIcon aria-hidden="true" />}
    </Button>
  )
}
