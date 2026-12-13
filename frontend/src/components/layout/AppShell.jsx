import { Link, useLocation } from "react-router-dom";
import {
  Luggage,
  Compass,
  CalendarDays,
  Ticket,
  Settings,
  Plus,
  PanelLeftClose,
  PanelLeftOpen,
  User,
  LogOut
} from "lucide-react";
import { useState } from "react";
import { useAuthStore } from "../../store/authStore";

const NAV_ITEMS = [
  { href: "/planner", label: "New Trip", icon: Plus, isAction: true },
  { href: "/trips", label: "My Trips", icon: Luggage },
  { href: "/explore", label: "Explore Destinations", icon: Compass },
  { href: "/itinerary", label: "Itinerary", icon: CalendarDays },
  { href: "/bookings", label: "Bookings", icon: Ticket },
  { href: "/settings", label: "Settings", icon: Settings },
];

const RECENT_TRIPS = [
  { id: "1", title: "Royal Jaipur Heritage Weekend" },
  { id: "2", title: "Kerala Backwaters & Houseboat Retreat" },
  { id: "3", title: "Goa Beach & Coastal Getaway" },
];

export default function AppShell({ children }) {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  return (
    <div className="flex min-h-screen bg-[#faf7f1] text-[#18181b]">
      {/* Sidebar */}
      <aside
        className={`sticky top-0 h-screen shrink-0 border-r border-[#e8e2d5] bg-[#f5f0e6] transition-all duration-300 flex flex-col z-20 ${
          collapsed ? "w-16" : "w-64"
        }`}
      >
        {/* Sidebar Header */}
        <div className="flex h-16 items-center justify-between px-4 border-b border-[#e8e2d5]/60">
          <Link to="/" className="flex items-center gap-2.5 overflow-hidden">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#18181b] text-[#faf7f1]">
              <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 17c4-1 6-4 9-10 3 6 5 9 9 10" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none" />
              </svg>
            </span>
            {!collapsed && (
              <span className="text-base font-semibold tracking-tight whitespace-nowrap">
                Yatra<span className="text-emerald-700"> AI</span>
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="text-[#71717a] hover:text-[#18181b] p-1.5 rounded-lg hover:bg-[#eae3d4] transition-colors"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        </div>

        {/* Navigation list */}
        <div className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon, isAction }) => {
            const active = location.pathname === href;

            if (isAction) {
              return (
                <Link
                  key={href}
                  to={href}
                  title={collapsed ? label : undefined}
                  className={`flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-all mb-3 shadow-sm ${
                    collapsed ? "justify-center px-0" : ""
                  } bg-[#18181b] text-[#faf7f1] hover:bg-[#27272a]`}
                >
                  <Icon className="size-4 shrink-0" />
                  {!collapsed && <span className="truncate">{label}</span>}
                </Link>
              );
            }

            return (
              <Link
                key={href}
                to={href}
                title={collapsed ? label : undefined}
                className={`flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors ${
                  collapsed ? "justify-center px-0" : ""
                } ${
                  active
                    ? "bg-[#eae3d4] font-medium text-[#18181b]"
                    : "text-[#71717a] hover:bg-[#eae3d4]/70 hover:text-[#18181b]"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                {!collapsed && <span className="truncate">{label}</span>}
              </Link>
            );
          })}

          {/* Recent Trips Section */}
          {!collapsed && (
            <div className="mt-6 px-3">
              <p className="text-[11px] font-semibold tracking-wider text-[#71717a] uppercase">
                Recent trips
              </p>
              <ul className="mt-2 flex flex-col gap-1">
                {RECENT_TRIPS.map((trip) => (
                  <li key={trip.id}>
                    <Link
                      to="/itinerary"
                      className="block truncate rounded-lg px-2.5 py-1.5 text-xs text-[#71717a] transition-colors hover:bg-[#eae3d4] hover:text-[#18181b]"
                    >
                      {trip.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* User profile / bottom item (No Wallet System!) */}
        <div className="p-3 border-t border-[#e8e2d5]">
          <div
            className={`flex items-center gap-3 rounded-xl bg-[#ffffff]/60 p-2.5 border border-[#e8e2d5] ${
              collapsed ? "justify-center p-2" : ""
            }`}
          >
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#18181b] text-[#faf7f1]">
              <User className="size-4" />
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#18181b] truncate">{user?.name || "Traveler"}</p>
                <p className="text-[11px] text-[#71717a] truncate">{user?.email || "Signed in"}</p>
              </div>
            )}
            {!collapsed && (
              <button
                onClick={logout}
                title="Log out"
                className="text-[#71717a] hover:text-[#18181b] p-1 rounded transition-colors"
              >
                <LogOut className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {children}
      </div>
    </div>
  );
}
