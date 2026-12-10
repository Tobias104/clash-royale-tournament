import { useEffect, useRef, useState } from 'react';
import { TransformComponent, TransformWrapper, useControls } from 'react-zoom-pan-pinch';
import type { ReactZoomPanPinchRef } from 'react-zoom-pan-pinch';
import { BYE, isReal, standings } from './lib';
import type { Resolved, Size, Slot, Src } from './lib';
import { buildLayout, focusBox, PW } from './layout';
import type { EdgeL, PillL } from './layout';

type State = Record<string, Resolved>;
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function Controls({ fit, onFit }: { fit: number; onFit: () => void }) {
  const { zoomIn, zoomOut, centerView } = useControls();
  return (
    <div className="ctl">
      <button onClick={() => zoomIn(0.4, reduced() ? 0 : 250)} aria-label="Acercar">+</button>
      <button onClick={() => zoomOut(0.4, reduced() ? 0 : 250)} aria-label="Alejar">−</button>
      <button onClick={() => { onFit(); centerView(fit, reduced() ? 0 : 350); }} aria-label="Ver todo el bracket">⤢</button>
    </div>
  );
}

interface Props {
  size: Size;
  state: State;
  slots: Slot[];
  names: Map<string, string>;
  hasPlayers: boolean;
  embedded?: boolean; // dentro de otra pantalla (Reglas, Historial): ocupa menos alto
  active?: string | null; // enfrentamiento abierto en este momento
  onOpen: (id: string) => void;
}

