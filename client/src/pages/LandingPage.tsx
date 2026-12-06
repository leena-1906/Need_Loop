import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  ArrowRight,
  PlusCircle,
  PackageCheck,
  Navigation,
  AlertCircle,
  BookOpen,
  Laptop,
  Camera,
  Wrench,
  Home,
  Dumbbell,
  Briefcase,
  Headphones,
  Monitor,
  Package,
  Truck,
  RotateCcw,
  Compass,
  RefreshCw,
  MapPin,
  type LucideIcon
} from 'lucide-react';
import { api } from '../services/api';
import { Item } from '../types';
import { ItemCard } from '../components/common/ItemCard';
import { LocationPicker } from '../components/common/LocationPicker';
import { useLocationContext } from '../context/LocationContext';
import { RADIUS_OPTIONS } from '../utils/locations';
import { ITEM_CATEGORIES, ItemCategory } from '../utils/categories';

const CATEGORY_ICON_MAP: Record<ItemCategory, LucideIcon> = {
  'Study Supplies': BookOpen,
  Electronics: Laptop,
  'Cameras & Photography': Camera,
  'Tools & Equipment': Wrench,
  'Home & Kitchen': Home,
  'Sports & Fitness': Dumbbell,
  'Travel Essentials': Briefcase,
  'Audio & Music': Headphones,
  'Projectors & Presentation': Monitor,
  Other: Package
};

