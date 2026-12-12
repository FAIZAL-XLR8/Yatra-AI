import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, MapPin, Search, Users, ArrowRight } from 'lucide-react'
import { useTrip } from '../../context/TripContext'

export function Hero() {
  const navigate = useNavigate()
  const { initTrip } = useTrip()
  const [where, setWhere] = useState('Jaipur, India')
  const [when, setWhen] = useState('2026-12-15')
  const [who, setWho] = useState(2)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)

    try {
      // Phase 0: Initialize real backend trip session
      await initTrip({
        origin: 'Delhi',
        destination: where.split(',')[0].trim(),
        departureDate: when || '2026-12-15',
        passengers: Number(who) || 1,
        preferences: {
          budgetTier: 'mid-range',
          travelStyle: Number(who) > 1 ? 'family' : 'solo',
        },
      })
      navigate('/planner')
    } catch (err) {
      console.warn('[Hero] Failed to init backend trip, redirecting to planner:', err.message)
      navigate(`/planner?q=${encodeURIComponent(`Plan a trip to ${where} on ${when} for ${who} people.`)}`)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="px-3 pt-3 md:px-4">
      <div className="relative isolate overflow-hidden rounded-[2rem] md:rounded-[2.5rem]">
        <img
          src="/images/hero.png"
          alt="Sunrise over misty mountains and royal heritage"
          className="absolute inset-0 -z-10 h-full w-full object-cover"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-foreground/50 via-foreground/20 to-foreground/75" />
        <div className="mx-auto flex min-h-[620px] max-w-6xl flex-col justify-end px-5 pt-32 pb-10 md:min-h-[700px] md:px-10 md:pb-14">
          <p className="inline-flex w-fit items-center gap-2 rounded-full bg-background/20 px-3.5 py-1 text-xs font-medium text-background backdrop-blur-md">
            <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
            AI Journey Engine & Live Bookings
          </p>
          <h1 className="mt-5 max-w-3xl font-serif text-5xl leading-[1.02] text-background md:text-7xl">
            Plan your whole journey in a single conversation.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-background/85">
            Real flights, IRCTC trains, verified stays, and graph-optimized zero-backtracking itineraries in seconds.
          </p>

          <form
            onSubmit={handleSubmit}
            className="mt-10 grid gap-2 rounded-3xl bg-background p-2 shadow-lift md:grid-cols-[1.4fr_1fr_1fr_auto] md:rounded-full"
          >
            {[
              { id: 'where', label: 'Destination', icon: MapPin, value: where, set: setWhere, type: 'text', placeholder: 'e.g. Jaipur, Goa' },
              { id: 'when', label: 'Departure Date', icon: CalendarDays, value: when, set: setWhen, type: 'date' },
              { id: 'who', label: 'Passengers', icon: Users, value: who, set: setWho, type: 'number', min: 1 },
            ].map(({ id, label, icon: Icon, value, set, type, min, placeholder }) => (
              <label
                key={id}
                htmlFor={id}
                className="flex items-center gap-3 rounded-full px-4 py-2 transition-colors hover:bg-secondary md:border-r md:last-of-type:border-r-0"
              >
                <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
                  <input
                    id={id}
                    type={type}
                    value={value}
                    min={min}
                    placeholder={placeholder}
                    onChange={(e) => set(e.target.value)}
                    className="w-full bg-transparent text-sm font-medium outline-none"
                    required
                  />
                </span>
              </label>
            ))}
            <button
              type="submit"
              disabled={submitting}
              className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-7 font-medium text-primary-foreground shadow-sm transition-all hover:brightness-110 disabled:opacity-50 md:h-auto cursor-pointer"
            >
              <Search className="size-4" />
              <span>{submitting ? 'Planning...' : 'Plan Trip'}</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  )
}
