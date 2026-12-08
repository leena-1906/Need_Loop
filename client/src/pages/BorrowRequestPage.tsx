import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Calendar,
  Clock,
  ChevronLeft,
  AlertCircle,
  ArrowRight,
  MapPin
} from 'lucide-react';
import { api } from '../services/api';
import { resolveMediaUrl } from '../utils/media';
import { useAuth } from '../context/AuthContext';
import { Item } from '../types';

export const BorrowRequestPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [item, setItem] = useState<Item | null>(null);
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [deliveryAddress, setDeliveryAddress] = useState<string>('');
  const [purpose, setPurpose] = useState<string>('');
  const [agreedTerms, setAgreedTerms] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [pricing, setPricing] = useState<{
    durationHours: number;
    durationDays: number;
    rentalFee: number;
    depositAmount: number;
    deliveryFee: number;
    totalAmount: number;
  } | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);

  const loadItemDetails = useCallback(() => {
    if (!id) return;
    setLoadError(null);
    api.get<{ item: Item }>(`/items/${id}`)
      .then(res => {
        setItem(res.item);
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(10, 0, 0, 0);
        const returnDay = new Date(tomorrow);
        returnDay.setDate(returnDay.getDate() + 2);
        returnDay.setHours(18, 0, 0, 0);
        const formatForInput = (d: Date) =>
          new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        const sStr = startDate || formatForInput(tomorrow);
        const eStr = endDate || formatForInput(returnDay);
        fetchPrice(res.item._id, sStr, eStr, res.item);
      })
      .catch(err => setLoadError(err.message || 'Unable to load listing details.'));
  }, [id]);

  useEffect(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);

    const returnDay = new Date(tomorrow);
    returnDay.setDate(returnDay.getDate() + 2);
    returnDay.setHours(18, 0, 0, 0);

    const formatForInput = (d: Date) =>
      new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const startStr = formatForInput(tomorrow);
    const endStr = formatForInput(returnDay);
    setStartDate(startStr);
    setEndDate(endStr);

    if (user?.address || user?.neighbourhood) {
      setDeliveryAddress(user.address || `${user.neighbourhood}, MMR`);
    }

    if (id) {
      loadItemDetails();
    }
  }, [id, user, loadItemDetails]);

  const fetchPrice = async (itemId: string, sDate: string, eDate: string, itemSnapshot?: Item | null) => {
    const refItem = itemSnapshot ?? item;
    const startMs = new Date(sDate).getTime();
    const endMs = new Date(eDate).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
      setPricing(null);
      return;
    }
    try {
      const res = await api.post<{
        durationHours: number;
        durationDays: number;
        rentalFee: number;
        depositAmount: number;
        deliveryFee: number;
        totalAmount: number;
      }>('/requests/calculate-price', {
        itemId,
        startDate: new Date(startMs).toISOString(),
        endDate: new Date(endMs).toISOString()
      });
      setPricing(res);
    } catch {
      const hours = Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60)));
      const days = Math.ceil(hours / 24);
      let rFee = 0;
      if (hours < 24) {
        const hasHourly = refItem?.rentalPricePerHour !== undefined && refItem?.rentalPricePerHour !== null;
        const hourlyRate = hasHourly
          ? Number(refItem?.rentalPricePerHour)
          : Math.max(0, Math.round((refItem?.rentalPricePerDay || 0) / 4));
        rFee = hours * hourlyRate;
      } else {
        rFee = days * (refItem?.rentalPricePerDay || 0);
      }
      const dep = refItem?.depositAmount || 0;
      const dFee = refItem?.deliveryFee || 0;
      setPricing({
        durationHours: hours,
        durationDays: days,
        rentalFee: rFee,
        depositAmount: dep,
        deliveryFee: dFee,
        totalAmount: rFee + dep + dFee
      });
    }
  };

  const handleDateChange = (type: 'start' | 'end', val: string) => {
    if (type === 'start') {
      setStartDate(val);
      if (item && endDate) fetchPrice(item._id, val, endDate);
      else setPricing(null);
    } else {
      setEndDate(val);
      if (item && startDate) fetchPrice(item._id, startDate, val);
      else setPricing(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;

    if (item.isPaused) {
      setErrorMessage('This listing is currently paused by its owner.');
      return;
    }

    if (user && String(user._id) === String(item.owner)) {
      setErrorMessage('You cannot send a borrowing request for your own listing.');
      return;
    }

    if (!agreedTerms) {
      setErrorMessage('Please acknowledge the rental terms and deposit policy.');
      return;
    }

    if (!deliveryAddress.trim()) {
      setErrorMessage('Please enter your delivery address.');
      return;
    }

    const start = new Date(startDate);
    const end = new Date(endDate);

    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
      setErrorMessage('Please select valid pickup and return dates.');
      return;
    }

    if (start.getTime() < Date.now() - 5 * 60 * 1000) {
      setErrorMessage('Pickup time cannot be in the past.');
      return;
    }

    if (start >= end) {
      setErrorMessage('Return time must be after the pickup time.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      await api.post('/requests', {
        itemId: item._id,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        deliveryAddress: deliveryAddress.trim(),
        purpose: purpose.trim()
      });

      navigate('/orders');
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to submit rental request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loadError && !item) {
    return (
      <div className="p-6 sm:p-10 max-w-lg mx-auto my-12 text-center bg-th-surface border border-rose-200 dark:border-rose-500/35 rounded-3xl space-y-4 shadow-card">
        <AlertCircle size={28} className="text-rose-500 mx-auto" />
        <h2 className="font-heading font-bold text-xl text-th-text">Could Not Load Listing</h2>
        <p className="text-xs text-th-text-secondary">{loadError}</p>
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={loadItemDetails}
            className="px-4 py-2 rounded-xl bg-th-accent text-white text-xs font-bold cursor-pointer"
          >
            Try Again
          </button>
          <button
            type="button"
            onClick={() => navigate('/explore')}
            className="px-4 py-2 rounded-xl bg-th-elevated border border-th-border text-xs font-semibold text-th-text cursor-pointer"
          >
            Back to Explore
          </button>
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="p-8 max-w-2xl mx-auto">
        <div className="h-64 rounded-3xl bg-th-surface animate-pulse border border-th-border" />
      </div>
    );
  }

  if (item.isPaused || (user && String(user._id) === String(item.owner))) {
    return (
      <div className="p-6 sm:p-10 max-w-lg mx-auto my-12 text-center bg-th-surface border border-th-border rounded-3xl space-y-4 shadow-card">
        <AlertCircle size={28} className="text-amber-500 mx-auto" />
        <h2 className="font-heading font-bold text-xl text-th-text">
          {user && String(user._id) === String(item.owner) ? 'Own Listing' : 'Listing Paused'}
        </h2>
        <p className="text-xs text-th-text-secondary">
          {user && String(user._id) === String(item.owner)
            ? 'You cannot submit a borrowing request for your own listing.'
            : 'This listing is temporarily paused by its owner and unavailable for new requests.'}
        </p>
        <button
          type="button"
          onClick={() => navigate(`/items/${item._id}`)}
          className="px-5 py-2.5 rounded-xl bg-th-accent text-white text-xs font-bold cursor-pointer"
        >
          Back to Listing
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-3xl mx-auto space-y-6 animate-fadeIn">
      {/* Back button */}
      <button
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-xs text-th-text-secondary hover:text-th-text transition-colors cursor-pointer"
      >
        <ChevronLeft size={16} />
        <span>Back to Item</span>
      </button>

      <div className="bg-th-surface border border-th-border rounded-3xl p-6 sm:p-8 space-y-6 shadow-card">
        <div>
          <span className="text-[10px] font-mono font-semibold text-th-accent-text uppercase tracking-wider">
            Rental & Delivery Request
          </span>
          <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-th-text mt-1">
            Rent "{item.title}"
          </h1>
          <p className="text-xs sm:text-sm text-th-text-secondary mt-1">
            Select your rental duration and confirm your delivery location. {item.ownerName} will be notified immediately.
          </p>
        </div>

        {/* Item mini-summary */}
        <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-th-elevated/60 border border-th-border">
          {item.images?.[0] && (
            <img
              src={resolveMediaUrl(item.images[0])}
              alt={item.title}
              className="w-16 h-16 rounded-xl object-cover shrink-0 border border-th-border"
            />
          )}
          <div className="min-w-0">
            <h3 className="font-heading font-semibold text-sm text-th-text truncate">{item.title}</h3>
            <p className="text-xs text-th-text-secondary mt-0.5">
              Owner: <span className="text-th-text font-medium">{item.ownerName}</span>
              {item.ownerNeighbourhood ? ` · ${item.ownerNeighbourhood}` : ''}
            </p>
            <p className="text-xs text-th-accent-text font-mono mt-1 font-semibold">
              ₹{item.rentalPricePerDay}/day{item.depositAmount > 0 ? ` · ₹${item.depositAmount} deposit (refundable)` : ''}
            </p>
          </div>
        </div>

        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Duration inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-th-text mb-1.5 flex items-center gap-1.5">
                <Calendar size={13} className="text-th-accent-text" />
                <span>Start Date & Time</span>
              </label>
              <input
                type="datetime-local"
                value={startDate}
                onChange={(e) => handleDateChange('start', e.target.value)}
                className="w-full px-3.5 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-th-text mb-1.5 flex items-center gap-1.5">
                <Clock size={13} className="text-th-accent-text" />
                <span>Return Date & Time</span>
              </label>
              <input
                type="datetime-local"
                value={endDate}
                onChange={(e) => handleDateChange('end', e.target.value)}
                className="w-full px-3.5 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent"
                required
              />
            </div>
          </div>

          {/* Delivery Address */}
          <div>
            <label className="block text-xs font-semibold text-th-text mb-1.5 flex items-center gap-1.5">
              <MapPin size={13} className="text-rose-500 dark:text-rose-400" />
              <span>Doorstep Delivery Address</span>
            </label>
            <input
              type="text"
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="e.g. Flat 304, Oak Residency, Kalyan West"
              className="w-full px-3.5 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
              required
            />
            <p className="text-[11px] text-th-text-muted mt-1">
              Our assigned local delivery partner will collect and deliver directly here.
            </p>
          </div>

          {/* Purpose of Rental */}
          <div>
            <label className="block text-xs font-semibold text-th-text mb-1.5">
              Purpose / Note for Owner (Optional)
            </label>
            <input
              type="text"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="e.g. Needed for weekend project or lab exam"
              className="w-full px-3.5 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
            />
          </div>

          {/* Transparent Price Breakdown */}
          <div className="p-4 rounded-2xl bg-th-elevated/70 border border-th-border space-y-2.5">
            <h3 className="font-heading font-semibold text-xs text-th-text uppercase tracking-wider flex items-center justify-between">
              <span>Verified Price Breakdown</span>
              <span className="text-[10px] text-th-accent-text font-mono">Demo Mode</span>
            </h3>

            {pricing ? (
              <>
                <div className="flex items-center justify-between text-xs text-th-text-secondary">
                  <span>Rental Fee ({pricing.durationDays} day{pricing.durationDays > 1 ? 's' : ''} · {pricing.durationHours}h)</span>
                  <span className="font-mono text-th-text font-medium">₹{pricing.rentalFee}</span>
                </div>

                <div className="flex items-center justify-between text-xs text-th-text-secondary">
                  <span className="flex items-center gap-1">
                    <span>Refundable Security Deposit</span>
                    <span className="text-[10px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-1.5 py-0.5 rounded font-mono">
                      100% Refundable
                    </span>
                  </span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold">₹{pricing.depositAmount}</span>
                </div>

                <div className="flex items-center justify-between text-xs text-th-text-secondary">
                  <span>Hyperlocal Delivery Fee</span>
                  <span className="font-mono text-th-text font-medium">₹{pricing.deliveryFee}</span>
                </div>

                <div className="pt-2 border-t border-th-border flex items-center justify-between gap-3">
                  <div>
                    <p className="font-heading font-bold text-sm text-th-text">Deposit Due Upon Confirmation</p>
                    <p className="text-[10px] text-th-text-muted">
                      Locked during rental; rental & delivery charges (₹{pricing.rentalFee + pricing.deliveryFee}) are paid at return time
                    </p>
                  </div>
                  <span className="font-heading font-extrabold text-xl text-th-accent-text shrink-0">₹{pricing.depositAmount}</span>
                </div>
              </>
            ) : (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Select valid pickup and return dates (return after pickup) to preview pricing.
              </p>
            )}
          </div>

          {/* Terms checkbox */}
          <label className="flex items-start gap-2.5 cursor-pointer text-xs text-th-text-secondary">
            <input
              type="checkbox"
              checked={agreedTerms}
              onChange={(e) => setAgreedTerms(e.target.checked)}
              className="mt-0.5 rounded border-th-border accent-th-accent"
            />
            <span>
              I agree to the rental terms: the ₹{pricing ? pricing.depositAmount : item.depositAmount || 0} security deposit stays locked until the owner confirms item return and the {pricing ? `₹${pricing.rentalFee + pricing.deliveryFee}` : 'applicable'} return-time rental payment is completed (demo mode — no real payment gateway connected).
            </span>
          </label>

          {/* Submit action */}
          <button
            type="submit"
            disabled={isSubmitting || !pricing}
            className="w-full py-3.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-sm transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? (
              <span>Submitting Request...</span>
            ) : (
              <>
                <span>Submit Rental Request · ₹{pricing ? pricing.depositAmount : item.depositAmount || 0} Deposit</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
