import type { Departure } from "../lib/util";
import { lineStyle } from "../lib/util";

export function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linejoin="round"
      />
    </svg>
  );
}

export function StarButton(props: { on: boolean; label: string; onToggle: () => void; small?: boolean }) {
  return (
    <button
      type="button"
      class={`star${props.small ? " sm" : ""}`}
      aria-pressed={props.on}
      aria-label={props.on ? `Quitar ${props.label} de favoritos` : `Agregar ${props.label} a favoritos`}
      title={props.on ? "Quitar de favoritos" : "Agregar a favoritos"}
      onClick={(e) => {
        e.stopPropagation();
        props.onToggle();
      }}
    >
      <StarIcon filled={props.on} />
    </button>
  );
}

export function LineBadge({ line, color }: { line: string; color?: string | null }) {
  return (
    <span class="line" style={lineStyle(color ?? undefined)}>
      {line}
    </span>
  );
}

export function Time({ t, first }: { t: Departure; first: boolean }) {
  const cls = ["t", first ? "next" : "later", t.live ? "live" : "", t.mins <= 1 ? "now" : ""].filter(Boolean).join(" ");
  return <span class={cls}>{t.mins <= 1 ? "llegando" : `${t.mins} min`}</span>;
}

export function Msg({ title, children }: { title: string; children?: preact.ComponentChildren }) {
  return (
    <div class="msg" role="status">
      <strong>{title}</strong>
      {children}
    </div>
  );
}
