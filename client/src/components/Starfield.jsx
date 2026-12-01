import { useEffect, useRef } from "react";

/**
 * Monochrome parallax starfield on a single canvas.
 *  - 3 depth bands: far (small, slow, dim) -> near (large, fast, bright)
 *  - a minority of "hero" stars get a radial glow and a thin four-point flare
 *  - cursor parallax is eased (lerp) so it never snaps
 *  - DPR capped at 2, paused when the tab is hidden, one static frame under prefers-reduced-motion
 */
export default function Starfield({ density = 0.00011, className = "" }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, dpr = 1, raf = 0, stars = [], running = true;
    const mouse = { x: 0, y: 0 }, eased = { x: 0, y: 0 };

    const make = () => {
      const count = Math.min(520, Math.round(w * h * density));
      stars = Array.from({ length: count }, () => {
        const z = Math.random() ** 1.6;                       // depth 0 far .. 1 near, biased far
        return {
          x: Math.random() * w, y: Math.random() * h, z,
          r: 0.35 + z * 1.35,
          a: 0.25 + z * 0.65,
          vx: (0.012 + z * 0.05) * (Math.random() < 0.5 ? -1 : 1),
          vy: 0.006 + z * 0.03,
          tw: Math.random() * Math.PI * 2,
          ts: 0.4 + Math.random() * 1.3,
          hero: z > 0.8 && Math.random() < 0.28,
        };
      });
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = canvas.getBoundingClientRect();
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      make();
      if (reduce) draw(0);
    };

    function draw(t) {
      ctx.clearRect(0, 0, w, h);
      eased.x += (mouse.x - eased.x) * 0.06;
      eased.y += (mouse.y - eased.y) * 0.06;
      for (const s of stars) {
        if (!reduce) {
          s.x += s.vx; s.y += s.vy;
          if (s.x < -4) s.x = w + 4; else if (s.x > w + 4) s.x = -4;
          if (s.y > h + 4) { s.y = -4; s.x = Math.random() * w; }
        }
        const px = s.x - eased.x * 26 * s.z;
        const py = s.y - eased.y * 18 * s.z;
        const tw = reduce ? 1 : 0.65 + 0.35 * Math.sin(t * 0.001 * s.ts + s.tw);
        const alpha = Math.min(1, s.a * tw);

        if (s.hero) {
          const g = ctx.createRadialGradient(px, py, 0, px, py, s.r * 9);
          g.addColorStop(0, `rgba(255,255,255,${alpha * 0.55})`);
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(px, py, s.r * 9, 0, 6.2832); ctx.fill();
          ctx.strokeStyle = `rgba(255,255,255,${alpha * 0.45})`;
          ctx.lineWidth = 0.6;
          const L = s.r * 7;
          ctx.beginPath();
          ctx.moveTo(px - L, py); ctx.lineTo(px + L, py);
          ctx.moveTo(px, py - L); ctx.lineTo(px, py + L);
          ctx.stroke();
        }
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.beginPath(); ctx.arc(px, py, s.r, 0, 6.2832); ctx.fill();
      }
    }

    const loop = (t) => { if (!running) return; draw(t); raf = requestAnimationFrame(loop); };
    const onMove = (e) => {
      mouse.x = e.clientX / window.innerWidth - 0.5;
      mouse.y = e.clientY / window.innerHeight - 0.5;
    };
    const onVis = () => {
      cancelAnimationFrame(raf);
      running = !document.hidden;
      if (running && !reduce) raf = requestAnimationFrame(loop);
    };

    resize();
    if (!reduce) raf = requestAnimationFrame(loop);
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    return () => {
      running = false; cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [density]);

  return <canvas ref={ref} className={`starfield ${className}`} aria-hidden="true" />;
}
