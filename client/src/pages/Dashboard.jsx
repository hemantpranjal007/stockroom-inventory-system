import { useEffect, useState } from "react";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar, PieChart, Pie, Cell,
  CartesianGrid, Legend, LabelList,
} from "recharts";
import { api, inr } from "../api.js";

// All >= 3:1 against the #111 panel. Distinct in lightness AND tint so they separate without color alone.
const SLICES = ["#fafafa", "#9fb4ff", "#7fdcc2", "#f2c46d", "#e58fb0", "#b6b6b6", "#8a7fe0"];
const compact = (n) => "₹" + new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(n);

const tip = {
  contentStyle: { background: "#1a1a1a", border: "1px solid #3a3a3a", borderRadius: 8, fontSize: 13 },
  itemStyle: { color: "#fafafa" },
  labelStyle: { color: "#b3b3b3", marginBottom: 4 },
  cursor: { stroke: "#444" },
};
const axis = { fill: "#b3b3b3", fontSize: 12 };

export default function Dashboard({ tick }) {
  const [d, setD] = useState(null);
  useEffect(() => { api.dashboard().then(setD); }, [tick]);
  if (!d) return <p className="muted">Loading…</p>;
  const k = d.kpis;
  const cards = [
    ["Revenue", inr(k.revenue)], ["Profit", inr(k.profit)], ["Orders", k.orders],
    ["Stock value (cost)", inr(k.stockValue)], ["Products", k.products], ["Low stock", k.lowStock, k.lowStock > 0],
  ];
  const catTotal = d.byCategory.reduce((s, c) => s + c.value, 0);

  return (
    <>
      <h1>Overview</h1>
      <div className="grid kpis">
        {cards.map(([l, v, warn]) => (
          <div className="card" key={l}>
            <div className="muted sm">{l}</div>
            <div className="kpi" style={warn ? { color: "var(--warn)" } : null}>{v}</div>
          </div>
        ))}
      </div>

      <div className="grid two">
        <div className="card">
          <h3>Revenue &amp; profit · 14 days</h3>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={d.trend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#242424" vertical={false} />
              <XAxis dataKey="d" tick={axis} tickFormatter={(s) => s.slice(5)} tickLine={false} axisLine={{ stroke: "#333" }} />
              <YAxis tick={axis} width={56} tickFormatter={compact} tickLine={false} axisLine={false} />
              <Tooltip {...tip} formatter={(v, n) => [inr(v), n]} />
              <Legend verticalAlign="top" align="right" height={30} iconType="plainline" wrapperStyle={{ color: "#fafafa", fontSize: 13 }} />
              <Line name="Revenue" type="monotone" dataKey="revenue" stroke="#fafafa" strokeWidth={2.5} dot={{ r: 2.5, fill: "#fafafa" }} activeDot={{ r: 5 }} />
              <Line name="Profit" type="monotone" dataKey="profit" stroke="#7fdcc2" strokeWidth={2.5} dot={{ r: 2.5, fill: "#7fdcc2" }} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="card">
          <h3>Sales by category</h3>
          <ResponsiveContainer width="100%" height={190}>
            <PieChart>
              <Pie data={d.byCategory} dataKey="value" nameKey="name" innerRadius={52} outerRadius={84} paddingAngle={2} stroke="#111" strokeWidth={2}>
                {d.byCategory.map((_, i) => <Cell key={i} fill={SLICES[i % SLICES.length]} />)}
              </Pie>
              <Tooltip {...tip} formatter={(v, n) => [inr(v), n]} />
            </PieChart>
          </ResponsiveContainer>
          <ul className="legend">
            {d.byCategory.map((c, i) => (
              <li key={c.name}>
                <span className="dot" style={{ background: SLICES[i % SLICES.length] }} />
                <span className="name">{c.name}</span>
                <span className="pct">{Math.round((c.value / catTotal) * 100)}%</span>
                <span className="val">{inr(c.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="card">
        <h3>Top products by revenue</h3>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={d.topProducts} layout="vertical" margin={{ left: 8, right: 90, top: 4, bottom: 4 }} barCategoryGap={10}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="name" width={150} tick={{ ...axis, fill: "#e6e6e6", fontSize: 13 }} tickLine={false} axisLine={false} />
            <Tooltip {...tip} cursor={{ fill: "#ffffff0d" }} formatter={(v, n, p) => [`${inr(v)} · ${p.payload.qty} units`, "Revenue"]} />
            <Bar dataKey="revenue" fill="#fafafa" radius={[0, 4, 4, 0]}>
              <LabelList dataKey="revenue" position="right" formatter={inr} fill="#fafafa" fontSize={13} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}
