import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { sb } from './supabase';
import { COUNTRIES, flagOf, fmtDate } from './countries';
import { deadlineOf, isReal, slotText, winsNeeded } from './lib';
import type { MatchDef, Resolved } from './lib';
import { useNow } from './hooks';
import { useTz } from './prefs';
import type { GameRow, Participant, Tournament } from './types';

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
  clan: { name: string; tag: string } | null;
  pathOfLegend: { league: number; trophies: number; rank: number | null } | null;
  deck: { name: string; icon: string | null }[];
  badges?: { name: string; level: number | null; maxLevel: number | null; icon: string }[];
  recent?: { at: string; result: 'W' | 'L' | 'D'; crowns: number; opCrowns: number; op: string | null }[] | null;
  crownDiff?: number | null;
}

/** Datos oficiales del jugador. Si la API no los entrega, no se muestra nada inventado. */
function useProfileData(tag: string | null) {
  const [s, setS] = useState<{ loading: boolean; data?: Profile; error?: string }>({ loading: !!tag });
  useEffect(() => {
    if (!tag) { setS({ loading: false }); return; }
    let alive = true;
    setS({ loading: true });
    void sb.functions.invoke<Profile>('player', { body: { tag } }).then(({ data, error }) => {
      if (!alive) return;
      if (error || !data || data.error) setS({ loading: false, error: data?.error ?? 'No se pudo cargar el perfil' });
      else setS({ loading: false, data });
    });
    return () => { alive = false; };
  }, [tag]);
  return s;
}

