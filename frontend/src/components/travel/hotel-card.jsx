import { useNavigate } from 'react-router-dom'
import { BedDouble, MapPin, Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTrip } from '@/context/TripContext'
import { inr } from '@/lib/data'
import { cn } from '@/lib/utils'

export function HotelCard({ hotel, onSelect }) {
  const navigate = useNavigate()
  const { hotel: selected, selectHotel } = useTrip()

  const hotelId = hotel?.hotelId || hotel?.id
  const selectedId = selected?.hotelId || selected?.id
  const isSelected = Boolean(selected && hotelId && selectedId === hotelId)

  const nightPrice = hotel.pricePerNight ?? hotel.pricePerNightInr ?? null
  const locationText = hotel.area
    ? `${hotel.area}${hotel.city ? `, ${hotel.city}` : ''}`
    : hotel.city || hotel.location || 'India'
  const starRating = hotel.rating || hotel.starRating || null

  const handleSelect = async () => {
    const payload = {
      hotelId: hotelId || hotel.name,
      id: hotelId || hotel.name,
      name: hotel.name,
      city: hotel.city,
      area: hotel.area,
      location: hotel.location,
      rating: starRating,
      starRating,
      pricePerNight: nightPrice,
      pricePerNightInr: nightPrice,
      image: hotel.image,
      amenities: hotel.amenities,
      geoCode: hotel.geoCode,
    }
    if (onSelect) {
      onSelect(payload)
    } else {
      await selectHotel?.(payload)
      navigate('/bookings')
    }
  }

  return (
    <article
      className={cn(
        'group overflow-hidden rounded-2xl border bg-card shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift',
        isSelected && 'border-primary/40 ring-1 ring-primary/20',
      )}
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-secondary flex items-center justify-center">
        {hotel.image ? (
          <img
            src={hotel.image}
            alt={`${hotel.name} in ${locationText}`}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex flex-col items-center gap-1 text-muted-foreground">
            <BedDouble className="size-8 opacity-40" />
            <span className="text-[11px]">No photo provided</span>
          </div>
        )}
        {hotel.tag && (
          <span className="absolute top-3 left-3 rounded-full bg-background/90 px-2.5 py-1 text-[11px] font-medium backdrop-blur">
            {hotel.tag}
          </span>
        )}
        {starRating && (
          <span className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-foreground/80 px-2 py-1 text-xs font-medium text-background backdrop-blur">
            <Star className="size-3 fill-current text-amber-400" aria-hidden="true" />
            {starRating}
          </span>
        )}
      </div>
      <div className="p-4">
        <h3 className="font-medium text-pretty line-clamp-1">{hotel.name}</h3>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground line-clamp-1">
          <MapPin className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{locationText}</span>
          {hotel.reviews ? ` · ${hotel.reviews.toLocaleString('en-IN')} reviews` : ''}
        </p>
        {hotel.amenities && hotel.amenities.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Amenities">
            {hotel.amenities.slice(0, 4).map((a) => (
              <li key={a} className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-secondary-foreground">
                {a}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex items-center justify-between">
          <p>
            <span className="text-lg font-semibold tabular-nums">
              {nightPrice !== null ? inr(nightPrice) : 'Rate N/A'}
            </span>
            {nightPrice !== null && <span className="text-xs text-muted-foreground"> / night</span>}
          </p>
          <Button
            size="sm"
            variant={isSelected ? 'default' : 'outline'}
            className="rounded-full px-4 text-xs font-semibold cursor-pointer"
            onClick={handleSelect}
          >
            {isSelected ? '✓ Reserved' : 'Reserve Stay'}
          </Button>
        </div>
      </div>
    </article>
  )
}
