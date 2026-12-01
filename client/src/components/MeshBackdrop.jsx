import { useEffect, useRef } from "react";

/**
 * "Constellation Mesh": drifting nodes joined by distance-faded links, with light pulses travelling
 * along links and a soft cursor lens. Monochrome, original code, single 2D canvas.
 *
 *  - Links are found with a uniform spatial grid (cell = link distance), so cost is ~O(n), not O(n^2).
 *  - Node count scales with viewport area and is hard-capped.
 *  - Pauses when the tab is hidden; renders one still frame under prefers-reduced-motion.
 *  - DPR capped at 1.75: this sits behind dense UI, so crispness of hairlines matters less than frame time.
 */
export default function MeshBackdrop({ intensity = 1 }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let w = 0, h = 0, dpr = 1, raf = 0, running = true, last = 0;
    let nodes = [], pulses = [];
    const LINK = 150;                         // max link distance (px)
    const mouse = { x: -9999, y: -9999, active: false };
    const lens = { x: 0, y: 0 };              // eased cursor position

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const r = canvas.getBoundingClientRect();
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.min(110, Math.max(24, Math.round((w * h) / 17000)));
      nodes = Array.from({ length: n }, () => {
        const depth = Math.random();           // 0 far .. 1 near
        const ang = Math.random() * Math.PI * 2;
        const sp = 0.05 + depth * 0.16;
        return {
          x: Math.random() * w, y: Math.random() * h, depth,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
          r: 0.7 + depth * 1.5, ph: Math.random() * 6.283, hub: Math.random() < 0.1,
        };
      });
      pulses = [];
      if (reduce) frame(0, true);
    };

    const spawnPulse = (a, b) => {
      if (pulses.length >= 26) return;
      pulses.push({ a, b, t: 0, sp: 0.35 + Math.random() * 0.5 });
    };

    function frame(now, still = false) {
      const dt = still ? 0 : Math.min(48, now - last || 16);
      last = now;
      const k = dt / 16.67;
      ctx.clearRect(0, 0, w, h);

      // ease cursor lens
      if (mouse.active) { lens.x += (mouse.x - lens.x) * 0.12; lens.y += (mouse.y - lens.y) * 0.12; }

      // move nodes, wrap softly at edges, mild pull toward cursor
      for (const n of nodes) {
        if (!still) {
          n.x += n.vx * k; n.y += n.vy * k;
          if (n.x < -20) n.x = w + 20; else if (n.x > w + 20) n.x = -20;
          if (n.y < -20) n.y = h + 20; else if (n.y > h + 20) n.y = -20;
          if (mouse.active) {
            const dx = lens.x - n.x, dy = lens.y - n.y, d2 = dx * dx + dy * dy;
            if (d2 < 200 * 200 && d2 > 1) { const f = (1 - Math.sqrt(d2) / 200) * 0.035 * k; n.x += dx * f; n.y += dy * f; }
          }
        }
      }

      // spatial grid for link search
      const cols = Math.ceil(w / LINK) + 1, rows = Math.ceil(h / LINK) + 1;
      const grid = new Map();
      for (let i = 0; i < nodes.length; i++) {
        const key = ((nodes[i].x / LINK) | 0) + ((nodes[i].y / LINK) | 0) * cols;
        (grid.get(key) || grid.set(key, []).get(key)).push(i);
      }

      ctx.lineWidth = 1;
      const links = [];
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        const cx = (a.x / LINK) | 0, cy = (a.y / LINK) | 0;
        for (let gy = cy - 1; gy <= cy + 1; gy++) for (let gx = cx - 1; gx <= cx + 1; gx++) {
          if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) continue;
          const cell = grid.get(gx + gy * cols); if (!cell) continue;
          for (const j of cell) {
            if (j <= i) continue;
            const b = nodes[j];
            const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
            if (d2 > LINK * LINK) continue;
            const d = Math.sqrt(d2);
            let al = (1 - d / LINK) * 0.22 * (0.4 + (a.depth + b.depth) * 0.3);
            if (mouse.active) {                                    // brighten links near the lens
              const mx = (a.x + b.x) / 2 - lens.x, my = (a.y + b.y) / 2 - lens.y;
              const md = Math.sqrt(mx * mx + my * my);
              if (md < 220) al += (1 - md / 220) * 0.28;
            }
            ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.6, al * intensity)})`;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
            links.push(i, j);
          }
        }
      }

      // pulses ride existing links
      if (!still && links.length && Math.random() < 0.05 * k) {
        const p = ((Math.random() * (links.length / 2)) | 0) * 2;
        spawnPulse(links[p], links[p + 1]);
      }
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i]; p.t += 0.012 * p.sp * k;
        const a = nodes[p.a], b = nodes[p.b];
        const dx = a.x - b.x, dy = a.y - b.y;
        if (p.t >= 1 || dx * dx + dy * dy > LINK * LINK * 1.5) { pulses.splice(i, 1); continue; }
        const x = a.x + (b.x - a.x) * p.t, y = a.y + (b.y - a.y) * p.t;
        const fade = Math.sin(p.t * Math.PI);
        const g = ctx.createRadialGradient(x, y, 0, x, y, 9);
        g.addColorStop(0, `rgba(255,255,255,${0.85 * fade * intensity})`);
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 9, 0, 6.2832); ctx.fill();
      }

      // nodes (hubs glow)
      for (const n of nodes) {
        const tw = still ? 1 : 0.7 + 0.3 * Math.sin(now * 0.0012 + n.ph);
        let al = (0.25 + n.depth * 0.6) * tw;
        if (mouse.active) {
          const dx = n.x - lens.x, dy = n.y - lens.y, d = Math.sqrt(dx * dx + dy * dy);
          if (d < 180) al = Math.min(1, al + (1 - d / 180) * 0.5);
        }
        if (n.hub) {
          const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r * 8);
          g.addColorStop(0, `rgba(255,255,255,${0.35 * al * intensity})`);
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(n.x, n.y, n.r * 8, 0, 6.2832); ctx.fill();
        }
        ctx.fillStyle = `rgba(255,255,255,${Math.min(1, al * intensity)})`;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r * (n.hub ? 1.5 : 1), 0, 6.2832); ctx.fill();
      }
    }

    const loop = (t) => { if (!running) return; frame(t); raf = requestAnimationFrame(loop); };
    const onMove = (e) => {
      mouse.x = e.clientX; mouse.y = e.clientY;
      if (!mouse.active) { lens.x = e.clientX; lens.y = e.clientY; }
      mouse.active = true;
    };
    const onLeave = () => { mouse.active = false; };
    const onVis = () => {
      cancelAnimationFrame(raf); running = !document.hidden; last = 0;
      if (running && !reduce) raf = requestAnimationFrame(loop);
    };

    resize();
    if (!reduce) raf = requestAnimationFrame(loop);
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      running = false; cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [intensity]);

  return <canvas ref={ref} className="mesh-canvas" aria-hidden="true" />;
}
