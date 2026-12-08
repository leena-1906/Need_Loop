import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Truck,
  CheckCircle2,
  MapPin,
  Package,
  RefreshCw,
  ArrowRight,
  ShieldAlert,
  User as UserIcon,
  Calendar,
  History,
  AlertCircle,
  Palette
} from 'lucide-react';
import { api } from '../services/api';
import { resolveMediaUrl } from '../utils/media';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { BorrowRequest } from '../types';
import { AppearanceSettingsPanel } from '../components/common/AppearanceSettingsPanel';

interface DeliveryOrdersResponse {
  availableOrders: BorrowRequest[];
  activeOrder: BorrowRequest | null;
  returnOrders?: BorrowRequest[];
  historyOrders: BorrowRequest[];
  hasActiveDelivery: boolean;
}

const NEXT_STATUS_BY_CURRENT: Record<string, { nextStatus: string; label: string }> = {
  'Delivery Partner Assigned': { nextStatus: 'Picked Up', label: 'Mark Picked Up' },
  'Picked Up': { nextStatus: 'Out for Delivery', label: 'Mark Out for Delivery' },
  'Out for Delivery': { nextStatus: 'Delivered', label: 'Mark Delivered' },
  'Return Requested': { nextStatus: 'Return Collected', label: 'Verify Renter OTP & Collect Return' },
  'Return Collected': { nextStatus: 'Returned', label: 'Verify Owner OTP & Complete Return' }
};

