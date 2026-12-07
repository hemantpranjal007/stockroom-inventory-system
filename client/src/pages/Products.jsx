import { useEffect, useState } from "react";
import { api, inr, rupeesToPaise, paiseToRupees } from "../api.js";
import { useToast } from "../toast.jsx";
import PageHero from "../components/PageHero.jsx";
import StockBar from "../components/StockBar.jsx";
import { SkeletonRows, EmptyState } from "../components/Skeleton.jsx";

const empty = { sku: "", name: "", category: "General", cost: "", price: "", stock: 0, reorder_level: 5 };

export default function Products({ tick, refresh, isAdmin }) {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState("");
  const [form, setForm] = useState(null);
  const [err, setErr] = useState("");
  const [loadErr, setLoadErr] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => api.products(q).then((r) => { setRows(r); setLoadErr(""); setLoaded(true); }).catch((e) => setLoadErr(e.message)), 150);
    return () => clearTimeout(t);
  }, [q, tick]);

  useEffect(() => {
    if (!form) return;
    const onKey = (e) => { if (e.key === "Escape") setForm(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [form]);

  const edit = (p) => setForm({ ...p, cost: paiseToRupees(p.cost_paise), price: paiseToRupees(p.price_paise) });

  const save = async (e) => {
    e.preventDefault(); setErr("");
    const body = {
      sku: form.sku, name: form.name, category: form.category,
      cost_paise: rupeesToPaise(form.cost), price_paise: rupeesToPaise(form.price),
      stock: Number(form.stock), reorder_level: Number(form.reorder_level),
    };
    try {
      form.id ? await api.updateProduct(form.id, body) : await api.addProduct(body);
      toast(form.id ? "Product updated" : "Product added");
      setForm(null); refresh();
    } catch (x) { setErr(x.message); }
  };
  const adjust = async (p) => {
    const v = prompt(`Adjust stock for ${p.name} (negative to remove):`, "10");
    if (v == null) return;
    try { await api.adjust(p.id, parseInt(v, 10)); toast(`Stock updated for ${p.name}`); refresh(); } catch (x) { toast(x.message, "err"); }
  };
  const del = async (p) => {
    if (!confirm(`Delete ${p.name}?`)) return;
    try { await api.deleteProduct(p.id); toast(`${p.name} deleted`); refresh(); } catch (x) { toast(x.message, "err"); }
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <PageHero variant="products" eyebrow="Catalogue" title="Products"
        summary={<>{rows.length} item{rows.length === 1 ? "" : "s"}{q ? " match your search" : " in stock list"}
          {rows.filter((p) => p.stock <= p.reorder_level).length > 0 && <>, <b className="warn-text">{rows.filter((p) => p.stock <= p.reorder_level).length} low</b></>}.</>}
        actions={<>
          <input className="hero-search" placeholder="Search name, SKU, category" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
          {isAdmin && <button className="primary" onClick={() => { setErr(""); setForm({ ...empty }); }}>+ New product</button>}
        </>} />
      {loadErr && <p className="error" role="alert">Could not load products: {loadErr}</p>}
      <div className="card flush table-card">
        <table>
          <thead><tr><th>SKU</th><th>Name</th><th>Category</th><th className="r">Cost</th><th className="r">Price</th><th className="r">Stock level</th>{isAdmin && <th></th>}</tr></thead>
          <tbody>
            {rows.map((p) => {
              return (
                <tr key={p.id}>
                  <td className="mono">{p.sku}</td><td>{p.name}</td><td className="muted">{p.category}</td>
                  <td className="r">{inr(p.cost_paise)}</td><td className="r">{inr(p.price_paise)}</td>
                  <td className="r stock-cell"><StockBar stock={p.stock} reorder={p.reorder_level} /></td>
                  {isAdmin && (
                    <td className="r actions">
                      <button onClick={() => adjust(p)}>Stock</button>
                      <button onClick={() => { setErr(""); edit(p); }}>Edit</button>
                      <button className="danger" onClick={() => del(p)}>Delete</button>
                    </td>
                  )}
                </tr>
              );
            })}
            {!loaded && <SkeletonRows rows={5} cols={isAdmin ? 7 : 6} />}
            {loaded && !rows.length && (
              <tr><td colSpan={7}><EmptyState title={q ? "No products match your search" : "No products yet"}
                hint={q ? "Try a different name, SKU or category." : isAdmin ? "Add your first product to start tracking stock." : "Ask an admin to add products."}
                action={isAdmin && !q ? <button className="primary" onClick={() => { setErr(""); setForm({ ...empty }); }}>+ New product</button> : null} /></td></tr>
            )}
          </tbody>
        </table>
      </div>

      {form && (
        <div className="modal" onClick={() => setForm(null)}>
          <form className="card dlg" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <h3>{form.id ? "Edit product" : "New product"}</h3>
            <label>SKU<input required disabled={!!form.id} value={form.sku} onChange={set("sku")} /></label>
            <label>Name<input required value={form.name} onChange={set("name")} /></label>
            <label>Category<input value={form.category} onChange={set("category")} /></label>
            <div className="row gap">
              <label>Cost (₹)<input required type="number" min="0" step="0.01" value={form.cost} onChange={set("cost")} /></label>
              <label>Price (₹)<input required type="number" min="0" step="0.01" value={form.price} onChange={set("price")} /></label>
            </div>
            <div className="row gap">
              {!form.id && <label>Opening stock<input type="number" min="0" value={form.stock} onChange={set("stock")} /></label>}
              <label>Reorder level<input type="number" min="0" value={form.reorder_level} onChange={set("reorder_level")} /></label>
            </div>
            {err && <p className="error">{err}</p>}
            <div className="row gap end"><button type="button" onClick={() => setForm(null)}>Cancel</button><button className="primary">Save</button></div>
          </form>
        </div>
      )}
    </>
  );
}
