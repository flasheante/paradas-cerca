import { useEffect, useState } from "preact/hooks";
import { locStatus, nearby, stopsStatus, position, radius, arrivals, watchStops, locate, loadNearby, now } from "../state/transit";
import { favStopIds, favRouteIds } from "../state/favorites";
import { groupServices } from "../lib/util";
import { StopCard, type CardStop } from "./StopCard";
import { MapView } from "./MapView";
import { Msg } from "./bits";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface Props {
  filter: string;
  onlyFavLines: boolean;
  mapHidden: boolean;
}

export function NearbyView({ filter, onlyFavLines, mapHidden }: Props) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const stops = nearby.value;
  const ids = stops.map((s) => s.id).join(",");

  useEffect(() => {
    setActiveId(null);
    if (!ids) return;
    return watchStops(ids.split(","));
  }, [ids]);

  // Ocultar paradas que no tienen ninguna línea que coincida con el filtro.
  const q = filter.trim().toLowerCase();
  const favLines = favRouteIds.value;
  const t = now.value;
  const visible = stops.map((s, i) => ({ ...s, n: i + 1 })).filter((s) => {
    if (!q && !onlyFavLines) return true;
    const a = arrivals.value.get(s.id);
    if (!a || a.status !== "ok") return true;
    return groupServices(a.items, t).some(
      (g) => (!q || g.line.toLowerCase().includes(q) || g.headsign.toLowerCase().includes(q)) && (!onlyFavLines || favLines.has(g.routeId)),
    );
  });

  const popup = (s: CardStop, n: number) => {
    const a = arrivals.value.get(s.id);
    let body: string;
    if (!a || a.status === "loading") body = `<div class="pop-sub">Cargando horarios…</div>`;
    else if (a.status === "error") body = `<div class="pop-sub">No se pudieron cargar los horarios.</div>`;
    else {
      const svcs = groupServices(a.items, t);
      body = svcs.length
        ? svcs
            .slice(0, 6)
            .map((g) => {
              const m = g.times[0]!;
              return `<div class="pop-row"><span class="line">${esc(g.line)}</span>${esc(g.headsign)}<span class="t${m.live ? " live" : ""}">${m.mins <= 1 ? "llegando" : m.mins + " min"}</span></div>`;
            })
            .join("") + (svcs.length > 6 ? `<div class="pop-sub">y ${svcs.length - 6} más en la lista</div>` : "")
        : `<div class="pop-sub">Sin colectivos en la próxima hora.</div>`;
    }
    return `<div class="pop-title">${n}. ${esc(s.code)}</div><div class="pop-sub">${esc(s.name)} · ${Math.round(s.dist ?? 0)} m</div>${body}`;
  };

  let content;
  const ls = locStatus.value;
  if (ls === "unsupported") content = <Msg title="Tu navegador no da ubicación">Probá desde Chrome o Safari en el celular.</Msg>;
  else if (ls === "denied")
    content = (
      <Msg title="Sin permiso de ubicación">
        Habilitá la ubicación en la configuración del sitio y tocá «Ubicarme». Mientras tanto podés ver tus favoritos.
      </Msg>
    );
  else if (ls === "unavailable")
    content = (
      <Msg title="No pudimos obtener tu ubicación">
        Revisá que el GPS esté activo.
        <br />
        <button type="button" onClick={locate}>
          Reintentar
        </button>
      </Msg>
    );
  else if (!position.value || ls === "locating") content = <Msg title="Buscando tu ubicación…">Permití el acceso a la ubicación para ver las paradas a tu alrededor.</Msg>;
  else if (stopsStatus.value === "loading" && !stops.length) content = <Msg title="Buscando paradas…" />;
  else if (stopsStatus.value === "error")
    content = (
      <Msg title="No se pudieron cargar las paradas">
        El servidor de Mendotran no respondió.
        <br />
        <button type="button" onClick={() => void loadNearby()}>
          Reintentar
        </button>
      </Msg>
    );
  else if (!stops.length) content = <Msg title="No hay paradas en este radio">Probá con un radio más grande.</Msg>;
  else if (!visible.length)
    content = (
      <Msg title={onlyFavLines ? "Ninguna parada cercana tiene tus líneas" : "Ninguna parada cercana tiene esa línea"}>Borrá el filtro o ampliá el radio.</Msg>
    );
  else
    content = visible.map((s) => (
      <StopCard
        key={s.id}
        stop={s}
        n={s.n}
        filter={filter}
        onlyFavLines={onlyFavLines}
        active={s.id === activeId}
        onHeadClick={() => {
          setActiveId(s.id);
          if (!mapHidden) window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
    ));

  return (
    <>
      <MapView
        position={position.value}
        radius={radius.value}
        stops={visible}
        favIds={favStopIds.value}
        activeId={activeId}
        onSelect={setActiveId}
        popup={popup}
        hidden={mapHidden}
      />
      <main>
        <div class="wrap">{content}</div>
      </main>
    </>
  );
}
