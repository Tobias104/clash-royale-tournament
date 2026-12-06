import { createClient } from 'npm:@supabase/supabase-js@2';

// ===== Reglas del torneo =====
// Motor del torneo de doble eliminación para 8 o 16 jugadores (con byes si hay menos).
// Código puro, sin dependencias: lo usan el sitio y las funciones del servidor.
export const BYE = 'BYE';
export type Slot = string | null; // id de jugador | 'BYE' | null (todavía por definir)
export type Side = 'a' | 'b';
export type Size = 8 | 16;
export type BestOf = 3 | 5;
export type Src = { slot: number } | { win: string } | { lose: string } | { same: string; side: Side };

export interface MatchDef {
  id: string;
  bracket: 'W' | 'L' | 'GF';
  round: number;
  index: number;
  label: string;
  a: Src;
  b: Src;
  bestOf: BestOf; // valor por defecto; se puede reemplazar desde la administración
}
export interface Result { match_id: string; winner: string; score_a: number; score_b: number }
export interface Resolved {
  def: MatchDef;
  a: Slot;
  b: Slot;
  winner: Slot;
  loser: Slot;
  result: Result | null;
  auto: boolean; // se resolvió solo por un pase libre (no cuenta como victoria)
  skipped: boolean; // solo el Reset: no hace falta jugarlo
}

export const winsNeeded = (bestOf: number): number => Math.floor(bestOf / 2) + 1;
export const isReal = (v: Slot): v is string => !!v && v !== BYE;

const WNAME: Record<number, string> = { 2: 'Semifinal', 4: 'Cuartos de final', 8: 'Octavos de final' };

/** Genera todos los partidos. Los jugadores ocupan los "slots" 0..size-1; el partido W1.i enfrenta los slots 2i y 2i+1. */
export function buildBracket(size: Size): MatchDef[] {
  const k = Math.log2(size);
  const lbRounds = 2 * (k - 1);
  const defs: MatchDef[] = [];

  // Bracket principal
  const W: string[][] = [];
  for (let r = 1; r <= k; r++) {
    const n = size >> r;
    const ids: string[] = [];
    for (let i = 0; i < n; i++) {
      const id = `W${r}.${i + 1}`;
      ids.push(id);
      const a: Src = r === 1 ? { slot: 2 * i } : { win: W[r - 2][2 * i] };
      const b: Src = r === 1 ? { slot: 2 * i + 1 } : { win: W[r - 2][2 * i + 1] };
      const label = r === 1 ? `Llave ${String.fromCharCode(65 + i)}` : n === 1 ? 'Final bracket principal' : `${WNAME[n] ?? `Ronda ${r}`} ${i + 1}`;
      defs.push({ id, bracket: 'W', round: r, index: i, label, a, b, bestOf: r <= k - 2 ? 3 : 5 });
    }
    W.push(ids);
  }

  // Bracket de perdedores
  let lr = 0;
  const addL = (n: number, mk: (i: number) => [Src, Src]): string[] => {
    lr++;
    const ids: string[] = [];
    for (let i = 0; i < n; i++) {
      const [a, b] = mk(i);
      const id = `L${lr}.${i + 1}`;
      ids.push(id);
      const label =
        lr === lbRounds ? 'Repechaje'
        : lr === lbRounds - 1 ? 'Final bracket de perdedores'
        : n === 1 ? `Perdedores ronda ${lr}` : `Perdedores ronda ${lr} · ${i + 1}`;
      defs.push({ id, bracket: 'L', round: lr, index: i, label, a, b, bestOf: lr <= lbRounds - 2 ? 3 : 5 });
    }
    return ids;
  };
  const w1 = W[0];
  // Los perdedores de la primera ronda se cruzan (A-D, B-C...), como en el PDF.
  let surv = addL(w1.length / 2, (i) => [{ lose: w1[i] }, { lose: w1[w1.length - 1 - i] }]);
  for (let j = 1; j <= k - 1; j++) {
    const drops = W[j]; // perdedores de la ronda j+1 del bracket principal
    const s = surv;
    surv = addL(s.length, (i) => [{ lose: drops[j % 2 === 1 ? i : s.length - 1 - i] }, { win: s[i] }]);
    if (j < k - 1) {
      const s2 = surv;
      surv = addL(s2.length / 2, (i) => [{ win: s2[2 * i] }, { win: s2[2 * i + 1] }]);
    }
  }

  // Gran final y Reset
  const base = { bracket: 'GF' as const, round: 1, index: 0, bestOf: 5 as BestOf };
  defs.push({ ...base, id: 'GF1', label: 'Gran final', a: { win: W[k - 1][0] }, b: { win: surv[0] } });
  defs.push({ ...base, id: 'GF2', label: 'Gran final · Reset', a: { same: 'GF1', side: 'a' }, b: { same: 'GF1', side: 'b' } });
  return defs;
}

