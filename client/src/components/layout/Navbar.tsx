import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  Bell,
  Plus,
  ShoppingBag,
  LogIn,
  X
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ActiveLocation, useLocationContext } from '../../context/LocationContext';
import { useSocket } from '../../context/SocketContext';
import { LocationPicker } from '../common/LocationPicker';
import { ThemeQuickMenu } from '../common/ThemeQuickMenu';

export const Navbar: React.FC = () => {
  const { user } = useAuth();
  const { selectedLocation, radiusKm } = useLocationContext();
  const { unreadNotificationCount } = useSocket();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const buildExploreParams = (loc: ActiveLocation | null, queryText: string) => {
    const params = new URLSearchParams();
    if (queryText.trim()) params.append('search', queryText.trim());
    if (loc) {
      params.append('location', loc.label);
      if (loc.lat !== null && loc.lng !== null && loc.inCoverage) {
        params.append('lat', String(loc.lat));
        params.append('lng', String(loc.lng));
        params.append('radiusKm', String(radiusKm));
      }
    }
    return params.toString();
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const qs = buildExploreParams(selectedLocation, searchQuery);
    navigate(qs ? `/explore?${qs}` : '/explore');
  };

  const handleLocationChange = (loc: ActiveLocation | null) => {
    const qs = buildExploreParams(loc, searchQuery);
    navigate(qs ? `/explore?${qs}` : '/explore');
  };

  const isStandardUser = !user || ['customer', 'provider', 'user'].includes(user.role || 'customer');
  const isDeliveryPartner = user?.role === 'delivery_partner';

  return (
    <header className="sticky top-0 z-40 w-full bg-th-surface/95 backdrop-blur-md border-b border-th-border shadow-nav px-3 sm:px-6 py-2.5 text-th-text">
      <div className="flex items-center justify-between gap-2 sm:gap-3">
        {/* Left: Brand Logo & Location Picker */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <Link to={isDeliveryPartner ? '/delivery' : '/'} className="flex items-center gap-2 group shrink-0 lg:hidden">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-th-accent to-th-accent-secondary text-white flex items-center justify-center shadow-sm">
              <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 12c-2-2.5-4-4-6.5-4a4.5 4.5 0 0 0 0 9c2.5 0 4.5-1.5 6.5-4Z"/>
                <path d="M12 12c2 2.5 4 4 6.5 4a4.5 4.5 0 0 0 0-9c-2.5 0-4.5 1.5-6.5 4Z"/>
              </svg>
            </div>
            <span className="font-heading font-extrabold text-base text-th-text group-hover:text-th-accent-text transition-colors hidden sm:inline">
              NeedLoop
            </span>
          </Link>

          {!isDeliveryPartner && <LocationPicker compact onLocationChange={handleLocationChange} />}
        </div>

        {/* Middle: Prominent Search Bar */}
        {!isDeliveryPartner && (
          <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md hidden md:block">
            <Search size={16} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-th-text-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search rental items"
              placeholder="What do you need?"
              className="w-full pl-10 pr-4 py-2 bg-th-elevated/80 border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent focus:bg-th-surface focus:ring-2 focus:ring-th-accent/15 transition-all"
            />
          </form>
        )}

        {/* Right: Simple Navigation, Theme Switcher & Auth CTAs */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {!isDeliveryPartner && (
            <button
              type="button"
              onClick={() => setMobileSearchOpen(prev => !prev)}
              aria-label={mobileSearchOpen ? 'Close search bar' : 'Open search bar'}
              className="md:hidden p-2 rounded-xl bg-th-elevated border border-th-border hover:border-th-accent text-th-text-secondary transition-all cursor-pointer"
            >
              {mobileSearchOpen ? <X size={16} /> : <Search size={16} />}
            </button>
          )}

          {!isDeliveryPartner && (
            <Link
              to="/explore"
              className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-xl bg-th-surface border border-th-border hover:border-th-accent-border hover:bg-th-accent-soft text-th-text-secondary hover:text-th-accent-text text-xs font-medium transition-all"
            >
              Find Items
            </Link>
          )}

          {isStandardUser && (
            <Link
              to="/lend"
              className="inline-flex items-center gap-1 px-3 sm:px-3.5 py-1.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-bold text-xs transition-all shadow-sm font-heading"
            >
              <Plus size={14} />
              <span className="hidden xs:inline sm:inline">List Item</span>
            </Link>
          )}

          {/* Theme Switcher accessible to Guests, Users, and Delivery Partners */}
          <ThemeQuickMenu align="right" />

          {user ? (
            <>
              {isStandardUser && (
                <Link
                  to="/orders"
                  className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-th-surface border border-th-border hover:border-th-accent-border hover:bg-th-accent-soft text-th-text-secondary hover:text-th-accent-text font-semibold text-xs transition-all"
                >
                  <ShoppingBag size={13} />
                  <span>My Rentals</span>
                </Link>
              )}

              {isDeliveryPartner ? (
                <Link
                  to="/delivery"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm"
                >
                  <span>Assigned Deliveries</span>
                </Link>
              ) : (
                <>
                  <Link
                    to="/notifications"
                    aria-label={
                      unreadNotificationCount > 0
                        ? `Notifications (${unreadNotificationCount} unread)`
                        : 'Notifications'
                    }
                    className="relative p-2 rounded-xl bg-th-elevated border border-th-border hover:border-th-accent-border hover:bg-th-accent-soft text-th-text-secondary transition-all"
                    title="Notifications"
                  >
                    <Bell size={16} aria-hidden="true" />
                    {unreadNotificationCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[1rem] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                        {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                      </span>
                    )}
                  </Link>

                  <Link
                    to="/profile"
                    aria-label="Open profile"
                    className="flex items-center gap-2 pl-0.5 shrink-0 rounded-full"
                    title="Profile"
                  >
                    <img
                      src={user.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80'}
                      alt={user.name || 'User'}
                      className="w-8 h-8 rounded-full object-cover border border-th-accent-border"
                    />
                  </Link>
                </>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/delivery/login"
                className="hidden xl:inline-block text-[11px] text-th-text-muted hover:text-th-accent-text font-medium transition-colors"
              >
                Delivery Partner Login
              </Link>

              <Link
                to="/login"
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-th-surface border border-th-border hover:border-th-accent text-th-text-secondary hover:text-th-accent-text font-semibold text-xs transition-all"
              >
                <LogIn size={13} />
                <span>Log In</span>
              </Link>

              <Link
                to="/register"
                className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-xl bg-th-accent-secondary hover:opacity-90 text-white font-semibold text-xs transition-all shadow-sm"
              >
                Sign Up
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Search Bar Drawer */}
      {!isDeliveryPartner && mobileSearchOpen && (
        <form
          onSubmit={(e) => {
            handleSearchSubmit(e);
            setMobileSearchOpen(false);
          }}
          className="md:hidden pt-2.5 flex items-center gap-2 animate-fadeIn"
        >
          <div className="relative flex-1">
            <Search size={15} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-th-text-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search rental items"
              placeholder="What do you need?"
              autoFocus
              className="w-full pl-9 pr-3 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent focus:bg-th-surface"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs cursor-pointer"
          >
            Go
          </button>
        </form>
      )}
    </header>
  );
};
