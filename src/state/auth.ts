import { signal, computed } from "@preact/signals";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

export const authEnabled = supabase !== null;
export const session = signal<Session | null>(null);
export const authReady = signal(!authEnabled);
export const user = computed<User | null>(() => session.value?.user ?? null);

type Listener = (u: User | null) => void;
const listeners = new Set<Listener>();
/** Se llama cada vez que cambia el usuario (login, logout, sesión restaurada). */
export function onUserChange(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

if (supabase) {
  let lastId: string | null | undefined;
  supabase.auth.onAuthStateChange((_event, s) => {
    session.value = s;
    authReady.value = true;
    const id = s?.user.id ?? null;
    if (id !== lastId) {
      lastId = id;
      // Fuera del callback de Supabase: hacer llamadas a la API acá adentro puede trabar el cliente.
      setTimeout(() => listeners.forEach((fn) => fn(s?.user ?? null)), 0);
    }
  });
}

/** Proveedores activados en el proyecto de Supabase (para no mostrar botones que fallan). */
export const providers = signal<{ email: boolean; google: boolean }>({ email: true, google: false });

if (supabase) {
  const url = import.meta.env.VITE_SUPABASE_URL as string;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
  fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
    .then((r) => (r.ok ? r.json() : null))
    .then((s: { external?: Record<string, boolean> } | null) => {
      if (s?.external) providers.value = { email: !!s.external.email, google: !!s.external.google };
    })
    .catch(() => {
      /* sin red: queda solo email */
    });
}

function redirectTo() {
  return window.location.origin + window.location.pathname;
}

export async function signInWithEmail(email: string) {
  if (!supabase) throw new Error("Login no configurado");
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } });
  if (error) throw error;
}

export async function signInWithGoogle() {
  if (!supabase) throw new Error("Login no configurado");
  const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
  if (error) throw error;
}

export async function signOut() {
  await supabase?.auth.signOut();
}
