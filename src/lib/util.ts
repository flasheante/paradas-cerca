import type { ObaArrival } from "../api/oba";

export interface LatLon {
  lat: number;
  lon: number;
}

export const WALK_M_PER_MIN = 75;

export function distance(a: LatLon, b: LatLon): number {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface Departure {
  mins: number;
  live: boolean;
}

export interface Service {
  routeId: string;
  line: string;
  headsign: string;
  color?: string;
  times: Departure[];
}

/** Agrupa las llegadas por línea + destino y las ordena por la próxima salida. */
export function groupServices(items: ObaArrival[], now = Date.now()): Service[] {
  const groups = new Map<string, Service>();
  for (const a of items) {
    const t = a.predicted && a.predictedArrivalTime ? a.predictedArrivalTime : a.scheduledArrivalTime;
    const mins = Math.round((t - now) / 60000);
    if (mins < -1) continue;
    const headsign = (a.tripHeadsign || "").trim();
    const key = `${a.routeId}|${headsign}`;
    let g = groups.get(key);
    if (!g) {
      g = { routeId: a.routeId, line: a.routeShortName, headsign, color: a.color, times: [] };
      groups.set(key, g);
    }
    g.times.push({ mins: Math.max(0, mins), live: !!a.predicted });
  }
  const out = [...groups.values()];
  for (const g of out) g.times.sort((x, y) => x.mins - y.mins);
  out.sort((x, y) => x.times[0]!.mins - y.times[0]!.mins);
  return out;
}

export function lineStyle(hex?: string): Record<string, string> | undefined {
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return undefined;
  const n = parseInt(hex, 16);
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const fg = (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#111" : "#fff";
  return { background: `#${hex}`, color: fg };
}

export function mapsUrl(p: LatLon): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}&travelmode=walking`;
}

/** localStorage que nunca tira (modo privado, cuota llena, etc.). */
export const storage = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* sin espacio o bloqueado: seguimos en memoria */
    }
  },
};
