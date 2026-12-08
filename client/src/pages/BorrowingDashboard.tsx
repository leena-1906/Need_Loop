import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ShoppingBag,
  Package,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  CreditCard,
  Truck,
  MessageSquare,
  RotateCcw,
  PhoneCall,
  PauseCircle,
  PlayCircle,
  Trash2,
  Plus,
  Inbox
} from 'lucide-react';
import { api } from '../services/api';
import { resolveMediaUrl } from '../utils/media';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmDialogContext';
import { useSocket } from '../context/SocketContext';
import { BorrowRequest, DisputeItem, Item, OrderStatus, TransactionRecord } from '../types';
import { OrderTrustSafetyPanel } from '../components/orders/OrderTrustSafetyPanel';

interface BorrowingDashboardProps {
  initialTab?: 'rented' | 'listings';
}

export const BorrowingDashboard: React.FC<BorrowingDashboardProps> = ({ initialTab = 'rented' }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const toast = useToast();
  const { confirm, promptReason } = useConfirm();
  const { onNotification } = useSocket();

  const tabParam = searchParams.get('tab');
  const resolvedInitialTab: 'rented' | 'listings' =
    tabParam === 'listings' ? 'listings' : tabParam === 'rented' ? 'rented' : initialTab;

  const [activeTab, setActiveTab] = useState<'rented' | 'listings'>(resolvedInitialTab);
  const [orders, setOrders] = useState<BorrowRequest[]>([]);
  const [myItems, setMyItems] = useState<Item[]>([]);
  const [receivedRequests, setReceivedRequests] = useState<BorrowRequest[]>([]);
  const [disputes, setDisputes] = useState<DisputeItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [showTransactions, setShowTransactions] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<'all' | 'awaiting_payment' | 'active' | 'completed'>('all');
  const [paymentModalOrder, setPaymentModalOrder] = useState<BorrowRequest | null>(null);
  const [payRentModalOrder, setPayRentModalOrder] = useState<BorrowRequest | null>(null);
  const [confirmLateCharges, setConfirmLateCharges] = useState<boolean>(false);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isStandardUser = !!user && ['customer', 'provider', 'user'].includes(user.role || 'customer');

  useEffect(() => {
    if (tabParam === 'listings' || tabParam === 'rented') {
      setActiveTab(tabParam);
    } else {
      setActiveTab(initialTab);
    }
  }, [tabParam, initialTab]);

  useEffect(() => {
    if (!isStandardUser) {
      setIsLoading(false);
      return;
    }
    fetchDashboardData();
  }, [user?._id, isStandardUser]);

  useEffect(() => {
    if (!isStandardUser) return;
    const unsubscribe = onNotification((notif) => {
      if (notif?.title) {
        toast.info(notif.message, notif.title);
      }
      fetchDashboardData(true);
    });
    return () => unsubscribe();
  }, [isStandardUser, onNotification, toast]);

  useEffect(() => {
    if (!paymentModalOrder && !payRentModalOrder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPaymentModalOrder(null);
        setPayRentModalOrder(null);
        setConfirmLateCharges(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paymentModalOrder, payRentModalOrder]);

  const fetchDashboardData = async (silent = false) => {
    if (!user) return;
    if (!silent) {
      setIsLoading(true);
      setErrorMessage(null);
    }
    try {
      const [rentedRes, itemsRes, receivedRes, disputesRes, txnsRes] = await Promise.all([
        api.get<{ requests: BorrowRequest[] }>('/requests/borrowing'),
        api.get<{ items: Item[] }>(`/items?owner=${encodeURIComponent(user._id)}`),
        api.get<{ requests: BorrowRequest[] }>('/requests/lending'),
        api.get<{ disputes: DisputeItem[] }>('/disputes').catch(() => ({ disputes: [] })),
        api.get<{ transactions: TransactionRecord[] }>('/requests/transactions').catch(() => ({ transactions: [] }))
      ]);
      setOrders(rentedRes.requests || []);
      setMyItems(itemsRes.items || []);
      setReceivedRequests(receivedRes.requests || []);
      setDisputes(disputesRes.disputes || []);
      setTransactions(txnsRes.transactions || []);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load your rentals and listings.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleTabChange = (tab: 'rented' | 'listings') => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const handleSimulatePayment = async (action: 'success' | 'failure' | 'cancel') => {
    if (!paymentModalOrder) return;
    setPaymentProcessing(true);
    try {
      const res = await api.post<{ success: boolean; message: string; transactionId?: string }>(
        `/requests/${paymentModalOrder._id}/simulate-checkout`,
        { action }
      );
      if (action === 'success') {
        const msg = `Simulated payment completed (Txn: ${res.transactionId}).`;
        setActionMessage(msg);
        toast.success(msg);
      } else {
        const msg = res.message || 'Payment simulation updated.';
        setActionMessage(msg);
        toast.info(msg);
      }
      setPaymentModalOrder(null);
      fetchDashboardData();
    } catch (err: any) {
      toast.error(err.message || 'Payment simulation failed');
    } finally {
      setPaymentProcessing(false);
    }
  };

  const handleRequestReturn = async (orderId: string) => {
    try {
      await api.patch(`/requests/${orderId}/request-return`, {});
      const msg = 'Return requested. Please hand over the item when ready.';
      setActionMessage(msg);
      toast.success(msg);
      fetchDashboardData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to request return');
    }
  };

  const handleConfirmReturn = async (orderId: string) => {
    try {
      const res = await api.patch<{ message: string }>(`/requests/${orderId}/confirm-return`, {});
      const msg = res.message || 'Return confirmed! Deposit can be released once rental payment is completed.';
      setActionMessage(msg);
      toast.success(msg);
      fetchDashboardData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to confirm return');
    }
  };

  const handleSimulateRentPayment = async (action: 'success' | 'failure') => {
    if (!payRentModalOrder) return;
    const lateFeeDue = payRentModalOrder.lateReturnSummary?.lateFee || 0;
    if (action === 'success' && lateFeeDue > 0 && !confirmLateCharges) {
      toast.warning('Please review and confirm the applicable late return charges before paying.');
      return;
    }

    setPaymentProcessing(true);
    try {
      const res = await api.post<{ success: boolean; message: string; transactionId?: string }>(
        `/requests/${payRentModalOrder._id}/pay-rent`,
        { action, ...(lateFeeDue > 0 ? { confirmLateCharges } : {}) }
      );
      const msg = res.message || `Rental payment completed (Ref: ${res.transactionId}).`;
      setActionMessage(msg);
      toast.success(msg);
      setPayRentModalOrder(null);
      setConfirmLateCharges(false);
      fetchDashboardData();
    } catch (err: any) {
      toast.error(err.message || 'Rental payment failed');
    } finally {
      setPaymentProcessing(false);
    }
  };

  const handleReleaseDeposit = async (orderId: string) => {
    try {
      const res = await api.post<{ message: string }>(`/requests/${orderId}/release-deposit`, {});
      const msg = res.message || 'Deposit refund released.';
      setActionMessage(msg);
      toast.success(msg);
      fetchDashboardData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to release deposit');
    }
  };

  const handleAcceptRequest = async (requestId: string) => {
    try {
      await api.patch(`/requests/${requestId}/accept`, {});
      const msg = 'Rental request accepted. The renter can now complete simulated checkout.';
      setActionMessage(msg);
      toast.success(msg);
      fetchDashboardData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to accept request');
    }
  };

  const handleRejectRequest = async (requestId: string) => {
    const reason = await promptReason({
      title: 'Decline Rental Request',
      message: 'Provide an optional note explaining why this rental request cannot be fulfilled.',
      label: 'Decline reason (optional)',
      defaultValue: 'Not available for requested dates',
      placeholder: 'Not available for requested dates',
      confirmLabel: 'Decline Request'
    });
    if (reason === null) return;
    try {
      await api.patch(`/requests/${requestId}/reject`, { reason });
      setActionMessage('Rental request declined.');
      toast.info('Rental request declined.');
      fetchDashboardData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to reject request');
    }
  };

  const handleTogglePause = async (itemId: string) => {
    try {
      const res = await api.patch<{ message: string }>(`/items/${itemId}/pause`, {});
      setActionMessage(res.message);
      toast.info(res.message);
      fetchDashboardData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update listing');
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    const confirmed = await confirm({
      title: 'Delete Item Listing?',
      message: 'This item listing will be permanently removed from Explore search. Existing completed orders are unaffected.',
      confirmLabel: 'Delete Listing',
      cancelLabel: 'Keep Listing',
      variant: 'danger'
    });
    if (!confirmed) return;
    try {
      await api.delete(`/items/${itemId}`);
      setActionMessage('Item listing deleted.');
      toast.success('Item listing deleted.');
      fetchDashboardData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete listing');
    }
  };

  const handleStartChat = async (recipientId: string, itemId: string) => {
    try {
      const res = await api.post<{ conversation: { _id: string } }>('/conversations', {
        recipientId,
        itemId
      });
      navigate(`/messages?conversationId=${res.conversation._id}`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to open chat');
    }
  };

  const getStatusBadge = (status: OrderStatus) => {
    switch (status) {
      case 'Request Pending':
      case 'pending':
        return { label: 'Request Pending', bg: 'bg-amber-50 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-400/30' };
      case 'Provider Accepted':
      case 'Awaiting Demo Payment':
        return { label: 'Awaiting Demo Payment', bg: 'bg-th-accent-soft text-th-accent-text border-th-accent-border' };
      case 'Confirmed':
        return { label: 'Confirmed (Deposit Locked)', bg: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30' };
      case 'Delivery Partner Assigned':
        return { label: 'Delivery Partner Assigned', bg: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30' };
      case 'Picked Up':
      case 'Out for Delivery':
        return { label: status, bg: 'bg-th-accent-soft text-th-accent-text border-th-accent-border font-semibold' };
      case 'Delivered':
      case 'active':
        return { label: 'Delivered', bg: 'bg-emerald-50 dark:bg-emerald-400/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-400/40' };
      case 'Return Requested':
        return { label: 'Return Requested', bg: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30' };
      case 'Return Collected':
        return { label: 'Return Collected', bg: 'bg-th-accent-soft text-th-accent-text border-th-accent-border' };
      case 'Returned':
        return { label: 'Returned to Owner', bg: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30' };
      case 'Return Confirmed':
        return { label: 'Return Confirmed', bg: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30' };
      case 'Deposit Refund Pending':
        return { label: 'Return Confirmed', bg: 'bg-th-accent-soft text-th-accent-text border-th-accent-border' };
      case 'Deposit Refunded':
      case 'returned':
        return { label: 'Deposit Refund Released', bg: 'bg-emerald-600 text-white font-bold border-emerald-600' };
      case 'Rejected':
      case 'Cancelled':
        return { label: status, bg: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30' };
      default:
        return { label: status, bg: 'bg-th-elevated text-th-text-secondary border-th-border' };
    }
  };

  const getOrderPolicyState = (order: BorrowRequest) => {
    const depositState: 'pending' | 'locked' | 'released' =
      order.depositStatus === 'released' || order.depositRefundStatus === 'refunded' || order.status === 'Deposit Refunded'
        ? 'released'
        : order.depositStatus === 'locked' ||
            order.depositRefundStatus === 'held' ||
            order.depositRefundStatus === 'pending_approval' ||
            [
              'Confirmed',
              'Delivery Partner Assigned',
              'Picked Up',
              'Out for Delivery',
              'Delivered',
              'Return Requested',
              'Return Collected',
              'Returned',
              'Return Confirmed',
              'Deposit Refund Pending'
            ].includes(order.status)
          ? 'locked'
          : 'pending';

    const rentalPayState: 'pending' | 'completed' =
      order.rentalPaymentStatus === 'completed' ||
      (order.rentalPaymentStatus === undefined && order.status === 'Deposit Refunded')
        ? 'completed'
        : 'pending';

    const returnState: 'none' | 'requested' | 'collected' | 'handed_to_owner' | 'confirmed' =
      order.returnStatus === 'confirmed' ||
      order.status === 'Return Confirmed' ||
      order.status === 'Deposit Refunded' ||
      order.status === 'Deposit Refund Pending'
        ? 'confirmed'
        : order.status === 'Returned' || order.returnStatus === 'handed_to_owner'
          ? 'handed_to_owner'
          : order.status === 'Return Collected' || order.returnStatus === 'collected'
            ? 'collected'
            : order.returnStatus === 'requested' || order.status === 'Return Requested'
              ? 'requested'
              : 'none';

    const hasUnresolvedDispute =
      Boolean(order.hasActiveDispute) ||
      ['Open', 'Awaiting Response', 'Under Review'].includes(order.disputeStatus || '');

    const canReleaseDeposit =
      depositState === 'locked' &&
      returnState === 'confirmed' &&
      rentalPayState === 'completed' &&
      !hasUnresolvedDispute;

    return {
      depositState,
      rentalPayState,
      returnState,
      canReleaseDeposit,
      depositLabel:
        depositState === 'released'
          ? 'Deposit Refund Released'
          : depositState === 'locked'
            ? 'Deposit Locked'
            : 'Deposit Pending',
      rentalPaymentLabel: rentalPayState === 'completed' ? 'Payment Completed' : 'Payment Pending',
      returnLabel:
        returnState === 'confirmed'
          ? 'Return Confirmed'
          : returnState === 'handed_to_owner'
            ? 'Returned to Owner'
            : returnState === 'collected'
              ? 'Return Collected'
              : returnState === 'requested'
                ? 'Return Requested'
                : null
    };
  };

  const formatDateRange = (start?: string, end?: string) => {
    if (!start && !end) return null;
    const s = start ? new Date(start).toLocaleDateString() : '';
    const e = end ? new Date(end).toLocaleDateString() : '';
    if (s && e) return `${s} → ${e}`;
    return s || e;
  };

  if (!user) {
    return (
      <div className="p-8 max-w-lg mx-auto my-12 text-center bg-th-surface border border-th-border rounded-3xl space-y-5 animate-fadeIn shadow-card">
        <div className="w-16 h-16 rounded-full bg-th-accent-soft text-th-accent-text mx-auto flex items-center justify-center">
          <ShieldCheck size={32} />
        </div>
        <h2 className="font-heading font-extrabold text-2xl text-th-text">Sign In to View My Rentals</h2>
        <p className="text-xs text-th-text-secondary leading-relaxed">
          Log in to track items you rented, manage your own item listings, and respond to requests.
        </p>
        <Link
          to="/login"
          className="inline-block w-full py-3 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-bold font-heading text-xs transition-all shadow-sm"
        >
          Log In
        </Link>
      </div>
    );
  }

  if (!isStandardUser) {
    return (
      <div className="p-8 max-w-lg mx-auto my-12 text-center bg-th-surface border border-th-border rounded-3xl space-y-5 animate-fadeIn shadow-card">
        <div className="w-16 h-16 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 mx-auto flex items-center justify-center">
          <ShieldCheck size={32} />
        </div>
        <h2 className="font-heading font-extrabold text-2xl text-th-text">User Account Required</h2>
        <p className="text-xs text-th-text-secondary leading-relaxed">
          Rental and listing management is available only on User accounts.
        </p>
        <Link
          to={user.role === 'delivery_partner' ? '/delivery' : '/explore'}
          className="inline-block w-full py-3 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text font-bold font-heading text-xs border border-th-border transition-all"
        >
          {user.role === 'delivery_partner' ? 'Go to Delivery Dashboard' : 'Back to Find Items'}
        </Link>
      </div>
    );
  }

  const filteredRented = orders.filter((o) => {
    if (filter === 'all') return true;
    if (filter === 'awaiting_payment') {
      return o.status === 'Awaiting Demo Payment' || o.status === 'Provider Accepted';
    }
    if (filter === 'active') {
      return [
        'Request Pending',
        'pending',
        'Confirmed',
        'Delivery Partner Assigned',
        'Picked Up',
        'Out for Delivery',
        'Delivered',
        'Return Requested',
        'Return Collected',
        'Returned',
        'Return Confirmed',
        'Deposit Refund Pending',
        'active'
      ].includes(o.status);
    }
    if (filter === 'completed') {
      return ['Deposit Refunded', 'returned', 'Rejected', 'Cancelled'].includes(o.status);
    }
    return true;
  });

  const pendingIncomingCount = receivedRequests.filter(
    (r) => r.status === 'Request Pending' || r.status === 'pending'
  ).length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6 animate-fadeIn">
      {/* Header & Two Main Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-th-border pb-6">
        <div>
          <h1 className="font-heading font-extrabold text-2xl sm:text-4xl text-th-text">
            My Rentals
          </h1>
          <p className="text-xs sm:text-sm text-th-text-secondary mt-1 max-w-xl">
            Manage items you rented and items you listed from one place.
          </p>
        </div>

        {/* Unified 2-Tab Switcher */}
        <div className="flex flex-wrap items-center gap-1.5 bg-th-surface p-1 rounded-xl border border-th-border text-xs self-start sm:self-end shadow-sm">
          <button
            onClick={() => handleTabChange('rented')}
            className={`px-3.5 py-2 rounded-lg font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'rented'
                ? 'bg-th-accent text-white font-bold shadow-sm'
                : 'text-th-text-secondary hover:text-th-text'
            }`}
          >
            <ShoppingBag size={14} />
            <span>Items I Rented ({orders.length})</span>
          </button>

          <button
            onClick={() => handleTabChange('listings')}
            className={`px-3.5 py-2 rounded-lg font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'listings'
                ? 'bg-th-accent text-white font-bold shadow-sm'
                : 'text-th-text-secondary hover:text-th-text'
            }`}
          >
            <Package size={14} />
            <span>My Listed Items & Requests ({myItems.length})</span>
            {pendingIncomingCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                {pendingIncomingCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {actionMessage && (
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-between">
          <span className="font-medium">{actionMessage}</span>
          <button onClick={() => setActionMessage(null)} className="text-th-text-muted hover:text-th-text cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs">
          {errorMessage}
        </div>
      )}

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 rounded-2xl bg-th-surface animate-pulse border border-th-border" />
          ))}
        </div>
      ) : activeTab === 'rented' ? (
        /* TAB 1: ITEMS I RENTED */
        <div className="space-y-5">
          {/* Status Filter Bar */}
          <div className="flex flex-wrap items-center gap-1.5 bg-th-surface p-1 rounded-xl border border-th-border text-xs w-fit shadow-sm">
            {[
              { id: 'all', label: 'All' },
              { id: 'awaiting_payment', label: 'Needs Payment' },
              { id: 'active', label: 'Active' },
              { id: 'completed', label: 'Completed' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setFilter(t.id as any)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                  filter === t.id
                    ? 'bg-th-accent text-white font-semibold'
                    : 'text-th-text-secondary hover:text-th-text'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {filteredRented.length === 0 ? (
            <div className="p-12 text-center bg-th-surface rounded-3xl border border-th-border max-w-md mx-auto my-8 space-y-4 shadow-card">
              <div className="w-16 h-16 rounded-full bg-th-elevated mx-auto flex items-center justify-center text-th-text-muted">
                <ShoppingBag size={28} />
              </div>
              <h3 className="font-heading font-semibold text-lg text-th-text">No rental requests yet</h3>
              <p className="text-xs text-th-text-secondary">
                Browse available items to submit your first rental request.
              </p>
              <Link
                to="/explore"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-bold text-xs"
              >
                <span>Find Items</span>
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredRented.map((order) => {
                const badge = getStatusBadge(order.status);
                const policy = getOrderPolicyState(order);
                const dateRange = formatDateRange(order.startDate, order.endDate);
                const needsDepositLock = order.status === 'Awaiting Demo Payment' || order.status === 'Provider Accepted';
                const isDelivered = order.status === 'Delivered' || order.status === 'active';
                const rentalDue = (Number(order.rentalFee) || 0) + (Number(order.deliveryFee) || 0);
                const canPayRent =
                  policy.returnState === 'confirmed' &&
                  ['Return Confirmed', 'Deposit Refund Pending'].includes(order.status) &&
                  policy.rentalPayState === 'pending';

                return (
                  <div
                    key={order._id}
                    className="bg-th-surface border border-th-border rounded-2xl p-5 hover:border-th-accent-border transition-all space-y-4 shadow-card"
                  >
                    {/* Header row */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-th-border">
                      <div className="flex items-center gap-3">
                        {order.itemImage ? (
                          <img
                            src={resolveMediaUrl(order.itemImage)}
                            alt={order.itemTitle}
                            className="w-14 h-14 rounded-xl object-cover shrink-0 border border-th-border"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-xl bg-th-elevated flex items-center justify-center text-th-text-muted shrink-0 border border-th-border">
                            <Package size={22} />
                          </div>
                        )}
                        <div>
                          <h3 className="font-heading font-bold text-base text-th-text">{order.itemTitle}</h3>
                          <p className="text-xs text-th-text-secondary">
                            {order.lenderName ? `Owner: ${order.lenderName}` : ''}
                            {order.lenderName && order.category ? ' · ' : ''}
                            {order.category || ''}
                          </p>
                          {dateRange && (
                            <p className="text-[11px] text-th-text-muted font-mono mt-0.5">
                              {dateRange}
                            </p>
                          )}
                        </div>
                      </div>

                      <span className={`px-3 py-1 rounded-full text-xs font-semibold border self-start sm:self-center ${badge.bg}`}>
                        {badge.label}
                      </span>
                    </div>

                    {/* Stored Pricing & Delivery Details */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-th-elevated/60 p-3.5 rounded-xl border border-th-border">
                      <div>
                        <span className="text-th-text-muted block text-[10px] uppercase font-mono">Rental & Duration</span>
                        <span className="text-th-text font-medium">
                          {order.durationHours ? `${order.durationHours}h` : '—'}
                          {order.rentalFee !== undefined ? ` · ₹${order.rentalFee}` : ''}
                        </span>
                        {order.deliveryFee !== undefined && order.deliveryFee > 0 && (
                          <p className="text-[11px] text-th-text-secondary mt-0.5">
                            Delivery fee: ₹{order.deliveryFee}
                          </p>
                        )}
                      </div>

                      <div>
                        <span className="text-th-text-muted block text-[10px] uppercase font-mono">Refundable Deposit</span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          {order.depositAmount !== undefined ? `₹${order.depositAmount}` : '₹0'}
                        </span>
                        <p className="text-[10px] text-th-text-secondary mt-0.5 font-medium">
                          {policy.depositLabel}
                        </p>
                      </div>

                      <div className="min-w-0">
                        <span className="text-th-text-muted block text-[10px] uppercase font-mono">Delivery & Return</span>
                        <span className="text-th-text font-medium truncate block w-full min-w-0">
                          {order.deliveryAddress || 'Not specified'}
                        </span>
                      </div>
                    </div>

                    {/* Deposit, Payment & Return Status Pills */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={`px-2.5 py-1 rounded-full border font-semibold ${
                          policy.depositState === 'released'
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                            : policy.depositState === 'locked'
                              ? 'bg-th-accent-soft text-th-accent-text border-th-accent-border'
                              : 'bg-th-elevated text-th-text-secondary border-th-border'
                        }`}
                      >
                        {policy.depositLabel}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-full border font-semibold ${
                          policy.rentalPayState === 'completed'
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                            : 'bg-amber-50 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-400/30'
                        }`}
                      >
                        {policy.rentalPaymentLabel}
                      </span>
                      {policy.returnLabel && (
                        <span
                          className={`px-2.5 py-1 rounded-full border font-semibold ${
                            policy.returnState === 'confirmed'
                              ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30'
                              : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                          }`}
                        >
                          {policy.returnLabel}
                        </span>
                      )}
                    </div>

                    {/* Assigned Delivery Partner Card */}
                    {order.deliveryPartner && (
                      <div className="p-3 rounded-xl bg-th-accent-soft border border-th-accent-border flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-th-accent text-white flex items-center justify-center shrink-0">
                            <Truck size={16} />
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-th-text flex items-center gap-1.5 flex-wrap">
                              <span>{order.deliveryPartner.name}</span>
                              {order.deliveryPartner.vehicleType && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-th-surface border border-th-border text-th-text-secondary font-mono">
                                  {order.deliveryPartner.vehicleType}
                                </span>
                              )}
                            </p>
                            {order.deliveryPartner.phone && (
                              <p className="text-[11px] text-th-text-secondary">
                                Contact: <span className="font-mono text-th-accent-text font-semibold">{order.deliveryPartner.phone}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        {order.deliveryPartner.phone && (
                          <a
                            href={`tel:${order.deliveryPartner.phone}`}
                            className="px-2.5 py-1 rounded-lg bg-th-surface hover:bg-th-elevated text-th-text text-xs border border-th-border flex items-center gap-1 shrink-0"
                          >
                            <PhoneCall size={12} />
                            <span>Call</span>
                          </a>
                        )}
                      </div>
                    )}

                    {/* Actions Row */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-th-border">
                      <button
                        onClick={() => handleStartChat(order.lender, order.item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text-secondary hover:text-th-text text-xs border border-th-border transition-all cursor-pointer"
                      >
                        <MessageSquare size={13} className="text-th-accent-text" />
                        <span>Message Owner</span>
                      </button>

                      <div className="flex flex-wrap items-center gap-2">
                        {needsDepositLock && (
                          <button
                            onClick={() => setPaymentModalOrder(order)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-bold text-xs font-heading shadow-sm transition-all cursor-pointer"
                          >
                            <CreditCard size={14} />
                            <span>Confirm & Lock Deposit · ₹{order.depositAmount}</span>
                          </button>
                        )}

                        {isDelivered && (
                          <button
                            onClick={() => handleRequestReturn(order._id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-semibold text-xs transition-all shadow-sm cursor-pointer"
                          >
                            <RotateCcw size={13} />
                            <span>Request Return</span>
                          </button>
                        )}

                        {canPayRent && (
                          <button
                            onClick={() => {
                              setConfirmLateCharges(false);
                              setPayRentModalOrder(order);
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-bold text-xs font-heading shadow-sm transition-all cursor-pointer"
                          >
                            <CreditCard size={14} />
                            <span>
                              Pay Rental Charges · ₹{rentalDue + (order.lateReturnSummary?.lateFee || 0)}
                            </span>
                          </button>
                        )}

                        {(policy.returnState === 'requested' || order.status === 'Returned') && (
                          <span className="text-xs text-amber-700 dark:text-amber-300 font-medium flex items-center gap-1">
                            <Clock size={13} />
                            <span>Waiting for owner return confirmation before rental payment</span>
                          </span>
                        )}

                        {policy.depositState === 'locked' && policy.returnState === 'confirmed' && policy.rentalPayState === 'completed' && (
                          <span className="text-xs text-th-accent-text font-medium flex items-center gap-1">
                            <Clock size={13} />
                            <span>Ready for owner deposit release</span>
                          </span>
                        )}

                        {policy.depositState === 'released' && (
                          <span className="text-xs text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1">
                            <CheckCircle2 size={14} />
                            <span>Deposit Refund Released (₹{order.depositRefundAmount ?? order.depositAmount})</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <OrderTrustSafetyPanel
                      order={order}
                      viewerRole="renter"
                      dispute={disputes.find((d) => String(d.orderId) === String(order._id)) || null}
                      onRefresh={fetchDashboardData}
                      onNotice={setActionMessage}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* TAB 2: MY LISTED ITEMS & REQUESTS */
        <div className="space-y-10">
          {/* Section A: My Listed Items */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-heading font-bold text-xl text-th-text">My Listed Items</h2>
                <p className="text-xs text-th-text-secondary">Items you are offering for rent.</p>
              </div>
              <Link
                to="/lend"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-bold text-xs transition-all shadow-sm font-heading"
              >
                <Plus size={14} />
                <span>List Your Item</span>
              </Link>
            </div>

            {myItems.length === 0 ? (
              <div className="p-10 text-center bg-th-surface rounded-3xl border border-th-border max-w-md mx-auto space-y-3 shadow-card">
                <Package size={30} className="mx-auto text-th-text-muted/50" />
                <h3 className="font-heading font-semibold text-th-text">No items listed yet</h3>
                <p className="text-xs text-th-text-secondary">
                  List items you own so nearby members can rent them.
                </p>
                <Link
                  to="/lend"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-bold text-xs"
                >
                  <span>List Your Item</span>
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {myItems.map((item) => {
                  const thumb = item.images && item.images.length > 0 ? resolveMediaUrl(item.images[0]) : '';
                  return (
                    <div
                      key={item._id}
                      className={`bg-th-surface border rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all shadow-card ${
                        item.isPaused ? 'border-amber-300 dark:border-amber-400/40 opacity-80' : 'border-th-border'
                      }`}
                    >
                      <div className="flex items-center gap-3.5">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={item.title}
                            className="w-16 h-16 rounded-xl object-cover shrink-0 border border-th-border"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-xl bg-th-elevated flex items-center justify-center text-th-text-muted shrink-0 border border-th-border">
                            <Package size={22} />
                          </div>
                        )}
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-th-accent-soft text-th-accent-text border border-th-accent-border">
                              {item.category}
                            </span>
                            {item.ownerNeighbourhood && (
                              <span className="text-[11px] text-th-text-muted">
                                {item.ownerNeighbourhood}
                              </span>
                            )}
                            {item.isPaused && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 dark:bg-amber-400/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30">
                                Paused
                              </span>
                            )}
                          </div>
                          <h3 className="font-heading font-bold text-sm text-th-text mt-1">{item.title}</h3>
                          <p className="text-xs text-th-text-secondary font-mono mt-0.5">
                            ₹{item.rentalPricePerDay}/day
                            {item.depositAmount > 0 ? ` · ₹${item.depositAmount} deposit` : ''}
                            {item.deliveryFee !== undefined ? ` · ₹${item.deliveryFee} delivery` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center">
                        <Link
                          to={`/items/${item._id}`}
                          className="px-3 py-1.5 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text-secondary hover:text-th-text text-xs border border-th-border transition-all"
                        >
                          View
                        </Link>
                        <button
                          onClick={() => handleTogglePause(item._id)}
                          className="px-3 py-1.5 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text-secondary hover:text-th-text text-xs border border-th-border flex items-center gap-1.5 transition-all cursor-pointer"
                        >
                          {item.isPaused ? <PlayCircle size={14} className="text-emerald-600 dark:text-emerald-400" /> : <PauseCircle size={14} className="text-amber-600 dark:text-amber-400" />}
                          <span>{item.isPaused ? 'Resume' : 'Pause'}</span>
                        </button>
                        <button
                          onClick={() => handleDeleteItem(item._id)}
                          className="p-2 rounded-xl bg-th-elevated hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-th-border transition-all cursor-pointer"
                          title="Delete listing"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section B: Rental Requests Received */}
          <div className="space-y-4 pt-4 border-t border-th-border">
            <div>
              <h2 className="font-heading font-bold text-xl text-th-text">Rental Requests Received</h2>
              <p className="text-xs text-th-text-secondary">
                Requests from members for your listed items.
              </p>
            </div>

            {receivedRequests.length === 0 ? (
              <div className="p-10 text-center bg-th-surface rounded-3xl border border-th-border max-w-md mx-auto space-y-3 shadow-card">
                <Inbox size={30} className="mx-auto text-th-text-muted/50" />
                <h3 className="font-heading font-semibold text-th-text">No rental requests yet</h3>
                <p className="text-xs text-th-text-secondary">
                  Incoming rental requests for your listed items will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {receivedRequests.map((req) => {
                  const badge = getStatusBadge(req.status);
                  const policy = getOrderPolicyState(req);
                  const isPending = req.status === 'Request Pending' || req.status === 'pending';
                  const hasAssignedRider = Boolean(req.deliveryPartner?.partnerId);
                  const canConfirmReturn =
                    policy.returnState !== 'confirmed' &&
                    (hasAssignedRider
                      ? req.status === 'Returned'
                      : ['Return Requested', 'Returned'].includes(req.status));
                  const awaitingReturnTransit =
                    hasAssignedRider && ['Return Requested', 'Return Collected'].includes(req.status);
                  const dateRange = formatDateRange(req.startDate, req.endDate);

                  return (
                    <div
                      key={req._id}
                      className={`bg-th-surface border rounded-2xl p-5 space-y-4 shadow-card ${
                        isPending ? 'border-amber-400/60' : 'border-th-border'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-th-border">
                        <div className="flex items-center gap-3">
                          {req.itemImage ? (
                            <img
                              src={resolveMediaUrl(req.itemImage)}
                              alt={req.itemTitle}
                              className="w-12 h-12 rounded-xl object-cover shrink-0 border border-th-border"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-th-elevated flex items-center justify-center text-th-text-muted shrink-0 border border-th-border">
                              <Package size={18} />
                            </div>
                          )}
                          <div>
                            <h4 className="font-heading font-bold text-sm text-th-text">{req.itemTitle}</h4>
                            <p className="text-xs text-th-text-secondary">
                              Requested by <strong className="text-th-text">{req.borrowerName}</strong>
                            </p>
                            {dateRange && (
                              <p className="text-[11px] text-th-text-muted font-mono mt-0.5">
                                {dateRange}
                              </p>
                            )}
                          </div>
                        </div>

                        <span className={`px-3 py-1 rounded-full text-xs font-semibold border self-start sm:self-center ${badge.bg}`}>
                          {badge.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-th-elevated/60 p-3 rounded-xl border border-th-border">
                        <div>
                          <span className="text-th-text-muted block text-[10px] uppercase font-mono">Duration</span>
                          <span className="text-th-text font-medium">
                            {req.durationHours ? `${req.durationHours}h` : '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-th-text-muted block text-[10px] uppercase font-mono">Rental & Deposit</span>
                          <span className="text-th-accent-text font-semibold">
                            ₹{req.rentalFee ?? 0} fee
                            {req.depositAmount > 0 ? ` · ₹${req.depositAmount} deposit` : ''}
                          </span>
                        </div>
                        <div>
                          <span className="text-th-text-muted block text-[10px] uppercase font-mono">Note</span>
                          <span className="text-th-text-secondary truncate block">
                            {req.purpose || 'None'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`px-2.5 py-1 rounded-full border font-semibold ${
                            policy.depositState === 'released'
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                              : policy.depositState === 'locked'
                                ? 'bg-th-accent-soft text-th-accent-text border-th-accent-border'
                                : 'bg-th-elevated text-th-text-secondary border-th-border'
                          }`}
                        >
                          {policy.depositLabel}
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-full border font-semibold ${
                            policy.rentalPayState === 'completed'
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                              : 'bg-amber-50 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-400/30'
                          }`}
                        >
                          {policy.rentalPaymentLabel}
                        </span>
                        {policy.returnLabel && (
                          <span
                            className={`px-2.5 py-1 rounded-full border font-semibold ${
                              policy.returnState === 'confirmed'
                                ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30'
                                : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                            }`}
                          >
                            {policy.returnLabel}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <button
                          onClick={() => handleStartChat(req.borrower, req.item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text-secondary hover:text-th-text text-xs border border-th-border transition-all cursor-pointer"
                        >
                          <MessageSquare size={13} className="text-th-accent-text" />
                          <span>Message Renter</span>
                        </button>

                        {isPending && (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleRejectRequest(req._id)}
                              className="px-4 py-2 rounded-xl bg-th-elevated hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 font-semibold text-xs border border-rose-200 dark:border-rose-500/35 transition-all cursor-pointer"
                            >
                              Reject
                            </button>
                            <button
                              onClick={() => handleAcceptRequest(req._id)}
                              className="px-5 py-2 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm cursor-pointer"
                            >
                              Accept Request
                            </button>
                          </div>
                        )}

                        {!isPending && policy.depositState === 'locked' && (
                          <div className="flex flex-wrap items-center gap-2">
                            {awaitingReturnTransit && (
                              <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                                {req.status === 'Return Requested'
                                  ? 'Waiting for delivery partner to collect return from renter'
                                  : 'Return in transit back to you — share Owner OTP at handover'}
                              </span>
                            )}
                            {canConfirmReturn && (
                              <button
                                onClick={() => handleConfirmReturn(req._id)}
                                className="px-4 py-2 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-semibold text-xs transition-all shadow-sm cursor-pointer"
                              >
                                Confirm Return
                              </button>
                            )}

                            <button
                              onClick={() => handleReleaseDeposit(req._id)}
                              disabled={!policy.canReleaseDeposit}
                              title={
                                policy.canReleaseDeposit
                                  ? 'Release security deposit back to renter'
                                  : 'Both return confirmation and rental payment completion are required'
                              }
                              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-heading font-bold text-xs transition-all shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              Release Deposit
                            </button>
                          </div>
                        )}

                        {policy.depositState === 'released' && (
                          <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1">
                            <CheckCircle2 size={14} />
                            <span>Deposit Refund Released (₹{req.depositRefundAmount ?? req.depositAmount ?? 0})</span>
                          </span>
                        )}
                      </div>

                      <OrderTrustSafetyPanel
                        order={req}
                        viewerRole="owner"
                        dispute={disputes.find((d) => String(d.orderId) === String(req._id)) || null}
                        onRefresh={fetchDashboardData}
                        onNotice={setActionMessage}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Simulated Deposit Confirmation Modal */}
      {paymentModalOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="deposit-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-th-surface border border-th-border rounded-3xl p-6 max-w-md w-full space-y-5 animate-scaleUp shadow-2xl text-th-text">
            <div className="flex items-center justify-between pb-3 border-b border-th-border">
              <div>
                <span className="text-[10px] font-mono text-th-accent-text uppercase font-bold">Demo Checkout</span>
                <h3 id="deposit-modal-title" className="font-heading font-extrabold text-lg text-th-text">Confirm & Lock Security Deposit</h3>
              </div>
              <button
                type="button"
                aria-label="Close deposit modal"
                onClick={() => setPaymentModalOrder(null)}
                className="p-1.5 rounded-lg text-th-text-muted hover:text-th-text hover:bg-th-elevated cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-th-text-secondary">
              Only the <strong className="text-th-text">refundable security deposit</strong> is recorded now to confirm your booking. Rental & delivery charges remain <strong className="text-th-text">Payment Pending</strong> until return time. <em>(Demo mode: no real payment gateway connected.)</em>
            </p>

            <div className="p-3.5 rounded-2xl bg-th-elevated border border-th-border space-y-2 text-xs">
              <div className="flex justify-between text-th-text-secondary">
                <span>Security Deposit (Locked now)</span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold">₹{paymentModalOrder.depositAmount}</span>
              </div>
              <div className="flex justify-between text-th-text-muted">
                <span>Rental + Delivery (Due at return)</span>
                <span className="font-mono">₹{(paymentModalOrder.rentalFee || 0) + (paymentModalOrder.deliveryFee || 0)}</span>
              </div>
              <div className="pt-2 border-t border-th-border flex justify-between font-bold text-sm text-th-text">
                <span>Deposit Recorded Now</span>
                <span className="font-heading text-th-accent-text text-base">₹{paymentModalOrder.depositAmount}</span>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                onClick={() => handleSimulatePayment('success')}
                disabled={paymentProcessing}
                className="w-full py-3 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 size={15} />
                <span>Confirm & Lock Deposit (₹{paymentModalOrder.depositAmount})</span>
              </button>

              <button
                onClick={() => handleSimulatePayment('failure')}
                disabled={paymentProcessing}
                className="w-full py-2.5 rounded-xl bg-th-elevated hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/35 font-semibold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <XCircle size={14} />
                <span>Simulate Deposit Failure</span>
              </button>

              <button
                onClick={() => handleSimulatePayment('cancel')}
                disabled={paymentProcessing}
                className="w-full py-2 rounded-xl text-th-text-muted hover:text-th-text text-xs transition-all cursor-pointer"
              >
                Cancel Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Simulated Return-Time Rental Payment Modal */}
      {payRentModalOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rent-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-th-surface border border-th-border rounded-3xl p-6 max-w-md w-full space-y-5 animate-scaleUp shadow-2xl text-th-text">
            <div className="flex items-center justify-between pb-3 border-b border-th-border">
              <div>
                <span className="text-[10px] font-mono text-th-accent-text uppercase font-bold">Return-Time Rental Payment</span>
                <h3 id="rent-modal-title" className="font-heading font-extrabold text-lg text-th-text">Pay Rental Charges</h3>
              </div>
              <button
                type="button"
                aria-label="Close rental payment modal"
                onClick={() => setPayRentModalOrder(null)}
                className="p-1.5 rounded-lg text-th-text-muted hover:text-th-text hover:bg-th-elevated cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-th-text-secondary">
              Complete your rental charge payment at return time so the owner can release your locked deposit after confirming return. <em>(Demo mode: no real payment gateway connected.)</em>
            </p>

            <div className="p-3.5 rounded-2xl bg-th-elevated border border-th-border space-y-2 text-xs">
              <div className="flex justify-between text-th-text-secondary">
                <span>Rental Fee</span>
                <span className="font-mono text-th-text">₹{payRentModalOrder.rentalFee || 0}</span>
              </div>
              <div className="flex justify-between text-th-text-secondary">
                <span>Delivery Fee</span>
                <span className="font-mono text-th-text">₹{payRentModalOrder.deliveryFee || 0}</span>
              </div>
              {payRentModalOrder.lateReturnSummary?.isOverdue && (
                <div className="flex justify-between text-rose-700 dark:text-rose-300">
                  <span>
                    Overdue Late Fee ({payRentModalOrder.lateReturnSummary.overdueHours}h overdue)
                  </span>
                  <span className="font-mono font-bold">
                    {payRentModalOrder.lateReturnSummary.policyConfigured
                      ? `₹${payRentModalOrder.lateReturnSummary.lateFee}`
                      : '₹0 (No policy configured)'}
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-th-border flex justify-between font-bold text-sm text-th-text">
                <span>Total Rental Payment</span>
                <span className="font-heading text-th-accent-text text-base">
                  ₹
                  {(payRentModalOrder.rentalFee || 0) +
                    (payRentModalOrder.deliveryFee || 0) +
                    (payRentModalOrder.lateReturnSummary?.lateFee || 0)}
                </span>
              </div>
            </div>

            {(payRentModalOrder.lateReturnSummary?.lateFee || 0) > 0 && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-xs text-th-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmLateCharges}
                  onChange={(e) => setConfirmLateCharges(e.target.checked)}
                  className="mt-0.5 rounded accent-th-accent"
                />
                <span>
                  I confirm the applicable overdue late return charge of{' '}
                  <strong className="text-rose-700 dark:text-rose-300">₹{payRentModalOrder.lateReturnSummary?.lateFee}</strong> calculated under the owner&apos;s late return policy.
                </span>
              </label>
            )}

            <div className="space-y-2.5 pt-2">
              <button
                onClick={() => handleSimulateRentPayment('success')}
                disabled={
                  paymentProcessing ||
                  ((payRentModalOrder.lateReturnSummary?.lateFee || 0) > 0 && !confirmLateCharges)
                }
                className="w-full py-3 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-xs transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 size={15} />
                <span>
                  Record Rental Payment (₹
                  {(payRentModalOrder.rentalFee || 0) +
                    (payRentModalOrder.deliveryFee || 0) +
                    (payRentModalOrder.lateReturnSummary?.lateFee || 0)}
                  )
                </span>
              </button>

              <button
                onClick={() => handleSimulateRentPayment('failure')}
                disabled={paymentProcessing}
                className="w-full py-2.5 rounded-xl bg-th-elevated hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/35 font-semibold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <XCircle size={14} />
                <span>Simulate Payment Failure</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transaction History Section */}
      <div className="bg-th-surface border border-th-border rounded-3xl p-5 space-y-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading font-bold text-base text-th-text">Transaction History</h2>
            <p className="text-[11px] text-th-text-muted">
              Deposit locks, return-time rental payments, agreed deductions, and deposit refunds (Demo Mode)
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowTransactions((prev) => !prev)}
            className="px-3.5 py-1.5 rounded-xl bg-th-elevated hover:bg-th-subtle border border-th-border text-xs text-th-accent-text font-semibold cursor-pointer"
          >
            {showTransactions ? 'Hide History' : `View History (${transactions.length})`}
          </button>
        </div>

        {showTransactions && (
          transactions.length === 0 ? (
            <p className="text-xs text-th-text-muted">No recorded transactions yet.</p>
          ) : (
            <div className="space-y-2">
              {transactions.map((txn) => (
                <div
                  key={txn._id}
                  className="p-3 rounded-2xl bg-th-elevated/60 border border-th-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-th-text">
                      {txn.itemTitle || 'Rental Order'}{' '}
                      <span className="text-[10px] font-mono text-th-text-muted uppercase">
                        ({txn.paymentStage || txn.status})
                      </span>
                    </p>
                    <p className="text-[11px] text-th-text-secondary">
                      {txn.method || txn.status} · Ref: <span className="font-mono">{txn.transactionId}</span>
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <span className="font-mono font-bold text-th-accent-text">₹{txn.amount}</span>
                    {txn.deductionAmount && txn.deductionAmount > 0 ? (
                      <p className="text-[10px] text-rose-600 dark:text-rose-400">Deduction applied: ₹{txn.deductionAmount}</p>
                    ) : null}
                    <p className="text-[10px] text-th-text-muted">
                      {new Date(txn.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
};
