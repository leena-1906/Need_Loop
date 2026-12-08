import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  MapPin,
  Clock,
  ShieldCheck,
  Calendar,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  Truck,
  ArrowRight,
  Package,
  ImageOff,
  AlertCircle,
  RefreshCw,
  Lock,
  Star,
  PauseCircle,
  CheckCircle2,
  Info
} from 'lucide-react';
import { api } from '../services/api';
import { resolveMediaUrl } from '../utils/media';
import { useAuth } from '../context/AuthContext';
import { useLocationContext } from '../context/LocationContext';
import { useToast } from '../context/ToastContext';
import { Item, Review } from '../types';
import { ItemCard } from '../components/common/ItemCard';
import { VerificationBadge } from '../components/common/VerificationBadge';

interface BookedRange {
  startDate: string;
  endDate: string;
  status: string;
}

export interface ItemDetailViewProps {
  item: Item | null;
  bookedRanges?: BookedRange[];
  ownerReviews?: Review[];
  relatedItems?: Item[];
  isLoading?: boolean;
  notFound?: boolean;
  fetchError?: string | null;
  viewerUserId?: string | null;
  viewerRole?: string | null;
  onRetry?: () => void;
  onBack?: () => void;
  onStartChat?: () => void;
}

export const ItemDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { selectedLocation } = useLocationContext();
  const toast = useToast();

  const [item, setItem] = useState<Item | null>(null);
  const [bookedRanges, setBookedRanges] = useState<BookedRange[]>([]);
  const [ownerReviews, setOwnerReviews] = useState<Review[]>([]);
  const [relatedItems, setRelatedItems] = useState<Item[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const loadItem = useCallback(async () => {
    if (!id) {
      setNotFound(true);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setNotFound(false);
    setFetchError(null);

    try {
      const params = new URLSearchParams();
      if (
        selectedLocation?.inCoverage &&
        selectedLocation.lat !== null &&
        selectedLocation.lng !== null
      ) {
        params.append('lat', String(selectedLocation.lat));
        params.append('lng', String(selectedLocation.lng));
      }
      const qs = params.toString();
      const res = await api.get<{
        item: Item;
        bookedRanges?: BookedRange[];
        ownerReviews?: Review[];
      }>(qs ? `/items/${id}?${qs}` : `/items/${id}`);

      setItem(res.item);
      setBookedRanges(res.bookedRanges || []);
      setOwnerReviews(res.ownerReviews || []);

      // Fetch genuine similar items in the same category (optional enhancement)
      if (res.item?.category) {
        api
          .get<{ items: Item[] }>(`/items?category=${encodeURIComponent(res.item.category)}`)
          .then((catRes) => {
            const others = (catRes.items || [])
              .filter((candidate) => String(candidate._id) !== String(res.item._id))
              .slice(0, 4);
            setRelatedItems(others);
          })
          .catch(() => setRelatedItems([]));
      } else {
        setRelatedItems([]);
      }
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('not found')) {
        setNotFound(true);
      } else {
        setFetchError(msg || 'Unable to load item details right now.');
      }
      setItem(null);
      setRelatedItems([]);
    } finally {
      setIsLoading(false);
    }
  }, [id, selectedLocation]);

  useEffect(() => {
    loadItem();
  }, [loadItem]);

  const handleStartChat = async () => {
    if (!item) return;
    if (!user) {
      navigate(`/login?redirect=${encodeURIComponent(`/items/${item._id}`)}`);
      return;
    }
    try {
      const res = await api.post<{ conversation: { _id: string } }>('/conversations', {
        recipientId: item.owner,
        itemId: item._id
      });
      navigate(`/messages?conversationId=${res.conversation._id}`);
    } catch (e: any) {
      toast.error(e.message || 'Failed to start conversation');
    }
  };

  return (
    <ItemDetailView
      item={item}
      bookedRanges={bookedRanges}
      ownerReviews={ownerReviews}
      relatedItems={relatedItems}
      isLoading={isLoading}
      notFound={notFound}
      fetchError={fetchError}
      viewerUserId={user?._id ?? null}
      viewerRole={user?.role ?? null}
      onRetry={loadItem}
      onBack={() => navigate(-1)}
      onStartChat={handleStartChat}
    />
  );
};

