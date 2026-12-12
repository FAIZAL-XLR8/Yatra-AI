import { Link } from 'react-router-dom'
import { Plus, Users } from 'lucide-react'
import { AppShell } from '@/components/shell/app-shell'
import { buttonVariants } from '@/components/ui/button'
import { trips } from '@/lib/data'
import { cn } from '@/lib/utils'

const statusStyle = {
  Booked: 'bg-primary text-primary-foreground',
  Planning: 'bg-accent text-accent-foreground',
  Draft: 'bg-secondary text-secondary-foreground',
}

export default function TripsPage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl">My trips</h1>
            <p className="mt-1 text-muted-foreground">{trips.length} journeys in the works</p>
          </div>
          <Link to="/planner" className={buttonVariants({ size: 'lg', className: 'rounded-full px-4' })}>
            <Plus className="size-4 mr-1.5" /> New trip
          </Link>
        </div>
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {trips.map((t) => (
            <li key={t.id}>
              <Link
                to="/itinerary"
                className="group block overflow-hidden rounded-3xl border bg-card shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-secondary">
                  <img
                    src={t.image}
                    alt=""
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <span className={cn('absolute top-3 left-3 rounded-full px-2.5 py-1 text-xs font-medium', statusStyle[t.status])}>
                    {t.status}
                  </span>
                </div>
                <div className="p-5">
                  <h2 className="font-semibold text-pretty">{t.title}</h2>
                  <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                    {t.dates} · <Users className="size-3.5" aria-hidden="true" /> {t.travellers}
                  </p>
                  <div className="mt-4">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Planning progress</span>
                      <span>{t.progress}%</span>
                    </div>
                    <div
                      className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary"
                      role="progressbar"
                      aria-valuenow={t.progress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${t.title} progress`}
                    >
                      <div className="h-full rounded-full bg-primary" style={{ width: `${t.progress}%` }} />
                    </div>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </AppShell>
  )
}