/** Un marcador solo es válido si el ganador llegó exactamente a las victorias necesarias y el rival no. */
export function validateScore(bestOf: BestOf, sa: number, sb: number): boolean {
  const need = winsNeeded(bestOf);
  if (!Number.isInteger(sa) || !Number.isInteger(sb) || sa < 0 || sb < 0) return false;
  return (sa === need && sb < need) || (sb === need && sa < need);
}

export function resolve(defs: MatchDef[], slots: Slot[], results: Record<string, Result>): Record<string, Resolved> {
  const out: Record<string, Resolved> = {};
  const pick = (s: Src): Slot => {
    if ('slot' in s) return slots[s.slot] ?? BYE;
    if ('win' in s) return out[s.win].winner;
    if ('lose' in s) return out[s.lose].loser;
    return out[s.same][s.side];
  };
  for (const def of defs) {
    let a = pick(def.a);
    let b = pick(def.b);
    let winner: Slot = null;
    let loser: Slot = null;
    let auto = false;
    let skipped = false;
    let result: Result | null = null;

    if (def.id === 'GF2') {
      const g = out.GF1;
      const needsReset = g.winner !== null && g.winner === g.b; // ganó el campeón del bracket de perdedores
      if (!needsReset) {
        out[def.id] = { def, a: null, b: null, winner: null, loser: null, result: null, auto: false, skipped: g.winner !== null };
        continue;
      }
    }

    if (a === BYE && b === BYE) { winner = BYE; loser = BYE; auto = true; }
    else if (a === BYE) { winner = b; loser = BYE; auto = true; }
    else if (b === BYE) { winner = a; loser = BYE; auto = true; }
    else if (a && b) {
      const r = results[def.id];
      if (
        r && validateScore(def.bestOf, r.score_a, r.score_b) &&
        ((r.winner === a && r.score_a > r.score_b) || (r.winner === b && r.score_b > r.score_a))
      ) {
        result = r;
        winner = r.winner;
        loser = r.winner === a ? b : a;
      }
    }
    out[def.id] = { def, a, b, winner, loser, result, auto, skipped };
  }
  return out;
}

export function standings(state: Record<string, Resolved>): { champion: Slot; runnerUp: Slot } {
  const none = { champion: null, runnerUp: null };
  const g1 = state.GF1;
  if (!g1 || !g1.winner) return none;
  if (g1.winner !== g1.b) {
    const other = g1.winner === g1.a ? g1.b : g1.a;
    return { champion: g1.winner, runnerUp: isReal(other) ? other : null };
  }
  const g2 = state.GF2;
  return g2 && g2.winner ? { champion: g2.winner, runnerUp: g2.loser } : none;
}

