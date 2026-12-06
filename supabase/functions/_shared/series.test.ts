// Ejecutar: node --experimental-strip-types supabase/functions/_shared/series.test.ts
import assert from 'node:assert/strict';
import { advance, applyEvent, deadlineOf, recordWinner } from './series.ts';
import type { BattleEv, Game } from './series.ts';
import { buildBracket, feeders } from './engine.ts';
import type { BestOf } from './engine.ts';
import { buildSchedule, durationMs } from './schedule.ts';

let checks = 0;
const ok = (c: unknown, m: string) => { checks++; assert.ok(c, m); };
const T0 = Date.parse('2026-12-01T20:00:00Z');
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
const A = 'pa', B = 'pb';
const run = (bestOf: BestOf, now: number, games: Game[] = [], battles: BattleEv[] = []) => advance({ bestOf, a: A, b: B, games, firstReadyAt: at(0), now: at(now), battles });

// 1) La serie no existe antes de la hora programada; después, la partida 1 la invita el de arriba
ok(advance({ bestOf: 3, a: A, b: B, games: [], firstReadyAt: at(10), now: at(5) }).games.length === 0, 'no se crea antes de la hora');
let r = run(3, 0);
ok(r.games.length === 1 && r.games[0].inviter === A && r.games[0].status === 'pending' && !r.decided, 'partida 1: invita a');

// 2) Plazo de invitación: 5 minutos exactos
ok(deadlineOf(r.games[0]) === T0 + 5 * 60_000, 'plazo de 5 minutos');
r = run(3, 5, r.games);
ok(!r.games[0].winner, 'a los 5:00 todavía está en plazo');
r = run(3, 5.1, r.games);
ok(r.games[0].status === 'forfeit_invite' && r.games[0].winner === B && r.games[0].source === 'deadline', 'si a no invita, pierde esa partida');
ok(r.games.length === 2 && r.games[1].inviter === B && r.games[1].ready_at === at(5), 'la partida 2 invita b y corre desde el vencimiento');
ok(!r.decided, 'una ausencia no pierde toda la serie');

// 3) Ausencias repetidas: BO3, a nunca invita ni b (b gana 2-0 por ausencia de a y la 2 la pierde b)
r = run(3, 11, run(3, 0).games);
// g1: a pierde (vence 0:05), g2: b es el que invita y tampoco lo hace (vence 0:10) -> gana a -> 1-1, g3 invita el ganador de g1 (b)
ok(r.games.length === 3 && r.games[1].winner === A && r.games[2].inviter === B, 'partida 3: invita el ganador de la 1');
r = run(3, 16, r.games);
ok(r.decided?.winner === A || r.decided?.winner === B, 'la serie se decide por ausencias acumuladas');
ok(r.decided && r.decided.score_a + r.decided.score_b === 3, 'terminó 2-1');

// 4) Eventos registrados a mano
{
  const g0 = run(3, 0).games[0];
  let e = applyEvent(g0, A, B, 'invite', at(4.9));
  ok(!e.error && e.game.status === 'invited' && e.game.invited_at === at(4.9), 'invitación a tiempo');
  const e2 = applyEvent(e.game, A, B, 'accept', at(9));
  ok(e2.game.status === 'accepted', 'aceptación a tiempo (en 4,1 minutos)');
  const late = applyEvent(e.game, A, B, 'accept', at(10.5));
  ok(late.game.status === 'forfeit_accept' && late.game.winner === A, 'si b no acepta a tiempo, pierde b');
  ok(applyEvent(g0, A, B, 'invite', at(5.5)).game.status === 'forfeit_invite', 'invitación tardía = pierde el que debía invitar');
  ok(!!applyEvent(g0, A, B, 'accept', at(1)).error, 'no se puede aceptar sin invitación');
  ok(!!applyEvent(e.game, A, B, 'invite', at(4.95)).error, 'no se registra dos veces');
  const done = recordWinner(e2.game, A, at(12));
  ok(done.winner === A && done.status === 'played' && !!applyEvent(done, A, B, 'invite', at(13)).error, 'partida terminada no se toca');
}

