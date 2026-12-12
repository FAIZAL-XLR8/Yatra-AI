import { useNavigate } from 'react-router-dom'
import { Plane } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTrip } from '@/context/TripContext'
import { inr } from '@/lib/data'
import { cn } from '@/lib/utils'

export function AirlineLogo({ flight, className }) {
  const name = flight?.airline || flight?.operatorName || 'AI'
  const code = flight?.code || flight?.carrier || name.slice(0, 2).toUpperCase() || '6E'
  const color = flight?.color || '#0052cc'

  return (
    <span
      className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white', className)}
      style={{ background: color }}
      aria-hidden="true"
    >
      {code}
    </span>
  )
}

export function FlightCard({ flight, onSelect }) {
  const navigate = useNavigate()
  const { flight: selected, selectTransport } = useTrip()

  const airline = flight.airline || flight.operatorName || 'Airline'
  const flightNo = flight.flightNo || flight.flightNumber || flight.identifier || ''
  const fromCode = flight.from || flight.origin || 'DEL'
  const toCode = flight.to || flight.destination || 'JAI'
  const depTime = flight.departure || flight.departureTime || '--:--'
  const arrTime = flight.arrival || flight.arrivalTime || '--:--'
  const priceVal = flight.price || flight.priceInr || 3500

  const isSelected = selected?.id === flight?.id || (flightNo && selected?.flightNo === flightNo)

  const handleSelect = async () => {
    const payload = {
      type: 'flight',
      id: flight.id || flightNo,
      airline,
      flightNo,
      from: fromCode,
      to: toCode,
      departure: depTime,
      arrival: arrTime,
      price: priceVal,
      duration: flight.duration,
      color: flight.color,
    }
    if (onSelect) {
      onSelect(payload)
    } else {
      await selectTransport?.(payload)
      navigate('/bookings')
    }
  }

  return (
    <article
      className={cn(
        'group rounded-2xl border bg-card p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift',
        isSelected && 'border-primary/40 ring-1 ring-primary/20',
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <AirlineLogo flight={flight} />
          <div>
            <p className="text-sm font-medium">{airline}</p>
            <p className="text-xs text-muted-foreground">
              {flightNo} · {flight.cabin || flight.cabinClass || 'Economy'}
            </p>
          </div>
        </div>
        {flight.tag && (
          <span className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-foreground">
            {flight.tag}
          </span>
        )}
      </div>

      <div className="mt-4 flex items-center gap-3">
        <div>
          <p className="text-xl font-semibold tabular-nums">{depTime}</p>
          <p className="text-xs text-muted-foreground">{fromCode}</p>
        </div>
        <div className="flex flex-1 flex-col items-center gap-1">
          <span className="text-[11px] text-muted-foreground">{flight.duration}</span>
          <div className="relative flex w-full items-center">
            <span className="h-px flex-1 border-t border-dashed border-foreground/25" />
            <Plane className="mx-1 size-3.5 text-primary" aria-hidden="true" />
            <span className="h-px flex-1 border-t border-dashed border-foreground/25" />
          </div>
          <span className={cn('text-[11px]', flight.stops ? 'text-muted-foreground' : 'text-primary')}>
            {flight.stops ? `${flight.stops} stop · ${flight.stopInfo || 'Layover'}` : 'Non-stop'}
          </span>
        </div>
        <div className="text-right">
          <p className="text-xl font-semibold tabular-nums">{arrTime}</p>
          <p className="text-xs text-muted-foreground">{toCode}</p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t pt-3">
        <p>
          <span className="text-lg font-semibold tabular-nums">{inr(priceVal)}</span>
          <span className="text-xs text-muted-foreground"> / person</span>
        </p>
        <Button
          size="sm"
          className="rounded-full px-4 text-xs font-semibold cursor-pointer"
          variant={isSelected ? 'outline' : 'default'}
          onClick={handleSelect}
        >
          {isSelected ? '✓ Selected' : 'Select Flight'}
        </Button>
      </div>
    </article>
  )
}
