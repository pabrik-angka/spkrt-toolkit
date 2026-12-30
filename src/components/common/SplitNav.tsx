import type * as React from "react"
import { cn } from "@/lib/utils"

export interface SplitNavItem<T extends string = string> {
  value: T
  label: string
  buttonProps?: Omit<React.ComponentProps<"button">, "type" | "aria-pressed" | "onClick"> &
    Record<`data-${string}`, string | undefined>
}

export interface SplitNavProps<T extends string = string> {
  items: readonly SplitNavItem<T>[]
  value: T
  onSelect: (value: T) => void
  className?: string
  "data-role"?: string
  "aria-labelledby"?: string
  "aria-label"?: string
}

/**
 * Navigasi tombol terpisah (efek belah pada item aktif).
 * Dibuat di src/components/common/ karena shadcn/ui ToggleGroup tidak memiliki efek belah,
 * sedangkan KokonutUI morphic-navbar ditujukan untuk Next.js Link, tinggi 36 px, warna dipatok, dan bisa digeser (.rules/ui.md).
 */
export function SplitNav<T extends string = string>({
  items,
  value,
  onSelect,
  className,
  "data-role": dataRole,
  "aria-labelledby": ariaLabelledby,
  "aria-label": ariaLabel,
}: SplitNavProps<T>) {
  const activeIdx = items.findIndex((item) => item.value === value)

  return (
    <div
      role="group"
      data-role={dataRole}
      aria-labelledby={ariaLabelledby}
      aria-label={ariaLabel}
      className={cn("grid w-full auto-cols-fr grid-flow-col px-2.5 select-none", className)}
    >
      {items.map((item, index) => {
        const isActive = index === activeIdx
        const leftOpen = isActive || index === 0 || index - 1 === activeIdx
        const rightOpen = isActive || index === items.length - 1 || index + 1 === activeIdx
        const shiftClass =
          activeIdx === -1
            ? ""
            : index < activeIdx
              ? "-translate-x-2"
              : index > activeIdx
                ? "translate-x-2"
                : "translate-x-0"

        const radiusClass =
          leftOpen && rightOpen
            ? "rounded-lg"
            : leftOpen
              ? "rounded-l-lg rounded-r-none"
              : rightOpen
                ? "rounded-r-lg rounded-l-none"
                : "rounded-none"

        const { className: itemClassName, ...restButtonProps } = item.buttonProps ?? {}

        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelect(item.value)}
            className={cn(
              "relative min-h-11 px-2 text-sm font-medium outline-none select-none",
              "transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
              "focus-visible:z-10 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
              shiftClass,
              radiusClass,
              isActive
                ? "border border-primary bg-primary font-semibold text-primary-foreground"
                : cn(
                    "border-y border-l border-border bg-muted text-foreground hover:bg-accent",
                    rightOpen && "border-r",
                  ),
              itemClassName,
            )}
            {...restButtonProps}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}
