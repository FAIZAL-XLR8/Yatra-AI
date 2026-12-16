import { useMemo, useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BedDouble,
  Bus,
  Car,
  Clock,
  CreditCard,
  ExternalLink,
  Footprints,
  Landmark,
  Loader2,
  MapPin,
  Route,
  Sparkles,
  Tag,
  TrainFront,
  Trash2,
  Utensils,
  X,
} from 'lucide-react'
import { TravelMap } from '@/components/map/travel-map'
import { useTrip } from '@/context/TripContext'
import { tripApi } from '@/services/api'
import { EASE_EDITORIAL } from '@/lib/motion'
import { cn, fixWikimediaThumbUrl, getWikimediaOriginalUrl } from '@/lib/utils'

const kindIcon = { sight: Landmark, food: Utensils, stay: BedDouble, transit: TrainFront }
const modeIcon = { Walk: Footprints, Train: TrainFront, Taxi: Car, Bus: Bus, Drive: Car }

function buildGoogleMapsUrl(stop, details, city) {
  const placeName = (details?.name || stop?.title || '').trim()
  const cleanCity = (city || '').trim()
  if (placeName) {
    const query =
      cleanCity && !placeName.toLowerCase().includes(cleanCity.toLowerCase())
        ? `${placeName}, ${cleanCity}`
        : placeName
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
  }
  if (Number.isFinite(stop?.lat) && Number.isFinite(stop?.lng) && stop.lat !== 0) {
    return `https://www.google.com/maps/search/?api=1&query=${stop.lat},${stop.lng}`
  }
  return null
}

function formatTripDays(trip) {
  if (!trip?.itinerary?.days || trip.itinerary.days.length === 0) {
    return []
  }
  return trip.itinerary.days.map((d, idx) => ({
    day: d.dayNumber || idx + 1,
    date: d.date || `Day ${idx + 1}`,
    title: d.theme || d.title || `Day ${idx + 1} Exploration`,
    summary: d.summary || `${d.stops?.length || 0} curated zero-backtracking stops`,
    stops: (d.stops || []).map((s, sIdx) => ({
      xid: s.xid || null,
      time: s.time || (sIdx === 0 ? '09:00 AM' : sIdx === 1 ? '01:00 PM' : '04:30 PM'),
      title: s.name || s.title,
      kind: s.kind || s.category?.toLowerCase() || 'sight',
      duration: s.duration || `${s.visitDurationMins || 60}m`,
      description: s.description || s.narrative || 'Iconic attraction optimized by spatial graph.',
      image: fixWikimediaThumbUrl(s.image) || null,
      lat: Number(s.lat ?? s.latitude ?? 0),
      lng: Number(s.lng ?? s.longitude ?? 0),
      travelToNext:
        s.travelToNext ||
        (s.travelMins
          ? {
              mode: 'Drive',
              minutes: s.travelMins,
              km: s.travelKm || 3.2,
            }
          : undefined),
    })),
  }))
}

