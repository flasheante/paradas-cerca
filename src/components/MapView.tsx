import { useEffect, useRef } from "preact/hooks";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Position } from "../state/transit";
import type { CardStop } from "./StopCard";

const MENDOZA: L.LatLngTuple = [-32.889833, -68.842812];

interface Props {
  position: Position | null;
  radius: number;
  stops: CardStop[];
  favIds: Set<string>;
  activeId: string | null;
  onSelect: (id: string) => void;
  /** Texto del popup por parada (resumen de próximas salidas). */
  popup: (s: CardStop, n: number) => string;
  hidden: boolean;
}

function pinIcon(n: number, active: boolean, fav: boolean) {
  return L.divIcon({
    className: "",
    html: `<div class="pin${active ? " active" : ""}${fav ? " fav" : ""}">${n}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
}

export function MapView({ position, radius, stops, favIds, activeId, onSelect, popup, hidden }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<{ me?: L.Marker; acc?: L.Circle; radius?: L.Circle; stops: Map<string, L.Marker> }>({ stops: new Map() });
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Crear el mapa una sola vez.
  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: false, zoomSnap: 0.5 }).setView(MENDOZA, 14);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
      layers.current = { stops: new Map() };
    };
  }, []);

  // Mi ubicación.
  useEffect(() => {
    const m = map.current;
    if (!m || !position) return;
    const ll: L.LatLngTuple = [position.lat, position.lon];
    const ly = layers.current;
    if (!ly.me) {
      ly.me = L.marker(ll, {
        icon: L.divIcon({ className: "", html: '<div class="me-dot"></div>', iconSize: [16, 16] }),
        zIndexOffset: 1000,
        keyboard: false,
      })
        .bindTooltip("Estás acá")
        .addTo(m);
      ly.acc = L.circle(ll, { radius: position.acc, color: "#1a73e8", weight: 1, fillOpacity: 0.08 }).addTo(m);
    } else {
      ly.me.setLatLng(ll);
      ly.acc!.setLatLng(ll).setRadius(position.acc);
    }
  }, [position]);

  // Paradas + círculo de radio.
  const stopsKey = stops.map((s) => s.id).join(",");
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const ly = layers.current;
    ly.stops.forEach((mk) => mk.remove());
    ly.stops.clear();
    ly.radius?.remove();
    ly.radius = undefined;
    if (position) {
      ly.radius = L.circle([position.lat, position.lon], { radius, color: "#14322b", weight: 1.5, dashArray: "6 6", fill: false, interactive: false }).addTo(m);
    }
    stops.forEach((s, i) => {
      const mk = L.marker([s.lat, s.lon], { icon: pinIcon(s.n ?? i + 1, false, favIds.has(s.id)), title: `${s.code} · ${s.name}` })
        .bindPopup("", { autoPanPadding: [20, 20] })
        .on("click", () => onSelectRef.current(s.id))
        .addTo(m);
      ly.stops.set(s.id, mk);
    });
    if (ly.radius) m.fitBounds(ly.radius.getBounds(), { padding: [12, 12] });
    else if (stops.length) m.fitBounds(L.latLngBounds(stops.map((s) => [s.lat, s.lon])), { padding: [24, 24], maxZoom: 16 });
  }, [stopsKey, position?.lat, position?.lon, radius]);

  // Íconos (activa / favorita) y contenido de popups.
  useEffect(() => {
    stops.forEach((s, i) => {
      const mk = layers.current.stops.get(s.id);
      if (!mk) return;
      mk.setIcon(pinIcon(s.n ?? i + 1, s.id === activeId, favIds.has(s.id)));
      mk.setPopupContent(popup(s, s.n ?? i + 1));
    });
  });

  // Centrar en la parada activa.
  useEffect(() => {
    const m = map.current;
    const mk = activeId ? layers.current.stops.get(activeId) : undefined;
    if (!m || !mk || hidden) return;
    m.flyTo(mk.getLatLng(), Math.max(m.getZoom(), 17), { duration: 0.5 });
    mk.openPopup();
  }, [activeId]);

  // Leaflet necesita recalcular el tamaño al volver a mostrarse.
  useEffect(() => {
    if (!hidden && map.current) {
      map.current.invalidateSize();
      const r = layers.current.radius;
      if (r) map.current.fitBounds(r.getBounds(), { padding: [12, 12] });
    }
  }, [hidden]);

  return (
    <div class="map-wrap" hidden={hidden}>
      <div ref={el} class="map" aria-label="Mapa de paradas" />
    </div>
  );
}
