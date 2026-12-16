import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, Sparkles, Star } from 'lucide-react'
import { TravelMap } from '@/components/map/travel-map'
import { StaggerGrid, StaggerItem, EditorialHoverCard } from '@/components/ui/motion-primitives'
import { destinations, inr } from '@/lib/data'
import { cn } from '@/lib/utils'

const regions = ['All', 'North India', 'South India', 'West & Coast', 'Himalayas', 'Heritage & Central']

export function ExploreView() {
  const [query, setQuery] = useState('')
  const [region, setRegion] = useState('All')
  const [activeId, setActiveId] = useState(null)

  const filtered = useMemo(
    () =>
      destinations.filter(
        (d) =>
          (region === 'All' || d.region === region) &&
          `${d.name} ${d.state || ''} ${d.country}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [query, region],
  )

  const points = useMemo(
    () => filtered.map((d) => ({
      id: d.id,
      lat: d.lat,
      lng: d.lng,
      label: `${d.name} · from ${inr(d.priceFrom)}`,
      badge: '•',
    })),
    [filtered],
  )

  return (
    <div className="flex flex-col xl:h-full xl:flex-row">
      <div className="min-w-0 px-4 py-6 md:px-8 xl:w-[60%] xl:overflow-y-auto">
        <h1 className="font-serif text-4xl">Explore India</h1>
        <p className="mt-1 text-muted-foreground">Hand-picked destinations across India with real flights, IRCTC trains, and stays.</p>

        <div className="mt-6 flex flex-col gap-4 rounded-3xl border bg-card p-4 shadow-soft">
          <label className="relative block">
            <span className="sr-only">Search destinations</span>
            <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search an Indian city or state (e.g. Jaipur, Kerala, Goa)"
              className="h-11 w-full rounded-xl bg-secondary pr-4 pl-10 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
            />
          </label>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Region">
            {regions.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={region === r}
                onClick={() => setRegion(r)}
                className={cn(
                  'rounded-full border px-3.5 py-1.5 text-sm transition-colors cursor-pointer',
                  region === r ? 'border-foreground bg-foreground text-background' : 'hover:bg-secondary',
                )}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <p className="mt-6 text-sm text-muted-foreground" aria-live="polite">
          {filtered.length} destinations
        </p>
        <StaggerGrid key={region} className="mt-3 grid gap-4 sm:grid-cols-2">
          {filtered.map((d) => (
            <StaggerItem key={d.id}>
              <EditorialHoverCard
                onMouseEnter={() => setActiveId(d.id)}
                className={cn(
                  'group overflow-hidden rounded-3xl border bg-card shadow-soft transition-colors',
                  activeId === d.id && 'border-[#c89b52]/60 shadow-lift',
                )}
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-secondary">
                  <img
                    src={d.image}
                    alt={`${d.name}, ${d.country}`}
                    onError={(e) => {
                      e.currentTarget.src = '/images/hero-palace-sunset.jpg'
                    }}
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <span className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-background/90 px-2 py-1 text-xs font-medium backdrop-blur">
                    <Star className="size-3 fill-current text-amber-500" aria-hidden="true" />
                    {d.rating}
                  </span>
                </div>
                <div className="p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-serif text-xl font-semibold">{d.name}</h2>
                    <p className="text-xs text-muted-foreground">{d.state || d.country}</p>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{d.blurb}</p>
                  <div className="mt-4 flex items-center justify-between">
                    <p className="text-sm">
                      <span className="text-muted-foreground">from </span>
                      <span className="font-semibold tabular-nums">{inr(d.priceFrom)}</span>
                    </p>
                    <Link
                      to={`/planner?q=${encodeURIComponent(`Plan a 5-day trip to ${d.name} for two from Delhi during ${d.bestTime}.`)}`}
                      className="btn-gold flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                    >
                      <Sparkles className="size-3.5" aria-hidden="true" />
                      Plan with AI
                    </Link>
                  </div>
                </div>
              </EditorialHoverCard>
            </StaggerItem>
          ))}
        </StaggerGrid>
      </div>
      <div className="h-[420px] p-3 xl:sticky xl:top-0 xl:h-full xl:flex-1 xl:border-l">
        <div className="size-full overflow-hidden rounded-3xl border shadow-soft">
          <TravelMap points={points} activeId={activeId} onSelect={setActiveId} />
        </div>
      </div>
    </div>
  )
}
