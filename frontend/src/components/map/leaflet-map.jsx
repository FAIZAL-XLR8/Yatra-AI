import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useEffect } from 'react'
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet'

function markerIcon(badge, active, isHotel = false) {
  const size = isHotel ? (active ? 40 : 34) : active ? 38 : 30
  const bg = isHotel
    ? active
      ? '#92400e'
      : '#d97706'
    : active
    ? 'oklch(0.24 0.05 262)'
    : 'oklch(0.52 0.095 182)'

  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font:700 ${
      isHotel ? '13px' : '12px'
    } sans-serif;background:${bg};color:#fff;border:3px solid #fff;box-shadow:0 6px 16px -4px rgba(15,23,42,.4);transition:all .2s">${badge}</div>`,
  })
}

function arrowIcon(angleDeg, color = '#0d9488') {
  return L.divIcon({
    className: '',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
    html: `<div style="width:20px;height:20px;display:flex;align-items:center;justify-content:center;transform:rotate(${angleDeg.toFixed(
      1
    )}deg);pointer-events:none;">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M3 8H12M12 8L8 4M12 8L8 12" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </div>`,
  })
}

function computeSegmentArrows(routeCoords = []) {
  const arrows = []
  for (let i = 0; i < routeCoords.length - 1; i++) {
    const [lat1, lng1] = routeCoords[i]
    const [lat2, lng2] = routeCoords[i + 1]
    if (
      !Number.isFinite(lat1) ||
      !Number.isFinite(lng1) ||
      !Number.isFinite(lat2) ||
      !Number.isFinite(lng2)
    ) {
      continue
    }
    if (Math.abs(lat1 - lat2) < 1e-6 && Math.abs(lng1 - lng2) < 1e-6) continue

    const midLat = (lat1 + lat2) / 2
    const midLng = (lng1 + lng2) / 2
    const dx = (lng2 - lng1) * Math.cos((midLat * Math.PI) / 180)
    const dy = lat2 - lat1
    const angleDeg = -Math.atan2(dy, dx) * (180 / Math.PI)

    const isReturnOrStartLeg = i === 0 || i === routeCoords.length - 2
    arrows.push({
      id: `arrow-${i}`,
      lat: midLat,
      lng: midLng,
      angleDeg,
      color: isReturnOrStartLeg ? '#d97706' : '#0d9488',
    })
  }
  return arrows
}

function FitBounds({ points }) {
  const map = useMap()
  const key = points.map((p) => `${p.id}:${p.lat}:${p.lng}`).join('|')

  useEffect(() => {
    if (!points.length) return
    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], 11)
      return
    }
    map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { padding: [48, 48], maxZoom: 14 })
  }, [key, map])

  return null
}

function FlyToActive({ points, activeId }) {
  const map = useMap()

  useEffect(() => {
    const p = points.find((pt) => pt.id === activeId)
    if (p) map.panTo([p.lat, p.lng], { animate: true })
  }, [activeId, map])

  return null
}

export default function LeafletMap({
  points = [],
  routePath = null,
  activeId,
  showRoute = false,
  onSelect,
}) {
  const defaultCenter = [points[0]?.lat ?? 20, points[0]?.lng ?? 78]
  const pathCoords =
    Array.isArray(routePath) && routePath.length > 1
      ? routePath.map((p) => [p.lat, p.lng])
      : points.map((p) => [p.lat, p.lng])

  const arrows = showRoute && pathCoords.length > 1 ? computeSegmentArrows(pathCoords) : []

  return (
    <MapContainer
      center={defaultCenter}
      zoom={4}
      scrollWheelZoom={false}
      className="size-full h-full w-full"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds points={points} />
      <FlyToActive points={points} activeId={activeId} />
      {showRoute && pathCoords.length > 1 && (
        <Polyline
          positions={pathCoords}
          pathOptions={{ color: '#0d9488', weight: 3, dashArray: '6 8', opacity: 0.9 }}
        />
      )}
      {arrows.map((a) => (
        <Marker
          key={a.id}
          position={[a.lat, a.lng]}
          icon={arrowIcon(a.angleDeg, a.color)}
          interactive={false}
          zIndexOffset={500}
        />
      ))}
      {points.map((p, i) => (
        <Marker
          key={p.id}
          position={[p.lat, p.lng]}
          icon={markerIcon(p.badge ?? String(i + 1), p.id === activeId, Boolean(p.isHotel))}
          zIndexOffset={p.id === activeId ? 1000 : p.isHotel ? 800 : 0}
          eventHandlers={{ click: () => onSelect?.(p.id) }}
        >
          <Tooltip direction="top" offset={[0, -16]}>
            {p.label}
          </Tooltip>
        </Marker>
      ))}
    </MapContainer>
  )
}
