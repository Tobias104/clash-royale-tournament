import { useEffect, useRef } from 'react';
import { Flag } from './ui';

interface Info { name: string; clan: string | null; logo: string | null; countryCode: string | null; country: string | null; tournament: string }

/** Barra fija con el campeón: permanece en "Torneo actual" hasta que empieza un torneo nuevo. */
export function ChampionBar({ info, onOpen }: { info: Info; onOpen: () => void }) {
  return (
    <button className="cbar" onClick={onOpen}>
      <span aria-hidden="true">🏆</span> Campeón de {info.tournament}: <b>{info.countryCode && <Flag code={info.countryCode} size={20} />} {info.name}</b> <u>Ver celebración</u>
    </button>
  );
}

export function Celebration({ info, onClose }: { info: Info; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const w = (cv.width = window.innerWidth);
    const h = (cv.height = window.innerHeight);
    const colors = ['#ffe9a6', '#f6c862', '#4aa3ff', '#ff7a6b', '#ffffff'];
    const pieces = Array.from({ length: w < 700 ? 70 : 140 }, () => ({
      x: Math.random() * w, y: -20 - Math.random() * h * 0.8, s: 4 + Math.random() * 6, vy: 1.2 + Math.random() * 2.4,
      vx: (Math.random() - 0.5) * 1.6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.2, c: colors[Math.floor(Math.random() * colors.length)],
    }));
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const el = t - start;
      ctx.clearRect(0, 0, w, h);
      let alive = 0;
      for (const p of pieces) {
        p.y += p.vy; p.x += p.vx + Math.sin((el + p.rot * 400) / 600) * 0.4; p.rot += p.vr;
        if (el < 7000 && p.y > h + 10) { p.y = -10; p.x = Math.random() * w; } // durante 7 segundos siguen cayendo
        if (p.y <= h + 10) alive++;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
      }
      if (alive > 0) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onClose]);

  return (
    <div className="celeb" role="dialog" aria-modal="true" aria-label="Campeón del torneo" onClick={onClose}>
      <canvas ref={ref} />
      <div className="celeb-card" onClick={(e) => e.stopPropagation()}>
        <div className="rays" aria-hidden="true" />
        <p className="kicker">{info.tournament}</p>
        <div className="trophy" aria-hidden="true">🏆</div>
        <h2>Campeón</h2>
        <h1>{info.countryCode && <Flag code={info.countryCode} size={48} />} {info.name}</h1>
        {(info.logo || info.clan) && (
          <p className="cl">{info.logo && <img src={info.logo} alt="" />}{info.clan}</p>
        )}
        {info.country && <p className="mut">{info.country}</p>}
        <button onClick={onClose}>Ver el bracket</button>
      </div>
    </div>
  );
}
