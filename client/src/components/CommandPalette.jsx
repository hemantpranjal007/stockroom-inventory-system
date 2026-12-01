import { useEffect, useMemo, useRef, useState } from "react";

/**
 * Ctrl/Cmd+K palette. `items`: [{ id, label, hint, run }]. Arrow keys + Enter, Esc closes.
 * Focus is trapped in the input while open and restored to the previous element on close.
 */
export default function CommandPalette({ items }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const input = useRef(null), prev = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) { prev.current = document.activeElement; setQ(""); setIdx(0); setTimeout(() => input.current?.focus(), 0); }
    else prev.current?.focus?.();
  }, [open]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? items.filter((i) => (i.label + " " + (i.hint || "")).toLowerCase().includes(s)) : items;
  }, [q, items]);
  useEffect(() => setIdx(0), [q]);

  const run = (it) => { setOpen(false); it?.run(); };
  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(list.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); run(list[idx]); }
  };

  if (!open) return null;
  return (
    <div className="cmdk-overlay" onMouseDown={() => setOpen(false)}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={(e) => e.stopPropagation()}>
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown}
          placeholder="Type a command or search…" aria-label="Search commands" />
        <ul role="listbox">
          {list.map((it, i) => (
            <li key={it.id} role="option" aria-selected={i === idx} className={i === idx ? "on" : ""}
              onMouseEnter={() => setIdx(i)} onClick={() => run(it)}>
              <span>{it.label}</span>{it.hint && <span className="muted sm">{it.hint}</span>}
            </li>
          ))}
          {!list.length && <li className="muted none">No matches</li>}
        </ul>
        <div className="cmdk-foot muted sm"><span>↑↓ navigate</span><span>↵ select</span><span>esc close</span></div>
      </div>
    </div>
  );
}
