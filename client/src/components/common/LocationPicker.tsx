import React, { useState, useRef, useEffect } from 'react';
import { MapPin, Navigation, Search, X, ChevronDown, AlertCircle, Check } from 'lucide-react';
import { useLocationContext, ActiveLocation } from '../../context/LocationContext';
import { MmrLocation, searchMmrLocations } from '../../utils/locations';

interface LocationPickerProps {
  compact?: boolean;
  onLocationChange?: (loc: ActiveLocation | null) => void;
  align?: 'left' | 'right';
}

export const LocationPicker: React.FC<LocationPickerProps> = ({
  compact = false,
  onLocationChange,
  align = 'left'
}) => {
  const {
    selectedLocation,
    gpsStatus,
    gpsError,
    detectGpsLocation,
    selectManualLocation,
    selectLocationByName,
    clearLocation
  } = useLocationContext();

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const matches = searchMmrLocations(query);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleSelectMmr = (loc: MmrLocation) => {
    const active = selectManualLocation(loc);
    setQuery('');
    setIsOpen(false);
    if (onLocationChange) onLocationChange(active);
  };

  const handleManualQuerySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    const active = selectLocationByName(query.trim());
    setQuery('');
    if (active.inCoverage) {
      setIsOpen(false);
    }
    if (onLocationChange) onLocationChange(active);
  };

  const handleDetectGps = () => {
    detectGpsLocation((active) => {
      setIsOpen(false);
      if (onLocationChange) onLocationChange(active);
    });
  };

  const handleClear = () => {
    clearLocation();
    setQuery('');
    setIsOpen(false);
    if (onLocationChange) onLocationChange(null);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-label="Select MMR location or detect GPS"
        className={`flex items-center gap-2 rounded-xl bg-th-surface border transition-all group cursor-pointer text-left shadow-sm ${
          selectedLocation && !selectedLocation.inCoverage
            ? 'border-rose-400 dark:border-rose-500/50'
            : 'border-th-border hover:border-th-accent-border'
        } ${compact ? 'px-3 py-1.5' : 'px-3 py-2'}`}
        title="Detect GPS or search MMR city/locality"
      >
        <div
          className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
            selectedLocation && !selectedLocation.inCoverage
              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
              : 'bg-th-accent-soft text-th-accent-text'
          }`}
        >
          <MapPin size={13} />
        </div>
        <div className="leading-tight">
          {compact && (
            <p className="text-[10px] text-th-text-muted font-mono uppercase tracking-wider flex items-center gap-1">
              <span>{selectedLocation?.source === 'gps' ? 'GPS Location' : 'Location'}</span>
              <ChevronDown size={10} className="text-th-text-muted group-hover:text-th-accent-text" />
            </p>
          )}
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-th-text truncate max-w-[120px] sm:max-w-[170px]">
              {selectedLocation ? selectedLocation.label : 'Select Location'}
            </span>
            {!compact && <ChevronDown size={12} className="text-th-text-muted shrink-0" />}
          </div>
        </div>
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="MMR Location Discovery"
          className={`absolute top-12 ${
            align === 'right' ? 'right-0' : 'left-0'
          } w-72 max-w-[calc(100vw-2rem)] sm:w-80 bg-th-surface border border-th-border rounded-2xl shadow-xl p-3 z-50 space-y-2.5 animate-fadeIn text-th-text`}
        >
          <div className="flex items-center justify-between pb-1.5 border-b border-th-border">
            <span className="text-xs font-heading font-semibold text-th-text">
              MMR Location Discovery
            </span>
            {selectedLocation && (
              <button
                type="button"
                onClick={handleClear}
                className="text-[11px] text-th-text-muted hover:text-th-accent-text flex items-center gap-0.5 cursor-pointer"
              >
                <X size={11} />
                <span>Clear</span>
              </button>
            )}
          </div>

          {/* Detect Browser GPS */}
          <button
            type="button"
            onClick={handleDetectGps}
            disabled={gpsStatus === 'requesting'}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-th-accent-soft hover:opacity-90 border border-th-accent-border text-xs font-semibold text-th-accent-text transition-all cursor-pointer disabled:opacity-60"
          >
            <Navigation size={13} />
            <span>
              {gpsStatus === 'requesting' ? 'Detecting your GPS location...' : 'Use Current GPS Location'}
            </span>
          </button>

          {gpsError && (
            <div className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-600 dark:text-rose-300 flex items-start gap-1.5">
              <AlertCircle size={13} className="shrink-0 mt-0.5" />
              <span>{gpsError}</span>
            </div>
          )}

          {/* Manual City & Locality Search */}
          <form onSubmit={handleManualQuerySubmit} className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-th-text-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search MMR city or locality"
              placeholder="Search city or locality (e.g. Bandra, Kalyan, Vashi)..."
              className="w-full pl-8 pr-3 py-2 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent focus:bg-th-surface"
            />
          </form>

          {/* Approved MMR Options */}
          <div className="max-h-52 overflow-y-auto space-y-0.5 pr-1">
            {matches.length === 0 ? (
              <div className="p-2.5 text-center space-y-2">
                <p className="text-[11px] text-th-text-muted">
                  No MMR city or locality matches "{query}".
                </p>
                {query.trim() && (
                  <button
                    type="button"
                    onClick={handleManualQuerySubmit as any}
                    className="px-3 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-[11px] text-rose-600 dark:text-rose-300 border border-rose-500/30 cursor-pointer"
                  >
                    Check "{query.trim()}" coverage
                  </button>
                )}
              </div>
            ) : (
              matches.map((loc) => {
                const isSelected = selectedLocation?.label === loc.label;
                return (
                  <button
                    key={loc.key}
                    type="button"
                    onClick={() => handleSelectMmr(loc)}
                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-th-accent text-white font-semibold'
                        : 'text-th-text-secondary hover:bg-th-elevated hover:text-th-text'
                    }`}
                  >
                    <div>
                      <span className="font-medium">{loc.label}</span>
                      {loc.type === 'locality' && (
                        <span className={`ml-1.5 text-[10px] ${isSelected ? 'text-white/80' : 'text-th-text-muted'}`}>
                          ({loc.city})
                        </span>
                      )}
                    </div>
                    {isSelected && <Check size={13} />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
