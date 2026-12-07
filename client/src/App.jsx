import { useEffect, useState, useCallback } from "react";
import { api, auth, setUnauthorizedHandler } from "./api.js";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Products from "./pages/Products.jsx";
import Billing from "./pages/Billing.jsx";
import Sales from "./pages/Sales.jsx";
import Team from "./pages/Team.jsx";
import Import from "./pages/Import.jsx";
import AppBackdrop from "./components/AppBackdrop.jsx";
import CommandPalette from "./components/CommandPalette.jsx";

const ICON = { Dashboard: "\u25E7", Products: "\u25A4", Billing: "\u25C9", Sales: "\u2261", Team: "\u25CE", Import: "\u2191" };
const TABS = ["Dashboard", "Products", "Billing", "Sales"];

export default function App() {
  const [user, setUser] = useState(null);
  const [shop, setShop] = useState(null);
  const [bg, setBg] = useState(() => localStorage.getItem("stockroom.bg") !== "off");
  const toggleBg = () => setBg((v) => { localStorage.setItem("stockroom.bg", v ? "off" : "on"); return !v; });
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState("Dashboard");
  const [navOpen, setNavOpen] = useState(false);
  const [low, setLow] = useState([]);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const openPalette = useCallback(() => {
    setNavOpen(false);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));
  }, []);
  const selectTab = useCallback((t) => { setTab(t); setNavOpen(false); }, []);

  const logout = useCallback(() => { auth.token = null; setUser(null); setShop(null); setTab("Dashboard"); setNavOpen(false); }, []);
  useEffect(() => { setUnauthorizedHandler(logout); }, [logout]);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e) => { if (e.key === "Escape") setNavOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  // restore session
  useEffect(() => {
    if (!auth.token) return setReady(true);
    api.me().then((m) => { setUser(m); setShop(m.shop); }).catch(() => (auth.token = null)).finally(() => setReady(true));
  }, []);

  useEffect(() => { if (user) api.lowStock().then(setLow).catch(() => {}); }, [tick, user]);

  if (!ready) return null;
  if (!user) return <Login onLogin={(u) => { setUser(u); api.me().then((m) => { setUser(m); setShop(m.shop); }); }} />;

  const isAdmin = user.role === "admin";
  const tabs = isAdmin ? [...TABS, "Team", "Import"] : TABS;
  return (
    <div className={"shell" + (bg ? " has-bg" : "")}>
      <AppBackdrop enabled={bg} />
      <CommandPalette items={[
        ...tabs.map((t) => ({ id: "go-" + t, label: `Go to ${t}`, hint: "navigate", run: () => selectTab(t) })),
        { id: "bg", label: `Turn background ${bg ? "off" : "on"}`, hint: "view", run: toggleBg },
        { id: "out", label: "Sign out", hint: "account", run: logout },
      ]} />
      <header className="mobile-bar">
        <button type="button" className="mobile-menu-btn" onClick={() => setNavOpen((v) => !v)} aria-label="Toggle navigation menu" aria-expanded={navOpen}>
          <span aria-hidden="true">{"\u2630"}</span>
        </button>
        <div className="mobile-brand">
          <span className="mobile-brand-name">Stockroom</span>
          {shop?.name && <span className="mobile-brand-ws">{shop.name}</span>}
        </div>
        <button type="button" className="mobile-cmd-btn" onClick={openPalette} aria-label="Open command menu">
          {"\u2318"}
        </button>
      </header>
      {navOpen && <div className="nav-backdrop" onClick={() => setNavOpen(false)} aria-hidden="true" />}
      <aside className={navOpen ? "open" : ""}>
        <div className="aside-head">
          <div className="brand">Stockroom<div className="ws">{shop?.name}</div></div>
          <button type="button" className="aside-close" onClick={() => setNavOpen(false)} aria-label="Close navigation menu">×</button>
        </div>
        {tabs.map((t) => (
          <button key={t} className={"nav" + (tab === t ? " on" : "")} onClick={() => selectTab(t)}>
            <span className="lbl"><span className="ico">{ICON[t]}</span>{t}</span>
            {t === "Products" && low.length > 0 && <span className="badge">{low.length}</span>}
          </button>
        ))}
        <div className="spacer" />
        <div className="who">
          <div className="avatar">{(user.name || user.username || "?")[0].toUpperCase()}</div>
          <div className="who-text">
            <div>{user.name || user.username}</div>
            <span className={"chip " + user.role}>{user.role}</span>
          </div>
          <button className="linklike" onClick={logout} title="Sign out">Sign out</button>
        </div>
        <button className="linklike bg-toggle" onClick={toggleBg} aria-pressed={bg} title="Animated background">
          Background: {bg ? "on" : "off"}
        </button>
      </aside>
      <main>
        {low.length > 0 && tab !== "Products" && (
          <div className="alert" onClick={() => selectTab("Products")}>
            {"\u26A0"} {low.length} item{low.length > 1 ? "s" : ""} at or below reorder level: {low.slice(0, 3).map((p) => p.name).join(", ")}{low.length > 3 ? "\u2026" : ""}
          </div>
        )}
        {tab === "Dashboard" && <Dashboard tick={tick} user={user} shop={shop} go={selectTab} refresh={refresh} openPalette={openPalette} />}
        {tab === "Products" && <Products tick={tick} refresh={refresh} isAdmin={isAdmin} />}
        {tab === "Billing" && <Billing tick={tick} refresh={refresh} />}
        {tab === "Sales" && <Sales tick={tick} />}
        {tab === "Team" && isAdmin && shop && <Team user={user} shop={shop} onShopChange={setShop} />}
        {tab === "Import" && isAdmin && <Import refresh={refresh} />}
      </main>
    </div>
  );
}
