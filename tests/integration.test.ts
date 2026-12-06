// Simula torneos completos de punta a punta con las mismas reglas que usa el servidor (motor + series + plazos + calendario):
// jugadores que a veces no se presentan, batallas tardías y relojes que avanzan minuto a minuto.
// Ejecutar: node --experimental-strip-types tests/integration.test.ts
import assert from 'node:assert/strict';
import { buildBracket, feeders, inviter, isReal, resolve, standings, tally, winsNeeded, seriesState } from '../supabase/functions/_shared/engine.ts';
import type { Result, Side, Size, Slot } from '../supabase/functions/_shared/engine.ts';
import { advance } from '../supabase/functions/_shared/series.ts';
import type { BattleEv, Game } from '../supabase/functions/_shared/series.ts';
import { buildSchedule } from '../supabase/functions/_shared/schedule.ts';

let checks = 0;
const ok = (c: unknown, m: string) => { checks++; assert.ok(c, m); };
const MIN = 60_000;

function rngOf(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function runTournament(size: Size, n: number, seed: number) {
  const rnd = rngOf(seed);
  const defs = buildBracket(size);
  const T0 = Date.parse('2026-12-01T20:00:00Z');
  const plan = buildSchedule(defs, T0);
  const slotIdx = Array.from({ length: size }, (_, i) => i).sort(() => rnd() - 0.5).slice(0, n);
  const slots: Slot[] = Array.from({ length: size }, () => null);
  slotIdx.forEach((s, i) => { slots[s] = `P${i + 1}`; });
  const skill = new Map<string, number>(); for (let i = 1; i <= n; i++) skill.set(`P${i}`, rnd());

  const games = new Map<string, Game[]>(); // por partido
  const results: Record<string, Result & { decided_at: string }> = {};
  const world = new Map<string, BattleEv[]>(); // batallas "reales" por partido (lo que mostraría la API)
  const planned = new Set<string>();
  const iso = (ms: number) => new Date(ms).toISOString();

  for (let now = T0; now <= T0 + 6 * 24 * 60 * MIN; now += MIN) {
    const state = resolve(defs, slots, results);
    if (isReal(standings(state).champion)) break;
    for (const def of defs) {
      const m = state[def.id];
      if (m.result || m.auto || m.skipped || !isReal(m.a) || !isReal(m.b)) continue;
      const base = Math.max(Date.parse(iso(plan[def.id].start)), ...feeders(def).map((f) => (results[f] ? Date.parse(results[f].decided_at) : 0)));
      if (base > now) continue;
      const mine = games.get(def.id) ?? [];
      const visible = (world.get(def.id) ?? []).filter((b) => Date.parse(b.at) <= now);
      const out = advance({ bestOf: def.bestOf, a: m.a, b: m.b, games: mine, firstReadyAt: iso(base), now: iso(now), battles: visible });
      games.set(def.id, out.games);
      // el "mundo": cuando aparece una partida abierta, decide si se juega (90 %), si juegan tarde (5 %) o si nadie se presenta (5 %)
      const open = out.games[out.games.length - 1];
      const key = `${def.id}:${open.game_no}`;
      if (!open.winner && !planned.has(key)) {
        planned.add(key);
        const r = rnd();
        if (r < 0.95) {
          const late = r >= 0.9;
          const at = Date.parse(open.ready_at) + (late ? 6 + rnd() * 3 : 1 + rnd() * 3) * MIN;
          const pa = skill.get(m.a) as number, pb = skill.get(m.b) as number;
          const winner = rnd() < pa / (pa + pb) ? m.a : m.b;
          world.set(def.id, [...(world.get(def.id) ?? []), { at: iso(at), winner }]);
        }
      }
      if (out.decided && !results[def.id]) {
        results[def.id] = { match_id: def.id, winner: out.decided.winner, score_a: out.decided.score_a, score_b: out.decided.score_b, decided_at: out.decided.decided_at };
      }
    }
  }
  return { defs, slots, results, games, plan, T0, state: resolve(defs, slots, results), n };
}

let torneos = 0;
for (const size of [8, 16] as Size[]) {
  for (const n of size === 8 ? [2, 3, 5, 7, 8] : [9, 12, 15, 16]) {
    for (let seed = 1; seed <= 6; seed++) {
      const r = runTournament(size, n, seed * 100 + n + size);
      torneos++;
      const { champion } = standings(r.state);
      ok(isReal(champion), `hay campeón (size ${size}, n ${n}, seed ${seed})`);
      const t = tally(r.state);
      for (let i = 1; i <= n; i++) {
        const l = t[`P${i}`]?.losses ?? 0;
        ok(`P${i}` === champion ? l <= 1 : l === 2, `P${i} con ${l} derrotas (size ${size}, n ${n})`);
      }
      for (const d of r.defs) {
        const m = r.state[d.id];
        const gs = r.games.get(d.id) ?? [];
        // un partido con pase libre o sin rivales nunca tiene partidas
        if (m.auto || !isReal(m.a) || !isReal(m.b)) ok(gs.length === 0, 'sin rivales no hay partidas');
        const need = winsNeeded(d.bestOf);
        gs.forEach((g, i) => {
          ok(g.game_no === i + 1, 'partidas numeradas sin huecos');
          ok(g.inviter === (inviter(g.game_no, gs[0]?.winner ? (gs[0].winner === m.a ? 'a' : 'b') : null) === 'a' ? m.a : m.b), `invitación de la partida ${g.game_no} según las reglas`);
          if (i > 0) ok(g.ready_at === gs[i - 1].decided_at, 'cada partida queda disponible cuando termina la anterior');
          ok(Date.parse(g.ready_at) >= Date.parse(new Date(r.plan[d.id].start).toISOString()), 'nada se juega antes de la hora programada');
          for (const f of feeders(d)) if (r.results[f]) ok(Date.parse(g.ready_at) >= Date.parse(r.results[f].decided_at), 'nada empieza antes de que terminen sus predecesores');
        });
        if (m.result) {
          const st = seriesState(d.bestOf, gs.filter((g) => g.winner).map((g): Side => (g.winner === m.a ? 'a' : 'b')));
          ok(st.finished && st.valid && st.wa === m.result.score_a && st.wb === m.result.score_b, 'el resultado coincide con las partidas');
          ok(Math.max(m.result.score_a, m.result.score_b) === need, 'el ganador llegó exactamente a las victorias necesarias');
          ok(gs.length <= d.bestOf && gs.length >= need, 'cantidad de partidas posible');
        }
      }
    }
  }
}
console.log(`OK: ${torneos} torneos simulados de punta a punta, ${checks} comprobaciones`);
