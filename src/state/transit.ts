// Ubicación, paradas cercanas y llegadas (con caché compartida y refresco automático).

import { signal, computed, effect } from "@preact/signals";
import { arrivalsForStop, stopsForLocation, type ObaArrival, type ObaRoute } from "../api/oba";
import { distance, storage, type LatLon } from "../lib/util";

export const MAX_STOPS = 12;
export const REFRESH_MS = 30000;

export interface Position extends LatLon {
  acc: number;
}

export interface NearbyStop extends LatLon {
  id: string;
  code: string;
  name: string;
  dist: number;
}

export type LocStatus = "idle" | "locating" | "ok" | "denied" | "unavailable" | "unsupported";
export type StopsStatus = "idle" | "loading" | "ok" | "error";

export const position = signal<Position | null>(null);
export const locStatus = signal<LocStatus>("idle");
export const radius = signal<number>(storage.get("radius", 500));
export const nearby = signal<NearbyStop[]>([]);
export const stopsStatus = signal<StopsStatus>("idle");
export const routes = signal<Map<string, ObaRoute>>(new Map());

effect(() => storage.set("radius", radius.value));

export function locate() {
  if (!("geolocation" in navigator)) {
    locStatus.value = "unsupported";
    return;
  }
  locStatus.value = "locating";
  navigator.geolocation.getCurrentPosition(
    (p) => {
      position.value = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy };
      locStatus.value = "ok";
      void loadNearby();
    },
    (err) => {
      locStatus.value = err.code === err.PERMISSION_DENIED ? "denied" : "unavailable";
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 20000 },
  );
}

let stopsCtrl: AbortController | null = null;

export async function loadNearby() {
  const pos = position.value;
  if (!pos) return;
  stopsCtrl?.abort();
  const ctrl = (stopsCtrl = new AbortController());
  const r = radius.value;
  stopsStatus.value = "loading";
  try {
    const data = await stopsForLocation(pos.lat, pos.lon, r, ctrl.signal);
    if (ctrl.signal.aborted) return;
    const m = new Map(routes.value);
    for (const rt of data.routes) m.set(rt.id, rt);
    routes.value = m;
    nearby.value = data.stops
      .map((s) => ({ id: s.id, code: s.code || s.name, name: s.address || s.name, lat: s.lat, lon: s.lon, dist: distance(pos, s) }))
      .filter((s) => s.dist <= r)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, MAX_STOPS);
    stopsStatus.value = "ok";
  } catch {
    if (!ctrl.signal.aborted) stopsStatus.value = "error";
  }
}

// ---------- Llegadas ----------

export interface ArrivalsEntry {
  status: "loading" | "ok" | "error";
  items: ObaArrival[];
  at: number;
}

export const arrivals = signal<Map<string, ArrivalsEntry>>(new Map());

/** Paradas que alguna vista está mostrando ahora mismo (contador por vista). */
const watched = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;

function setEntry(id: string, e: ArrivalsEntry) {
  const m = new Map(arrivals.value);
  m.set(id, e);
  arrivals.value = m;
}

async function fetchMany(ids: string[]) {
  const queue = ids.slice();
  const worker = async () => {
    while (queue.length) {
      const id = queue.shift()!;
      const prev = arrivals.value.get(id);
      if (!prev) setEntry(id, { status: "loading", items: [], at: 0 });
      try {
        const items = await arrivalsForStop(id);
        setEntry(id, { status: "ok", items, at: Date.now() });
      } catch {
        // Si ya teníamos datos, los mantenemos en vez de mostrar error.
        setEntry(id, prev && prev.status === "ok" ? prev : { status: "error", items: [], at: Date.now() });
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

function schedule() {
  if (timer === undefined && !document.hidden && watched.size) timer = setTimeout(() => void refreshArrivals(), REFRESH_MS);
}

export async function refreshArrivals(force = false) {
  clearTimeout(timer);
  timer = undefined;
  if (running && !force) return;
  running = true;
  try {
    const now = Date.now();
    const ids = [...watched.keys()].filter((id) => force || now - (arrivals.value.get(id)?.at ?? 0) > REFRESH_MS - 2000);
    if (ids.length) await fetchMany(ids);
  } finally {
    running = false;
    schedule();
  }
}

/** Registrar paradas a seguir. Devuelve la función para dejar de seguirlas. */
export function watchStops(ids: string[]) {
  for (const id of ids) watched.set(id, (watched.get(id) ?? 0) + 1);
  const fresh = ids.filter((id) => !arrivals.value.has(id) || Date.now() - arrivals.value.get(id)!.at > REFRESH_MS);
  if (fresh.length) void fetchMany(fresh).then(schedule);
  else schedule();
  return () => {
    for (const id of ids) {
      const n = (watched.get(id) ?? 1) - 1;
      if (n <= 0) watched.delete(id);
      else watched.set(id, n);
    }
  };
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearTimeout(timer);
    timer = undefined;
  } else void refreshArrivals();
});

/** Reloj que avanza cada 20 s para que los "X min" bajen entre refrescos. */
export const now = signal(Date.now());
setInterval(() => {
  if (!document.hidden) now.value = Date.now();
}, 20000);

export const hasPosition = computed(() => position.value !== null);
