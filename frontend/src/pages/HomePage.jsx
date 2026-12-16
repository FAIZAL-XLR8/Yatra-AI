import {
  SiteHeader,
  AboutIndiaSection,
  MidnightJourneySection,
  WhatsIncludedSection,
  DuskInquirySection,
  CtaFooter,
} from '@/components/landing/sections'
import { Hero } from '@/components/landing/hero'

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f7f2ea] text-[#1b1917]">
      <SiteHeader />
      <main>
        <Hero />
        <AboutIndiaSection />
        <MidnightJourneySection />
        <WhatsIncludedSection />
        <DuskInquirySection />
      </main>
      <CtaFooter />
    </div>
  )
}
