export interface GeoPoint {
  lat: number;
  lng: number;
}

/**
 * Approximate city/region centres used only as a fallback when a facility has
 * not captured an exact map pin. Exact facility coordinates always win.
 */
export const GHANA_LOCATION_COORDS: Record<string, GeoPoint> = {
  accra: { lat: 5.6037, lng: -0.187 },
  'east legon': { lat: 5.6358, lng: -0.1558 },
  cantonments: { lat: 5.5764, lng: -0.1753 },
  osu: { lat: 5.5574, lng: -0.179 },
  airport: { lat: 5.6052, lng: -0.1668 },
  tema: { lat: 5.6698, lng: -0.0166 },
  kasoa: { lat: 5.5345, lng: -0.4168 },
  kumasi: { lat: 6.6885, lng: -1.6244 },
  adum: { lat: 6.6939, lng: -1.6227 },
  takoradi: { lat: 4.9016, lng: -1.7831 },
  sekondi: { lat: 4.934, lng: -1.7137 },
  'cape coast': { lat: 5.1053, lng: -1.2466 },
  tamale: { lat: 9.4034, lng: -0.8424 },
  koforidua: { lat: 6.0941, lng: -0.2591 },
  ho: { lat: 6.6008, lng: 0.4713 },
  sunyani: { lat: 7.3349, lng: -2.3123 },
  techiman: { lat: 7.5897, lng: -1.9344 },
  wa: { lat: 10.0601, lng: -2.5099 },
  bolgatanga: { lat: 10.7856, lng: -0.8514 },
  tarkwa: { lat: 5.3018, lng: -1.9886 },
  'greater accra': { lat: 5.6037, lng: -0.187 },
  ashanti: { lat: 6.6885, lng: -1.6244 },
  western: { lat: 4.9016, lng: -1.7831 },
  central: { lat: 5.1053, lng: -1.2466 },
  northern: { lat: 9.4034, lng: -0.8424 },
  eastern: { lat: 6.0941, lng: -0.2591 },
  volta: { lat: 6.6008, lng: 0.4713 },
  bono: { lat: 7.3349, lng: -2.3123 }
};

export function isValidCoordinate(latitude: unknown, longitude: unknown): boolean {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function toGeoPoint(latitude?: number | null, longitude?: number | null): GeoPoint | null {
  return isValidCoordinate(latitude, longitude)
    ? { lat: Number(latitude), lng: Number(longitude) }
    : null;
}

export function resolveLocationCoords(city?: string, region?: string): GeoPoint | null {
  const c = (city || '').trim().toLowerCase();
  if (c) {
    if (GHANA_LOCATION_COORDS[c]) return GHANA_LOCATION_COORDS[c];
    for (const [key, point] of Object.entries(GHANA_LOCATION_COORDS)) {
      if (c.includes(key) || key.includes(c)) return point;
    }
  }
  const r = (region || '').trim().toLowerCase();
  if (r) {
    if (GHANA_LOCATION_COORDS[r]) return GHANA_LOCATION_COORDS[r];
    for (const [key, point] of Object.entries(GHANA_LOCATION_COORDS)) {
      if (r.includes(key) || key.includes(r)) return point;
    }
  }
  return null;
}

/** Great-circle distance in kilometres between two points. */
export function calculateDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Resolve the best available point for a facility: an exact pin first, then an
 * approximate city/region centre. Returns null when nothing is known.
 */
export function resolveFacilityPoint(facility: {
  latitude?: number | null;
  longitude?: number | null;
  city?: string;
  region?: string;
}): GeoPoint | null {
  return (
    toGeoPoint(facility.latitude, facility.longitude) ||
    resolveLocationCoords(facility.city, facility.region)
  );
}

export function formatDistanceKm(distanceKm: number | null): string | null {
  if (distanceKm === null || !Number.isFinite(distanceKm)) return null;
  if (distanceKm <= 0.05) return 'In city';
  if (distanceKm < 1) return `${Math.round(distanceKm * 1000)} m`;
  return `${distanceKm.toFixed(1)} km`;
}