const HOW_IT_WORKS_STEPS = [
  {
    step: 'Step 1',
    title: 'Find What You Need',
    description:
      'Search real listings nearby by keyword, category, or Mumbai Metropolitan Region locality within your preferred radius.',
    icon: Search,
    badgeClass: 'bg-th-accent-soft text-th-accent-text border-th-accent-border'
  },
  {
    step: 'Step 2',
    title: 'Request, Pay & Receive',
    description:
      'Choose your rental dates, complete checkout with refundable deposit protection, and receive doorstep delivery verified by pickup OTP.',
    icon: Truck,
    badgeClass: 'bg-th-accent-soft text-th-accent-text border-th-accent-border'
  },
  {
    step: 'Step 3',
    title: 'Return & Get Deposit Back',
    description:
      'Request a return when you finish using the item, complete the two-step return OTP handover, and receive your security deposit refund.',
    icon: RotateCcw,
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
  }
] as const;

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    selectedLocation,
    radiusKm,
    setRadiusKm,
    gpsStatus,
    gpsError,
    detectGpsLocation,
    clearLocation
  } = useLocationContext();

  const [searchTerm, setSearchTerm] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [outOfCoverage, setOutOfCoverage] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const fetchItems = useCallback(async () => {
    setIsLoading(true);
    setFetchError(null);
    try {
      const params = new URLSearchParams();
      if (selectedLocation) {
        if (!selectedLocation.inCoverage) {
          setItems([]);
          setOutOfCoverage(true);
          setIsLoading(false);
          return;
        }
        if (selectedLocation.lat !== null && selectedLocation.lng !== null) {
          params.append('lat', String(selectedLocation.lat));
          params.append('lng', String(selectedLocation.lng));
          params.append('radiusKm', String(radiusKm));
          params.append('sort', 'distance');
        } else {
          params.append('location', selectedLocation.label);
          params.append('radiusKm', String(radiusKm));
          params.append('sort', 'distance');
        }
      }

      const qs = params.toString();
      const res = await api.get<{ items: Item[]; outOfCoverage?: boolean }>(
        qs ? `/items?${qs}` : '/items'
      );
      setItems(res.items || []);
      setOutOfCoverage(Boolean(res.outOfCoverage));
    } catch (err) {
      console.error('Failed to load items:', err);
      setItems([]);
      setFetchError('Unable to load listings right now. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedLocation, radiusKm]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const buildExploreUrl = (overrides?: { category?: string; search?: string }) => {
    const params = new URLSearchParams();
    const effectiveSearch =
      overrides?.search !== undefined ? overrides.search.trim() : searchTerm.trim();
    if (effectiveSearch) params.append('search', effectiveSearch);
    if (overrides?.category) params.append('category', overrides.category);

    if (selectedLocation) {
      params.append('location', selectedLocation.label);
      if (
        selectedLocation.lat !== null &&
        selectedLocation.lng !== null &&
        selectedLocation.inCoverage
      ) {
        params.append('lat', String(selectedLocation.lat));
        params.append('lng', String(selectedLocation.lng));
        params.append('radiusKm', String(radiusKm));
      }
    }

    const qs = params.toString();
    return qs ? `/explore?${qs}` : '/explore';
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(buildExploreUrl());
  };

  return (
    <div className="min-h-screen bg-th-canvas text-th-text pb-16 sm:pb-24">
      {/* Hero Section */}
      <section className="relative bg-gradient-to-b from-th-surface via-th-accent-soft/40 to-th-canvas border-b border-th-border pt-10 sm:pt-14 pb-12 sm:pb-16 px-4 sm:px-6 lg:px-10">
        <div className="max-w-5xl mx-auto text-center space-y-6">
          {/* Brand & Tagline Pill */}
          <div className="inline-flex flex-wrap items-center justify-center gap-2 px-4 py-1.5 rounded-full bg-th-surface border border-th-accent-border shadow-sm text-xs">
            <span className="inline-flex items-center gap-1.5 font-heading font-extrabold text-th-accent-text">
              <span className="w-2 h-2 rounded-full bg-th-accent" />
              NeedLoop
            </span>
            <span className="text-th-border-strong" aria-hidden="true">
              ·
            </span>
            <span className="font-semibold text-th-text-secondary">
              Rent what you need. Share what you own.
            </span>
          </div>

          {/* Headline */}
          <div className="space-y-3.5 max-w-3xl mx-auto">
            <h1 className="font-heading font-extrabold text-3xl sm:text-5xl text-th-text tracking-tight leading-[1.14]">
              Borrow everyday items nearby,{' '}
              <span className="text-th-accent-text">only when you need them.</span>
            </h1>
            <p className="text-sm sm:text-base text-th-text-secondary max-w-2xl mx-auto leading-relaxed">
              Skip buying items for temporary use. Rent verified gear from neighbors across Mumbai,
              Thane, Kalyan, Dombivli, Badlapur, Ambernath, Titwala, Shahad, Ulhasnagar, and Navi
              Mumbai.
            </p>
          </div>

          {/* Unified Search + Location Control */}
          <form
            onSubmit={handleSearchSubmit}
            className="max-w-3xl mx-auto bg-th-surface border border-th-border focus-within:border-th-accent focus-within:ring-4 focus-within:ring-th-accent/15 rounded-2xl p-2 shadow-card flex flex-col sm:flex-row items-stretch sm:items-center gap-2 transition-all"
          >
            <div className="w-full sm:w-auto shrink-0 flex justify-start">
              <LocationPicker align="left" />
            </div>

            <div className="hidden sm:block w-px h-7 bg-th-border shrink-0" aria-hidden="true" />

            <div className="relative flex-1 flex items-center min-w-0 px-2 sm:px-1">
              <Search size={18} className="text-th-text-muted shrink-0" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search cameras, tools, calculators, umbrellas..."
                aria-label="Search items to borrow"
                className="w-full bg-transparent px-3 py-2 text-sm text-th-text placeholder-th-text-muted focus:outline-none min-w-0"
              />
            </div>

            <button
              type="submit"
              className="w-full sm:w-auto px-5 py-2.5 bg-th-accent hover:bg-th-accent-hover text-white font-heading font-semibold text-sm rounded-xl transition-all shadow-sm cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
            >
              <span>Search</span>
              <ArrowRight size={15} />
            </button>
          </form>

          {/* GPS, Radius Quick Bar, and Primary CTAs */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-1">
            <button
              type="button"
              onClick={() => detectGpsLocation()}
              disabled={gpsStatus === 'requesting'}
              className="px-4 py-2.5 rounded-xl bg-th-surface hover:bg-th-elevated border border-th-border text-th-text-secondary hover:text-th-accent-text hover:border-th-accent-border text-xs sm:text-sm font-semibold transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Navigation
                size={14}
                className={`text-th-accent-text ${gpsStatus === 'requesting' ? 'animate-pulse' : ''}`}
              />
              <span>{gpsStatus === 'requesting' ? 'Detecting GPS...' : 'Use My GPS'}</span>
            </button>

            <Link
              to={buildExploreUrl({ search: '' })}
              className="px-5 py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white text-xs sm:text-sm font-semibold transition-all shadow-sm flex items-center gap-2"
            >
              <Compass size={15} />
              <span>Explore Items</span>
            </Link>

            <Link
              to="/lend"
              className="px-4 py-2.5 rounded-xl bg-th-surface hover:bg-th-accent-soft border border-th-border hover:border-th-accent-border text-th-text-secondary hover:text-th-accent-text text-xs sm:text-sm font-semibold transition-all shadow-sm flex items-center gap-1.5"
            >
              <PlusCircle size={15} className="text-th-accent-text" />
              <span>List Your Item</span>
            </Link>
          </div>

          {/* Active Location + Radius Summary Pill (when inside MMR coverage) */}
          {selectedLocation && selectedLocation.inCoverage && (
            <div className="inline-flex flex-wrap items-center justify-center gap-2 px-3.5 py-2 rounded-2xl bg-th-surface border border-th-border shadow-sm text-xs text-th-text-secondary">
              <span className="inline-flex items-center gap-1 font-semibold text-th-accent-text">
                <MapPin size={13} />
                {selectedLocation.label}
              </span>
              <span className="text-th-border-strong" aria-hidden="true">
                ·
              </span>
              <span className="font-medium text-th-text-muted">Radius:</span>
              <div className="flex flex-wrap items-center gap-1">
                {RADIUS_OPTIONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRadiusKm(r)}
                    className={`px-2 py-0.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      radiusKm === r
                        ? 'bg-th-accent text-white shadow-sm'
                        : 'text-th-text-secondary hover:bg-th-elevated hover:text-th-text'
                    }`}
                  >
                    {r} km
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={clearLocation}
                className="ml-1 text-xs font-medium text-th-text-muted hover:text-rose-600 dark:hover:text-rose-400 underline underline-offset-2 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

          {gpsError && (
            <div
              role="alert"
              className="max-w-xl mx-auto px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-xs sm:text-sm text-rose-700 dark:text-rose-300 flex items-center justify-center gap-2 text-left"
            >
              <AlertCircle size={16} className="shrink-0" />
              <span>{gpsError}</span>
            </div>
          )}
        </div>
      </section>

      {/* Main Content Container */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-14 sm:space-y-16 pt-10 sm:pt-12">
        {/* Quick Categories */}
        <section aria-labelledby="categories-heading" className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2
                id="categories-heading"
                className="font-heading font-bold text-xl sm:text-2xl text-th-text"
              >
                Quick Categories
              </h2>
              <p className="text-xs sm:text-sm text-th-text-muted mt-0.5">
                Jump straight to the gear you need.
              </p>
            </div>

            <Link
              to="/explore"
              className="text-xs sm:text-sm text-th-accent-text hover:underline font-semibold inline-flex items-center gap-1 transition-colors self-start sm:self-auto"
            >
              <span>Browse all categories</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {ITEM_CATEGORIES.map((category) => {
              const Icon = CATEGORY_ICON_MAP[category] || Package;
              return (
                <Link
                  key={category}
                  to={buildExploreUrl({ category, search: '' })}
                  className="group bg-th-surface border border-th-border hover:border-th-accent-border rounded-2xl p-3.5 shadow-card hover:shadow-card-hover transition-all flex items-center gap-3 min-w-0"
                >
                  <div className="w-9 h-9 rounded-xl bg-th-accent-soft text-th-accent-text group-hover:bg-th-accent group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                    <Icon size={17} />
                  </div>
                  <span className="text-xs sm:text-sm font-semibold text-th-text group-hover:text-th-accent-text leading-snug line-clamp-2 min-w-0">
                    {category}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Available Items Section */}
        <section aria-labelledby="available-items-heading" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-th-border pb-4">
            <div>
              <h2
                id="available-items-heading"
                className="font-heading font-bold text-xl sm:text-2xl text-th-text"
              >
                {selectedLocation ? `Nearby Items · ${selectedLocation.label}` : 'Available Items'}
              </h2>
              <p className="text-xs sm:text-sm text-th-text-muted mt-0.5">
                {selectedLocation && selectedLocation.inCoverage
                  ? `Showing available listings within ${radiusKm} km, sorted by nearest distance`
                  : 'Genuine items listed by community members on NeedLoop'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {selectedLocation && selectedLocation.inCoverage && (
                <div className="flex flex-wrap items-center gap-1 bg-th-surface p-1 rounded-xl border border-th-border shadow-sm text-xs">
                  <span className="text-th-text-muted pl-2 pr-1 font-medium">Radius:</span>
                  {RADIUS_OPTIONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRadiusKm(r)}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                        radiusKm === r
                          ? 'bg-th-accent text-white'
                          : 'text-th-text-secondary hover:bg-th-elevated hover:text-th-text'
                      }`}
                    >
                      {r} km
                    </button>
                  ))}
                </div>
              )}

              <Link
                to={buildExploreUrl({ search: '' })}
                className="text-xs sm:text-sm text-th-accent-text hover:underline font-semibold inline-flex items-center gap-1 transition-colors"
              >
                <span>View all items</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>

          {/* Loading Skeletons */}
          {isLoading ? (
            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
              aria-label="Loading available items"
            >
              {[1, 2, 3, 4].map((skeleton) => (
                <div
                  key={skeleton}
                  className="bg-th-surface border border-th-border rounded-2xl overflow-hidden shadow-card animate-pulse flex flex-col"
                >
                  <div className="aspect-[4/3] w-full bg-th-elevated" />
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <div className="w-5 h-5 rounded-full bg-th-elevated" />
                      <div className="h-3 w-24 rounded bg-th-elevated" />
                    </div>
                    <div className="h-5 w-3/4 rounded bg-th-elevated" />
                    <div className="h-12 w-full rounded-xl bg-th-elevated/70" />
                    <div className="pt-2 border-t border-th-border flex gap-2">
                      <div className="h-8 flex-1 rounded-xl bg-th-elevated" />
                      <div className="h-8 flex-1 rounded-xl bg-th-accent-soft" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : fetchError ? (
            <div className="p-8 sm:p-10 text-center rounded-3xl bg-th-surface border border-rose-200 dark:border-rose-500/35 shadow-card space-y-3 max-w-lg mx-auto">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 mx-auto flex items-center justify-center">
                <AlertCircle size={22} />
              </div>
              <h3 className="font-heading font-bold text-base sm:text-lg text-th-text">
                Could Not Load Listings
              </h3>
              <p className="text-xs sm:text-sm text-th-text-secondary leading-relaxed">{fetchError}</p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={fetchItems}
                  className="px-4 py-2 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw size={14} />
                  <span>Try Again</span>
                </button>
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="p-8 sm:p-12 text-center rounded-3xl bg-th-surface border border-th-border shadow-card space-y-4 max-w-lg mx-auto">
              <div
                className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center ${
                  outOfCoverage
                    ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-th-accent-soft text-th-accent-text'
                }`}
              >
                {outOfCoverage ? <AlertCircle size={24} /> : <PackageCheck size={24} />}
              </div>
              <div className="space-y-1.5">
                <h3 className="font-heading font-bold text-base sm:text-lg text-th-text">
                  {outOfCoverage ? 'Outside Supported Coverage' : 'No items available nearby yet'}
                </h3>
                <p className="text-xs sm:text-sm text-th-text-secondary leading-relaxed">
                  {outOfCoverage
                    ? 'NeedLoop currently supports Mumbai Metropolitan Region (MMR) cities and localities. Please select a supported MMR location to browse items.'
                    : selectedLocation
                      ? `No listings with coordinates within ${radiusKm} km of ${selectedLocation.label}. Try expanding your radius or clearing the location filter.`
                      : 'No items are currently listed. Share an item you own or check back soon!'}
                </p>
              </div>
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
                {selectedLocation && selectedLocation.inCoverage && radiusKm < 25 && (
                  <button
                    type="button"
                    onClick={() => setRadiusKm(25)}
                    className="px-4 py-2 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
                  >
                    Expand to 25 km
                  </button>
                )}
                {selectedLocation && (
                  <button
                    type="button"
                    onClick={clearLocation}
                    className="px-4 py-2 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text-secondary hover:text-th-text text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
                  >
                    Clear Location
                  </button>
                )}
                <Link
                  to="/lend"
                  className="px-4 py-2 rounded-xl bg-th-surface border border-th-border hover:border-th-accent-border text-th-accent-text text-xs sm:text-sm font-semibold transition-colors"
                >
                  List Your Item
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {items.slice(0, 8).map((item) => (
                <ItemCard key={item._id} item={item} />
              ))}
            </div>
          )}
        </section>

        {/* How NeedLoop Works */}
        <section aria-labelledby="how-it-works-heading">
          <div className="p-6 sm:p-10 rounded-3xl bg-th-surface border border-th-border shadow-card space-y-8">
            <div className="text-center max-w-xl mx-auto space-y-2">
              <span className="inline-block px-3 py-1 rounded-full bg-th-accent-soft text-th-accent-text text-xs font-semibold">
                Simple Borrowing Process
              </span>
              <h2
                id="how-it-works-heading"
                className="font-heading font-extrabold text-xl sm:text-2xl text-th-text"
              >
                How NeedLoop Works
              </h2>
              <p className="text-xs sm:text-sm text-th-text-secondary">
                Borrow what you need in three clear steps with local delivery and refundable
                deposits.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {HOW_IT_WORKS_STEPS.map(({ step, title, description, icon: StepIcon, badgeClass }) => (
                <div
                  key={step}
                  className="p-5 sm:p-6 rounded-2xl bg-th-elevated/60 border border-th-border space-y-3 text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center ${badgeClass}`}
                    >
                      <StepIcon size={18} />
                    </div>
                    <span className="text-xs font-mono font-semibold uppercase tracking-wider text-th-text-muted">
                      {step}
                    </span>
                  </div>
                  <h3 className="font-heading font-bold text-base text-th-text">{title}</h3>
                  <p className="text-xs sm:text-sm text-th-text-secondary leading-relaxed">
                    {description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
