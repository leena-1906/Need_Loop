export interface MmrLocation {
  key: string;
  label: string;
  city: string;
  type: 'city' | 'locality';
  lat: number;
  lng: number;
}

export const MMR_LOCATIONS: MmrLocation[] = [
  // Mumbai & Localities
  { key: 'mumbai', label: 'Mumbai', city: 'Mumbai', type: 'city', lat: 19.0760, lng: 72.8777 },
  { key: 'bandra', label: 'Bandra', city: 'Mumbai', type: 'locality', lat: 19.0596, lng: 72.8295 },
  { key: 'andheri', label: 'Andheri', city: 'Mumbai', type: 'locality', lat: 19.1136, lng: 72.8697 },
  { key: 'borivali', label: 'Borivali', city: 'Mumbai', type: 'locality', lat: 19.2307, lng: 72.8567 },
  { key: 'dadar', label: 'Dadar', city: 'Mumbai', type: 'locality', lat: 19.0178, lng: 72.8478 },
  { key: 'kurla', label: 'Kurla', city: 'Mumbai', type: 'locality', lat: 19.0726, lng: 72.8845 },
  { key: 'ghatkopar', label: 'Ghatkopar', city: 'Mumbai', type: 'locality', lat: 19.0860, lng: 72.9090 },
  { key: 'powai', label: 'Powai', city: 'Mumbai', type: 'locality', lat: 19.1176, lng: 72.9060 },
  { key: 'malad', label: 'Malad', city: 'Mumbai', type: 'locality', lat: 19.1874, lng: 72.8484 },
  { key: 'chembur', label: 'Chembur', city: 'Mumbai', type: 'locality', lat: 19.0522, lng: 72.9005 },

  // Thane
  { key: 'thane', label: 'Thane', city: 'Thane', type: 'city', lat: 19.2183, lng: 72.9781 },
  { key: 'ghodbunder', label: 'Ghodbunder', city: 'Thane', type: 'locality', lat: 19.2606, lng: 72.9675 },
  { key: 'majiwada', label: 'Majiwada', city: 'Thane', type: 'locality', lat: 19.2089, lng: 72.9822 },

  // Kalyan-Dombivli & Central Suburbs
  { key: 'kalyan', label: 'Kalyan', city: 'Kalyan', type: 'city', lat: 19.2403, lng: 73.1305 },
  { key: 'dombivli', label: 'Dombivli', city: 'Dombivli', type: 'city', lat: 19.2183, lng: 73.0867 },
  { key: 'badlapur', label: 'Badlapur', city: 'Badlapur', type: 'city', lat: 19.1668, lng: 73.2355 },
  { key: 'ambernath', label: 'Ambernath', city: 'Ambernath', type: 'city', lat: 19.1825, lng: 73.1926 },
  { key: 'titwala', label: 'Titwala', city: 'Titwala', type: 'city', lat: 19.2974, lng: 73.2044 },
  { key: 'shahad', label: 'Shahad', city: 'Shahad', type: 'city', lat: 19.2435, lng: 73.1558 },
  { key: 'ulhasnagar', label: 'Ulhasnagar', city: 'Ulhasnagar', type: 'city', lat: 19.2215, lng: 73.1645 },

  // Navi Mumbai & Localities
  { key: 'navi mumbai', label: 'Navi Mumbai', city: 'Navi Mumbai', type: 'city', lat: 19.0330, lng: 73.0297 },
  { key: 'vashi', label: 'Vashi', city: 'Navi Mumbai', type: 'locality', lat: 19.0771, lng: 72.9986 },
  { key: 'nerul', label: 'Nerul', city: 'Navi Mumbai', type: 'locality', lat: 19.0338, lng: 73.0196 },
  { key: 'kharghar', label: 'Kharghar', city: 'Navi Mumbai', type: 'locality', lat: 19.0473, lng: 73.0699 }
];

export const RADIUS_OPTIONS = [2, 5, 10, 15, 25] as const;
export const DEFAULT_RADIUS_KM = 5;

export function getHaversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function isWithinMmrCoverage(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < 18.85 || lat > 19.50 || lng < 72.75 || lng > 73.38) return false;
  return MMR_LOCATIONS.some((loc) => getHaversineDistanceKm(lat, lng, loc.lat, loc.lng) <= 20);
}

export function findMmrLocation(name: string): MmrLocation | null {
  const raw = name.trim().toLowerCase();
  if (!raw) return null;
  const normalized = raw
    .replace(/^near\s+/, '')
    .replace(/\s*\(gps\)\s*$/, '')
    .trim();
  const byLongestKey = [...MMR_LOCATIONS].sort((a, b) => b.key.length - a.key.length);
  return (
    MMR_LOCATIONS.find((loc) => loc.key === normalized || loc.label.toLowerCase() === normalized) ||
    MMR_LOCATIONS.find(
      (loc) => loc.label.toLowerCase().includes(normalized) || loc.city.toLowerCase().includes(normalized)
    ) ||
    byLongestKey.find((loc) => normalized.includes(loc.key) || normalized.includes(loc.label.toLowerCase())) ||
    null
  );
}

export function findNearestMmrLocation(lat: number, lng: number): (MmrLocation & { distanceKm: number }) | null {
  if (!isWithinMmrCoverage(lat, lng)) return null;
  let nearest: MmrLocation | null = null;
  let minDistance = Infinity;
  for (const loc of MMR_LOCATIONS) {
    const dist = getHaversineDistanceKm(lat, lng, loc.lat, loc.lng);
    if (dist < minDistance) {
      minDistance = dist;
      nearest = loc;
    }
  }
  return nearest ? { ...nearest, distanceKm: minDistance } : null;
}

export function searchMmrLocations(query: string): MmrLocation[] {
  const q = query.trim().toLowerCase();
  if (!q) return MMR_LOCATIONS;
  return MMR_LOCATIONS.filter(
    (loc) => loc.label.toLowerCase().includes(q) || loc.city.toLowerCase().includes(q)
  );
}
