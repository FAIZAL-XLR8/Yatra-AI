import { Link } from "react-router-dom";
import { Compass, Mail, Phone, MapPin } from "lucide-react";

export default function Footer() {
  return (
    <footer id="contact" className="border-t border-slate-100 bg-white text-slate-600 pt-16 pb-12 px-6 md:px-12">
      <div className="mx-auto max-w-7xl">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-10 pb-12 border-b border-slate-100">
          {/* Col 1: Brand & Bio */}
          <div className="md:col-span-2 space-y-4">
            <Link to="/" className="flex items-center gap-2.5 group" aria-label="Yatra AI home">
              <div className="size-8 rounded-full bg-slate-900 flex items-center justify-center text-white shadow-sm transition-transform group-hover:scale-105">
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <circle cx="12" cy="12" r="3" fill="currentColor" />
                  <path d="M12 2a10 10 0 1 0 10 10" strokeLinecap="round" />
                </svg>
              </div>
              <span className="text-xl font-bold tracking-tight text-slate-900">
                Yatra<span className="text-sky-500">.</span>ai
              </span>
            </Link>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed max-w-sm">
              Your next-generation autonomous travel agency. Powered by live transport APIs,
              curated accommodations, and graph-optimized, zero-backtracking daily itineraries.
            </p>
            <div className="pt-2 flex items-center gap-4 text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <MapPin className="size-3.5 text-sky-600" />
                New Delhi, India
              </span>
              <span className="flex items-center gap-1.5">
                <Mail className="size-3.5 text-sky-600" />
                support@yatra.ai
              </span>
            </div>
          </div>

          {/* Col 2: Quick Links */}
          <div className="space-y-3">
            <p className="text-xs font-bold text-slate-900 uppercase tracking-wider">Navigation</p>
            <ul className="space-y-2 text-xs font-medium">
              <li><Link to="/" className="hover:text-sky-600 transition-colors">Home</Link></li>
              <li><a href="#about" className="hover:text-sky-600 transition-colors">About Us</a></li>
              <li><Link to="/explore" className="hover:text-sky-600 transition-colors">Destinations</Link></li>
              <li><Link to="/plan" className="hover:text-sky-600 transition-colors">Book a Trip</Link></li>
              <li><Link to="/planner" className="hover:text-sky-600 transition-colors">AI Concierge</Link></li>
            </ul>
          </div>

          {/* Col 3: Popular Destinations */}
          <div className="space-y-3">
            <p className="text-xs font-bold text-slate-900 uppercase tracking-wider">Top Destinations</p>
            <ul className="space-y-2 text-xs font-medium">
              <li><Link to="/plan?dest=Jaipur" className="hover:text-sky-600 transition-colors">Jaipur, Rajasthan</Link></li>
              <li><Link to="/plan?dest=Goa" className="hover:text-sky-600 transition-colors">Goa Beaches</Link></li>
              <li><Link to="/plan?dest=Varanasi" className="hover:text-sky-600 transition-colors">Varanasi Ghats</Link></li>
              <li><Link to="/plan?dest=Manali" className="hover:text-sky-600 transition-colors">Manali, Himachal</Link></li>
              <li><Link to="/plan?dest=Alleppey" className="hover:text-sky-600 transition-colors">Kerala Backwaters</Link></li>
            </ul>
          </div>

          {/* Col 4: Platform & Support */}
          <div className="space-y-3">
            <p className="text-xs font-bold text-slate-900 uppercase tracking-wider">Account & Safety</p>
            <ul className="space-y-2 text-xs font-medium">
              <li><Link to="/trips" className="hover:text-sky-600 transition-colors">My Trips</Link></li>
              <li><Link to="/login" className="hover:text-sky-600 transition-colors">Sign In</Link></li>
              <li><Link to="/register" className="hover:text-sky-600 transition-colors">Create Account</Link></li>
              <li><Link to="/settings" className="hover:text-sky-600 transition-colors">Travel Preferences</Link></li>
              <li><span className="text-slate-400">Razorpay Encrypted</span></li>
            </ul>
          </div>
        </div>

        {/* Bottom Strip */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <p>© {new Date().getFullYear()} Yatra AI Inc. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <span className="hover:text-slate-600 cursor-pointer">Privacy Policy</span>
            <span className="hover:text-slate-600 cursor-pointer">Terms of Service</span>
            <span className="hover:text-slate-600 cursor-pointer">Security</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