export const ItemDetailView: React.FC<ItemDetailViewProps> = ({
  item,
  bookedRanges = [],
  ownerReviews = [],
  relatedItems = [],
  isLoading = false,
  notFound = false,
  fetchError = null,
  viewerUserId = null,
  viewerRole = null,
  onRetry,
  onBack,
  onStartChat
}) => {
  const [selectedImageIdx, setSelectedImageIdx] = useState<number>(0);
  const [imgStatus, setImgStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [ownerAvatarError, setOwnerAvatarError] = useState<boolean>(false);
  const mainImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setSelectedImageIdx(0);
    setOwnerAvatarError(false);
  }, [item?._id]);

  const images = (item?.images || []).map((img) => resolveMediaUrl(img)).filter(Boolean);
  const activeImage = images[selectedImageIdx] || images[0] || '';

  useEffect(() => {
    if (!activeImage) {
      setImgStatus('error');
      return;
    }
    if (mainImgRef.current && mainImgRef.current.complete) {
      setImgStatus(mainImgRef.current.naturalWidth > 0 ? 'loaded' : 'error');
    } else {
      setImgStatus('loading');
    }
  }, [activeImage]);

  if (isLoading) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6 animate-pulse">
        <div className="h-5 w-40 rounded bg-th-surface border border-th-border" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            <div className="aspect-[4/3] w-full rounded-3xl bg-th-surface border border-th-border" />
            <div className="h-44 rounded-3xl bg-th-surface border border-th-border" />
          </div>
          <div className="lg:col-span-5 space-y-4">
            <div className="h-80 rounded-3xl bg-th-surface border border-th-border" />
            <div className="h-32 rounded-3xl bg-th-surface border border-th-border" />
          </div>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="p-6 sm:p-10 max-w-lg mx-auto my-12 text-center bg-th-surface border border-th-border rounded-3xl space-y-4 shadow-card animate-fadeIn">
        <div className="w-14 h-14 rounded-2xl bg-th-accent-soft text-th-accent-text mx-auto flex items-center justify-center">
          <Package size={28} />
        </div>
        <h1 className="font-heading font-extrabold text-xl sm:text-2xl text-th-text">
          Item Not Found
        </h1>
        <p className="text-xs sm:text-sm text-th-text-secondary leading-relaxed">
          This listing may have been removed by its owner or the link may be invalid.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Link
            to="/explore"
            className="px-5 py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white text-xs font-bold font-heading"
          >
            Browse Explore
          </Link>
          <button
            type="button"
            onClick={() => (onBack ? onBack() : undefined)}
            className="px-4 py-2.5 rounded-xl bg-th-elevated hover:bg-th-subtle border border-th-border text-xs font-semibold text-th-text cursor-pointer"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  if (fetchError || !item) {
    return (
      <div className="p-6 sm:p-10 max-w-lg mx-auto my-12 text-center bg-th-surface border border-rose-200 dark:border-rose-500/35 rounded-3xl space-y-4 shadow-card animate-fadeIn">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 mx-auto flex items-center justify-center">
          <AlertCircle size={26} />
        </div>
        <h1 className="font-heading font-extrabold text-xl text-th-text">
          Could Not Load Item Details
        </h1>
        <p className="text-xs sm:text-sm text-th-text-secondary leading-relaxed">
          {fetchError || 'An unexpected error occurred while retrieving this listing.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white text-xs font-bold cursor-pointer"
            >
              <RefreshCw size={14} />
              <span>Try Again</span>
            </button>
          )}
          <Link
            to="/explore"
            className="px-4 py-2.5 rounded-xl bg-th-elevated border border-th-border text-xs font-semibold text-th-text"
          >
            Back to Explore
          </Link>
        </div>
      </div>
    );
  }

  const isOwner = Boolean(viewerUserId && String(viewerUserId) === String(item.owner));
  const isDeliveryPartner = viewerRole === 'delivery_partner';
  const isPaused = Boolean(item.isPaused);
  const pricePerDay = item.rentalPricePerDay || 0;
  const hasHourlyPrice =
    item.rentalPricePerHour !== undefined &&
    item.rentalPricePerHour !== null &&
    item.rentalPricePerHour > 0;
  const deposit = item.depositAmount !== undefined ? item.depositAmount : 0;
  const hasDeliveryFee = item.deliveryFee !== undefined && item.deliveryFee !== null;

  const neighbourhoodLabel = item.ownerNeighbourhood || item.location?.neighbourhood || '';
  const cityLabel = item.location?.city || '';
  const locationDisplay =
    neighbourhoodLabel && cityLabel && cityLabel.toLowerCase() !== neighbourhoodLabel.toLowerCase()
      ? `${neighbourhoodLabel}, ${cityLabel}`
      : neighbourhoodLabel || cityLabel || 'Area not specified';

  const ownerVerified = Boolean(
    (item as unknown as { ownerVerified?: boolean; ownerEmailVerified?: boolean; ownerPhoneVerified?: boolean })
      .ownerVerified ||
      ((item as unknown as { ownerEmailVerified?: boolean }).ownerEmailVerified &&
        (item as unknown as { ownerPhoneVerified?: boolean }).ownerPhoneVerified)
  );

  const avgReviewRating =
    ownerReviews.length > 0
      ? (ownerReviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / ownerReviews.length).toFixed(1)
      : null;

  const hasValidImage = Boolean(activeImage) && imgStatus !== 'error';

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-10 animate-fadeIn pb-20">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-th-text-secondary">
          <button
            type="button"
            onClick={() => (onBack ? onBack() : undefined)}
            className="inline-flex items-center gap-1 font-semibold hover:text-th-accent-text transition-colors cursor-pointer"
          >
            <ChevronLeft size={16} />
            <span>Back</span>
          </button>
          <span className="text-th-border-strong">/</span>
          <Link to="/explore" className="hover:text-th-accent-text transition-colors">
            Explore
          </Link>
          {item.category && (
            <>
              <span className="text-th-border-strong">/</span>
              <Link
                to={`/explore?category=${encodeURIComponent(item.category)}`}
                className="text-th-accent-text font-medium hover:underline"
              >
                {item.category}
              </Link>
            </>
          )}
        </div>

        <span className="text-[11px] text-th-text-muted font-mono">
          Listing #{item._id.slice(0, 8)}
        </span>
      </div>

      {/* Main Split Grid: Gallery & Details on Left, Sticky Pricing & Booking on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-start">
        {/* Left Column */}
        <div className="lg:col-span-7 space-y-6 min-w-0">
          {/* Primary Image Stage */}
          <div className="space-y-3">
            <div className="relative aspect-[4/3] w-full rounded-3xl overflow-hidden bg-th-elevated border border-th-border shadow-card flex items-center justify-center">
              {hasValidImage ? (
                <>
                  {imgStatus === 'loading' && (
                    <div aria-hidden="true" className="absolute inset-0 bg-th-elevated animate-pulse" />
                  )}
                  <img
                    ref={mainImgRef}
                    src={activeImage}
                    alt={item.title}
                    onLoad={() => setImgStatus('loaded')}
                    onError={() => setImgStatus('error')}
                    className="relative w-full h-full object-cover"
                  />
                </>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 px-6 text-center text-th-text-muted">
                  {activeImage ? (
                    <>
                      <ImageOff size={40} className="opacity-50" />
                      <span className="text-xs font-medium">Photo unavailable</span>
                    </>
                  ) : (
                    <>
                      <Package size={40} className="opacity-50" />
                      <span className="text-xs font-medium">No photos provided for this item</span>
                    </>
                  )}
                </div>
              )}

              {/* Availability Status Chip */}
              <div className="absolute top-4 left-4 flex items-center gap-2">
                {isPaused ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-600/95 text-white shadow-sm backdrop-blur-md">
                    <PauseCircle size={13} />
                    <span>Paused by Owner</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-900/80 text-white border border-white/15 shadow-sm backdrop-blur-md">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span>Active Listing</span>
                  </span>
                )}
              </div>

              {/* Multi-image Slider Arrows */}
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous image"
                    onClick={() =>
                      setSelectedImageIdx((prev) => (prev - 1 + images.length) % images.length)
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white border border-white/15 backdrop-blur-md cursor-pointer transition-colors"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label="Next image"
                    onClick={() => setSelectedImageIdx((prev) => (prev + 1) % images.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white border border-white/15 backdrop-blur-md cursor-pointer transition-colors"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[11px] font-mono border border-white/15 backdrop-blur-md">
                    {selectedImageIdx + 1} / {images.length}
                  </span>
                </>
              )}
            </div>

            {/* Thumbnail Strip (when multiple real images exist) */}
            {images.length > 1 && (
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1 scrollbar-none">
                {images.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`View photo ${idx + 1}`}
                    onClick={() => setSelectedImageIdx(idx)}
                    className={`w-20 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
                      selectedImageIdx === idx
                        ? 'border-th-accent ring-2 ring-th-accent/25'
                        : 'border-th-border opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={img} alt={`${item.title} ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Description & Real Specifications */}
          <div className="bg-th-surface border border-th-border rounded-3xl p-6 space-y-5 shadow-card">
            <div className="space-y-2">
              <h2 className="font-heading font-bold text-lg text-th-text">About this Item</h2>
              <p className="text-xs sm:text-sm text-th-text-secondary leading-relaxed whitespace-pre-line">
                {item.description}
              </p>
            </div>

            {/* Specifications Grid (real fields only) */}
            <div className="pt-4 border-t border-th-border space-y-3">
              <h3 className="font-heading font-bold text-xs uppercase tracking-wider text-th-text-muted">
                Specifications & Policies
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-2xl bg-th-elevated/60 border border-th-border">
                  <span className="text-[10px] font-mono uppercase text-th-text-muted block">
                    Category
                  </span>
                  <span className="font-semibold text-th-text mt-0.5 block">{item.category}</span>
                </div>

                <div className="p-3 rounded-2xl bg-th-elevated/60 border border-th-border">
                  <span className="text-[10px] font-mono uppercase text-th-text-muted block">
                    Condition
                  </span>
                  <span className="font-semibold text-th-text mt-0.5 block">{item.condition}</span>
                </div>

                <div className="p-3 rounded-2xl bg-th-elevated/60 border border-th-border">
                  <span className="text-[10px] font-mono uppercase text-th-text-muted block">
                    Area
                  </span>
                  <span className="font-semibold text-th-text mt-0.5 block truncate">
                    {locationDisplay}
                  </span>
                </div>

                {item.estimatedValue !== undefined && item.estimatedValue !== null && (
                  <div className="p-3 rounded-2xl bg-th-elevated/60 border border-th-border">
                    <span className="text-[10px] font-mono uppercase text-th-text-muted block">
                      Declared Value
                    </span>
                    <span className="font-semibold text-th-text mt-0.5 block font-mono">
                      ₹{item.estimatedValue}
                    </span>
                  </div>
                )}

                {item.riskLevel && (
                  <div className="p-3 rounded-2xl bg-th-elevated/60 border border-th-border">
                    <span className="text-[10px] font-mono uppercase text-th-text-muted block">
                      Risk Tier
                    </span>
                    <span className="font-semibold text-th-text mt-0.5 block capitalize">
                      {item.riskLevel}
                    </span>
                  </div>
                )}

                {item.lateFeePerDay !== undefined && item.lateFeePerDay !== null && (
                  <div className="p-3 rounded-2xl bg-th-elevated/60 border border-th-border">
                    <span className="text-[10px] font-mono uppercase text-th-text-muted block">
                      Late Return Policy
                    </span>
                    <span className="font-semibold text-th-text mt-0.5 block">
                      ₹{item.lateFeePerDay}/day
                      {item.lateFeeGraceHours ? ` (${item.lateFeeGraceHours}h grace)` : ''}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Rental Terms & Pickup Privacy Notice */}
            <div className="pt-4 border-t border-th-border space-y-3">
              <div>
                <h3 className="font-heading font-semibold text-xs text-th-text uppercase tracking-wider mb-1">
                  Care & Return Terms
                </h3>
                <p className="text-xs text-th-text-secondary leading-relaxed">
                  {item.lendingTerms ||
                    'Please handle the item responsibly and return it in the same condition. Damage or missing-part disputes pause deposit release until both parties agree on a settlement.'}
                </p>
              </div>

              {item.pickupInstructions && (
                <div className="p-3.5 rounded-2xl bg-th-elevated/60 border border-th-border flex items-start gap-2.5 text-xs">
                  <Lock size={14} className="text-th-accent-text shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-th-text block">Pickup Handover Details</span>
                    <p className="text-th-text-secondary mt-0.5 leading-relaxed">
                      {item.pickupInstructions}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Real Availability & Booked Dates */}
          <div className="bg-th-surface border border-th-border rounded-3xl p-6 space-y-4 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading font-bold text-base sm:text-lg text-th-text flex items-center gap-2">
                <Calendar size={18} className="text-th-accent-text" />
                <span>Availability & Booked Dates</span>
              </h2>
              {!isPaused && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 size={12} />
                  <span>{bookedRanges.length === 0 ? 'Open for Booking' : 'Check Reserved Dates'}</span>
                </span>
              )}
            </div>

            {isPaused ? (
              <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 p-3.5 rounded-2xl">
                This listing is currently paused by the owner and cannot accept new rental requests.
              </p>
            ) : bookedRanges.length === 0 ? (
              <p className="text-xs sm:text-sm text-th-text-secondary leading-relaxed">
                No active bookings overlap upcoming dates. Choose your preferred pickup and return window on the next step.
              </p>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs text-th-text-secondary">
                  The following date ranges already have confirmed or active bookings and cannot be double-booked:
                </p>
                <div className="space-y-2">
                  {bookedRanges.map((range, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-th-elevated/70 border border-th-border text-xs"
                    >
                      <span className="font-mono font-semibold text-th-text">
                        {new Date(range.startDate).toLocaleDateString()} →{' '}
                        {new Date(range.endDate).toLocaleDateString()}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/35">
                        {range.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Owner Reviews (Real Reviews Only) */}
          <div className="bg-th-surface border border-th-border rounded-3xl p-6 space-y-4 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading font-bold text-base sm:text-lg text-th-text flex items-center gap-2">
                <Star size={18} className="text-amber-500 fill-amber-500" />
                <span>Owner Reviews ({ownerReviews.length})</span>
              </h2>
              {avgReviewRating && (
                <span className="text-xs font-semibold text-th-text bg-th-elevated px-2.5 py-1 rounded-full border border-th-border">
                  ★ {avgReviewRating} average
                </span>
              )}
            </div>

            {ownerReviews.length === 0 ? (
              <p className="text-xs text-th-text-muted">
                No completed rental reviews recorded for this owner yet.
              </p>
            ) : (
              <div className="space-y-3">
                {ownerReviews.map((rev) => (
                  <div
                    key={rev._id}
                    className="p-4 rounded-2xl bg-th-elevated/60 border border-th-border space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {rev.authorAvatar && (
                          <img
                            src={rev.authorAvatar}
                            alt={rev.authorName}
                            className="w-6 h-6 rounded-full object-cover border border-th-border shrink-0"
                          />
                        )}
                        <span className="text-xs font-bold text-th-text truncate">
                          {rev.authorName}
                        </span>
                        {rev.itemTitle && (
                          <span className="text-[11px] text-th-text-muted truncate hidden sm:inline">
                            · {rev.itemTitle}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-bold text-amber-600 dark:text-amber-400 shrink-0">
                        ★ {rev.rating}.0
                      </span>
                    </div>
                    {rev.comment && (
                      <p className="text-xs text-th-text-secondary italic leading-relaxed">
                        “{rev.comment}”
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Sticky Pricing Card + Deposit Policy + Owner Card */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-5">
          {/* Pricing & Primary Booking Card */}
          <div className="bg-th-surface border border-th-border rounded-3xl p-6 space-y-5 shadow-card">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-th-accent-soft border border-th-accent-border text-[11px] font-semibold text-th-accent-text uppercase tracking-wider">
                  {item.category}
                </span>
                {item.condition && (
                  <span className="px-2.5 py-0.5 rounded-full bg-th-elevated border border-th-border text-[11px] font-medium text-th-text-secondary">
                    {item.condition}
                  </span>
                )}
              </div>

              <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-th-text leading-tight">
                {item.title}
              </h1>

              <div className="flex items-center gap-1.5 text-xs text-th-text-secondary">
                <MapPin size={14} className="text-th-accent-text shrink-0" />
                <span>
                  {locationDisplay}
                  {item.approximateDistanceKm !== undefined && item.approximateDistanceKm !== null
                    ? ` · ${item.approximateDistanceKm} km away`
                    : ''}
                </span>
              </div>
            </div>

            {/* Pricing Breakdown Box */}
            <div className="p-4 rounded-2xl bg-th-elevated/70 border border-th-border space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <span className="text-3xl font-heading font-extrabold text-th-text">
                    ₹{pricePerDay}
                  </span>
                  <span className="text-xs text-th-text-muted"> / day</span>
                </div>
                {hasHourlyPrice && (
                  <span className="text-xs text-th-text-muted font-mono">
                    or ₹{item.rentalPricePerHour}/hr
                  </span>
                )}
              </div>

              <div className="pt-2.5 border-t border-th-border space-y-2 text-xs">
                <div className="flex items-center justify-between text-th-text-secondary">
                  <span className="flex items-center gap-1.5">
                    <span>Refundable Security Deposit</span>
                    <span className="text-[10px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-1.5 py-0.5 rounded font-mono font-semibold">
                      Refundable
                    </span>
                  </span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-400 font-bold">
                    ₹{deposit}
                  </span>
                </div>

                {hasDeliveryFee && (
                  <div className="flex items-center justify-between text-th-text-secondary">
                    <span className="flex items-center gap-1.5">
                      <Truck size={13} className="text-th-accent-text" />
                      <span>Delivery Fee</span>
                    </span>
                    <span className="font-mono text-th-text font-medium">₹{item.deliveryFee}</span>
                  </div>
                )}

                {item.minDurationHours && item.maxDurationDays && (
                  <div className="flex items-center justify-between text-th-text-secondary">
                    <span className="flex items-center gap-1.5">
                      <Clock size={13} className="text-th-accent-text" />
                      <span>Duration Range</span>
                    </span>
                    <span className="text-th-text font-medium">
                      {item.minDurationHours}h min · {item.maxDurationDays}d max
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Honest Rent & Deposit Policy Box */}
            <div className="p-3.5 rounded-2xl bg-th-accent-soft/70 border border-th-accent-border space-y-1.5 text-[11px] text-th-text-secondary leading-relaxed">
              <p className="font-heading font-bold text-xs text-th-accent-text flex items-center gap-1.5">
                <Info size={13} />
                <span>How Payment, Return & Deposit Work (Demo Mode)</span>
              </p>
              <p>
                {deposit > 0 ? (
                  <>
                    After owner approval, only the{' '}
                    <strong className="text-th-text">₹{deposit} refundable deposit</strong> is
                    recorded at booking confirmation. Rental charges
                    {hasDeliveryFee ? ` + ₹${item.deliveryFee} delivery` : ''} are recorded
                    separately at return time.
                  </>
                ) : (
                  <>
                    No security deposit is required for this item. Rental charges
                    {hasDeliveryFee ? ` + ₹${item.deliveryFee} delivery` : ''} are recorded at
                    return time after owner approval and delivery.
                  </>
                )}{' '}
                Handover and return use OTP verification, and the owner confirms item condition on
                return before deposit release (paused if a dispute is open). No real payment gateway
                or live bank escrow is connected.
              </p>
            </div>

            {/* Primary & Secondary Actions */}
            <div className="space-y-2.5 pt-1">
              {isOwner ? (
                <Link
                  to="/orders?tab=listings"
                  className="block w-full p-3.5 rounded-xl bg-th-elevated hover:bg-th-subtle text-center text-xs text-th-accent-text font-semibold border border-th-border transition-all"
                >
                  This is your own listing. Manage it in My Rentals →
                </Link>
              ) : isDeliveryPartner ? (
                <div className="p-3.5 rounded-xl bg-th-elevated border border-th-border text-xs text-th-text-secondary text-center space-y-2">
                  <p>Delivery Partner accounts handle pickups and returns only.</p>
                  <Link to="/delivery" className="inline-block font-semibold text-th-accent-text hover:underline">
                    Go to Delivery Dashboard →
                  </Link>
                </div>
              ) : isPaused ? (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 text-xs text-amber-800 dark:text-amber-300 text-center font-semibold">
                  Listing Paused — Requests Disabled
                </div>
              ) : (
                <>
                  <Link
                    to={`/items/${item._id}/borrow`}
                    className="w-full py-3.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-extrabold text-sm transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Rent Now · Choose Duration</span>
                    <ArrowRight size={16} />
                  </Link>

                  <button
                    type="button"
                    onClick={onStartChat}
                    className="w-full py-2.5 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text-secondary hover:text-th-text border border-th-border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <MessageSquare size={14} className="text-th-accent-text" />
                    <span>Message Owner</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Owner Profile Card */}
          <div className="bg-th-surface border border-th-border rounded-3xl p-5 flex items-center justify-between gap-3 shadow-card">
            <div className="flex items-center gap-3.5 min-w-0">
              {item.ownerAvatar && !ownerAvatarError ? (
                <img
                  src={item.ownerAvatar}
                  alt={item.ownerName}
                  onError={() => setOwnerAvatarError(true)}
                  className="w-12 h-12 rounded-full object-cover border border-th-accent-border shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-th-accent-soft border border-th-accent-border text-th-accent-text font-heading font-bold flex items-center justify-center shrink-0">
                  {(item.ownerName || 'U').charAt(0).toUpperCase()}
                </div>
              )}

              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-heading font-bold text-sm text-th-text truncate">
                    {item.ownerName || 'Community Owner'}
                  </h4>
                  {ownerVerified && (
                    <VerificationBadge isVerified size="sm" type="Verified" />
                  )}
                </div>
                {item.ownerNeighbourhood && (
                  <p className="text-xs text-th-text-muted truncate">{item.ownerNeighbourhood}</p>
                )}
                <div className="flex flex-wrap items-center gap-2 text-[11px] pt-0.5">
                  {item.ownerTrustScore !== undefined && item.ownerTrustScore !== null && (
                    <span className="inline-flex items-center gap-1 text-th-accent-text font-semibold">
                      <ShieldCheck size={12} />
                      <span>Trust {item.ownerTrustScore}</span>
                    </span>
                  )}
                  {avgReviewRating && (
                    <span className="text-amber-600 dark:text-amber-400 font-semibold">
                      ★ {avgReviewRating} ({ownerReviews.length})
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Related Genuine Listings in Same Category (Only when returned by API) */}
      {relatedItems.length > 0 && (
        <section aria-labelledby="related-items-heading" className="space-y-5 pt-4 border-t border-th-border">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                id="related-items-heading"
                className="font-heading font-bold text-xl text-th-text"
              >
                More in {item.category}
              </h2>
              <p className="text-xs text-th-text-muted mt-0.5">
                Other available items listed in the same category on NeedLoop.
              </p>
            </div>
            <Link
              to={`/explore?category=${encodeURIComponent(item.category)}`}
              className="text-xs font-semibold text-th-accent-text hover:underline inline-flex items-center gap-1 shrink-0"
            >
              <span>Explore category</span>
              <ArrowRight size={13} />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {relatedItems.map((rel) => (
              <ItemCard key={rel._id} item={rel} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
