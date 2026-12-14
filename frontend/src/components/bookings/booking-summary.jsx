import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, CreditCard, Download, Landmark, Loader2, Minus, Plane, Plus, ShieldCheck, Smartphone } from 'lucide-react'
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
    error,
  } = useTrip()

  const [method, setMethod] = useState('upi')
  const [bookingConfirmed, setBookingConfirmed] = useState(false)
  const [confirmedBookingId, setConfirmedBookingId] = useState('')
  const [confirmedReceipt, setConfirmedReceipt] = useState(null)
  const [isPaying, setIsPaying] = useState(false)
  const [payError, setPayError] = useState(null)

  const flightTotal = (flight?.price || currentTrip?.selectedTransport?.priceInr || 12450) * travellers
  const hotelTotal = (hotel?.pricePerNight || currentTrip?.selectedHotel?.pricePerNightInr || 8200) * nights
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-8">
      <h1 className="font-serif text-4xl">Review & book</h1>
      <p className="mt-1 text-muted-foreground">
        {currentTrip?.destination || hotel?.city || 'Jaipur'} · {nights} nights · {travellers} traveller{travellers > 1 ? 's' : ''}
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
              <Link to="/planner?q=Find+flights" className="text-sm text-primary hover:underline">
                Change
              </Link>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <AirlineLogo flight={flight} />
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {flight?.airline || 'Air India'} · {flight?.flightNo || 'AI 491'}
                </p>
                <p className="text-sm text-muted-foreground">
                  {flight?.from || 'DEL'} {flight?.departure || '07:00'} → {flight?.to || 'JAI'} {flight?.arrival || '08:00'} · {flight?.duration || '1h 00m'} ·{' '}
                  {flight?.stops ? `1 stop (${flight.stopInfo || 'Via BOM'})` : 'Non-stop'}
                </p>
              </div>
              <p className="text-right text-sm">
                <span className="block font-semibold tabular-nums">{inr(flightTotal)}</span>
                <span className="text-muted-foreground">{inr(flight?.price || 4250)} × {travellers}</span>
              </p>
            </div>
          </section>

          {/* Hotel Stay Section */}
          <section className="overflow-hidden rounded-3xl border bg-card shadow-soft sm:flex" aria-labelledby="hotel-h">
            <div className="relative aspect-video sm:aspect-auto sm:w-56 bg-secondary">
              <img
                src={hotel?.image || '/images/hotel-modern.png'}
                alt={hotel?.name || 'Hotel'}
                className="h-full w-full object-cover"
                onError={(e) => { e.currentTarget.src = '/images/hotel-modern.png' }}
              />
            </div>
            <div className="flex-1 p-5">
              <div className="flex items-center justify-between">
                <h2 id="hotel-h" className="font-semibold">{hotel?.name || 'Heritage Haveli Jaipur'}</h2>
                <Link to="/planner?q=Suggest+hotels" className="text-sm text-primary hover:underline">Change</Link>
              </div>
              <p className="text-sm text-muted-foreground">
                {hotel?.area ? `${hotel.area}, ` : ''}{hotel?.city || 'Jaipur'} · ★ {hotel?.rating || 4.8}
              </p>
              <div className="mt-4 flex flex-col gap-3 border-t pt-4">
                <Stepper label="Nights" value={nights} onChange={setNights} min={1} max={14} />
                <Stepper label="Travellers" value={travellers} onChange={setTravellers} min={1} max={6} />
              </div>
            </div>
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
        <aside className="h-fit rounded-3xl bg-foreground p-6 text-background lg:sticky lg:top-6" aria-label="Price summary">
          <h2 className="font-semibold">Price summary</h2>
          <dl className="mt-5 flex flex-col gap-3 text-sm">
            <div className="flex justify-between">
              <dt className="opacity-70">Transport ({travellers} traveller{travellers > 1 ? 's' : ''})</dt>
              <dd className="tabular-nums">{inr(flightTotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="opacity-70">Hotel ({nights} night{nights > 1 ? 's' : ''})</dt>
              <dd className="tabular-nums">{inr(hotelTotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="opacity-70">GST Taxes & Fees (12%)</dt>
              <dd className="tabular-nums">{inr(taxes)}</dd>
            </div>
            <div className="mt-2 flex justify-between border-t border-background/15 pt-4 text-lg font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{inr(total)}</dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={handleCheckout}
            disabled={isPaying || loading}
            className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary font-medium text-primary-foreground transition-all hover:brightness-110 disabled:opacity-50"
          >
            {isPaying ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Opening Razorpay…
              </>
            ) : (
              `Pay ${inr(total)} with Razorpay`
            )}
          </button>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs opacity-60">
            <ShieldCheck className="size-3.5" aria-hidden="true" /> Secured by Razorpay · instant confirmation
          </p>
        </aside>
      </div>
    </div>
  )
}
