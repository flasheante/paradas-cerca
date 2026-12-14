import { useEffect, useRef, useState } from "preact/hooks";
import { providers, signInWithEmail, signInWithGoogle, signOut, user } from "../state/auth";
import { favLines, favStops, sync, syncError, syncStatus } from "../state/favorites";

const STATUS_TEXT = {
  local: "Guardado en este dispositivo",
  synced: "Sincronizado",
  syncing: "Sincronizando…",
  pending: "Cambios pendientes (sin conexión)",
  error: "Hubo un error al sincronizar",
} as const;

export function AccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "sending" | "sent" | "error"; msg?: string }>({ kind: "idle" });

  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const u = user.value;

  return (
    <dialog
      ref={ref}
      class="sheet"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // clic en el fondo
      }}
      aria-labelledby="account-title"
    >
      <div class="sheet-body">
        {u ? (
          <>
            <h2 id="account-title">Tu cuenta</h2>
            <p>{u.email}</p>
            <p>
              {favStops.value.length} paradas y {favLines.value.length} líneas favoritas · {STATUS_TEXT[syncStatus.value]}
            </p>
            {syncError.value && <div class="notice err">{syncError.value}</div>}
            <div class="row">
              <button type="button" class="ghost" onClick={() => void sync()}>
                Sincronizar ahora
              </button>
              <button
                type="button"
                class="ghost"
                onClick={async () => {
                  await signOut();
                  onClose();
                }}
              >
                Cerrar sesión
              </button>
              <button type="button" onClick={onClose}>
                Listo
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="account-title">Guardá tus favoritos</h2>
            <p>Iniciá sesión para tener tus paradas y líneas favoritas en el celular y en la compu. Lo que ya guardaste en este dispositivo se suma a tu cuenta.</p>
            {state.kind === "sent" ? (
              <div class="notice">
                Te mandamos un link a <strong>{email}</strong>. Abrilo desde este dispositivo para entrar.
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setState({ kind: "sending" });
                  try {
                    await signInWithEmail(email.trim());
                    setState({ kind: "sent" });
                  } catch (err) {
                    setState({ kind: "error", msg: (err as Error).message });
                  }
                }}
              >
                <label for="email">Email</label>
                <input
                  id="email"
                  type="email"
                  required
                  autocomplete="email"
                  placeholder="vos@ejemplo.com"
                  value={email}
                  onInput={(e) => setEmail(e.currentTarget.value)}
                />
                <button type="submit" disabled={state.kind === "sending"}>
                  {state.kind === "sending" ? "Enviando…" : "Enviarme un link para entrar"}
                </button>
              </form>
            )}
            {state.kind === "error" && <div class="notice err">{state.msg}</div>}
            {providers.value.google && (
              <>
                <div class="divider">o</div>
                <button type="button" class="ghost" onClick={() => void signInWithGoogle().catch((err) => setState({ kind: "error", msg: err.message }))}>
                  Continuar con Google
                </button>
              </>
            )}
            <div class="row">
              <button type="button" class="link" onClick={onClose}>
                Ahora no
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
