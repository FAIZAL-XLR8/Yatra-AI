import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from '@/context/AuthContext'
import { TripProvider } from '@/context/TripContext'
import { AppMotionProvider } from '@/components/ui/motion-primitives'
import ProtectedRoute from '@/components/auth/ProtectedRoute'

import HomePage from '@/pages/HomePage'
import PlannerPage from '@/pages/PlannerPage'
import TripsPage from '@/pages/TripsPage'
import ExplorePage from '@/pages/ExplorePage'
import ItineraryPage from '@/pages/ItineraryPage'
import BookingsPage from '@/pages/BookingsPage'
import SettingsPage from '@/pages/SettingsPage'
import AuthPage from '@/pages/AuthPage'

export default function App() {
  return (
    <AppMotionProvider>
      <BrowserRouter>
        <AuthProvider>
          <TripProvider>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route
                path="/planner"
                element={
                  <ProtectedRoute>
                    <PlannerPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/trips" element={<TripsPage />} />
              <Route path="/explore" element={<ExplorePage />} />
              <Route path="/itinerary" element={<ItineraryPage />} />
              <Route path="/bookings" element={<BookingsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/login" element={<AuthPage />} />
              <Route path="/signin" element={<AuthPage />} />
              <Route path="/signup" element={<AuthPage />} />
              <Route path="/register" element={<AuthPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </TripProvider>
        </AuthProvider>
      </BrowserRouter>
    </AppMotionProvider>
  )
}
