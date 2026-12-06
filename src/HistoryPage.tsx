import { useMemo, useState } from 'react';
import BracketView from './BracketView';
import MatchModal from './MatchModal';
import { fmtDate } from './countries';
import type { HistoryData } from './hooks';
import { isReal } from './lib';
import { useTz } from './prefs';
import { aggregate, stateOf, tournamentStats } from './stats';
import type { TItem } from './stats';
import type { Participant, Tournament } from './types';

const statsTable = (rows: { key: string; name: string; titles?: number; runnerUps?: number; participations?: number; wins: number; losses: number; gamesWon: number; gamesLost: number }[], full: boolean) => (
  <div className="tblwrap">
    <table className="tbl">
      <thead>
        <tr><th>Jugador</th>{full && <><th>Part.</th><th>Títulos</th><th>Subcamp.</th></>}<th>Victorias</th><th>Derrotas</th><th>Partidas G-P</th></tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}><td>{r.name}</td>{full && <><td>{r.participations}</td><td>{r.titles}</td><td>{r.runnerUps}</td></>}<td>{r.wins}</td><td>{r.losses}</td><td>{r.gamesWon}-{r.gamesLost}</td></tr>
        ))}
      </tbody>
    </table>
  </div>
);

interface Props { data: HistoryData | null; err: string }

export default function HistoryPage({ data, err }: Props) {
  const tz = useTz();
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const items = useMemo<TItem<Tournament>[]>(() => (data?.tournaments ?? []).map((t) => ({
    t, participants: (data?.participants ?? []).filter((p) => p.tournament_id === t.id), results: (data?.results ?? []).filter((r) => r.tournament_id === t.id),
  })), [data]);
  const global = useMemo(() => aggregate(items), [items]);

  if (err) return <p className="page note">No se pudo cargar el historial: {err}</p>;
  if (!data) return <p className="page mut">Cargando historial…</p>;
  if (!items.length) return <div className="page card"><h2>Historial</h2><p className="mut">Todavía no terminó ningún torneo. Cuando termine, va a quedar guardado acá con su bracket y sus resultados.</p></div>;

  const cur = items.find((i) => i.t.id === sel) ?? null;
  const detail = cur ? stateOf(cur) : null;
  const names = new Map<string, string>((cur?.participants ?? []).map((p) => [p.id, p.display_name] as [string, string]));
  const parts = new Map<string, Participant>((cur?.participants ?? []).map((p) => [p.id, p] as [string, Participant]));
  const ts = cur ? tournamentStats(cur) : null;

  return (
    <div className="page wide">
      <h2>Historial de torneos</h2>
      <div className="hist">
        {items.map((i) => {
          const s = tournamentStats(i);
          return (
            <button key={i.t.id} className={'hcard' + (i.t.id === sel ? ' on' : '')} onClick={() => setSel(i.t.id)}>
              <b>{i.t.name}</b>
              <span>{i.t.size} jugadores · {fmtDate(i.t.start_at, tz)} → {fmtDate(i.t.finished_at, tz)}</span>
              <span>🏆 {names.get(s.champion ?? '') ?? i.participants.find((p) => p.id === s.champion)?.display_name ?? '—'}</span>
              <span>🥈 {i.participants.find((p) => p.id === s.runnerUp)?.display_name ?? '—'}</span>
            </button>
          );
        })}
      </div>

      {cur && detail && ts && (
        <section className="card">
          <h3>{cur.t.name}</h3>
          <div className="rulesview">
            <BracketView size={cur.t.size === 16 ? 16 : 8} state={detail.state} slots={detail.slots} names={names} hasPlayers embedded onOpen={setOpen} />
          </div>
          <h4>Resultados</h4>
          <div className="tblwrap">
            <table className="tbl">
              <thead><tr><th>Enfrentamiento</th><th>Formato</th><th>Resultado</th><th>Ganador</th></tr></thead>
              <tbody>
                {detail.defs.filter((d) => detail.state[d.id].result).map((d) => {
                  const m = detail.state[d.id];
                  return (
                    <tr key={d.id}>
                      <td>{d.label}</td><td>BO{d.bestOf}</td>
                      <td>{names.get(m.a ?? '')} {m.result?.score_a}-{m.result?.score_b} {names.get(m.b ?? '')}</td>
                      <td>{names.get(m.winner ?? '')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <h4>Estadísticas del torneo</h4>
          {statsTable(cur.participants.map((p) => ({ key: p.id, name: p.display_name, ...(ts.rows[p.id] ?? { wins: 0, losses: 0, gamesWon: 0, gamesLost: 0 }) })), false)}
          {open && detail.state[open] && isReal(detail.state[open].a) && (
            <MatchModal
              key={open} m={detail.state[open]} tournament={cur.t} parts={parts} names={names} defs={detail.defs}
              games={(data.games ?? []).filter((g) => g.tournament_id === cur.t.id)} scheduledAt={null} canMark={false} canAdmin={false}
              onClose={() => setOpen(null)} reload={async () => undefined}
            />
          )}
        </section>
      )}

      <section className="card">
        <h3>Estadísticas acumuladas</h3>
        <p className="mut">Suman todos los torneos finalizados por Player Tag. Los pases libres no cuentan como victorias.</p>
        {statsTable(global.map((p) => ({ key: p.tag, ...p })), true)}
      </section>
    </div>
  );
}
