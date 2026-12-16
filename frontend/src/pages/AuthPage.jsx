import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { Loader2, ArrowRight, Compass, ShieldCheck, Sparkles } from 'lucide-react'
import { Logo } from '@/components/logo'
import { MotionPage } from '@/components/ui/motion-primitives'
import { useAuth } from '@/context/AuthContext'

export default function AuthPage() {
  const [isRegister, setIsRegister] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const { login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const fromPath = location.state?.from
    ? `${location.state.from.pathname || '/planner'}${location.state.from.search || ''}`
    : '/planner'

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setErrorMsg('')

    try {
      if (isRegister) {
        await register(name, email, password)
      } else {
        await login(email, password)
      }
      navigate(fromPath, { replace: true })
    } catch (err) {
      console.error('Auth error:', err)
      setErrorMsg(
        err.response?.data?.message ||
          err.response?.data?.error ||
          err.message ||
          'Authentication failed. Please check your credentials.'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f2ea] lg:grid lg:grid-cols-[1.05fr_1fr]">
      {/* Left Atmospheric Editorial Panel */}
      <div className="relative hidden overflow-hidden bg-[#0b1e27] lg:flex lg:flex-col lg:justify-between lg:p-12">
        <img
          src="/images/hero-palace-sunset.jpg"
          alt="Golden hour sandstone palace arches"
          className="absolute inset-0 h-full w-full object-cover opacity-75"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,30,39,0.72) 0%, rgba(11,30,39,0.28) 45%, rgba(8,18,24,0.92) 100%)',
          }}
        />

        <div className="relative z-10">
          <Logo tone="light" />
        </div>

        <div className="relative z-10 max-w-md space-y-5 text-[#fcfaf6]">
          <p className="text-[11px] font-medium tracking-[0.26em] text-[#e6bd72] uppercase">
            Timeless Places. Meaningful Journeys.
          </p>
          <h2 className="font-serif text-5xl font-normal leading-[1.02]">
            Craft your India journey in one conversation.
          </h2>
          <p className="text-sm leading-relaxed text-[#cfd9de]">
            Sign in to synchronize live flights, IRCTC express trains, fresh stays, and Neo4j-optimized
            zero-backtracking day loops across every device.
          </p>

          <div className="flex flex-wrap gap-4 pt-2 text-xs text-[#f4e9d6]/90">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="size-3.5 text-[#e6bd72]" /> LangGraph Concierge
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Compass className="size-3.5 text-[#e6bd72]" /> OSRM TSP Routing
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-[#e6bd72]" /> Razorpay Secured
            </span>
          </div>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex flex-col items-center justify-center px-4 py-12 sm:px-8">
        <MotionPage className="w-full max-w-md rounded-3xl border border-[#e4d8c4] bg-[#fcfaf6] p-8 shadow-lift">
          <div className="flex flex-col items-center text-center">
            <div className="lg:hidden mb-4">
              <Logo tone="dark" />
            </div>
            <p className="text-[10px] font-semibold tracking-[0.24em] text-[#8b6324] uppercase">
              {isRegister ? 'Member Enrollment' : 'Welcome Back'}
            </p>
            <h1 className="mt-2 font-serif text-3xl font-medium text-[#1b1917] sm:text-4xl">
              {isRegister ? 'Begin your journey' : 'Sign in to Yatra AI'}
            </h1>
            <p className="mt-2 text-xs text-[#686056]">
              {isRegister
                ? 'Create an account to save curated trips and Razorpay vouchers'
                : 'Access your saved itineraries, stays, and trip sessions'}
            </p>
          </div>

          {errorMsg && (
            <div className="mt-5 rounded-xl border border-[#b83a2d]/30 bg-[#b83a2d]/5 p-3 text-center text-xs text-[#b83a2d]">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            {isRegister && (
              <div>
                <label className="block text-[11px] font-semibold tracking-wider text-[#686056] uppercase mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ananya Sharma"
                  className="h-11 w-full rounded-xl border border-[#dfd2bc] bg-white px-3.5 text-sm text-[#1b1917] outline-none focus:border-[#c89b52] focus:ring-2 focus:ring-[#c89b52]/20 transition-all"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold tracking-wider text-[#686056] uppercase mb-1.5">
                Email address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ananya@example.com"
                className="h-11 w-full rounded-xl border border-[#dfd2bc] bg-white px-3.5 text-sm text-[#1b1917] outline-none focus:border-[#c89b52] focus:ring-2 focus:ring-[#c89b52]/20 transition-all"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold tracking-wider text-[#686056] uppercase mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-11 w-full rounded-xl border border-[#dfd2bc] bg-white px-3.5 text-sm text-[#1b1917] outline-none focus:border-[#c89b52] focus:ring-2 focus:ring-[#c89b52]/20 transition-all"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-gold mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full text-xs font-semibold tracking-wide disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>{isRegister ? 'Creating Account…' : 'Signing In…'}</span>
                </>
              ) : (
                <>
                  <span>{isRegister ? 'Create Account' : 'Sign In'}</span>
                  <ArrowRight className="size-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 border-t border-[#e4d8c4] pt-5 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                setIsRegister(!isRegister)
                setErrorMsg('')
              }}
              className="font-medium text-[#8b6324] hover:underline cursor-pointer"
            >
              {isRegister ? 'Already have an account? Sign in' : "New traveler? Create an account"}
            </button>

            <Link to="/" className="text-[#686056] hover:text-[#1b1917]">
              Back home
            </Link>
          </div>
        </MotionPage>
      </div>
    </div>
  )
}
