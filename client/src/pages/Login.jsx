import { useMemo, useState } from "react";
import { api, auth } from "../api.js";
import Backdrop from "../components/Backdrop.jsx";

// Rough strength meter: length + character variety. A hint only; the server enforces the real minimum.
const strength = (p) => {
  let n = 0;
  if (p.length >= 8) n++;
  if (p.length >= 12) n++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) n++;
  if (/\d/.test(p)) n++;
  if (/[^A-Za-z0-9]/.test(p)) n++;
  return Math.min(n, 4);
};
const LABELS = ["Too weak", "Weak", "Okay", "Good", "Strong"];

export default function Login({ onLogin }) {
  const [mode, setMode] = useState("signin");
  const [joinMode, setJoin] = useState(false);
  const [shopName, setShop] = useState("");
  const [inviteCode, setCode] = useState("");
  const [username, setU] = useState("");
  const [password, setP] = useState("");
  const [confirm, setC] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const signup = mode === "signup";
  const score = useMemo(() => strength(password), [password]);
  const mismatch = signup && confirm && confirm !== password;
  const valid = username.trim() && password && (!signup || (password.length >= 8 && confirm === password && (!joinMode || inviteCode.trim().length >= 6)));

  const switchMode = (m) => { setMode(m); setErr(""); setP(""); setC(""); setJoin(false); setCode(""); };

  const submit = async (e) => {
    e.preventDefault();
    if (!valid || busy) return;
    setErr(""); setBusy(true);
    try {
      const r = await (signup
        ? api.signup({ username: username.trim(), password, ...(joinMode ? { inviteCode: inviteCode.trim() } : shopName.trim() ? { shopName: shopName.trim() } : {}) })
        : api.login(username.trim(), password));
      auth.token = r.token;
      onLogin(r.user);
    } catch (x) {
      setErr(x.status === 429 ? "Too many attempts. Wait a minute and try again." : x.message);
    } finally { setBusy(false); }
  };

  const demo = async (u, p) => {
    setErr(""); setBusy(true);
    try { const r = await api.login(u, p); auth.token = r.token; onLogin(r.user); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <div className="login">
      <Backdrop />
      <div className="vignette" aria-hidden="true" />
      <div className="login-wrap">
        <div className="login-brand">
          <div className="logo" aria-hidden="true">S</div>
          <h1>Stockroom</h1>
          <p className="muted">Inventory, billing and sales analytics for small shops and clubs.</p>
        </div>

        <form className="card auth-card" onSubmit={submit} noValidate>
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={!signup} className={!signup ? "on" : ""} onClick={() => switchMode("signin")}>Sign in</button>
            <button type="button" role="tab" aria-selected={signup} className={signup ? "on" : ""} onClick={() => switchMode("signup")}>Create account</button>
          </div>

          <label>Username
            <input autoFocus value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" placeholder="e.g. hemant" />
          </label>

          <label>Password
            <div className="pw">
              <input type={show ? "text" : "password"} value={password} onChange={(e) => setP(e.target.value)}
                autoComplete={signup ? "new-password" : "current-password"} placeholder={signup ? "At least 8 characters" : "Your password"} />
              <button type="button" className="eye" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>{show ? "Hide" : "Show"}</button>
            </div>
          </label>

          {signup && (
            <>
              <div className="meter" aria-live="polite">
                <div className="bars">{[0, 1, 2, 3].map((i) => <span key={i} className={i < score ? `on s${score}` : ""} />)}</div>
                <span className="muted sm">{password ? LABELS[score] : "Use 8+ characters"}</span>
              </div>
              <label>Confirm password
                <input type={show ? "text" : "password"} value={confirm} onChange={(e) => setC(e.target.value)} autoComplete="new-password" />
              </label>
              {mismatch && <p className="error sm">Passwords do not match</p>}
              <div className="seg" role="group" aria-label="Workspace">
                <button type="button" className={!joinMode ? "on" : ""} onClick={() => setJoin(false)}>New workspace</button>
                <button type="button" className={joinMode ? "on" : ""} onClick={() => setJoin(true)}>Join with code</button>
              </div>
              {joinMode ? (
                <label>Invite code
                  <input value={inviteCode} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="From your shop admin" autoCapitalize="characters" />
                </label>
              ) : (
                <label>Shop name <span className="muted sm">(optional)</span>
                  <input value={shopName} onChange={(e) => setShop(e.target.value)} placeholder="e.g. Campus Merch Store" />
                </label>
              )}
              <p className="muted sm hint">
                {joinMode
                  ? "You will join as staff: you can sell and view stock, but not edit products or adjust stock."
                  : "You get your own private workspace and become its admin. Nobody else can see your data."}
              </p>
            </>
          )}

          {err && <p className="error" role="alert">{err}</p>}
          <button className="primary full lg" disabled={!valid || busy}>
            {busy ? "Please wait\u2026" : signup ? "Create account" : "Sign in"}
          </button>

          {!signup && (
            <div className="demo">
              <span className="muted sm">Demo accounts</span>
              <div className="row gap">
                <button type="button" onClick={() => demo("admin", "admin12345")} disabled={busy}>Admin</button>
                <button type="button" onClick={() => demo("staff", "staff12345")} disabled={busy}>Staff</button>
              </div>
            </div>
          )}
        </form>
        <p className="login-foot muted sm">Private workspaces · Role-based access · Encrypted passwords</p>
      </div>
    </div>
  );
}
