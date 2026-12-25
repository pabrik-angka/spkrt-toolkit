import { Toaster as Sonner, toast, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"
import type { ToastSpec } from "@/lib/toast-spec"

const Toaster = ({ theme = "light", ...props }: ToasterProps) => {
  return (
    <Sonner
      theme={theme}
      position="top-center"
      duration={2000}
      visibleToasts={1}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4 text-success" />,
        info: <InfoIcon className="size-4 text-primary" />,
        warning: <TriangleAlertIcon className="size-4 text-warning" />,
        error: <OctagonXIcon className="size-4 text-destructive" />,
        loading: <Loader2Icon className="size-4 animate-spin motion-reduce:animate-none" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...props}
    />
  )
}

/** Menampilkan satu toast aplikasi atas-tengah berdurasi 2000 ms dengan data-role="app-toast". */
function showAppToast(spec: ToastSpec) {
  const message = <span data-role="app-toast">{spec.text}</span>
  const options = { id: "app-toast", duration: 2000 }
  if (spec.variant === "success") return toast.success(message, options)
  if (spec.variant === "warning") return toast.warning(message, options)
  return toast.error(message, options)
}

export { Toaster, showAppToast }