export const DeliveryPartnerDashboard: React.FC = () => {
  const { user, logout } = useAuth();
  const { onNotification } = useSocket();
  const toast = useToast();
  const [availableOrders, setAvailableOrders] = useState<BorrowRequest[]>([]);
  const [activeOrder, setActiveOrder] = useState<BorrowRequest | null>(null);
  const [returnOrders, setReturnOrders] = useState<BorrowRequest[]>([]);
  const [historyOrders, setHistoryOrders] = useState<BorrowRequest[]>([]);
  const [hasActiveDelivery, setHasActiveDelivery] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAppearance, setShowAppearance] = useState<boolean>(false);

  const isDeliveryPartner = user?.role === 'delivery_partner';

  const loadDeliveryOrders = async (silent = false) => {
    if (!isDeliveryPartner) {
      setIsLoading(false);
      return;
    }

    if (!silent) {
      setIsLoading(true);
      setError(null);
    }
    try {
      const res = await api.get<DeliveryOrdersResponse>('/delivery/orders');
      setAvailableOrders(res.availableOrders || []);
      setActiveOrder(res.activeOrder || null);
      setReturnOrders(res.returnOrders || []);
      setHistoryOrders(res.historyOrders || []);
      setHasActiveDelivery(Boolean(res.hasActiveDelivery));
    } catch (err: any) {
      if (!silent) {
        setError(err.message || 'Failed to load delivery dashboard.');
      }
    } finally {
      if (!silent) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    loadDeliveryOrders();
  }, [user?._id, user?.role]);

  useEffect(() => {
    if (!isDeliveryPartner) return;
    const unsubscribe = onNotification((notif) => {
      if (notif?.title) {
        toast.info(notif.message, notif.title);
      }
      loadDeliveryOrders(true);
    });
    return () => unsubscribe();
  }, [isDeliveryPartner, onNotification, toast]);

  const handleAcceptOrder = async (orderId: string) => {
    setAcceptingId(orderId);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ order: BorrowRequest; message: string }>(
        `/delivery/orders/${orderId}/accept`,
        {}
      );
      setNotice(res.message || 'Delivery accepted.');
      await loadDeliveryOrders();
    } catch (err: any) {
      setError(err.message || 'Could not accept this delivery order.');
      await loadDeliveryOrders();
    } finally {
      setAcceptingId(null);
    }
  };

  const handleStatusUpdate = async (orderId: string, nextStatus: string, requireOtp = false) => {
    const otp = (otpInputs[orderId] || '').trim();
    if (requireOtp && !otp) {
      const otpWho =
        nextStatus === 'Return Collected'
          ? 'renter Return OTP'
          : nextStatus === 'Returned'
            ? 'owner Return-to-Owner OTP'
            : 'customer Delivery OTP';
      setError(`Please enter the 6-digit ${otpWho} before marking "${nextStatus}".`);
      return;
    }

    setUpdatingOrderId(orderId);
    setError(null);
    setNotice(null);
    try {
      const res = await api.patch<{ order: BorrowRequest; message: string }>(
        `/delivery/orders/${orderId}/status`,
        { status: nextStatus, ...(requireOtp ? { otp } : {}) }
      );
      setOtpInputs((prev) => ({ ...prev, [orderId]: '' }));
      setNotice(res.message || `Order updated to ${nextStatus}.`);
      await loadDeliveryOrders();
    } catch (err: any) {
      setError(err.message || 'Failed to update delivery status.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  if (!user) {
    return (
      <div className="p-10 text-center max-w-md mx-auto my-12 bg-th-surface rounded-3xl border border-th-border space-y-4 shadow-card">
        <Truck size={36} className="mx-auto text-th-accent-text" />
        <h2 className="font-heading font-bold text-xl text-th-text">Delivery Partner Dashboard</h2>
        <p className="text-xs text-th-text-secondary">
          Sign in or create a Delivery Partner account to accept confirmed local deliveries.
        </p>
        <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
          <Link
            to="/delivery/login"
            className="px-5 py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all"
          >
            Delivery Partner Login
          </Link>
          <Link
            to="/delivery/register"
            className="px-5 py-2.5 rounded-xl bg-th-elevated border border-th-border text-th-text-secondary hover:text-th-text font-semibold text-xs transition-all"
          >
            Sign Up as Partner
          </Link>
        </div>
      </div>
    );
  }

  if (!isDeliveryPartner) {
    return (
      <div className="p-10 text-center max-w-md mx-auto my-12 bg-th-surface rounded-3xl border border-rose-200 dark:border-rose-500/35 space-y-4 shadow-card">
        <ShieldAlert size={36} className="mx-auto text-rose-600 dark:text-rose-400" />
        <h2 className="font-heading font-bold text-xl text-th-text">Delivery Partner Account Required</h2>
        <p className="text-xs text-th-text-secondary">
          Your current User account cannot access the Delivery Partner dashboard.
        </p>
        <Link
          to="/explore"
          className="inline-block px-5 py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-bold text-xs"
        >
          Back to Find Items
        </Link>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="p-6 max-w-5xl mx-auto space-y-4">
        <div className="h-24 rounded-3xl bg-th-surface animate-pulse border border-th-border" />
        <div className="h-44 rounded-3xl bg-th-surface animate-pulse border border-th-border" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 max-w-5xl mx-auto space-y-8 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-th-border pb-6">
        <div>
          <div className="flex items-center gap-2 text-th-accent-text text-xs font-mono font-bold uppercase tracking-wider mb-1">
            <Truck size={14} />
            <span>Delivery Partner Dashboard</span>
          </div>
          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-th-text">
            Deliveries & Available Orders
          </h1>
          <p className="text-xs text-th-text-secondary mt-1">
            Signed in as <strong className="text-th-text">{user.name}</strong>
            {user.vehicleType ? ` · ${user.vehicleType}` : ''}
            {user.vehicleNumber ? ` (${user.vehicleNumber})` : ''}
            {user.serviceArea ? ` · ${user.serviceArea}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-end">
          <button
            type="button"
            onClick={() => setShowAppearance((prev) => !prev)}
            aria-expanded={showAppearance}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              showAppearance
                ? 'bg-th-accent text-white border-th-accent'
                : 'bg-th-surface hover:bg-th-elevated text-th-text-secondary hover:text-th-text border-th-border'
            }`}
          >
            <Palette size={13} />
            <span>Appearance</span>
          </button>
          <button
            onClick={() => loadDeliveryOrders()}
            className="px-3.5 py-2 rounded-xl bg-th-surface hover:bg-th-elevated text-th-text-secondary hover:text-th-text border border-th-border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <RefreshCw size={13} />
            <span>Refresh</span>
          </button>
          <button
            onClick={logout}
            className="px-3.5 py-2 rounded-xl bg-th-surface hover:bg-rose-500/15 text-th-text-secondary hover:text-rose-600 dark:hover:text-rose-400 border border-th-border text-xs font-semibold transition-all cursor-pointer"
          >
            Log Out
          </button>
        </div>
      </div>

      {/* Collapsible Appearance Settings for Delivery Partner */}
      {showAppearance && (
        <div className="animate-fadeIn">
          <AppearanceSettingsPanel
            compact
            onPreferenceChange={() => {
              toast.success('Appearance updated for your Delivery Partner account!');
            }}
          />
        </div>
      )}

      {notice && (
        <div role="status" className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" aria-label="Dismiss notice" onClick={() => setNotice(null)} className="text-th-text-muted hover:text-th-text cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" aria-label="Dismiss error" onClick={() => setError(null)} className="text-th-text-muted hover:text-th-text cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Section 1: Active Delivery (1 active order at a time) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-heading font-bold text-lg text-th-text">Current Active Delivery</h2>
          {hasActiveDelivery && (
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-th-accent-soft text-th-accent-text border border-th-accent-border font-semibold">
              1 Active Order
            </span>
          )}
        </div>

        {!activeOrder ? (
          <div className="p-6 rounded-3xl bg-th-surface border border-th-border text-xs text-th-text-muted shadow-card">
            You do not have an active delivery right now. Accept a confirmed order below to begin.
          </div>
        ) : (
          (() => {
            const action = NEXT_STATUS_BY_CURRENT[activeOrder.status];
            return (
              <div className="bg-th-surface border-2 border-th-accent rounded-3xl p-5 space-y-4 shadow-card">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    {activeOrder.itemImage ? (
                      <img
                        src={resolveMediaUrl(activeOrder.itemImage)}
                        alt={activeOrder.itemTitle}
                        className="w-16 h-16 rounded-2xl object-cover border border-th-border shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-th-elevated border border-th-border flex items-center justify-center shrink-0">
                        <Package size={22} className="text-th-text-muted" />
                      </div>
                    )}
                    <div className="space-y-1">
                      <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-th-accent text-white">
                        {activeOrder.status}
                      </span>
                      <h3 className="font-heading font-bold text-base text-th-text">{activeOrder.itemTitle}</h3>
                      <p className="text-xs text-th-text-secondary flex items-center gap-1.5">
                        <Calendar size={12} />
                        <span>
                          {new Date(activeOrder.startDate).toLocaleDateString()} to{' '}
                          {new Date(activeOrder.endDate).toLocaleDateString()}
                        </span>
                      </p>
                    </div>
                  </div>

                  {action && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 self-start">
                      {action.nextStatus === 'Delivered' && (
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={otpInputs[activeOrder._id] || ''}
                          onChange={(e) =>
                            setOtpInputs((prev) => ({ ...prev, [activeOrder._id]: e.target.value }))
                          }
                          placeholder="6-digit Delivery OTP"
                          className="px-3 py-2 bg-th-elevated border border-th-accent-border rounded-xl text-xs text-th-text placeholder-th-text-muted font-mono w-40 focus:outline-none focus:border-th-accent"
                        />
                      )}
                      <button
                        onClick={() =>
                          handleStatusUpdate(
                            activeOrder._id,
                            action.nextStatus,
                            action.nextStatus === 'Delivered'
                          )
                        }
                        disabled={updatingOrderId === activeOrder._id}
                        className="px-4 py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <span>
                          {updatingOrderId === activeOrder._id
                            ? 'Updating...'
                            : action.nextStatus === 'Delivered'
                              ? 'Verify OTP & Mark Delivered'
                              : action.label}
                        </span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-th-border text-xs">
                  <div className="p-3.5 rounded-2xl bg-th-elevated/60 border border-th-border space-y-1">
                    <span className="text-[10px] font-mono uppercase text-th-text-muted flex items-center gap-1">
                      <UserIcon size={11} /> Pickup Details
                    </span>
                    <p className="font-semibold text-th-text">{activeOrder.lenderName || 'Owner'}</p>
                    <p className="text-[11px] text-th-text-secondary">
                      {activeOrder.pickupInstructions || 'Coordinate pickup with the item owner.'}
                    </p>
                    {activeOrder.pickupCode && (
                      <p className="text-[11px] font-mono text-th-accent-text font-semibold">Pickup Code: {activeOrder.pickupCode}</p>
                    )}
                  </div>

                  <div className="p-3.5 rounded-2xl bg-th-elevated/60 border border-th-border space-y-1">
                    <span className="text-[10px] font-mono uppercase text-th-text-muted flex items-center gap-1">
                      <MapPin size={11} /> Delivery Details
                    </span>
                    <p className="font-semibold text-th-text">{activeOrder.borrowerName || 'Customer'}</p>
                    <p className="text-[11px] text-th-text-secondary">
                      {activeOrder.deliveryAddress || 'Address not specified'}
                    </p>
                    {activeOrder.returnCode && (
                      <p className="text-[11px] font-mono text-th-text-muted">Return Code: {activeOrder.returnCode}</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })()
        )}
      </section>

      {/* Section 1B: Active Return Tasks */}
      {returnOrders.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-heading font-bold text-lg text-th-text">Active Return Tasks</h2>
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/35">
              {returnOrders.length} Return {returnOrders.length === 1 ? 'Task' : 'Tasks'}
            </span>
          </div>

          <div className="space-y-4">
            {returnOrders.map((order) => {
              const returnAction = NEXT_STATUS_BY_CURRENT[order.status];
              const isCollectStep = order.status === 'Return Requested';

              return (
                <div
                  key={order._id}
                  className="bg-th-surface border-2 border-amber-400/60 dark:border-amber-400/50 rounded-3xl p-5 space-y-4 shadow-card"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="flex items-start gap-4">
                      {order.itemImage ? (
                        <img
                          src={resolveMediaUrl(order.itemImage)}
                          alt={order.itemTitle}
                          className="w-16 h-16 rounded-2xl object-cover border border-th-border shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-2xl bg-th-elevated border border-th-border flex items-center justify-center shrink-0">
                          <Package size={24} className="text-th-text-muted" />
                        </div>
                      )}
                      <div className="space-y-1">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isCollectStep
                              ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/35'
                              : 'bg-th-accent-soft text-th-accent-text border-th-accent-border'
                          }`}
                        >
                          {isCollectStep ? 'Step 1: Collect from Renter' : 'Step 2: Return Collected — Deliver to Owner'}
                        </span>
                        <h3 className="font-heading font-bold text-base text-th-text">{order.itemTitle}</h3>
                        <p className="text-xs text-th-text-secondary">
                          {order.category || 'Item'} · Same Order #{order._id.slice(0, 8)}
                        </p>
                      </div>
                    </div>

                    {returnAction && (
                      <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={otpInputs[order._id] || ''}
                          onChange={(e) =>
                            setOtpInputs((prev) => ({ ...prev, [order._id]: e.target.value }))
                          }
                          placeholder={isCollectStep ? '6-digit Renter Return OTP' : '6-digit Owner Handover OTP'}
                          className="px-3 py-2 bg-th-elevated border border-amber-400/60 rounded-xl text-xs text-th-text placeholder-th-text-muted font-mono w-48 focus:outline-none focus:border-th-accent"
                        />
                        <button
                          onClick={() => handleStatusUpdate(order._id, returnAction.nextStatus, true)}
                          disabled={updatingOrderId === order._id}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm cursor-pointer disabled:opacity-50"
                        >
                          <span>{updatingOrderId === order._id ? 'Verifying...' : returnAction.label}</span>
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-th-border text-xs">
                    <div
                      className={`p-3 rounded-2xl bg-th-elevated/60 border space-y-1 ${
                        isCollectStep ? 'border-amber-400/60' : 'border-th-border opacity-80'
                      }`}
                    >
                      <p className="font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                        <UserIcon size={13} />
                        <span>1. Collect From (Renter)</span>
                      </p>
                      <p className="text-th-text font-medium">{order.borrowerName || 'Customer'}</p>
                      <p className="text-[11px] text-th-text-secondary">
                        {order.deliveryAddress || 'Renter delivery address'}
                      </p>
                      <p className="text-[11px] text-th-text-muted">
                        {order.returnOtpVerified ? 'Renter Return OTP Verified ✓' : 'Ask renter for 6-digit Demo Return OTP'}
                      </p>
                    </div>

                    <div
                      className={`p-3 rounded-2xl bg-th-elevated/60 border space-y-1 ${
                        !isCollectStep ? 'border-th-accent' : 'border-th-border'
                      }`}
                    >
                      <p className="font-semibold text-th-accent-text flex items-center gap-1.5">
                        <MapPin size={13} />
                        <span>2. Return To (Owner Pickup Location)</span>
                      </p>
                      <p className="text-th-text font-medium">{order.lenderName || 'Item Owner'}</p>
                      <p className="text-[11px] text-th-text-secondary">
                        {order.ownerPickupLocation || order.pickupInstructions || 'Original owner pickup address'}
                      </p>
                      <p className="text-[11px] text-th-text-muted">
                        {isCollectStep
                          ? 'Deliver back here after collecting from renter'
                          : 'Ask owner for 6-digit Demo Return-to-Owner OTP'}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 2: Available Confirmed Orders */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="font-heading font-bold text-lg text-th-text">Available Confirmed Orders</h2>
          {hasActiveDelivery && (
            <span className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              Finish your active delivery before accepting another order.
            </span>
          )}
        </div>

        {availableOrders.length === 0 ? (
          <div className="p-8 text-center bg-th-surface rounded-3xl border border-th-border space-y-2 shadow-card">
            <Package size={28} className="mx-auto text-th-text-muted/50" />
            <p className="font-heading font-semibold text-sm text-th-text">No confirmed orders available right now</p>
            <p className="text-xs text-th-text-muted">
              Confirmed rental orders waiting for pickup will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {availableOrders.map((order) => (
              <div
                key={order._id}
                className="bg-th-surface border border-th-border rounded-3xl p-5 flex flex-col justify-between gap-4 shadow-card"
              >
                <div className="flex items-start gap-3">
                  {order.itemImage ? (
                    <img
                      src={resolveMediaUrl(order.itemImage)}
                      alt={order.itemTitle}
                      className="w-14 h-14 rounded-2xl object-cover border border-th-border shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-2xl bg-th-elevated border border-th-border flex items-center justify-center shrink-0">
                      <Package size={20} className="text-th-text-muted" />
                    </div>
                  )}
                  <div className="space-y-1 min-w-0">
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/35">
                      {order.status}
                    </span>
                    <h3 className="font-heading font-bold text-sm text-th-text truncate">{order.itemTitle}</h3>
                    <p className="text-[11px] text-th-text-muted">
                      {order.category || 'Item'}
                      {order.lenderName ? ` · Owner: ${order.lenderName}` : ''}
                    </p>
                    <p className="text-[11px] font-mono text-th-accent-text font-semibold">
                      {order.deliveryFee && order.deliveryFee > 0 ? `Delivery fee: ₹${order.deliveryFee}` : 'Local delivery'}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => handleAcceptOrder(order._id)}
                  disabled={hasActiveDelivery || acceptingId === order._id}
                  className="w-full py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {acceptingId === order._id
                    ? 'Accepting...'
                    : hasActiveDelivery
                      ? 'Complete Active Delivery First'
                      : 'Accept Delivery'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 3: Delivery History */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <History size={16} className="text-th-text-muted" />
          <h2 className="font-heading font-bold text-lg text-th-text">Delivery History</h2>
        </div>

        {historyOrders.length === 0 ? (
          <div className="p-6 rounded-3xl bg-th-surface border border-th-border text-xs text-th-text-muted shadow-card">
            No completed deliveries yet.
          </div>
        ) : (
          <div className="space-y-3">
            {historyOrders.map((order) => (
              <div
                key={order._id}
                className="bg-th-surface border border-th-border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-card"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <h3 className="font-heading font-bold text-sm text-th-text">{order.itemTitle}</h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-th-elevated border border-th-border text-th-text-secondary">
                      {order.status}
                    </span>
                  </div>
                  <p className="text-xs text-th-text-muted">
                    Customer: {order.borrowerName || 'Customer'} · {order.deliveryAddress || 'Local delivery'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
