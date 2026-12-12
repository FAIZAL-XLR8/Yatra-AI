import { Sparkles } from 'lucide-react'
import {
  TransportResults,
  HotelResults,
  ChatInvoiceCard,
  ItineraryPreview,
  WeatherCard,
  PlacePhotosCard,
  ToolLoading,
} from './tool-results'

export function AssistantAvatar() {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-soft">
      <Sparkles className="size-4" aria-hidden="true" />
    </span>
  )
}

export function TypingIndicator() {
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
        <span className="text-xs text-muted-foreground ml-2 font-medium">Consulting Yatra Graph Engine…</span>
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

  // Assistant message
  const toolResults = message.toolResults || []
  const toolErrors = message.toolErrors || []

  // Do not render partial/half transport cards if either flight or train API errored
  const hasTransportError = toolErrors.some(
    (e) => e.tool === 'search_flights' || e.tool === 'search_trains'
  )

  const flightResult = !hasTransportError
    ? toolResults.find((t) => t.type === 'flight' || t.tool === 'search_flights')
    : null
  const trainResult = !hasTransportError
    ? toolResults.find((t) => t.type === 'train' || t.tool === 'search_trains')
    : null
  const hasTransport = Boolean(flightResult || trainResult)

  return (
    <div className="flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <AssistantAvatar />
      <div className="flex min-w-0 flex-1 flex-col gap-3 pt-1">
        {/* Assistant Text */}
        {message.content && (
          <div className="rounded-2xl rounded-tl-md bg-card border px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap text-pretty shadow-xs">
            {message.content}
          </div>
        )}

        {/* API Error Banner (shown when any backend API tool failed) */}
        {toolErrors.length > 0 && (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-xs text-destructive space-y-1">
            <p className="font-semibold">Live API Error (Partial results hidden):</p>
            {toolErrors.map((err, i) => (
              <p key={i}>
                <span className="font-mono font-medium">{err.tool}:</span> {err.message}
              </p>
            ))}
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

        {/* 2. Individual Tool Results (Hotels, Invoices, Itineraries, MCP Weather & Photos) */}
        {toolResults.map((tr, idx) => {
          // Skip individual flight/train if already rendered in grouped TransportResults
          if (tr.type === 'flight' || tr.tool === 'search_flights' || tr.type === 'train' || tr.tool === 'search_trains') {
            return null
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

          if (tr.type === 'itinerary' || tr.tool === 'optimize_itinerary') {
            return (
              <ItineraryPreview
                key={idx}
                days={tr.days || tr.data?.days || []}
                destination={tr.destination || 'Jaipur'}
                estimatedBudget={tr.estimatedBudget}
                image={tr.image}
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
