import { useId } from "react";

// Greyscale lightness steps for categories. Adjacent steps only differ ~1.4:1, so every slice ALSO gets a
// distinct hatch pattern (below): the key never depends on tone alone.
export const GREYS = ["#fafafa", "#d0d0d0", "#a6a6a6", "#7d7d7d", "#585858", "#3c3c3c"];
export const PATTERNS = ["solid", "diag", "dots", "cross", "horiz", "vert"];

/** <defs> with one SVG <pattern> per category. Use fill={`url(#${ids[i]})`}. */
export function PatternDefs({ ids }) {
  return (
    <defs>
      {PATTERNS.map((p, i) => {
        const g = GREYS[i], bg = "#0e0e0e";
        const common = { id: ids[i], patternUnits: "userSpaceOnUse", width: 7, height: 7 };
        if (p === "solid") return <pattern key={i} {...common}><rect width="7" height="7" fill={g} /></pattern>;
        return (
          <pattern key={i} {...common} patternTransform={p === "diag" ? "rotate(45)" : undefined}>
            <rect width="7" height="7" fill={bg} />
            {p === "diag" && <rect width="3.2" height="7" fill={g} />}
            {p === "dots" && <circle cx="3.5" cy="3.5" r="1.7" fill={g} />}
            {p === "cross" && <><rect y="2.6" width="7" height="1.8" fill={g} /><rect x="2.6" width="1.8" height="7" fill={g} /></>}
            {p === "horiz" && <rect y="2.3" width="7" height="2.4" fill={g} />}
            {p === "vert" && <rect x="2.3" width="2.4" height="7" fill={g} />}
          </pattern>
        );
      })}
    </defs>
  );
}

/** Small legend swatch that renders the same hatch as the slice. */
export function Swatch({ i, size = 14 }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} aria-hidden="true" style={{ flex: "none", borderRadius: 3, border: "1px solid #ffffff22" }}>
      <PatternDefs ids={PATTERNS.map((_, k) => `${id}-${k}`)} />
      <rect width={size} height={size} fill={`url(#${id}-${i % PATTERNS.length})`} />
    </svg>
  );
}

/** Dark glass tooltip used by every chart. rows: [{ label, value, mute }] */
export function ChartTip({ active, title, rows }) {
  if (!active) return null;
  return (
    <div className="ctip">
      {title && <div className="ctip-title">{title}</div>}
      {rows.map((r) => (
        <div className="ctip-row" key={r.label}>
          <span className={r.mute ? "muted" : ""}>{r.label}</span><b>{r.value}</b>
        </div>
      ))}
    </div>
  );
}

export const shortDay = (iso) => {
  const t = new Date().toISOString().slice(0, 10);
  if (iso === t) return "Today";
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
