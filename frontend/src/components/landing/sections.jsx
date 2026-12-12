import React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Compass, ShieldCheck, Sparkles, Train, Plane, Hotel, Map, Star } from 'lucide-react'
import { Logo } from '../logo'
import { destinations, inr } from '../../lib/data'
import { useAuth } from '../../context/AuthContext'

export function SiteHeader() {
  const { user } = useAuth()
  return (
    <header className="sticky top-0 z-50 border-b border-border/40 bg-background/80 px-4 backdrop-blur-md md:px-8">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between">
        <Logo />
        <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
          <Link to="/explore" className="text-muted-foreground transition-colors hover:text-foreground">
            Destinations
          </Link>
          <Link to="/planner" className="text-muted-foreground transition-colors hover:text-foreground">
            AI Planner
          </Link>
          <Link to="/itinerary" className="text-muted-foreground transition-colors hover:text-foreground">
            Itineraries
          </Link>
        </nav>
        <div className="flex items-center gap-3">
          {user ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground hidden sm:inline">
                {user.name}
              </span>
              <Link
                to="/planner"
                className="flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-transform hover:scale-105"
              >
                <Sparkles className="size-4" />
                <span>Launch Planner</span>
              </Link>
            </div>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-full px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Sign In
              </Link>
              <Link
                to="/planner"
                className="flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-transform hover:scale-105"
              >
                <Sparkles className="size-4" />
                <span>Launch Planner</span>
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

export function ChatShowcase() {
  const navigate = useNavigate()
  return (
    <section className="px-4 py-20 md:py-28">
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-12 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">
              Conversational Travel Intelligence
            </p>
            <h2 className="mt-3 font-serif text-4xl leading-tight md:text-5xl">
              Not a chatbot that makes up prices. Real APIs. Real bookings.
            </h2>
            <p className="mt-4 text-base text-muted-foreground leading-relaxed">
              Tell Yatra AI where you want to go. Our LangGraph engine queries live Amadeus flights, IRCTC train classes, verified hotels, and uses Neo4j graph algorithms to build a zero-backtracking day-by-day plan.
            </p>
            <div className="mt-8 grid grid-cols-2 gap-4">
              <div className="rounded-2xl border bg-card p-4">
                <Plane className="size-5 text-primary" />
                <h4 className="mt-2 text-sm font-semibold">Live Flights & Trains</h4>
                <p className="mt-1 text-xs text-muted-foreground">Concurrent search with verified fares</p>
              </div>
              <div className="rounded-2xl border bg-card p-4">
                <Map className="size-5 text-primary" />
                <h4 className="mt-2 text-sm font-semibold">Zero-Backtracking</h4>
                <p className="mt-1 text-xs text-muted-foreground">OSRM TSP road optimization</p>
              </div>
            </div>
            <button
              onClick={() => navigate('/planner')}
              className="mt-8 flex items-center gap-2 text-sm font-semibold text-primary hover:underline cursor-pointer"
            >
              <span>Try the AI Travel Planner</span>
              <ArrowRight className="size-4" />
            </button>
          </div>

          <div className="relative rounded-3xl border bg-card p-6 shadow-soft">
            <div className="flex items-center gap-3 border-b pb-4">
              <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Sparkles className="size-4" />
              </span>
              <div>
                <p className="text-sm font-semibold">Yatra Travel Agent</p>
                <p className="text-xs text-muted-foreground">Powered by LangGraph & Live APIs</p>
              </div>
            </div>
            <div className="mt-4 space-y-3">
              <div className="max-w-[85%] rounded-2xl bg-secondary p-3.5 text-xs text-foreground">
                Plan a 3-day trip from Delhi to Jaipur with heritage stays and forts.
              </div>
              <div className="max-w-[90%] rounded-2xl bg-primary/10 border border-primary/20 p-3.5 text-xs text-foreground ml-auto">
                <p className="font-semibold text-primary">Found 4 direct flights & 8 IRCTC express trains!</p>
                <p className="mt-1 text-muted-foreground">
                  Checked weather in Jaipur (Sunny 19°C). Neo4j attraction graph initialized with Amer Fort, Hawa Mahal, and City Palace.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export function PopularDestinations() {
  const navigate = useNavigate()
  return (
    <section className="bg-secondary/40 px-4 py-20 md:py-28">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">Trending Destinations</p>
            <h2 className="mt-2 font-serif text-4xl">Curated travel journeys</h2>
          </div>
          <Link to="/explore" className="flex items-center gap-2 text-sm font-medium text-primary hover:underline">
            <span>View all destinations</span>
            <ArrowRight className="size-4" />
          </Link>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {destinations.slice(0, 6).map((d) => (
            <div
              key={d.id}
              onClick={() => navigate(`/planner?q=${encodeURIComponent(`Plan a trip to ${d.name}`)}`)}
              className="group cursor-pointer overflow-hidden rounded-3xl border bg-card transition-all duration-300 hover:-translate-y-1 hover:shadow-soft"
            >
              <div className="relative h-56 overflow-hidden">
                <img
                  src={d.image}
                  alt={d.name}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-background/80 px-2.5 py-1 text-xs font-medium backdrop-blur-md">
                  <Star className="size-3 fill-amber-400 text-amber-400" />
                  <span>{d.rating}</span>
                </div>
              </div>
              <div className="p-5">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif text-xl font-medium">{d.name}</h3>
                  <span className="text-xs font-semibold text-primary">{inr(d.priceFrom)}</span>
                </div>
                <p className="mt-2 text-xs text-muted-foreground line-clamp-2">{d.blurb}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function HowItWorks() {
  const steps = [
    {
      num: '01',
      title: 'Real-time Transport Fan-Out',
      desc: 'Flights and IRCTC trains searched concurrently with live class pricing.',
    },
    {
      num: '02',
      title: 'Neo4j Road Optimization',
      desc: 'Attractions ordered with real OSRM road routes to prevent backtracking.',
    },
    {
      num: '03',
      title: 'Direct Razorpay Checkout',
      desc: 'Itemized invoice checkout with cryptographic HMAC-SHA256 verification.',
    },
  ]

  return (
    <section className="px-4 py-20 md:py-28">
      <div className="mx-auto max-w-6xl">
        <div className="text-center">
          <p className="text-xs font-semibold tracking-wider text-primary uppercase">Architecture</p>
          <h2 className="mt-2 font-serif text-4xl">Engineered for real travel</h2>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {steps.map((s) => (
            <div key={s.num} className="rounded-3xl border bg-card p-7 shadow-soft">
              <span className="font-serif text-3xl text-primary">{s.num}</span>
              <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{s.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function CtaFooter() {
  return (
    <footer className="border-t bg-background px-4 py-12 md:px-8">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 md:flex-row">
        <Logo />
        <p className="text-xs text-muted-foreground">
          © {new Date().getFullYear()} Yatra AI. Built with Node.js, Express, Neo4j & Razorpay.
        </p>
        <div className="flex gap-4 text-xs text-muted-foreground">
          <Link to="/planner" className="hover:text-foreground">Planner</Link>
          <Link to="/explore" className="hover:text-foreground">Explore</Link>
          <Link to="/settings" className="hover:text-foreground">Settings</Link>
        </div>
      </div>
    </footer>
  )
}
