import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

const badgeVariants = cva(
  "group/badge inline-flex h-[23px] w-fit shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-full border border-transparent px-2.5 py-0.5 text-[11.5px] leading-none font-semibold whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/35 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default:
          "bg-tonal border-tonal-border text-tonal-foreground [a]:hover:bg-tonal-hover",
        rose:
          "bg-tonal border-tonal-border text-tonal-foreground [a]:hover:bg-tonal-hover",
        primary:
          "bg-primary border-primary-hover text-primary-foreground [a]:hover:bg-primary-hover",
        secondary:
          "bg-neutral border-neutral-border text-neutral-foreground [a]:hover:bg-secondary-hover",
        neutral:
          "bg-neutral border-neutral-border text-neutral-foreground [a]:hover:bg-secondary-hover",
        success:
          "bg-success-soft border-success-border text-success-foreground [a]:hover:bg-success-soft-hover",
        sage:
          "bg-success-soft border-success-border text-success-foreground [a]:hover:bg-success-soft-hover",
        warning:
          "bg-warning-soft border-warning-border text-warning-foreground [a]:hover:bg-warning-hover",
        butter:
          "bg-warning-soft border-warning-border text-warning-foreground [a]:hover:bg-warning-hover",
        info:
          "bg-info-soft border-info-border text-info-foreground [a]:hover:bg-info-hover",
        mist:
          "bg-info-soft border-info-border text-info-foreground [a]:hover:bg-info-hover",
        destructive:
          "bg-danger-soft border-danger-border text-danger-foreground focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-danger-soft-hover",
        outline:
          "bg-card border-border-strong text-foreground [a]:hover:bg-surface-muted",
        ghost:
          "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground dark:hover:bg-muted/50",
        link: "border-transparent text-primary-link underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
