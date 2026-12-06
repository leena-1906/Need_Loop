import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Search,
  ShieldCheck,
  PackageCheck,
  Navigation,
  AlertCircle,
  SlidersHorizontal,
  X,
  RefreshCw,
  MapPin,
  RotateCcw,
  Check
} from 'lucide-react';
import { api } from '../services/api';
import { Item } from '../types';
import { ItemCard } from '../components/common/ItemCard';
import { LocationPicker } from '../components/common/LocationPicker';
import { useLocationContext, ActiveLocation } from '../context/LocationContext';
import { RADIUS_OPTIONS } from '../utils/locations';
import { ITEM_CATEGORIES } from '../utils/categories';

const CONDITION_OPTIONS = ['All', 'Like New', 'Excellent', 'Good'] as const;

const PRICE_PRESETS = [
  { label: 'Any Price', value: '' },
  { label: 'Up to ₹100 / day', value: '100' },
  { label: 'Up to ₹250 / day', value: '250' },
  { label: 'Up to ₹500 / day', value: '500' }
] as const;

const VALID_SORTS = new Set(['distance', 'newest', 'price_low', 'popular']);

export const ExplorePage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    selectedLocation,
    radiusKm,
    setRadiusKm,
    gpsStatus,
    gpsError,
    detectGpsLocation,
    selectLocationByName,
    clearLocation
  } = useLocationContext();

  // Read URL query state cleanly
  const urlCategory = searchParams.get('category') || 'All';
  const urlSearch = searchParams.get('search') || '';
  const urlCondition = searchParams.get('condition') || 'All';
  const urlMaxPrice = searchParams.get('maxPrice') || '';
  const urlLocation = searchParams.get('location') || '';
  const urlRadius = searchParams.get('radiusKm') || '';
  const rawUrlSort = searchParams.get('sort') || '';

  const defaultSort = selectedLocation?.inCoverage ? 'distance' : 'newest';
  const activeSort = VALID_SORTS.has(rawUrlSort)
    ? rawUrlSort === 'distance' && !selectedLocation?.inCoverage
      ? 'newest'
      : rawUrlSort
    : defaultSort;

  const [searchInput, setSearchInput] = useState<string>(urlSearch);
  const [items, setItems] = useState<Item[]>([]);
  const [outOfCoverage, setOutOfCoverage] = useState(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const requestSeqRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedLocationRef = useRef(selectedLocation);
  selectedLocationRef.current = selectedLocation;

  const categories = useMemo(() => ['All', ...ITEM_CATEGORIES], []);

  const updateUrlParams = useCallback(
    (mutator: (params: URLSearchParams) => void, options?: { replace?: boolean }) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          mutator(next);
          return next;
        },
        options ? { replace: options.replace } : undefined
      );
    },
    [setSearchParams]
  );

  // Sync external URL search / location / radius changes (Navbar, LandingPage, Back/Forward)
  useEffect(() => {
    setSearchInput(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    if (urlRadius) {
      const parsedR = parseFloat(urlRadius);
      if (Number.isFinite(parsedR) && parsedR > 0) {
        setRadiusKm(parsedR);
      }
    }
  }, [urlRadius, setRadiusKm]);

  useEffect(() => {
    if (
      urlLocation &&
      (!selectedLocationRef.current || selectedLocationRef.current.label !== urlLocation)
    ) {
      selectLocationByName(urlLocation);
    }
  }, [urlLocation, selectLocationByName]);

  // Debounced search -> URL sync (avoids duplicate requests per keystroke)
  useEffect(() => {
    const trimmedInput = searchInput.trim();
    const trimmedUrl = urlSearch.trim();
    if (trimmedInput === trimmedUrl) return;

    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      updateUrlParams(
        (next) => {
          if (trimmedInput) next.set('search', trimmedInput);
          else next.delete('search');
        },
        { replace: true }
      );
    }, 350);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [searchInput, urlSearch, updateUrlParams]);

  // Close mobile filter drawer on Escape
  useEffect(() => {
    if (!mobileFiltersOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileFiltersOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileFiltersOpen]);

  const fetchItems = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setIsLoading(true);
    setFetchError(null);

    try {
      if (selectedLocation && !selectedLocation.inCoverage) {
        if (seq !== requestSeqRef.current) return;
        setItems([]);
        setOutOfCoverage(true);
        setIsLoading(false);
        return;
      }

      const params = new URLSearchParams();
      if (urlCategory !== 'All') params.append('category', urlCategory);
      if (urlCondition !== 'All') params.append('condition', urlCondition);
      if (urlSearch.trim()) params.append('search', urlSearch.trim());

      if (selectedLocation && selectedLocation.inCoverage) {
        if (selectedLocation.lat !== null && selectedLocation.lng !== null) {
          params.append('lat', String(selectedLocation.lat));
          params.append('lng', String(selectedLocation.lng));
          params.append('radiusKm', String(radiusKm));
        } else {
          params.append('location', selectedLocation.label);
          params.append('radiusKm', String(radiusKm));
        }
        params.append('sort', activeSort || 'distance');
      } else if (activeSort && activeSort !== 'distance') {
        params.append('sort', activeSort);
      }

      const qs = params.toString();
      const res = await api.get<{ items: Item[]; total: number; outOfCoverage?: boolean }>(
        qs ? `/items?${qs}` : '/items'
      );

      if (seq !== requestSeqRef.current) return;
      setItems(res.items || []);
      setOutOfCoverage(Boolean(res.outOfCoverage));
    } catch (err: any) {
      if (seq !== requestSeqRef.current) return;
      console.error('Failed to fetch items:', err);
      setItems([]);
      setFetchError(err?.message || 'Unable to load marketplace items right now.');
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [selectedLocation, radiusKm, urlCategory, urlCondition, urlSearch, activeSort]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  // Apply real-data max daily price filter locally across returned listings
  const parsedMaxPrice = useMemo(() => {
    if (!urlMaxPrice.trim()) return null;
    const val = Number(urlMaxPrice);
    return Number.isFinite(val) && val >= 0 ? val : null;
  }, [urlMaxPrice]);

  const displayedItems = useMemo(() => {
    if (parsedMaxPrice === null) return items;
    return items.filter((item) => (item.rentalPricePerDay || 0) <= parsedMaxPrice);
  }, [items, parsedMaxPrice]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const trimmed = searchInput.trim();
    updateUrlParams((next) => {
      if (trimmed) next.set('search', trimmed);
      else next.delete('search');
    });
  };

  const handleClearSearch = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setSearchInput('');
    updateUrlParams((next) => {
      next.delete('search');
    });
  };

  const handleCategoryChange = (category: string) => {
    updateUrlParams((next) => {
      if (category === 'All') next.delete('category');
      else next.set('category', category);
    });
  };

  const handleConditionChange = (condition: string) => {
    updateUrlParams((next) => {
      if (condition === 'All') next.delete('condition');
      else next.set('condition', condition);
    });
  };

  const handleMaxPriceChange = (val: string) => {
    updateUrlParams((next) => {
      if (!val.trim()) next.delete('maxPrice');
      else next.set('maxPrice', val.trim());
    });
  };

  const handleSortChange = (nextSort: string) => {
    updateUrlParams((next) => {
      if (!nextSort) next.delete('sort');
      else next.set('sort', nextSort);
    });
  };

  const handleLocationPickerChange = (loc: ActiveLocation | null) => {
    updateUrlParams((next) => {
      if (loc) {
        next.set('location', loc.label);
        next.set('radiusKm', String(radiusKm));
      } else {
        next.delete('location');
        next.delete('radiusKm');
        if (next.get('sort') === 'distance') {
          next.delete('sort');
        }
      }
    });
  };

  const handleRadiusSelect = (km: number) => {
    setRadiusKm(km);
    if (selectedLocation) {
      updateUrlParams((next) => {
        next.set('radiusKm', String(km));
      });
    }
  };

  const handleClearLocation = () => {
    clearLocation();
    updateUrlParams((next) => {
      next.delete('location');
      next.delete('radiusKm');
      if (next.get('sort') === 'distance') {
        next.delete('sort');
      }
    });
  };

  const handleClearAllFilters = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setSearchInput('');
    clearLocation();
    setSearchParams(new URLSearchParams());
  };

  const activeFilterCount =
    (urlCategory !== 'All' ? 1 : 0) +
    (urlCondition !== 'All' ? 1 : 0) +
    (parsedMaxPrice !== null ? 1 : 0) +
    (urlSearch.trim() ? 1 : 0) +
    (selectedLocation ? 1 : 0);

  const filterPanelContent = (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-heading font-bold text-sm text-th-text flex items-center gap-2">
          <SlidersHorizontal size={15} className="text-th-accent-text" />
          <span>Filters</span>
        </h2>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={handleClearAllFilters}
            className="text-xs font-semibold text-th-accent-text hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw size={12} />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Category Filter */}
      <div className="space-y-2 border-t border-th-border pt-4">
        <p className="text-xs font-semibold text-th-text-secondary">Category</p>
        <div className="space-y-1 max-h-64 overflow-y-auto pr-1">
          {categories.map((cat) => {
            const active = urlCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => handleCategoryChange(cat)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-th-accent text-white font-semibold shadow-sm'
                    : 'text-th-text-secondary hover:bg-th-elevated hover:text-th-text'
                }`}
              >
                <span className="truncate">{cat === 'All' ? 'All Categories' : cat}</span>
                {active && <Check size={13} className="shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Item Condition Filter */}
      <div className="space-y-2 border-t border-th-border pt-4">
        <p className="text-xs font-semibold text-th-text-secondary">Item Condition</p>
        <div className="grid grid-cols-2 gap-1.5">
          {CONDITION_OPTIONS.map((cond) => {
            const active = urlCondition === cond;
            return (
              <button
                key={cond}
                type="button"
                onClick={() => handleConditionChange(cond)}
                className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                  active
                    ? 'bg-th-accent-soft border-th-accent text-th-accent-text font-semibold'
                    : 'bg-th-elevated/50 hover:bg-th-elevated border-th-border text-th-text-secondary hover:text-th-text'
                }`}
              >
                {cond === 'All' ? 'Any' : cond}
              </button>
            );
          })}
        </div>
      </div>

      {/* Max Daily Price Filter */}
      <div className="space-y-2.5 border-t border-th-border pt-4">
        <label htmlFor="explore-max-price" className="block text-xs font-semibold text-th-text-secondary">
          Max Daily Rental Price (₹)
        </label>
        <div className="space-y-1.5">
          {PRICE_PRESETS.map((preset) => {
            const active = (urlMaxPrice || '') === preset.value;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleMaxPriceChange(preset.value)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs border transition-all cursor-pointer ${
                  active
                    ? 'bg-th-accent-soft border-th-accent text-th-accent-text font-semibold'
                    : 'bg-th-elevated/40 hover:bg-th-elevated border-th-border text-th-text-secondary hover:text-th-text'
                }`}
              >
                <span>{preset.label}</span>
                {active && <Check size={12} />}
              </button>
            );
          })}
        </div>

        <div className="relative pt-1">
          <span className="absolute left-3 top-[calc(50%+2px)] -translate-y-1/2 text-xs text-th-text-muted font-mono">
            ₹
          </span>
          <input
            id="explore-max-price"
            type="number"
            min="0"
            step="10"
            value={urlMaxPrice}
            onChange={(e) => handleMaxPriceChange(e.target.value)}
            placeholder="Custom max ₹/day"
            className="w-full pl-7 pr-8 py-2 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
          />
          {urlMaxPrice && (
            <button
              type="button"
              onClick={() => handleMaxPriceChange('')}
              aria-label="Clear price filter"
              className="absolute right-2.5 top-[calc(50%+2px)] -translate-y-1/2 text-th-text-muted hover:text-th-text cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Location Radius Selector */}
      <div className="space-y-2 border-t border-th-border pt-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-th-text-secondary">Search Radius</p>
          {selectedLocation?.inCoverage && (
            <span className="text-[11px] font-mono text-th-accent-text font-semibold">
              {radiusKm} km
            </span>
          )}
        </div>

        {selectedLocation && selectedLocation.inCoverage ? (
          <div className="flex flex-wrap gap-1.5">
            {RADIUS_OPTIONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => handleRadiusSelect(r)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  radiusKm === r
                    ? 'bg-th-accent text-white border-th-accent'
                    : 'bg-th-elevated/50 hover:bg-th-elevated border-th-border text-th-text-secondary hover:text-th-text'
                }`}
              >
                {r} km
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-th-text-muted leading-relaxed">
            Select an MMR locality or use GPS above to filter listings by distance radius.
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 animate-fadeIn pb-16">
      {/* Top Marketplace Header */}
      <div className="bg-th-surface border border-th-border rounded-3xl p-5 sm:p-7 shadow-card space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-th-accent-text">
              Mumbai Metropolitan Region Marketplace
            </span>
            <h1 className="font-heading font-extrabold text-2xl sm:text-3xl text-th-text">
              Explore Items Nearby
            </h1>
            <p className="text-xs sm:text-sm text-th-text-secondary max-w-2xl">
              Search verified rentals across Mumbai, Thane, Kalyan, Dombivli, Navi Mumbai, and surrounding MMR areas.
            </p>
          </div>

          {/* Location Discovery Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => detectGpsLocation((loc) => handleLocationPickerChange(loc))}
              disabled={gpsStatus === 'requesting'}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-th-accent-soft hover:opacity-90 border border-th-accent-border text-xs font-semibold text-th-accent-text cursor-pointer disabled:opacity-60 transition-all"
            >
              <Navigation size={13} className={gpsStatus === 'requesting' ? 'animate-pulse' : ''} />
              <span>{gpsStatus === 'requesting' ? 'Detecting GPS...' : 'Use My GPS'}</span>
            </button>

            <LocationPicker align="left" onLocationChange={handleLocationPickerChange} />
          </div>
        </div>

        {/* Search, Sort & Mobile Filter Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <form onSubmit={handleSearchSubmit} className="md:col-span-7 lg:col-span-8 relative flex items-center">
            <Search size={17} className="absolute left-3.5 text-th-text-muted pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search rental items"
              placeholder="Search cameras, tools, calculators, umbrellas..."
              className="w-full pl-10 pr-28 py-2.5 sm:py-3 bg-th-elevated/70 border border-th-border rounded-xl text-sm text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent focus:bg-th-surface transition-all"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear search query"
                className="absolute right-[5.25rem] p-1 rounded-lg text-th-text-muted hover:text-th-text hover:bg-th-subtle cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
            <button
              type="submit"
              className="absolute right-1.5 px-3.5 py-1.5 rounded-lg bg-th-accent hover:bg-th-accent-hover text-white text-xs font-bold font-heading transition-all shadow-sm cursor-pointer"
            >
              Search
            </button>
          </form>

          <div className="md:col-span-5 lg:col-span-4 flex items-center gap-2">
            <select
              value={activeSort}
              onChange={(e) => handleSortChange(e.target.value)}
              aria-label="Sort listings"
              className="flex-1 py-2.5 sm:py-3 px-3.5 bg-th-elevated/70 border border-th-border rounded-xl text-xs font-medium text-th-text focus:outline-none focus:border-th-accent cursor-pointer"
            >
              {selectedLocation?.inCoverage && (
                <option value="distance">Nearest Distance First</option>
              )}
              <option value="newest">Recently Listed</option>
              <option value="price_low">Price: Low to High</option>
              <option value="popular">Most Popular</option>
            </select>

            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              aria-expanded={mobileFiltersOpen}
              className="lg:hidden inline-flex items-center gap-1.5 px-3.5 py-2.5 sm:py-3 rounded-xl bg-th-elevated border border-th-border hover:border-th-accent-border text-xs font-semibold text-th-text cursor-pointer shrink-0"
            >
              <SlidersHorizontal size={14} className="text-th-accent-text" />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-th-accent text-white text-[10px] font-bold">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* GPS Error Alert */}
        {gpsError && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
          >
            <AlertCircle size={15} className="shrink-0" />
            <span>{gpsError}</span>
          </div>
        )}
      </div>

      {/* Quick Mobile/Tablet Category Pills */}
      <div className="lg:hidden flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {categories.map((cat) => {
          const isSelected = urlCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => handleCategoryChange(cat)}
              className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap transition-all cursor-pointer border ${
                isSelected
                  ? 'bg-th-accent border-th-accent text-white font-bold shadow-sm'
                  : 'bg-th-surface border-th-border text-th-text-secondary hover:text-th-text hover:border-th-accent-border'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Main Responsive Marketplace Grid: Filter Sidebar + Results */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7 items-start">
        {/* Desktop Sticky Filter Sidebar */}
        <aside
          aria-label="Marketplace filters"
          className="hidden lg:block lg:col-span-3 sticky top-20 bg-th-surface border border-th-border rounded-2xl p-5 shadow-card"
        >
          {filterPanelContent}
        </aside>

        {/* Results Pane */}
        <div className="lg:col-span-9 space-y-5 min-w-0">
          {/* Active Filter Indicators & Result Summary Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-2">
              <p className="text-xs sm:text-sm text-th-text-secondary">
                {isLoading ? (
                  <span>Finding available listings...</span>
                ) : (
                  <>
                    Showing <span className="text-th-text font-bold">{displayedItems.length}</span>{' '}
                    {displayedItems.length === 1 ? 'listing' : 'listings'}
                    {selectedLocation && selectedLocation.inCoverage
                      ? ` within ${radiusKm} km of ${selectedLocation.label}`
                      : ''}
                  </>
                )}
              </p>

              {/* Active Filter Chips */}
              {activeFilterCount > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {urlSearch.trim() && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-th-accent-soft border border-th-accent-border text-[11px] font-semibold text-th-accent-text cursor-pointer hover:opacity-85"
                    >
                      <span>Search: "{urlSearch.trim()}"</span>
                      <X size={11} />
                    </button>
                  )}

                  {urlCategory !== 'All' && (
                    <button
                      type="button"
                      onClick={() => handleCategoryChange('All')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-th-accent-soft border border-th-accent-border text-[11px] font-semibold text-th-accent-text cursor-pointer hover:opacity-85"
                    >
                      <span>{urlCategory}</span>
                      <X size={11} />
                    </button>
                  )}

                  {urlCondition !== 'All' && (
                    <button
                      type="button"
                      onClick={() => handleConditionChange('All')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-th-accent-soft border border-th-accent-border text-[11px] font-semibold text-th-accent-text cursor-pointer hover:opacity-85"
                    >
                      <span>Condition: {urlCondition}</span>
                      <X size={11} />
                    </button>
                  )}

                  {parsedMaxPrice !== null && (
                    <button
                      type="button"
                      onClick={() => handleMaxPriceChange('')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-th-accent-soft border border-th-accent-border text-[11px] font-semibold text-th-accent-text cursor-pointer hover:opacity-85"
                    >
                      <span>Max ₹{parsedMaxPrice}/day</span>
                      <X size={11} />
                    </button>
                  )}

                  {selectedLocation && (
                    <button
                      type="button"
                      onClick={handleClearLocation}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-th-accent-soft border border-th-accent-border text-[11px] font-semibold text-th-accent-text cursor-pointer hover:opacity-85"
                    >
                      <MapPin size={10} />
                      <span>
                        {selectedLocation.label}
                        {selectedLocation.inCoverage ? ` (${radiusKm} km)` : ''}
                      </span>
                      <X size={11} />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleClearAllFilters}
                    className="px-2 py-1 text-[11px] font-semibold text-th-text-muted hover:text-th-text underline underline-offset-2 cursor-pointer"
                  >
                    Clear all
                  </button>
                </div>
              )}
            </div>

            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1 self-start sm:self-center shrink-0">
              <ShieldCheck size={14} />
              <span>Refundable deposit protected</span>
            </span>
          </div>

          {/* Loading Skeleton Grid */}
          {isLoading ? (
            <div
              className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5"
              aria-label="Loading marketplace listings"
            >
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className="bg-th-surface border border-th-border rounded-2xl overflow-hidden shadow-card animate-pulse flex flex-col"
                >
                  <div className="aspect-[4/3] w-full bg-th-elevated" />
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="h-3 w-24 rounded bg-th-elevated" />
                      <div className="h-5 w-16 rounded-full bg-th-elevated" />
                    </div>
                    <div className="h-5 w-3/4 rounded bg-th-elevated" />
                    <div className="h-3.5 w-32 rounded bg-th-elevated" />
                    <div className="h-14 w-full rounded-xl bg-th-elevated/70" />
                    <div className="pt-2 border-t border-th-border flex gap-2">
                      <div className="h-9 flex-1 rounded-xl bg-th-elevated" />
                      <div className="h-9 flex-1 rounded-xl bg-th-accent-soft" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : fetchError ? (
            <div className="p-8 sm:p-10 text-center rounded-3xl bg-th-surface border border-rose-200 dark:border-rose-500/35 space-y-3.5 max-w-lg mx-auto shadow-card">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 mx-auto flex items-center justify-center">
                <AlertCircle size={24} />
              </div>
              <h3 className="font-heading font-bold text-lg text-th-text">
                Could Not Load Marketplace
              </h3>
              <p className="text-xs sm:text-sm text-th-text-secondary leading-relaxed">
                {fetchError}
              </p>
              <button
                type="button"
                onClick={fetchItems}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white text-xs font-semibold cursor-pointer"
              >
                <RefreshCw size={14} />
                <span>Try Again</span>
              </button>
            </div>
          ) : displayedItems.length === 0 ? (
            <div className="p-8 sm:p-12 text-center rounded-3xl bg-th-surface border border-th-border space-y-4 max-w-lg mx-auto shadow-card">
              <div
                className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center ${
                  outOfCoverage
                    ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-th-accent-soft text-th-accent-text'
                }`}
              >
                {outOfCoverage ? <AlertCircle size={26} /> : <PackageCheck size={26} />}
              </div>
              <div className="space-y-1.5">
                <h3 className="font-heading font-bold text-lg text-th-text">
                  {outOfCoverage
                    ? 'Area Outside MMR Coverage'
                    : items.length > 0 && parsedMaxPrice !== null
                      ? `No items under ₹${parsedMaxPrice} / day`
                      : 'No matching items found'}
                </h3>
                <p className="text-xs sm:text-sm text-th-text-secondary leading-relaxed">
                  {outOfCoverage
                    ? 'We currently support Mumbai, Thane, Kalyan, Dombivli, Badlapur, Ambernath, Titwala, Shahad, Ulhasnagar, and Navi Mumbai (including Bandra, Andheri, Borivali, and Vashi).'
                    : items.length > 0 && parsedMaxPrice !== null
                      ? `${items.length} ${items.length === 1 ? 'item matches' : 'items match'} your other filters above ₹${parsedMaxPrice}/day. Increase or clear your max price filter to see them.`
                      : selectedLocation
                        ? `No listings with coordinates were found within ${radiusKm} km of ${selectedLocation.label} matching your filters.`
                        : 'Try clearing or adjusting your search query, category, or condition filters.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {selectedLocation && selectedLocation.inCoverage && radiusKm < 25 && (
                  <button
                    type="button"
                    onClick={() => handleRadiusSelect(25)}
                    className="px-4 py-2 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white text-xs font-semibold cursor-pointer"
                  >
                    Expand Radius to 25 km
                  </button>
                )}
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllFilters}
                    className="px-4 py-2 rounded-xl bg-th-elevated hover:bg-th-subtle border border-th-border text-xs font-semibold text-th-text cursor-pointer"
                  >
                    Clear All Filters
                  </button>
                )}
                <Link
                  to="/lend"
                  className="px-4 py-2 rounded-xl bg-th-accent-soft hover:opacity-90 border border-th-accent-border text-th-accent-text text-xs font-bold font-heading"
                >
                  List Your Item
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {displayedItems.map((item) => (
                <ItemCard key={item._id} item={item} />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Accessible Mobile Filter Drawer */}
      {mobileFiltersOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Marketplace filters"
          className="lg:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileFiltersOpen(false);
          }}
        >
          <div className="w-full bg-th-surface border-t border-th-border rounded-t-3xl p-5 space-y-5 animate-scaleUp max-h-[85vh] overflow-y-auto shadow-2xl text-th-text">
            <div className="flex items-center justify-between pb-3 border-b border-th-border">
              <span className="font-heading font-bold text-base text-th-text">Filter Listings</span>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                aria-label="Close filter drawer"
                className="p-2 rounded-xl bg-th-elevated hover:bg-th-subtle text-th-text-secondary cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {filterPanelContent}

            <div className="pt-3 border-t border-th-border flex items-center gap-2">
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    handleClearAllFilters();
                    setMobileFiltersOpen(false);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-th-elevated border border-th-border text-xs font-semibold text-th-text cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-th-accent hover:bg-th-accent-hover text-white text-xs font-bold font-heading cursor-pointer"
              >
                Show {displayedItems.length} {displayedItems.length === 1 ? 'Result' : 'Results'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
