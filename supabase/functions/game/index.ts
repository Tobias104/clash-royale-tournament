import { isReal } from '../_shared/engine.ts';
import { advance, manualForfeit, recordWinner } from '../_shared/series.ts';
import type { Game } from '../_shared/series.ts';
import { admin, audit, cors, dependentsWithResult, finalize, firstReadyAt, json, load, pruneGames, rowToGame, saveSeries, staffOf } from '../_shared/server.ts';

interface Body { tournament_id?: string; match_id?: string; action?: string; winner_side?: string; loser_side?: string; kind?: string; at?: string; note?: string; confirm_cascade?: boolean }

// Todo es manual: nada se decide solo. Solo administradores y colaboradores cargan el resultado de cada partida.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const sb = admin();
    const who = await staffOf(sb, req);
    const b = (await req.json()) as Body;
    if (!who || !['owner', 'admin'].includes(who.role)) return json({ error: 'Solo los administradores y colaboradores pueden cargar partidas.' });
    if (!['winner', 'forfeit', 'undo'].includes(b.action ?? '')) return json({ error: 'Acción desconocida.' });
    if (typeof b.tournament_id !== 'string' || typeof b.match_id !== 'string') return json({ error: 'Faltan datos.' });

    const ctx = await load(sb, b.tournament_id);
    if (!ctx) return json({ error: 'Torneo inexistente.' });
    if (ctx.t.status !== 'live') return json({ error: 'El torneo no está en curso.' });
    const m = ctx.state[b.match_id];
    if (!m || m.skipped || m.auto || !isReal(m.a) || !isReal(m.b)) return json({ error: 'Ese enfrentamiento todavía no tiene definidos a sus dos rivales.' });
    const a = m.a;
    const c = m.b;
    let games: Game[] = ctx.games.filter((g) => g.match_id === b.match_id).map(rowToGame).sort((x, y) => x.game_no - y.game_no);

    const tidy = async () => { // borra lo que ya no corresponde al bracket actual
      let after = (await load(sb, ctx.t.id))!;
      for (const r of after.rows.filter((x) => !after.state[x.match_id]?.result)) {
        await sb.from('match_results').delete().eq('tournament_id', ctx.t.id).eq('match_id', r.match_id);
        await audit(sb, who.email, 'PRUNE_RESULT', 'match_results', `${ctx.t.id}:${r.match_id}`, r, null);
      }
      after = (await load(sb, ctx.t.id))!;
      await pruneGames(sb, after, who.email);
      return after;
    };

    if (b.action === 'undo') {
      const last = games[games.length - 1];
      if (!last) return json({ error: 'Este enfrentamiento todavía no tiene partidas para deshacer.' });
      if (m.result) {
        const dep = dependentsWithResult(ctx, b.match_id);
        if (dep.length && !b.confirm_cascade) return json({ needs_confirm: true, message: `Deshacer esta partida reabre la serie y borra ${dep.length} resultado(s) posteriores.` });
      }
      await sb.from('games').delete().eq('tournament_id', ctx.t.id).eq('match_id', b.match_id).eq('game_no', last.game_no);
      await audit(sb, who.email, 'UNDO_GAME', 'games', `${ctx.t.id}:${b.match_id}:${last.game_no}`, last, null);
      if (m.result) {
        await sb.from('match_results').delete().eq('tournament_id', ctx.t.id).eq('match_id', b.match_id);
        await audit(sb, who.email, 'CLEAR_RESULT', 'match_results', `${ctx.t.id}:${b.match_id}`, ctx.results[b.match_id], { reason: 'partida deshecha' });
      }
      await tidy();
      return json({ ok: true });
    }

    if (m.result) return json({ error: 'La serie ya terminó. Si hay un error, deshacé la última partida.' });
    const nowMs = Date.now();
    const atMs = b.at ? Date.parse(b.at) : nowMs;
    if (Number.isNaN(atMs) || atMs > nowMs + 60_000) return json({ error: 'La hora no puede estar en el futuro.' });
    const at = new Date(atMs).toISOString();
    const first = firstReadyAt(ctx, m.def);
    const last = games[games.length - 1];
    if (!last || last.winner) { // se abre la partida siguiente (sin ninguna derrota automática)
      games = advance({ bestOf: m.def.bestOf, a, b: c, games, firstReadyAt: first, now: last ? (last.decided_at as string) : first, autoForfeit: false }).games;
    }
    const open = games[games.length - 1];
    if (!open || open.winner) return json({ error: 'La serie ya está decidida.' });

    let updated: Game;
    if (b.action === 'winner') {
      if (b.winner_side !== 'a' && b.winner_side !== 'b') return json({ error: 'Indicá quién ganó.' });
      updated = recordWinner(open, b.winner_side === 'a' ? a : c, at, (b.note ?? '').trim() || null);
    } else {
      if (b.loser_side !== 'a' && b.loser_side !== 'b') return json({ error: 'Indicá quién no se presentó.' });
      const r = manualForfeit(open, a, c, b.loser_side === 'a' ? a : c, b.kind === 'accept' ? 'accept' : 'invite', at);
      if (r.error) return json({ error: r.error });
      updated = { ...r.game, note: (b.note ?? '').trim() || null };
    }
    games[games.length - 1] = updated;
    const out = advance({ bestOf: m.def.bestOf, a, b: c, games, firstReadyAt: first, now: new Date().toISOString(), autoForfeit: false });
    await saveSeries(sb, ctx, b.match_id, out, who.email);
    const after = await tidy();
    await finalize(sb, after);
    return json({ ok: true, decided: !!out.decided });
  } catch (e) {
    return json({ error: (e as Error).message });
  }
});
