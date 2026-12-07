import { useEffect, useMemo, useRef, useState } from "react";
import { api, inr, newKey } from "../api.js";
import { useToast } from "../toast.jsx";
import PageHero from "../components/PageHero.jsx";
import StockBar from "../components/StockBar.jsx";
import CountUp from "../components/CountUp.jsx";
import { EmptyState } from "../components/Skeleton.jsx";

export default function Billing({ tick, refresh }) {
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [q, setQ] = useState("");
  const [cart, setCart] = useState({});
  const [customer, setCustomer] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [cat, setCat] = useState("All");
  const [pop, setPop] = useState(null);   // id of the tile that was just added, drives a one-shot pulse
  // One key per cart attempt: a double click or network retry replays the same sale instead of duplicating it.
  const keyRef = useRef(newKey());
  const cartRef = useRef(null);
  const [cartInView, setCartInView] = useState(true);

  useEffect(() => {
    const el = cartRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(([entry]) => setCartInView(entry.isIntersecting), { threshold: 0.1 });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => { api.products().then(setProducts).catch((e) => setErr(e.message)); }, [tick]);
  const byId = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])), [products]);

  const touch = (c) => { keyRef.current = newKey(); setCart(c); };
  const add = (p) => {
    const cur = cart[p.id] || 0;
    if (cur + 1 > p.stock) return setErr(`Only ${p.stock} of ${p.name} in stock`);
    setErr(""); touch({ ...cart, [p.id]: cur + 1 }); setPop(p.id); setTimeout(() => setPop((x) => (x === p.id ? null : x)), 380);
  };
  const setQty = (id, v) => {
    const n = Math.max(0, Math.min(parseInt(v || 0, 10), byId[id].stock));
    const c = { ...cart }; n ? (c[id] = n) : delete c[id]; touch(c);
  };
  const step = (id, d) => setQty(id, (cart[id] || 0) + d);
  const cats = useMemo(() => ["All", ...Array.from(new Set(products.map((p) => p.category))).sort()], [products]);
  const lines = Object.entries(cart).map(([id, qty]) => ({ p: byId[id], qty })).filter((l) => l.p);
  const itemCount = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.p.price_paise * l.qty, 0);

  const checkout = async () => {
    if (busy) return;
    setErr(""); setBusy(true);
    try {
      const s = await api.sell({ customer, idempotencyKey: keyRef.current, items: lines.map((l) => ({ product_id: l.p.id, qty: l.qty })) });
      setDone(s); setCart({}); setCustomer(""); keyRef.current = newKey(); toast(`Sale ${s.invoice_no} recorded`); refresh();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  const shown = products.filter((p) => (cat === "All" || p.category === cat) && (p.name + p.sku).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHero variant="billing" eyebrow="Point of sale" title="Billing"
        summary={lines.length ? <>{lines.reduce((n, l) => n + l.qty, 0)} item{lines.reduce((n, l) => n + l.qty, 0) === 1 ? "" : "s"} in cart, <b>{inr(total)}</b>.</> : "Tap a product to start a sale."} />
      <div className="grid billing">
        <div>
          <input className="full" placeholder="Search products…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
          <div className="chips" role="tablist" aria-label="Category">
            {cats.map((c) => (
              <button key={c} role="tab" aria-selected={c === cat} className={"chip-btn" + (c === cat ? " on" : "")} onClick={() => setCat(c)}>{c}</button>
            ))}
          </div>
          <div className="tiles">
            {shown.map((p) => {
              const inCart = cart[p.id] || 0;
              return (
                <button key={p.id} className={"tile" + (pop === p.id ? " pop" : "") + (inCart ? " in-cart" : "")} disabled={p.stock - inCart <= 0} onClick={() => add(p)}>
                  {inCart > 0 && <span className="tile-badge">{inCart}</span>}
                  <div className="tile-name">{p.name}</div>
                  <div className="muted sm">{p.sku} · {p.category}</div>
                  <StockBar stock={p.stock - inCart} reorder={p.reorder_level} compact />
                  <div className="tile-foot"><span className="price">{inr(p.price_paise)}</span><span className="muted sm">{p.stock - inCart} left</span></div>
                </button>
              );
            })}
            {!shown.length && <div className="tiles-empty"><EmptyState title="Nothing matches" hint="Clear the search or pick another category." /></div>}
          </div>
        </div>
        <div className="card cart" ref={cartRef}>
          <h3>Cart</h3>
          <input placeholder="Customer (optional)" value={customer} onChange={(e) => setCustomer(e.target.value)} />
          {lines.length === 0 && <EmptyState title="Cart is empty" hint="Tap a product to add it." />}
          {lines.map(({ p, qty }) => (
            <div className="line" key={p.id}>
              <div className="l-name">{p.name}<div className="muted sm">{inr(p.price_paise)} each</div></div>
              <div className="stepper" role="group" aria-label={`Quantity for ${p.name}`}>
                <button type="button" onClick={() => step(p.id, -1)} aria-label="Decrease">−</button>
                <input type="number" min="0" max={p.stock} value={qty} onChange={(e) => setQty(p.id, e.target.value)} aria-label="Quantity" />
                <button type="button" onClick={() => step(p.id, 1)} disabled={qty >= p.stock} aria-label="Increase">+</button>
              </div>
              <div className="r l-amt">{inr(p.price_paise * qty)}</div>
              <button type="button" className="l-x" onClick={() => setQty(p.id, 0)} aria-label={`Remove ${p.name}`}>×</button>
            </div>
          ))}
          <div className="total"><span>Total</span><span className="total-val"><CountUp value={total} format={(v) => inr(Math.round(v))} ms={350} /></span></div>
          {err && <p className="error" role="alert">{err}</p>}
          <button className="primary full" disabled={!lines.length || busy} onClick={checkout}>{busy ? "Processing…" : lines.length ? `Complete sale · ${inr(total)}` : "Complete sale"}</button>
          {done && (
            <p className="ok">Sale {done.invoice_no} recorded ·{" "}
              <a href={api.invoiceUrl(done.id)} target="_blank" rel="noreferrer">Open invoice PDF</a></p>
          )}
        </div>
      </div>
      {lines.length > 0 && !cartInView && (
        <div className="mobile-cart-bar">
          <div>
            <b>{itemCount} item{itemCount === 1 ? "" : "s"}</b>
            <span className="muted"> · </span>
            <span className="tabnum">{inr(total)}</span>
          </div>
          <button type="button" className="primary" onClick={() => cartRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
            View cart ↓
          </button>
        </div>
      )}
    </>
  );
}
