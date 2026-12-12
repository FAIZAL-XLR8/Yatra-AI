import { useMemo, useState, useEffect } from 'react'
import {
  ArrowDown,
  ArrowUp,
  BedDouble,
  Bus,
  Car,
  Clock,
  Footprints,
  Landmark,
  Route,
  Sparkles,
  TrainFront,
  Trash2,
  Utensils,
} from 'lucide-react'
import { TravelMap } from '@/components/map/travel-map'
import { useTrip } from '@/context/TripContext'
import { itinerary as fallbackItinerary } from '@/lib/data'
import { cn } from '@/lib/utils'

const kindIcon = { sight: Landmark, food: Utensils, stay: BedDouble, transit: TrainFront }
const modeIcon = { Walk: Footprints, Train: TrainFront, Taxi: Car, Bus: Bus, Drive: Car }

export function ItineraryPlanner() {
  const { currentTrip, optimizeItinerary, loading } = useTrip()
  const [days, setDays] = useState(fallbackItinerary)
  const [dayIndex, setDayIndex] = useState(0)
  const [activeId, setActiveId] = useState(null)
  const [isOptimizing, setIsOptimizing] = useState(false)

  // Sync with backend optimized itinerary if available
  useEffect(() => {
    if (currentTrip?.itinerary?.days && currentTrip.itinerary.days.length > 0) {
      const formatted = currentTrip.itinerary.days.map((d, idx) => ({
        day: d.dayNumber || idx + 1,
        date: d.date || `Day ${idx + 1}`,
        title: d.theme || d.title || `Day ${idx + 1} Exploration`,
        summary: d.summary || `${d.stops?.length || 0} curated zero-backtracking stops`,
        stops: (d.stops || []).map((s, sIdx) => ({
          time: s.time || (sIdx === 0 ? '09:00 AM' : sIdx === 1 ? '01:00 PM' : '04:30 PM'),
          title: s.name || s.title,
          kind: s.kind || s.category?.toLowerCase() || 'sight',
          duration: s.duration || `${s.visitDurationMins || 60}m`,
          description: s.description || s.narrative || 'Iconic attraction optimized by spatial graph.',
          image: s.image || (sIdx % 2 === 0 ? '/images/jaipur.png' : '/images/kerala.png'),
          lat: s.lat || (26.9 + Math.random() * 0.05),
          lng: s.lng || (75.8 + Math.random() * 0.05),
          travelToNext: s.travelToNext || (s.travelMins ? {
            mode: 'Drive',
            minutes: s.travelMins,
            km: s.travelKm || 3.2,
          } : undefined),
        })),
      }))
      setDays(formatted)
    }
  }, [currentTrip])

  const day = days[dayIndex] || days[0]

  const points = useMemo(
    () => (day?.stops || []).map((s, i) => ({
      id: `${day.day}-${s.title}`,
      lat: s.lat,
      lng: s.lng,
      label: s.title,
      badge: String(i + 1),
    })),
    [day],
  )

  const totals = useMemo(() => {
    if (!day?.stops) return { km: 0, minutes: 0 }
    const legs = day.stops.slice(0, -1).map((s) => s.travelToNext).filter(Boolean)
    return {
      km: legs.reduce((a, l) => a + (l?.km ?? 0), 0),
      minutes: legs.reduce((a, l) => a + (l?.minutes ?? 0), 0),
    }
  }, [day])

  const updateStops = (fn) =>
    setDays((ds) => ds.map((d, i) => (i === dayIndex ? { ...d, stops: fn(d.stops) } : d)))

  const move = (from, to) =>
    updateStops((stops) => {
      const next = [...stops]
      const [item] = next.splice(from, 1)
      next.splice(to, 0, item)
      return next
    })

  const handleRunOptimizer = async () => {
    setIsOptimizing(true)
    try {
      await optimizeItinerary?.()
    } catch (err) {
      console.error('Optimizer run failed:', err)
    } finally {
      setIsOptimizing(false)
    }
  }

  return (
    <div className="flex flex-col lg:h-full lg:flex-row">
      <div className="flex min-w-0 flex-col lg:w-[52%] lg:overflow-y-auto">
        <div className="border-b px-4 pt-6 pb-4 md:px-8">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-primary">
              {currentTrip?.destination || 'Jaipur'} · {currentTrip?.startDate || 'Winter 2026'} · Zero-backtracking
            </p>
            <button
              type="button"
              onClick={handleRunOptimizer}
              disabled={isOptimizing}
              className="flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-foreground hover:bg-primary hover:text-primary-foreground transition-colors disabled:opacity-50"
            >
              <Sparkles className="size-3.5" />
              {isOptimizing ? 'Optimizing with Neo4j…' : 'Re-optimize Route'}
            </button>
          </div>
          <h1 className="mt-1 font-serif text-4xl text-balance">
            Your {currentTrip?.destination || 'Jaipur'} itinerary
          </h1>
          <div className="mt-5 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Trip days">
            {days.map((d, i) => (
              <button
                key={d.day}
                type="button"
                role="tab"
                aria-selected={i === dayIndex}
                onClick={() => {
                  setDayIndex(i)
                  setActiveId(null)
                }}
                className={cn(
                  'flex shrink-0 flex-col items-start rounded-2xl border px-4 py-2.5 text-left transition-all',
                  i === dayIndex
                    ? 'border-foreground bg-foreground text-background'
                    : 'bg-card hover:border-foreground/30',
                )}
              >
                <span className="text-xs opacity-70">Day {d.day}</span>
                <span className="text-sm font-medium">{d.date}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="px-4 py-6 md:px-8" role="tabpanel">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">{day?.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{day?.summary}</p>
            </div>
            <div className="flex gap-2 text-xs">
              <span className="flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5">
                <Route className="size-3.5" aria-hidden="true" />
                {totals.km.toFixed(1)} km
              </span>
              <span className="flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5">
                <Clock className="size-3.5" aria-hidden="true" />
                {totals.minutes} min travel
              </span>
            </div>
          </div>

          <ol className="mt-6">
            {(day?.stops || []).map((stop, i) => {
              const Icon = kindIcon[stop.kind] || Landmark
              const id = `${day.day}-${stop.title}`
              const active = id === activeId
              const leg = i < day.stops.length - 1 ? stop.travelToNext : undefined
              const LegIcon = leg ? (modeIcon[leg.mode] || Car) : null

              return (
                <li key={id} className="relative grid grid-cols-[56px_1fr] gap-3">
                  <div className="flex flex-col items-center">
                    <span className="text-xs font-medium tabular-nums text-muted-foreground">{stop.time}</span>
                    <span
                      className={cn(
                        'mt-2 flex size-8 items-center justify-center rounded-full text-xs font-semibold transition-colors',
                        active ? 'bg-foreground text-background' : 'bg-primary text-primary-foreground',
                      )}
                    >
                      {i + 1}
                    </span>
                    {i < day.stops.length - 1 && <span className="mt-1 w-px flex-1 bg-border" aria-hidden="true" />}
                  </div>
                  <div className="pb-4">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveId(id)}
                      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setActiveId(id)}
                      onMouseEnter={() => setActiveId(id)}
                      className={cn(
                        'group flex gap-4 rounded-2xl border bg-card p-3 shadow-soft transition-all outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                        active ? 'border-primary/40 shadow-lift' : 'hover:border-foreground/20',
                      )}
                    >
                      {stop.image && (
                        <div className="relative hidden aspect-square w-24 shrink-0 overflow-hidden rounded-xl bg-secondary sm:block">
                          <img
                            src={stop.image}
                            alt={stop.title}
                            className="h-full w-full object-cover"
                            onError={(e) => { e.currentTarget.src = '/images/kinkakuji.png' }}
                          />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                            <Icon className="size-3.5 text-primary" aria-hidden="true" />
                            {stop.kind} · {stop.duration}
                          </p>
                          <div className="flex gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                            <button
                              type="button"
                              disabled={i === 0}
                              onClick={(e) => {
                                e.stopPropagation()
                                move(i, i - 1)
                              }}
                              className="flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-30"
                              aria-label={`Move ${stop.title} earlier`}
                            >
                              <ArrowUp className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={i === day.stops.length - 1}
                              onClick={(e) => {
                                e.stopPropagation()
                                move(i, i + 1)
                              }}
                              className="flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-30"
                              aria-label={`Move ${stop.title} later`}
                            >
                              <ArrowDown className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                updateStops((s) => s.filter((_, j) => j !== i))
                              }}
                              className="flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                              aria-label={`Remove ${stop.title}`}
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>
                        <h3 className="mt-1 font-medium">{stop.title}</h3>
                        <p className="mt-1 text-sm text-pretty text-muted-foreground">{stop.description}</p>
                      </div>
                    </div>
                    {leg && LegIcon && (
                      <p className="mt-3 ml-1 flex items-center gap-2 text-xs text-muted-foreground">
                        <LegIcon className="size-3.5" aria-hidden="true" />
                        {leg.mode} · {leg.minutes} min · {leg.km} km
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        </div>
      </div>

      <div className="h-[420px] border-t p-3 lg:sticky lg:top-0 lg:h-full lg:flex-1 lg:border-t-0 lg:border-l">
        <div className="relative size-full overflow-hidden rounded-3xl border shadow-soft">
          <TravelMap points={points} activeId={activeId} showRoute onSelect={setActiveId} />
        </div>
      </div>
    </div>
  )
}
