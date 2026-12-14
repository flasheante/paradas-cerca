import { useMemo, useState } from "preact/hooks";
import { arrivals, now } from "../state/transit";
import { favRouteIds, favStopIds, toggleLine, toggleStop, renameStop, moveStop, type FavStop } from "../state/favorites";
import { groupServices, mapsUrl, WALK_M_PER_MIN, type LatLon } from "../lib/util";
import { routes } from "../state/transit";
import { LineBadge, StarButton, Time } from "./bits";

export interface CardStop extends LatLon {
  id: string;
  code: string;
  name: string;
  dist?: number;
  /** Número que se muestra en la tarjeta y en el pin del mapa. */
  n?: number;
}

interface Props {
  stop: CardStop;
  n?: number;
  filter?: string;
  onlyFavLines?: boolean;
  active?: boolean;
  onHeadClick?: () => void;
  /** Si es un favorito: permite renombrar / reordenar. */
  fav?: FavStop;
  editing?: boolean;
  index?: number;
  total?: number;
}

export function useServices(stopId: string, filter = "", onlyFavLines = false) {
  const a = arrivals.value.get(stopId);
  const favs = favRouteIds.value;
  const t = now.value;
  const svcs = useMemo(() => {
    if (!a || a.status !== "ok") return [];
    const q = filter.trim().toLowerCase();
    let list = groupServices(a.items, t);
    if (q) list = list.filter((g) => g.line.toLowerCase().includes(q) || g.headsign.toLowerCase().includes(q));
    if (onlyFavLines) list = list.filter((g) => favs.has(g.routeId));
    // Las líneas favoritas primero, manteniendo el orden por próxima salida.
    return list.sort((x, y) => Number(favs.has(y.routeId)) - Number(favs.has(x.routeId)));
  }, [a, filter, onlyFavLines, favs, t]);
  return { entry: a, svcs };
}

export function StopCard({ stop, n, filter, onlyFavLines, active, onHeadClick, fav, editing, index = 0, total = 0 }: Props) {
  const { entry: a, svcs } = useServices(stop.id, filter, onlyFavLines);
  const favLinesSet = favRouteIds.value;
  const isFav = favStopIds.value.has(stop.id);
  const [alias, setAlias] = useState(fav?.alias ?? "");

  let body;
  if (!a || a.status === "loading") {
    body = (
      <div class="loading-svc" aria-label="Cargando horarios">
        <div class="bar" />
      </div>
    );
  } else if (a.status === "error") {
    body = <div class="empty-svc">No se pudieron cargar los horarios.</div>;
  } else if (!svcs.length) {
    body = <div class="empty-svc">{filter || onlyFavLines ? "Ninguna línea coincide en la próxima hora." : "Sin colectivos en la próxima hora."}</div>;
  } else {
    body = (
      <ul class="services">
        {svcs.map((g) => {
          const on = favLinesSet.has(g.routeId);
          const rt = routes.value.get(g.routeId);
          return (
            <li class={`svc${on ? " fav" : ""}`} key={g.routeId + g.headsign}>
              <LineBadge line={g.line} color={g.color} />
              <span class="head" title={g.headsign}>
                {g.headsign}
              </span>
              <span class="times">
                {g.times.slice(0, 3).map((t, i) => (
                  <Time t={t} first={i === 0} key={i} />
                ))}
              </span>
              <StarButton
                small
                on={on}
                label={`la línea ${g.line}`}
                onToggle={() =>
                  toggleLine({ routeId: g.routeId, shortName: g.line, longName: rt?.longName ?? null, color: g.color ?? rt?.color ?? null })
                }
              />
            </li>
          );
        })}
      </ul>
    );
  }

  const title = fav?.alias || stop.name;
  return (
    <article class={`stop${active ? " active" : ""}`} data-id={stop.id}>
      <div class={`stop-head${onHeadClick ? " clickable" : ""}`} onClick={onHeadClick} title={onHeadClick ? "Ver en el mapa" : undefined}>
        {n != null && <span class="num">{n}</span>}
        <span class="plate">{stop.code}</span>
        <div class="stop-info">
          <div class="addr">
            {title}
            {fav?.alias && <small>{stop.name}</small>}
          </div>
          <div class="dist">
            {stop.dist != null && (
              <span>
                {stop.dist < 1000 ? `${Math.round(stop.dist)} m` : `${(stop.dist / 1000).toFixed(1).replace(".", ",")} km`}
                {stop.dist < 3000 && ` · ${Math.max(1, Math.round(stop.dist / WALK_M_PER_MIN))} min a pie`}
              </span>
            )}
            <a href={mapsUrl(stop)} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>
              Cómo llegar
            </a>
          </div>
        </div>
        <StarButton
          on={isFav}
          label={`la parada ${stop.code}`}
          onToggle={() => toggleStop({ stopId: stop.id, code: stop.code, name: stop.name, lat: stop.lat, lon: stop.lon })}
        />
      </div>
      {editing && fav && (
        <form
          class="edit-row"
          onSubmit={(e) => {
            e.preventDefault();
            renameStop(stop.id, alias);
          }}
        >
          <label class="sr-only" for={`alias-${stop.id}`}>
            Nombre propio
          </label>
          <input
            id={`alias-${stop.id}`}
            value={alias}
            maxLength={40}
            placeholder="Nombre propio (ej. Casa)"
            onInput={(e) => setAlias(e.currentTarget.value)}
            onBlur={() => renameStop(stop.id, alias)}
          />
          <button type="button" class="ghost" disabled={index === 0} onClick={() => moveStop(stop.id, -1)} aria-label="Subir">
            ↑
          </button>
          <button type="button" class="ghost" disabled={index >= total - 1} onClick={() => moveStop(stop.id, 1)} aria-label="Bajar">
            ↓
          </button>
        </form>
      )}
      {!editing && body}
    </article>
  );
}
