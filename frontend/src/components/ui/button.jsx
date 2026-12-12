import React from 'react'
import { cn } from '../../lib/utils'

export function buttonVariants({ variant = 'default', size = 'default', className = '' } = {}) {
  const base =
    'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50'

  const variants = {
    default: 'bg-primary text-primary-foreground hover:brightness-110 shadow-sm',
    primary: 'bg-primary text-primary-foreground hover:brightness-110 shadow-sm',
    outline: 'border border-border bg-transparent hover:bg-secondary text-foreground',
    secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
    ghost: 'hover:bg-secondary hover:text-foreground text-muted-foreground',
    destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
  }

  const sizes = {
    default: 'h-10 px-4 py-2 text-sm',
    sm: 'h-8 rounded-lg px-3 text-xs',
    lg: 'h-12 rounded-2xl px-6 text-base',
    icon: 'size-9 rounded-xl',
  }

  return cn(base, variants[variant] || variants.default, sizes[size] || sizes.default, className)
}

export function Button({
  className,
  variant = 'default',
  size = 'default',
  disabled,
  children,
  ...props
}) {
  return (
    <button
      className={buttonVariants({ variant, size, className })}
      disabled={disabled}
      {...props}
    >
      {children}
    </button>
  )
}