export function ItineraryPlanner() {
  const { currentTrip, optimizeItinerary, loading: tripLoading } = useTrip()
  const [days, setDays] = useState(() => formatTripDays(currentTrip))
  const [dayIndex, setDayIndex] = useState(0)
  const [activeId, setActiveId] = useState(null)
  const [isOptimizing, setIsOptimizing] = useState(false)
  const [selectedStop, setSelectedStop] = useState(null)
  const [placeDetails, setPlaceDetails] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [detailsError, setDetailsError] = useState(null)
  const detailsCacheRef = useRef({})

  // Close place modal on Escape
  useEffect(() => {
    if (!selectedStop) return
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedStop(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedStop])

  const activeCity =
    currentTrip?.tripSpec?.destination || currentTrip?.itinerary?.city || currentTrip?.destination || 'Jaipur'

  const handleOpenStopDetails = async (stop, stopId) => {
    setActiveId(stopId)
    setSelectedStop(stop)
    setDetailsError(null)

    const cacheKey = stop.xid || `${stop.title}_${stop.lat}_${stop.lng}`
    if (detailsCacheRef.current[cacheKey]) {
      setPlaceDetails(detailsCacheRef.current[cacheKey])
      setDetailsLoading(false)
      return
    }

    setPlaceDetails(null)
    setDetailsLoading(true)
    try {
      const res = await tripApi.getPlaceDetails({
        xid: stop.xid || undefined,
        name: stop.title,
        city: activeCity,
        lat: stop.lat || undefined,
        lng: stop.lng || undefined,
      })
      const fetched = res?.details || null
      if (fetched) {
        detailsCacheRef.current[cacheKey] = fetched
      }
      setPlaceDetails(fetched)
    } catch (err) {
      setDetailsError(err.response?.data?.message || err.message || 'Could not load extra OpenTripMap details.')
    } finally {
      setDetailsLoading(false)
    }
  }

  // Sync with backend optimized itinerary if available
  useEffect(() => {
    setDays(formatTripDays(currentTrip))
    setDayIndex(0)
  }, [currentTrip])

  const day = days[dayIndex] || days[0]

  const hotelNode = useMemo(() => {
    if (!day) return null
    const startHotel = currentTrip?.itinerary?.startAndEndHotel
    const selHotel = currentTrip?.selectedHotel
    const lat = Number(startHotel?.latitude ?? selHotel?.geoCode?.latitude)
    const lng = Number(startHotel?.longitude ?? selHotel?.geoCode?.longitude)
    const name = startHotel?.name || selHotel?.name
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
      return null
    }
    return {
      id: `${day?.day ?? 1}-hotel-H`,
      lat,
      lng,
      label: `H · ${name} (Start & Return)`,
      name,
      badge: 'H',
      isHotel: true,
    }
  }, [currentTrip, day])

  const stopPoints = useMemo(
    () =>
      (day?.stops || []).map((s, i) => ({
        id: `${day.day}-${s.title}`,
        lat: s.lat,
        lng: s.lng,
        label: `${i + 1} · ${s.title}`,
        badge: String(i + 1),
        isHotel: false,
      })),
    [day]
  )

  const points = useMemo(
    () => (hotelNode ? [hotelNode, ...stopPoints] : stopPoints),
    [hotelNode, stopPoints]
  )

  // Closed TSP loop path: H -> 1 -> 2 -> 3 -> 4 -> 5 -> H
  const routePath = useMemo(() => {
    if (!stopPoints.length) return []
    if (hotelNode) return [hotelNode, ...stopPoints, hotelNode]
    return stopPoints
  }, [hotelNode, stopPoints])

  const legs = currentTrip?.itinerary?.legs || []
  const outboundHotelLeg = legs[0]?.fromType === 'HOTEL' ? legs[0] : null
  const returnHotelLeg = legs[legs.length - 1]?.toType === 'HOTEL' ? legs[legs.length - 1] : null

  const totals = useMemo(() => {
    if (currentTrip?.itinerary?.totalDistanceKm !== undefined) {
      return {
        km: Number(currentTrip.itinerary.totalDistanceKm || 0),
        minutes: Number(currentTrip.itinerary.totalDurationMins || 0),
      }
    }
    if (!day?.stops) return { km: 0, minutes: 0 }
    const dayLegs = day.stops.slice(0, -1).map((s) => s.travelToNext).filter(Boolean)
    return {
      km: dayLegs.reduce((a, l) => a + (l?.km ?? 0), 0),
      minutes: dayLegs.reduce((a, l) => a + (l?.minutes ?? 0), 0),
    }
  }, [currentTrip, day])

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

  const googleMapsUrl = selectedStop ? buildGoogleMapsUrl(selectedStop, placeDetails, activeCity) : null

  if (!days.length) {
    if (tripLoading) {
      return (
        <div className="flex flex-col items-center justify-center py-24 text-muted-foreground">
          <Loader2 className="size-7 animate-spin text-[#c89b52] mb-2" />
          <p className="text-sm">Loading your itinerary…</p>
        </div>
      )
    }
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 md:px-8">
        <div className="rounded-3xl border border-dashed border-[#d9c8a9] bg-[#fcfaf6] p-12 text-center shadow-soft">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#0b1e27] text-[#e6bd72]">
            <Route className="size-5" />
          </span>
          <h2 className="mt-4 font-serif text-3xl font-medium text-[#1b1917]">No itinerary generated yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Plan a destination in the AI Planner to generate your zero-backtracking day-by-day route, live map, and OpenTripMap place details.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/planner" className="btn-gold inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold">
              <span>Open AI Planner</span>
              <ArrowRight className="size-3.5" />
            </Link>
            <Link to="/trips" className="inline-flex items-center gap-2 rounded-full border border-[#d9c8a9] px-5 py-2.5 text-xs font-medium hover:bg-secondary">
              <span>View Saved Trips</span>
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col lg:h-full lg:flex-row">
      <div className="flex min-w-0 flex-col lg:w-[52%] lg:overflow-y-auto">
        <div className="border-b px-4 pt-6 pb-4 md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-primary">
              {currentTrip?.tripSpec?.destination || currentTrip?.itinerary?.city || currentTrip?.destination || 'Jaipur'} ·{' '}
              {currentTrip?.tripSpec?.departureDate || currentTrip?.startDate || 'Winter 2026'} · Zero-backtracking
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRunOptimizer}
                disabled={isOptimizing}
                className="flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground hover:bg-primary hover:text-primary-foreground transition-colors disabled:opacity-50"
              >
                <Sparkles className="size-3.5" />
                {isOptimizing ? 'Optimizing with Neo4j…' : 'Re-optimize Route'}
              </button>
              <Link
                to="/bookings"
                className="btn-gold inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold shadow-soft"
              >
                <CreditCard className="size-3.5" />
                <span>Proceed to Checkout</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          </div>
          <h1 className="mt-1 font-serif text-4xl text-balance">
            Your {currentTrip?.tripSpec?.destination || currentTrip?.itinerary?.city || currentTrip?.destination || 'Jaipur'} itinerary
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
            {hotelNode && (
              <li className="relative grid grid-cols-[56px_1fr] gap-3">
                <div className="flex flex-col items-center">
                  <span className="text-xs font-medium tabular-nums text-amber-600">START</span>
                  <span className="mt-2 flex size-8 items-center justify-center rounded-full bg-amber-600 text-xs font-bold text-white shadow-soft">
                    H
                  </span>
                  <span className="mt-1 w-px flex-1 bg-border" aria-hidden="true" />
                </div>
                <div className="pb-4">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveId(hotelNode.id)}
                    onMouseEnter={() => setActiveId(hotelNode.id)}
                    className={cn(
                      'flex items-center gap-3 rounded-2xl border bg-amber-500/5 p-3 shadow-soft transition-all cursor-pointer',
                      activeId === hotelNode.id ? 'border-amber-600 shadow-lift' : 'border-amber-500/30'
                    )}
                  >
                    <BedDouble className="size-5 shrink-0 text-amber-600" />
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                        Hotel Base · Start &amp; Return
                      </p>
                      <h3 className="font-medium text-sm">{hotelNode.name}</h3>
                    </div>
                  </div>
                  {outboundHotelLeg && (
                    <p className="mt-3 ml-1 flex items-center gap-2 text-xs text-muted-foreground">
                      <Car className="size-3.5 text-amber-600" aria-hidden="true" />
                      Drive (H → 1) · {outboundHotelLeg.durationMins} min · {outboundHotelLeg.distanceKm} km
                    </p>
                  )}
                </div>
              </li>
            )}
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
                    {i < day.stops.length - 1 ? (
                      <span className="mt-1 w-px flex-1 bg-border" aria-hidden="true" />
                    ) : hotelNode ? (
                      <span className="mt-1 w-px flex-1 bg-border" aria-hidden="true" />
                    ) : null}
                  </div>
                  <div className="pb-4">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenStopDetails(stop, id)}
                      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && handleOpenStopDetails(stop, id)}
                      onMouseEnter={() => setActiveId(id)}
                      className={cn(
                        'group flex gap-4 rounded-2xl border bg-card p-3 shadow-soft transition-all outline-none cursor-pointer focus-visible:ring-3 focus-visible:ring-ring/50',
                        active ? 'border-primary/40 shadow-lift' : 'hover:border-[#c89b52]/60',
                      )}
                    >
                      {stop.image ? (
                        <div className="relative hidden aspect-square w-24 shrink-0 overflow-hidden rounded-xl border border-[#e4d8c4] bg-[#f7f2ea] text-[#8b6324] sm:flex items-center justify-center">
                          <Icon className="absolute size-6 opacity-60" strokeWidth={1.6} aria-hidden="true" />
                          <img
                            src={stop.image}
                            alt={stop.title}
                            referrerPolicy="no-referrer"
                            className="relative z-10 h-full w-full object-cover"
                            onError={(e) => {
                              const img = e.currentTarget
                              if (!img.dataset.triedOriginal) {
                                const orig = getWikimediaOriginalUrl(img.src)
                                if (orig && orig !== img.src) {
                                  img.dataset.triedOriginal = '1'
                                  img.src = orig
                                  return
                                }
                              }
                              img.style.display = 'none'
                            }}
                          />
                        </div>
                      ) : (
                        <div className="hidden aspect-square w-20 shrink-0 items-center justify-center rounded-xl border border-[#e4d8c4] bg-[#f7f2ea] text-[#8b6324] sm:flex">
                          <Icon className="size-6" strokeWidth={1.6} aria-hidden="true" />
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
                        <h3 className="mt-1 font-medium group-hover:text-[#0d2b36]">{stop.title}</h3>
                        <p className="mt-1 text-sm text-pretty text-muted-foreground">{stop.description}</p>
                        <p className="mt-2 text-[11px] font-medium text-[#8b6324] opacity-85 group-hover:underline">
                          Click for OpenTripMap details →
                        </p>
                      </div>
                    </div>
                    {leg && LegIcon && (
                      <p className="mt-3 ml-1 flex items-center gap-2 text-xs text-muted-foreground">
                        <LegIcon className="size-3.5" aria-hidden="true" />
                        {leg.mode} · {leg.minutes} min · {leg.km} km
                      </p>
                    )}
                    {i === day.stops.length - 1 && hotelNode && returnHotelLeg && (
                      <p className="mt-3 ml-1 flex items-center gap-2 text-xs text-muted-foreground">
                        <Car className="size-3.5 text-amber-600" aria-hidden="true" />
                        Drive ({day.stops.length} → H) · {returnHotelLeg.durationMins} min · {returnHotelLeg.distanceKm} km
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
            {hotelNode && (
              <li className="relative grid grid-cols-[56px_1fr] gap-3">
                <div className="flex flex-col items-center">
                  <span className="text-xs font-medium tabular-nums text-amber-600">END</span>
                  <span className="mt-2 flex size-8 items-center justify-center rounded-full bg-amber-600 text-xs font-bold text-white shadow-soft">
                    H
                  </span>
                </div>
                <div className="pb-2">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveId(hotelNode.id)}
                    onMouseEnter={() => setActiveId(hotelNode.id)}
                    className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3 shadow-soft cursor-pointer"
                  >
                    <BedDouble className="size-5 shrink-0 text-amber-600" />
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                        Return to Hotel
                      </p>
                      <h3 className="font-medium text-sm">{hotelNode.name}</h3>
                    </div>
                  </div>
                </div>
              </li>
            )}
          </ol>
        </div>
      </div>

      <div className="h-[420px] border-t p-3 lg:sticky lg:top-0 lg:h-full lg:flex-1 lg:border-t-0 lg:border-l">
        <div className="relative size-full overflow-hidden rounded-3xl border shadow-soft">
          <TravelMap points={points} routePath={routePath} activeId={activeId} showRoute onSelect={setActiveId} />
        </div>
      </div>

      {/* ── OpenTripMap Place Detail Modal (Itinerary View Only) ── */}
      <AnimatePresence>
        {selectedStop && (
          <div
            className="fixed inset-0 z-[1200] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="otm-modal-title"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setSelectedStop(null)}
              className="absolute inset-0 bg-[#0b1e27]/60 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.25, ease: EASE_EDITORIAL }}
              className="relative z-10 max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-[#e4d8c4] bg-[#fcfaf6] shadow-lift"
            >
              {/* Header Photo */}
              {(placeDetails?.image || selectedStop.image) && (
                <div className="relative h-56 w-full overflow-hidden bg-[#efe7da]">
                  <img
                    src={fixWikimediaThumbUrl(placeDetails?.image || selectedStop.image)}
                    alt={placeDetails?.name || selectedStop.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      const img = e.currentTarget
                      if (!img.dataset.triedOriginal) {
                        const orig = getWikimediaOriginalUrl(img.src)
                        if (orig && orig !== img.src) {
                          img.dataset.triedOriginal = '1'
                          img.src = orig
                          return
                        }
                      }
                      img.style.display = 'none'
                    }}
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background: 'linear-gradient(180deg, rgba(11,30,39,0.2) 0%, rgba(11,30,39,0.72) 100%)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedStop(null)}
                    aria-label="Close details"
                    className="absolute top-3.5 right-3.5 flex size-9 items-center justify-center rounded-full bg-[#0b1e27]/75 text-[#fcfaf6] backdrop-blur hover:bg-[#0b1e27] cursor-pointer"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              )}

              <div className="p-6">
                {!(placeDetails?.image || selectedStop.image) && (
                  <div className="flex justify-end mb-2">
                    <button
                      type="button"
                      onClick={() => setSelectedStop(null)}
                      aria-label="Close details"
                      className="flex size-8 items-center justify-center rounded-full border hover:bg-secondary cursor-pointer"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold tracking-wider uppercase text-[#8b6324]">
                  <span>{selectedStop.kind}</span>
                  <span>·</span>
                  <span>{selectedStop.time}</span>
                  {placeDetails?.rate && (
                    <>
                      <span>·</span>
                      <span className="rounded-full bg-[#0b1e27] px-2 py-0.5 text-[10px] text-[#e6bd72]">
                        OTM Rank {placeDetails.rate}
                      </span>
                    </>
                  )}
                </div>

                <h2 id="otm-modal-title" className="mt-2 font-serif text-3xl font-medium text-[#1b1917]">
                  {placeDetails?.name || selectedStop.title}
                </h2>

                {detailsLoading ? (
                  <div className="mt-5 flex items-center gap-2.5 rounded-2xl border bg-[#f7f2ea] p-4 text-xs text-muted-foreground">
                    <Loader2 className="size-4 animate-spin text-[#c89b52]" />
                    <span>Fetching detailed information from OpenTripMap…</span>
                  </div>
                ) : detailsError ? (
                  <div className="mt-4 rounded-2xl border border-destructive/25 bg-destructive/5 p-3.5 text-xs text-destructive">
                    {detailsError}
                  </div>
                ) : null}

                {/* Rich Extracted Description */}
                <p className="mt-4 text-sm leading-relaxed text-[#433d36] whitespace-pre-line">
                  {placeDetails?.description || selectedStop.description}
                </p>

                {/* OpenTripMap Kinds / Classification Tags */}
                {placeDetails?.tags?.length > 0 && (
                  <div className="mt-5">
                    <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                      <Tag className="size-3.5 text-[#c89b52]" /> Classifications
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {placeDetails.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-[#e4d8c4] bg-[#f7f2ea] px-3 py-1 text-xs capitalize text-[#433d36]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Address & Exact Coordinates */}
                {(placeDetails?.formattedAddress || (selectedStop.lat && selectedStop.lng)) && (
                  <div className="mt-5 rounded-2xl border border-[#e4d8c4] bg-[#f7f2ea]/75 p-4 text-xs space-y-1.5">
                    {placeDetails?.formattedAddress && (
                      <p className="flex items-start gap-2 text-[#1b1917]">
                        <MapPin className="size-3.5 shrink-0 mt-0.5 text-[#8b6324]" />
                        <span>{placeDetails.formattedAddress}</span>
                      </p>
                    )}
                    {Number.isFinite(selectedStop.lat) && Number.isFinite(selectedStop.lng) && selectedStop.lat !== 0 && (
                      <p className="pl-5.5 font-mono text-[11px] text-muted-foreground">
                        {selectedStop.lat.toFixed(5)}, {selectedStop.lng.toFixed(5)}
                      </p>
                    )}
                  </div>
                )}

                {/* External Reference Links */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                  <div className="flex flex-wrap gap-2">
                    {placeDetails?.wikipediaUrl && (
                      <a
                        href={placeDetails.wikipediaUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium hover:bg-secondary"
                      >
                        <span>Wikipedia</span>
                        <ExternalLink className="size-3" />
                      </a>
                    )}
                    {placeDetails?.otmUrl && (
                      <a
                        href={placeDetails.otmUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium hover:bg-secondary"
                      >
                        <span>OpenTripMap</span>
                        <ExternalLink className="size-3" />
                      </a>
                    )}
                    {googleMapsUrl && (
                      <a
                        href={googleMapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium hover:bg-secondary"
                      >
                        <span>Google Maps</span>
                        <ExternalLink className="size-3" />
                      </a>
                    )}
                  </div>

                  <span className="text-[11px] text-muted-foreground">
                    Source: {placeDetails?.source || 'OpenTripMap'}
                  </span>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