export default function BracketView({ size, state, slots, names, hasPlayers, embedded, active, onOpen }: Props) {
  const L = buildLayout(size);
  const k = size === 16 ? 4 : 3;
  const R = 2 * (k - 1);
  const down = useRef<[number, number] | null>(null);
  const wrapRef = useRef<ReactZoomPanPinchRef | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth || window.innerWidth, h: el.clientHeight || window.innerHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // El bracket ocupa lo máximo posible del espacio disponible (sus bordes casi tocan los de la pantalla) y no se puede alejar más que eso
  const fit = Math.max(0.05, Math.min(box.w / L.w, box.h / L.h) * 0.985);
  useEffect(() => {
    const id = window.setTimeout(() => wrapRef.current?.centerView(fit, 0), 30);
    return () => window.clearTimeout(id);
  }, [fit]);
  const [intro, setIntro] = useState(true);
  const [hint, setHint] = useState(true);
  const [focus, setFocus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setIntro(false), 1800);
    const b = setTimeout(() => setHint(false), 9000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);

  // Al cerrar el enfrentamiento, la vista vuelve sola al bracket completo
  useEffect(() => {
    if (active || pending || !focus) return;
    const id = window.setTimeout(() => { setFocus(null); wrapRef.current?.centerView(fit, reduced() ? 0 : 500, 'easeOutCubic'); }, embedded ? 900 : 0);
    return () => window.clearTimeout(id);
  }, [active, pending, focus, embedded, fit]);

  // Acerca la cámara a la rama del enfrentamiento y, un instante después, abre su vista
  function focusAndOpen(id: string) {
    const box = focusBox(L, id);
    const el = wrapRef.current?.instance?.wrapperComponent as HTMLElement | null | undefined;
    const ms = reduced() ? 0 : 550;
    if (box && el && wrapRef.current) {
      const W = el.clientWidth;
      const H = el.clientHeight;
      const s = Math.max(fit, Math.min(W / (box.w + 280), H / (box.h + 280), 2.4));
      wrapRef.current.setTransform(W / 2 - (box.x + box.w / 2) * s, H / 2 - (box.y + box.h / 2) * s, s, ms, 'easeOutCubic');
    }
    setFocus(id === 'GF2' ? 'GF1' : id);
    setPending(true);
    window.setTimeout(() => { onOpen(id); setPending(false); }, ms ? ms - 30 : 0);
  }

  const byKey = new Map<string, PillL>(L.pills.map((p) => [p.key, p] as [string, PillL]));
  const rel = focus ? new Set(focusBox(L, focus)?.keys ?? []) : null;
  const value = (ref: Src | 'champ'): Slot => {
    if (!hasPlayers) return null;
    if (ref === 'champ') return standings(state).champion;
    if ('slot' in ref) return slots[ref.slot] ?? BYE;
    if ('win' in ref) return state[ref.win].winner;
    if ('lose' in ref) return state[ref.lose].loser;
    return null;
  };
  const lit = (e: EdgeL): boolean => {
    if (!hasPlayers) return false;
    const m = state[e.match];
    if (e.drop) return isReal(m.loser);
    const v = value(byKey.get(e.from)!.ref);
    return isReal(v) && m.winner === v;
  };
  const tierOf = (open: string) => (open === 'GF1' ? 'tier-gf' : open === `W${k}.1` ? 'tier-wf' : open === `L${R}.1` || open === `L${R - 1}.1` ? 'tier-lf' : '');
  const g2 = state.GF2;
  const showReset = !!g2 && !g2.skipped && isReal(g2.a) && isReal(g2.b);
  const gf = focusBox(L, 'GF1');

  return (
    <div className={'stage' + (embedded ? ' embedded' : '')} ref={stageRef}>
      <TransformWrapper
        key={size}
        ref={wrapRef}
        initialScale={fit}
        minScale={fit}
        maxScale={4}
        centerOnInit
        limitToBounds
        centerZoomedOut
        doubleClick={{ disabled: true }}
        wheel={{ step: 0.15 }}
        zoomAnimation={{ animationTime: 280, animationType: 'easeOutCubic' }}
        velocityAnimation={{ sensitivity: 1.2, animationTime: 500, animationType: 'easeOutCubic' }}
        alignmentAnimation={{ disabled: true }}
      >
        <Controls fit={fit} onFit={() => setFocus(null)} />
        <TransformComponent wrapperClass="zoomwrap" contentStyle={{ width: L.w, height: L.h }}>
          <div className="canvas" style={{ width: L.w, height: L.h }}>
            <img
              className="wm"
              style={{ left: L.w / 2 - 235 }}
              src={`${import.meta.env.BASE_URL}logo.png`}
              alt=""
              draggable={false}
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
            {gf && <div className="gfglow" style={{ left: gf.x - 150, top: gf.y - 110, width: gf.w + 300, height: gf.h + 220 }} />}
            <svg className="lines" width={L.w} height={L.h} aria-hidden="true">
              <defs>
                <marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M0 0L10 5L0 10z" fill="#4aa3ff" />
                </marker>
              </defs>
              {L.edges.map((e) => (
                <path key={e.d} d={e.d} className={'base' + (e.drop ? ' drop' : '') + (focus && e.match !== focus ? ' dimmed' : '')} markerEnd={e.arrow ? 'url(#ah)' : undefined} />
              ))}
              {L.edges.filter(lit).map((e) => (
                <path key={'l' + e.d} d={e.d} pathLength={1} className={'lit' + (focus && e.match !== focus ? ' dimmed' : '')} />
              ))}
            </svg>

            {L.texts.map((t, i) => (
              <div key={i} className={t.cls + (focus ? ' dimmed' : '')} style={{ left: t.x, top: t.y }}>{t.t}</div>
            ))}

            {L.pills.map((p) => {
              const v = value(p.ref);
              const m = state[p.open];
              const real = isReal(v);
              const name = v === BYE ? '—' : v ? names.get(v) ?? '' : '';
              const text = name || (!hasPlayers && p.seed ? `Jugador ${p.seed}` : p.ph ?? '');
              const won = real && m.winner === v;
              const out = real && isReal(m.loser) && m.loser === v;
              const cls = ['pill', p.kind, tierOf(p.open), real && 'real', won && 'won', out && 'out', real && !intro && 'fresh', p.h > 31 && 'tall', !text && 'blank', rel && !rel.has(p.key) && 'dim']
                .filter(Boolean)
                .join(' ');
              return (
                <div
                  key={p.key + (v ?? '')}
                  className={cls}
                  title={text || undefined}
                  style={{ left: p.x, top: p.y, width: PW, height: p.h, animationDelay: intro ? `${((p.x / L.w) * 0.9).toFixed(2)}s` : undefined }}
                  role="button"
                  tabIndex={0}
                  onPointerDown={(e) => { down.current = [e.clientX, e.clientY]; }}
                  onClick={(e) => {
                    const d = down.current;
                    if (d && Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 6) return; // fue un arrastre
                    focusAndOpen(p.open);
                  }}
                  onKeyDown={(e) => { if (e.key === 'Enter') focusAndOpen(p.open); }}
                >
                  {p.kind === 'champ' && real ? (
                    <><small>Campeón del torneo</small><span>{name}</span></>
                  ) : (
                    <span>{text}</span>
                  )}
                </div>
              );
            })}
            {showReset && (
              <button className="reset" style={{ left: L.reset.x, top: L.reset.y, width: L.reset.w, height: L.reset.h }} onClick={() => focusAndOpen('GF2')}>
                Gran final · Reset
              </button>
            )}
          </div>
        </TransformComponent>
      </TransformWrapper>
      {hint && !embedded && <p className="hint">Arrastrá para moverte · rueda o pellizco para el zoom · tocá un jugador para ver su enfrentamiento</p>}
    </div>
  );
}
