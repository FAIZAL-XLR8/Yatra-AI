import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useEffect } from 'react'
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet'

function markerIcon(badge, active) {
  const size = active ? 38 : 30
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font:600 12px sans-serif;background:${
      active ? 'oklch(0.24 0.05 262)' : 'oklch(0.52 0.095 182)'
    };color:#fff;border:3px solid #fff;box-shadow:0 6px 16px -4px rgba(15,23,42,.35);transition:all .2s">${badge}</div>`,
  })
}

function FitBounds({ points }) {
  const map = useMap()
  const key = points.map((p) => p.id).join('|')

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

export default function LeafletMap({ points = [], activeId, showRoute = false, onSelect }) {
  const defaultCenter = [points[0]?.lat ?? 20, points[0]?.lng ?? 78]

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
      {showRoute && points.length > 1 && (
        <Polyline
          positions={points.map((p) => [p.lat, p.lng])}
          pathOptions={{ color: 'oklch(0.52 0.095 182)', weight: 3, dashArray: '6 8', opacity: 0.9 }}
        />
      )}
      {points.map((p, i) => (
        <Marker
          key={p.id}
          position={[p.lat, p.lng]}
          icon={markerIcon(p.badge ?? String(i + 1), p.id === activeId)}
          zIndexOffset={p.id === activeId ? 1000 : 0}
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
