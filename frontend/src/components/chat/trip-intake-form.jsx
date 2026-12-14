import { useState } from 'react'
import {
  CalendarDays,
  Compass,
  MapPin,
  Sparkles,
  Users,
  Wallet,
  ArrowRight,
  ChevronDown,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { normalizeCityName } from '@/lib/cityNormalizer'
import { cn } from '@/lib/utils'

const popularOrigins = ['Delhi', 'Mumbai', 'Bengaluru', 'Kolkata', 'Hyderabad', 'Chennai', 'Ahmedabad', 'Pune']
const popularDestinations = [
  { city: 'Jaipur', state: 'Rajasthan', vibe: 'Royal Heritage' },
  { city: 'Goa', state: 'Goa', vibe: 'Beaches & Shacks' },
  { city: 'Kerala', state: 'Alleppey', vibe: 'Backwaters' },
  { city: 'Varanasi', state: 'Uttar Pradesh', vibe: 'Spiritual Ghats' },
  { city: 'Udaipur', state: 'Rajasthan', vibe: 'Lakes & Palaces' },
  { city: 'Manali', state: 'Himachal Pradesh', vibe: 'Snow & Mountains' },
  { city: 'Rishikesh', state: 'Uttarakhand', vibe: 'Yoga & River' },
]

const budgetTiers = [
  { id: 'budget', label: 'Budget', desc: 'Hostels & trains (₹)' },
  { id: 'mid-range', label: 'Comfort', desc: 'Boutique stays & flights (₹₹)' },
  { id: 'luxury', label: 'Luxury', desc: '5-star heritage & resorts (₹₹₹)' },
]

const travelStyles = [
  'Heritage & Forts',
  'Beaches & Coastal',
  'Mountains & Scenic',
  'Spiritual & Culture',
  'Relaxation & Wellness',
]

export function TripIntakeForm({ onSubmit, busy = false }) {
  // Pre-fill smart defaults for India
  const nextFriday = new Date()
  nextFriday.setDate(nextFriday.getDate() + ((7 - nextFriday.getDay() + 5) % 7 || 7))
  const defaultDateStr = nextFriday.toISOString().split('T')[0]

  const [origin, setOrigin] = useState('Delhi')
  const [destination, setDestination] = useState('Jaipur')
  const [departureDate, setDepartureDate] = useState(defaultDateStr)
  const [durationDays, setDurationDays] = useState(3)
  const [passengers, setPassengers] = useState(2)
  const [budgetTier, setBudgetTier] = useState('mid-range')
  const [travelStyle, setTravelStyle] = useState('Heritage & Forts')
  const [expanded, setExpanded] = useState(true)

  const handleSubmit = (e) => {
    e.preventDefault()
    if (busy) return

    const cleanOrigin = normalizeCityName(origin)
    const cleanDestination = normalizeCityName(destination)
    setOrigin(cleanOrigin)
    setDestination(cleanDestination)

    const tripSpec = {
      origin: cleanOrigin,
      destination: cleanDestination,
      departureDate,
      durationDays: Number(durationDays),
      passengers: Number(passengers),
      preferences: {
        budgetTier,
        travelStyle,
      },
    }

    const naturalPrompt = `Plan a ${durationDays}-day ${budgetTier} trip from ${cleanOrigin} to ${cleanDestination} on ${departureDate} for ${passengers} traveler${
      passengers > 1 ? 's' : ''
    } (${travelStyle}).`

    onSubmit(tripSpec, naturalPrompt)
    setExpanded(false)
  }

  return (
    <div className="overflow-hidden rounded-3xl border bg-card shadow-lift transition-all animate-in fade-in zoom-in-95 duration-500">
      {/* Header Banner */}
      <div className="flex items-center justify-between border-b bg-secondary/50 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Sparkles className="size-4" />
          </span>
          <div>
            <h2 className="font-serif text-lg font-semibold">Yatra Trip Blueprint</h2>
            <p className="text-xs text-muted-foreground">
              Define your travel specs below to kickstart the backend AI journey engine
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-label="Toggle intake template"
        >
          <ChevronDown className={cn('size-4 transition-transform', expanded && 'rotate-180')} />
        </button>
      </div>

      {expanded && (
        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* 1. Origin & Destination in India */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground uppercase tracking-wider mb-1.5">
                <MapPin className="size-3.5 text-primary" /> Origin City
              </label>
              <input
                type="text"
                required
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="e.g. Delhi, Mumbai"
                className="h-11 w-full rounded-xl border bg-background px-3.5 text-sm font-medium outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/30"
              />
              <div className="mt-2 flex flex-wrap gap-1">
                {popularOrigins.slice(0, 5).map((city) => (
                  <button
                    key={city}
                    type="button"
                    onClick={() => setOrigin(city)}
                    className={cn(
                      'rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors',
                      origin === city
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-secondary text-secondary-foreground hover:bg-accent'
                    )}
                  >
                    {city}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground uppercase tracking-wider mb-1.5">
                <Compass className="size-3.5 text-primary" /> Destination in India
              </label>
              <input
                type="text"
                required
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g. Jaipur, Goa, Kerala"
                className="h-11 w-full rounded-xl border bg-background px-3.5 text-sm font-medium outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/30"
              />
              <div className="mt-2 flex flex-wrap gap-1">
                {popularDestinations.slice(0, 5).map((d) => (
                  <button
                    key={d.city}
                    type="button"
                    onClick={() => setDestination(d.city)}
                    className={cn(
                      'rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors',
                      destination === d.city
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-secondary text-secondary-foreground hover:bg-accent'
                    )}
                  >
                    {d.city}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 2. Dates, Duration & Travellers */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground uppercase tracking-wider mb-1.5">
                <CalendarDays className="size-3.5 text-primary" /> Departure Date
              </label>
              <input
                type="date"
                required
                value={departureDate}
                onChange={(e) => setDepartureDate(e.target.value)}
                className="h-11 w-full rounded-xl border bg-background px-3.5 text-sm font-medium outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/30"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground uppercase tracking-wider mb-1.5">
                Duration (Days)
              </label>
              <div className="flex gap-2">
                {[2, 3, 4, 5, 7].map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setDurationDays(days)}
                    className={cn(
                      'flex-1 h-11 rounded-xl border text-sm font-medium transition-colors',
                      durationDays === days
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'bg-background hover:bg-secondary'
                    )}
                  >
                    {days}D
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground uppercase tracking-wider mb-1.5">
                <Users className="size-3.5 text-primary" /> Travellers
              </label>
              <div className="flex gap-2">
                {[1, 2, 4, 6].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setPassengers(num)}
                    className={cn(
                      'flex-1 h-11 rounded-xl border text-sm font-medium transition-colors',
                      passengers === num
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'bg-background hover:bg-secondary'
                    )}
                  >
                    {num} {num === 1 ? 'Solo' : num === 2 ? 'Pair' : 'Group'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Budget Tier & Travel Style */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground uppercase tracking-wider mb-1.5">
                <Wallet className="size-3.5 text-primary" /> Budget Preference
              </label>
              <div className="grid grid-cols-3 gap-2">
                {budgetTiers.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBudgetTier(b.id)}
                    className={cn(
                      'flex flex-col items-center justify-center rounded-xl border p-2.5 text-center transition-all',
                      budgetTier === b.id
                        ? 'border-primary bg-accent/60 ring-1 ring-primary'
                        : 'bg-background hover:bg-secondary'
                    )}
                  >
                    <span className="text-xs font-bold">{b.label}</span>
                    <span className="text-[10px] text-muted-foreground mt-0.5">{b.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground uppercase tracking-wider mb-1.5">
                <Compass className="size-3.5 text-primary" /> Travel Style
              </label>
              <div className="flex flex-wrap gap-1.5">
                {travelStyles.map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setTravelStyle(style)}
                    className={cn(
                      'rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
                      travelStyle === style
                        ? 'bg-foreground text-background'
                        : 'bg-secondary text-secondary-foreground hover:bg-accent'
                    )}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Submit Action */}
          <div className="pt-2 flex justify-end">
            <Button
              type="submit"
              disabled={busy}
              size="lg"
              className="w-full sm:w-auto rounded-full px-8 py-3 text-sm font-semibold shadow-soft"
            >
              <Sparkles className="size-4 mr-2" />
              <span>{busy ? 'Processing Blueprint…' : 'Start My Yatra Journey'}</span>
              <ArrowRight className="size-4 ml-2" />
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
