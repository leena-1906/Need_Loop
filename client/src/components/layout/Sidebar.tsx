import React from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import {
  Home,
  Search,
  PlusCircle,
  ShoppingBag,
  MessageSquare,
  User,
  LogOut,
  LogIn,
  Truck,
  Users,
  BarChart3,
  Settings,
  Bell
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';

const RENTAL_ALIAS_PREFIXES = ['/orders', '/my-rentals', '/dashboard/borrowing', '/provider', '/dashboard/lending'];

export const Sidebar: React.FC = () => {
  const { user, logout } = useAuth();
  const { unreadNotificationCount } = useSocket();
  const location = useLocation();
  const isDeliveryPartner = user?.role === 'delivery_partner';
  const isRentalsAliasActive = RENTAL_ALIAS_PREFIXES.some((prefix) =>
    location.pathname === prefix || location.pathname.startsWith(`${prefix}/`)
  );

  // Exactly Two Dashboards:
  // 1. User Dashboard
  // 2. Delivery Partner Dashboard
  const standardUserNav = [
    { label: 'Home', path: '/', icon: Home },
    { label: 'Find Items', path: '/explore', icon: Search },
    { label: 'List Your Item', path: '/lend', icon: PlusCircle },
    { label: 'My Rentals', path: '/orders', icon: ShoppingBag },
    { label: 'Messages', path: '/messages', icon: MessageSquare },
    { label: 'Notifications', path: '/notifications', icon: Bell, badge: unreadNotificationCount },
    { label: 'Profile', path: '/profile', icon: User },
  ];

  const deliveryNav = [
    { label: 'Delivery Dashboard', path: '/delivery', icon: Truck },
  ];

  const guestNav = [
    { label: 'Home', path: '/', icon: Home },
    { label: 'Find Items', path: '/explore', icon: Search },
    { label: 'User Log In', path: '/login', icon: LogIn },
    { label: 'User Sign Up', path: '/register', icon: User },
    { label: 'Delivery Partner Login', path: '/delivery/login', icon: Truck },
  ];

  const currentNav = !user
    ? guestNav
    : isDeliveryPartner
      ? deliveryNav
      : standardUserNav;

  const secondaryNav = isDeliveryPartner
    ? []
    : [
        { label: 'Community', path: '/community', icon: Users },
        { label: 'Research Study', path: '/research', icon: BarChart3 },
        ...(user ? [{ label: 'Settings', path: '/settings', icon: Settings }] : [])
      ];

  return (
    <aside aria-label="Primary Sidebar" className="hidden lg:flex flex-col w-64 h-screen sticky top-0 bg-th-surface border-r border-th-border p-5 justify-between select-none overflow-y-auto shadow-nav">
      <div>
        {/* Brand & Identity */}
        <Link to={isDeliveryPartner ? '/delivery' : '/'} className="flex items-center gap-3 group mb-6 rounded-xl">
          <div className="relative w-10 h-10 rounded-2xl bg-gradient-to-br from-th-accent to-th-accent-secondary text-white flex items-center justify-center shadow-sm group-hover:shadow-md transition-all">
            <svg aria-hidden="true" className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 12c-2-2.5-4-4-6.5-4a4.5 4.5 0 0 0 0 9c2.5 0 4.5-1.5 6.5-4Z"/>
              <path d="M12 12c2 2.5 4 4 6.5 4a4.5 4.5 0 0 0 0-9c-2.5 0-4.5 1.5-6.5 4Z"/>
            </svg>
          </div>
          <div>
            <h1 className="font-heading font-extrabold text-xl tracking-tight text-th-text group-hover:text-th-accent-text transition-colors">
              NeedLoop
            </h1>
            <p className="text-[10px] uppercase font-mono tracking-wider text-th-accent-text font-semibold">
              Hyperlocal Rentals
            </p>
          </div>
        </Link>

        {/* Tagline Card */}
        <div className="mb-6 p-3 rounded-xl bg-th-accent-soft border border-th-accent-border text-xs leading-relaxed">
          <p className="text-th-accent-text font-medium">“Rent what you need. Share what you own.”</p>
        </div>

        {/* Navigation Links */}
        <div className="space-y-5">
          <div>
            <h2 className="text-[10px] font-mono tracking-widest font-semibold text-th-text-muted px-3 mb-2 uppercase">
              Menu
            </h2>
            <nav aria-label="Main Navigation" className="space-y-1">
              {currentNav.map((item) => {
                const Icon = item.icon;
                const badgeCount = 'badge' in item ? Number(item.badge || 0) : 0;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/'}
                    className={({ isActive }) => {
                      const active = isActive || (item.path === '/orders' && isRentalsAliasActive);
                      return `flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all ${
                        active
                          ? 'bg-th-accent text-white shadow-sm font-semibold'
                          : 'text-th-text-secondary hover:text-th-text hover:bg-th-elevated'
                      }`;
                    }}
                  >
                    <span className="flex items-center gap-3">
                      <Icon size={16} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {badgeCount > 0 && (
                      <span className="px-1.5 py-0.5 min-w-[1.25rem] text-center rounded-full bg-rose-600 text-white text-[10px] font-bold">
                        {badgeCount > 99 ? '99+' : badgeCount}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>
          </div>

          {secondaryNav.length > 0 && (
            <div>
              <h2 className="text-[10px] font-mono tracking-widest font-semibold text-th-text-muted px-3 mb-2 uppercase">
                More
              </h2>
              <nav aria-label="Secondary Navigation" className="space-y-1">
                {secondaryNav.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium transition-all ${
                          isActive
                            ? 'bg-th-accent text-white shadow-sm font-semibold'
                            : 'text-th-text-secondary hover:text-th-text hover:bg-th-elevated'
                        }`
                      }
                    >
                      <Icon size={15} aria-hidden="true" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </nav>
            </div>
          )}
        </div>
      </div>

      {/* User Info / Log Out Footer */}
      <div className="pt-4 border-t border-th-border mt-4">
        {user ? (
          <div className="flex items-center justify-between bg-th-elevated/70 p-2.5 rounded-xl border border-th-border">
            <Link to={isDeliveryPartner ? '/delivery' : '/profile'} className="flex items-center gap-2.5 overflow-hidden min-w-0">
              <img
                src={user.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80'}
                alt={user.name || 'User'}
                className="w-8 h-8 rounded-full object-cover border border-th-accent-border shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-th-text truncate">{user.name || 'User'}</p>
                <p className="text-[10px] text-th-text-muted truncate font-mono">{user.email || 'Member'}</p>
              </div>
            </Link>
            <button
              type="button"
              onClick={logout}
              aria-label="Log out"
              className="p-2 rounded-lg text-th-text-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
              title="Log Out"
            >
              <LogOut size={15} />
            </button>
          </div>
        ) : (
          <Link
            to="/login"
            className="flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl bg-th-elevated hover:bg-th-subtle border border-th-border text-xs font-semibold text-th-text-secondary hover:text-th-text transition-all"
          >
            <LogIn size={15} />
            <span>Sign In</span>
          </Link>
        )}
      </div>
    </aside>
  );
};
