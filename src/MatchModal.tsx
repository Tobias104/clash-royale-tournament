import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { sb } from './supabase';
import { COUNTRIES, fmtDate } from './countries';
import { inviter, isReal, slotText, winsNeeded } from './lib';
import type { MatchDef, Resolved, Side } from './lib';
import { useTz } from './prefs';
import { Btn, CountUp, CrownIcon, Flag, LEAGUE_NAMES, LeagueBadge, TrophyIcon, useToast } from './ui';
import type { GameRow, Participant, Tournament } from './types';

interface CardInfo { name: string; icon: string | null }
interface Profile {
  error?: string;
  name: string;
  tag: string;
  expLevel: number;
  trophies: number;
  bestTrophies: number;
  wins: number;
  losses: number;
  battleCount: number;
  threeCrownWins: number;
  arena: string | null;
  clan: { name: string; tag: string; badge?: string | null } | null;
  pathOfLegend: { league: number; trophies: number; rank: number | null } | null;
  deck: CardInfo[];
  lastDeck?: { at: string; cards: CardInfo[] } | null;
  badges?: { name: string; level: number | null; maxLevel: number | null; icon: string }[];
  recent?: { at: string; result: 'W' | 'L' | 'D'; crowns: number; opCrowns: number; op: string | null }[] | null;
  crownDiff?: number | null;
}

/** Datos oficiales del jugador. Si la API no los entrega, no se muestra nada inventado. */
function useProfileData(tag: string | null, clanTag: string | null) {
  const [s, setS] = useState<{ loading: boolean; data?: Profile; error?: string }>({ loading: !!tag });
  useEffect(() => {
    if (!tag) { setS({ loading: false }); return; }
    let alive = true;
    setS({ loading: true });
    void sb.functions.invoke<Profile>('player', { body: { tag, clanTag } }).then(({ data, error }) => {
      if (!alive) return;
      if (error || !data || data.error) setS({ loading: false, error: data?.error ?? 'No se pudo cargar el perfil' });
      else setS({ loading: false, data });
    });
    return () => { alive = false; };
  }, [tag, clanTag]);
  return s;
}

function Fire({ round }: { round?: boolean }) {
  return <div className={'fire' + (round ? ' round' : '')} aria-hidden="true" />;
}

interface HalfProps { side: 'a' | 'b'; part?: Participant; ph: string; win: boolean; lose: boolean; score?: number }

