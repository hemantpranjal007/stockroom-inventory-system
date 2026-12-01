import { useId } from "react";

// Tiny dependency-free area sparkline. `data` is an array of numbers; empty/flat data renders a baseline.
export default function Sparkline({ data = [], width = 120, height = 36, stroke = "#fafafa" }) {
  const id = useId();
  const pts = data.length > 1 ? data : [0, 0];
  const max = Math.max(...pts), min = Math.min(...pts), span = max - min || 1;
  const x = (i) => (i / (pts.length - 1)) * width;
  const y = (v) => height - 3 - ((v - min) / span) * (height - 8);
  const line = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${width},${height} L0,${height} Z`;
  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={stroke} stopOpacity=".32" /><stop offset="1" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
