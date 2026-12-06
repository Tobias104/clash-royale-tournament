import { useEffect, useRef } from 'react';

const CROWN = `<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140" viewBox="0 0 140 140"><path d="M36 88 L28 50 L52 66 L70 40 L88 66 L112 50 L104 88 Z" fill="none" stroke="#4aa3ff" stroke-width="1.3"/><rect x="36" y="93" width="68" height="7" rx="2" fill="none" stroke="#4aa3ff" stroke-width="1.3"/></svg>`;
const PATTERN = `url("data:image/svg+xml;utf8,${encodeURIComponent(CROWN)}")`;

/** Fondo ambiental fijo (no se mueve con el bracket): luces que respiran, patrón de coronas y partículas lentas. */
export default function Ambient() {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    const resize = () => {
      w = window.innerWidth; h = window.innerHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const N = w < 700 ? 16 : 36;
    const P = Array.from({ length: N }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: 0.7 + Math.random() * 1.8,
      vy: 0.06 + Math.random() * 0.22, vx: (Math.random() - 0.5) * 0.1, ph: Math.random() * 6.28, hue: Math.random() < 0.72 ? 205 : 42,
    }));
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 33) return; // ~30 cuadros por segundo alcanzan para un movimiento lento
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (const p of P) {
        if (!reduce) {
          p.y -= p.vy; p.x += p.vx + Math.sin(t / 3200 + p.ph) * 0.12;
          if (p.y < -4) { p.y = h + 4; p.x = Math.random() * w; }
          if (p.x < -4) p.x = w + 4; else if (p.x > w + 4) p.x = -4;
        }
        const a = 0.14 + 0.26 * (0.5 + 0.5 * Math.sin(t / 1900 + p.ph));
        ctx.beginPath();
        ctx.fillStyle = `hsla(${p.hue}, 90%, 72%, ${a})`;
        ctx.shadowColor = `hsla(${p.hue}, 95%, 65%, ${a})`;
        ctx.shadowBlur = 8;
        ctx.arc(p.x, p.y, p.r, 0, 6.283);
        ctx.fill();
      }
    };
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduce) raf = requestAnimationFrame(draw);
    };
    if (reduce) draw(100); else raf = requestAnimationFrame(draw);
    if (reduce) cancelAnimationFrame(raf);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('resize', resize);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('resize', resize); };
  }, []);

  return (
    <div className="ambient" aria-hidden="true">
      <div className="amb-glow g1" />
      <div className="amb-glow g2" />
      <div className="amb-glow g3" />
      <div className="amb-pattern" style={{ backgroundImage: PATTERN }} />
      <canvas ref={ref} />
    </div>
  );
}
