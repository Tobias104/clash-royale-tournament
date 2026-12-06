import { isReal } from '../_shared/engine.ts';
import { advance } from '../_shared/series.ts';
import type { BattleEv } from '../_shared/series.ts';
import { admin, cors, finalize, firstReadyAt, json, load, pruneGames, rowToGame, saveSeries, staffOf } from '../_shared/server.ts';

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
