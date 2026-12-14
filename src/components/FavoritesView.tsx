import { useEffect, useState } from "preact/hooks";
import { favStops, favLines, toggleLine, syncStatus } from "../state/favorites";
import { arrivals, nearby, now, position, watchStops } from "../state/transit";
import { authEnabled, user } from "../state/auth";
import { distance, groupServices } from "../lib/util";
import { StopCard } from "./StopCard";
import { LineBadge, Msg, StarButton, Time } from "./bits";

interface Props {
  onShowLine: (shortName: string) => void;
  onOpenAccount: () => void;
}

export function FavoritesView({ onShowLine, onOpenAccount }: Props) {
  const [editing, setEditing] = useState(false);
  const stops = favStops.value;
  const lines = favLines.value;
  const pos = position.value;
  const ids = stops.map((s) => s.stopId).join(",");

  useEffect(() => {
    if (!ids) return;
    return watchStops(ids.split(","));
  }, [ids]);

  // Para cada línea favorita: la próxima salida entre las paradas que ya tenemos cargadas.
  const t = now.value;
  const stopInfo = new Map<string, { code: string; dist?: number }>();
  for (const s of nearby.value) stopInfo.set(s.id, { code: s.code, dist: s.dist });
  for (const s of stops) if (!stopInfo.has(s.stopId)) stopInfo.set(s.stopId, { code: s.code, dist: pos ? distance(pos, s) : undefined });

  const nextFor = (routeId: string) => {
    let best: { mins: number; live: boolean; code: string; dist?: number; headsign: string } | null = null;
    for (const [id, info] of stopInfo) {
      const a = arrivals.value.get(id);
      if (!a || a.status !== "ok") continue;
      for (const g of groupServices(a.items, t)) {
        if (g.routeId !== routeId) continue;
        const d = g.times[0]!;
        // Preferir la parada más cercana si la diferencia de tiempo es chica.
        const score = d.mins + (info.dist ?? 0) / 75;
        const bestScore = best ? best.mins + (best.dist ?? 0) / 75 : Infinity;
        if (score < bestScore) best = { ...d, code: info.code, dist: info.dist, headsign: g.headsign };
      }
    }
    return best;
  };

  const sorted = pos
    ? stops.map((s) => ({ s, dist: distance(pos, s) }))
    : stops.map((s) => ({ s, dist: undefined as number | undefined }));

  return (
    <main>
      <div class="wrap">
        {authEnabled && !user.value && (stops.length > 0 || lines.length > 0) && (
          <div class="notice">
            Tus favoritos están guardados solo en este dispositivo.{" "}
            <button type="button" class="link" onClick={onOpenAccount}>
              Iniciá sesión
            </button>{" "}
            para tenerlos en todos lados.
          </div>
        )}
        {user.value && syncStatus.value === "pending" && <div class="notice">Sin conexión: los cambios se guardan cuando vuelva internet.</div>}

        <h2 class="section-title">
          Paradas
          {stops.length > 0 && (
            <button type="button" class="ghost" onClick={() => setEditing(!editing)}>
              {editing ? "Listo" : "Editar"}
            </button>
          )}
        </h2>
        {!stops.length ? (
          <Msg title="Todavía no tenés paradas favoritas">Tocá la ☆ de una parada en «Cerca» para tenerla siempre a mano, estés donde estés.</Msg>
        ) : (
          sorted.map(({ s, dist }, i) => (
            <StopCard
              key={s.stopId}
              stop={{ id: s.stopId, code: s.code, name: s.name, lat: s.lat, lon: s.lon, dist }}
              fav={s}
              editing={editing}
              index={i}
              total={stops.length}
            />
          ))
        )}

        <h2 class="section-title">Líneas</h2>
        {!lines.length ? (
          <Msg title="Todavía no tenés líneas favoritas">Tocá la ☆ junto a una línea para resaltarla en todas las paradas y filtrar por tus líneas.</Msg>
        ) : (
          <div class="lines-grid">
            {lines.map((l) => {
              const nx = nextFor(l.routeId);
              return (
                <div class="line-card" key={l.routeId}>
                  <LineBadge line={l.shortName} color={l.color} />
                  <div>
                    {l.longName && <div class="sub">{l.longName}</div>}
                    <div class="next-at">
                      {nx ? (
                        <>
                          <Time t={nx} first /> en {nx.code}
                          {nx.dist != null && ` (${Math.round(nx.dist)} m)`}
                        </>
                      ) : (
                        <span class="sub">Sin salidas próximas en tus paradas cargadas</span>
                      )}
                      {" · "}
                      <button type="button" class="link" onClick={() => onShowLine(l.shortName)}>
                        Ver cerca
                      </button>
                    </div>
                  </div>
                  <StarButton on label={`la línea ${l.shortName}`} onToggle={() => toggleLine(l)} />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
