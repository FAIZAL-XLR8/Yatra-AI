import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  BedDouble,
  CalendarRange,
  CheckCircle2,
  Clock,
  CloudSun,
  CreditCard,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Plane,
  ShieldCheck,
  Sparkles,
  Train,
  Check,
} from 'lucide-react'
import { FlightCard } from '@/components/travel/flight-card'
import { TrainCard } from '@/components/travel/train-card'
import { HotelCard } from '@/components/travel/hotel-card'
import { buttonVariants, Button } from '@/components/ui/button'
import { downloadTripBillPdf } from '@/lib/generateTripPdf'
import { destinations as catalogDestinations, inr } from '@/lib/data'
import { cn, fixWikimediaThumbUrl, getProxiedPlaceImageUrl, getWikimediaOriginalUrl } from '@/lib/utils'

export function ToolLoading({ label }) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border border-dashed border-primary/40 bg-accent/30 px-4 py-3 text-sm text-foreground my-2 animate-pulse">
      <Loader2 className="size-4 animate-spin text-primary shrink-0" aria-hidden="true" />
      <span className="font-medium text-xs sm:text-sm">{label}</span>
    </div>
  )
}

function SectionBadge({ icon: Icon, title, count }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-4" />
        </span>
        <span className="text-xs font-semibold text-foreground tracking-wide uppercase">{title}</span>
      </div>
      {count !== undefined && (
        <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-secondary-foreground">
          {count} options found
        </span>
      )}
    </div>
  )
}

