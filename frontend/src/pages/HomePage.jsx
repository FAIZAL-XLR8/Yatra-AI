import { SiteHeader, ChatShowcase, PopularDestinations, HowItWorks, CtaFooter } from '@/components/landing/sections'
import { Hero } from '@/components/landing/hero'

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <Hero />
        <ChatShowcase />
        <PopularDestinations />
        <HowItWorks />
        <CtaFooter />
      </main>
    </div>
  )
}
