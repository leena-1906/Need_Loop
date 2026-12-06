import React, { useState, useEffect } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import {
  Home,
  Search,
  PlusCircle,
  ShoppingBag,
  MessageSquare,
  User,
  LogIn,
  Truck,
  Menu,
  X,
  Bell,
  Users,
  BarChart3,
  Settings,
  LogOut,
  Palette
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { ThemeQuickMenu } from '../common/ThemeQuickMenu';

const RENTAL_ALIAS_PREFIXES = ['/orders', '/my-rentals', '/dashboard/borrowing', '/provider', '/dashboard/lending'];

export const MobileNav: React.FC = () => {
  const { user, logout } = useAuth();
  const { unreadNotificationCount } = useSocket();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [deliveryAppearanceOpen, setDeliveryAppearanceOpen] = useState(false);

  const isDeliveryPartner = user?.role === 'delivery_partner';
  const isRentalsAliasActive = RENTAL_ALIAS_PREFIXES.some((prefix) =>
    location.pathname === prefix || location.pathname.startsWith(`${prefix}/`)
  );

  useEffect(() => {
    setDrawerOpen(false);
    setDeliveryAppearanceOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!drawerOpen && !deliveryAppearanceOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setDeliveryAppearanceOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, deliveryAppearanceOpen]);

  const standardTabs = [
    { label: 'Home', path: '/', icon: Home },
    { label: 'Explore', path: '/explore', icon: Search },
    { label: 'List', path: '/lend', icon: PlusCircle },
    { label: 'Rentals', path: '/orders', icon: ShoppingBag },
  ];

  const guestTabs = [
    { label: 'Home', path: '/', icon: Home },
    { label: 'Explore', path: '/explore', icon: Search },
    { label: 'Log In', path: '/login', icon: LogIn },
  ];

  if (isDeliveryPartner) {
    return (
      <>
        <nav aria-label="Mobile Navigation" className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-th-surface/95 backdrop-blur-md border-t border-th-border px-4 py-2 flex items-center justify-around shadow-lg">
          <NavLink
            to="/delivery"
            className={({ isActive }) =>
              `flex flex-col items-center justify-center min-h-[44px] min-w-[64px] gap-0.5 px-3 py-1 rounded-xl text-xs transition-colors ${
                isActive ? 'text-th-accent-text font-semibold' : 'text-th-text-secondary hover:text-th-text'
              }`
            }
          >
            <Truck size={18} aria-hidden="true" />
            <span className="text-[11px]">Deliveries</span>
          </NavLink>
          <button
            type="button"
            onClick={() => setDeliveryAppearanceOpen(true)}
            aria-expanded={deliveryAppearanceOpen}
            aria-label="Open appearance settings"
            className="flex flex-col items-center justify-center min-h-[44px] min-w-[64px] gap-0.5 px-3 py-1 rounded-xl text-xs text-th-text-secondary hover:text-th-accent-text transition-colors cursor-pointer"
          >
            <Palette size={18} aria-hidden="true" />
            <span className="text-[11px]">Theme</span>
          </button>
          <button
            type="button"
            onClick={logout}
            aria-label="Log out of Delivery Partner account"
            className="flex flex-col items-center justify-center min-h-[44px] min-w-[64px] gap-0.5 px-3 py-1 rounded-xl text-xs text-th-text-secondary hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
          >
            <LogOut size={18} aria-hidden="true" />
            <span className="text-[11px]">Log Out</span>
          </button>
        </nav>

        {deliveryAppearanceOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Delivery Partner Appearance"
            className="lg:hidden fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-end"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDeliveryAppearanceOpen(false);
            }}
          >
            <div className="w-full bg-th-surface border-t border-th-border rounded-t-3xl p-5 space-y-4 animate-scaleUp shadow-2xl text-th-text">
              <div className="flex items-center justify-between pb-3 border-b border-th-border">
                <span className="font-heading font-bold text-base text-th-text">Appearance</span>
                <button
                  type="button"
                  onClick={() => setDeliveryAppearanceOpen(false)}
                  aria-label="Close appearance drawer"
                  className="p-2 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text-secondary cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <ThemeQuickMenu inline />
            </div>
          </div>
        )}
      </>
    );
  }

  const tabs = user ? standardTabs : guestTabs;
  const drawerLinks = user
    ? [
        { label: 'Messages', path: '/messages', icon: MessageSquare },
        { label: 'Notifications', path: '/notifications', icon: Bell, badge: unreadNotificationCount },
        { label: 'Profile', path: '/profile', icon: User },
        { label: 'Community', path: '/community', icon: Users },
        { label: 'Research Study', path: '/research', icon: BarChart3 },
        { label: 'Settings', path: '/settings', icon: Settings },
      ]
    : [
        { label: 'Create User Account', path: '/register', icon: User },
        { label: 'Delivery Partner Login', path: '/delivery/login', icon: Truck },
        { label: 'Community', path: '/community', icon: Users },
        { label: 'Research Study', path: '/research', icon: BarChart3 },
      ];

  return (
    <>
      <nav aria-label="Mobile Navigation" className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-th-surface/95 backdrop-blur-md border-t border-th-border px-2 py-1.5 flex items-center justify-around shadow-lg">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.path}
              to={tab.path}
              end={tab.path === '/'}
              className={({ isActive }) => {
                const active = isActive || (tab.path === '/orders' && isRentalsAliasActive);
                return `flex flex-col items-center justify-center min-h-[44px] min-w-[54px] gap-0.5 px-2.5 py-1 rounded-xl text-xs transition-colors ${
                  active ? 'text-th-accent-text font-semibold' : 'text-th-text-secondary hover:text-th-text'
                }`;
              }}
            >
              <Icon size={18} aria-hidden="true" />
              <span className="text-[10px]">{tab.label}</span>
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={drawerOpen}
          className="relative flex flex-col items-center justify-center min-h-[44px] min-w-[54px] gap-0.5 px-2.5 py-1 rounded-xl text-xs text-th-text-secondary hover:text-th-text transition-colors cursor-pointer"
        >
          <Menu size={18} aria-hidden="true" />
          <span className="text-[10px]">More</span>
          {user && unreadNotificationCount > 0 && (
            <span className="absolute top-1.5 right-2.5 w-2 h-2 rounded-full bg-rose-600" />
          )}
        </button>
      </nav>

      {/* Accessible Slide-Up Mobile Drawer */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="More navigation links"
          className="lg:hidden fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="w-full bg-th-surface border-t border-th-border rounded-t-3xl p-5 space-y-4 animate-scaleUp max-h-[85vh] overflow-y-auto shadow-2xl text-th-text">
            <div className="flex items-center justify-between pb-3 border-b border-th-border">
              <span className="font-heading font-bold text-base text-th-text">NeedLoop Navigation</span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text-secondary hover:text-th-text cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <ThemeQuickMenu inline />

            <div className="grid grid-cols-1 gap-2">
              {drawerLinks.map((item) => {
                const Icon = item.icon;
                const badgeCount = 'badge' in item ? Number(item.badge || 0) : 0;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className="flex items-center justify-between p-3.5 rounded-2xl bg-th-elevated/60 hover:bg-th-accent-soft border border-th-border text-xs font-semibold text-th-text hover:text-th-accent-text transition-colors"
                  >
                    <span className="flex items-center gap-3">
                      <Icon size={16} className="text-th-accent-text" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {badgeCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                        {badgeCount} unread
                      </span>
                    )}
                  </Link>
                );
              })}

              {user && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    logout();
                  }}
                  className="flex items-center gap-3 p-3.5 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-bold text-rose-600 dark:text-rose-400 transition-colors cursor-pointer"
                >
                  <LogOut size={16} aria-hidden="true" />
                  <span>Log Out</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
