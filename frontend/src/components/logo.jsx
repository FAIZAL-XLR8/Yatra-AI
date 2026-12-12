import React from 'react'
import { Link } from 'react-router-dom'
import { cn } from '../lib/utils'

export function Logo({ className = '', compact = false }) {
  return (
    <Link to="/" className={cn('group flex items-center gap-2.5 outline-none', className)}>
      <span className="relative flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm transition-transform duration-200 group-hover:scale-105">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-5 transition-transform duration-300 group-hover:-rotate-12"
          aria-hidden="true"
        >
          <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
        </svg>
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-serif text-2xl tracking-tight text-foreground">
            Yatra<span className="text-primary italic">.ai</span>
          </span>
          <span className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">
            AI Journey Engine
          </span>
        </span>
      )}
    </Link>
  )
}
