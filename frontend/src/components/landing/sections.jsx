import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import {
  ArrowRight,
  BedDouble,
  Car,
  Compass,
  HeartHandshake,
  Landmark,
  Menu,
  Mountain,
  Palmtree,
  Route,
  ShieldCheck,
  Sparkles,
  TrainFront,
  Trees,
  Users,
  X,
} from 'lucide-react'
import { Logo } from '../logo'
import { useAuth } from '../../context/AuthContext'
import { RevealBlock, StaggerGrid, StaggerItem, EditorialHoverCard } from '../ui/motion-primitives'
import { prefersReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'

gsap.registerPlugin(ScrollTrigger)

/* ── 1. Editorial Overlay Header ─────────────────────────────────────────────── */
export function SiteHeader() {
  const { user } = useAuth()
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const navLinks = [
    { href: '#about', label: 'About', isAnchor: true },
    { href: '#journey', label: 'Itinerary', isAnchor: true },
    { href: '#included', label: 'Included', isAnchor: true },
    { href: '/explore', label: 'Explore', isAnchor: false },
    { href: '/trips', label: 'My Trips', isAnchor: false },
  ]

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition-all duration-300',
        scrolled
          ? 'border-b border-[#e6bd72]/20 bg-[#0b1e27]/92 py-2.5 backdrop-blur-md shadow-soft'
          : 'bg-gradient-to-b from-[#08151c]/75 to-transparent py-4'
      )}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-8">
        <Logo tone="light" />

        {/* Desktop Nav */}
        <nav aria-label="Primary" className="hidden items-center gap-7 text-[13px] font-medium md:flex">
          {navLinks.map((item) =>
            item.isAnchor ? (
              <a
                key={item.label}
                href={item.href}
                className="text-[#f4e9d6]/85 transition-colors hover:text-[#e6bd72]"
              >
                {item.label}
              </a>
            ) : (
              <Link
                key={item.label}
                to={item.href}
                className="text-[#f4e9d6]/85 transition-colors hover:text-[#e6bd72]"
              >
                {item.label}
              </Link>
            )
          )}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-3">
          {user ? (
            <Link
              to="/settings"
              className="hidden sm:inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#f4e9d6] hover:bg-white/10 transition-colors"
            >
              <span className="flex size-5 items-center justify-center rounded-full bg-[#e6bd72] text-[10px] font-bold text-[#16120b]">
                {user.name?.slice(0, 1).toUpperCase() || 'Y'}
              </span>
              <span>{user.name?.split(' ')[0]}</span>
            </Link>
          ) : (
            <Link
              to="/login"
              className="hidden sm:inline-block rounded-full px-3.5 py-1.5 text-xs font-medium text-[#f4e9d6]/85 transition-colors hover:text-[#fcfaf6]"
            >
              Sign In
            </Link>
          )}

          <Link
            to="/planner"
            className="btn-gold inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold tracking-wide sm:px-5"
          >
            <span>Plan Now</span>
            <ArrowRight className="size-3.5" />
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex size-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#fcfaf6] md:hidden"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#0b1e27]/98 px-6 py-5 backdrop-blur-lg md:hidden">
          <nav className="flex flex-col gap-3 text-sm font-medium text-[#f4e9d6]">
            {navLinks.map((item) =>
              item.isAnchor ? (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="py-1.5 hover:text-[#e6bd72]"
                >
                  {item.label}
                </a>
              ) : (
                <Link
                  key={item.label}
                  to={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="py-1.5 hover:text-[#e6bd72]"
                >
                  {item.label}
                </Link>
              )
            )}
            {!user && (
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="pt-2 border-t border-white/10 text-[#e6bd72]"
              >
                Sign In / Create Account
              </Link>
            )}
          </nav>
        </div>
      )}
    </header>
  )
}

