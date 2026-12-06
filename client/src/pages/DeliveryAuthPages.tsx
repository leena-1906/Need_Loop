import React, { useState } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import {
  Truck,
  Mail,
  Lock,
  User,
  Phone,
  MapPin,
  ArrowRight,
  AlertCircle,
  ArrowLeft
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MMR_LOCATIONS } from '../utils/locations';
import { sanitizeInternalRedirect } from '../components/routing/RouteGuards';
import { ThemeQuickMenu } from '../components/common/ThemeQuickMenu';

const DeliveryAuthTopBar: React.FC = () => (
  <div className="w-full max-w-md flex items-center justify-between mb-4">
    <Link
      to="/"
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-th-text-secondary hover:text-th-accent-text transition-colors"
    >
      <ArrowLeft size={14} />
      <span>Back to NeedLoop</span>
    </Link>
    <ThemeQuickMenu align="right" />
  </div>
);

export const DeliveryLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const redirectTarget = sanitizeInternalRedirect(
    searchParams.get('redirect') || (location.state as { from?: string } | null)?.from
  );
  const { deliveryLogin } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      await deliveryLogin(email, password);
      navigate(redirectTarget === '/delivery' ? redirectTarget : '/delivery', { replace: true });
    } catch (err: any) {
      setError(err.message || 'Invalid delivery partner credentials.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-th-canvas text-th-text">
      <DeliveryAuthTopBar />

      <div className="w-full max-w-md bg-th-surface border border-th-border rounded-3xl p-6 sm:p-8 space-y-6 shadow-card">
        <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-th-elevated border border-th-border text-xs">
          <Link
            to="/login"
            className="py-2 text-center rounded-xl text-th-text-secondary hover:text-th-text font-semibold transition-colors"
          >
            User
          </Link>
          <span className="py-2 text-center rounded-xl bg-th-accent text-white font-bold">
            Delivery Partner
          </span>
        </div>

        <div className="text-center space-y-1">
          <div className="w-12 h-12 rounded-2xl bg-th-accent-soft border border-th-accent-border text-th-accent-text flex items-center justify-center mx-auto mb-3">
            <Truck size={22} />
          </div>
          <h1 className="font-heading font-extrabold text-2xl text-th-text">
            Delivery Partner Login
          </h1>
          <p className="text-xs text-th-text-muted">
            Sign in to view confirmed delivery orders and manage your active delivery.
          </p>
        </div>

        {error && (
          <div className="p-3 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs rounded-xl flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-th-text-secondary mb-1">Partner Email</label>
            <div className="relative">
              <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-th-text-muted" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="partner@example.com"
                className="w-full pl-10 pr-3 py-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-th-text-secondary mb-1">Password</label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-th-text-muted" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full pl-10 pr-3 py-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <span>{isLoading ? 'Signing in...' : 'Sign In as Delivery Partner'}</span>
            <ArrowRight size={15} />
          </button>
        </form>

        <div className="text-center pt-2 border-t border-th-border">
          <p className="text-xs text-th-text-muted">
            New delivery partner?{' '}
            <Link to="/delivery/register" className="text-th-accent-text hover:underline font-semibold">
              Create Partner Account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export const DeliveryRegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { deliveryRegister } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [vehicleType, setVehicleType] = useState('Two-Wheeler');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [serviceArea, setServiceArea] = useState('Kalyan');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      await deliveryRegister({
        name,
        email,
        phone,
        password,
        vehicleType,
        vehicleNumber,
        serviceArea
      });
      navigate('/delivery', { replace: true });
    } catch (err: any) {
      setError(err.message || 'Failed to create delivery partner account.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 py-10 bg-th-canvas text-th-text">
      <DeliveryAuthTopBar />

      <div className="w-full max-w-md bg-th-surface border border-th-border rounded-3xl p-6 sm:p-8 space-y-6 shadow-card">
        <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-th-elevated border border-th-border text-xs">
          <Link
            to="/register"
            className="py-2 text-center rounded-xl text-th-text-secondary hover:text-th-text font-semibold transition-colors"
          >
            User
          </Link>
          <span className="py-2 text-center rounded-xl bg-th-accent text-white font-bold">
            Delivery Partner
          </span>
        </div>

        <div className="text-center space-y-1">
          <div className="w-12 h-12 rounded-2xl bg-th-accent-soft border border-th-accent-border text-th-accent-text flex items-center justify-center mx-auto mb-3">
            <Truck size={22} />
          </div>
          <h1 className="font-heading font-extrabold text-2xl text-th-text">
            Delivery Partner Sign Up
          </h1>
          <p className="text-xs text-th-text-muted">
            Create your delivery account and start accepting confirmed local deliveries right away.
          </p>
        </div>

        {error && (
          <div className="p-3 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs rounded-xl flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-th-text-secondary mb-1">Full Name *</label>
            <div className="relative">
              <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-th-text-muted" />
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="e.g., Rohan Patil"
                className="w-full pl-10 pr-3 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-th-text-secondary mb-1">Email *</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-th-text-muted" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full pl-9 pr-3 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-th-text-secondary mb-1">Phone *</label>
              <div className="relative">
                <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-th-text-muted" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  placeholder="+91 98..."
                  className="w-full pl-9 pr-3 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-th-text-secondary mb-1">Password *</label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-th-text-muted" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                className="w-full pl-10 pr-3 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-th-text-secondary mb-1">Vehicle Type</label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                className="w-full px-3 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent"
              >
                <option value="Two-Wheeler">Two-Wheeler / Scooter</option>
                <option value="Bicycle / EV">Bicycle / EV</option>
                <option value="Car / Van">Car / Mini Van</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-th-text-secondary mb-1">Vehicle Number</label>
              <input
                type="text"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                placeholder="e.g., MH-05-AB-1234"
                className="w-full px-3 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-th-text-secondary mb-1">Primary MMR Service Area</label>
            <div className="relative">
              <MapPin size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-th-text-muted" />
              <select
                value={serviceArea}
                onChange={(e) => setServiceArea(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent"
              >
                {MMR_LOCATIONS.map((loc) => (
                  <option key={loc.key} value={loc.label}>
                    {loc.label} ({loc.city})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 mt-2"
          >
            <span>{isLoading ? 'Creating Account...' : 'Create Delivery Partner Account'}</span>
            <ArrowRight size={15} />
          </button>
        </form>

        <div className="text-center pt-2 border-t border-th-border">
          <p className="text-xs text-th-text-muted">
            Already have a partner account?{' '}
            <Link to="/delivery/login" className="text-th-accent-text hover:underline font-semibold">
              Delivery Partner Login
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
