import { AnimatedThemeToggler } from "@/components/ui/animated-theme-toggler"
import { buttonVariants } from "@/components/ui/button"
import { useThemeMode } from "@/app/providers"

export function ThemeToggle() {
  const { theme, toggleTheme } = useThemeMode()

  return (
    <AnimatedThemeToggler
      theme={theme}
      onThemeChange={toggleTheme}
      variant="circle"
      duration={400}
      className={buttonVariants({ variant: "outline", size: "icon", className: "rounded-full" })}
      data-role="theme-toggle"
      aria-label="Ubah tema gelap atau terang"
      title="Ubah tema gelap atau terang"
    />
  )
}
