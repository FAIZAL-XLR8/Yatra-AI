import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Train } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTrip } from '@/context/TripContext'
import { inr } from '@/lib/data'
import { cn } from '@/lib/utils'

export function TrainCard({ train, onSelect }) {
  const navigate = useNavigate()
  const { flight: selected, selectTransport } = useTrip()

  const trainName = train.name || train.trainName || 'Express Train'
  const trainNo = train.trainNo || train.trainNumber || '12000'
  const fromCode = train.from || train.origin || 'DEL'
  const toCode = train.to || train.destination || 'JAI'
  const depTime = train.departure || train.departureTime || '--:--'
  const arrTime = train.arrival || train.arrivalTime || '--:--'
  const basePrice = train.price || train.priceInr || 850
  const classesList = Array.isArray(train.classes) && train.classes.length > 0
    ? train.classes
    : Array.isArray(train.availableClasses) && train.availableClasses.length > 0
    ? train.availableClasses.map((c) => (typeof c === 'string' ? { code: c, price: basePrice } : c))
    : [{ code: '3A', price: basePrice }]

  const [selectedClass, setSelectedClass] = useState(classesList[0]?.code || '3A')

  const currentClassObj = classesList.find((c) => c.code === selectedClass) || classesList[0]
  const currentPrice = currentClassObj?.price || basePrice
  const isSelected = selected?.trainNo === trainNo || selected?.id === train.id

  const handleSelect = async () => {
    const payload = {
      type: 'train',
      id: train.id || trainNo,
      trainNo,
      name: trainName,
      airline: `${trainName} (${trainNo})`,
      flightNo: trainNo,
      from: fromCode,
      to: toCode,
      departure: depTime,
      arrival: arrTime,
      duration: train.duration,
      travelClass: selectedClass,
      price: currentPrice,
      color: '#d97706',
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
          <span
            className="flex size-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white bg-amber-600"
            aria-hidden="true"
          >
            IR
          </span>
          <div>
            <p className="text-sm font-medium">{trainName}</p>
            <p className="text-xs text-muted-foreground">
              #{trainNo} · IRCTC Express
            </p>
          </div>
        </div>
        <span className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-foreground">
          Train
        </span>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <div>
          <p className="text-xl font-semibold tabular-nums">{depTime}</p>
          <p className="text-xs text-muted-foreground">{fromCode}</p>
        </div>
        <div className="flex flex-1 flex-col items-center gap-1">
          <span className="text-[11px] text-muted-foreground">{train.duration}</span>
          <div className="relative flex w-full items-center">
            <span className="h-px flex-1 border-t border-dashed border-foreground/25" />
            <Train className="mx-1 size-3.5 text-primary" aria-hidden="true" />
            <span className="h-px flex-1 border-t border-dashed border-foreground/25" />
          </div>
          <span className="text-[11px] text-primary">Direct Route</span>
        </div>
        <div className="text-right">
          <p className="text-xl font-semibold tabular-nums">{arrTime}</p>
          <p className="text-xs text-muted-foreground">{toCode}</p>
        </div>
      </div>

      {classesList.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
          {classesList.map((cls) => (
            <button
              key={cls.code}
              type="button"
              onClick={() => setSelectedClass(cls.code)}
              className={cn(
                'rounded-xl border px-3 py-1.5 text-xs font-medium transition-all',
                selectedClass === cls.code
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'bg-secondary text-secondary-foreground hover:bg-accent',
              )}
            >
              <span>{cls.code}</span>
              <span className="ml-1.5 opacity-80">{inr(cls.price)}</span>
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 flex items-center justify-between border-t pt-3">
        <p>
          <span className="text-lg font-semibold tabular-nums">{inr(currentPrice)}</span>
          <span className="text-xs text-muted-foreground"> / seat ({selectedClass})</span>
        </p>
        <Button
          size="sm"
          className="rounded-full px-4 text-xs font-semibold cursor-pointer"
          variant={isSelected ? 'outline' : 'default'}
          onClick={handleSelect}
        >
          {isSelected ? '✓ Selected' : 'Select Train'}
        </Button>
      </div>
    </article>
  )
}
