import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Compass, Menu, X, ArrowUpRight, LogOut, User } from "lucide-react";
import { useAuthStore } from "../../store/authStore";

export default function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  return (
    <header className="w-full bg-white/90 backdrop-blur-md sticky top-0 z-50 border-b border-slate-100 transition-all">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 md:px-10">
        {/* Left: Brand Logo */}
        <Link to="/" className="flex items-center gap-2.5 group" aria-label="Yatra AI home">
          <div className="size-9 rounded-full bg-slate-900 flex items-center justify-center text-white shadow-sm transition-transform group-hover:scale-105">
            <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="12" cy="12" r="3" fill="currentColor" />
              <path d="M12 2a10 10 0 1 0 10 10" strokeLinecap="round" />
            </svg>
          </div>
          <span className="text-xl font-bold tracking-tight text-slate-900">
            Yatra<span className="text-sky-500">.</span>ai
          </span>
        </Link>

        {/* Center: Desktop Nav Links */}
        <nav aria-label="Primary" className="hidden items-center gap-9 text-[13px] font-semibold uppercase tracking-wider text-slate-600 md:flex">
          <Link to="/" className="transition-colors hover:text-slate-900">
            Home
          </Link>
          <a href="#about" className="transition-colors hover:text-slate-900">
            About
          </a>
          <Link to="/explore" className="transition-colors hover:text-slate-900">
            Tour
          </Link>
          <Link to="/plan" className="transition-colors hover:text-slate-900">
            Package
          </Link>
          <a href="#contact" className="transition-colors hover:text-slate-900">
            Contact
          </a>
        </nav>

        {/* Right: Action Buttons */}
        <div className="hidden md:flex items-center gap-4">
          {user ? (
            <div className="flex items-center gap-3">
              <Link
                to="/trips"
                className="text-xs font-semibold uppercase tracking-wider text-slate-700 hover:text-sky-600 px-2 py-1 transition-colors"
              >
                My Trips
              </Link>
              <span className="text-xs font-medium text-slate-400">|</span>
              <span className="text-xs font-semibold text-slate-900">
                Hi, {user.name?.split(" ")[0]}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="text-slate-400 hover:text-rose-600 p-1 rounded-full transition-colors"
                title="Sign Out"
                aria-label="Sign Out"
              >
                <LogOut className="size-4" />
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              className="text-xs font-semibold uppercase tracking-wider text-slate-600 hover:text-slate-900 px-2 py-1 transition-colors"
            >
              Sign In
            </Link>
          )}

          <Link
            to="/plan"
            className="inline-flex h-11 items-center justify-center rounded-full bg-slate-950 px-6 text-sm font-semibold text-white transition-all hover:bg-slate-800 hover:shadow-md active:scale-95"
          >
            Book Trip
          </Link>
        </div>

        {/* Mobile menu hamburger */}
        <button
          type="button"
          className="flex p-2 text-slate-800 md:hidden rounded-lg hover:bg-slate-100 transition-colors"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label="Toggle menu"
        >
          {mobileMenuOpen ? <X className="size-6" /> : <Menu className="size-6" />}
        </button>
      </div>

      {/* Mobile Drawer Dropdown */}
      {mobileMenuOpen && (
        <div className="border-t border-slate-100 bg-white px-6 py-5 shadow-xl md:hidden">
          <div className="flex flex-col gap-4 text-sm font-semibold text-slate-700">
            <Link
              to="/"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-sky-600 transition-colors"
            >
              Home
            </Link>
            <a
              href="#about"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-sky-600 transition-colors"
            >
              About
            </a>
            <Link
              to="/explore"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-sky-600 transition-colors"
            >
              Tour / Destinations
            </Link>
            <Link
              to="/plan"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-sky-600 transition-colors"
            >
              Package / Bookings
            </Link>
            <a
              href="#contact"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 hover:text-sky-600 transition-colors"
            >
              Contact
            </a>
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              {user ? (
                <div className="flex items-center justify-between w-full">
                  <Link
                    to="/trips"
                    onClick={() => setMobileMenuOpen(false)}
                    className="text-xs font-semibold uppercase tracking-wider text-slate-700"
                  >
                    My Trips
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleLogout();
                    }}
                    className="text-xs font-semibold text-rose-600"
                  >
                    Sign Out
                  </button>
                </div>
              ) : (
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-xs font-semibold uppercase tracking-wider text-slate-600"
                >
                  Sign In
                </Link>
              )}
              <Link
                to="/plan"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-10 items-center justify-center rounded-full bg-slate-950 px-5 text-xs font-semibold text-white ml-auto"
              >
                Book Trip
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
