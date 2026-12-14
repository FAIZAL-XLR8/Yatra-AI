import { createContext, useContext, useEffect, useState } from 'react'
import { tripApi } from '../services/api'
import { normalizeCityName } from '../lib/cityNormalizer'

const TripContext = createContext(null)

export function TripProvider({ children }) {
  const [tripId, setTripId] = useState(() => localStorage.getItem('yatra_trip_id') || null)
  const [currentTrip, setCurrentTrip] = useState(null)
  const [flight, setFlight] = useState(null)
  const [hotel, setHotel] = useState(null)
  const [nights, setNights] = useState(3)
  const [travellers, setTravellers] = useState(2)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  // Persist tripId to localStorage
  useEffect(() => {
    if (tripId) {
      localStorage.setItem('yatra_trip_id', tripId)
      fetchTrip(tripId)
    } else {
      localStorage.removeItem('yatra_trip_id')
      setCurrentTrip(null)
    }
  }, [tripId])

  const fetchTrip = async (id) => {
    try {
      setLoading(true)
      const data = await tripApi.getTrip(id)
      setCurrentTrip(data)
      setError(null)
      return data
    } catch (err) {
      console.warn('[TripContext] Fetch trip failed:', err.message)
      return null
    } finally {
      setLoading(false)
    }
  }

  // Phase 0: Initialize validated trip
  const initTrip = async (tripSpec) => {
    setLoading(true)
    setError(null)
    try {
      const normalizedSpec = {
        ...tripSpec,
        origin: normalizeCityName(tripSpec?.origin),
        destination: normalizeCityName(tripSpec?.destination),
      }
      const res = await tripApi.createTrip(normalizedSpec)
      setTripId(res.tripId)
      await fetchTrip(res.tripId)
      return res
    } catch (err) {
      setError(err.response?.data?.message || err.message)
      throw err
    } finally {
      setLoading(false)
    }
  }

  // Phase 1: Search live transport (Flights + Trains)
  const searchTransport = async () => {
    if (!tripId) return
    setLoading(true)
    setError(null)
    try {
      const res = await tripApi.searchTransport(tripId)
      await fetchTrip(tripId)
      return res
    } catch (err) {
      setError(err.response?.data?.message || err.message)
      throw err
    } finally {
      setLoading(false)
    }
  }

  // Phase 2: Select transport (normalizes card/API fields to backend contract)
  const selectTransport = async (transportData) => {
    setFlight(transportData)
    if (!tripId) return null
    setLoading(true)
    setError(null)
    try {
      const payload = {
        type: String(transportData.type || 'FLIGHT').toUpperCase(),
        providerReference:
          transportData.providerReference ||
          (String(transportData.type || '').toUpperCase() === 'TRAIN' ? 'IRCTC' : 'RAPIDAPI_GOOGLE_FLIGHTS'),
        operatorName: transportData.operatorName || transportData.airline || transportData.name || '',
        identifier:
          transportData.identifier ||
          transportData.flightNo ||
          transportData.flightNumber ||
          transportData.trainNo ||
          transportData.trainNumber ||
          transportData.id ||
          'UNKNOWN',
        departureTime: transportData.departureTime || transportData.departure || null,
        arrivalTime: transportData.arrivalTime || transportData.arrival || null,
        duration: transportData.duration || null,
        priceInr: Number(transportData.priceInr ?? transportData.price ?? 0),
        fareClass: transportData.fareClass || transportData.travelClass || transportData.cabinClass || null,
      }
      const res = await tripApi.selectTransport(tripId, payload)
      await fetchTrip(tripId)
      return res
    } catch (err) {
      setError(err.response?.data?.message || err.message)
      throw err
    } finally {
      setLoading(false)
    }
  }

  // Phase 3: Search hotels
  const searchHotels = async (params = {}) => {
    if (!tripId) return
    setLoading(true)
    setError(null)
    try {
      const res = await tripApi.searchHotels(tripId, params)
      await fetchTrip(tripId)
      return res
    } catch (err) {
      setError(err.response?.data?.message || err.message)
      throw err
    } finally {
      setLoading(false)
    }
  }

  // Phase 4: Select hotel (normalizes card/API fields to backend contract)
  const selectHotel = async (hotelData) => {
    setHotel(hotelData)
    if (!tripId) return null
    setLoading(true)
    setError(null)
    try {
      const priceNight = Number(hotelData.pricePerNightInr ?? hotelData.pricePerNight ?? hotelData.price ?? 4500)
      const payload = {
        hotelId: String(hotelData.hotelId || hotelData.id || hotelData.name || 'HT-1'),
        name: hotelData.name || 'Selected Hotel',
        location: hotelData.location || hotelData.area || hotelData.city || '',
        starRating: hotelData.starRating || hotelData.rating || 4,
        pricePerNightInr: priceNight,
        totalPriceInr: hotelData.totalPriceInr || priceNight * nights,
        nights,
        geoCode:
          hotelData.geoCode ||
          (hotelData.latitude && hotelData.longitude
            ? { latitude: hotelData.latitude, longitude: hotelData.longitude }
            : undefined),
      }
      const res = await tripApi.selectHotel(tripId, payload)
      await fetchTrip(tripId)
      return res
    } catch (err) {
      setError(err.response?.data?.message || err.message)
      throw err
    } finally {
      setLoading(false)
    }
  }

  // Phase 5: Fetch checkout invoice
  const getReviewInvoice = async () => {
    if (!tripId) return null
    setLoading(true)
    try {
      const res = await tripApi.getReview(tripId)
      return res.invoice
    } catch (err) {
      setError(err.response?.data?.message || err.message)
      throw err
    } finally {
      setLoading(false)
    }
  }

  // Phase 5: Pay via Razorpay
  const payWithRazorpay = async (onSuccessOrPayload, onError) => {
    const onSuccess = typeof onSuccessOrPayload === 'function' ? onSuccessOrPayload : null

    if (!tripId) {
      const noTripErr = new Error(
        'No saved trip session found. Please sign in and start a trip blueprint before paying via Razorpay.'
      )
      setError(noTripErr.message)
      onError?.(noTripErr)
      throw noTripErr
    }

    setLoading(true)
    setError(null)
    try {
      const orderData = await tripApi.createPaymentOrder(tripId)

      // If Razorpay SDK is loaded on window
      if (window.Razorpay && orderData.keyId && orderData.keyId !== 'rzp_test_placeholder') {
        return await new Promise((resolve, reject) => {
          const options = {
            key: orderData.keyId,
            amount: orderData.amount,
            currency: orderData.currency || 'INR',
            name: 'Yatra AI',
            description: `Booking for ${orderData.invoice?.destination || 'Trip'}`,
            order_id: orderData.orderId,
            handler: async function (response) {
              try {
                const verifyRes = await tripApi.verifyPayment(tripId, {
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                })
                const updatedTrip = await fetchTrip(tripId)
                const finalRes = {
                  ...verifyRes,
                  bookingId: verifyRes?.razorpayPaymentId || response.razorpay_payment_id,
                  razorpayOrderId: response.razorpay_order_id,
                  razorpayPaymentId: response.razorpay_payment_id,
                  invoice: orderData.invoice,
                  updatedTrip,
                }
                onSuccess?.(finalRes)
                resolve(finalRes)
              } catch (vErr) {
                setError(vErr.response?.data?.message || vErr.message)
                onError?.(vErr)
                reject(vErr)
              }
            },
            modal: {
              ondismiss: function () {
                const cancelErr = new Error('Razorpay payment window was closed before completing payment.')
                onError?.(cancelErr)
                reject(cancelErr)
              },
            },
            prefill: {
              name: 'Traveler',
              email: 'traveler@yatra.ai',
            },
            theme: {
              color: '#0d9488',
            },
          }

          const rzp = new window.Razorpay(options)
          rzp.on('payment.failed', function (failRes) {
            const failErr = new Error(failRes?.error?.description || 'Razorpay payment failed.')
            setError(failErr.message)
            onError?.(failErr)
            reject(failErr)
          })
          rzp.open()
        })
      } else {
        // Dev/Mock order fallback verification
        const mockPaymentId = `pay_mock_${Date.now()}`
        const mockVerify = await tripApi.verifyPayment(tripId, {
          razorpay_order_id: orderData.orderId,
          razorpay_payment_id: mockPaymentId,
          razorpay_signature: 'dev_mock_signature',
        })
        const updatedTrip = await fetchTrip(tripId)
        const finalRes = {
          ...mockVerify,
          bookingId: mockVerify?.razorpayPaymentId || mockPaymentId,
          razorpayOrderId: orderData.orderId,
          razorpayPaymentId: mockPaymentId,
          invoice: orderData.invoice,
          updatedTrip,
        }
        onSuccess?.(finalRes)
        return finalRes
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message)
      onError?.(err)
      throw err
    } finally {
      setLoading(false)
    }
  }

  // Phase 7: Optimize itinerary via Neo4j + OSRM
  const optimizeItinerary = async (params = {}) => {
    if (!tripId) return
    setLoading(true)
    setError(null)
    try {
      const res = await tripApi.optimizeItinerary(tripId, params)
      await fetchTrip(tripId)
      return res.itinerary
    } catch (err) {
      setError(err.response?.data?.message || err.message)
      throw err
    } finally {
      setLoading(false)
    }
  }

  const resetTrip = () => {
    setTripId(null)
    setCurrentTrip(null)
    localStorage.removeItem('yatra_trip_id')
  }

  return (
    <TripContext.Provider
      value={{
        tripId,
        setTripId,
        currentTrip,
        flight,
        setFlight,
        hotel,
        setHotel,
        nights,
        setNights,
        travellers,
        setTravellers,
        loading,
        error,
        initTrip,
        fetchTrip,
        searchTransport,
        selectTransport,
        searchHotels,
        selectHotel,
        getReviewInvoice,
        payWithRazorpay,
        optimizeItinerary,
        resetTrip,
      }}
    >
      {children}
    </TripContext.Provider>
  )
}

export function useTrip() {
  const ctx = useContext(TripContext)
  if (!ctx) throw new Error('useTrip must be used within a TripProvider')
  return ctx
}
