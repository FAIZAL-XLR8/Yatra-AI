import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, CreditCard, Download, Landmark, Loader2, Minus, Plane, Plus, ShieldCheck, Smartphone, Sparkles } from 'lucide-react'
import { AirlineLogo } from '@/components/travel/flight-card'
import { useTrip } from '@/context/TripContext'
import { useAuth } from '@/context/AuthContext'
import { buttonVariants, Button } from '@/components/ui/button'
import { downloadTripBillPdf } from '@/lib/generateTripPdf'
import { inr } from '@/lib/data'
import { cn } from '@/lib/utils'

// ZERO wallet methods - direct payments only via Razorpay (UPI, Cards, Netbanking)
const paymentMethods = [
  { id: 'upi', label: 'UPI / QR', icon: Smartphone, desc: 'Google Pay, PhonePe, Paytm' },
  { id: 'card', label: 'Credit / Debit Card', icon: CreditCard, desc: 'Visa, MasterCard, RuPay' },
  { id: 'netbanking', label: 'Net Banking', icon: Landmark, desc: 'All Indian Banks' },
]

function Stepper({ label, value, onChange, min, max }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          className="flex size-8 items-center justify-center rounded-full border hover:bg-secondary disabled:opacity-40"
          aria-label={`Decrease ${label}`}
        >
          <Minus className="size-3.5" />
        </button>
        <span className="w-5 text-center font-medium tabular-nums" aria-live="polite">
          {value}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          className="flex size-8 items-center justify-center rounded-full border hover:bg-secondary disabled:opacity-40"
          aria-label={`Increase ${label}`}
        >
          <Plus className="size-3.5" />
        </button>
      </div>
    </div>
  )
}