/** Victorias y derrotas reales por jugador. Los pases libres NO cuentan. */
export function tally(state: Record<string, Resolved>): Record<string, { wins: number; losses: number; gamesWon: number; gamesLost: number }> {
  const t: Record<string, { wins: number; losses: number; gamesWon: number; gamesLost: number }> = {};
  const row = (id: string) => (t[id] ??= { wins: 0, losses: 0, gamesWon: 0, gamesLost: 0 });
  for (const m of Object.values(state)) {
    if (!m.result || m.auto || !isReal(m.winner) || !isReal(m.loser)) continue;
    const winnerIsA = m.winner === m.a;
    row(m.winner).wins++;
    row(m.loser).losses++;
    row(m.winner).gamesWon += winnerIsA ? m.result.score_a : m.result.score_b;
    row(m.winner).gamesLost += winnerIsA ? m.result.score_b : m.result.score_a;
    row(m.loser).gamesWon += winnerIsA ? m.result.score_b : m.result.score_a;
    row(m.loser).gamesLost += winnerIsA ? m.result.score_a : m.result.score_b;
  }
  return t;
}

/** Estado de una serie a partir de las partidas jugadas (ganador de cada una: 'a' o 'b'). */
export function seriesState(bestOf: BestOf, games: Side[]) {
  const need = winsNeeded(bestOf);
  let wa = 0;
  let wb = 0;
  let winner: Side | null = null;
  let valid = true;
  for (const g of games) {
    if (winner) { valid = false; break; } // se jugó de más: la serie ya estaba decidida
    if (g === 'a') wa++; else wb++;
    if (wa >= need) winner = 'a';
    else if (wb >= need) winner = 'b';
  }
  return { wa, wb, winner, finished: winner !== null, valid, nextGame: winner || !valid ? null : games.length + 1 };
}

/**
 * Quién envía la invitación en cada partida de la serie:
 * 1: el de arriba (a) · 2: el de abajo (b) · 3: el ganador de la partida 1
 * 4: el rival del que envió la 3 · 5: otra vez el ganador de la partida 1.
 */
export function inviter(gameNumber: number, firstWinner: Side | null): Side | null {
  if (gameNumber === 1) return 'a';
  if (gameNumber === 2) return 'b';
  if (!firstWinner || gameNumber > 5) return null;
  const other: Side = firstWinner === 'a' ? 'b' : 'a';
  return gameNumber === 4 ? other : firstWinner;
}

/** Reemplaza el formato (BO3/BO5) de partidos puntuales. Los valores inválidos se ignoran. */
export function withBestOf(defs: MatchDef[], overrides: Record<string, unknown>): MatchDef[] {
  return defs.map((d) => {
    const v = overrides[d.id];
    return v === 3 || v === 5 ? { ...d, bestOf: v } : d;
  });
}

/** Ids de los partidos de los que depende este partido. */
export function feeders(def: MatchDef): string[] {
  const out: string[] = [];
  for (const s of [def.a, def.b]) {
    if ('win' in s) out.push(s.win);
    else if ('lose' in s) out.push(s.lose);
    else if ('same' in s) out.push(s.same);
  }
  return out;
}

// ===== Series y plazos =====
// Reglas de una serie (BO3/BO5) jugada con batallas amistosas 1 vs 1: invitaciones, plazos, ausencias y resultado.
// Código puro y probado: lo usan las funciones del servidor y el sitio.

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

