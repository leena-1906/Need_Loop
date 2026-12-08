import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  MapPin,
  ArrowRight,
  Truck,
  Package,
  ShieldCheck,
  ImageOff,
  PauseCircle
} from 'lucide-react';
import { Item } from '../../types';
import { VerificationBadge } from './VerificationBadge';
import { resolveMediaUrl } from '../../utils/media';

interface ItemCardProps {
  item: Item;
  featured?: boolean;
}

export const ItemCard: React.FC<ItemCardProps> = ({ item, featured = false }) => {
  const primaryImage = item.images && item.images.length > 0 ? resolveMediaUrl(item.images[0]) : '';
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgStatus, setImgStatus] = useState<'loading' | 'loaded' | 'error'>(
    primaryImage ? 'loading' : 'error'
  );
  const [ownerImgError, setOwnerImgError] = useState(false);

  const hasValidImage = Boolean(primaryImage) && imgStatus !== 'error';

  useEffect(() => {
    setOwnerImgError(false);
  }, [item.ownerAvatar]);

  useEffect(() => {
    if (!primaryImage) {
      setImgStatus('error');
      return;
    }
    if (imgRef.current && imgRef.current.complete) {
      setImgStatus(imgRef.current.naturalWidth > 0 ? 'loaded' : 'error');
    } else {
      setImgStatus('loading');
    }
  }, [primaryImage]);

  const pricePerDay = item.rentalPricePerDay || 0;
  const hasHourlyPrice =
    item.rentalPricePerHour !== undefined &&
    item.rentalPricePerHour !== null &&
    item.rentalPricePerHour > 0;
  const deposit = item.depositAmount !== undefined ? item.depositAmount : 0;
  const hasDeliveryFee = item.deliveryFee !== undefined && item.deliveryFee !== null;
  const locationLabel = item.ownerNeighbourhood || item.location?.neighbourhood || '';
  const cityLabel = item.location?.city || '';
  const displayLocation =
    locationLabel && cityLabel && cityLabel.toLowerCase() !== locationLabel.toLowerCase()
      ? `${locationLabel}, ${cityLabel}`
      : locationLabel || cityLabel;

  const isPaused = Boolean(item.isPaused);
  const ownerVerified = Boolean(
    (item as unknown as { ownerVerified?: boolean; ownerEmailVerified?: boolean; ownerPhoneVerified?: boolean })
      .ownerVerified ||
      ((item as unknown as { ownerEmailVerified?: boolean }).ownerEmailVerified &&
        (item as unknown as { ownerPhoneVerified?: boolean }).ownerPhoneVerified)
  );

  return (
    <article
      className={`group relative bg-th-surface border border-th-border rounded-2xl overflow-hidden hover:border-th-accent-border hover:-translate-y-0.5 transition-all duration-300 shadow-card hover:shadow-card-hover flex flex-col justify-between ${
        featured ? 'md:col-span-2 md:flex-row' : ''
      } ${isPaused ? 'opacity-85' : ''}`}
    >
      {/* Top Image Presentation */}
      <Link
        to={`/items/${item._id}`}
        aria-label={`View ${item.title}`}
        className={`relative block overflow-hidden bg-th-elevated shrink-0 ${
          featured ? 'md:w-1/2 min-h-[240px] sm:min-h-[260px]' : 'aspect-[4/3] w-full'
        }`}
      >
        {hasValidImage ? (
          <>
            {imgStatus === 'loading' && (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-th-elevated animate-pulse"
              />
            )}
            <img
              ref={imgRef}
              src={primaryImage}
              alt={item.title}
              loading="lazy"
              onLoad={() => setImgStatus('loaded')}
              onError={() => setImgStatus('error')}
              className="relative w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
            />
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center bg-th-elevated text-th-text-muted">
            {primaryImage ? (
              <>
                <ImageOff size={28} className="opacity-60" />
                <span className="text-[11px] font-medium">Photo unavailable</span>
              </>
            ) : (
              <>
                <Package size={28} className="opacity-60" />
                <span className="text-[11px] font-medium">No photo added</span>
              </>
            )}
          </div>
        )}

        {/* Subtle bottom scrim for distance / photo legibility */}
        {hasValidImage && (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-slate-950/20 pointer-events-none"
          />
        )}

        {/* Top-Left: Real Availability Indicator */}
        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          {isPaused ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-600/95 text-white shadow-sm backdrop-blur-md">
              <PauseCircle size={11} />
              <span>Paused</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-900/80 text-white border border-white/15 shadow-sm backdrop-blur-md">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              <span>Available</span>
            </span>
          )}
        </div>

        {/* Bottom-Right: Real Distance (only when computed from coordinates) */}
        {item.approximateDistanceKm !== undefined && item.approximateDistanceKm !== null && (
          <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-slate-900/85 text-white text-[11px] font-mono font-semibold border border-white/15 backdrop-blur-md shadow-sm">
            {item.approximateDistanceKm} km away
          </div>
        )}

        {/* Bottom-Left: Delivery Fee (only when configured) */}
        {hasDeliveryFee && (
          <div className="absolute bottom-3 left-3 inline-flex items-center gap-1 text-[11px] text-white bg-slate-900/85 px-2.5 py-1 rounded-lg border border-white/15 backdrop-blur-md font-medium shadow-sm">
            <Truck size={11} />
            <span>Delivery ₹{item.deliveryFee}</span>
          </div>
        )}
      </Link>

      {/* Card Body */}
      <div className="p-4 sm:p-5 flex flex-col justify-between flex-grow gap-3.5 min-w-0">
        <div className="space-y-2.5 min-w-0">
          {/* Category & Condition Row */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            {item.category ? (
              <span className="text-[11px] font-semibold uppercase tracking-wider text-th-accent-text truncate">
                {item.category}
              </span>
            ) : (
              <span />
            )}
            {item.condition && (
              <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-th-elevated text-th-text-secondary border border-th-border shrink-0">
                {item.condition}
              </span>
            )}
          </div>

          {/* Item Title */}
          <h3 className="font-heading font-bold text-base sm:text-[17px] text-th-text group-hover:text-th-accent-text transition-colors duration-200 line-clamp-1">
            <Link to={`/items/${item._id}`} className="focus:outline-none">
              {item.title}
            </Link>
          </h3>

          {/* Location Row (real location data only) */}
          {displayLocation && (
            <p className="flex items-center gap-1.5 text-xs text-th-text-secondary min-w-0">
              <MapPin size={13} className="text-th-accent-text shrink-0" />
              <span className="truncate">{displayLocation}</span>
            </p>
          )}

          {/* Pricing & Deposit Box */}
          <div className="p-3 rounded-xl bg-th-elevated/70 border border-th-border flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-baseline gap-1">
                <span className="text-xl font-heading font-extrabold text-th-text">
                  ₹{pricePerDay}
                </span>
                <span className="text-xs text-th-text-muted">/ day</span>
              </div>
              {hasHourlyPrice && (
                <p className="text-[11px] text-th-text-muted font-mono">
                  or ₹{item.rentalPricePerHour}/hr
                </p>
              )}
            </div>

            {deposit > 0 ? (
              <div className="text-right shrink-0">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  ₹{deposit} deposit
                </p>
                <p className="text-[10px] text-th-text-muted uppercase font-mono">Refundable</p>
              </div>
            ) : (
              <span className="text-[11px] text-th-text-muted font-medium shrink-0">
                No deposit
              </span>
            )}
          </div>

          {/* Owner & Verification / Trust Row */}
          {item.ownerName && (
            <div className="flex items-center justify-between gap-2 pt-0.5 min-w-0">
              <Link
                to={`/users/${item.owner}`}
                className="flex items-center gap-2 min-w-0 hover:text-th-accent-text transition-colors"
              >
                {item.ownerAvatar && !ownerImgError ? (
                  <img
                    src={item.ownerAvatar}
                    alt={item.ownerName}
                    onError={() => setOwnerImgError(true)}
                    className="w-6 h-6 rounded-full object-cover border border-th-accent-border shrink-0"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-th-accent-soft text-th-accent-text text-[11px] font-bold flex items-center justify-center shrink-0 border border-th-accent-border">
                    {item.ownerName.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="text-xs font-medium text-th-text-secondary truncate">
                  {item.ownerName}
                </span>
              </Link>

              {ownerVerified ? (
                <VerificationBadge isVerified size="sm" type="Verified" />
              ) : item.ownerTrustScore !== undefined && item.ownerTrustScore !== null ? (
                <span
                  title="NeedLoop owner community trust score"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-th-accent-soft border border-th-accent-border text-[10px] font-semibold text-th-accent-text shrink-0"
                >
                  <ShieldCheck size={11} />
                  <span>Trust {item.ownerTrustScore}</span>
                </span>
              ) : null}
            </div>
          )}
        </div>

        {/* Card Actions */}
        <div className="pt-3 border-t border-th-border flex items-center gap-2">
          <Link
            to={`/items/${item._id}`}
            className="flex-1 text-center text-xs font-semibold px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text-secondary hover:text-th-text border border-th-border transition-all whitespace-nowrap"
          >
            View Details
          </Link>

          {!isPaused ? (
            <Link
              to={`/items/${item._id}/borrow`}
              className="flex-1 inline-flex items-center justify-center gap-1 text-xs font-bold px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white transition-all shadow-sm whitespace-nowrap"
            >
              <span>Rent Now</span>
              <ArrowRight
                size={13}
                className="transition-transform duration-200 group-hover:translate-x-0.5 shrink-0"
              />
            </Link>
          ) : (
            <span className="flex-1 text-center text-xs font-semibold px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-xl bg-th-elevated text-th-text-muted border border-th-border cursor-not-allowed whitespace-nowrap">
              Paused
            </span>
          )}
        </div>
      </div>
    </article>
  );
};
