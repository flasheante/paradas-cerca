// Cliente tipado de la API OneBusAway de Mendotran.

const BASE = "https://mendotran.oba.visionblo.com/oba_api/api/where";
const TIMEOUT_MS = 12000;

export interface ObaStop {
  id: string;
  code?: string;
  name: string;
  address?: string;
  lat: number;
  lon: number;
  routeIds?: string[];
}

export interface ObaRoute {
  id: string;
  shortName: string;
  longName?: string;
  color?: string;
}

export interface ObaArrival {
  routeId: string;
  routeShortName: string;
  tripHeadsign?: string;
  predicted: boolean;
  predictedArrivalTime: number;
  scheduledArrivalTime: number;
  color?: string;
}

interface Envelope<T> {
  code: number;
  text?: string;
  data: T;
}

export class ApiError extends Error {}

async function get<T>(path: string, params: Record<string, string | number> = {}, signal?: AbortSignal): Promise<T> {
  const url = new URL(`${BASE}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  signal?.addEventListener("abort", () => ctrl.abort(), { once: true });
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new ApiError(`HTTP ${res.status}`);
    const json = (await res.json()) as Envelope<T>;
    if (json.code !== 200) throw new ApiError(json.text || "Error de API");
    return json.data;
  } finally {
    clearTimeout(timeout);
  }
}

export async function stopsForLocation(lat: number, lon: number, radiusM: number, signal?: AbortSignal) {
  const latSpan = (radiusM * 2) / 111320;
  const lonSpan = (radiusM * 2) / (111320 * Math.cos((lat * Math.PI) / 180));
  const data = await get<{ list: ObaStop[]; references?: { routes?: ObaRoute[] } }>(
    "stops-for-location.json",
    { lat, lon, latSpan, lonSpan },
    signal,
  );
  return { stops: data.list, routes: data.references?.routes ?? [] };
}

export async function arrivalsForStop(stopId: string, signal?: AbortSignal) {
  const data = await get<{ entry: { arrivalsAndDepartures?: ObaArrival[] } }>(
    `arrivals-and-departures-for-stop/${encodeURIComponent(stopId)}.json`,
    { minutesBefore: 0, minutesAfter: 65 },
    signal,
  );
  return data.entry.arrivalsAndDepartures ?? [];
}
