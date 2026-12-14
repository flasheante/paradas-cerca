import { useEffect, useState } from "preact/hooks";
import { locate, loadNearby, locStatus, position, radius, refreshArrivals, nearby } from "./state/transit";
import { favLines, favStops, syncError, syncStatus } from "./state/favorites";
import { authEnabled, user } from "./state/auth";
import { storage } from "./lib/util";
import { NearbyView } from "./components/NearbyView";
import { FavoritesView } from "./components/FavoritesView";
import { AccountDialog } from "./components/AccountDialog";
import { StarIcon } from "./components/bits";

type Tab = "near" | "favs";

const RADII = [
  [300, "300 m"],
  [500, "500 m"],
  [800, "800 m"],
  [1200, "1,2 km"],
] as const;

export function App() {
  const [tab, setTab] = useState<Tab>(() => storage.get<Tab>("tab", "near"));
  const [filter, setFilter] = useState(() => storage.get("filter", ""));
  const [onlyFav, setOnlyFav] = useState(() => storage.get("onlyFavLines", false));
  const [mapHidden, setMapHidden] = useState(() => storage.get("mapHidden", false));
  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => storage.set("tab", tab), [tab]);
  useEffect(() => storage.set("filter", filter), [filter]);
  useEffect(() => storage.set("onlyFavLines", onlyFav), [onlyFav]);
  useEffect(() => storage.set("mapHidden", mapHidden), [mapHidden]);
  useEffect(() => locate(), []);

  const pos = position.value;
  const ls = locStatus.value;
  const where =
    ls === "locating" ? "Buscando tu ubicación…" : pos ? `Tu ubicación · precisión ±${Math.round(pos.acc)} m` : ls === "idle" ? "" : "Sin ubicación";

  const u = user.value;
  const favCount = favStops.value.length + favLines.value.length;

  return (
    <>
      <header>
        <div class="wrap">
          <div class="top">
            <h1>Paradas cerca</h1>
            <div class="top-actions">
              <button type="button" onClick={locate}>
                Ubicarme
              </button>
              {authEnabled && (
                <button
                  type="button"
                  class="account-btn"
                  onClick={() => setAccountOpen(true)}
                  aria-label={u ? `Cuenta: ${u.email}` : "Iniciar sesión"}
                  title={u ? u.email : "Iniciar sesión"}
                >
                  {u ? (
                    <>
                      <span class="avatar">{(u.email ?? "?")[0]}</span>
                      <span class={`sync-dot ${syncStatus.value}`} />
                    </>
                  ) : (
                    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                      <circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2" />
                      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                    </svg>
                  )}
                </button>
              )}
            </div>
          </div>
          <div class="where">{where}</div>

          {tab === "near" && (
            <div class="controls">
              <select aria-label="Radio de búsqueda" value={radius.value} onChange={(e) => { radius.value = Number(e.currentTarget.value); void loadNearby(); }}>
                {RADII.map(([v, l]) => (
                  <option value={v} key={v}>
                    {l}
                  </option>
                ))}
              </select>
              <input
                class="filter"
                type="search"
                placeholder="Filtrar línea (ej. 350)"
                aria-label="Filtrar por línea"
                value={filter}
                onInput={(e) => setFilter(e.currentTarget.value)}
              />
              {favLines.value.length > 0 && (
                <button type="button" class="chip-toggle" aria-pressed={onlyFav} onClick={() => setOnlyFav(!onlyFav)}>
                  <span style={{ width: 16, height: 16, display: "inline-grid" }}>
                    <StarIcon filled={onlyFav} />
                  </span>
                  Mis líneas
                </button>
              )}
              <button type="button" class="ghost" onClick={() => (nearby.value.length ? void refreshArrivals(true) : locate())}>
                Actualizar
              </button>
              <button type="button" class="ghost" aria-pressed={!mapHidden} onClick={() => setMapHidden(!mapHidden)}>
                {mapHidden ? "Mostrar mapa" : "Ocultar mapa"}
              </button>
            </div>
          )}

          <nav class="tabs" role="tablist" aria-label="Secciones">
            <button type="button" role="tab" class="tab" aria-selected={tab === "near"} onClick={() => setTab("near")}>
              Cerca
            </button>
            <button type="button" role="tab" class="tab" aria-selected={tab === "favs"} onClick={() => setTab("favs")}>
              Favoritos{favCount > 0 && <span class="count">{favCount}</span>}
            </button>
          </nav>
        </div>
      </header>

      {/* El mapa se mantiene montado para no recrearlo al cambiar de pestaña. */}
      <div hidden={tab !== "near"}>
        <NearbyView filter={filter} onlyFavLines={onlyFav} mapHidden={mapHidden || tab !== "near"} />
      </div>
      {tab === "favs" && (
        <FavoritesView
          onShowLine={(line) => {
            setFilter(line);
            setOnlyFav(false);
            setTab("near");
          }}
          onOpenAccount={() => setAccountOpen(true)}
        />
      )}

      <footer>
        <div class="wrap">
          <div class="legend">
            <span class="t live">en vivo</span>
            <span>sin punto = horario programado</span>
          </div>
          <p>Datos de la API pública de Mendotran (OneBusAway). Se actualiza cada 30 s.</p>
        </div>
      </footer>

      {authEnabled && <AccountDialog open={accountOpen} onClose={() => setAccountOpen(false)} />}

      {syncError.value && !accountOpen && (
        <div class="toast" role="alert">
          No se pudo guardar un favorito: {syncError.value}
          <button type="button" onClick={() => (syncError.value = null)}>
            OK
          </button>
        </div>
      )}
    </>
  );
}