function Half({ side, part, ph, win, score }: { side: 'a' | 'b'; part?: Participant; ph: string; win: boolean; score?: number }) {
  const s = useProfileData(part?.player_tag ?? null);
  const d = s.data;
  const country = COUNTRIES.find((c) => c.code === part?.country);
  const clan = part?.clan_name ?? d?.clan?.name ?? null;
  return (
    <section className={`half ${side}${win ? ' win' : ''}`} style={part?.clan_logo_url ? ({ ['--wm' as string]: `url(${part.clan_logo_url})` } as CSSProperties) : undefined}>
      <div className="hin">
        {country && <p className="ctry">{flagOf(country.code)} {country.name}</p>}
        <h2>{part ? part.display_name : ph}{score !== undefined && <span className="sc">{score}</span>}</h2>
        {part && (
          <>
            <a className="tag" href={`https://royaleapi.com/player/${part.player_tag.replace('#', '')}`} target="_blank" rel="noreferrer">{part.player_tag}</a>
            {(clan || part.clan_logo_url) && (
              <p className="clan">{part.clan_logo_url && <img src={part.clan_logo_url} alt="" />}{clan}</p>
            )}
            {s.loading && <p className="mut">Cargando datos de Clash Royale…</p>}
            {s.error && <p className="mut">Datos de Clash Royale no disponibles ahora ({s.error}).</p>}
            {d && (
              <>
                <dl className="stats">
                  <div><dt>Trofeos</dt><dd>{d.trophies}</dd></div>
                  <div><dt>Récord</dt><dd>{d.bestTrophies}</dd></div>
                  {d.pathOfLegend && <div><dt>Liga</dt><dd>{d.pathOfLegend.league}</dd></div>}
                  <div><dt>Victorias</dt><dd>{d.wins}</dd></div>
                  <div><dt>Derrotas</dt><dd>{d.losses}</dd></div>
                  <div><dt>Nivel</dt><dd>{d.expLevel}</dd></div>
                  {d.arena && <div className="wide"><dt>Arena</dt><dd>{d.arena}</dd></div>}
                  {typeof d.crownDiff === 'number' && <div className="wide"><dt>Dif. de coronas (últimas 5)</dt><dd>{d.crownDiff > 0 ? '+' : ''}{d.crownDiff}</dd></div>}
                </dl>
                {d.recent && d.recent.length > 0 && (
                  <div className="recent" aria-label="Últimas cinco batallas">
                    {d.recent.map((b) => (
                      <span key={b.at} className={'r' + b.result} title={`${b.crowns}-${b.opCrowns}${b.op ? ` vs ${b.op}` : ''}`}>{b.result === 'W' ? 'V' : b.result === 'L' ? 'D' : 'E'}</span>
                    ))}
                  </div>
                )}
                {d.badges && d.badges.length > 0 && (
                  <div className="badges">{d.badges.map((b) => <img key={b.name} src={b.icon} alt={b.name} title={`${b.name}${b.level ? ` · nivel ${b.level}` : ''}`} />)}</div>
                )}
                {d.deck.length > 0 && (
                  <div className="deck">{d.deck.map((c) => (c.icon ? <img key={c.name} src={c.icon} alt={c.name} title={c.name} /> : <span key={c.name}>{c.name}</span>))}</div>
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
  pending: 'Esperando que se envíe la invitación',
  invited: 'Invitación enviada: falta que se acepte',
  accepted: 'Aceptada: en juego',
  played: 'Jugada',
  forfeit_invite: 'Perdida: no envió la invitación a tiempo',
  forfeit_accept: 'Perdida: no aceptó la invitación a tiempo',
};
interface Snap { battle_time: string; winner: string | null; crowns_a: number; crowns_b: number; battle_type: string | null; used: boolean }

/** Batallas que el sistema detectó entre los dos jugadores (solo las ve el personal). */
function useSnapshots(tournamentId: string, matchId: string, enabled: boolean, version: number) {
  const [rows, setRows] = useState<Snap[]>([]);
  useEffect(() => {
    if (!enabled) return;
    void sb.from('battle_snapshots').select('battle_time,winner,crowns_a,crowns_b,battle_type,used').eq('tournament_id', tournamentId).eq('match_id', matchId).order('battle_time')
      .then(({ data }) => setRows((data ?? []) as Snap[]));
  }, [tournamentId, matchId, enabled, version]);
  return rows;
}

const mmss = (ms: number) => `${Math.floor(Math.max(0, ms) / 60000)}:${String(Math.floor((Math.max(0, ms) % 60000) / 1000)).padStart(2, '0')}`;

interface Props {
  m: Resolved;
  tournament: Tournament;
  parts: Map<string, Participant>;
  names: Map<string, string>;
  defs: MatchDef[];
  games: GameRow[];
  scheduledAt: string | null;
  canMark: boolean; // organizador, administrador o dueño
  canAdmin: boolean; // administrador o dueño
  onClose: () => void;
  reload: () => Promise<void>;
}

/** Vista del enfrentamiento: el bracket da paso a dos mitades enfrentadas, con la serie y sus controles debajo. */
export default function MatchModal({ m, tournament, parts, names, defs, games, scheduledAt, canMark, canAdmin, onClose, reload }: Props) {
  const A = isReal(m.a) ? parts.get(m.a) : undefined;
  const B = isReal(m.b) ? parts.get(m.b) : undefined;
  const [scoreA, setScoreA] = useState(m.result?.score_a ?? 0);
  const [scoreB, setScoreB] = useState(m.result?.score_b ?? 0);
  const [reason, setReason] = useState('');
  const [when, setWhen] = useState('');
  const [msg, setMsg] = useState('');
  const tz = useTz();
  const fmt = (iso: string | null) => fmtDate(iso, tz);
  const need = winsNeeded(m.def.bestOf);
  const list = games.filter((g) => g.match_id === m.def.id).sort((x, y) => x.game_no - y.game_no);
  const open = list.length && !list[list.length - 1].winner ? list[list.length - 1] : null;
  const now = useNow(!!open);
  const left = open ? deadlineOf(open) : null;
  const live = tournament.status === 'live' && !m.result && !m.auto && !m.skipped;
  const snaps = useSnapshots(tournament.id, m.def.id, canMark && isReal(m.a) && isReal(m.b), list.length);

  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onClose]);

  async function call(fn: string, body: Record<string, unknown>): Promise<void> {
    const { data, error } = await sb.functions.invoke<{ ok?: boolean; error?: string; needs_confirm?: boolean; message?: string }>(fn, {
      body: { tournament_id: tournament.id, match_id: m.def.id, ...body },
    });
    if (error || !data) { setMsg('No se pudo contactar con el servidor.'); return; }
    if (data.needs_confirm) {
      if (window.confirm(`${data.message ?? ''} ¿Querés continuar?`)) return call(fn, { ...body, confirm_cascade: true });
      return;
    }
    if (data.error) { setMsg(data.error); return; }
    setMsg('Guardado.');
    await reload();
  }
  const mark = (action: string, extra: Record<string, unknown> = {}) =>
    call('game', { action, at: when ? new Date(when).toISOString() : undefined, ...extra });

  const status = m.result
    ? `Finalizado (${m.result.winner === m.a ? 'ganó el de arriba' : 'ganó el de abajo'})`
    : m.auto ? 'Pase libre' : m.skipped ? 'No hace falta jugarlo' : isReal(m.a) && isReal(m.b) ? 'Pendiente de jugarse' : 'Esperando rivales';
  const nameOf = (id: string | null) => (id ? names.get(id) ?? '—' : '—');
  const finalMatch = ['GF1', 'GF2'].includes(m.def.id) || m.def.label.startsWith('Final') || m.def.label === 'Repechaje';

  return (
    <div className={'duel' + (finalMatch ? ' final' : '')} role="dialog" aria-modal="true" aria-label={m.def.label}>
      <header className="dhead">
        <button className="back" onClick={onClose}>← Volver al bracket</button>
        <div>
          <h1>{m.def.label}</h1>
          <p className="mut">
            {status} · Mejor de {m.def.bestOf}: gana quien llega a {need}
            {scheduledAt && <> · {fmtDate(scheduledAt, tz, true)} ({tz}){m.def.id === 'GF2' ? ' · solo si hace falta' : ''}</>}
          </p>
        </div>
      </header>

      <div className="halves">
        <Half side="a" part={A} ph={slotText(m.a, m.def.a, names, defs)} win={!!A && m.winner === m.a} score={m.result?.score_a} />
        <div className="vsb" aria-hidden="true"><span>VS</span><small>BO{m.def.bestOf}</small></div>
        <Half side="b" part={B} ph={slotText(m.b, m.def.b, names, defs)} win={!!B && m.winner === m.b} score={m.result?.score_b} />
      </div>

      <section className="dseries">
        {A && B && (list.length > 0 || (live && canMark)) && (
          <div className="series">
            <h3>Partidas de la serie</h3>
            {list.length === 0 && <p className="mut">Todavía no corresponde jugar la primera partida.</p>}
            {list.map((g) => (
              <div key={g.game_no} className={'game' + (g.winner ? ' done' : ' open')}>
                <b>Partida {g.game_no}</b>
                <span>Envía la invitación: <em>{nameOf(g.inviter)}</em></span>
                <span>{STATUS[g.status]}{g.winner ? ` · Ganó ${nameOf(g.winner)}` : ''}</span>
                <small>
                  Disponible {fmt(g.ready_at)} · Invitación {fmt(g.invited_at)} · Aceptada {fmt(g.accepted_at)}{g.decided_at ? ` · Resultado ${fmt(g.decided_at)}` : ''}
                </small>
                {g.review && <small className="warn">Pendiente de revisión: {g.note}</small>}
              </div>
            ))}
            {open && left !== null && (
              <p className={'count' + (left - now < 60000 ? ' hot' : '')}>
                {open.status === 'pending' ? 'Plazo para invitar' : 'Plazo para aceptar'}: {mmss(left - now)}
              </p>
            )}
            {live && canMark && open && (
              <div className="row">
                <label className="inl">Hora del suceso (vacío = ahora)
                  <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                </label>
                {open.status === 'pending' && <button onClick={() => void mark('invite')}>Registrar invitación enviada</button>}
                {open.status === 'invited' && <button onClick={() => void mark('accept')}>Registrar invitación aceptada</button>}
                {canAdmin && (open.status === 'invited' || open.status === 'accepted') && (
                  <>
                    <button onClick={() => void mark('winner', { winner_side: 'a' })}>Ganó {A.display_name}</button>
                    <button onClick={() => void mark('winner', { winner_side: 'b' })}>Ganó {B.display_name}</button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {canMark && snaps.length > 0 && (
          <div className="series">
            <h3>Batallas detectadas (evidencia)</h3>
            <p className="mut">Copia de lo que informó la API de Clash Royale entre estos dos jugadores. Sirve para revisar cómo se decidió cada partida.</p>
            <div className="tblwrap">
              <table className="tbl">
                <thead><tr><th>Hora</th><th>Coronas</th><th>Ganó</th><th>Tipo</th><th>En la serie</th></tr></thead>
                <tbody>
                  {snaps.map((s) => (
                    <tr key={s.battle_time}>
                      <td>{fmt(s.battle_time)}</td><td>{s.crowns_a}-{s.crowns_b}</td><td>{s.winner ? nameOf(s.winner) : 'Empate'}</td><td>{s.battle_type ?? '—'}</td><td>{s.used ? 'Usada' : 'No usada'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {canAdmin && tournament.status === 'live' && A && B && !m.auto && !m.skipped && (
          <div className="adm">
            <h3>Intervención excepcional (resultado completo)</h3>
            <p className="mut">Lo normal es que el resultado salga de las partidas. Usalo solo si hay una imposibilidad real: queda registrado con el motivo.</p>
            <label>Victorias de {A.display_name} <input type="number" min={0} max={need} value={scoreA} onChange={(e) => setScoreA(Number(e.target.value))} /></label>
            <label>Victorias de {B.display_name} <input type="number" min={0} max={need} value={scoreB} onChange={(e) => setScoreB(Number(e.target.value))} /></label>
            <label>Motivo <input value={reason} placeholder="Explicá por qué" onChange={(e) => setReason(e.target.value)} /></label>
            <div className="row">
              <button onClick={() => void call('result', { score_a: scoreA, score_b: scoreB, reason })}>Guardar resultado</button>
              {m.result && <button className="ghost" onClick={() => void call('result', { clear: true, reason })}>Borrar resultado</button>}
            </div>
          </div>
        )}
        {msg && <p className="mut">{msg}</p>}
      </section>
    </div>
  );
}
