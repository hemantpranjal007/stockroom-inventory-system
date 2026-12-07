import { useId, useMemo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Sector } from "recharts";
import { inr, inrWhole } from "../api.js";
import { PATTERNS, PatternDefs, Swatch } from "./charts.jsx";

const pct = (v) => (v > 0 && v < 0.01 ? "<1%" : `${Math.round(v * 100)}%`);

/** Hatched greyscale donut. Hover or tap/click a slice OR a legend row to focus it; the centre shows that category (else the total). */
export default function CategoryDonut({ data , bare }) {
  const uid = useId().replace(/:/g, "");
  const ids = PATTERNS.map((_, i) => `${uid}-${i}`);
  const [hovered, setHovered] = useState(null);
  const [pinned, setPinned] = useState(null);
  const hot = hovered ?? pinned;
  const toggle = (i) => { setHovered(null); setPinned((cur) => (cur === i ? null : i)); };
  const total = useMemo(() => data.reduce((n, c) => n + c.value_paise, 0), [data]);
  const sorted = useMemo(() => [...data].sort((a, b) => b.value_paise - a.value_paise), [data]);
  const focus = hot != null ? sorted[hot] : null;

  const renderActive = (p) => <Sector {...p} outerRadius={p.outerRadius + 5} />;

  return (
    <div className={bare ? "chart-bare" : "card chart-card"}>
      <div className="chart-head"><h3>Sales by category</h3></div>
      <div className="donut">
        <ResponsiveContainer width="100%" height={210}>
          <PieChart>
            <PatternDefs ids={ids} />
            <Pie data={sorted} dataKey="value_paise" nameKey="name" innerRadius={62} outerRadius={90} paddingAngle={2}
              stroke="#0e0e0e" strokeWidth={2} activeIndex={hot ?? undefined} activeShape={renderActive}
              onMouseEnter={(_, i) => setHovered(i)} onMouseLeave={() => setHovered(null)}
              onClick={(_, i) => toggle(i)} style={{ cursor: "pointer" }}
              isAnimationActive animationDuration={800}>
              {sorted.map((_, i) => (
                <Cell key={i} fill={`url(#${ids[i % ids.length]})`} opacity={hot == null || hot === i ? 1 : 0.35} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-centre" aria-live="polite">
          <div className="muted sm">{focus ? focus.name : "Total sales"}</div>
          <div className="donut-val">{inrWhole(focus ? focus.value_paise : total)}</div>
          {focus && <div className="muted sm">{pct(focus.value_paise / total)} of total</div>}
        </div>
      </div>

      <ul className="cat-list">
        {sorted.map((c, i) => {
          const share = total ? c.value_paise / total : 0;
          return (
            <li key={c.name} className={hot === i ? "on" : ""} role="button" tabIndex={0} aria-pressed={pinned === i}
              onMouseEnter={() => setHovered(i)} onMouseLeave={() => setHovered(null)}
              onClick={() => toggle(i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(i); } }}>
              <Swatch i={i} />
              <span className="cname">{c.name}</span>
              <span className="cbar"><span style={{ width: `${Math.max(2, share * 100)}%` }} /></span>
              <span className="cpct">{pct(share)}</span>
              <span className="cval">{inr(c.value_paise)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
