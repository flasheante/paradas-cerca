// Favoritos con estrategia "local primero":
//  - Todo cambio se aplica al instante en memoria + localStorage (funciona sin conexión y sin cuenta).
//  - Si hay sesión, el cambio entra a una cola (outbox) que se envía a Supabase cuando hay red.
//  - Al iniciar sesión, los favoritos hechos sin cuenta se suben y se mezclan con los de la cuenta.
//  - Al volver a la app o recuperar conexión se reintenta la cola y se trae lo último del servidor.

import { signal, computed, batch } from "@preact/signals";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { storage } from "../lib/util";
import { onUserChange } from "./auth";

export interface FavStop {
  stopId: string;
  code: string;
  name: string;
  lat: number;
  lon: number;
  alias: string | null;
  position: number;
}

export interface FavLine {
  routeId: string;
  shortName: string;
  longName: string | null;
  color: string | null;
  position: number;
}

type Op =
  | { kind: "stop"; action: "upsert"; item: FavStop }
  | { kind: "stop"; action: "delete"; id: string }
  | { kind: "line"; action: "upsert"; item: FavLine }
  | { kind: "line"; action: "delete"; id: string };

export type SyncStatus = "local" | "synced" | "syncing" | "pending" | "error";

const ANON = "anon";
let scope = ANON; // "anon" o el id del usuario
let userId: string | null = null;

const keyOf = (what: "stops" | "lines" | "outbox", s = scope) => `fav:${s}:${what}`;

export const favStops = signal<FavStop[]>(storage.get(keyOf("stops"), []));
export const favLines = signal<FavLine[]>(storage.get(keyOf("lines"), []));
const outbox = signal<Op[]>([]);
export const syncStatus = signal<SyncStatus>("local");
export const syncError = signal<string | null>(null);

export const favStopIds = computed(() => new Set(favStops.value.map((s) => s.stopId)));
export const favRouteIds = computed(() => new Set(favLines.value.map((l) => l.routeId)));

const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

function persist() {
  storage.set(keyOf("stops"), favStops.value);
  storage.set(keyOf("lines"), favLines.value);
  if (scope !== ANON) storage.set(keyOf("outbox"), outbox.value);
}

function updateStatus() {
  if (!userId) syncStatus.value = "local";
  else if (outbox.value.length) syncStatus.value = syncStatus.value === "error" ? "error" : "pending";
  else syncStatus.value = "synced";
}

/** Aplica una operación al estado en memoria (sin tocar la red). */
function applyLocal(op: Op) {
  if (op.kind === "stop") {
    const rest = favStops.value.filter((s) => s.stopId !== (op.action === "upsert" ? op.item.stopId : op.id));
    favStops.value = op.action === "upsert" ? [...rest, op.item].sort(byPosition) : rest;
  } else {
    const rest = favLines.value.filter((l) => l.routeId !== (op.action === "upsert" ? op.item.routeId : op.id));
    favLines.value = op.action === "upsert" ? [...rest, op.item].sort(byPosition) : rest;
  }
}

const opKey = (op: Op) => `${op.kind}:${op.action === "upsert" ? (op.kind === "stop" ? op.item.stopId : op.item.routeId) : op.id}`;

function enqueue(ops: Op[]) {
  batch(() => {
    ops.forEach(applyLocal);
    if (userId) {
      // Solo importa la última operación sobre cada favorito.
      const keys = new Set(ops.map(opKey));
      outbox.value = [...outbox.value.filter((o) => !keys.has(opKey(o))), ...ops];
    }
  });
  persist();
  updateStatus();
  void flush();
}

// ---------- API pública ----------

export function isFavStop(id: string) {
  return favStopIds.value.has(id);
}
export function isFavLine(routeId: string) {
  return favRouteIds.value.has(routeId);
}

export function toggleStop(s: Omit<FavStop, "alias" | "position">) {
  if (isFavStop(s.stopId)) enqueue([{ kind: "stop", action: "delete", id: s.stopId }]);
  else {
    const position = Math.max(-1, ...favStops.value.map((x) => x.position)) + 1;
    enqueue([{ kind: "stop", action: "upsert", item: { ...s, alias: null, position } }]);
  }
}

export function toggleLine(l: Omit<FavLine, "position">) {
  if (isFavLine(l.routeId)) enqueue([{ kind: "line", action: "delete", id: l.routeId }]);
  else {
    const position = Math.max(-1, ...favLines.value.map((x) => x.position)) + 1;
    enqueue([{ kind: "line", action: "upsert", item: { ...l, position } }]);
  }
}

export function renameStop(stopId: string, alias: string) {
  const s = favStops.value.find((x) => x.stopId === stopId);
  if (!s) return;
  const clean = alias.trim().slice(0, 40) || null;
  if (clean === s.alias) return;
  enqueue([{ kind: "stop", action: "upsert", item: { ...s, alias: clean } }]);
}

export function moveStop(stopId: string, dir: -1 | 1) {
  const list = favStops.value.slice();
  const i = list.findIndex((x) => x.stopId === stopId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];
  // Renumerar solo lo que cambió de lugar.
  const ops: Op[] = [];
  list.forEach((s, idx) => {
    if (s.position !== idx) ops.push({ kind: "stop", action: "upsert", item: { ...s, position: idx } });
  });
  enqueue(ops);
}

// ---------- Sincronización con Supabase ----------

interface StopRow { stop_id: string; code: string; name: string; lat: number; lon: number; alias: string | null; position: number }
interface LineRow { route_id: string; short_name: string; long_name: string | null; color: string | null; position: number }

