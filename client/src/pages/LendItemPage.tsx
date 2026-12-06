import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Upload,
  AlertCircle,
  ShieldCheck,
  Navigation,
  MapPin
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  MMR_LOCATIONS,
  findMmrLocation,
  findNearestMmrLocation,
  isWithinMmrCoverage
} from '../utils/locations';
import { ITEM_CATEGORIES } from '../utils/categories';

export const LendItemPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const initialMatch = user?.neighbourhood ? findMmrLocation(user.neighbourhood) : null;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [condition, setCondition] = useState('Like New');
  const [locationName, setLocationName] = useState(initialMatch ? initialMatch.label : '');
  const [pickupLat, setPickupLat] = useState<number | null>(null);
  const [pickupLng, setPickupLng] = useState<number | null>(null);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [detectingGps, setDetectingGps] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [rentalPricePerDay, setRentalPricePerDay] = useState('');
  const [depositAmount, setDepositAmount] = useState('0');
  const [deliveryFee, setDeliveryFee] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [riskLevel, setRiskLevel] = useState<'low' | 'medium' | 'high'>('medium');
  const [lateFeePerDay, setLateFeePerDay] = useState('');
  const [lateFeeGraceHours, setLateFeeGraceHours] = useState('');
  const [pickupInstructions, setPickupInstructions] = useState('');
  const [lendingTerms, setLendingTerms] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const categories = ITEM_CATEGORIES;

  const handleDetectPickupGps = () => {
    if (!('geolocation' in navigator)) {
      setGpsNotice('Browser GPS is not supported. Please select your MMR city or locality manually.');
      return;
    }

    setDetectingGps(true);
    setGpsNotice(null);
    setErrorMsg(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 100000) / 100000;
        const lng = Math.round(pos.coords.longitude * 100000) / 100000;
        setDetectingGps(false);

        if (!isWithinMmrCoverage(lat, lng)) {
          setPickupLat(null);
          setPickupLng(null);
          setErrorMsg(
            'Your detected GPS location is outside our approved Mumbai Metropolitan Region (MMR) coverage.'
          );
          return;
        }

        const nearest = findNearestMmrLocation(lat, lng);
        setPickupLat(lat);
        setPickupLng(lng);
        if (nearest) {
          setLocationName(nearest.label);
        }
        setGpsNotice(
          `GPS pickup coordinates verified (${lat.toFixed(4)}, ${lng.toFixed(4)}${nearest ? ` · near ${nearest.label}` : ''}).`
        );
      },
      () => {
        setDetectingGps(false);
        setGpsNotice('GPS permission denied or unavailable. Please choose an MMR city or locality below.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setIsUploading(true);
      setErrorMsg(null);
      try {
        const res = await api.uploadImage(e.target.files[0]);
        setImageUrl(res.url);
      } catch (err: any) {
        setErrorMsg('Upload error: ' + err.message);
      } finally {
        setIsUploading(false);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      setErrorMsg('Please complete title and description.');
      return;
    }

    if (!imageUrl.trim()) {
      setErrorMsg('Please upload or provide at least one item condition photo before listing.');
      return;
    }

    if (!locationName && (pickupLat === null || pickupLng === null)) {
      setErrorMsg('Please select an approved MMR pickup location or detect your GPS location.');
      return;
    }

    if (locationName && !findMmrLocation(locationName)) {
      setErrorMsg('Selected pickup location must be within Mumbai Metropolitan Region (MMR) coverage.');
      return;
    }

    const parsedPrice = parseFloat(rentalPricePerDay);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setErrorMsg('Please enter a valid daily rental price.');
      return;
    }

    const parsedDeposit = depositAmount.trim() === '' ? 0 : parseFloat(depositAmount);
    if (!Number.isFinite(parsedDeposit) || parsedDeposit < 0) {
      setErrorMsg('Please enter a valid refundable deposit amount.');
      return;
    }

    let parsedEstimatedValue: number | undefined;
    if (estimatedValue.trim() !== '') {
      const val = parseFloat(estimatedValue);
      if (!Number.isFinite(val) || val < 0) {
        setErrorMsg('Please enter a valid estimated item value.');
        return;
      }
      parsedEstimatedValue = val;
    }

    let parsedLateFeePerDay: number | undefined;
    if (lateFeePerDay.trim() !== '') {
      const val = parseFloat(lateFeePerDay);
      if (!Number.isFinite(val) || val < 0) {
        setErrorMsg('Please enter a valid daily late fee.');
        return;
      }
      parsedLateFeePerDay = val;
    }

    let parsedLateGraceHours: number | undefined;
    if (lateFeeGraceHours.trim() !== '') {
      const val = parseFloat(lateFeeGraceHours);
      if (!Number.isFinite(val) || val < 0) {
        setErrorMsg('Please enter a valid late grace period in hours.');
        return;
      }
      parsedLateGraceHours = val;
    }

    let parsedDeliveryFee: number | undefined;
    if (deliveryFee.trim() !== '') {
      const fee = parseFloat(deliveryFee);
      if (!Number.isFinite(fee) || fee < 0) {
        setErrorMsg('Please enter a valid delivery fee.');
        return;
      }
      parsedDeliveryFee = fee;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      await api.post('/items', {
        title: title.trim(),
        description: description.trim(),
        category,
        condition,
        locationName: locationName || undefined,
        ...(pickupLat !== null && pickupLng !== null ? { pickupLat, pickupLng } : {}),
        images: imageUrl.trim() ? [imageUrl.trim()] : [],
        rentalPricePerDay: parsedPrice,
        depositAmount: parsedDeposit,
        riskLevel,
        ...(parsedEstimatedValue !== undefined ? { estimatedValue: parsedEstimatedValue } : {}),
        ...(parsedLateFeePerDay !== undefined ? { lateFeePerDay: parsedLateFeePerDay } : {}),
        ...(parsedLateGraceHours !== undefined ? { lateFeeGraceHours: parsedLateGraceHours } : {}),
        ...(parsedDeliveryFee !== undefined ? { deliveryFee: parsedDeliveryFee } : {}),
        ...(pickupInstructions.trim() ? { pickupInstructions: pickupInstructions.trim() } : {}),
        ...(lendingTerms.trim() ? { lendingTerms: lendingTerms.trim() } : {})
      });

      navigate('/orders?tab=listings');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to list item.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!user) {
    return (
      <div className="p-8 max-w-lg mx-auto my-12 text-center bg-th-surface border border-th-border rounded-3xl space-y-5 animate-fadeIn shadow-card">
        <div className="w-16 h-16 rounded-full bg-th-accent-soft text-th-accent-text mx-auto flex items-center justify-center">
          <ShieldCheck size={32} />
        </div>
        <h2 className="font-heading font-extrabold text-2xl text-th-text">Sign In to List an Item</h2>
        <p className="text-xs text-th-text-secondary leading-relaxed">
          Please log in or create an account to list items for rent in your local area.
        </p>
        <Link
          to="/login"
          className="inline-block w-full py-3 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-bold font-heading text-xs transition-all shadow-sm"
        >
          Sign In
        </Link>
      </div>
    );
  }

  const isStandardUser = ['customer', 'provider', 'user'].includes(user.role || 'customer');
  if (!isStandardUser) {
    return (
      <div className="p-8 max-w-lg mx-auto my-12 text-center bg-th-surface border border-th-border rounded-3xl space-y-5 animate-fadeIn shadow-card">
        <div className="w-16 h-16 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 mx-auto flex items-center justify-center">
          <ShieldCheck size={32} />
        </div>
        <h2 className="font-heading font-extrabold text-2xl text-th-text">User Account Required</h2>
        <p className="text-xs text-th-text-secondary leading-relaxed">
          Only User accounts can list items for rent. Delivery Partner accounts stay separate.
        </p>
        <Link
          to={user.role === 'delivery_partner' ? '/delivery' : '/explore'}
          className="inline-block w-full py-3 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text font-bold font-heading text-xs border border-th-border transition-all"
        >
          {user.role === 'delivery_partner' ? 'Go to Delivery Dashboard' : 'Back'}
        </Link>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-6 animate-fadeIn">
      <div>
        <h1 className="font-heading font-extrabold text-2xl sm:text-4xl text-th-text">
          List Your Item
        </h1>
        <p className="text-xs sm:text-sm text-th-text-secondary mt-1 max-w-xl">
          Share items you own within our supported Mumbai Metropolitan Region (MMR) coverage area.
        </p>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle size={15} className="shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-th-surface border border-th-border rounded-3xl p-6 sm:p-8 space-y-6 shadow-card">
        {/* Title, Category, Condition */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-th-text mb-1.5">Item Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Scientific Calculator, Power Drill, Umbrella"
              className="w-full px-3.5 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-th-text mb-1.5">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent cursor-pointer"
            >
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-th-text mb-1.5">Condition</label>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent cursor-pointer"
            >
              <option value="Like New">Like New</option>
              <option value="Excellent">Excellent</option>
              <option value="Good">Good</option>
            </select>
          </div>
        </div>

        {/* MMR Pickup Location & Optional GPS */}
        <div className="p-4 rounded-2xl bg-th-elevated/60 border border-th-border space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="text-xs font-semibold text-th-text flex items-center gap-1.5">
              <MapPin size={14} className="text-th-accent-text" />
              <span>Pickup City / Locality (MMR Coverage Required)</span>
            </label>
            <button
              type="button"
              onClick={handleDetectPickupGps}
              disabled={detectingGps}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-th-accent-soft hover:opacity-90 border border-th-accent-border text-xs font-semibold text-th-accent-text cursor-pointer self-start sm:self-auto"
            >
              <Navigation size={13} />
              <span>{detectingGps ? 'Detecting GPS...' : 'Detect GPS Pickup Location'}</span>
            </button>
          </div>

          <select
            value={locationName}
            onChange={(e) => {
              setLocationName(e.target.value);
              setPickupLat(null);
              setPickupLng(null);
              setGpsNotice(null);
            }}
            className="w-full px-3.5 py-2.5 bg-th-surface border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent cursor-pointer"
            required
          >
            <option value="">Select approved MMR city or locality...</option>
            {MMR_LOCATIONS.map((loc) => (
              <option key={loc.key} value={loc.label}>
                {loc.label} {loc.type === 'locality' ? `(${loc.city})` : ''}
              </option>
            ))}
          </select>

          {gpsNotice && (
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">{gpsNotice}</p>
          )}
          <p className="text-[11px] text-th-text-muted">
            Only general locality and calculated distance are shown publicly. Exact pickup details stay private until you approve a rental request.
          </p>
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-semibold text-th-text mb-1.5">Description</label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what is included and the item condition."
            className="w-full px-3.5 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
            required
          />
        </div>

        {/* Pricing */}
        <div className="p-4 rounded-2xl bg-th-elevated/60 border border-th-border space-y-4">
          <h3 className="font-heading font-semibold text-xs text-th-text uppercase tracking-wider">
            Pricing & Deposit
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-th-text-secondary mb-1">
                Rental Price / Day (₹)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={rentalPricePerDay}
                onChange={(e) => setRentalPricePerDay(e.target.value)}
                placeholder="e.g. 50"
                className="w-full px-3 py-2 bg-th-surface border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent font-mono font-bold"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mb-1">
                Refundable Deposit (₹)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 bg-th-surface border border-emerald-300 dark:border-emerald-500/40 rounded-xl text-xs text-emerald-700 dark:text-emerald-300 focus:outline-none focus:border-emerald-500 font-mono font-bold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-th-text-secondary mb-1">
                Delivery Fee (₹, optional)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
                placeholder="Leave blank if none"
                className="w-full px-3 py-2 bg-th-surface border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent font-mono"
              />
            </div>
          </div>

          {/* Item Value, Risk & Optional Late Fee Policy */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-th-border">
            <div>
              <label className="block text-[11px] font-medium text-th-text-secondary mb-1">
                Item Value (₹, optional)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={estimatedValue}
                onChange={(e) => setEstimatedValue(e.target.value)}
                placeholder="e.g. 2000"
                className="w-full px-3 py-2 bg-th-surface border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-th-text-secondary mb-1">
                Risk Level
              </label>
              <select
                value={riskLevel}
                onChange={(e) => setRiskLevel(e.target.value as 'low' | 'medium' | 'high')}
                className="w-full px-3 py-2 bg-th-surface border border-th-border rounded-xl text-xs text-th-text focus:outline-none focus:border-th-accent cursor-pointer"
              >
                <option value="low">Low Risk</option>
                <option value="medium">Medium Risk</option>
                <option value="high">High Risk</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-th-text-secondary mb-1">
                Late Fee / Day (₹, optional)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={lateFeePerDay}
                onChange={(e) => setLateFeePerDay(e.target.value)}
                placeholder="Leave blank if none"
                className="w-full px-3 py-2 bg-th-surface border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-th-text-secondary mb-1">
                Grace Hours (optional)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={lateFeeGraceHours}
                onChange={(e) => setLateFeeGraceHours(e.target.value)}
                placeholder="e.g. 2"
                className="w-full px-3 py-2 bg-th-surface border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent font-mono"
              />
            </div>
          </div>
        </div>

        {/* Photo Upload & URL */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-th-text">Item Condition Photo *</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="Paste image URL or upload an image file"
              className="flex-1 px-3.5 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
            />
            <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-th-elevated hover:bg-th-subtle border border-th-border text-xs text-th-text font-semibold cursor-pointer shrink-0">
              <Upload size={14} className="text-th-accent-text" />
              <span>{isUploading ? 'Uploading...' : 'Upload Photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Notes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-th-text mb-1.5">Private Pickup Note (optional)</label>
            <input
              type="text"
              value={pickupInstructions}
              onChange={(e) => setPickupInstructions(e.target.value)}
              placeholder="Shared only after approval"
              className="w-full px-3.5 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-th-text mb-1.5">Care Terms (optional)</label>
            <input
              type="text"
              value={lendingTerms}
              onChange={(e) => setLendingTerms(e.target.value)}
              placeholder="Any care instructions"
              className="w-full px-3.5 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
            />
          </div>
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={isSubmitting || isUploading}
          className="w-full py-3.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white font-heading font-bold text-sm transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {isSubmitting ? <span>Publishing Listing...</span> : <span>Publish Listing</span>}
        </button>
      </form>
    </div>
  );
};
