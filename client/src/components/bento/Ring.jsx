import { useId } from "react";

/** Progress ring. `value` 0..1. Draws via stroke-dasharray; animates by CSS transition on mount. */
export default function Ring({ value = 0, size = 92, stroke = 7, label, sub }) {
  const id = useId().replace(/:/g, "");
  const r = (size - stroke) / 2, C = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value));
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${Math.round(v * 100)}%`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6a6a6a" /><stop offset="1" stopColor="#fafafa" /></linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#ffffff14" strokeWidth={stroke} />
        <circle className="ring-arc" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${id})`} strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={`${C * v} ${C}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="ring-centre"><b>{label}</b>{sub && <span className="muted sm">{sub}</span>}</div>
    </div>
  );
}