/* ── 2. Our Story & Interactive 3D India Diorama (Ref Image 1 + Ref Image 2) ── */
export function AboutIndiaSection() {
  const sectionRef = useRef(null)
  const dioramaRef = useRef(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (prefersReducedMotion()) return
    const ctx = gsap.context(() => {
      if (dioramaRef.current && sectionRef.current) {
        gsap.fromTo(
          dioramaRef.current,
          { y: 24, scale: 0.97 },
          {
            y: -12,
            scale: 1.01,
            ease: 'none',
            scrollTrigger: {
              trigger: sectionRef.current,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.7,
            },
          }
        )
      }
    }, sectionRef)
    return () => ctx.revert()
  }, [])

  const storyBadges = [
    { icon: Compass, label: 'Curated\nItineraries' },
    { icon: TrainFront, label: 'Live Flights\n& IRCTC' },
    { icon: ShieldCheck, label: 'Safe &\nVerified' },
    { icon: HeartHandshake, label: 'Zero-Backtrack\nRouting' },
  ]

  const indiaPillars = [
    { icon: Trees, title: 'Wildlife', sub: 'Majestic & Protected', q: 'Plan a wildlife safari trip in Ranthambore and Jim Corbett' },
    { icon: Mountain, title: 'Adventure', sub: 'Trekking & Spiritual', q: 'Plan an adventure & trekking trip to Rishikesh and Manali' },
    { icon: Landmark, title: 'Culture', sub: 'Ancient & Diverse', q: 'Plan a cultural heritage tour of Jaipur and Varanasi' },
    { icon: Palmtree, title: 'Coastlines', sub: 'Endless & Vibrant', q: 'Plan a coastal trip to Goa and Kerala Backwaters' },
    { icon: Sparkles, title: 'Heritage', sub: 'Rich & Enduring', q: 'Plan a royal palaces and forts itinerary across Rajasthan' },
  ]

  return (
    <section
      id="about"
      ref={sectionRef}
      className="relative overflow-hidden bg-[#f7f2ea] bg-parchment-glow px-4 py-20 sm:px-8 md:py-28"
    >
      {/* Subtle Mandala Ornament Watermark on Left */}
      <svg
        viewBox="0 0 200 200"
        className="pointer-events-none absolute -left-24 top-16 size-72 text-[#c89b52]/12"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.7"
        aria-hidden="true"
      >
        <circle cx="100" cy="100" r="88" strokeDasharray="4 4" />
        <circle cx="100" cy="100" r="64" />
        <circle cx="100" cy="100" r="38" strokeDasharray="2 3" />
        <path d="M100 12v176M12 100h176M38 38l124 124M162 38L38 162" />
      </svg>

      <div className="mx-auto max-w-7xl">
        <div className="grid gap-12 lg:grid-cols-[1.02fr_1fr] lg:items-center">
          {/* Left Narrative Column matching Reference Image 2 "OUR STORY / ABOUT THE TOUR" */}
          <RevealBlock>
            <p className="text-[11px] font-semibold tracking-[0.26em] text-[#8b6324] uppercase">
              Our Story
            </p>
            <h2 className="mt-2 font-serif text-4xl font-medium tracking-tight text-[#1b1917] sm:text-5xl">
              ABOUT YATRA AI
            </h2>
            <p className="mt-5 max-w-xl text-sm sm:text-base leading-relaxed text-[#5c544b]">
              India is not just a destination, it is an emotion. Our AI journey engine brings together royal
              heritage, sacred ghats, tranquil backwaters, and alpine passes — powered by real-time
              Aviationstack &amp; Amadeus flights, live IRCTC train fares, fresh stays, and Neo4j + OSRM
              zero-backtracking routes crafted effortlessly for curious travellers.
            </p>

            {/* 4 Horizontal Feature Pills matching Reference Image 2 */}
            <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {storyBadges.map(({ icon: Icon, label }) => (
                <div key={label} className="flex items-center gap-2.5">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#c89b52]/40 bg-[#fcfaf6] text-[#8b6324] shadow-xs">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="whitespace-pre-line text-[11px] font-medium leading-tight text-[#433d36]">
                    {label}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-9 flex flex-wrap items-center gap-5 border-t border-[#e4d8c4] pt-6">
              <p className="font-serif text-xl italic text-[#433d36]">
                “Different landscapes. One incredible India.”
              </p>
              <Link
                to="/explore"
                className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#8b6324] uppercase hover:underline"
              >
                <span>Browse Destinations</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          </RevealBlock>

          {/* Right Diorama Column honoring Reference Image 1 ("EXPLORE INDIA · LAND OF COLORS") */}
          <div className="relative flex flex-col items-center">
            <div className="mb-3 text-center">
              <div className="flex items-center justify-center gap-3 text-[10px] font-semibold tracking-[0.28em] text-[#8b6324] uppercase">
                <span className="h-px w-8 bg-[#c89b52]/50" />
                <span>Land of Colors</span>
                <span className="h-px w-8 bg-[#c89b52]/50" />
              </div>
              <p className="mt-1 font-serif text-2xl font-semibold tracking-[0.14em] text-[#1f2937]">
                INCREDIBLE INDIA
              </p>
            </div>

            <div
              ref={dioramaRef}
              className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-[#e4d8c4] bg-[#fcfaf6] p-3 shadow-lift"
            >
              <img
                src="/images/india-3d-diorama.jpg"
                alt="Illustrated 3D miniature diorama map of India highlighting iconic landmarks"
                className="aspect-square w-full rounded-2xl object-cover"
              />
              <div className="mt-3 flex items-center justify-between px-2 pb-1 text-xs text-[#686056]">
                <span className="font-medium">Interactive Neo4j City Graphs</span>
                <button
                  type="button"
                  onClick={() => navigate('/planner')}
                  className="font-semibold text-[#0d2b36] hover:text-[#8b6324] inline-flex items-center gap-1 cursor-pointer"
                >
                  Open Planner <ArrowRight className="size-3" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 5-Icon Antique Gold Strip from Reference Image 1 */}
        <div className="mt-16 border-t border-[#e4d8c4] pt-10">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {indiaPillars.map(({ icon: Icon, title, sub, q }) => (
              <button
                key={title}
                type="button"
                onClick={() => navigate(`/planner?q=${encodeURIComponent(q)}`)}
                className="group flex flex-col items-center rounded-2xl px-3 py-4 text-center transition-colors hover:bg-[#fcfaf6] cursor-pointer"
              >
                <span className="flex size-12 items-center justify-center rounded-2xl border border-[#c89b52]/30 bg-[#fcfaf6] text-[#b58438] shadow-xs transition-transform duration-300 group-hover:-translate-y-1">
                  <Icon className="size-5" strokeWidth={1.6} />
                </span>
                <span className="mt-3 text-xs font-bold tracking-[0.18em] text-[#1b1917] uppercase">
                  {title}
                </span>
                <span className="mt-0.5 text-[10px] tracking-wider text-[#686056] uppercase">
                  {sub}
                </span>
              </button>
            ))}
          </div>
          <p className="font-script mt-4 text-center text-2xl text-[#9a712e]">
            There&apos;s nothing like India
          </p>
        </div>
      </div>
    </section>
  )
}

/* ── 3. Midnight Teal Timeline Section ("THE JOURNEY") from Reference Image 2 ─ */
const JOURNEY_LEGS = [
  {
    days: 'Days 1 – 3',
    city: 'Jaipur',
    desc: 'Palaces, hilltop forts & a royal welcome in the Pink City.',
    image: '/images/jaipur.png',
    prompt: 'Plan Days 1 to 3 in Jaipur exploring Amer Fort, City Palace and Hawa Mahal.',
  },
  {
    days: 'Days 4 – 6',
    city: 'Varanasi',
    desc: 'Sacred evening rituals, dawn boat rides & timeless ghats.',
    image: '/images/varanasi-ghats.jpg',
    prompt: 'Plan Days 4 to 6 in Varanasi exploring Kashi Vishwanath and Ganga Aarti.',
  },
  {
    days: 'Days 7 – 8',
    city: 'Kerala',
    desc: 'Emerald backwaters, wooden houseboats & serene palm canals.',
    image: '/images/kerala.png',
    prompt: 'Plan Days 7 to 8 in Kerala backwaters and Alleppey houseboat stay.',
  },
  {
    days: 'Days 9 – 10',
    city: 'Himachal',
    desc: 'Snow-crowned peaks, cedar valleys & fresh mountain perspectives.',
    image: '/images/himachal-peaks.jpg',
    prompt: 'Plan Days 9 to 10 in Manali and Solang Valley, Himachal Pradesh.',
  },
]

export function MidnightJourneySection() {
  const sectionRef = useRef(null)
  const lineRef = useRef(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (prefersReducedMotion()) return
    const ctx = gsap.context(() => {
      if (lineRef.current && sectionRef.current) {
        gsap.fromTo(
          lineRef.current,
          { scaleY: 0 },
          {
            scaleY: 1,
            ease: 'none',
            transformOrigin: 'top center',
            scrollTrigger: {
              trigger: sectionRef.current,
              start: 'top 65%',
              end: 'bottom 75%',
              scrub: 0.6,
            },
          }
        )
      }
    }, sectionRef)
    return () => ctx.revert()
  }, [])

  return (
    <section
      id="journey"
      ref={sectionRef}
      className="relative overflow-hidden bg-[#0b1e27] px-4 py-20 text-[#fcfaf6] sm:px-8 md:py-28"
    >
      {/* Faint Ambient Radial Warmth */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 18% 35%, rgba(200,155,82,0.12), transparent 45%), radial-gradient(circle at 82% 70%, rgba(20,75,92,0.28), transparent 45%)',
        }}
      />

      <div className="relative mx-auto max-w-7xl">
        <div className="grid gap-14 lg:grid-cols-[0.95fr_1.35fr_60px] lg:items-center">
          {/* Left Sticky Editorial Intro */}
          <RevealBlock>
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-medium tracking-[0.26em] text-[#e6bd72] uppercase">
                The Journey
              </span>
              <span className="h-px w-14 bg-[#e6bd72]/45" />
            </div>

            <h2 className="mt-4 font-serif text-5xl font-normal leading-none tracking-tight text-[#fcfaf6]">
              10 DAYS
            </h2>
            <p className="mt-2 font-serif text-xl tracking-[0.06em] text-[#e6bd72] uppercase">
              4 Incredible Destinations
            </p>

            <p className="mt-5 max-w-md text-sm leading-relaxed text-[#cfd9de]">
              From royal sandstone palaces to sacred ghats, peaceful backwaters to snow-capped Himalayan
              peaks — watch Yatra AI optimize multi-city travel with live transport and zero-backtracking
              OSRM routes.
            </p>

            <div className="mt-8">
              <Link
                to="/itinerary"
                className="btn-gold inline-flex items-center gap-2 rounded-full px-6 py-3 text-xs font-semibold tracking-wide"
              >
                <span>View Detailed Itinerary</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>

            <p className="font-script mt-12 -rotate-3 text-2xl text-[#f4e9d6]/45">
              Same Land, A Million Emotions
            </p>
          </RevealBlock>

          {/* Center-Right Vertical Timeline matching Reference Image 2 */}
          <div className="relative pl-7 sm:pl-10">
            {/* Static track line + GSAP animated golden progress line */}
            <div className="absolute top-4 bottom-4 left-[11px] w-px bg-white/15 sm:left-[15px]" aria-hidden="true" />
            <div
              ref={lineRef}
              className="absolute top-4 bottom-4 left-[11px] w-px bg-gradient-to-b from-[#e6bd72] via-[#e6bd72] to-[#c89b52]/40 sm:left-[15px]"
              aria-hidden="true"
            />

            <div className="space-y-8">
              {JOURNEY_LEGS.map((leg, idx) => (
                <RevealBlock key={leg.city} delay={idx * 0.06}>
                  <div
                    onClick={() => navigate(`/planner?q=${encodeURIComponent(leg.prompt)}`)}
                    className="group relative grid cursor-pointer items-center gap-5 sm:grid-cols-[175px_1fr]"
                  >
                    {/* Glowing Gold Node Dot */}
                    <span
                      className="absolute -left-[22px] top-1/2 flex size-3.5 -translate-y-1/2 items-center justify-center rounded-full bg-[#0b1e27] ring-2 ring-[#e6bd72] transition-transform duration-300 group-hover:scale-125 sm:-left-[31px]"
                      aria-hidden="true"
                    >
                      <span className="size-1.5 rounded-full bg-[#e6bd72]" />
                    </span>

                    <div>
                      <p className="text-[11px] font-semibold tracking-[0.2em] text-[#e6bd72] uppercase">
                        {leg.days}
                      </p>
                      <h3 className="mt-1 font-serif text-2xl font-medium text-[#fcfaf6] transition-colors group-hover:text-[#e6bd72]">
                        {leg.city}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#a8bac2]">
                        {leg.desc}
                      </p>
                    </div>

                    <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#0f2935] shadow-lift">
                      <img
                        src={leg.image}
                        alt={leg.city}
                        className="aspect-[16/9] w-full object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                    </div>
                  </div>
                </RevealBlock>
              ))}
            </div>
          </div>

          {/* Right Vertical Stack Whisper from Reference Image 2 */}
          <div className="hidden lg:flex flex-col items-end justify-center text-right text-[10px] font-medium tracking-[0.3em] text-[#e6bd72]/35 uppercase leading-loose">
            <span>Four</span>
            <span>Places</span>
            <span>A Deeper</span>
            <span>You</span>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ── 4. Travel Better / What's Included Grid from Reference Image 2 ──────────── */
export function WhatsIncludedSection() {
  const included = [
    {
      icon: Users,
      title: 'LangGraph Concierge',
      desc: 'Intelligent multi-agent assistant querying live travel APIs with zero fake fares.',
    },
    {
      icon: BedDouble,
      title: 'Verified Stays',
      desc: 'Handpicked heritage havelis, boutique resorts, and fresh real-time availability.',
    },
    {
      icon: Car,
      title: 'Flights & IRCTC',
      desc: 'Concurrent search across commercial airlines and Indian Railways class schedules.',
    },
    {
      icon: Route,
      title: 'Neo4j TSP Routes',
      desc: 'Zero-backtracking day loops computed via OSRM real road distance matrices.',
    },
  ]

  return (
    <section id="included" className="relative overflow-hidden bg-[#f7f2ea] px-4 py-20 sm:px-8 md:py-28">
      <div className="mx-auto max-w-7xl">
        {/* Split Header */}
        <RevealBlock className="flex flex-col justify-between gap-4 border-b border-[#e4d8c4] pb-8 md:flex-row md:items-end">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.26em] text-[#8b6324] uppercase">
              Travel Better
            </p>
            <h2 className="mt-2 font-serif text-4xl font-medium tracking-tight text-[#1b1917] sm:text-5xl">
              WHAT&apos;S INCLUDED
            </h2>
          </div>
          <p className="max-w-xs text-[11px] font-semibold tracking-[0.18em] text-[#686056] uppercase leading-relaxed">
            Every detail orchestrated cleanly, so you can simply explore India.
          </p>
        </RevealBlock>

        {/* 4 Ivory Cards */}
        <StaggerGrid viewportReveal className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {included.map(({ icon: Icon, title, desc }) => (
            <StaggerItem key={title}>
              <EditorialHoverCard className="flex h-full flex-col items-center rounded-2xl border border-[#e4d8c4] bg-[#fcfaf6] p-7 text-center shadow-soft transition-colors hover:border-[#c89b52]/60">
                <span className="flex size-12 items-center justify-center rounded-2xl border border-[#c89b52]/35 bg-[#f7f2ea] text-[#9a712e]">
                  <Icon className="size-5" strokeWidth={1.6} aria-hidden="true" />
                </span>
                <h3 className="mt-5 font-serif text-xl font-semibold text-[#1b1917]">{title}</h3>
                <p className="mt-2.5 text-xs leading-relaxed text-[#686056]">{desc}</p>
              </EditorialHoverCard>
            </StaggerItem>
          ))}
        </StaggerGrid>

        <div className="mt-8 flex justify-end">
          <p className="font-script -rotate-2 text-2xl text-[#9a712e]/85">
            Good People, Great Journeys
          </p>
        </div>
      </div>
    </section>
  )
}

/* ── 5. Dusk Lake Inquiry & Concierge Band from Reference Image 2 ────────────── */
export function DuskInquirySection() {
  const navigate = useNavigate()
  const [origin, setOrigin] = useState('')
  const [destination, setDestination] = useState('')
  const [notes, setNotes] = useState('')

  const handleConciergeSubmit = (e) => {
    e.preventDefault()
    const orig = origin.trim() || 'Delhi'
    const dest = destination.trim() || 'Jaipur'
    const extra = notes.trim() ? ` (${notes.trim()})` : ''
    const prompt = `Plan a trip from ${orig} to ${dest}${extra}`
    navigate(`/planner?q=${encodeURIComponent(prompt)}`)
  }

  return (
    <section className="relative isolate overflow-hidden bg-[#0b1e27] px-4 py-20 text-[#fcfaf6] sm:px-8 md:py-28">
      <img
        src="/images/udaipur-dusk.jpg"
        alt="Twilight lakeside heritage palace reflecting across Udaipur Lake Pichola"
        className="absolute inset-0 -z-20 h-full w-full object-cover object-center"
      />
      <div
        className="absolute inset-0 -z-10"
        style={{
          background:
            'linear-gradient(105deg, rgba(8,19,27,0.92) 0%, rgba(11,28,39,0.72) 55%, rgba(8,18,26,0.88) 100%)',
        }}
      />

      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[1fr_420px] lg:items-center">
        <RevealBlock>
          <p className="text-[11px] font-medium tracking-[0.26em] text-[#e6bd72] uppercase">
            Let&apos;s Plan Your Journey
          </p>
          <h2 className="mt-3 font-serif text-4xl font-normal leading-tight text-[#fcfaf6] sm:text-5xl">
            Ready to<br />Explore India?
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-[#cfd9de]">
            Tell us your starting city, destination, and travel style — our LangGraph engine will pull
            live flights, IRCTC trains, stays, and an optimized day-by-day route instantly.
          </p>
        </RevealBlock>

        {/* Translucent Dark Glass Concierge Card matching Reference Image 2 */}
        <RevealBlock delay={0.1}>
          <form
            onSubmit={handleConciergeSubmit}
            className="space-y-3.5 rounded-2xl border border-white/15 bg-[#09151d]/72 p-6 shadow-lift backdrop-blur-md"
          >
            <input
              type="text"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="Origin City (e.g. Delhi, Mumbai)"
              className="h-11 w-full rounded-lg border border-white/20 bg-white/5 px-4 text-sm text-[#fcfaf6] placeholder:text-[#9cb0ba] outline-none focus:border-[#e6bd72] transition-colors"
            />
            <input
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="Destination (e.g. Jaipur, Goa, Kerala)"
              className="h-11 w-full rounded-lg border border-white/20 bg-white/5 px-4 text-sm text-[#fcfaf6] placeholder:text-[#9cb0ba] outline-none focus:border-[#e6bd72] transition-colors"
            />
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Tell us about your trip (dates, couple/family, heritage or beaches)..."
              className="w-full rounded-lg border border-white/20 bg-white/5 px-4 py-3 text-sm text-[#fcfaf6] placeholder:text-[#9cb0ba] outline-none focus:border-[#e6bd72] transition-colors resize-none"
            />
            <button
              type="submit"
              className="btn-gold flex h-11 w-full items-center justify-center gap-2 rounded-full text-xs font-semibold tracking-wide cursor-pointer"
            >
              <span>Start AI Planning</span>
              <ArrowRight className="size-3.5" />
            </button>
          </form>
        </RevealBlock>
      </div>
    </section>
  )
}

/* ── 6. Midnight Footer Bar matching Reference Image 2 ───────────────────────── */
export function CtaFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#071218] px-4 py-10 text-[#cfd9de] sm:px-8">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 md:flex-row">
        <Logo tone="light" />

        <nav className="flex flex-wrap justify-center gap-6 text-xs font-medium text-[#9cb0ba]">
          <a href="#about" className="hover:text-[#e6bd72] transition-colors">About</a>
          <a href="#journey" className="hover:text-[#e6bd72] transition-colors">Itinerary</a>
          <a href="#included" className="hover:text-[#e6bd72] transition-colors">Included</a>
          <Link to="/explore" className="hover:text-[#e6bd72] transition-colors">Explore</Link>
          <Link to="/planner" className="hover:text-[#e6bd72] transition-colors">AI Planner</Link>
          <Link to="/settings" className="hover:text-[#e6bd72] transition-colors">Settings</Link>
        </nav>

        <div className="flex items-center gap-4 text-[11px] text-[#9cb0ba]">
          <span className="h-px w-6 bg-[#e6bd72]/40 hidden sm:inline-block" />
          <span className="tracking-wider uppercase text-[#e6bd72]/90">Travel Deeper · Live Fuller</span>
        </div>
      </div>
    </footer>
  )
}