const toStopRow = (s: FavStop): StopRow => ({ stop_id: s.stopId, code: s.code, name: s.name, lat: s.lat, lon: s.lon, alias: s.alias, position: s.position });
const fromStopRow = (r: StopRow): FavStop => ({ stopId: r.stop_id, code: r.code, name: r.name, lat: r.lat, lon: r.lon, alias: r.alias, position: r.position });
const toLineRow = (l: FavLine): LineRow => ({ route_id: l.routeId, short_name: l.shortName, long_name: l.longName, color: l.color && /^[0-9a-f]{6}$/i.test(l.color) ? l.color : null, position: l.position });
const fromLineRow = (r: LineRow): FavLine => ({ routeId: r.route_id, shortName: r.short_name, longName: r.long_name, color: r.color, position: r.position });

/** Error de red/sesión (se reintenta) vs. error de datos (se descarta la operación). */
function isTransient(err: { code?: string; message?: string }) {
  return !navigator.onLine || !err.code || err.code === "PGRST301" || /fetch|network/i.test(err.message ?? "");
}

async function send(op: Op) {
  const db = supabase!;
  if (op.kind === "stop") {
    return op.action === "upsert"
      ? db.from("favorite_stops").upsert({ ...toStopRow(op.item), user_id: userId })
      : db.from("favorite_stops").delete().eq("user_id", userId!).eq("stop_id", op.id);
  }
  return op.action === "upsert"
    ? db.from("favorite_lines").upsert({ ...toLineRow(op.item), user_id: userId })
    : db.from("favorite_lines").delete().eq("user_id", userId!).eq("route_id", op.id);
}

let flushing: Promise<void> | null = null;

export function flush(): Promise<void> {
  if (!supabase || !userId || !navigator.onLine) return Promise.resolve();
  if (flushing) return flushing;
  flushing = (async () => {
    const owner = userId;
    syncStatus.value = "syncing";
    let dropped = false;
    try {
      while (outbox.value.length && userId === owner) {
        const op = outbox.value[0]!;
        let error: { code?: string; message?: string } | null;
        try {
          ({ error } = await send(op));
        } catch (e) {
          error = { message: String(e) };
        }
        if (userId !== owner) return; // cerró sesión en el medio
        if (error && isTransient(error)) {
          syncStatus.value = "pending";
          return;
        }
        if (error) {
          syncError.value = error.message ?? "Error al guardar";
          dropped = true;
        }
        // Sacar la op enviada, salvo que la hayan reemplazado mientras tanto.
        outbox.value = outbox.value.filter((o) => o !== op);
        persist();
      }
    } finally {
      flushing = null;
    }
    if (dropped) {
      syncStatus.value = "error";
      await pull(); // volver al estado real del servidor
    } else updateStatus();
  })();
  return flushing;
}

export async function pull() {
  if (!supabase || !userId) return;
  const owner = userId;
  const [stops, lines] = await Promise.all([
    supabase.from("favorite_stops").select("stop_id,code,name,lat,lon,alias,position").order("position"),
    supabase.from("favorite_lines").select("route_id,short_name,long_name,color,position").order("position"),
  ]);
  if (userId !== owner || stops.error || lines.error) return;
  batch(() => {
    favStops.value = (stops.data as StopRow[]).map(fromStopRow);
    favLines.value = (lines.data as LineRow[]).map(fromLineRow);
    // Lo que todavía no se pudo enviar se vuelve a aplicar encima.
    outbox.value.forEach(applyLocal);
  });
  persist();
  updateStatus();
}

export async function sync() {
  await flush();
  if (!outbox.value.length) await pull();
}

function switchScope(u: User | null) {
  const prev = scope;
  const anonStops = storage.get<FavStop[]>(keyOf("stops", ANON), []);
  const anonLines = storage.get<FavLine[]>(keyOf("lines", ANON), []);

  if (prev !== ANON && !u) {
    // Logout: no dejar los datos de la cuenta en el dispositivo.
    for (const k of ["stops", "lines", "outbox"] as const) localStorage.removeItem(keyOf(k, prev));
  }

  scope = u ? u.id : ANON;
  userId = u?.id ?? null;
  syncError.value = null;

  batch(() => {
    favStops.value = storage.get(keyOf("stops"), []);
    favLines.value = storage.get(keyOf("lines"), []);
    outbox.value = u ? storage.get(keyOf("outbox"), []) : [];
  });
  updateStatus();

  if (u && (anonStops.length || anonLines.length)) {
    // Primer login en este dispositivo: subir lo que el usuario guardó sin cuenta.
    const base = favStops.value.length;
    const baseL = favLines.value.length;
    const ops: Op[] = [
      ...anonStops.filter((s) => !isFavStop(s.stopId)).map((s, i): Op => ({ kind: "stop", action: "upsert", item: { ...s, position: base + i } })),
      ...anonLines.filter((l) => !isFavLine(l.routeId)).map((l, i): Op => ({ kind: "line", action: "upsert", item: { ...l, position: baseL + i } })),
    ];
    localStorage.removeItem(keyOf("stops", ANON));
    localStorage.removeItem(keyOf("lines", ANON));
    if (ops.length) enqueue(ops);
  }
  if (u) void sync();
}

onUserChange(switchScope);

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void sync());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void sync();
  });
  // Otra pestaña cambió los favoritos.
  window.addEventListener("storage", (e) => {
    if (e.key === keyOf("stops")) favStops.value = storage.get(keyOf("stops"), []);
    if (e.key === keyOf("lines")) favLines.value = storage.get(keyOf("lines"), []);
  });
}
