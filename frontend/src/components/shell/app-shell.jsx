import React, { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  CalendarRange,
  Compass,
  Luggage,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Ticket,
  X,
  Sparkles,
  User,
} from 'lucide-react'
import { Logo } from '../logo'
import { useTrip } from '../../context/TripContext'
import { useAuth } from '../../context/AuthContext'
import { initialTrips } from '../../lib/data'
import { cn } from '../../lib/utils'

const nav = [
  { href: '/planner', label: 'AI Planner', icon: Plus },
  { href: '/trips', label: 'My Trips', icon: Luggage },
  { href: '/explore', label: 'Explore Destinations', icon: Compass },
  { href: '/itinerary', label: 'Itinerary View', icon: CalendarRange },
  { href: '/bookings', label: 'Bookings & Checkout', icon: Ticket },
  { href: '/settings', label: 'Settings', icon: Settings },
]

function SidebarContent({ collapsed, onNavigate }) {
  const location = useLocation()
  const { currentTrip } = useTrip()
  const { user, logout } = useAuth()

  return (
    <div className="flex h-full flex-col justify-between">
      <div>
        <nav aria-label="Main" className="flex flex-col gap-1 px-3">
          {nav.map(({ href, label, icon: Icon }) => {
            const active = location.pathname === href
            const isPrimary = href === '/planner'
            return (
              <Link
                key={href}
                to={href}
                onClick={onNavigate}
                title={collapsed ? label : undefined}
                className={cn(
                  'flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors',
                  collapsed && 'justify-center px-0',
                  isPrimary
                    ? 'mb-2 bg-foreground font-medium text-background hover:bg-foreground/90'
                    : active
                    ? 'bg-sidebar-accent font-medium text-foreground'
                    : 'text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground'
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {!collapsed && <span className="truncate">{label}</span>}
              </Link>
            )
          })}
        </nav>

        {!collapsed && (
          <div className="mt-6 px-3">
            <p className="px-3 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
              Recent journeys
            </p>
            <ul className="mt-2 flex flex-col gap-0.5">
              {currentTrip?.tripSpec?.destination && (
                <li>
                  <Link
                    to="/itinerary"
                    onClick={onNavigate}
                    className="flex items-center gap-2 truncate rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium text-primary transition-colors"
                  >
                    <Sparkles className="size-3.5 shrink-0" />
                    <span className="truncate">{currentTrip.tripSpec.destination}</span>
                  </Link>
                </li>
              )}
              {initialTrips.map((t) => (
                <li key={t.id}>
                  <Link
                    to="/itinerary"
                    onClick={onNavigate}
                    className="block truncate rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-foreground"
                  >
                    {t.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="border-t p-3">
        {currentTrip && (
          <div className={cn('mb-3 rounded-xl bg-secondary/80 p-3', collapsed && 'hidden')}>
            <span className="block text-[11px] font-medium text-muted-foreground uppercase">
              Current Session
            </span>
            <span className="mt-0.5 block truncate text-xs font-semibold text-primary">
              Status: {currentTrip.workflowStatus || 'INPUT_VALIDATED'}
            </span>
          </div>
        )}

        {!collapsed && (
          <div className="flex items-center justify-between px-1 py-1">
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background">
                {user?.name ? user.name.slice(0, 2).toUpperCase() : 'YA'}
              </span>
              <div className="min-w-0 text-sm">
                <p className="truncate font-medium">{user?.name || 'Guest Traveler'}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {user?.email || 'Not signed in'}
                </p>
              </div>
            </div>
            {user ? (
              <button
                type="button"
                onClick={logout}
                className="text-xs text-muted-foreground hover:text-destructive transition-colors shrink-0 ml-2"
                title="Log out"
              >
                Logout
              </button>
            ) : (
              <Link
                to="/login"
                className="text-xs font-medium text-primary hover:underline shrink-0 ml-2"
              >
                Sign in
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export function AppShell({ children }) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="flex h-dvh bg-background">
      <aside
        className={cn(
          'hidden shrink-0 flex-col border-r bg-sidebar transition-[width] duration-300 md:flex',
          collapsed ? 'w-[72px]' : 'w-64'
        )}
      >
        <div
          className={cn(
            'flex h-16 items-center px-5',
            collapsed ? 'justify-center px-0' : 'justify-between'
          )}
        >
          {!collapsed && <Logo />}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground cursor-pointer"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        </div>
        <SidebarContent collapsed={collapsed} />
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-[1100] md:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="absolute inset-0 bg-foreground/30 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative flex h-full w-72 flex-col bg-sidebar shadow-lift">
            <div className="flex h-16 items-center justify-between px-5">
              <Logo />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="flex size-8 items-center justify-center rounded-lg hover:bg-sidebar-accent cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <SidebarContent collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b px-4 md:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex size-9 items-center justify-center rounded-lg hover:bg-secondary cursor-pointer"
          >
            <Menu className="size-5" />
          </button>
          <Logo compact />
          <span className="size-9" />
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  )
}
