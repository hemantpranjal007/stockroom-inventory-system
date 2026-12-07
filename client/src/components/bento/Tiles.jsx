import { useEffect, useMemo, useState } from "react";
import { api, inr, inrWhole } from "../../api.js";
import CountUp from "../CountUp.jsx";
import Sparkline from "../Sparkline.jsx";
import StockBar from "../StockBar.jsx";
import Ring from "./Ring.jsx";
import { shortDay } from "../charts.jsx";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const weekday = (iso) => (new Date(iso + "T00:00:00").getDay() + 6) % 7;     // Mon=0

/** Big number + delta chip + sparkline, used by the revenue hero. */
export function Delta({ value }) {
  if (value == null) return null;
  return <span className={"delta " + (value >= 0 ? "up" : "down")}>{value >= 0 ? "▲" : "▼"} {Math.abs(value)}%</span>;
}

export function MarginTile({ trend }) {
  const rev = trend.reduce((n, t) => n + t.revenue_paise, 0), pro = trend.reduce((n, t) => n + t.profit_paise, 0);
  const margin = rev ? pro / rev : 0;
  return (
    <div className="margin-tile">
      <Ring value={margin} label={`${Math.round(margin * 100)}%`} sub="margin" />
      <div className="mt-meta">
        <div className="muted sm">Profit in window</div>
        <div className="mt-num"><CountUp value={pro} format={inrWhole} /></div>
        <Sparkline data={trend.map((t) => t.profit_paise)} height={34} stroke="#fafafa" />
      </div>
    </div>
  );
}

export function StatTile({ label, value, format, note, warn }) {
  return (
    <div className={"stat-tile" + (warn ? " is-warn" : "")}>
      <div className="muted sm">{label}</div>
      <div className="stat-num"><CountUp value={value} format={format} /></div>
      {note && <div className="muted sm">{note}</div>}
    </div>
  );
}

/** Weekday rhythm: 7 bars summing the window by weekday; today's weekday is outlined. */
export function RhythmTile({ trend }) {
  const { totals, max, best } = useMemo(() => {
    const t = Array(7).fill(0);
    for (const p of trend) t[weekday(p.d)] += p.revenue_paise;
    const mx = Math.max(1, ...t);
    return { totals: t, max: mx, best: t.indexOf(Math.max(...t)) };
  }, [trend]);
  const today = (new Date().getDay() + 6) % 7;
  return (
    <div className="rhythm">
      <div className="rh-bars">
        {totals.map((v, i) => (
          <div key={i} className={"rh-col" + (i === best ? " best" : "") + (i === today ? " today" : "")} title={`${WEEK[i]}: ${inr(v)}`}>
            <span className="rh-bar" style={{ height: `${Math.max(4, (v / max) * 100)}%`, animationDelay: `${i * 50}ms` }} />
            <span className="rh-lbl">{WEEK[i][0]}</span>
          </div>
        ))}
      </div>
      <p className="muted sm">Strongest on <b>{WEEK[best]}</b> in this window.</p>
    </div>
  );
}

/** Best and quietest ACTIVE day (days with zero sales are excluded from "quietest"). */
export function DaysTile({ trend }) {
  const active = trend.filter((t) => t.revenue_paise > 0);
  if (active.length < 2) return <p className="muted sm">Needs at least two days with sales.</p>;
  const best = active.reduce((a, b) => (b.revenue_paise > a.revenue_paise ? b : a));
  const low = active.reduce((a, b) => (b.revenue_paise < a.revenue_paise ? b : a));
  const Row = ({ k, d }) => (
    <div className="day-row"><span className="muted sm">{k}</span><b>{shortDay(d.d)}</b><span className="tabnum">{inr(d.revenue_paise)}</span></div>
  );
  return <div className="days"><Row k="Best day" d={best} /><Row k="Quietest" d={low} /></div>;
}

/** Restock queue: lowest-stock first, each row shows the bar and a one-click +10 for admins. */
export function RestockTile({ isAdmin, tick, onChange, go }) {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(null);
  useEffect(() => { api.lowStock().then(setRows).catch(() => setRows([])); }, [tick]);
  const bump = async (p) => {
    setBusy(p.id);
    try { await api.adjust(p.id, 10, "restock"); onChange?.(); } finally { setBusy(null); }
  };
  if (!rows) return <div className="skel" style={{ width: "70%" }} />;
  if (!rows.length) return <p className="muted sm">Every product is above its reorder level.</p>;
  return (
    <ul className="restock">
      {rows.slice(0, 5).map((p) => (
        <li key={p.id}>
          <div className="rs-name"><span>{p.name}</span><span className="muted sm">{p.sku}</span></div>
          <StockBar stock={p.stock} reorder={p.reorder_level} />
          {isAdmin && <button className="mini" disabled={busy === p.id} onClick={() => bump(p)} aria-label={`Add 10 to ${p.name}`}>+10</button>}
        </li>
      ))}
      {rows.length > 5 && <li className="more"><button className="linklike" onClick={() => go?.("Products")}>+{rows.length - 5} more in Products</button></li>}
    </ul>
  );
}

export function RecentTile({ tick, go }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.sales({ limit: 5 }).then((r) => setRows(r.data)).catch(() => setRows([])); }, [tick]);
  if (!rows) return <div className="skel" style={{ width: "60%" }} />;
  if (!rows.length) return <p className="muted sm">No sales yet.</p>;
  return (
    <ul className="recent">
      {rows.map((s) => (
        <li key={s.id}>
          <span className="av">{(s.customer || "W")[0].toUpperCase()}</span>
          <div className="rc-main"><span>{s.customer}</span><span className="muted sm">{s.invoice_no}</span></div>
          <b className="tabnum">{inr(s.total_paise)}</b>
        </li>
      ))}
      <li className="more"><button className="linklike" onClick={() => go?.("Sales")}>All sales</button></li>
    </ul>
  );
}

export function ActionsTile({ go, isAdmin, onPalette }) {
  const items = [
    { k: "New sale", d: "Open billing", to: "Billing", primary: true },
    ...(isAdmin ? [{ k: "Add product", d: "Catalogue", to: "Products" }] : []),
    { k: "Sales history", d: "Invoices", to: "Sales" },
  ];
  return (
    <div className="actions-tile">
      {items.map((a) => (
        <button key={a.k} className={a.primary ? "primary" : ""} onClick={() => go?.(a.to)}><b>{a.k}</b><span>{a.d}</span></button>
      ))}
      <button onClick={onPalette}><b>Command menu</b><span className="kbd-only"><kbd>Ctrl</kbd> <kbd>K</kbd></span><span className="touch-only">Quick jump</span></button>
    </div>
  );
}
