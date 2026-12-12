import { AppShell } from '@/components/shell/app-shell'
import { BookingSummary } from '@/components/bookings/booking-summary'

export default function BookingsPage() {
  return (
    <AppShell>
      <BookingSummary />
    </AppShell>
  )
}
