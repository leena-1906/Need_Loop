import React from 'react';
import { Link } from 'react-router-dom';
import { Compass, Home, Search, Truck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const NotFoundPage: React.FC = () => {
  const { user } = useAuth();
  const isDeliveryPartner = user?.role === 'delivery_partner';

  return (
    <div className="min-h-[75vh] flex items-center justify-center p-4 sm:p-8 animate-fadeIn">
      <div className="max-w-lg w-full bg-th-surface border border-th-border rounded-3xl p-8 sm:p-10 text-center space-y-6 shadow-card">
        <div className="w-16 h-16 rounded-3xl bg-th-accent-soft border border-th-accent-border text-th-accent-text flex items-center justify-center mx-auto">
          <Compass size={30} />
        </div>

        <div className="space-y-2">
          <span className="inline-block px-3 py-1 rounded-full bg-th-elevated border border-th-border font-mono text-[11px] font-bold text-th-accent-text tracking-widest uppercase">
            404 · Page Not Found
          </span>
          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-th-text">
            This loop doesn&apos;t exist
          </h1>
          <p className="text-xs sm:text-sm text-th-text-secondary leading-relaxed">
            The URL you entered may have moved, expired, or never existed on NeedLoop.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          {isDeliveryPartner ? (
            <Link
              to="/delivery"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm"
            >
              <Truck size={15} />
              <span>Go to Delivery Dashboard</span>
            </Link>
          ) : (
            <>
              <Link
                to="/explore"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm"
              >
                <Search size={15} />
                <span>Explore Listings</span>
              </Link>
              <Link
                to="/"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-th-elevated hover:bg-th-subtle border border-th-border text-th-text-secondary hover:text-th-text font-semibold text-xs transition-all"
              >
                <Home size={15} />
                <span>Return Home</span>
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
