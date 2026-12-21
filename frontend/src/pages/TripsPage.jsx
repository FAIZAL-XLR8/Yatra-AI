import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Calendar, Loader2, MapPin, Plus, Sparkles, Users, ArrowRight } from 'lucide-react'
import { AppShell } from '@/components/shell/app-shell'
import { MotionPage, StaggerGrid, StaggerItem, EditorialHoverCard } from '@/components/ui/motion-primitives'
import { buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { tripApi } from '@/services/api'
import { inr } from '@/lib/data'
import { cn, formatTripStatusLabel } from '@/lib/utils'

export default function TripsPage() {
  const { user, loading: authLoading } = useAuth()
  const [trips, setTrips] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (authLoading || !user) return

    let active = true
    tripApi
      .getTrips()
      .then((res) => {
        if (active) {
          setTrips(Array.isArray(res?.trips) ? res.trips : [])
          setError(null)
        }
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || err.message || 'Unable to load your trips.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [user, authLoading])

  const visibleTrips = user ? trips : []

  return (
    <AppShell>
      <MotionPage className="mx-auto max-w-6xl px-4 py-6 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-6">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.24em] text-[#8b6324] uppercase">
              Your Journeys
            </p>
            <h1 className="mt-1 font-serif text-4xl">My trips</h1>
            <p className="mt-1 text-muted-foreground">
              {user
                ? `${visibleTrips.length} ${visibleTrips.length === 1 ? 'journey' : 'journeys'} saved on your account`
                : 'Sign in to view and manage your saved journeys and confirmed bookings.'}
            </p>
          </div>
          <Link to="/planner" className={buttonVariants({ size: 'lg', className: 'btn-gold rounded-full px-5 font-semibold' })}>
            <Plus className="size-4 mr-1.5" /> New trip
          </Link>
        </div>

        {(authLoading || loading) && (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
            <Loader2 className="size-7 animate-spin text-[#c89b52] mb-2" />
            <p className="text-sm">Loading your trips…</p>
          </div>
        )}

        {!authLoading && !loading && error && (
          <div className="mt-6 rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm text-destructive">
            {error}
          </div>
        )}

        {!authLoading && !loading && !user && (
          <div className="mt-10 rounded-3xl border border-dashed border-[#d9c8a9] bg-[#fcfaf6] p-12 text-center shadow-soft">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#0b1e27] text-[#e6bd72]">
              <Sparkles className="size-5" />
            </span>
            <h2 className="mt-4 font-serif text-2xl font-medium">No bookings or trips yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Sign in to access the AI Travel Planner, save your flight &amp; train selections, and track confirmed Razorpay bookings.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link to="/login" className="btn-gold inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold">
                <span>Sign In to Plan</span>
                <ArrowRight className="size-3.5" />
              </Link>
              <Link to="/explore" className="inline-flex items-center gap-2 rounded-full border bg-white px-5 py-2.5 text-xs font-medium hover:bg-secondary">
                Explore Destinations
              </Link>
            </div>
          </div>
        )}

        {!authLoading && !loading && user && !error && visibleTrips.length === 0 && (
          <div className="mt-10 rounded-3xl border border-dashed border-[#d9c8a9] bg-[#fcfaf6] p-12 text-center shadow-soft">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#0b1e27] text-[#e6bd72]">
              <Sparkles className="size-5" />
            </span>
            <h2 className="mt-4 font-serif text-2xl font-medium">You haven&apos;t planned a trip yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Start a conversation with Yatra AI to search live flights, IRCTC trains, stays, and generate a personalised day-by-day route.
            </p>
            <div className="mt-6">
              <Link to="/planner" className="btn-gold inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold">
                <span>Start Planning</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          </div>
        )}

        {!authLoading && !loading && user && visibleTrips.length > 0 && (
          <StaggerGrid className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleTrips.map((t) => {
              const spec = t.tripSpec || {}
              const isConfirmed = ['BOOKING_CONFIRMED', 'HOTEL_GRAPH_LINKED', 'ITINERARY_FINALIZED'].includes(t.workflowStatus)
              const transportCost = Number(t.selectedTransport?.priceInr || 0)
              const hotelCost = Number(t.selectedHotel?.totalPriceInr || 0)
              const total = Number(t.totalPriceInr || transportCost + hotelCost)

              return (
                <StaggerItem key={t._id}>
                  <EditorialHoverCard className="h-full">
                    <div className="flex h-full flex-col justify-between overflow-hidden rounded-3xl border bg-card p-5 shadow-soft transition-colors hover:border-[#c89b52]/60">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              'rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
                              isConfirmed
                                ? 'bg-[#0b1e27] text-[#e6bd72] border border-[#e6bd72]/35'
                                : 'bg-[#efe7da] text-[#8b6324]'
                            )}
                          >
                            {formatTripStatusLabel(t.workflowStatus)}
                          </span>
                          {total > 0 && (
                            <span className="font-serif text-lg font-semibold text-[#1b1917] tabular-nums">
                              {inr(total)}
                            </span>
                          )}
                        </div>

                        <h2 className="mt-3 font-serif text-2xl font-medium text-[#1b1917]">
                          {spec.origin || 'Origin'} → {spec.destination || 'Destination'}
                        </h2>

                        <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Calendar className="size-3.5 text-[#b58438]" />
                            {spec.departureDate || 'Flexible'}
                          </span>
                          <span className="flex items-center gap-1">
                            <Users className="size-3.5 text-[#0b1e27]" />
                            {spec.passengers || 1} traveller{(spec.passengers || 1) > 1 ? 's' : ''}
                          </span>
                          {t.selectedHotel?.name && (
                            <span className="flex items-center gap-1">
                              <MapPin className="size-3.5 text-emerald-700" />
                              {t.selectedHotel.name}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-5 flex items-center justify-between border-t pt-4 text-xs">
                        <Link to="/itinerary" className="font-semibold text-[#0d2b36] hover:text-[#8b6324] inline-flex items-center gap-1">
                          Itinerary <ArrowRight className="size-3" />
                        </Link>
                        <Link to="/bookings" className="font-semibold text-[#8b6324] hover:underline">
                          Review &amp; Book
                        </Link>
                      </div>
                    </div>
                  </EditorialHoverCard>
                </StaggerItem>
              )
            })}
          </StaggerGrid>
        )}
      </MotionPage>
    </AppShell>
  )
}
