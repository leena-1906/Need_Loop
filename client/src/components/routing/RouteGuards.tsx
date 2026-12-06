import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export type AccountScope = 'standard_user' | 'delivery_partner';

export function isStandardUserAccount(role?: string | null): boolean {
  return ['customer', 'provider', 'user'].includes(String(role || 'customer').toLowerCase());
}

export function isDeliveryPartnerAccount(role?: string | null): boolean {
  return String(role || '').toLowerCase() === 'delivery_partner';
}

export function sanitizeInternalRedirect(target?: string | null): string | null {
  if (!target || typeof target !== 'string') return null;
  if (!target.startsWith('/') || target.startsWith('//')) return null;
  return target;
}

const AuthLoadingFallback: React.FC = () => (
  <div className="min-h-[60vh] flex items-center justify-center p-6">
    <div className="w-full max-w-md bg-th-surface border border-th-border rounded-3xl p-8 text-center space-y-3 shadow-card">
      <div className="w-10 h-10 rounded-full border-2 border-th-accent border-t-transparent animate-spin mx-auto" />
      <p className="text-xs text-th-text-muted font-mono">Verifying your NeedLoop session...</p>
    </div>
  </div>
);

interface ProtectedRouteProps {
  children: React.ReactElement;
  allowedScope: AccountScope;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedScope }) => {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AuthLoadingFallback />;
  }

  const targetFull = `${location.pathname}${location.search}${location.hash}`;

  if (!user) {
    const loginBase = allowedScope === 'delivery_partner' ? '/delivery/login' : '/login';
    const encoded = encodeURIComponent(targetFull);
    return (
      <Navigate
        to={`${loginBase}?redirect=${encoded}`}
        state={{ from: targetFull }}
        replace
      />
    );
  }

  if (allowedScope === 'delivery_partner' && !isDeliveryPartnerAccount(user.role)) {
    return <Navigate to="/orders" replace />;
  }

  if (allowedScope === 'standard_user' && !isStandardUserAccount(user.role)) {
    return <Navigate to="/delivery" replace />;
  }

  return children;
};

export const GuestOnlyRoute: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AuthLoadingFallback />;
  }

  if (user) {
    const fromState = (location.state as { from?: string } | null)?.from;
    const redirectParam = new URLSearchParams(location.search).get('redirect');
    const safeRedirect = sanitizeInternalRedirect(redirectParam || fromState);

    if (isDeliveryPartnerAccount(user.role)) {
      return <Navigate to={safeRedirect === '/delivery' ? safeRedirect : '/delivery'} replace />;
    }

    return <Navigate to={safeRedirect && !safeRedirect.startsWith('/delivery') ? safeRedirect : '/explore'} replace />;
  }

  return children;
};
