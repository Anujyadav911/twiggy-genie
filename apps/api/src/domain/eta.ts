export interface Coordinates {
  lat: number;
  lng: number;
}

export const CITY_DEFAULT_COORDS: Record<string, Coordinates> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  pune: { lat: 18.5204, lng: 73.8567 },
  chennai: { lat: 13.0827, lng: 80.2707 },
};

const CITY_ALIASES: Record<string, string> = {
  bangalore: "bengaluru",
  bombay: "mumbai",
  "new delhi": "delhi",
  madras: "chennai",
  poona: "pune",
};

export function normalizeCityName(city: string): string {
  const key = city.trim().toLowerCase();
  return CITY_ALIASES[key] ?? key;
}

export function getCityCoords(city: string): Coordinates {
  const key = normalizeCityName(city);
  return CITY_DEFAULT_COORDS[key] ?? CITY_DEFAULT_COORDS.bengaluru!;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function calculateEtaMins(prepMinutes: number, distanceKm: number): number {
  return Math.max(10, prepMinutes + Math.round(distanceKm * 3.5));
}
