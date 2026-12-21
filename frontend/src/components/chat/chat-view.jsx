import { useEffect, useRef, useState } from 'react'
import {
  BedDouble,
  CalendarRange,
  Compass,
  Plane,
  RotateCcw,
  CheckCircle2,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { agentApi } from '@/services/api'
import { getYatraSocket } from '@/services/socket'
import { useTrip } from '@/context/TripContext'
import { useAuth } from '@/context/AuthContext'
import { suggestedPrompts } from '@/lib/data'
import { normalizeCityName } from '@/lib/cityNormalizer'
import { downloadTripBillPdf } from '@/lib/generateTripPdf'
import { ChatInput } from './chat-input'
import { ChatMessage, TypingIndicator } from './chat-message'
import { TripIntakeForm } from './trip-intake-form'
import { cn } from '@/lib/utils'

const promptIcons = [CalendarRange, Plane, Compass, BedDouble]

function mapChatToolOutputs(outputs = [], fallbackDest = 'City') {
  const toolResults = []
  const toolErrors = []
  const hasAnyTransport = outputs.some(
    (t) =>
      (t.name === 'search_flights' && t.output?.flights?.length > 0) ||
      (t.name === 'search_trains' && t.output?.trains?.length > 0)
  )

  for (const tool of outputs) {
    const name = tool.name
    const out = tool.output || {}

    if (out.status === 'error') {
      if ((name === 'search_trains' || name === 'search_flights') && hasAnyTransport) {
        continue
      }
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
        city: out.destination || fallbackDest,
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
      toolResults.push({ tool: name, data: out })
    } else if (name === 'get_place_photos') {
      toolResults.push({ tool: name, data: out })
    }
  }

  return { toolResults, toolErrors }
}

export function ChatView({ initialPrompt = '' }) {
  const { user } = useAuth()
  const {
    tripId,
    currentTrip,
    initTrip,
    fetchTrip,
    selectTransport,
    selectHotel,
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
  const [planThreadId, setPlanThreadId] = useState(() => localStorage.getItem('yatra_plan_thread_id') || null)
  const [planningSessionId, setPlanningSessionId] = useState(() => localStorage.getItem('yatra_plan_session_id') || null)
  const [awaitingInterrupt, setAwaitingInterrupt] = useState(null)
  const [selectedTransportItem, setSelectedTransportItem] = useState(null)
  const [busy, setBusy] = useState(false)
  const [stageState, setStageState] = useState({ stage: '', label: '' })
  const [socketConnected, setSocketConnected] = useState(false)
  const [isPaying, setIsPaying] = useState(false)
  const [error, setError] = useState(null)
  const [chatThreadId, setChatThreadId] = useState(() => localStorage.getItem('yatra_thread_id') || '')

  const bottomRef = useRef(null)
  const sentInitial = useRef(false)
  const activeStreamMsgIdRef = useRef(null)
  const activeSpecRef = useRef(activeSpec)
  const selectedTransportRef = useRef(selectedTransportItem)
  const selectedHotelRef = useRef(null)
  const latestItineraryRef = useRef(null)
  const tripIdRef = useRef(tripId)
  const planThreadIdRef = useRef(planThreadId)

  activeSpecRef.current = activeSpec
  selectedTransportRef.current = selectedTransportItem
  tripIdRef.current = tripId
  planThreadIdRef.current = planThreadId

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy, stageState.label])

  // Persist active planning threadId so reconnects resume the exact checkpoint
  useEffect(() => {
    if (planThreadId) {
      localStorage.setItem('yatra_plan_thread_id', planThreadId)
    } else {
      localStorage.removeItem('yatra_plan_thread_id')
    }
  }, [planThreadId])

  useEffect(() => {
    if (planningSessionId) {
      localStorage.setItem('yatra_plan_session_id', planningSessionId)
    } else {
      localStorage.removeItem('yatra_plan_session_id')
    }
  }, [planningSessionId])

  // Helper: attach toolResults / toolErrors / fallback text to the current streamed message or create a new one
  const upsertAssistantTurnResult = ({ fallbackContent, toolResults = [], toolErrors = [] }) => {
    const streamMsgId = activeStreamMsgIdRef.current
    activeStreamMsgIdRef.current = null

    setMessages((prev) => {
      if (streamMsgId && prev.some((m) => m.id === streamMsgId)) {
        return prev.map((m) =>
          m.id === streamMsgId
            ? {
                ...m,
                streaming: false,
                content: m.content?.trim() ? m.content : fallbackContent || '',
                toolResults: [...(m.toolResults || []), ...toolResults],
                toolErrors: [...(m.toolErrors || []), ...toolErrors],
              }
            : m
        )
      }
      return [
        ...prev,
        {
          id: `ast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          content: fallbackContent || '',
          streaming: false,
          toolResults,
          toolErrors,
        },
      ]
    })
  }

  // Subscribe to Socket.IO real-time streaming & LangGraph events
  useEffect(() => {
    const socket = getYatraSocket()

    const handleConnect = () => {
      setSocketConnected(true)
      // Rejoin active thread on reconnect so state stays synchronized without corrupting session
      if (planThreadIdRef.current) {
        socket.emit('plan:join', { threadId: planThreadIdRef.current })
      }
    }

    const handleDisconnect = () => {
      setSocketConnected(false)
    }

    const handleStage = (data) => {
      setStageState({ stage: data.stage || '', label: data.label || '' })
    }

    const handleStreamStart = (data) => {
      const msgId = data.streamId || `ast-${Date.now()}`
      activeStreamMsgIdRef.current = msgId
      setMessages((prev) => {
        if (prev.some((m) => m.id === msgId)) return prev
        return [
          ...prev,
          {
            id: msgId,
            role: 'assistant',
            content: '',
            streaming: true,
            toolResults: [],
            toolErrors: [],
          },
        ]
      })
    }

    const handleToken = (data) => {
      if (!data?.token) return
      const targetId = data.streamId || activeStreamMsgIdRef.current
      if (!targetId) {
        const fallbackId = `ast-${Date.now()}`
        activeStreamMsgIdRef.current = fallbackId
        setMessages((prev) => [
          ...prev,
          {
            id: fallbackId,
            role: 'assistant',
            content: data.token,
            streaming: true,
            toolResults: [],
            toolErrors: [],
          },
        ])
        return
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === targetId
            ? { ...m, content: (m.content || '') + data.token, streaming: true }
            : m
        )
      )
    }

    const handleStreamEnd = (data) => {
      const targetId = data?.streamId || activeStreamMsgIdRef.current
      if (!targetId) return
      setMessages((prev) =>
        prev.map((m) => (m.id === targetId ? { ...m, streaming: false } : m))
      )
    }

    const handleInterrupt = (data) => {
      const intr = data.interrupt || {}
      if (data.threadId) setPlanThreadId(data.threadId)
      if (data.planningSessionId) setPlanningSessionId(data.planningSessionId)
      setAwaitingInterrupt(intr.type || null)
      setBusy(false)

      if (intr.type === 'TRANSPORT_SELECTION') {
        setStageState({ stage: 'AWAITING_TRANSPORT_SELECTION', label: 'Waiting for transport selection' })
        const flights = intr.flightResults || data.flightResults || []
        const trains = intr.trainResults || data.trainResults || []
        const flightError = intr.flightError || data.flightError || null
        const trainError = intr.trainError || data.trainError || null

        const toolResults = []
        const toolErrors = []
        if (flights.length === 0 && trains.length === 0 && (flightError || trainError)) {
          toolErrors.push({
            tool: 'route_notice',
            message: 'Unable to retrieve transport schedules right now. Please try again in a moment.',
          })
        }

        if (flights.length > 0) {
          toolResults.push({
            tool: 'search_flights',
            type: 'flight',
            flights,
            from: intr.origin,
            to: intr.selectedCity,
            date: intr.departureDate,
          })
        }
        if (trains.length > 0) {
          toolResults.push({
            tool: 'search_trains',
            type: 'train',
            trains,
            from: intr.origin,
            to: intr.selectedCity,
            date: intr.departureDate,
          })
        }

        upsertAssistantTurnResult({
          fallbackContent:
            data.assistantSummary ||
            intr.message ||
            `Select your preferred flight or train from ${intr.origin} to ${intr.selectedCity}.`,
          toolResults,
          toolErrors,
        })
      } else if (intr.type === 'HOTEL_SELECTION') {
        setStageState({ stage: 'AWAITING_HOTEL_SELECTION', label: 'Waiting for hotel selection' })
        const graphMsg = data.existingGraph
          ? `Curated top ${intr.destinations?.length || 5} attractions in **${intr.selectedCity}** for your trip.`
          : `Discovered the top ${intr.destinations?.length || 5} highlights in **${intr.selectedCity}** for your itinerary.`

        upsertAssistantTurnResult({
          fallbackContent:
            data.assistantSummary ||
            `${graphMsg}\n\nSelect a hotel below to tailor your daily sightseeing route around your stay.`,
          toolResults: [
            {
              type: 'destination_graph',
              city: intr.selectedCity,
              existingGraph: data.existingGraph,
              initialGraphCreated: data.initialGraphCreated,
              destinations: intr.destinations || data.destinations || [],
            },
            {
              type: 'hotel',
              hotels: intr.hotels || data.hotels || [],
              city: intr.selectedCity,
            },
          ],
          toolErrors: (data.errors || []).map((e) => ({ tool: 'route_notice', message: e })),
        })
      }
    }

    const handlePlanComplete = async (data) => {
      setAwaitingInterrupt(null)
      setBusy(false)
      setStageState({ stage: 'COMPLETED', label: 'Itinerary optimized' })

      if (tripIdRef.current) {
        await fetchTrip?.(tripIdRef.current)
      }

      const tsp = data.itinerary || {}
      const hotel = data.selectedHotel || {}
      const transport = data.selectedTransport || selectedTransportRef.current || {}
      selectedHotelRef.current = hotel
      latestItineraryRef.current = tsp
      const spec = activeSpecRef.current || {}
      const priceNight = Number(hotel.pricePerNightInr || hotel.pricePerNight || 0)
      const nights = Math.min(2, Math.max(1, Number(spec.durationDays || 1)))
      const travellers = Number(spec.passengers || 2)
      const transportCost = Number(transport.priceInr || transport.price || 0)

      upsertAssistantTurnResult({
        fallbackContent:
          data.assistantSummary ||
          `Optimized loop ready for **${data.selectedCity}** starting & ending at **${hotel.name}** (**${tsp.totalDistanceKm} km · ${tsp.totalDurationMins} mins** driving).`,
        toolResults: [
          {
            type: 'itinerary',
            days: tsp.days || [],
            destination: data.selectedCity || spec.destination || 'Destination',
            optimizedRoute: tsp,
            estimatedBudget: priceNight * nights + transportCost,
          },
          {
            type: 'invoice',
            invoice: {
              destination: data.selectedCity || spec.destination || 'Destination',
              transportTotal: transportCost,
              hotelTotal: priceNight * nights,
              travellers,
              nights,
            },
          },
        ],
        toolErrors: (data.errors || []).map((e) => ({ tool: 'route_notice', message: e })),
      })
    }

    const handlePlanError = (data) => {
      activeStreamMsgIdRef.current = null
      setBusy(false)
      setStageState({ stage: 'ERROR', label: '' })
      const msg = data?.message || 'Planning workflow encountered an error.'
      if (msg.includes('planning session expired') || msg.includes('checkpoint')) {
        setPlanThreadId(null)
        setAwaitingInterrupt(null)
        localStorage.removeItem('yatra_plan_thread_id')
        localStorage.removeItem('yatra_plan_session_id')
        setError('Your previous planning session expired after a server restart. Click "New Plan" or submit a fresh blueprint to continue.')
        return
      }
      setError(msg)
    }

    const handleChatComplete = (data) => {
      if (data.threadId && data.threadId !== chatThreadId) {
        setChatThreadId(data.threadId)
        localStorage.setItem('yatra_thread_id', data.threadId)
      }
      if (data.tripId && !tripIdRef.current) {
        setTripId?.(data.tripId)
      }
      const { toolResults, toolErrors } = mapChatToolOutputs(
        data.toolOutputs || [],
        activeSpecRef.current?.destination || 'City'
      )
      setBusy(false)
      setStageState({ stage: '', label: '' })
      upsertAssistantTurnResult({
        fallbackContent: data.reply || 'I have processed your request.',
        toolResults,
        toolErrors,
      })
    }

    const handleStateSync = (sync) => {
      if (!sync?.exists) return
      if (sync.planningSessionId) setPlanningSessionId(sync.planningSessionId)
      if (sync.interrupt?.type) setAwaitingInterrupt(sync.interrupt.type)
      if (sync.isRunning) setBusy(true)
    }

    setSocketConnected(socket.connected)
    socket.on('connect', handleConnect)
    socket.on('disconnect', handleDisconnect)
    socket.on('plan:stage', handleStage)
    socket.on('agent:stream_start', handleStreamStart)
    socket.on('agent:token', handleToken)
    socket.on('agent:stream_end', handleStreamEnd)
    socket.on('plan:interrupt', handleInterrupt)
    socket.on('plan:complete', handlePlanComplete)
    socket.on('plan:error', handlePlanError)
    socket.on('agent:error', handlePlanError)
    socket.on('agent:chat_complete', handleChatComplete)
    socket.on('plan:state_sync', handleStateSync)

    return () => {
      socket.off('connect', handleConnect)
      socket.off('disconnect', handleDisconnect)
      socket.off('plan:stage', handleStage)
      socket.off('agent:stream_start', handleStreamStart)
      socket.off('agent:token', handleToken)
      socket.off('agent:stream_end', handleStreamEnd)
      socket.off('plan:interrupt', handleInterrupt)
      socket.off('plan:complete', handlePlanComplete)
      socket.off('plan:error', handlePlanError)
      socket.off('agent:error', handlePlanError)
      socket.off('agent:chat_complete', handleChatComplete)
      socket.off('plan:state_sync', handleStateSync)
    }
  }, [])

  // Free-form chat message dispatcher (uses Socket.IO streaming with REST fallback)
  const handleSend = async (text, customTripId = null, force = false) => {
    if (!text || !text.trim() || (busy && !force)) return

    const effectiveTripId = customTripId || tripId || undefined
    const activeThread = chatThreadId || effectiveTripId || `chat_${crypto.randomUUID()}`
    if (!chatThreadId) {
      setChatThreadId(activeThread)
      localStorage.setItem('yatra_thread_id', activeThread)
    }

    setMessages((prev) => [
      ...prev,
      { id: `usr-${Date.now()}`, role: 'user', content: text.trim() },
    ])
    setInput('')
    setBusy(true)
    setError(null)
    setStageState({ stage: 'AGENT_THINKING', label: 'Thinking and running travel tools' })

    const socket = getYatraSocket()
    if (socket.connected) {
      socket.emit('agent:chat', {
        message: text.trim(),
        tripId: effectiveTripId,
        threadId: activeThread,
      })
      return
    }

    // REST fallback if Socket.IO is temporarily disconnected
    try {
      const data = await agentApi.chat({
        message: text.trim(),
        tripId: effectiveTripId,
        threadId: activeThread,
      })
      if (data.tripId && !tripId) setTripId?.(data.tripId)
      const { toolResults, toolErrors } = mapChatToolOutputs(
        data.toolOutputs || [],
        activeSpec?.destination || 'City'
      )
      setMessages((prev) => [
        ...prev,
        {
          id: `ast-${Date.now()}`,
          role: 'assistant',
          content: data.reply,
          toolsUsed: data.toolsUsed || [],
          toolResults,
          toolErrors,
        },
      ])
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to connect to Yatra AI agent.')
    } finally {
      setBusy(false)
      setStageState({ stage: '', label: '' })
    }
  }

  // Unified Trip Blueprint submission -> Starts LangGraph parallel flight+train search with Socket.IO streaming
  const handleIntakeSubmit = async (tripSpec, naturalPrompt) => {
    const cleanOrigin = normalizeCityName(tripSpec.origin)
    const cleanDestination = normalizeCityName(tripSpec.destination)
    const normalizedSpec = {
      ...tripSpec,
      origin: cleanOrigin,
      destination: cleanDestination,
    }

    setActiveSpec(normalizedSpec)
    setFlight?.(null)
    setHotel?.(null)
    setSelectedTransportItem(null)
    setAwaitingInterrupt(null)
    setError(null)

    let newTripId = null
    setBusy(true)
    try {
      const initRes = await initTrip(normalizedSpec)
      newTripId = initRes?.tripId || null
    } catch (err) {
      console.warn('[ChatView] Trip DB init skipped/unauthenticated:', err?.message)
      resetTrip?.()
    }

    const newThreadId = `plan_${crypto.randomUUID()}`
    const newSessionId = `session_${crypto.randomUUID()}`
    setPlanThreadId(newThreadId)
    setPlanningSessionId(newSessionId)

    setMessages((prev) => [
      ...prev,
      { id: `usr-${Date.now()}`, role: 'user', content: naturalPrompt },
    ])
    setStageState({ stage: 'SEARCHING_TRANSPORT', label: 'Searching flights and trains' })

    const payload = {
      threadId: newThreadId,
      planningSessionId: newSessionId,
      tripId: newTripId || undefined,
      origin: cleanOrigin,
      destination: cleanDestination,
      selectedCity: cleanDestination,
      departureDate: normalizedSpec.departureDate,
      passengers: normalizedSpec.passengers,
      nights: Math.min(2, Math.max(1, Number(normalizedSpec.durationDays || 1))),
      travelPreferences: {
        numberOfDestinations: 8,
        travelTheme: normalizedSpec.preferences?.travelStyle || 'Heritage and Forts',
        budgetTier: normalizedSpec.preferences?.budgetTier || 'mid-range',
      },
    }

    const socket = getYatraSocket()
    if (socket.connected) {
      socket.emit('plan:start', payload)
      return
    }

    // REST fallback if socket is offline
    try {
      const startRes = await agentApi.startDestinationPlan(payload)
      setPlanThreadId(startRes.threadId)
      setPlanningSessionId(startRes.planningSessionId)
      setAwaitingInterrupt(startRes.interrupt?.type || null)

      const toolResults = []
      const toolErrors = []
      const flights = startRes.flightResults || []
      const trains = startRes.trainResults || []
      if (flights.length === 0 && trains.length === 0 && (startRes.flightError || startRes.trainError)) {
        toolErrors.push({
          tool: 'route_notice',
          message: 'Unable to retrieve transport schedules right now. Please try again in a moment.',
        })
      }
      if (startRes.flightResults?.length) {
        toolResults.push({
          tool: 'search_flights',
          type: 'flight',
          flights: startRes.flightResults,
          from: startRes.origin,
          to: startRes.selectedCity,
          date: startRes.departureDate,
        })
      }
      if (startRes.trainResults?.length) {
        toolResults.push({
          tool: 'search_trains',
          type: 'train',
          trains: startRes.trainResults,
          from: startRes.origin,
          to: startRes.selectedCity,
          date: startRes.departureDate,
        })
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `ast-${Date.now()}`,
          role: 'assistant',
          content: startRes.assistantSummary,
          toolResults,
          toolErrors,
        },
      ])
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to start planning workflow.')
    } finally {
      setBusy(false)
      setStageState({ stage: '', label: '' })
    }
  }

  // HITL Gate #1: Resume paused LangGraph checkpoint with selected transport -> Check City Graph -> Fresh Hotel Search
  const handleSelectTransport = async (item, type) => {
    if (busy || selectedTransportItem) return
    setBusy(true)
    setError(null)

    const normalizedTransport = {
      ...item,
      type: String(item.type || type || 'FLIGHT').toUpperCase(),
      priceInr: Number(item.priceInr ?? item.price ?? 0),
    }

    setSelectedTransportItem(normalizedTransport)
    try {
      await selectTransport(normalizedTransport)
    } catch (err) {
      console.warn('Could not persist transport selection to trip API:', err?.response?.data?.message || err.message)
    }

    const label = item.airline || item.operatorName || item.name || item.trainName || 'Transport'
    const code =
      type === 'flight'
        ? item.flightNo || item.flightNumber || item.identifier || ''
        : item.trainNo || item.trainNumber || item.identifier || ''
    const price = normalizedTransport.priceInr || ''
    const dest = normalizeCityName(
      activeSpec?.destination || currentTrip?.tripSpec?.destination || item.to || item.destination || 'Goa'
    )

    setMessages((prev) => [
      ...prev,
      {
        id: `usr-${Date.now()}`,
        role: 'user',
        content: `Selected ${label}${code ? ` (${code})` : ''}${price ? ` at ₹${price}` : ''}. Check ${dest} destination graph and search fresh hotels.`,
      },
    ])

    // If initiated via unified LangGraph workflow, resume the SAME threadId via Command({ resume })
    if (planThreadId) {
      setBusy(true)
      setError(null)
      setStageState({ stage: 'CHECKING_CITY_GRAPH', label: 'Checking city graph' })

      const socket = getYatraSocket()
      if (socket.connected) {
        socket.emit('plan:resume', {
          threadId: planThreadId,
          selectedTransport: normalizedTransport,
          tripId: tripId || undefined,
        })
        return
      }

      try {
        const res = await agentApi.resumeDestinationPlan({
          threadId: planThreadId,
          selectedTransport: normalizedTransport,
          tripId: tripId || undefined,
        })
        setAwaitingInterrupt(res.interrupt?.type || null)
        setMessages((prev) => [
          ...prev,
          {
            id: `ast-${Date.now()}`,
            role: 'assistant',
            content: res.assistantSummary,
            toolResults: [
              {
                type: 'destination_graph',
                city: res.selectedCity,
                existingGraph: res.existingGraph,
                initialGraphCreated: res.initialGraphCreated,
                destinations: res.destinations || [],
              },
              {
                type: 'hotel',
                hotels: res.hotels || [],
                city: res.selectedCity,
              },
            ],
            toolErrors: (res.errors || []).map((e) => ({ tool: 'route_notice', message: e })),
          },
        ])
      } catch (err) {
        setError(err.response?.data?.message || err.message || 'Failed to resume after transport selection.')
      } finally {
        setBusy(false)
        setStageState({ stage: '', label: '' })
      }
      return
    }

    // Fallback when transport cards came from free-form chat
    await handleSend(`I selected ${label} (${code}). Please search fresh hotels in ${dest}.`, null, true)
  }

  // HITL Gate #2: Resume paused LangGraph checkpoint with selected hotel -> Temp Graph -> OSRM -> TSP -> Cleanup
  const handleSelectHotel = async (hotelItem) => {
    if (busy) return
    setBusy(true)
    selectedHotelRef.current = hotelItem
    try {
      await selectHotel(hotelItem)
    } catch (err) {
      console.warn('Could not persist hotel selection to trip API:', err?.response?.data?.message || err.message)
    }

    const hotelName = hotelItem.name || 'Selected Stay'
    const priceNight = Number(hotelItem.pricePerNight || hotelItem.pricePerNightInr || 0)
    const dest = normalizeCityName(
      activeSpec?.destination || hotelItem.city || currentTrip?.tripSpec?.destination || 'Destination'
    )
    const nights = Math.min(2, Math.max(1, Number(activeSpec?.durationDays || 1)))
    const travellers = activeSpec?.passengers || currentTrip?.tripSpec?.passengers || 2

    if (planThreadId) {
      setMessages((prev) => [
        ...prev,
        {
          id: `usr-${Date.now()}`,
          role: 'user',
          content: `Selected hotel: ${hotelName}. Plan my daily sightseeing route and itinerary.`,
        },
      ])

      setBusy(true)
      setError(null)
      setStageState({ stage: 'CALCULATING_OSRM_ROUTES', label: 'Planning driving routes' })

      const socket = getYatraSocket()
      if (socket.connected) {
        socket.emit('plan:resume', {
          threadId: planThreadId,
          selectedHotel: hotelItem,
          tripId: tripId || undefined,
        })
        return
      }

      try {
        const resumeRes = await agentApi.resumeDestinationPlan({
          threadId: planThreadId,
          selectedHotel: hotelItem,
          tripId: tripId || undefined,
        })
        if (tripId) await fetchTrip?.(tripId)
        setAwaitingInterrupt(null)
        const tsp = resumeRes.itinerary || {}
        latestItineraryRef.current = tsp
        const transportCost = Number(selectedTransportItem?.priceInr || selectedTransportItem?.price || 0)

        setMessages((prev) => [
          ...prev,
          {
            id: `ast-${Date.now()}`,
            role: 'assistant',
            content: resumeRes.assistantSummary,
            toolResults: [
              {
                type: 'itinerary',
                days: tsp.days || [],
                destination: resumeRes.selectedCity || dest,
                optimizedRoute: tsp,
                estimatedBudget: priceNight * nights + transportCost,
              },
              {
                type: 'invoice',
                invoice: {
                  destination: resumeRes.selectedCity || dest,
                  transportTotal: transportCost,
                  hotelTotal: priceNight * nights,
                  travellers,
                  nights,
                },
              },
            ],
          },
        ])
      } catch (err) {
        setError(err.response?.data?.message || err.message || 'Failed to resume checkpoint.')
      } finally {
        setBusy(false)
        setStageState({ stage: '', label: '' })
      }
      return
    }

    setBusy(false)
    setMessages((prev) => [
      ...prev,
      {
        id: `ast-${Date.now()}`,
        role: 'assistant',
        content: `Great choice! **${hotelName}** has been selected. Here is your itemized booking invoice:`,
        toolResults: [
          {
            type: 'invoice',
            invoice: {
              destination: dest,
              transportTotal: 0,
              hotelTotal: priceNight * nights,
              travellers,
              nights,
            },
          },
        ],
      },
    ])
  }

  // Phase 5: Razorpay checkout inside chat
  const handlePayInChat = async () => {
    setIsPaying(true)
    setError(null)
    try {
      await payWithRazorpay(
        async (verifyRes) => {
          setIsPaying(false)
          const trip = verifyRes?.updatedTrip || currentTrip
          const spec = activeSpecRef.current || trip?.tripSpec || {}
          const transport = trip?.selectedTransport || selectedTransportRef.current || {}
          const hotel = trip?.selectedHotel || selectedHotelRef.current || {}
          let finalItinerary = trip?.itinerary || latestItineraryRef.current || null

          const hasExistingItinerary = Boolean(
            planThreadId || finalItinerary?.days?.length > 0
          )

          if (!hasExistingItinerary) {
            const optRes = await optimizeItinerary()
            finalItinerary = optRes?.itinerary || optRes || finalItinerary
          }

          const nights = Math.min(2, Math.max(1, Number(spec.durationDays || hotel.nights || 1)))
          const travellers = Number(spec.passengers || 2)
          const transportCost = Number(
            verifyRes?.invoice?.transport?.priceInr ?? transport.priceInr ?? transport.price ?? 0
          )
          const hotelPerNight = Number(hotel.pricePerNightInr ?? hotel.pricePerNight ?? 0)
          const hotelCost = Number(
            verifyRes?.invoice?.hotel?.totalPriceInr ?? hotel.totalPriceInr ?? hotelPerNight * nights
          )
          const taxes = Math.round((transportCost + hotelCost) * 0.12)

          const receiptPayload = {
            bookingId: verifyRes?.bookingId || verifyRes?.razorpayPaymentId || `YTR-${Date.now()}`,
            razorpayOrderId: verifyRes?.razorpayOrderId || trip?.razorpayOrderId,
            razorpayPaymentId: verifyRes?.razorpayPaymentId || verifyRes?.bookingId,
            tripId: trip?._id || tripIdRef.current,
            passengerName: user?.name,
            passengerEmail: user?.email,
            origin: spec.origin || transport.from || transport.origin,
            destination: spec.destination || hotel.city || transport.to || 'Destination',
            departureDate: spec.departureDate,
            travellers,
            nights,
            transport,
            hotel,
            itinerary: finalItinerary,
            transportTotal: transportCost,
            hotelTotal: hotelCost,
            taxes,
            grandTotal: transportCost + hotelCost + taxes,
          }

          try {
            downloadTripBillPdf(receiptPayload)
          } catch (pdfErr) {
            console.warn('Auto PDF download skipped:', pdfErr.message)
          }

          setMessages((prev) => [
            ...prev,
            {
              id: `ast-${Date.now()}`,
              role: 'assistant',
              content: `Payment confirmed! Booking **${receiptPayload.bookingId}** is verified via Razorpay, and your PDF bill & boarding pass has been downloaded.`,
              toolResults: [
                { type: 'booking_receipt', receipt: receiptPayload },
                ...(!hasExistingItinerary && finalItinerary?.days
                  ? [
                      {
                        type: 'itinerary',
                        days: finalItinerary.days || [],
                        destination: receiptPayload.destination,
                        estimatedBudget: finalItinerary.estimatedBudget || 0,
                      },
                    ]
                  : []),
              ],
            },
          ])
        },
        (pErr) => {
          setIsPaying(false)
          setError(pErr?.response?.data?.message || pErr?.message || 'Razorpay payment did not complete.')
          console.error('Payment error in chat:', pErr)
        }
      )
    } catch (err) {
      setIsPaying(false)
      setError(err?.response?.data?.message || err?.message || 'Razorpay initiation failed.')
      console.error('Razorpay execution failed:', err)
    }
  }

  useEffect(() => {
    if (!initialPrompt || sentInitial.current) return
    sentInitial.current = true
    handleSend(initialPrompt)
  }, [initialPrompt])

  // Derive active workflow step from real-time Socket.IO stage + Trip status
  const currentStatus = currentTrip?.workflowStatus || 'INPUT_VALIDATED'
  const stg = stageState.stage
  const steps = [
    { label: 'Trip Details', done: Boolean(activeSpec || messages.length > 0) },
    {
      label: 'Transport',
      done:
        ['TRANSPORT_SELECTED', 'CHECKING_CITY_GRAPH', 'DISCOVERING_DESTINATIONS', 'BUILDING_CITY_GRAPH', 'SEARCHING_HOTELS', 'AWAITING_HOTEL_SELECTION', 'CREATING_TEMP_GRAPH', 'CALCULATING_OSRM_ROUTES', 'OPTIMIZING_ITINERARY', 'GENERATING_ITINERARY', 'CLEANING_UP_TEMP_GRAPH', 'COMPLETED'].includes(stg) ||
        ['TRANSPORT_SELECTED', 'HOTELS_SEARCHED', 'HOTEL_SELECTED', 'BOOKING_CONFIRMED', 'ITINERARY_FINALIZED'].includes(currentStatus),
    },
    {
      label: 'Attractions & Stays',
      done:
        ['AWAITING_HOTEL_SELECTION', 'CREATING_TEMP_GRAPH', 'CALCULATING_OSRM_ROUTES', 'OPTIMIZING_ITINERARY', 'GENERATING_ITINERARY', 'CLEANING_UP_TEMP_GRAPH', 'COMPLETED'].includes(stg) ||
        ['HOTEL_SELECTED', 'BOOKING_CONFIRMED', 'ITINERARY_FINALIZED'].includes(currentStatus),
    },
    {
      label: 'Route & Itinerary',
      done: stg === 'COMPLETED' || currentStatus === 'ITINERARY_FINALIZED',
    },
  ]

  return (
    <div className="flex h-full flex-col">
      {/* ── State Machine Graph Stepper & Socket.IO Status Banner ── */}
      <div className="shrink-0 border-b bg-card/60 px-4 py-2.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2">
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

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={cn(
                'hidden sm:inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-medium',
                socketConnected
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
              )}
              title={socketConnected ? 'Real-time updates active' : 'Reconnecting live updates…'}
            >
              {socketConnected ? <Wifi className="size-3" /> : <WifiOff className="size-3" />}
              {socketConnected ? 'Live Stream' : 'Reconnecting'}
            </span>

            {(currentTrip || planThreadId) && (
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('yatra_trip_id')
                  localStorage.removeItem('yatra_thread_id')
                  localStorage.removeItem('yatra_plan_thread_id')
                  localStorage.removeItem('yatra_plan_session_id')
                  window.location.reload()
                }}
                className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                title="Start a new trip"
              >
                <RefreshCw className="size-3" />
                <span className="hidden sm:inline">New Plan</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Messages & Intake View Area ── */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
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

              <TripIntakeForm onSubmit={handleIntakeSubmit} busy={busy} />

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

              {busy && (
                <TypingIndicator
                  stageLabel={stageState.label ? `${stageState.label}…` : 'Planning your journey…'}
                />
              )}

              {awaitingInterrupt && !busy && (
                <div className="rounded-2xl border border-primary/20 bg-primary/5 px-4 py-2.5 text-xs text-primary font-medium">
                  {awaitingInterrupt === 'TRANSPORT_SELECTION'
                    ? '⏸️ Select your preferred flight or train above to view top attractions and stays.'
                    : '⏸️ Select your preferred stay above to build your day-by-day sightseeing itinerary.'}
                </div>
              )}

              {error && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={() => setError(null)}
                    className="flex items-center gap-1.5 font-medium hover:underline text-xs cursor-pointer"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Dismiss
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
            Yatra AI brings together live Indian flights, IRCTC trains, verified stays, and smart daily itineraries.
          </p>
        </div>
      </div>
    </div>
  )
}