export interface AdvanceIn { bestOf: BestOf; a: string; b: string; games: Game[]; firstReadyAt: string; now: string; battles?: BattleEv[] }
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
    if (dl !== null && now > dl) {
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

// ===== Calendario =====
// Calendario automático: cada partido empieza cuando termina, en el peor caso, todo lo que lo alimenta.
// Los partidos que pueden jugarse a la vez empiezan a la misma hora.

export const GAME_MINUTES = 10; // 5 min para invitar + 5 min para aceptar, por partida
export const durationMs = (bestOf: number): number => bestOf * GAME_MINUTES * 60_000; // BO3: 30 min, BO5: 50 min

export interface Planned { start: number; end: number; conditional: boolean }

export function buildSchedule(defs: MatchDef[], startMs: number): Record<string, Planned> {
  const out: Record<string, Planned> = {};
  for (const d of defs) {
    const fs = feeders(d);
    const start = fs.length ? Math.max(...fs.map((f) => out[f].end)) : startMs;
    out[d.id] = { start, end: start + durationMs(d.bestOf), conditional: d.id === 'GF2' }; // el Reset solo se juega si hace falta
  }
  return out;
}

// ===== Utilidades del servidor =====

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Si Supabase retira las claves anteriores, alcanza con crear el secreto SB_SECRET_KEY con la clave nueva (sb_secret_...).
export const admin = () => createClient(Deno.env.get('SUPABASE_URL')!, (Deno.env.get('SB_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))!);
export type Client = ReturnType<typeof admin>;

/** Quién llama: valida el JWT del usuario y busca su rol en la tabla staff. */
export async function staffOf(sb: Client, req: Request): Promise<{ email: string; role: string } | null> {
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data } = await sb.auth.getUser(token);
  const email = data.user?.email?.toLowerCase();
  if (!email) return null;
  const { data: s } = await sb.from('staff').select('role').eq('email', email).maybeSingle();
  return s ? { email, role: s.role as string } : null;
}

export interface Part { id: string; slot: number; display_name: string; player_tag: string }
export type GameRow = Game & { tournament_id: string; match_id: string };
export interface Ctx {
  t: { id: string; size: number; status: string; start_at: string | null; planned_start: string | null; schedule_published_at: string | null; bo_overrides: Record<string, unknown> };
  parts: Part[];
  rows: (Result & { decided_at: string })[];
  games: GameRow[];
  schedule: Record<string, string>; // match_id -> hora programada
  slots: Slot[];
  defs: MatchDef[];
  results: Record<string, Result & { decided_at: string }>;
  state: Record<string, Resolved>;
}

export async function load(sb: Client, tournamentId: string): Promise<Ctx | null> {
  const [{ data: t }, { data: parts }, { data: rows }, { data: games }, { data: sched }] = await Promise.all([
    sb.from('tournaments').select('*').eq('id', tournamentId).maybeSingle(),
    sb.from('participants').select('*').eq('tournament_id', tournamentId),
    sb.from('match_results').select('*').eq('tournament_id', tournamentId),
    sb.from('games').select('*').eq('tournament_id', tournamentId),
    sb.from('match_schedule').select('*').eq('tournament_id', tournamentId),
  ]);
  if (!t) return null;
  const slots: Slot[] = Array.from({ length: t.size }, () => null);
  for (const p of (parts ?? []) as Part[]) slots[p.slot] = p.id;
  const defs = withBestOf(buildBracket(t.size), t.bo_overrides ?? {});
  const list = (rows ?? []) as (Result & { decided_at: string })[];
  const results = Object.fromEntries(list.map((r) => [r.match_id, r])) as Ctx['results'];
  const schedule = Object.fromEntries(((sched ?? []) as { match_id: string; scheduled_at: string }[]).map((s) => [s.match_id, s.scheduled_at]));
  return { t, parts: (parts ?? []) as Part[], rows: list, games: (games ?? []) as GameRow[], schedule, slots, defs, results, state: resolve(defs, slots, results) };
}

export async function audit(sb: Client, actor: string, action: string, table: string, key: string, oldData: unknown, newData: unknown) {
  await sb.from('audit_log').insert({ actor, action, table_name: table, row_key: key, old_data: oldData, new_data: newData });
}

const GAME_KEYS: (keyof Game)[] = ['game_no', 'inviter', 'ready_at', 'invited_at', 'accepted_at', 'winner', 'status', 'decided_at', 'source', 'review', 'note'];
export const rowToGame = (r: GameRow): Game => Object.fromEntries(GAME_KEYS.map((k) => [k, r[k]])) as unknown as Game;
const sameInstant = (x: unknown, y: unknown) => (typeof x === 'string' && typeof y === 'string' ? Date.parse(x) === Date.parse(y) : x === y);

/** Desde cuándo se puede jugar la primera partida: la hora programada y el fin de los partidos que lo alimentan. */
export function firstReadyAt(ctx: Ctx, def: MatchDef): string {
  const base = ctx.schedule[def.id] ?? ctx.t.start_at ?? new Date().toISOString();
  const times = [Date.parse(base), ...feeders(def).map((f) => (ctx.results[f] ? Date.parse(ctx.results[f].decided_at) : 0))];
  return new Date(Math.max(...times)).toISOString();
}

/** Guarda las partidas que cambiaron y, si la serie ya está decidida, su resultado. */
export async function saveSeries(sb: Client, ctx: Ctx, matchId: string, out: AdvanceOut, actor: string): Promise<boolean> {
  const before = ctx.games.filter((g) => g.match_id === matchId);
  let changed = false;
  for (const g of out.games) {
    const old = before.find((b) => b.game_no === g.game_no) ?? null;
    const row = { ...g, tournament_id: ctx.t.id, match_id: matchId };
    if (old && GAME_KEYS.every((k) => sameInstant(old[k], row[k]))) continue;
    const { error } = await sb.from('games').upsert(row);
    if (error) throw new Error(error.message);
    await audit(sb, actor, old ? 'UPDATE_GAME' : 'CREATE_GAME', 'games', `${ctx.t.id}:${matchId}:${g.game_no}`, old, row);
    changed = true;
  }
  if (out.decided && !ctx.results[matchId]) {
    const row = { tournament_id: ctx.t.id, match_id: matchId, winner: out.decided.winner, score_a: out.decided.score_a, score_b: out.decided.score_b, source: 'games', decided_at: out.decided.decided_at };
    const { error } = await sb.from('match_results').upsert(row);
    if (error) throw new Error(error.message);
    await audit(sb, actor, 'SET_RESULT', 'match_results', `${ctx.t.id}:${matchId}`, null, row);
    changed = true;
  }
  return changed;
}

/** Borra las partidas de enfrentamientos cuyos rivales ya no son los mismos. */
export async function pruneGames(sb: Client, ctx: Ctx, actor: string) {
  for (const g of ctx.games) {
    const m = ctx.state[g.match_id];
    if (m && isReal(m.a) && isReal(m.b) && (g.inviter === m.a || g.inviter === m.b)) continue;
    await sb.from('games').delete().eq('tournament_id', ctx.t.id).eq('match_id', g.match_id).eq('game_no', g.game_no);
    await audit(sb, actor, 'PRUNE_GAME', 'games', `${ctx.t.id}:${g.match_id}:${g.game_no}`, g, null);
  }
}

/** Si el torneo ya tiene campeón, lo cierra y lo deja como historial. */
export async function finalize(sb: Client, ctx: Ctx): Promise<boolean> {
  if (ctx.t.status !== 'live') return false;
  const { champion, runnerUp } = standings(ctx.state);
  if (!isReal(champion)) return false;
  const { error } = await sb.from('tournaments').update({
    status: 'finished', champion_id: champion, runner_up_id: isReal(runnerUp) ? runnerUp : null, finished_at: new Date().toISOString(),
  }).eq('id', ctx.t.id);
  return !error;
}

// ===== Función sync =====

interface BSide { tag: string; crowns: number }
interface Battle { battleTime: string; type?: string; team: BSide[]; opponent: BSide[] }
interface Snap { at: string; winner: string | null; ca: number; cb: number; type: string | null }

const norm = (t: string) => '#' + t.trim().toUpperCase().replace(/^#/, '');
// battleTime llega como 20261120T123000.000Z
const isoOf = (t: string) => `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}T${t.slice(9, 11)}:${t.slice(11, 13)}:${t.slice(13, 15)}Z`;
const keyOf = (s: BSide[]) => s.map((x) => norm(x.tag)).sort().join(',');

async function battlelog(tag: string): Promise<Battle[]> {
  const r = await fetch(`https://proxy.royaleapi.dev/v1/players/${encodeURIComponent(norm(tag))}/battlelog`, {
    headers: { Authorization: `Bearer ${Deno.env.get('CR_API_KEY')}` },
  });
  if (!r.ok) throw new Error(`API ${r.status}`);
  return (await r.json()) as Battle[];
}

// Se ejecuta cada minuto (cron) o desde el botón "Sincronizar ahora": detecta batallas, aplica plazos y avanza las series.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const sb = admin();
    const secret = req.headers.get('x-cron-secret');
    let actor = 'sync (RoyaleAPI)';
    let ok = !!secret && secret === Deno.env.get('CRON_SECRET');
    if (!ok) {
      const who = await staffOf(sb, req);
      ok = !!who && ['owner', 'admin', 'organizer'].includes(who.role);
      if (who) actor = who.email;
    }
    if (!ok) return json({ error: 'No autorizado' }, 401);

    const { data: live } = await sb.from('tournaments').select('id').eq('status', 'live').eq('sync_enabled', true);
    const touched: string[] = [];
    const errors: string[] = [];

    for (const { id } of (live ?? []) as { id: string }[]) {
      const ctx = await load(sb, id);
      if (!ctx || !ctx.t.start_at) continue;
      const byId = new Map(ctx.parts.map((p) => [p.id, p]));
      let changed = false;
      for (const def of ctx.defs) {
        const m = ctx.state[def.id];
        if (m.result || m.auto || m.skipped || !isReal(m.a) || !isReal(m.b)) continue;
        const A = byId.get(m.a);
        const B = byId.get(m.b);
        if (!A || !B) continue;
        const first = firstReadyAt(ctx, def);
        if (Date.parse(first) > Date.now()) continue; // todavía no corresponde jugarlo

        // Si no se pueden consultar las batallas, no se aplica ninguna derrota por plazo: no hay forma de saber qué pasó.
        let battles: BattleEv[] = [];
        let snaps: Snap[] = [];
        try {
          const ka = norm(A.player_tag);
          const kb = norm(B.player_tag);
          for (const b of await battlelog(A.player_tag)) {
            const tk = keyOf(b.team);
            const ok2 = keyOf(b.opponent);
            const aIsTeam = tk === ka && ok2 === kb ? true : tk === kb && ok2 === ka ? false : null;
            if (aIsTeam === null) continue;
            const mine = b.team[0].crowns;
            const theirs = b.opponent[0].crowns;
            const ca = aIsTeam ? mine : theirs;
            const cb = aIsTeam ? theirs : mine;
            snaps.push({ at: isoOf(b.battleTime), winner: mine === theirs ? null : (mine > theirs) === aIsTeam ? A.id : B.id, ca, cb, type: b.type ?? null });
            if (mine === theirs) continue; // empate: no cuenta
            battles.push({ at: isoOf(b.battleTime), winner: (mine > theirs) === aIsTeam ? A.id : B.id });
          }
        } catch (e) {
          errors.push(`${def.id}: ${(e as Error).message}`);
          battles = [];
          snaps = [];
          continue;
        }
        const out = advance({
          bestOf: def.bestOf, a: A.id, b: B.id, firstReadyAt: first, now: new Date().toISOString(), battles,
          games: ctx.games.filter((g) => g.match_id === def.id).map(rowToGame),
        });
        try {
          // Copia de cada batalla entre los dos jugadores (la API solo guarda las últimas 25) y si se usó en la serie
          if (snaps.length) {
            const usedAt = new Set(out.games.filter((g) => g.source === 'api' && g.decided_at).map((g) => Date.parse(g.decided_at as string)));
            const { error } = await sb.from('battle_snapshots').upsert(snaps.map((s) => ({
              tournament_id: id, match_id: def.id, battle_time: s.at, winner: s.winner, crowns_a: s.ca, crowns_b: s.cb, battle_type: s.type, used: usedAt.has(Date.parse(s.at)),
            })));
            if (error) errors.push(`evidencia ${def.id}: ${error.message}`);
          }
          if (await saveSeries(sb, ctx, def.id, out, actor)) { changed = true; touched.push(def.id); }
        } catch (e) {
          errors.push(`${def.id}: ${(e as Error).message}`);
        }
      }
      if (changed) {
        const again = await load(sb, id);
        if (again) { await pruneGames(sb, again, actor); await finalize(sb, again); }
      }
    }
    return json({ touched, errors });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
