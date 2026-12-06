import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import {
  Lock,
  Mail,
  User,
  ArrowRight,
  AlertCircle,
  ArrowLeft
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MMR_LOCATIONS } from '../utils/locations';
import { sanitizeInternalRedirect } from '../components/routing/RouteGuards';
import { ThemeQuickMenu } from '../components/common/ThemeQuickMenu';

const AuthTopBar: React.FC = () => (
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

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isDeliveryRole = searchParams.get('role') === 'delivery';
  const redirectTarget = sanitizeInternalRedirect(
    searchParams.get('redirect') || (location.state as { from?: string } | null)?.from
  );
  const { login } = useAuth();

  useEffect(() => {
    if (isDeliveryRole) {
      navigate('/delivery/login', { replace: true });
    }
  }, [isDeliveryRole, navigate]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      await login(email, password);
      const nextRoute = redirectTarget && !redirectTarget.startsWith('/delivery') ? redirectTarget : '/explore';
      navigate(nextRoute, { replace: true });
    } catch (err: any) {
      setError(err.message || 'Invalid credentials');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-th-canvas text-th-text">
      <AuthTopBar />

      <div className="w-full max-w-md bg-th-surface border border-th-border rounded-3xl p-6 sm:p-8 space-y-6 shadow-card">
        <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-th-elevated border border-th-border text-xs">
          <span className="py-2 text-center rounded-xl bg-th-accent text-white font-bold">
            User
          </span>
          <Link
            to="/delivery/login"
            className="py-2 text-center rounded-xl text-th-text-secondary hover:text-th-text font-semibold transition-colors"
          >
            Delivery Partner
          </Link>
        </div>

        <div className="text-center space-y-1">
          <div className="w-12 h-12 rounded-2xl bg-th-accent-soft border border-th-accent-border text-th-accent-text flex items-center justify-center mx-auto mb-3">
            <Lock size={22} />
          </div>
          <h1 className="font-heading font-extrabold text-2xl text-th-text">
            User Sign In
          </h1>
          <p className="text-xs text-th-text-muted">
            Rent items or list your own with one User account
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
            <label className="block text-xs font-semibold text-th-text-secondary mb-1">Email Address</label>
            <div className="relative">
              <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-th-text-muted" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full pl-10 pr-3 py-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-th-text-secondary">Password</label>
              <Link to="/forgot-password" className="text-[11px] text-th-accent-text hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-th-text-muted" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full pl-10 pr-3 py-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <span>{isLoading ? 'Signing in...' : 'Sign In'}</span>
            <ArrowRight size={15} />
          </button>
        </form>

        <div className="text-center pt-2 border-t border-th-border">
          <p className="text-xs text-th-text-muted">
            Don't have an account?{' '}
            <Link to="/register" className="text-th-accent-text hover:underline font-semibold">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const redirectTarget = sanitizeInternalRedirect(
    searchParams.get('redirect') || (location.state as { from?: string } | null)?.from
  );
  const { register } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [neighbourhood, setNeighbourhood] = useState('Kalyan');
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      await register({
        name,
        email,
        password,
        neighbourhood,
        address: address.trim()
      });
      const nextRoute = redirectTarget && !redirectTarget.startsWith('/delivery') ? redirectTarget : '/explore';
      navigate(nextRoute, { replace: true });
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 py-8 bg-th-canvas text-th-text">
      <AuthTopBar />

      <div className="w-full max-w-md bg-th-surface border border-th-border rounded-3xl p-6 sm:p-8 space-y-6 shadow-card">
        <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-th-elevated border border-th-border text-xs">
          <span className="py-2 text-center rounded-xl bg-th-accent text-white font-bold">
            User
          </span>
          <Link
            to="/delivery/register"
            className="py-2 text-center rounded-xl text-th-text-secondary hover:text-th-text font-semibold transition-colors"
          >
            Delivery Partner
          </Link>
        </div>

        <div className="text-center space-y-1">
          <div className="w-12 h-12 rounded-2xl bg-th-accent-soft border border-th-accent-border text-th-accent-text flex items-center justify-center mx-auto mb-3">
            <User size={22} />
          </div>
          <h1 className="font-heading font-extrabold text-2xl text-th-text">Create User Account</h1>
          <p className="text-xs text-th-text-muted">Rent what you need. Share what you own.</p>
        </div>

        {/* Customer and Provider - One Unified Account */}
        <div className="p-3.5 bg-th-accent-soft rounded-2xl border border-th-accent-border text-center space-y-1">
          <p className="font-heading text-xs font-bold text-th-accent-text">One Account for Everything</p>
          <p className="text-[11px] text-th-text-secondary">
            Rent items you need, and list your own items anytime using "List Your Item".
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
            <label className="block text-xs font-semibold text-th-text-secondary mb-1">Full Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Maya Patel"
              required
              className="w-full p-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-th-text-secondary mb-1">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. maya@example.com"
              required
              className="w-full p-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-th-text-secondary mb-1">Location</label>
            <select
              value={neighbourhood}
              onChange={(e) => setNeighbourhood(e.target.value)}
              className="w-full p-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent cursor-pointer"
            >
              {MMR_LOCATIONS.map((loc) => (
                <option key={loc.key} value={loc.label}>
                  {loc.label} {loc.type === 'locality' ? `(${loc.city})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-th-text-secondary mb-1">Address (Optional)</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House / street / landmark"
              className="w-full p-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-th-text-secondary mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full p-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm cursor-pointer disabled:opacity-50 mt-2"
          >
            {isLoading ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <div className="text-center">
          <p className="text-xs text-th-text-muted">
            Already have an account?{' '}
            <Link to="/login" className="text-th-accent-text hover:underline font-semibold">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCode('LOOP-7842');
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-th-canvas text-th-text">
      <AuthTopBar />

      <div className="w-full max-w-md bg-th-surface border border-th-border rounded-3xl p-8 space-y-6 shadow-card">
        <h1 className="font-heading font-extrabold text-2xl text-th-text text-center">Reset Password</h1>
        <p className="text-xs text-th-text-muted text-center">
          In this local prototype, a demo passcode will be generated instantly.
        </p>

        {code && (
          <div className="p-4 rounded-xl bg-th-accent-soft border border-th-accent-border text-xs text-th-accent-text text-center font-mono">
            Demo Reset Code: <strong>{code}</strong>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter your email"
            required
            className="w-full p-3 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
          />
          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-bold text-xs font-heading cursor-pointer transition-colors"
          >
            Generate Demo Reset Code
          </button>
        </form>

        <p className="text-center text-xs text-th-text-muted">
          <Link to="/login" className="text-th-accent-text hover:underline font-semibold">
            Back to login
          </Link>
        </p>
      </div>
    </div>
  );
};