// 5) Batallas detectadas: BO3 2-0, 2-1 y la serie no sigue después de decidirse
r = run(3, 20, [], [{ at: at(3), winner: A }, { at: at(8), winner: A }, { at: at(14), winner: B }]);
ok(r.decided?.winner === A && r.decided.score_a === 2 && r.decided.score_b === 0, 'BO3 2-0');
ok(r.games.length === 2 && r.games.every((g) => g.source === 'api'), 'no se crea una tercera partida');
r = run(3, 30, [], [{ at: at(3), winner: A }, { at: at(8), winner: B }, { at: at(14), winner: B }]);
ok(r.decided?.winner === B && r.decided.score_a === 1 && r.decided.score_b === 2, 'BO3 2-1');
ok(r.games[2].inviter === A, 'la 3 la invita el ganador de la 1 (a)');

// 6) BO5: 3-0, 3-1, 3-2 y secuencia de invitaciones a, b, ganador 1, el otro, ganador 1
const seq = (w: string[]) => run(5, 120, [], w.map((x, i) => ({ at: at(2 + i * 8), winner: x })));
r = seq([A, A, A]);
ok(r.decided?.score_a === 3 && r.decided.score_b === 0 && r.games.length === 3, 'BO5 3-0');
r = seq([B, A, A, B, A]);
ok(r.decided?.winner === A && r.decided.score_a === 3 && r.decided.score_b === 2 && r.games.length === 5, 'BO5 3-2');
ok(r.games.map((g) => g.inviter).join() === [A, B, B, A, B].join(), 'invitan: a, b, ganador 1 (b), a, b');
r = seq([A, B, B, A, B]);
ok(r.decided?.winner === B && r.decided.score_b === 3 && r.games.length === 5, 'BO5 3-2 para b');
r = seq([A, A, B, A]);
ok(r.decided?.score_a === 3 && r.decided.score_b === 1, 'BO5 3-1');
const early = (w: string[]) => run(5, 12, [], w.map((x, i) => ({ at: at(2 + i * 8), winner: x })));
ok(!early([A, B]).decided && !early([A, A]).decided, 'BO5 sin terminar no tiene ganador');
ok(run(5, 200, [], []).decided !== null, 'si nadie se presenta nunca, las ausencias terminan decidiendo la serie');

// 7) Una batalla detectada tarde queda marcada para revisión, y manda sobre el plazo
r = run(3, 20, [], [{ at: at(7), winner: B }]);
ok(r.games[0].winner === B && r.games[0].review && r.games[0].source === 'api', 'batalla fuera de plazo: se acepta y se marca revisar');
ok(!run(3, 20, [], [{ at: at(3), winner: A }]).games[0].review, 'a tiempo: sin revisión');
// una batalla anterior a la disponibilidad de la partida no cuenta
ok(advance({ bestOf: 3, a: A, b: B, games: [], firstReadyAt: at(10), now: at(10), battles: [{ at: at(2), winner: A }] }).games[0].winner === null, 'batalla previa ignorada');
// jugadores ajenos no cuentan
ok(run(3, 3, [], [{ at: at(2), winner: 'otro' }]).games[0].winner === null, 'ganador ajeno ignorado');

// 8) Calendario
const t0 = Date.parse('2026-12-01T20:00:00Z');
for (const size of [8, 16] as const) {
  const defs = buildBracket(size);
  const s = buildSchedule(defs, t0);
  for (const d of defs) {
    ok(s[d.id].end - s[d.id].start === durationMs(d.bestOf), 'BO3 30 min, BO5 50 min');
    const fs = feeders(d);
    ok(fs.every((f) => s[d.id].start >= s[f].end), `${d.id} empieza después de lo que lo alimenta`);
    ok(fs.length === 0 ? s[d.id].start === t0 : fs.some((f) => s[f].end === s[d.id].start), `${d.id} empieza apenas se libera`);
  }
  ok(defs.filter((d) => d.round === 1 && d.bracket === 'W').every((d) => s[d.id].start === t0), 'la primera ronda se juega toda a la vez');
  ok(s.GF2.conditional && !s.GF1.conditional && s.GF2.start === s.GF1.end, 'el Reset es condicional y va después de la Gran Final');
  ok(Math.max(...defs.map((d) => s[d.id].end)) > t0, 'el calendario avanza');
}
const s8 = buildSchedule(buildBracket(8), t0);
ok(s8['W1.1'].start === t0 && s8['L1.1'].start === t0 + 30 * 60_000 && s8['W2.1'].start === t0 + 30 * 60_000, 'L1 y W2 arrancan juntos (en paralelo)');
ok(s8['L2.1'].start === s8['W2.1'].end, 'L2 espera la semifinal del bracket principal (BO5)');
console.log(`OK: ${checks} comprobaciones`);
