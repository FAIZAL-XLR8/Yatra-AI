import { jsPDF } from 'jspdf'

function formatInrAscii(amount) {
  const num = Math.round(Number(amount || 0))
  return `INR ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(num)}`
}

function safeText(val, fallback = '-') {
  if (val === undefined || val === null || val === '') return fallback
  // Strip non-Latin-1 characters unsupported by jsPDF built-in Helvetica
  return String(val)
    .replace(/₹/g, 'INR ')
    .replace(/→/g, '->')
    .replace(/·/g, '|')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || fallback
}

/**
 * Builds a structured client-side PDF containing:
 *  - Booking & Razorpay Payment Receipt
 *  - Transport Boarding Pass / E-Ticket
 *  - Hotel Stay Voucher
 *  - Itemized Tax Invoice (Transport + Stay + GST)
 *  - Optimized Zero-Backtracking Route Summary (if available)
 */
export function buildTripBillPdf(data = {}) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const margin = 40
  const contentW = pageW - margin * 2

  const origin = safeText(data.origin, 'Origin')
  const destination = safeText(data.destination, 'Destination')
  const departureDate = safeText(data.departureDate, new Date().toISOString().split('T')[0])
  const travellers = Math.max(1, Number(data.travellers || 1))
  const nights = Math.max(1, Number(data.nights || 1))
  const passengerName = safeText(data.passengerName, 'Yatra AI Traveler')
  const passengerEmail = safeText(data.passengerEmail, 'traveler@yatra.ai')

  const bookingId = safeText(data.bookingId || data.razorpayPaymentId, `YTR-${Date.now()}`)
  const orderId = safeText(data.razorpayOrderId, '-')
  const tripId = safeText(data.tripId, '-')
  const issuedAt = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

  const transport = data.transport || {}
  const hotel = data.hotel || {}
  const itinerary = data.itinerary || null

  const transportCost = Math.round(Number(data.transportTotal ?? transport.priceInr ?? transport.price ?? 0))
  const hotelPerNight = Math.round(Number(hotel.pricePerNightInr ?? hotel.pricePerNight ?? 0))
  const hotelCost = Math.round(Number(data.hotelTotal ?? (hotelPerNight * nights)))
  const taxes = Math.round(Number(data.taxes ?? (transportCost + hotelCost) * 0.12))
  const grandTotal = Math.round(Number(data.grandTotal ?? (transportCost + hotelCost + taxes)))

  let y = 0

  // ── 1. Top Brand Header ─────────────────────────────────────────────────────
  doc.setFillColor(15, 23, 42)
  doc.rect(0, 0, pageW, 92, 'F')
  doc.setFillColor(13, 148, 136)
  doc.rect(0, 88, pageW, 4, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(22)
  doc.text('YATRA AI', margin, 40)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(203, 213, 225)
  doc.text('OFFICIAL BOOKING BILL, BOARDING PASS & ITINERARY RECEIPT', margin, 58)

  // Status badge on right
  doc.setFillColor(16, 185, 129)
  doc.roundedRect(pageW - margin - 132, 26, 132, 24, 12, 12, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.text('RAZORPAY PAID', pageW - margin - 66, 42, { align: 'center' })

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(203, 213, 225)
  doc.text(`Issued: ${safeText(issuedAt)}`, pageW - margin, 68, { align: 'right' })

  y = 114

  // ── 2. Booking Metadata Strip ───────────────────────────────────────────────
  doc.setFillColor(248, 250, 252)
  doc.setDrawColor(226, 232, 240)
  doc.roundedRect(margin, y, contentW, 56, 8, 8, 'FD')

  const colW = contentW / 3
  const metaItems = [
    ['PAYMENT / BOOKING ID', bookingId],
    ['RAZORPAY ORDER ID', orderId],
    ['PASSENGER', `${passengerName} (${passengerEmail})`],
  ]
  metaItems.forEach(([label, val], idx) => {
    const x = margin + 14 + idx * colW
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    doc.setTextColor(100, 116, 139)
    doc.text(label, x, y + 20)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(15, 23, 42)
    doc.text(doc.splitTextToSize(val, colW - 22)[0] || '-', x, y + 38)
  })

  y += 74

  // ── 3. Boarding Pass / E-Ticket Card ────────────────────────────────────────
  const tType = String(transport.type || 'FLIGHT').toUpperCase()
  const isTrain = tType === 'TRAIN'
  const passTitle = isTrain ? 'IRCTC RAIL E-TICKET / BOARDING PASS' : 'FLIGHT BOARDING PASS'
  const operator = safeText(transport.operatorName || transport.airline || transport.name, isTrain ? 'Indian Railways' : 'Commercial Airline')
  const identifier = safeText(transport.identifier || transport.flightNo || transport.trainNo, 'CONFIRMED')
  const tFrom = safeText(transport.from || transport.origin, origin)
  const tTo = safeText(transport.to || transport.destination, destination)
  const depTime = safeText(transport.departureTime || transport.departure, departureDate)
  const arrTime = safeText(transport.arrivalTime || transport.arrival, '-')
  const tDuration = safeText(transport.duration, '-')
  const tClass = safeText(transport.fareClass || transport.travelClass || transport.cabinClass, isTrain ? 'AC / Standard' : 'Economy')

  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(203, 213, 225)
  doc.roundedRect(margin, y, contentW, 116, 10, 10, 'FD')

  // Pass top bar
  doc.setFillColor(isTrain ? 217 : 13, isTrain ? 119 : 148, isTrain ? 6 : 136)
  doc.roundedRect(margin, y, contentW, 26, 10, 10, 'F')
  doc.rect(margin, y + 14, contentW, 12, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.text(passTitle, margin + 14, y + 17)
  doc.text(`${travellers} PASSENGER${travellers > 1 ? 'S' : ''} | ${tClass.toUpperCase()}`, pageW - margin - 14, y + 17, { align: 'right' })

  // Route & details inside pass
  doc.setTextColor(15, 23, 42)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text(`${tFrom}  ->  ${tTo}`, margin + 16, y + 54)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(71, 85, 105)
  doc.text(`${operator}  |  ${identifier}`, margin + 16, y + 72)

  // Dashed ticket tear line
  doc.setDrawColor(203, 213, 225)
  doc.setLineDashPattern([4, 4], 0)
  doc.line(margin + 14, y + 84, pageW - margin - 14, y + 84)
  doc.setLineDashPattern([], 0)

  doc.setFontSize(8.5)
  doc.setTextColor(51, 65, 85)
  doc.text(`Date: ${departureDate}`, margin + 16, y + 102)
  doc.text(`Dep: ${depTime}`, margin + 150, y + 102)
  doc.text(`Arr: ${arrTime}`, margin + 290, y + 102)
  doc.text(`Duration: ${tDuration}`, pageW - margin - 16, y + 102, { align: 'right' })

  y += 134

  // ── 4. Hotel Voucher Section ────────────────────────────────────────────────
  const hotelName = safeText(hotel.name, `Confirmed Stay in ${destination}`)
  const hotelLoc = safeText(hotel.location || hotel.area || hotel.city, destination)

  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(203, 213, 225)
  doc.roundedRect(margin, y, contentW, 74, 10, 10, 'FD')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(13, 148, 136)
  doc.text('ACCOMMODATION VOUCHER', margin + 16, y + 20)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(15, 23, 42)
  doc.text(doc.splitTextToSize(hotelName, contentW - 140)[0] || hotelName, margin + 16, y + 38)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(71, 85, 105)
  doc.text(doc.splitTextToSize(hotelLoc, contentW - 140)[0] || hotelLoc, margin + 16, y + 54)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(15, 23, 42)
  doc.text(`${nights} Night${nights > 1 ? 's' : ''}`, pageW - margin - 16, y + 36, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(100, 116, 139)
  doc.text(hotelPerNight ? `${formatInrAscii(hotelPerNight)} / night` : 'Confirmed Stay', pageW - margin - 16, y + 52, { align: 'right' })

  y += 92

  // ── 5. Itemized Tax Invoice / Bill Table ────────────────────────────────────
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(15, 23, 42)
  doc.text('ITEMIZED PAYMENT INVOICE', margin, y + 12)
  y += 22

  // Table Header
  doc.setFillColor(241, 245, 249)
  doc.rect(margin, y, contentW, 24, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(51, 65, 85)
  doc.text('DESCRIPTION', margin + 12, y + 15)
  doc.text('AMOUNT (INR)', pageW - margin - 12, y + 15, { align: 'right' })
  y += 24

  const rows = [
    [`Transport (${tType}: ${operator} ${identifier}, ${travellers} passenger${travellers > 1 ? 's' : ''})`, formatInrAscii(transportCost)],
    [`Accommodation (${hotelName}, ${nights} night${nights > 1 ? 's' : ''} in ${destination})`, formatInrAscii(hotelCost)],
    ['GST & Service Taxes (12%)', formatInrAscii(taxes)],
  ]

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  rows.forEach(([desc, amt]) => {
    doc.setDrawColor(226, 232, 240)
    doc.line(margin, y + 26, pageW - margin, y + 26)
    doc.setTextColor(30, 41, 59)
    doc.text(doc.splitTextToSize(desc, contentW - 130)[0], margin + 12, y + 17)
    doc.setFont('helvetica', 'bold')
    doc.text(amt, pageW - margin - 12, y + 17, { align: 'right' })
    doc.setFont('helvetica', 'normal')
    y += 26
  })

  // Grand Total Bar
  doc.setFillColor(15, 23, 42)
  doc.roundedRect(margin, y + 6, contentW, 34, 6, 6, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text('TOTAL PAID (RAZORPAY VERIFIED)', margin + 14, y + 27)
  doc.setFontSize(12.5)
  doc.text(formatInrAscii(grandTotal), pageW - margin - 14, y + 27, { align: 'right' })

  y += 58

  // ── 6. Optimized Closed-Loop Itinerary Summary (if available) ───────────────
  const legs = Array.isArray(itinerary?.legs) ? itinerary.legs : []
  if (legs.length > 0) {
    if (y + 130 > pageH - 40) {
      doc.addPage()
      y = 48
    }

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(15, 23, 42)
    doc.text(
      `OPTIMIZED ROUTE SUMMARY (${safeText(itinerary.totalDistanceKm, '0')} km | ${safeText(itinerary.totalDurationMins, '0')} mins driving)`,
      margin,
      y + 10
    )
    y += 20

    legs.forEach((leg, idx) => {
      if (y + 22 > pageH - 40) {
        doc.addPage()
        y = 48
      }
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8.8)
      doc.setTextColor(51, 65, 85)
      const label = `${idx + 1}. ${safeText(leg.from)} -> ${safeText(leg.to)}`
      const stats = `${leg.distanceKm} km | ${leg.durationMins} min`
      doc.text(doc.splitTextToSize(label, contentW - 120)[0], margin + 8, y + 12)
      doc.text(stats, pageW - margin - 8, y + 12, { align: 'right' })
      y += 18
    })
  }

  // Footer
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(148, 163, 184)
  doc.text(`Trip ID: ${tripId}  |  Generated automatically by Yatra AI`, pageW / 2, pageH - 22, { align: 'center' })

  const slugDest = destination.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'trip'
  const filename = `yatra_ai_bill_pass_${slugDest}_${bookingId.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`

  return { doc, filename }
}

/**
 * Generates and downloads the PDF bill & boarding pass directly on the client.
 */
export function downloadTripBillPdf(data = {}) {
  const { doc, filename } = buildTripBillPdf(data)
  doc.save(filename)
  return filename
}
