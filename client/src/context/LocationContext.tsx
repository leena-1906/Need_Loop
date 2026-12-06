import React, { createContext, useContext, useState, useCallback } from 'react';
import {
  DEFAULT_RADIUS_KM,
  MmrLocation,
  findMmrLocation,
  findNearestMmrLocation,
  isWithinMmrCoverage
} from '../utils/locations';

export interface ActiveLocation {
  label: string;
  city: string;
  lat: number | null;
  lng: number | null;
  source: 'gps' | 'manual';
  inCoverage: boolean;
}

export type GpsStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'unsupported' | 'out_of_coverage';

interface LocationContextType {
  selectedLocation: ActiveLocation | null;
  radiusKm: number;
  gpsStatus: GpsStatus;
  gpsError: string | null;
  setRadiusKm: (km: number) => void;
  detectGpsLocation: (onSuccess?: (loc: ActiveLocation) => void) => void;
  selectManualLocation: (loc: MmrLocation) => ActiveLocation;
  selectLocationByName: (name: string) => ActiveLocation;
  clearLocation: () => void;
}

const LocationContext = createContext<LocationContextType | undefined>(undefined);

export const LocationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [selectedLocation, setSelectedLocation] = useState<ActiveLocation | null>(null);
  const [radiusKm, setRadiusKmState] = useState<number>(DEFAULT_RADIUS_KM);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>('idle');
  const [gpsError, setGpsError] = useState<string | null>(null);

  const setRadiusKm = useCallback((km: number) => {
    if (Number.isFinite(km) && km > 0) {
      setRadiusKmState(km);
    }
  }, []);

  const selectManualLocation = useCallback((loc: MmrLocation): ActiveLocation => {
    const active: ActiveLocation = {
      label: loc.label,
      city: loc.city,
      lat: loc.lat,
      lng: loc.lng,
      source: 'manual',
      inCoverage: true
    };
    setSelectedLocation(active);
    setGpsStatus('idle');
    setGpsError(null);
    return active;
  }, []);

  const selectLocationByName = useCallback((name: string): ActiveLocation => {
    const matched = findMmrLocation(name);
    if (matched) {
      return selectManualLocation(matched);
    }
    const outOfCoverageLoc: ActiveLocation = {
      label: name.trim(),
      city: name.trim(),
      lat: null,
      lng: null,
      source: 'manual',
      inCoverage: false
    };
    setSelectedLocation(outOfCoverageLoc);
    setGpsStatus('idle');
    setGpsError(
      `"${name.trim()}" is outside our supported Mumbai Metropolitan Region (MMR) coverage. Please select an MMR city or locality.`
    );
    return outOfCoverageLoc;
  }, [selectManualLocation]);

  const detectGpsLocation = useCallback((onSuccess?: (loc: ActiveLocation) => void) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('unsupported');
      setGpsError('Browser GPS is not available. Please select your MMR city or locality manually.');
      return;
    }

    setGpsStatus('requesting');
    setGpsError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Math.round(position.coords.latitude * 100000) / 100000;
        const lng = Math.round(position.coords.longitude * 100000) / 100000;

        if (!isWithinMmrCoverage(lat, lng)) {
          setGpsStatus('out_of_coverage');
          setSelectedLocation({
            label: `GPS (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
            city: 'Outside MMR',
            lat,
            lng,
            source: 'gps',
            inCoverage: false
          });
          setGpsError(
            'Your current GPS location is outside our Mumbai Metropolitan Region (MMR) coverage. You can select a supported MMR city or locality manually.'
          );
          return;
        }

        const nearest = findNearestMmrLocation(lat, lng);
        const active: ActiveLocation = {
          label: nearest ? `Near ${nearest.label} (GPS)` : 'Current Location (GPS)',
          city: nearest?.city || 'MMR',
          lat,
          lng,
          source: 'gps',
          inCoverage: true
        };
        setSelectedLocation(active);
        setGpsStatus('granted');
        setGpsError(null);
        if (onSuccess) onSuccess(active);
      },
      (err) => {
        setGpsStatus('denied');
        const reason =
          err.code === 1
            ? 'GPS permission was denied. Please choose your MMR city or locality manually.'
            : 'Unable to detect GPS coordinates right now. Please select your MMR location manually.';
        setGpsError(reason);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  }, []);

  const clearLocation = useCallback(() => {
    setSelectedLocation(null);
    setGpsStatus('idle');
    setGpsError(null);
  }, []);

  return (
    <LocationContext.Provider
      value={{
        selectedLocation,
        radiusKm,
        gpsStatus,
        gpsError,
        setRadiusKm,
        detectGpsLocation,
        selectManualLocation,
        selectLocationByName,
        clearLocation
      }}
    >
      {children}
    </LocationContext.Provider>
  );
};

export const useLocationContext = () => {
  const ctx = useContext(LocationContext);
  if (!ctx) {
    throw new Error('useLocationContext must be used within a LocationProvider');
  }
  return ctx;
};
