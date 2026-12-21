import { Sparkles } from 'lucide-react'
import {
  TransportResults,
  HotelResults,
  DestinationGraphCard,
  ChatInvoiceCard,
  BookingReceiptCard,
  ItineraryPreview,
  WeatherCard,
  PlacePhotosCard,
} from './tool-results'

export function AssistantAvatar() {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-soft">
      <Sparkles className="size-4" aria-hidden="true" />
    </span>
  )
}

export function TypingIndicator({ stageLabel = 'Planning your journey…' }) {
  return (
    <div className="flex items-start gap-3" role="status" aria-label="Yatra is thinking">
      <AssistantAvatar />
      <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-md bg-card px-4 py-3.5 shadow-soft border">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-1.5 rounded-full bg-primary"
            style={{ animation: `typing-dot 1.2s ${i * 0.15}s infinite ease-in-out` }}
          />
        ))}
        <span className="text-xs text-muted-foreground ml-2 font-medium">
          {stageLabel || 'Planning your journey…'}
        </span>
      </div>
    </div>
  )
}

export function ChatMessage({ message, onSelectTransport, onSelectHotel, onPay, isPaying = false }) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end animate-in fade-in slide-in-from-bottom-2 duration-300">
        <p className="max-w-[85%] rounded-2xl rounded-tr-md bg-foreground px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-background md:max-w-[70%] shadow-soft">
          {message.content || message.text}
        </p>
      </div>
    )
  }

  const toolResults = message.toolResults || []
  const toolErrors = message.toolErrors || []

  // Keep successful transport results even if the other branch errored
  const flightErrored = toolErrors.some((e) => e.tool === 'search_flights')
  const trainErrored = toolErrors.some((e) => e.tool === 'search_trains')

  const flightResult = !flightErrored
    ? toolResults.find((t) => t.type === 'flight' || t.tool === 'search_flights')
    : null
  const trainResult = !trainErrored
    ? toolResults.find((t) => t.type === 'train' || t.tool === 'search_trains')
    : null
  const hasTransport = Boolean(
    (flightResult?.flights && flightResult.flights.length > 0) ||
      (trainResult?.trains && trainResult.trains.length > 0)
  )

  return (
    <div className="flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <AssistantAvatar />
      <div className="flex min-w-0 flex-1 flex-col gap-3 pt-1">
        {/* Assistant Text (progressively streamed token-by-token) */}
        {(message.content || message.streaming) && (
          <div className="rounded-2xl rounded-tl-md bg-card border px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap text-pretty shadow-xs">
            {message.content}
            {message.streaming && (
              <span
                className="inline-block w-1.5 h-4 ml-1 align-middle bg-primary animate-pulse rounded-xs"
                aria-hidden="true"
              />
            )}
          </div>
        )}

        {/* Travel Notice Banner (never hides valid results from the other branch) */}
        {toolErrors.length > 0 && (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-xs text-destructive space-y-1">
            <p className="font-semibold">Travel Notice:</p>
            {toolErrors.map((err, i) => {
              const labelMap = {
                search_flights: 'Flights',
                search_trains: 'Trains',
                search_hotels: 'Stays',
                route_notice: 'Route',
              }
              const label = labelMap[err.tool] || 'Notice'
              return (
                <p key={i}>
                  <span className="font-medium">{label}:</span> {err.message}
                </p>
              )
            })}
          </div>
        )}

        {/* 1. Grouped Transport Card (Flights + IRCTC Trains) */}
        {hasTransport && (
          <TransportResults
            flights={flightResult?.flights || flightResult?.data?.flights || []}
            trains={trainResult?.trains || trainResult?.data?.trains || []}
            from={flightResult?.from || trainResult?.from || 'Origin'}
            to={flightResult?.to || trainResult?.to || 'Destination'}
            date={flightResult?.date || trainResult?.date || 'Travel Date'}
            onSelect={onSelectTransport}
          />
        )}

        {/* 2. Individual Tool Results (Destination Graph, Hotels, Invoices, Itineraries, Weather, Photos) */}
        {toolResults.map((tr, idx) => {
          if (tr.type === 'flight' || tr.tool === 'search_flights' || tr.type === 'train' || tr.tool === 'search_trains') {
            return null
          }

          if (tr.type === 'destination_graph') {
            return (
              <DestinationGraphCard
                key={idx}
                city={tr.city}
                existingGraph={tr.existingGraph}
                initialGraphCreated={tr.initialGraphCreated}
                destinations={tr.destinations}
              />
            )
          }

          if (tr.type === 'hotel' || tr.tool === 'search_hotels') {
            return (
              <HotelResults
                key={idx}
                hotels={tr.hotels || tr.data?.hotels || []}
                city={tr.city}
                onSelect={onSelectHotel}
              />
            )
          }

          if (tr.type === 'invoice' || tr.tool === 'checkout_invoice') {
            return (
              <ChatInvoiceCard
                key={idx}
                invoice={tr.invoice || tr.data}
                onPay={onPay}
                isPaying={isPaying}
              />
            )
          }

          if (tr.type === 'booking_receipt') {
            return <BookingReceiptCard key={idx} receipt={tr.receipt || tr.data} />
          }

          if (tr.type === 'itinerary' || tr.tool === 'optimize_itinerary') {
            return (
              <ItineraryPreview
                key={idx}
                days={tr.days || tr.data?.days || []}
                destination={tr.destination || 'Destination'}
                estimatedBudget={tr.estimatedBudget}
                image={tr.image}
                optimizedRoute={tr.optimizedRoute}
              />
            )
          }

          if (tr.tool === 'get_current_weather' || tr.tool === 'get_weather_forecast') {
            return <WeatherCard key={idx} data={tr.data || tr.result} />
          }

          if (tr.tool === 'get_place_photos') {
            return <PlacePhotosCard key={idx} data={tr.data || tr.result} />
          }

          return null
        })}
      </div>
    </div>
  )
}
