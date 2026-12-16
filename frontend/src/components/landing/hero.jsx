import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ArrowRight } from 'lucide-react'
import { prefersReducedMotion } from '@/lib/motion'

gsap.registerPlugin(ScrollTrigger)

const HERO_SPOTLIGHTS = [
  {
    city: 'Jaipur',
    subtitle: 'ROYAL HERITAGE',
    image: '/images/jaipur.png',
    prompt: 'Plan a 3-day royal heritage trip to Jaipur covering Amber Fort, City Palace and heritage havelis.',
  },
  {
    city: 'Varanasi',
    subtitle: 'SPIRITUAL SOUL',
    image: '/images/varanasi-ghats.jpg',
    prompt: 'Plan a 3-day spiritual trip to Varanasi with sunrise boat ride and evening Ganga Aarti.',
  },
  {
    city: 'Kerala',
    subtitle: 'SERENE ESCAPES',
    image: '/images/kerala.png',
    prompt: 'Plan a 4-day peaceful trip to Kerala backwaters and Munnar tea hills for two.',
  },
  {
    city: 'Himachal',
    subtitle: 'MAJESTIC HILLS',
    image: '/images/himachal-peaks.jpg',
    prompt: 'Plan a 4-day mountain escape to Manali & Solang Valley in Himachal Pradesh.',
  },
]

export function Hero() {
  const navigate = useNavigate()
  const heroRootRef = useRef(null)
  const bgImageRef = useRef(null)

  // GSAP Hero Entrance Sequence & Subtle Parallax (strictly transform/opacity, cleaned up on unmount)
  useEffect(() => {
    if (prefersReducedMotion()) return

    const ctx = gsap.context(() => {
      gsap.from('.hero-reveal', {
        y: 22,
        opacity: 0,
        duration: 0.72,
        stagger: 0.08,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      })

      if (bgImageRef.current && heroRootRef.current) {
        gsap.to(bgImageRef.current, {
          yPercent: 10,
          ease: 'none',
          scrollTrigger: {
            trigger: heroRootRef.current,
            start: 'top top',
            end: 'bottom top',
            scrub: 0.6,
          },
        })
      }
    }, heroRootRef)

    return () => ctx.revert()
  }, [])

  return (
    <section
      ref={heroRootRef}
      className="relative isolate min-h-[720px] lg:min-h-[800px] w-full overflow-hidden bg-[#0b1e27]"
    >
      {/* Full-bleed Golden Hour Heritage Archway Background */}
      <div ref={bgImageRef} className="absolute inset-0 -z-20 scale-[1.08] will-change-transform">
        <img
          src="/images/hero-palace-sunset.jpg"
          alt="Golden hour sandstone palace arches overlooking Indian hilltop fort"
          className="h-full w-full object-cover object-center"
        />
      </div>

      {/* Editorial Atmospheric Gradients (Top header contrast + Bottom card grounding) */}
      <div
        className="absolute inset-0 -z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(11,30,39,0.62) 0%, rgba(16,24,28,0.22) 38%, rgba(11,22,28,0.65) 74%, rgba(9,20,26,0.94) 100%)',
        }}
      />

      {/* Main Content Container */}
      <div className="mx-auto flex min-h-[720px] lg:min-h-[800px] max-w-7xl flex-col justify-between px-4 pt-28 pb-12 sm:px-8 lg:pt-36">
        {/* Upper Editorial Title Area matching Reference Image 2 */}
        <div className="flex flex-col items-start lg:items-end lg:pr-6">
          <div className="w-full max-w-2xl lg:text-left">
            <p className="hero-reveal text-[11px] font-medium tracking-[0.28em] text-[#f4e9d6]/90 uppercase">
              Timeless Places. Meaningful Journeys.
            </p>

            <div className="mt-3 flex items-start justify-between gap-6">
              <h1 className="hero-reveal font-serif leading-[0.88] tracking-tight">
                <span className="block text-5xl font-normal text-[#fcfaf6] sm:text-6xl md:text-7xl drop-shadow-sm">
                  EXPLORE
                </span>
                <span className="block text-6xl font-semibold text-[#e6bd72] sm:text-7xl md:text-[6.25rem] tracking-normal drop-shadow-md">
                  INDIA
                </span>
              </h1>

              {/* Vertical Editorial Micro-Copy from Reference Image 2 */}
              <div className="hero-reveal hidden sm:flex flex-col border-l border-[#e6bd72]/40 pl-4 pt-2 text-[10px] font-medium tracking-[0.26em] text-[#f4e9d6]/80 uppercase leading-relaxed">
                <span>Culture</span>
                <span>People</span>
                <span>Places</span>
                <span className="text-[#e6bd72]">A Deeper You</span>
              </div>
            </div>
          </div>
        </div>

        {/* Lower Section: 4 Destination Spotlight Cards + Callout */}
        <div className="mt-14">
          <div className="grid gap-5 lg:grid-cols-[1fr_250px] lg:items-end">
            {/* 4 Spotlight Cards matching Reference Image 2 */}
            <div className="hero-reveal grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              {HERO_SPOTLIGHTS.map((item) => (
                <button
                  key={item.city}
                  type="button"
                  onClick={() => navigate(`/planner?q=${encodeURIComponent(item.prompt)}`)}
                  className="group relative aspect-[4/4.3] overflow-hidden rounded-2xl border border-white/15 bg-[#0d222d] text-left shadow-lift transition-transform duration-300 hover:-translate-y-1.5 cursor-pointer"
                >
                  <img
                    src={item.image}
                    alt={item.city}
                    loading="eager"
                    className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, transparent 35%, rgba(8,18,24,0.88) 100%)',
                    }}
                  />
                  <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4">
                    <p className="font-serif text-xl sm:text-2xl font-medium text-[#fcfaf6] leading-tight">
                      {item.city}
                    </p>
                    <p className="mt-0.5 text-[9px] font-medium tracking-[0.2em] text-[#e6bd72] uppercase">
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              ))}
            </div>

            {/* Right-hand Editorial Callout from Reference Image 2 */}
            <div className="hero-reveal flex flex-row items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0b1e27]/65 p-4 backdrop-blur-md lg:flex-col lg:items-start lg:bg-transparent lg:border-0 lg:p-0 lg:backdrop-blur-none lg:pb-2">
              <p className="text-[11px] font-medium tracking-[0.22em] text-[#f4e9d6]/90 uppercase leading-relaxed">
                A Journey<br className="hidden lg:inline" /> Through A<br className="hidden lg:inline" /> Billion Stories
              </p>
              <button
                type="button"
                onClick={() => navigate('/planner')}
                className="btn-gold inline-flex items-center gap-2 rounded-full px-6 py-3 text-xs font-semibold tracking-wide whitespace-nowrap cursor-pointer"
              >
                <span>Plan Your Trip</span>
                <ArrowRight className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