function Half({ side, part, ph, win, lose, score }: HalfProps) {
  const s = useProfileData(part?.player_tag ?? null, part?.clan_tag ?? null);
  const d = s.data;
  const country = COUNTRIES.find((c) => c.code === part?.country);
  const clanName = part?.clan_name ?? d?.clan?.name ?? null;
  // Logo del clan: el que cargó la organización; si no hay, el emblema actual del clan en el juego
  const logo = part?.clan_logo_url ?? d?.clan?.badge ?? null;
  const vars = logo ? ({ ['--wm' as string]: `url(${logo})`, ['--wmbg' as string]: part?.clan_logo_bg ?? 'transparent' } as CSSProperties) : undefined;
  const delay = (i: number): CSSProperties => ({ animationDelay: `${0.25 + i * 0.07}s` });
  const deckCards = d?.lastDeck?.cards?.length ? d.lastDeck.cards : d?.deck ?? [];
  const deckTitle = d?.lastDeck?.cards?.length ? 'Último mazo' : 'Mazo actual';
  const recent = d?.recent ? [...d.recent].reverse() : null; // de la más antigua (izquierda) a la más reciente (derecha)
  return (
    <section className={`half ${side}${win ? ' win' : ''}${lose ? ' lose' : ''}`} style={vars}>
      {logo && <div className="wmk" aria-hidden="true" />}
      {win && <Fire />}
      <div className="hin">
        {country && <p className="ctry"><Flag code={country.code} size={28} /> {country.name}</p>}
        <h2>{part ? part.display_name : ph}{score !== undefined && <span className="sc">{score}</span>}</h2>
        {part && (
          <>
            <a className="tag" href={`https://royaleapi.com/player/${part.player_tag.replace('#', '')}`} target="_blank" rel="noreferrer">{part.player_tag}</a>
            {(clanName || logo) && <p className="clan">{logo && <img src={logo} alt="" />}<span>{clanName}</span></p>}
            {s.loading && <p className="mut pulse">Cargando datos de Clash Royale…</p>}
            {s.error && <p className="mut">Datos de Clash Royale no disponibles ahora ({s.error}).</p>}
            {d && (
              <>
                <dl className="stats">
                  <div className="stat" style={delay(0)}><dt><TrophyIcon size={20} /> Trofeos</dt><dd><CountUp value={d.trophies} /></dd></div>
                  <div className="stat rec" style={delay(1)}><dt><TrophyIcon glow size={20} /> Récord de trofeos</dt><dd><CountUp value={d.bestTrophies} /></dd></div>
                  {d.pathOfLegend && (
                    <div className="stat" style={delay(2)}><dt><LeagueBadge league={d.pathOfLegend.league} size={20} /> Liga</dt><dd className="lg">{LEAGUE_NAMES[d.pathOfLegend.league - 1] ?? `Liga ${d.pathOfLegend.league}`}</dd></div>
                  )}
                  <div className="stat" style={delay(3)}><dt>Victorias</dt><dd><CountUp value={d.wins} /></dd></div>
                  <div className="stat" style={delay(4)}><dt>Derrotas</dt><dd><CountUp value={d.losses} /></dd></div>
                  <div className="stat" style={delay(5)}><dt>Nivel</dt><dd><CountUp value={d.expLevel} /></dd></div>
                  {d.arena && <div className="stat wide" style={delay(6)}><dt>Arena</dt><dd>{d.arena}</dd></div>}
                  {typeof d.crownDiff === 'number' && (
                    <div className="stat wide" style={delay(7)}>
                      <dt><CrownIcon size={20} /> Diferencia de coronas en sus últimas 5 batallas</dt>
                      <dd className={d.crownDiff > 0 ? 'pos' : d.crownDiff < 0 ? 'neg' : ''}>{d.crownDiff > 0 ? '+' : ''}{d.crownDiff}</dd>
                    </div>
                  )}
                </dl>
                {recent && recent.length > 0 && (
                  <div className="box" style={delay(8)}>
                    <h4>Últimas 5 batallas</h4>
                    <div className="recent" aria-label="De la más antigua a la más reciente">
                      {recent.map((b, i) => (
                        <span key={b.at} className={'r' + b.result + (i === recent.length - 1 ? ' last' : '')} title={`${b.crowns}-${b.opCrowns}${b.op ? ` vs ${b.op}` : ''}`}>{b.result === 'W' ? 'V' : b.result === 'L' ? 'D' : 'E'}</span>
                      ))}
                    </div>
                    <small className="mut">← la más antigua · la más reciente →</small>
                  </div>
                )}
                {deckCards.length > 0 && (
                  <div className="box" style={delay(9)}>
                    <h4>{deckTitle}</h4>
                    <div className="cards">{deckCards.map((c) => (c.icon ? <img key={c.name} src={c.icon} alt={c.name} title={c.name} /> : <span key={c.name}>{c.name}</span>))}</div>
                  </div>
                )}
                {d.badges && d.badges.length > 0 && (
                  <div className="box" style={delay(10)}>
                    <h4>Insignias</h4>
                    <div className="cards">{d.badges.map((b) => <img key={b.name} src={b.icon} alt={b.name} title={`${b.name}${b.level ? ` · nivel ${b.level}` : ''}`} />)}</div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}

const STATUS: Record<string, string> = {
  pending: 'Pendiente',
  invited: 'Invitación enviada',
  accepted: 'En juego',
  played: 'Jugada',
  forfeit_invite: 'Perdida por no enviar la invitación',
  forfeit_accept: 'Perdida por no aceptar la invitación',
};

interface Props {
  m: Resolved;
  tournament: Tournament;
  parts: Map<string, Participant>;
  names: Map<string, string>;
  defs: MatchDef[];
  games: GameRow[];
  scheduledAt: string | null;
  canMark: boolean; // se mantiene por compatibilidad: ya no se usa
  canAdmin: boolean; // administradores y colaboradores: los únicos que cargan resultados
  onClose: () => void;
  reload: () => Promise<void>;
}

/** Vista del enfrentamiento: dos mitades enfrentadas que llegan a los bordes; la serie queda en un cajón inferior solo para quienes pueden cargarla. */
export default function MatchModal({ m, tournament, parts, names, defs, games, scheduledAt, canAdmin, onClose, reload }: Props) {
  const A = isReal(m.a) ? parts.get(m.a) : undefined;
  const B = isReal(m.b) ? parts.get(m.b) : undefined;
  const toast = useToast();
  const tz = useTz();
  const [drawer, setDrawer] = useState(false);
  const [scoreA, setScoreA] = useState(m.result?.score_a ?? 0);
  const [scoreB, setScoreB] = useState(m.result?.score_b ?? 0);
  const [reason, setReason] = useState('');
  const [kind, setKind] = useState<'invite' | 'accept'>('invite');
  const need = winsNeeded(m.def.bestOf);
  const list = games.filter((g) => g.match_id === m.def.id).sort((x, y) => x.game_no - y.game_no);
  const wins = (id: string | null) => list.filter((g) => g.winner && g.winner === id).length;
  const open = list.length && !list[list.length - 1].winner ? list[list.length - 1] : null;
  const live = tournament.status === 'live' && !m.result && !m.auto && !m.skipped && !!A && !!B;
  const finished = !!m.result;
  const nameOf = (id: string | null) => (id ? names.get(id) ?? '—' : '—');

  // Quién debe enviar la invitación de la próxima partida
  const nextNo = open ? open.game_no : list.length + 1;
  const firstSide: Side | null = list[0]?.winner ? (list[0].winner === m.a ? 'a' : 'b') : null;
  const invSide = inviter(nextNo, firstSide);
  const nextInviter = open ? nameOf(open.inviter) : invSide === 'a' ? A?.display_name : invSide === 'b' ? B?.display_name : '—';

  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onClose]);

  async function call(fn: string, body: Record<string, unknown>): Promise<boolean> {
    const { data, error } = await sb.functions.invoke<{ ok?: boolean; error?: string; needs_confirm?: boolean; message?: string }>(fn, {
      body: { tournament_id: tournament.id, match_id: m.def.id, ...body },
    });
    if (error || !data) { toast('No se pudo contactar con el servidor.', 'error'); return false; }
    if (data.needs_confirm) {
      if (window.confirm(`${data.message ?? ''} ¿Querés continuar?`)) return call(fn, { ...body, confirm_cascade: true });
      return false;
    }
    if (data.error) { toast(data.error, 'error'); return false; }
    toast('Guardado.', 'ok');
    await reload();
    return true;
  }

  const status = m.result
    ? `Finalizado · ${m.result.score_a}-${m.result.score_b}`
    : m.auto ? 'Pase libre' : m.skipped ? 'No hace falta jugarlo' : isReal(m.a) && isReal(m.b) ? 'Pendiente de jugarse' : 'Esperando rivales';
  const finalMatch = ['GF1', 'GF2'].includes(m.def.id) || m.def.label.startsWith('Final') || m.def.label === 'Repechaje';
  const winA = !!A && m.winner === m.a;
  const winB = !!B && m.winner === m.b;
  const summary = finished ? `Serie terminada ${m.result?.score_a}-${m.result?.score_b}` : list.length ? `Va ${wins(m.a)}-${wins(m.b)}` : 'Sin partidas todavía';

  return (
    <div className={'duel' + (finalMatch ? ' final' : '') + (canAdmin ? ' hasdrawer' : '')} role="dialog" aria-modal="true" aria-label={m.def.label}>
      <div className="halves">
        <Half side="a" part={A} ph={slotText(m.a, m.def.a, names, defs)} win={winA} lose={finished && !winA} score={m.result?.score_a} />
        <Half side="b" part={B} ph={slotText(m.b, m.def.b, names, defs)} win={winB} lose={finished && !winB} score={m.result?.score_b} />
        <div className={'vsb ' + (finished ? 'done' : 'pending')} aria-hidden="true">
          {finished && <Fire round />}
          <div className="vsin">
            <span className="v">V</span>
            {!finished && (
              <svg className="bolt" viewBox="0 0 24 64" width="22" height="58"><polygon points="15,0 3,30 11,30 6,64 21,24 13,24 18,0" /></svg>
            )}
            <span className="s">S</span>
          </div>
          <small>BO{m.def.bestOf}</small>
        </div>
      </div>

      <header className="topbar">
        <button className="back" onClick={onClose}>← Volver al bracket</button>
        <div className="ttl2">
          <h1>{m.def.label}</h1>
          <p>
            {status} · Mejor de {m.def.bestOf}: gana quien llega a {need}
            {scheduledAt && <> · {fmtDate(scheduledAt, tz, true)} ({tz}){m.def.id === 'GF2' ? ' · solo si hace falta' : ''}</>}
          </p>
        </div>
      </header>

      {canAdmin && (
        <div className={'drawer' + (drawer ? ' open' : '')}>
          <button className="dtab" onClick={() => setDrawer((o) => !o)} aria-expanded={drawer}>
            <b>Partidas de la serie</b><span className="dsum">{summary}</span><span className="chev" aria-hidden="true">▲</span>
          </button>
          <div className="dbody">
            <p className="mut">Mejor de {m.def.bestOf}: gana quien llega a {need} victorias. Los plazos (5 minutos para invitar y 5 para aceptar) son una referencia: no se aplican solos, la derrota por ausencia la declara la organización.</p>
            {list.length === 0 && <p className="mut">Todavía no se cargó ninguna partida.</p>}
            {list.map((g) => (
              <div key={g.game_no} className={'game' + (g.winner ? ' done' : ' open')}>
                <b>Partida {g.game_no}</b>
                <span>Envía la invitación: <em>{nameOf(g.inviter)}</em></span>
                <span>{g.winner ? <>Ganó <b>{nameOf(g.winner)}</b> · {STATUS[g.status]}</> : 'Abierta'}</span>
                {g.decided_at && <small>{fmtDate(g.decided_at, tz)}</small>}
              </div>
            ))}
            {live && (
              <div className="nextgame">
                <h3>Partida {nextNo}: envía la invitación <em>{nextInviter}</em></h3>
                <div className="row">
                  <Btn onClick={() => call('game', { action: 'winner', winner_side: 'a' })}>Ganó {A?.display_name}</Btn>
                  <Btn onClick={() => call('game', { action: 'winner', winner_side: 'b' })}>Ganó {B?.display_name}</Btn>
                </div>
                <div className="row">
                  <label className="inl">Ausencia
                    <select value={kind} onChange={(e) => setKind(e.target.value === 'accept' ? 'accept' : 'invite')}>
                      <option value="invite">No envió la invitación</option>
                      <option value="accept">No aceptó la invitación</option>
                    </select>
                  </label>
                  <Btn variant="ghost" onClick={() => call('game', { action: 'forfeit', loser_side: 'a', kind })}>Pierde {A?.display_name}</Btn>
                  <Btn variant="ghost" onClick={() => call('game', { action: 'forfeit', loser_side: 'b', kind })}>Pierde {B?.display_name}</Btn>
                </div>
              </div>
            )}
            {list.length > 0 && tournament.status === 'live' && (
              <div className="row"><Btn variant="ghost" onClick={() => call('game', { action: 'undo' })}>Deshacer la última partida</Btn></div>
            )}
            {live && (
              <details className="exc">
                <summary>Intervención excepcional (cargar el resultado completo)</summary>
                <p className="mut">Usalo solo si hay una imposibilidad real: queda registrado con el motivo.</p>
                <label>Victorias de {A?.display_name} <input type="number" min={0} max={need} value={scoreA} onChange={(e) => setScoreA(Number(e.target.value))} /></label>
                <label>Victorias de {B?.display_name} <input type="number" min={0} max={need} value={scoreB} onChange={(e) => setScoreB(Number(e.target.value))} /></label>
                <label>Motivo <input value={reason} placeholder="Explicá por qué" onChange={(e) => setReason(e.target.value)} /></label>
                <div className="row">
                  <Btn onClick={() => call('result', { score_a: scoreA, score_b: scoreB, reason })}>Guardar resultado</Btn>
                  {m.result && <Btn variant="ghost" onClick={() => call('result', { clear: true, reason })}>Borrar resultado</Btn>}
                </div>
              </details>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
