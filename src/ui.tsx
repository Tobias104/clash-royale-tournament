import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { COUNTRIES, flagUrl } from './countries';

/** Bandera como imagen (los emojis de bandera no se ven en Windows). */
export function Flag({ code, size = 24 }: { code: string; size?: number }) {
  const w = size <= 24 ? 40 : 80;
  return <img className="flag" src={flagUrl(code, w)} alt="" width={size} height={Math.round(size * 0.75)} loading="lazy" />;
}

export const Req = () => <abbr className="req" title="Obligatorio">*</abbr>;

// ---------- Avisos (toasts) ----------
type Kind = 'ok' | 'error' | 'info';
interface ToastItem { id: number; msg: string; kind: Kind }
const ToastCtx = createContext<(msg: string, kind?: Kind) => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const idRef = useRef(0);
  const push = useCallback((msg: string, kind: Kind = 'info') => {
    const id = ++idRef.current;
    setItems((l) => [...l.slice(-3), { id, msg, kind }]);
    window.setTimeout(() => setItems((l) => l.filter((x) => x.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => <div key={t.id} className={'toast ' + t.kind}>{t.kind === 'ok' ? '✓ ' : t.kind === 'error' ? '⚠ ' : ''}{t.msg}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- Botón con estado: se nota cuando se hizo clic, cuando está trabajando y cuando terminó ----------
interface BtnProps { onClick: () => unknown; children: ReactNode; variant?: 'ghost'; disabled?: boolean; title?: string; className?: string }
export function Btn({ onClick, children, variant, disabled, title, className = '' }: BtnProps) {
  const [st, setSt] = useState<'idle' | 'busy' | 'done'>('idle');
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  async function click() {
    if (st === 'busy') return;
    setSt('busy');
    let ok = true;
    try { ok = (await onClick()) !== false; } catch { ok = false; }
    if (!alive.current) return;
    setSt(ok ? 'done' : 'idle');
    if (ok) window.setTimeout(() => { if (alive.current) setSt('idle'); }, 1000);
  }
  return (
    <button type="button" title={title} className={`btn ${variant ?? ''} ${st} ${className}`} disabled={disabled || st === 'busy'} onClick={() => void click()}>
      {st === 'busy' && <span className="spin" aria-hidden="true" />}
      {st === 'done' && <span className="tick" aria-hidden="true">✓</span>}
      <span>{children}</span>
    </button>
  );
}

// ---------- Selector de país con banderas ----------
interface CSProps { value: string; onChange: (code: string) => void; disabled?: boolean; placeholder?: string }
export function CountrySelect({ value, onChange, disabled, placeholder = 'País' }: CSProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const cur = COUNTRIES.find((c) => c.code === value);
  return (
    <div className={'cs' + (disabled ? ' off' : '')} ref={ref}>
      <button type="button" className="csbtn" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {cur ? <><Flag code={cur.code} size={20} /><span>{cur.name}</span></> : <span className="ph">{placeholder}</span>}
        <span className="car" aria-hidden="true">▾</span>
      </button>
      {open && (
        <ul className="cslist" role="listbox">
          <li><button type="button" className="none" onClick={() => { onChange(''); setOpen(false); }}>Sin país</button></li>
          {COUNTRIES.map((c) => (
            <li key={c.code}>
              <button type="button" role="option" aria-selected={c.code === value} className={c.code === value ? 'on' : ''} onClick={() => { onChange(c.code); setOpen(false); }}>
                <Flag code={c.code} size={20} /><span>{c.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- Números que suben hasta su valor ----------
export function CountUp({ value, ms = 900 }: { value: number; ms?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(value); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{v.toLocaleString('es')}</>;
}

// ---------- Íconos propios (no son los del juego) ----------
export function TrophyIcon({ glow, size = 22 }: { glow?: boolean; size?: number }) {
  return (
    <svg className={'ico' + (glow ? ' glow' : '')} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M8 3h16v7a8 8 0 0 1-16 0V3z" fill="#f6c862" stroke={glow ? '#ffd34d' : '#a8741a'} strokeWidth={glow ? 2.2 : 1.4} strokeLinejoin="round" />
      <path d="M8 5H4v3a4 4 0 0 0 4 4M24 5h4v3a4 4 0 0 1-4 4" fill="none" stroke={glow ? '#ffd34d' : '#a8741a'} strokeWidth={glow ? 2.2 : 1.4} strokeLinecap="round" />
      <path d="M14 18h4v5h-4zM9 24h14v4H9z" fill="#e8a93a" stroke={glow ? '#ffd34d' : '#a8741a'} strokeWidth={glow ? 2 : 1.2} strokeLinejoin="round" />
      <path d="M12 6v5" stroke="#fff3c4" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function CrownIcon({ size = 20 }: { size?: number }) {
  return (
    <svg className="ico" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M3 25 1 10l8 6 7-11 7 11 8-6-2 15z" fill="#4aa3ff" stroke="#1b5aa8" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M5 28h22" stroke="#1b5aa8" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export const LEAGUE_NAMES = ['Retador I', 'Retador II', 'Retador III', 'Maestro I', 'Maestro II', 'Maestro III', 'Campeón', 'Gran Campeón', 'Campeón Real', 'Campeón Supremo'];
const LEAGUE_COLORS = ['#8d9db6', '#6fa8dc', '#4a90e2', '#7e57c2', '#8e44ad', '#b04fc7', '#f6c862', '#ff9800', '#ff5252', '#00d4ff'];

/** Insignia de liga dibujada por nosotros (la API solo informa el número de liga). */
export function LeagueBadge({ league, size = 24 }: { league: number; size?: number }) {
  const c = LEAGUE_COLORS[Math.max(0, Math.min(9, league - 1))];
  return (
    <svg className="ico" width={size} height={Math.round(size * 1.12)} viewBox="0 0 32 36" aria-hidden="true">
      <path d="M16 2 29 7v11c0 8-7 14-13 16C10 32 3 26 3 18V7z" fill={c} stroke="#0b1445" strokeWidth="2" strokeLinejoin="round" />
      <path d="M16 5 26 9v9c0 6-5 11-10 13" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="1.6" />
      <text x="16" y="23" textAnchor="middle" fontSize="14" fontWeight="700" fill="#fff" stroke="#0b1445" strokeWidth=".6">{league}</text>
    </svg>
  );
}
