import { useEffect, useState } from "react";
import { api, inrWhole } from "../api.js";
import HeroField from "../components/HeroField.jsx";
import CountUp from "../components/CountUp.jsx";
import Sparkline from "../components/Sparkline.jsx";
import RevenueChart from "../components/RevenueChart.jsx";
import CategoryDonut from "../components/CategoryDonut.jsx";
import TopProducts from "../components/TopProducts.jsx";

const greeting = () => { const h = new Date().getHours(); return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };


export default function Dashboard({ tick, user, shop, go }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [days, setDays] = useState(14);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let live = true;                      // ignore a slow response from a superseded range
    setErr(""); setLoading(true);
    api.dashboard(days).then((r) => live && setD(r)).catch((e) => live && setErr(e.message)).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [tick, days]);
  if (err) return <p className="error" role="alert">Could not load dashboard: {err}</p>;
  if (!d) return <p className="muted">Loading…</p>;
  const k = d.kpis;
  // trend: compare the latest half of the window to the earlier half (honest, no invented baseline)
  const rev = d.trend.map((t) => t.revenue_paise), pro = d.trend.map((t) => t.profit_paise);
  const half = Math.floor(rev.length / 2);
  const sum = (arr) => arr.reduce((x, y) => x + y, 0);
  const pct = (arr) => { if (arr.length < 4 || sum(arr.slice(0, half)) === 0) return null; return Math.round(((sum(arr.slice(half)) - sum(arr.slice(0, half))) / sum(arr.slice(0, half))) * 100); };
  const kpiCards = [
    { label: "Revenue", value: k.revenue_paise, format: (v) => inrWhole(v), spark: rev, delta: pct(rev) },
    { label: "Profit", value: k.profit_paise, format: (v) => inrWhole(v), spark: pro, delta: pct(pro) },
    { label: "Orders", value: k.orders, note: "all time" },
    { label: "Stock value (cost)", value: k.stock_value_paise, format: (v) => inrWhole(v), note: `${k.products} products` },
    { label: "Low stock", value: k.low_stock, warn: k.low_stock > 0, note: k.low_stock ? "needs reorder" : "all healthy" },
  ];
  const empty = k.orders === 0;

  return (
    <>
      <section className="hero">
        <HeroField />
        <div className="hero-fade" aria-hidden="true" />
        <div className="hero-body">
          <p className="eyebrow">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="hero-title">{greeting()}, {(user?.username || "there")}.</h1>
          <p className="hero-sub">
            {empty
              ? `${shop?.name || "Your shop"} is ready. Make your first sale to bring this dashboard to life.`
              : <>{shop?.name} has made <b><CountUp value={k.revenue_paise} format={(v) => inrWhole(v)} /></b> across <b><CountUp value={k.orders} /></b> orders
                {k.low_stock > 0 ? <>, and <b className="warn-text">{k.low_stock} item{k.low_stock > 1 ? "s" : ""}</b> need restocking.</> : ", with stock levels healthy."}</>}
          </p>
          <div className="hero-cta">
            <button className="primary" onClick={() => go?.("Billing")}>New sale</button>
            <button onClick={() => go?.("Products")}>Manage stock</button>
            <span className="kbd-hint muted sm"><kbd>Ctrl</kbd> <kbd>K</kbd> for commands</span>
          </div>
        </div>
      </section>

      {empty && <div className="card empty"><b>No sales yet.</b><p className="muted">Go to Billing, add a product to the cart and complete a sale. Charts fill in automatically.</p></div>}

      <div className="grid kpis">
        {kpiCards.map((c, i) => (
          <div className={"card kpi-card" + (c.warn ? " is-warn" : "")} key={c.label} style={{ animationDelay: `${i * 60}ms` }}>
            <div className="kpi-top"><span className="muted sm">{c.label}</span>{c.delta != null && <span className={"delta " + (c.delta >= 0 ? "up" : "down")}>{c.delta >= 0 ? "▲" : "▼"} {Math.abs(c.delta)}%</span>}</div>
            <div className="kpi"><CountUp value={c.value} format={c.format} /></div>
            {c.spark ? <Sparkline data={c.spark} stroke={c.warn ? "#e5b94e" : "#fafafa"} /> : <div className="kpi-note muted sm">{c.note}</div>}
          </div>
        ))}
      </div>

      <div className="grid charts">
        <RevenueChart data={d.trend} days={days} onDays={setDays} loading={loading} />
        <CategoryDonut data={d.byCategory} />
      </div>
      <TopProducts data={d.topProducts} totalRevenue={k.revenue_paise} />
    </>
  );
}