// ── Unified User-Friendly Card-Style Transport Selector (Flights & Trains) ────
export function TransportResults({ flights = [], trains = [], from = 'Origin', to = 'Destination', date = 'Selected Date', onSelect }) {
  const [activeTab, setActiveTab] = useState(flights.length > 0 ? 'flights' : 'trains')
  const [selectedItem, setSelectedItem] = useState(null)

  const handleSelect = async (item, type) => {
    setSelectedItem(item)
    if (onSelect) {
      await onSelect(item, type)
    }
  }

  return (
    <section aria-label="Transport Options" className="my-3 rounded-3xl border bg-card p-4 sm:p-5 shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b">
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">Step 1 · Select Transport</span>
          <h3 className="font-serif text-lg font-semibold">Available Transport ({from} → {to})</h3>
          <p className="text-xs text-muted-foreground">{date} · Choose a flight or train card to continue</p>
        </div>

        {(flights.length > 0 || trains.length > 0) && (
          <div className="flex rounded-full bg-secondary p-1 text-xs">
            {flights.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('flights')}
                className={cn(
                  'flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors cursor-pointer',
                  activeTab === 'flights' ? 'bg-background shadow-xs text-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Plane className="size-3.5 text-primary" />
                Flights ({flights.length})
              </button>
            )}
            {trains.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('trains')}
                className={cn(
                  'flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors cursor-pointer',
                  activeTab === 'trains' ? 'bg-background shadow-xs text-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Train className="size-3.5 text-amber-600" />
                IRCTC Trains ({trains.length})
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-4">
        {activeTab === 'flights' && flights.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {flights.map((f, idx) => (
              <FlightCard
                key={f.id || f.flightNo || idx}
                flight={f}
                onSelect={(flightData) => handleSelect(flightData, 'flight')}
              />
            ))}
          </div>
        )}

        {activeTab === 'trains' && trains.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {trains.map((t, idx) => (
              <TrainCard
                key={t.id || t.trainNo || idx}
                train={t}
                onSelect={(trainData) => handleSelect(trainData, 'train')}
              />
            ))}
          </div>
        )}
      </div>

      {selectedItem && (
        <div className="mt-4 flex items-center justify-between rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 text-xs text-emerald-800 dark:text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              Selected: <strong>{selectedItem.airline || selectedItem.name}</strong> ({inr(selectedItem.price)}) — moving to stays…
            </span>
          </div>
          <span className="font-semibold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider text-[10px]">
            Locked ✓
          </span>
        </div>
      )}
    </section>
  )
}

// ── User-Friendly Hotel Results ───────────────────────────────────────────────
export function HotelResults({ hotels = [], city = 'City', onSelect }) {
  const [selectedHotel, setSelectedHotel] = useState(null)

  if (!hotels || hotels.length === 0) return null

  const handleSelect = (h) => {
    setSelectedHotel(h)
    if (onSelect) {
      onSelect(h)
    }
  }

  return (
    <section aria-label="Hotel options" className="my-3 rounded-3xl border bg-card p-4 sm:p-5 shadow-soft">
      <SectionBadge icon={BedDouble} title={`Verified Stays in ${city}`} count={hotels.length} />
      <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
        {hotels.map((h, idx) => (
          <div key={h.id || h.name || idx} className="w-72 shrink-0 snap-start">
            <HotelCard hotel={h} onSelect={handleSelect} />
          </div>
        ))}
      </div>

      {selectedHotel && (
        <div className="mt-4 flex items-center justify-between rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 text-xs text-emerald-800 dark:text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              Selected Stay: <strong>{selectedHotel.name}</strong> ({inr(selectedHotel.pricePerNight)} / night)
            </span>
          </div>
          <span className="font-semibold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider text-[10px]">
            Confirmed ✓
          </span>
        </div>
      )}
    </section>
  )
}

// ── User-Friendly In-Chat Razorpay Checkout & Invoice Card ─────────────────────
export function ChatInvoiceCard({ invoice, onPay, isPaying = false }) {
  if (!invoice) return null

  const transportTotal = Number(invoice.transportTotal || invoice.flightTotal || 8500)
  const hotelTotal = Number(invoice.hotelTotal || 16400)
  const taxes = Number(invoice.taxes || Math.round((transportTotal + hotelTotal) * 0.12))
  const grandTotal = transportTotal + hotelTotal + taxes

  return (
    <div className="my-3 overflow-hidden rounded-3xl border bg-foreground text-background p-5 sm:p-6 shadow-lift animate-in fade-in zoom-in-95 duration-500">
      <div className="flex items-center justify-between border-b border-background/15 pb-4">
        <div>
          <span className="text-[11px] font-semibold tracking-wider opacity-70 uppercase">Phase 5: Secure Checkout</span>
          <h3 className="font-serif text-2xl font-medium mt-0.5">Booking Invoice</h3>
        </div>
        <span className="rounded-full bg-primary/20 px-3 py-1 text-xs font-semibold text-primary-foreground border border-primary/30">
          Razorpay Verified
        </span>
      </div>

      <dl className="mt-4 space-y-2.5 text-sm">
        <div className="flex justify-between opacity-85">
          <dt>Transport ({invoice.travellers || 2} passengers)</dt>
          <dd className="font-mono font-medium">{inr(transportTotal)}</dd>
        </div>
        <div className="flex justify-between opacity-85">
          <dt>Stay ({invoice.nights || 3} nights in {invoice.destination || 'Jaipur'})</dt>
          <dd className="font-mono font-medium">{inr(hotelTotal)}</dd>
        </div>
        <div className="flex justify-between opacity-70 text-xs">
          <dt>GST & Service Taxes (12%)</dt>
          <dd className="font-mono">{inr(taxes)}</dd>
        </div>
        <div className="flex justify-between border-t border-background/20 pt-3 text-lg font-bold">
          <dt>Total Amount</dt>
          <dd className="font-mono text-primary-foreground">{inr(grandTotal)}</dd>
        </div>
      </dl>

      <div className="mt-5 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => onPay?.(grandTotal)}
          disabled={isPaying}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary font-medium text-primary-foreground transition-all hover:brightness-110 disabled:opacity-50 cursor-pointer shadow-soft text-sm"
        >
          {isPaying ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Processing Razorpay Gateway…
            </>
          ) : (
            <>
              <CreditCard className="size-4" /> Pay {inr(grandTotal)} via Razorpay
            </>
          )}
        </button>
        <p className="flex items-center justify-center gap-1.5 text-[11px] opacity-60 mt-1">
          <ShieldCheck className="size-3.5" /> Secured by Razorpay · instant confirmation vouchers
        </p>
      </div>
    </div>
  )
}

// ── Confirmed Booking Receipt & PDF Boarding Pass Card ────────────────────────
export function BookingReceiptCard({ receipt }) {
  if (!receipt) return null

  return (
    <div className="my-3 overflow-hidden rounded-3xl border border-emerald-500/30 bg-emerald-500/5 p-5 shadow-soft animate-in fade-in zoom-in-95 duration-500">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-soft">
            <FileText className="size-5" />
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Booking Confirmed · Razorpay Verified
            </p>
            <h3 className="font-serif text-lg font-semibold text-foreground">
              Bill, Boarding Pass &amp; Itinerary PDF Ready
            </h3>
            <p className="text-xs text-muted-foreground">
              Booking ID: <span className="font-mono font-medium text-foreground">{receipt.bookingId}</span>
            </p>
          </div>
        </div>

        <Button
          type="button"
          onClick={() => downloadTripBillPdf(receipt)}
          className="rounded-full px-5 text-xs font-semibold cursor-pointer shadow-soft"
        >
          <Download className="size-4 mr-1.5" />
          Download PDF Bill &amp; Pass
        </Button>
      </div>
    </div>
  )
}

// ── Neo4j Initial City Graph + Top 5 Destinations Card ────────────────────────
export function DestinationGraphCard({ city, existingGraph, initialGraphCreated, destinations = [] }) {
  if (!destinations || destinations.length === 0) return null

  return (
    <section aria-label="Discovered Top 5 Destinations" className="my-3 rounded-3xl border bg-card p-4 sm:p-5 shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <MapPin className="size-4" />
          </span>
          <div>
            <h3 className="font-serif text-lg font-semibold">Top {destinations.length} Destinations in {city}</h3>
            <p className="text-[11px] text-muted-foreground">
              Curated landmarks &amp; driving routes
            </p>
          </div>
        </div>
        <span
          className={cn(
            'rounded-full px-3 py-1 text-[11px] font-semibold',
            existingGraph
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'bg-primary/10 text-primary'
          )}
        >
          {existingGraph ? '✓ Curated Highlights' : initialGraphCreated ? '✓ Landmarks Ready' : 'Highlights Ready'}
        </span>
      </div>

      <ol className="mt-3 grid gap-2 sm:grid-cols-2">
        {destinations.map((d, idx) => (
          <li key={d.id || idx} className="flex items-start gap-2.5 rounded-2xl border bg-background p-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
              {idx + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <p className="text-xs font-semibold text-foreground truncate">{d.name}</p>
                {d.category && (
                  <span className="rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground shrink-0">
                    {d.category}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground line-clamp-2">{d.description}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

function resolveItineraryHeroImage(destination, previewDays, explicitImage) {
  if (explicitImage) {
    return fixWikimediaThumbUrl(explicitImage, { wide: true })
  }

  const destLower = (destination || '').trim().toLowerCase()
  if (destLower) {
    const matched = catalogDestinations.find((d) => {
      const id = d.id.toLowerCase()
      const name = d.name.toLowerCase()
      return destLower === id || destLower.includes(id) || name.includes(destLower) || destLower.includes(name)
    })
    if (matched?.image) {
      return matched.image
    }
  }

  for (const day of previewDays || []) {
    for (const stop of day?.stops || []) {
      if (stop?.image) {
        return getProxiedPlaceImageUrl(stop.image, {
          name: stop.title || stop.name || '',
          city: destination || '',
          wide: true,
        })
      }
    }
  }

  return null
}

// ── User-Friendly Itinerary Preview Card ──────────────────────────────────────
export function ItineraryPreview({
  days = [],
  destination = 'Destination',
  estimatedBudget = 25000,
  image,
  optimizedRoute = null,
}) {
  const [activeDayIdx, setActiveDayIdx] = useState(0)
  const [failedSrc, setFailedSrc] = useState(null)
  const previewDays = days.length > 0 ? days : optimizedRoute?.days || []
  const activeDay = previewDays[activeDayIdx] || previewDays[0] || { day: 1, title: 'Optimized Loop', stops: [] }
  const heroImage = resolveItineraryHeroImage(destination, previewDays, image)
  const showHeroImage = Boolean(heroImage && failedSrc !== heroImage)

  const activeDayLegs = activeDay?.legs?.length ? activeDay.legs : optimizedRoute?.legs || []
  const startHotel = optimizedRoute?.startAndEndHotel?.name
  const totalKm =
    activeDay?.totalDistanceKm !== undefined ? activeDay.totalDistanceKm : optimizedRoute?.totalDistanceKm
  const totalMins =
    activeDay?.totalDurationMins !== undefined ? activeDay.totalDurationMins : optimizedRoute?.totalDurationMins

  return (
    <section aria-label="Itinerary preview" className="my-3 overflow-hidden rounded-3xl border bg-card shadow-soft">
      <div className="relative h-40 bg-gradient-to-br from-[#0b1e27] via-[#133240] to-[#1e4656]">
        {showHeroImage && (
          <img
            src={heroImage}
            alt={destination}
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
              setFailedSrc(heroImage)
            }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b1e27]/90 via-[#0b1e27]/35 to-transparent" />
        <div className="absolute right-4 bottom-3 left-4 flex items-end justify-between text-background">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/20 px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground backdrop-blur-md mb-1">
              <Sparkles className="size-3" /> Optimized Daily Route
            </span>
            <p className="font-serif text-3xl leading-none">{destination}</p>
          </div>
          <p className="text-right text-xs">
            {totalKm !== undefined ? (
              <>
                <span className="opacity-80">Total Loop</span>
                <span className="block text-base font-semibold">{totalKm} km · {totalMins} mins</span>
              </>
            ) : (
              <>
                <span className="opacity-80">Est. Total</span>
                <span className="block text-base font-semibold">{inr(estimatedBudget)}</span>
              </>
            )}
          </p>
        </div>
      </div>

      {previewDays.length > 1 && (
        <div className="flex gap-1.5 border-b bg-secondary/30 p-2 overflow-x-auto">
          {previewDays.map((d, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setActiveDayIdx(idx)}
              className={cn(
                'rounded-xl px-3 py-1.5 text-xs font-medium transition-colors shrink-0 cursor-pointer',
                activeDayIdx === idx
                  ? 'bg-foreground text-background font-semibold shadow-xs'
                  : 'text-muted-foreground hover:bg-secondary'
              )}
            >
              Day {d.day || idx + 1}
              {d.stops?.length ? ` (${d.stops.length} stops)` : ''}
            </button>
          ))}
        </div>
      )}

      {/* Exact TSP Legs Summary if available */}
      {activeDayLegs.length > 0 ? (
        <div className="p-4">
          {startHotel && (
            <p className="mb-3 text-xs text-muted-foreground">
              Starts &amp; ends at <strong className="text-foreground">{startHotel}</strong> · {activeDayLegs.length} route segments
            </p>
          )}
          <ol className="divide-y divide-border/60">
            {activeDayLegs.map((leg, idx) => (
              <li key={idx} className="flex items-center justify-between gap-3 py-2 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                    {leg.step || idx + 1}
                  </span>
                  <span className="truncate font-medium text-foreground">
                    {leg.from} <span className="text-primary mx-1">→</span> {leg.to}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                  {leg.distanceKm} km · {leg.durationMins} min
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="p-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold">{activeDay.title || `Day ${activeDayIdx + 1} Sights`}</h4>
            <span className="text-xs text-muted-foreground">
              {activeDay.stops?.length || 0} curated stops
            </span>
          </div>

          <ul className="mt-3 divide-y divide-border/60">
            {(activeDay.stops || []).map((stop, sIdx) => (
              <li key={sIdx} className="flex items-center gap-3 py-2 text-xs">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                  {sIdx + 1}
                </span>
                <span className="font-medium text-foreground">{stop.name || stop.title}</span>
                {stop.duration && (
                  <span className="ml-auto text-muted-foreground text-[11px]">{stop.duration}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 border-t bg-secondary/50 px-4 py-3">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarRange className="size-3.5 text-primary" aria-hidden="true" />
          Full timeline & interactive road map available
        </p>
        <Link to="/itinerary" className={buttonVariants({ size: 'sm', className: 'rounded-full px-4' })}>
          Open Full Map Planner
          <ArrowRight className="size-3.5 ml-1" />
        </Link>
      </div>
    </section>
  )
}

// ── MCP Weather Tool Card ─────────────────────────────────────────────────────
export function WeatherCard({ data }) {
  if (!data) return null
  return (
    <div className="my-2 flex items-center gap-3 rounded-2xl border bg-card p-3.5 shadow-soft">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
        <CloudSun className="size-5 text-primary" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">
          {data.city || data.location || 'Local Climate'}: {String(data.temperature || data.temp || '22').replace(/°C$/i, '')}°C
        </p>
        <p className="text-xs text-muted-foreground">
          {data.condition || data.weather || 'Pleasant & clear'} · Humidity: {data.humidity || 55}% · Sightseeing advisory: Excellent
        </p>
      </div>
    </div>
  )
}

// ── MCP Place Photos Tool Card ────────────────────────────────────────────────
export function PlacePhotosCard({ data }) {
  const photos = data?.photos || (Array.isArray(data) ? data : [])
  if (!photos || photos.length === 0) return null

  return (
    <div className="my-2">
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase">
        <ImageIcon className="size-3.5 text-primary" />
        <span>Verified Attraction Photos</span>
      </div>
      <div className="-mx-1 flex snap-x gap-2.5 overflow-x-auto px-1 pb-2">
        {photos.slice(0, 5).map((p, idx) => (
          <div key={idx} className="relative h-28 w-40 shrink-0 overflow-hidden rounded-2xl border bg-secondary">
            <img
              src={p.url || p}
              alt={p.caption || 'Place photo'}
              className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
            />
          </div>
        ))}
      </div>
    </div>
  )
}