export function BookingSummary() {
  const { user } = useAuth()
  const {
    tripId,
    currentTrip,
    flight,
    hotel,
    nights,
    travellers,
    setNights,
    setTravellers,
    payWithRazorpay,
    loading,
  } = useTrip()

  const [method, setMethod] = useState('upi')
  const [bookingConfirmed, setBookingConfirmed] = useState(false)
  const [confirmedBookingId, setConfirmedBookingId] = useState('')
  const [confirmedReceipt, setConfirmedReceipt] = useState(null)
  const [isPaying, setIsPaying] = useState(false)
  const [payError, setPayError] = useState(null)

  const activeTransport = flight || (currentTrip?.selectedTransport?.identifier ? currentTrip.selectedTransport : null)
  const activeHotel = hotel || (currentTrip?.selectedHotel?.name ? currentTrip.selectedHotel : null)
  const hasActiveBooking = Boolean(activeTransport || activeHotel)

  const unitTransportPrice = Number(activeTransport?.priceInr ?? activeTransport?.price ?? 0)
  const flightTotal = unitTransportPrice * travellers
  const unitHotelPrice = Number(activeHotel?.pricePerNightInr ?? activeHotel?.pricePerNight ?? 0)
  const hotelTotal = unitHotelPrice * nights
  const taxes = Math.round((flightTotal + hotelTotal) * 0.12)
  const total = flightTotal + hotelTotal + taxes

  const handleCheckout = async () => {
    setIsPaying(true)
    setPayError(null)

    try {
      const result = await payWithRazorpay({
        flightId: flight?.id || 'FL-DEFAULT',
        hotelId: hotel?.id || 'HT-DEFAULT',
        travellers,
        nights,
        totalAmount: total,
      })

      if (result && (result.bookingId || result.razorpayPaymentId || result.success)) {
        const bId = result.bookingId || result.razorpayPaymentId || `YTR-${Date.now()}`
        const trip = result.updatedTrip || currentTrip
        const tCost = Number(result.invoice?.transport?.priceInr ?? trip?.selectedTransport?.priceInr ?? flightTotal)
        const hCost = Number(result.invoice?.hotel?.totalPriceInr ?? trip?.selectedHotel?.totalPriceInr ?? hotelTotal)
        const gst = Math.round((tCost + hCost) * 0.12)
        const receiptPayload = {
          bookingId: bId,
          razorpayOrderId: result.razorpayOrderId || trip?.razorpayOrderId,
          razorpayPaymentId: result.razorpayPaymentId || bId,
          tripId: trip?._id || tripId,
          passengerName: user?.name,
          passengerEmail: user?.email,
          origin: trip?.tripSpec?.origin || flight?.from,
          destination: trip?.tripSpec?.destination || hotel?.city || flight?.to,
          departureDate: trip?.tripSpec?.departureDate,
          travellers: trip?.tripSpec?.passengers || travellers,
          nights: trip?.selectedHotel?.nights || nights,
          transport: trip?.selectedTransport || flight,
          hotel: trip?.selectedHotel || hotel,
          itinerary: trip?.itinerary,
          transportTotal: tCost,
          hotelTotal: hCost,
          taxes: gst,
          grandTotal: tCost + hCost + gst,
        }
        setConfirmedBookingId(bId)
        setConfirmedReceipt(receiptPayload)
        setBookingConfirmed(true)
        try {
          downloadTripBillPdf(receiptPayload)
        } catch (pdfErr) {
          console.warn('Auto PDF download skipped:', pdfErr.message)
        }
      }
    } catch (err) {
      console.error('Payment checkout failed:', err)
      setPayError(err.response?.data?.message || err.message || 'Payment initiation failed. Please check credentials or retry.')
    } finally {
      setIsPaying(false)
    }
  }

  if (bookingConfirmed) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-20 text-center animate-in fade-in zoom-in-95 duration-500">
        <span className="flex size-16 items-center justify-center rounded-full bg-accent text-primary">
          <CheckCircle2 className="size-8" aria-hidden="true" />
        </span>
        <h1 className="mt-6 font-serif text-4xl">
          You&apos;re going to {currentTrip?.tripSpec?.destination || currentTrip?.destination || hotel?.city || 'Jaipur'}!
        </h1>
        <p className="mt-2 text-muted-foreground">
          Booking <span className="font-mono font-medium text-foreground">{confirmedBookingId}</span> is confirmed via Razorpay. Your PDF bill &amp; boarding pass has been generated.
        </p>
        <p className="mt-4 text-sm">
          Paid <span className="font-semibold">{inr(confirmedReceipt?.grandTotal ?? total)}</span> via Razorpay Secure Gateway
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {confirmedReceipt && (
            <Button
              type="button"
              size="lg"
              onClick={() => downloadTripBillPdf(confirmedReceipt)}
              className="rounded-full px-5 cursor-pointer"
            >
              <Download className="size-4 mr-2" />
              Download Bill &amp; Pass (PDF)
            </Button>
          )}
          <Link to="/itinerary" className={buttonVariants({ size: 'lg', variant: 'outline', className: 'rounded-full px-5' })}>
            View itinerary
          </Link>
          <Link to="/trips" className={buttonVariants({ size: 'lg', variant: 'outline', className: 'rounded-full px-5' })}>
            My trips
          </Link>
        </div>
      </div>
    )
  }

  if (!hasActiveBooking && !bookingConfirmed) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center md:px-8">
        <div className="rounded-3xl border border-dashed border-[#d9c8a9] bg-[#fcfaf6] p-12 shadow-soft">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#0b1e27] text-[#e6bd72]">
            <Sparkles className="size-5" aria-hidden="true" />
          </span>
          <h1 className="mt-4 font-serif text-3xl font-medium">No active booking to review</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Select a live flight or IRCTC train and a hotel in the AI Planner first. Once chosen, your real itemized invoice and Razorpay checkout will appear here.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/planner" className="btn-gold inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold">
              <span>Plan a Journey</span>
              <ArrowRight className="size-3.5" />
            </Link>
            <Link to="/trips" className="inline-flex items-center gap-2 rounded-full border bg-white px-5 py-2.5 text-xs font-medium hover:bg-secondary">
              My Trips
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-8">
      <h1 className="font-serif text-4xl">Review & book</h1>
      <p className="mt-1 text-muted-foreground">
        {currentTrip?.tripSpec?.destination || activeHotel?.city || activeTransport?.to || 'Destination'} · {nights} nights · {travellers} traveller{travellers > 1 ? 's' : ''}
      </p>

      {payError && (
        <div className="mt-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          {payError}
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-6">
          {/* Flight / Transport Section */}
          <section className="rounded-3xl border bg-card p-5 shadow-soft" aria-labelledby="flight-h">
            <div className="flex items-center justify-between">
              <h2 id="flight-h" className="flex items-center gap-2 font-semibold">
                <Plane className="size-4 text-primary" aria-hidden="true" /> Transport (Flight / Train)
              </h2>
              <Link to="/planner" className="text-sm text-primary hover:underline">
                Change
              </Link>
            </div>
            {activeTransport ? (
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <AirlineLogo flight={activeTransport} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {activeTransport.airline || activeTransport.operatorName || 'Selected Carrier'} ·{' '}
                    {activeTransport.flightNo || activeTransport.flightNumber || activeTransport.identifier || ''}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {activeTransport.from || activeTransport.origin || ''} {activeTransport.departure || activeTransport.departureTime || ''} →{' '}
                    {activeTransport.to || activeTransport.destination || ''} {activeTransport.arrival || activeTransport.arrivalTime || ''}
                    {activeTransport.duration ? ` · ${activeTransport.duration}` : ''}
                  </p>
                </div>
                <p className="text-right text-sm">
                  <span className="block font-semibold tabular-nums">{inr(flightTotal)}</span>
                  <span className="text-muted-foreground">{inr(unitTransportPrice)} × {travellers}</span>
                </p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                No flight or train selected yet. Choose one in the AI Planner.
              </p>
            )}
          </section>

          {/* Hotel Stay Section */}
          <section className="overflow-hidden rounded-3xl border bg-card shadow-soft sm:flex" aria-labelledby="hotel-h">
            {activeHotel ? (
              <>
                <div className="relative aspect-video sm:aspect-auto sm:w-56 bg-secondary">
                  <img
                    src={activeHotel.image || '/images/hotel-modern.png'}
                    alt={activeHotel.name}
                    className="h-full w-full object-cover"
                    onError={(e) => { e.currentTarget.src = '/images/hotel-modern.png' }}
                  />
                </div>
                <div className="flex-1 p-5">
                  <div className="flex items-center justify-between">
                    <h2 id="hotel-h" className="font-semibold">{activeHotel.name}</h2>
                    <Link to="/planner" className="text-sm text-primary hover:underline">Change</Link>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {activeHotel.area || activeHotel.location ? `${activeHotel.area || activeHotel.location}, ` : ''}
                    {activeHotel.city || currentTrip?.tripSpec?.destination || ''}
                    {activeHotel.rating || activeHotel.starRating ? ` · ★ ${activeHotel.rating || activeHotel.starRating}` : ''}
                  </p>
                  <div className="mt-4 flex flex-col gap-3 border-t pt-4">
                    <Stepper label="Nights" value={nights} onChange={setNights} min={1} max={14} />
                    <Stepper label="Travellers" value={travellers} onChange={setTravellers} min={1} max={6} />
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 p-5">
                <div className="flex items-center justify-between">
                  <h2 id="hotel-h" className="font-semibold">Accommodation</h2>
                  <Link to="/planner" className="text-sm text-primary hover:underline">Select Stay</Link>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  No hotel selected yet. Pick a verified stay in the AI Planner to include it in this invoice.
                </p>
              </div>
            )}
          </section>

          {/* Payment Method Selector (Strictly Razorpay Direct Channels - NO Wallet) */}
          <section className="rounded-3xl border bg-card p-5 shadow-soft" aria-labelledby="pay-h">
            <div className="flex items-center justify-between">
              <h2 id="pay-h" className="font-semibold">Payment method</h2>
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Razorpay Verified 256-bit Encryption</span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Payment method">
              {paymentMethods.map(({ id, label, icon: Icon, desc }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={method === id}
                  onClick={() => setMethod(id)}
                  className={cn(
                    'flex flex-col items-start gap-1 rounded-2xl border p-4 text-left transition-all',
                    method === id ? 'border-primary bg-accent/50 ring-1 ring-primary' : 'hover:bg-secondary',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Icon className="size-4 text-primary" aria-hidden="true" />
                    <span className="text-sm font-medium">{label}</span>
                  </div>
                  <span className="mt-1 text-xs text-muted-foreground">{desc}</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Itemized Price Summary Side Panel */}
        <aside className="h-fit rounded-3xl bg-[#0b1e27] p-6 text-[#fcfaf6] border border-[#e6bd72]/25 shadow-lift lg:sticky lg:top-6" aria-label="Price summary">
          <p className="text-[10px] font-semibold tracking-[0.22em] text-[#e6bd72] uppercase">Verified Invoice</p>
          <h2 className="mt-1 font-serif text-2xl font-medium">Price summary</h2>
          <dl className="mt-5 flex flex-col gap-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-[#a8bac2]">Transport ({travellers} traveller{travellers > 1 ? 's' : ''})</dt>
              <dd className="tabular-nums">{inr(flightTotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#a8bac2]">Hotel ({nights} night{nights > 1 ? 's' : ''})</dt>
              <dd className="tabular-nums">{inr(hotelTotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#a8bac2]">GST Taxes & Fees (12%)</dt>
              <dd className="tabular-nums">{inr(taxes)}</dd>
            </div>
            <div className="mt-2 flex justify-between border-t border-white/15 pt-4 text-lg font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums text-[#e6bd72]">{inr(total)}</dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={handleCheckout}
            disabled={isPaying || loading}
            className="btn-gold mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {isPaying ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Opening Razorpay…
              </>
            ) : (
              `Pay ${inr(total)} with Razorpay`
            )}
          </button>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-[#a8bac2]">
            <ShieldCheck className="size-3.5 text-[#e6bd72]" aria-hidden="true" /> Secured by Razorpay · instant confirmation
          </p>
        </aside>
      </div>
    </div>
  )
}
