import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useToast } from "../toast.jsx";
import PageHero from "../components/PageHero.jsx";

export default function Team({ user, shop, onShopChange }) {
  const toast = useToast();
  const [members, setMembers] = useState([]);
  const [form, setForm] = useState({ username: "", password: "", role: "staff" });
  const [err, setErr] = useState("");
  const load = () => api.team().then(setMembers).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const copy = async () => {
    try { await navigator.clipboard.writeText(shop.invite_code); toast("Invite code copied"); }
    catch { toast("Copy failed. Select the code manually.", "err"); }
  };
  const rotate = async () => {
    if (!confirm("Generate a new code? The old code stops working immediately.")) return;
    try { const s = await api.rotateInvite(); onShopChange(s); toast("New invite code generated"); } catch (e) { toast(e.message, "err"); }
  };
  const add = async (e) => {
    e.preventDefault(); setErr("");
    try { await api.addMember(form); setForm({ username: "", password: "", role: "staff" }); toast("Member added"); load(); }
    catch (x) { setErr(x.message); }
  };

  return (
    <>
      <PageHero variant="team" eyebrow={shop.name} title="Team"
        summary={<>{members.length} member{members.length === 1 ? "" : "s"}. Share the invite code to add staff.</>} />
      <div className="grid two-even">
        <div className="card">
          <h3>Invite code</h3>
          <p className="muted sm">Share this with staff. They choose "Join with code" when creating their account and land in <b>{shop.name}</b> as staff.</p>
          <div className="code-row">
            <code className="invite">{shop.invite_code}</code>
            <button onClick={copy}>Copy</button>
            <button className="danger" onClick={rotate}>Regenerate</button>
          </div>
        </div>
        <form className="card" onSubmit={add}>
          <h3>Add a member directly</h3>
          <label>Username<input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></label>
          <label>Temporary password<input required type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
          <label>Role
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="staff">Staff (sell and view)</option><option value="admin">Admin (full access)</option>
            </select>
          </label>
          {err && <p className="error" role="alert">{err}</p>}
          <button className="primary">Add member</button>
        </form>
      </div>
      <div className="card flush table-card" style={{ marginTop: 16 }}>
        <table>
          <thead><tr><th>Username</th><th>Role</th><th>Joined</th></tr></thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id}>
                <td><span className="av">{m.username[0].toUpperCase()}</span>{m.username}{m.id === user.id && <span className="muted sm"> (you)</span>}</td>
                <td><span className={"chip " + m.role}>{m.role}</span></td>
                <td className="muted">{new Date(m.created_at + "Z").toLocaleDateString("en-IN")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
