// Reglas de una serie (BO3/BO5) jugada con batallas amistosas 1 vs 1: invitaciones, plazos, ausencias y resultado.
// Código puro y probado: lo usan las funciones del servidor y el sitio.
import { inviter, seriesState } from './engine.ts';
import type { BestOf, Side } from './engine.ts';

export const INVITE_MS = 5 * 60_000; // plazo para enviar la invitación
export const ACCEPT_MS = 5 * 60_000; // plazo para aceptarla
export type GameStatus = 'pending' | 'invited' | 'accepted' | 'played' | 'forfeit_invite' | 'forfeit_accept';
export interface Game {
  game_no: number;
  inviter: string; // participante que debe enviar la invitación
  ready_at: string; // desde cuándo corre el plazo de invitación
  invited_at: string | null;
  accepted_at: string | null;
  winner: string | null;
  status: GameStatus;
  decided_at: string | null;
  source: 'manual' | 'api' | 'deadline' | null;
  review: boolean; // pide revisión de un administrador
  note: string | null;
}
export interface BattleEv { at: string; winner: string }

const toMs = (s: string) => Date.parse(s);
const toIso = (n: number) => new Date(n).toISOString();

/** Hasta cuándo corre el plazo vigente de una partida abierta (null si no hay plazo). */
export function deadlineOf(g: Game): number | null {
  if (g.winner) return null;
  if (g.status === 'pending') return toMs(g.ready_at) + INVITE_MS;
  if (g.status === 'invited' && g.invited_at) return toMs(g.invited_at) + ACCEPT_MS;
  return null;
}

const lose = (g: Game, winner: string, status: 'forfeit_invite' | 'forfeit_accept', at: number): Game =>
  ({ ...g, winner, status, decided_at: toIso(at), source: 'deadline' });

/** Registra "se envió la invitación" o "se aceptó". Si el registro llega fuera de plazo, esa partida se pierde. */
export function applyEvent(g: Game, a: string, b: string, event: 'invite' | 'accept', at: string): { game: Game; error?: string } {
  if (g.winner) return { game: g, error: 'La partida ya terminó.' };
  const invitee = g.inviter === a ? b : a;
  const t = toMs(at);
  if (Number.isNaN(t)) return { game: g, error: 'Hora inválida.' };
  if (event === 'invite') {
    if (g.status !== 'pending') return { game: g, error: 'La invitación ya está registrada.' };
    if (t < toMs(g.ready_at)) return { game: g, error: 'La hora es anterior al momento en que la partida estaba disponible.' };
    const dl = toMs(g.ready_at) + INVITE_MS;
    if (t > dl) return { game: lose(g, invitee, 'forfeit_invite', dl) }; // el responsable no invitó a tiempo
    return { game: { ...g, status: 'invited', invited_at: at } };
  }
  if (g.status !== 'invited' || !g.invited_at) return { game: g, error: 'Primero hay que registrar el envío de la invitación.' };
  if (t < toMs(g.invited_at)) return { game: g, error: 'La aceptación no puede ser anterior al envío.' };
  const dl = toMs(g.invited_at) + ACCEPT_MS;
  if (t > dl) return { game: lose(g, g.inviter, 'forfeit_accept', dl) }; // el rival no aceptó a tiempo
  return { game: { ...g, status: 'accepted', accepted_at: at } };
}

/** El ganador de una partida ya jugada (cargado por el personal). */
export function recordWinner(g: Game, winner: string, at: string, note: string | null = null): Game {
  return { ...g, winner, status: 'played', decided_at: at, source: 'manual', note };
}

export interface AdvanceIn { bestOf: BestOf; a: string; b: string; games: Game[]; firstReadyAt: string; now: string; battles?: BattleEv[]; autoForfeit?: boolean }
export interface AdvanceOut {
  games: Game[];
  decided: { winner: string; score_a: number; score_b: number; decided_at: string } | null;
}

/**
 * Hace avanzar la serie hasta el instante `now`: crea la partida siguiente cuando corresponde,
 * toma como resultado las batallas detectadas y aplica las derrotas por vencimiento de plazo.
 * Si hay una batalla detectada, manda sobre el plazo (queda marcada para revisión si llegó tarde).
 */
export function advance(p: AdvanceIn): AdvanceOut {
  const games = p.games.map((g) => ({ ...g })).sort((x, y) => x.game_no - y.game_no);
  const now = toMs(p.now);
  const side = (id: string): Side => (id === p.a ? 'a' : 'b');
  const battles = [...(p.battles ?? [])].sort((x, y) => toMs(x.at) - toMs(y.at));
  const sides = () => games.filter((g) => g.winner).map((g) => side(g.winner as string));

  for (let guard = 0; guard < 20; guard++) {
    if (seriesState(p.bestOf, sides()).finished) break;
    const last = games[games.length - 1];
    if (!last || last.winner) {
      const no = games.length + 1;
      const first = games[0]?.winner ? side(games[0].winner) : null;
      const inv = inviter(no, first);
      if (!inv) break;
      const ready = no === 1 ? p.firstReadyAt : (last.decided_at as string);
      if (toMs(ready) > now) break; // todavía no corresponde jugarla
      games.push({ game_no: no, inviter: inv === 'a' ? p.a : p.b, ready_at: ready, invited_at: null, accepted_at: null, winner: null, status: 'pending', decided_at: null, source: null, review: false, note: null });
      continue;
    }
    const bt = battles.find((x) => toMs(x.at) > toMs(last.ready_at) && (x.winner === p.a || x.winner === p.b));
    if (bt) {
      const dl = deadlineOf(last);
      last.winner = bt.winner; last.status = 'played'; last.decided_at = bt.at; last.source = 'api';
      if (dl !== null && toMs(bt.at) > dl) { last.review = true; last.note = 'Batalla detectada fuera de plazo y sin registro de la invitación: revisar.'; }
      battles.splice(battles.indexOf(bt), 1);
      continue;
    }
    const dl = deadlineOf(last);
    if (p.autoForfeit !== false && dl !== null && now > dl) { // con autoForfeit en false (modo manual) los plazos solo se informan
      const invitee = last.inviter === p.a ? p.b : p.a;
      Object.assign(last, last.status === 'pending' ? lose(last, invitee, 'forfeit_invite', dl) : lose(last, last.inviter, 'forfeit_accept', dl));
      continue;
    }
    break;
  }
  const st = seriesState(p.bestOf, sides());
  const lastDone = [...games].reverse().find((g) => g.winner);
  const decided = st.finished && st.winner && lastDone
    ? { winner: st.winner === 'a' ? p.a : p.b, score_a: st.wa, score_b: st.wb, decided_at: lastDone.decided_at as string }
    : null;
  return { games, decided };
}

/** Derrota por ausencia declarada a mano por la organización (nunca ocurre sola en el modo manual). */
export function manualForfeit(g: Game, a: string, b: string, loser: string, kind: 'invite' | 'accept', at: string): { game: Game; error?: string } {
  if (g.winner) return { game: g, error: 'La partida ya terminó.' };
  if (loser !== a && loser !== b) return { game: g, error: 'Jugador inválido.' };
  const t = toMs(at);
  if (Number.isNaN(t)) return { game: g, error: 'Hora inválida.' };
  return { game: { ...g, winner: loser === a ? b : a, status: kind === 'invite' ? 'forfeit_invite' : 'forfeit_accept', decided_at: at, source: 'manual' } };
}
