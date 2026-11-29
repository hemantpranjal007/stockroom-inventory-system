import { useEffect, useState } from "react";
import { api } from "./api.js";
import Dashboard from "./pages/Dashboard.jsx";
import Products from "./pages/Products.jsx";
import Billing from "./pages/Billing.jsx";
import Sales from "./pages/Sales.jsx";

const ICON = { Dashboard: "◧", Products: "▤", Billing: "◉", Sales: "≡" };
const TABS = ["Dashboard", "Products", "Billing", "Sales"];

export default function App() {
  const [tab, setTab] = useState("Dashboard");
  const [low, setLow] = useState([]);
  const [tick, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);
  useEffect(() => { api.lowStock().then(setLow).catch(() => {}); }, [tick]);

  return (
    <div className="shell">
      <aside>
        <div className="brand">Stockroom</div>
        {TABS.map((t) => (
          <button key={t} className={"nav" + (tab === t ? " on" : "")} onClick={() => setTab(t)}>
            <span className="lbl"><span className="ico">{ICON[t]}</span>{t}</span>
            {t === "Products" && low.length > 0 && <span className="badge">{low.length}</span>}
          </button>
        ))}
      </aside>
      <main>
        {low.length > 0 && tab !== "Products" && (
          <div className="alert" onClick={() => setTab("Products")}>
            ⚠ {low.length} item{low.length > 1 ? "s" : ""} at or below reorder level: {low.slice(0, 3).map((p) => p.name).join(", ")}
            {low.length > 3 ? "…" : ""}
          </div>
        )}
        {tab === "Dashboard" && <Dashboard tick={tick} />}
        {tab === "Products" && <Products tick={tick} refresh={refresh} />}
        {tab === "Billing" && <Billing tick={tick} refresh={refresh} />}
        {tab === "Sales" && <Sales tick={tick} />}
      </main>
    </div>
  );
}
