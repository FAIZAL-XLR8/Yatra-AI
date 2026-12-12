import { useEffect, useRef, useState } from 'react'
import {
  BedDouble,
  CalendarRange,
  Compass,
  Plane,
  RotateCcw,
  Sparkles,
  Train,
  CheckCircle2,
  CreditCard,
  MapPin,
  RefreshCw,
} from 'lucide-react'
import { agentApi } from '@/services/api'
import { useTrip } from '@/context/TripContext'
import { useAuth } from '@/context/AuthContext'
import { suggestedPrompts } from '@/lib/data'
import { ChatInput } from './chat-input'
import { ChatMessage, TypingIndicator } from './chat-message'
import { TripIntakeForm } from './trip-intake-form'
import { cn } from '@/lib/utils'

const promptIcons = [CalendarRange, Plane, Compass, BedDouble]

export function ChatView({ initialPrompt = '' }) {
  const { user } = useAuth()
  const {
    tripId,
    currentTrip,
    initTrip,
    selectTransport,
    selectHotel,
    getReviewInvoice,
    payWithRazorpay,
    optimizeItinerary,
    setFlight,
    setHotel,
    setTripId,
    resetTrip,
  } = useTrip()

  const [input, setInput] = useState('')
  const [messages, setMessages] = useState([])
  const [activeSpec, setActiveSpec] = useState(null)
  const [busy, setBusy] = useState(false)
  const [isPaying, setIsPaying] = useState(false)
  const [error, setError] = useState(null)
  const [threadId, setThreadId] = useState(() => localStorage.getItem('yatra_thread_id') || '')

  const bottomRef = useRef(null)
  const sentInitial = useRef(false)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy])

  // Central message dispatcher to the backend LangGraph agent
  const handleSend = async (text, customTripId = null, force = false) => {
    if (!text || !text.trim() || (busy && !force)) return

    const effectiveTripId = customTripId || tripId || undefined

    const userMessage = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: text.trim(),
    }

    setMessages((prev) => [...prev, userMessage])
    setInput('')
    setBusy(true)
    setError(null)

    try {
      const data = await agentApi.chat({
        message: text.trim(),
        tripId: effectiveTripId,
        threadId: threadId || undefined,
      })

      if (data.threadId && data.threadId !== threadId) {
        setThreadId(data.threadId)
        localStorage.setItem('yatra_thread_id', data.threadId)
      }
      if (data.tripId && !tripId) {
        setTripId?.(data.tripId)
      }

      // Auto-extract tool results & any API errors for interactive card rendering
      const toolResults = []
      const toolErrors = []
      const outputs = data.toolOutputs || []

      for (const tool of outputs) {
        const name = tool.name
        const out = tool.output || {}

        if (out.status === 'error') {
          toolErrors.push({ tool: name, message: out.message || `${name} failed.` })
          continue
        }

        if (name === 'search_flights' && out.flights) {
          toolResults.push({
            tool: 'search_flights',
            type: 'flight',
            flights: out.flights,
            from: out.origin,
            to: out.destination,
            date: out.departureDate,
          })
        } else if (name === 'search_trains' && out.trains) {
          toolResults.push({
            tool: 'search_trains',
            type: 'train',
            trains: out.trains,
            from: out.origin,
            to: out.destination,
            date: out.departureDate,
          })
        } else if (name === 'search_hotels' && out.hotels) {
          toolResults.push({
            tool: 'search_hotels',
            type: 'hotel',
            hotels: out.hotels,
            city: out.destination || activeSpec?.destination || 'City',
          })
        } else if (name === 'optimize_itinerary' && out.itinerary) {
          toolResults.push({
            tool: 'optimize_itinerary',
            type: 'itinerary',
            days: out.itinerary.days || [],
            destination: out.destination,
            estimatedBudget: out.estimatedBudget,
          })
        } else if (name === 'get_current_weather' || name === 'get_weather_forecast') {
          toolResults.push({
            tool: name,
            data: out,
          })
        } else if (name === 'get_place_photos') {
          toolResults.push({
            tool: name,
            data: out,
          })
        }
      }

      const botMessage = {
        id: `ast-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        toolsUsed: data.toolsUsed || [],
        toolResults,
        toolErrors,
      }

      setMessages((prev) => [...prev, botMessage])
    } catch (err) {
      console.error('Agent chat error:', err)
      setError(err.response?.data?.error || err.response?.data?.message || 'Unable to connect to Yatra AI agent. Please ensure the backend is running.')
    } finally {
      setBusy(false)
    }
  }

  // Handler when user submits the Intake Template Blueprint
  const handleIntakeSubmit = async (tripSpec, naturalPrompt) => {
    setActiveSpec(tripSpec)
    setFlight?.(null)
    setHotel?.(null)

    let newTripId = null
    try {
      setBusy(true)
      // Phase 0: Initialize in backend trip state machine
      const initRes = await initTrip(tripSpec)
      newTripId = initRes?.tripId || null
    } catch (err) {
      console.warn('[ChatView] Failed to initialize intake trip (clearing stale trip):', err?.message)
      resetTrip?.()
    }

    await handleSend(naturalPrompt, newTripId, true)
  }

  // HITL Gate 1: When user selects a transport option inside chat
  const handleSelectTransport = async (item, type) => {
    try {
      await selectTransport(item)
    } catch (err) {
      console.warn('Could not persist transport selection to trip API (continuing in chat):', err?.response?.data?.message || err.message)
    }
    const label = item.airline || item.operatorName || item.name || item.trainName || 'Transport'
    const code = type === 'flight' ? (item.flightNo || item.flightNumber || item.identifier || '') : (item.trainNo || item.trainNumber || item.identifier || '')
    const price = item.price || item.priceInr || ''
    const dest = activeSpec?.destination || currentTrip?.tripSpec?.destination || item.to || item.destination || 'the destination'

    await handleSend(
      `I have selected ${label}${code ? ` (${code})` : ''}${price ? ` at ₹${price}` : ''}. Now please search and recommend top verified stays and hotels in ${dest}.`,
      null,
      true
    )
  }

  // HITL Gate 2: When user selects a hotel inside chat
  const handleSelectHotel = async (hotelItem) => {
    try {
      await selectHotel(hotelItem)
    } catch (err) {
      console.warn('Could not persist hotel selection to trip API (continuing in chat):', err?.response?.data?.message || err.message)
    }

    let invoice = null
    try {
      invoice = await getReviewInvoice()
    } catch (err) {
      console.warn('Using fallback invoice preview:', err.message)
    }

    const hotelName = hotelItem.name || 'Selected Stay'
    const priceNight = hotelItem.pricePerNight || hotelItem.pricePerNightInr || 0
    const dest = activeSpec?.destination || hotelItem.city || currentTrip?.tripSpec?.destination || 'Destination'
    const nights = activeSpec?.durationDays || 3
    const travellers = activeSpec?.passengers || currentTrip?.tripSpec?.passengers || 2

    // Post the invoice card directly into chat
    const invoiceMessage = {
      id: `ast-${Date.now()}`,
      role: 'assistant',
      content: `Great choice! **${hotelName}** has been selected and linked to our attraction graph. Here is your itemized booking invoice — click **Pay via Razorpay** below to confirm your tickets and vouchers:`,
      toolResults: [
        {
          type: 'invoice',
          invoice: invoice || {
            destination: dest,
            transportTotal: 0,
            hotelTotal: priceNight * nights,
            travellers,
            nights,
          },
        },
      ],
    }
    setMessages((prev) => [...prev, invoiceMessage])
  }

  // Phase 5: When user clicks Pay with Razorpay inside chat
  const handlePayInChat = async () => {
    setIsPaying(true)
    try {
      await payWithRazorpay(
        async (verifyRes) => {
          setIsPaying(false)
          // Add confirmation message
          const confirmMessage = {
            id: `ast-${Date.now()}`,
            role: 'assistant',
            content: `🎉 Payment confirmed! Booking ${verifyRes?.bookingId || 'YTR-CONFIRMED'} is locked. Now running the Neo4j zero-backtracking TSP optimizer to craft your day-by-day itinerary…`,
          }
          setMessages((prev) => [...prev, confirmMessage])

          // Run optimizer in backend
          const optRes = await optimizeItinerary()
          const itineraryMessage = {
            id: `ast-${Date.now() + 1}`,
            role: 'assistant',
            content: `Here is your zero-backtracking daily itinerary, optimized to eliminate zig-zag driving. You can inspect each day below or open the full interactive map:`,
            toolResults: [
              {
                type: 'itinerary',
                days: optRes?.itinerary?.days || [],
                destination: activeSpec?.destination || currentTrip?.tripSpec?.destination || 'Destination',
                estimatedBudget: optRes?.itinerary?.estimatedBudget || 0,
              },
            ],
          }
          setMessages((prev) => [...prev, itineraryMessage])
        },
        (pErr) => {
          setIsPaying(false)
          console.error('Payment error in chat:', pErr)
        }
      )
    } catch (err) {
      setIsPaying(false)
      console.error('Razorpay execution failed:', err)
    }
  }

  // Auto-handle initial search parameter prompt if passed via URL
  useEffect(() => {
    if (!initialPrompt || sentInitial.current) return
    sentInitial.current = true
    handleSend(initialPrompt)
  }, [initialPrompt])

  // Derive active workflow step for visual progress
  const currentStatus = currentTrip?.workflowStatus || 'INPUT_VALIDATED'
  const steps = [
    { label: 'Trip Blueprint', done: true },
    { label: 'Transport', done: currentStatus !== 'INPUT_VALIDATED' },
    { label: 'Stays', done: ['HOTELS_SEARCHED', 'HOTEL_SELECTED', 'PAYMENT_PENDING', 'BOOKING_CONFIRMED', 'ITINERARY_FINALIZED'].includes(currentStatus) },
    { label: 'Checkout', done: ['BOOKING_CONFIRMED', 'ITINERARY_FINALIZED'].includes(currentStatus) },
    { label: 'Itinerary', done: currentStatus === 'ITINERARY_FINALIZED' },
  ]

  return (
    <div className="flex h-full flex-col">
      {/* ── State Machine Graph Stepper Banner ── */}
      <div className="shrink-0 border-b bg-card/60 px-4 py-2.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 text-xs">
            {steps.map((st, i) => (
              <div key={i} className="flex items-center gap-1.5 shrink-0">
                <span
                  className={cn(
                    'flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors',
                    st.done
                      ? 'bg-primary/10 text-primary font-semibold'
                      : 'text-muted-foreground bg-secondary/50'
                  )}
                >
                  {st.done ? <CheckCircle2 className="size-3 text-primary" /> : <span className="size-1.5 rounded-full bg-muted-foreground/50" />}
                  {st.label}
                </span>
                {i < steps.length - 1 && <span className="text-muted-foreground/40 text-[10px]">➔</span>}
              </div>
            ))}
          </div>

          {currentTrip && (
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem('yatra_trip_id')
                localStorage.removeItem('yatra_thread_id')
                window.location.reload()
              }}
              className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground shrink-0 ml-2"
              title="Start a new trip"
            >
              <RefreshCw className="size-3" />
              <span className="hidden sm:inline">New Plan</span>
            </button>
          )}
        </div>
      </div>

      {/* ── Messages & Intake View Area ── */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
          {/* Always display the Trip Blueprint Intake Template at top if not started yet */}
          {messages.length === 0 ? (
            <div className="flex flex-col gap-6 py-4">
              <div className="text-center sm:text-left">
                <p className="text-sm font-semibold text-primary">
                  Welcome{user?.name ? `, ${user.name}` : ''} · Intelligent Travel Engine
                </p>
                <h1 className="mt-1 font-serif text-3xl sm:text-4xl leading-tight">
                  Where will your next <em className="text-primary not-italic">yatra</em> in India take you?
                </h1>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  Complete the blueprint below or choose a suggested journey to begin.
                </p>
              </div>

              {/* The Dedicated Intake Template */}
              <TripIntakeForm onSubmit={handleIntakeSubmit} busy={busy} />

              {/* Quick Inspiration Prompts */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                  Or explore popular Indian journeys
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {suggestedPrompts.map((p, i) => {
                    const Icon = promptIcons[i] || Compass
                    return (
                      <button
                        key={p.title}
                        type="button"
                        onClick={() => handleSend(p.prompt)}
                        className="group flex items-start gap-3 rounded-2xl border bg-card p-3.5 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lift cursor-pointer"
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                          <Icon className="size-4" aria-hidden="true" />
                        </span>
                        <div>
                          <span className="block text-sm font-medium text-foreground">{p.title}</span>
                          <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{p.subtitle || p.prompt}</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-5 py-4" aria-live="polite">
              {messages.map((m) => (
                <ChatMessage
                  key={m.id}
                  message={m}
                  onSelectTransport={handleSelectTransport}
                  onSelectHotel={handleSelectHotel}
                  onPay={handlePayInChat}
                  isPaying={isPaying}
                />
              ))}

              {busy && <TypingIndicator />}

              {error && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={() => handleSend(input || 'Retry previous message')}
                    className="flex items-center gap-1.5 font-medium hover:underline text-xs"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Retry
                  </button>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          )}
        </div>
      </div>

      {/* ── Fixed Chat Input Bar ── */}
      <div className="shrink-0 bg-gradient-to-t from-background via-background to-background/0 px-4 pt-2 pb-4 md:px-6">
        <div className="mx-auto max-w-3xl">
          <ChatInput
            value={input}
            onChange={setInput}
            onSubmit={() => handleSend(input)}
            onStop={() => setBusy(false)}
            busy={busy}
          />
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            Yatra AI connects in real-time to live Indian flights, IRCTC trains, verified stays & Neo4j graph algorithms.
          </p>
        </div>
      </div>
    </div>
  )
}
