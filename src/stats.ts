// Estadísticas de los torneos finalizados. Los pases libres (BYE) nunca suman victorias ni derrotas.
import { buildBracket, resolve, standings, tally, withBestOf, isReal } from '../supabase/functions/_shared/engine.ts';
import type { Result, Size, Slot } from '../supabase/functions/_shared/engine.ts';

export interface TBase { id: string; size: number; status: string; bo_overrides: Record<string, unknown> }
export interface TItem<T extends TBase = TBase> {
  t: T;
  participants: { id: string; slot: number; display_name: string; player_tag: string }[];
  results: Result[];
}
export interface Row { wins: number; losses: number; gamesWon: number; gamesLost: number }
export interface PlayerStat extends Row { tag: string; name: string; participations: number; titles: number; runnerUps: number }

/** Estado completo de un torneo a partir de sus datos guardados. */
export function stateOf(item: TItem) {
  const size: Size = item.t.size === 16 ? 16 : 8;
  const slots: Slot[] = Array.from({ length: size }, () => null);
  for (const p of item.participants) if (p.slot < size) slots[p.slot] = p.id;
  const defs = withBestOf(buildBracket(size), item.t.bo_overrides ?? {});
  const byMatch = Object.fromEntries(item.results.map((r) => [r.match_id, r])) as Record<string, Result>;
  return { defs, slots, state: resolve(defs, slots, byMatch) };
}

export function tournamentStats(item: TItem) {
  const { state } = stateOf(item);
  const { champion, runnerUp } = standings(state);
  return { champion: isReal(champion) ? champion : null, runnerUp: isReal(runnerUp) ? runnerUp : null, rows: tally(state) };
}

/** Suma por Player Tag las estadísticas de todos los torneos finalizados. */
export function aggregate(items: TItem[]): PlayerStat[] {
  const out = new Map<string, PlayerStat>();
  for (const item of items) {
    if (item.t.status !== 'finished') continue;
    const s = tournamentStats(item);
    for (const p of item.participants) {
      const cur = out.get(p.player_tag) ?? { tag: p.player_tag, name: p.display_name, participations: 0, titles: 0, runnerUps: 0, wins: 0, losses: 0, gamesWon: 0, gamesLost: 0 };
      const r = s.rows[p.id];
      cur.name = p.display_name;
      cur.participations += 1;
      if (s.champion === p.id) cur.titles += 1;
      if (s.runnerUp === p.id) cur.runnerUps += 1;
      if (r) { cur.wins += r.wins; cur.losses += r.losses; cur.gamesWon += r.gamesWon; cur.gamesLost += r.gamesLost; }
      out.set(p.player_tag, cur);
    }
  }
  return [...out.values()].sort((a, b) => b.titles - a.titles || b.runnerUps - a.runnerUps || b.wins - a.wins || a.name.localeCompare(b.name));
}
