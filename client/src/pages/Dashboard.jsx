import { useEffect, useState } from "react";
import { api, inrWhole } from "../api.js";
import HeroField from "../components/HeroField.jsx";
import CountUp from "../components/CountUp.jsx";
import RevenueChart from "../components/RevenueChart.jsx";
import CategoryDonut from "../components/CategoryDonut.jsx";
import TopProducts from "../components/TopProducts.jsx";
import Tile from "../components/bento/Tile.jsx";
import { Delta, MarginTile, StatTile, RhythmTile, DaysTile, RestockTile, RecentTile, ActionsTile } from "../components/bento/Tiles.jsx";

const greeting = () => { const h = new Date().getHours(); return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };


export default function Dashboard({ tick, user, shop, go, refresh, openPalette }) {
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

      <div className="bento">
        <Tile span={8} rows={2} tone="hero" delay={0} className="t-revenue"
          title="Revenue" aside={<Delta value={pct(rev)} />}>
          <RevenueChart bare data={d.trend} days={days} onDays={setDays} loading={loading} />
        </Tile>

        <Tile span={4} delay={60} title="Profit & margin"><MarginTile trend={d.trend} /></Tile>
        <Tile span={4} delay={90} title="Weekly rhythm"><RhythmTile trend={d.trend} /></Tile>

        <Tile span={3} delay={120}><StatTile label="Orders" value={k.orders} note="all time" /></Tile>
        <Tile span={3} delay={150}>
          <StatTile label="Average order" value={k.orders ? Math.round(k.revenue_paise / k.orders) : 0} format={inrWhole} note="all-time revenue / orders" />
        </Tile>
        <Tile span={6} delay={180} title="Sales by category"><CategoryDonut bare data={d.byCategory} /></Tile>

        <Tile span={5} delay={210} className={k.low_stock ? "is-warn" : ""} title="Restock queue"
          aside={k.low_stock ? <span className="warn-text sm">{k.low_stock} low</span> : null}>
          <RestockTile isAdmin={user?.role === "admin"} tick={tick} onChange={refresh} go={go} />
        </Tile>
        <Tile span={4} delay={240} title="Top products"><TopProducts bare data={d.topProducts} totalRevenue={k.revenue_paise} /></Tile>
        <Tile span={3} delay={270} title="Recent sales"><RecentTile tick={tick} go={go} /></Tile>

        <Tile span={4} delay={300} title="Best & quietest day"><DaysTile trend={d.trend} /></Tile>
        <Tile span={4} delay={330}><StatTile label="Stock value (at cost)" value={k.stock_value_paise} format={inrWhole} note={`${k.products} products`} /></Tile>
        <Tile span={4} delay={360} className="t-actions" title="Quick actions"><ActionsTile go={go} isAdmin={user?.role === "admin"} onPalette={openPalette} /></Tile>
      </div>
    </>
  );
}
