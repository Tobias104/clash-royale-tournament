import { isReal } from '../_shared/engine.ts';
import { advance, applyEvent, recordWinner } from '../_shared/series.ts';
import type { Game } from '../_shared/series.ts';
import { admin, cors, finalize, firstReadyAt, json, load, pruneGames, rowToGame, saveSeries, staffOf } from '../_shared/server.ts';

interface Body { tournament_id?: string; match_id?: string; action?: string; at?: string; winner_side?: string; note?: string }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const sb = admin();
    const who = await staffOf(sb, req);
    const b = (await req.json()) as Body;
    if (!who || !['owner', 'admin', 'organizer'].includes(who.role)) return json({ error: 'No tenés permiso para registrar partidas.' });
    if (!['invite', 'accept', 'winner'].includes(b.action ?? '')) return json({ error: 'Acción desconocida.' });
    if (b.action === 'winner' && who.role === 'organizer') return json({ error: 'Solo un administrador puede cargar el ganador de una partida.' });
    if (typeof b.tournament_id !== 'string' || typeof b.match_id !== 'string') return json({ error: 'Faltan datos.' });

    const ctx = await load(sb, b.tournament_id);
    if (!ctx) return json({ error: 'Torneo inexistente.' });
    if (ctx.t.status !== 'live') return json({ error: 'El torneo no está en curso.' });
    const m = ctx.state[b.match_id];
    if (!m || m.result || m.skipped || m.auto || !isReal(m.a) || !isReal(m.b)) return json({ error: 'Ese enfrentamiento no está listo para jugarse o ya terminó.' });
    const a = m.a;
    const c = m.b;

    const nowMs = Date.now();
    const atMs = b.at ? Date.parse(b.at) : nowMs;
    if (Number.isNaN(atMs) || atMs > nowMs + 60_000) return json({ error: 'La hora no puede estar en el futuro.' });
    const at = new Date(atMs).toISOString();

    let games: Game[] = ctx.games.filter((g) => g.match_id === b.match_id).map(rowToGame);
    const first = firstReadyAt(ctx, m.def);
    const last = games[games.length - 1];
    if (!last || last.winner) { // todavía no existe la partida abierta: se crea en el instante en que quedó disponible
      const ready = last ? (last.decided_at as string) : first;
      games = advance({ bestOf: m.def.bestOf, a, b: c, games, firstReadyAt: first, now: ready }).games;
    }
    const open = games[games.length - 1];
    if (!open || open.winner) return json({ error: 'No hay una partida abierta: todavía no corresponde jugarla o la serie ya terminó.' });

    let updated: Game;
    if (b.action === 'winner') {
      if (b.winner_side !== 'a' && b.winner_side !== 'b') return json({ error: 'Indicá quién ganó.' });
      if (atMs < Date.parse(open.ready_at)) return json({ error: 'La hora es anterior al momento en que la partida estaba disponible.' });
      updated = recordWinner(open, b.winner_side === 'a' ? a : c, at, (b.note ?? '').trim() || null);
    } else {
      const r = applyEvent(open, a, c, b.action as 'invite' | 'accept', at);
      if (r.error) return json({ error: r.error });
      updated = r.game;
    }
    games[games.length - 1] = updated;

    const out = advance({ bestOf: m.def.bestOf, a, b: c, games, firstReadyAt: first, now: new Date().toISOString() });
    await saveSeries(sb, ctx, b.match_id, out, who.email);
    const after = await load(sb, ctx.t.id);
    if (after) { await pruneGames(sb, after, who.email); await finalize(sb, after); }
    return json({ ok: true, decided: !!out.decided });
  } catch (e) {
    return json({ error: (e as Error).message });
  }
});
