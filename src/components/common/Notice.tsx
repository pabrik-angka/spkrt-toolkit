// Pesan menetap di halaman atau sheet (D-116, .rules/ui.md). Pembungkus tipis Alert: shadcn tidak menyediakan
// pasangan tingkat, ikon, role, dan aksi ini sebagai satu komponen.
import type { ComponentProps, JSX } from "react"
import { InfoIcon, OctagonXIcon, TriangleAlertIcon } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

const LEVELS = {
  error: { variant: "destructive", role: "alert", Icon: OctagonXIcon },
  warning: { variant: "warning", role: "status", Icon: TriangleAlertIcon },
  info: { variant: "default", role: "status", Icon: InfoIcon },
} as const

export type NoticeProps = Omit<ComponentProps<typeof Alert>, "variant" | "title"> & {
  level: keyof typeof LEVELS
  title: string
  action?: { label: string; onClick: () => void; dataRole?: string }
}

export function Notice({ level, title, action, children, ...props }: NoticeProps): JSX.Element {
  const { variant, role, Icon } = LEVELS[level]
  return (
    <Alert role={role} variant={variant} data-variant={variant} {...props}>
      <Icon aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      {children ? <AlertDescription>{children}</AlertDescription> : null}
      {action ? (
        <Button
          type="button"
          variant="outline"
          data-role={action.dataRole}
          className="col-start-2 mt-2 min-h-11 justify-self-start"
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      ) : null}
    </Alert>
  )
}
