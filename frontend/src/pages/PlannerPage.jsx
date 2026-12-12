import { useSearchParams } from 'react-router-dom'
import { AppShell } from '@/components/shell/app-shell'
import { ChatView } from '@/components/chat/chat-view'

export default function PlannerPage() {
  const [searchParams] = useSearchParams()
  const q = searchParams.get('q') || ''

  return (
    <AppShell>
      <ChatView initialPrompt={q} />
    </AppShell>
  )
}
