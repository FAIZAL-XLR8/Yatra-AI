import React, { Suspense } from 'react'

const LeafletMap = React.lazy(() => import('./leaflet-map'))

export function TravelMap(props) {
  return (
    <Suspense fallback={<div className="size-full h-full w-full animate-pulse bg-secondary" aria-label="Loading map" />}>
      <LeafletMap {...props} />
    </Suspense>
  )
}
