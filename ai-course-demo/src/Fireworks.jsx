import { useEffect, useRef } from "react";

const COLORS = ["#ef4444", "#f59e0b", "#eab308", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899", "#dc2626", "#16a34a"];
const GRAVITY = 0.06;

// Full-screen fireworks drawn on a canvas behind the page. Never blocks clicks.
export default function Fireworks({ running }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!running) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0;
    let h = 0;
    let raf = 0;
    let nextLaunch = 0;
    const rockets = [];
    const sparks = [];

    function resize() {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function launch() {
      rockets.push({
        x: w * (0.1 + Math.random() * 0.8),
        y: h,
        vx: (Math.random() - 0.5) * 1.5,
        vy: -(Math.sqrt(h) * 0.42 + Math.random() * 2),
        burstY: h * (0.15 + Math.random() * 0.35),
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
      });
    }

    function burst(r) {
      const count = 50 + Math.floor(Math.random() * 30);
      const twoTone = Math.random() < 0.4 ? COLORS[Math.floor(Math.random() * COLORS.length)] : r.color;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.2;
        const speed = 1.5 + Math.random() * 3.5;
        const life = 60 + Math.random() * 40;
        sparks.push({
          x: r.x,
          y: r.y,
          px: r.x,
          py: r.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life,
          maxLife: life,
          color: i % 2 ? r.color : twoTone,
        });
      }
    }

    function frame(t) {
      ctx.clearRect(0, 0, w, h);

      if (t > nextLaunch) {
        launch();
        if (Math.random() < 0.3) launch();
        nextLaunch = t + 500 + Math.random() * 900;
      }

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.x += r.vx;
        r.y += r.vy;
        r.vy += GRAVITY;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x - r.vx * 3, r.y - r.vy * 3);
        ctx.stroke();
        if (r.y <= r.burstY || r.vy >= 0) {
          burst(r);
          rockets.splice(i, 1);
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.px = s.x;
        s.py = s.y;
        s.vx *= 0.97;
        s.vy = s.vy * 0.97 + GRAVITY;
        s.x += s.vx;
        s.y += s.vy;
        s.life -= 1;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = s.life / s.maxLife;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.px, s.py);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      raf = requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener("resize", resize);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      ctx.clearRect(0, 0, w, h);
    };
  }, [running]);

  return <canvas ref={canvasRef} className="fireworks" aria-hidden="true" />;
}
