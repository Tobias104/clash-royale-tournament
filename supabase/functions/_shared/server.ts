import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildBracket, feeders, isReal, resolve, standings, withBestOf } from './engine.ts';
import type { MatchDef, Resolved, Result, Slot } from './engine.ts';
import type { AdvanceOut, Game } from './series.ts';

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
  t: { id: string; size: number; status: string; start_at: string | null; planned_start: string | null; schedule_published_at: string | null; bo_overrides: Record<string, unknown>; est_bo3_min: number; est_bo5_min: number };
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

/** Partidos que dependen (directa o indirectamente) de otro y ya tienen resultado. */
export function dependentsWithResult(ctx: Ctx, matchId: string): string[] {
  const dep = new Set<string>([matchId]);
  for (let moved = true; moved;) {
    moved = false;
    for (const d of ctx.defs) {
      if (dep.has(d.id)) continue;
      if ([d.a, d.b].some((s) => ('win' in s && dep.has(s.win)) || ('lose' in s && dep.has(s.lose)) || ('same' in s && dep.has(s.same)))) { dep.add(d.id); moved = true; }
    }
  }
  return [...dep].filter((id) => id !== matchId && ctx.state[id]?.result);
}
