import { feeders } from '../_shared/engine.ts';
import { buildSchedule, durationMs } from '../_shared/schedule.ts';
import type { Estimates } from '../_shared/schedule.ts';
import { admin, audit, cors, json, load, staffOf } from '../_shared/server.ts';

interface Body { tournament_id?: string; action?: string; planned_start?: string; est_bo3_min?: number; est_bo5_min?: number; confirm?: boolean; match_id?: string; scheduled_at?: string; reason?: string }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const sb = admin();
    const who = await staffOf(sb, req);
    const b = (await req.json()) as Body;
    if (!who || !['owner', 'admin', 'organizer'].includes(who.role)) return json({ error: 'No tenés permiso para manejar el calendario.' });
    if (typeof b.tournament_id !== 'string') return json({ error: 'Faltan datos.' });
    const ctx = await load(sb, b.tournament_id);
    if (!ctx) return json({ error: 'Torneo inexistente.' });
    if (ctx.t.status === 'finished') return json({ error: 'El torneo ya terminó.' });
    const published = !!ctx.t.schedule_published_at;
    const key = (id: string) => `${ctx.t.id}:${id}`;
    const est: Estimates = { bo3: ctx.t.est_bo3_min ?? 30, bo5: ctx.t.est_bo5_min ?? 50 };

    if (b.action === 'generate') {
      const startIso = b.planned_start ?? ctx.t.planned_start;
      const start = startIso ? Date.parse(startIso) : NaN;
      if (Number.isNaN(start)) return json({ error: 'Elegí primero la fecha y hora de inicio.' });
      if (published && !b.confirm) return json({ needs_confirm: true, message: 'El calendario ya está publicado. Volver a generarlo cambia los horarios de todos los partidos.' });
      if (published && who.role === 'organizer') return json({ error: 'Con el calendario publicado, solo un administrador puede regenerarlo.' });
      const e3 = b.est_bo3_min === undefined ? est.bo3 : Number(b.est_bo3_min);
      const e5 = b.est_bo5_min === undefined ? est.bo5 : Number(b.est_bo5_min);
      if (!Number.isInteger(e3) || e3 < 5 || e3 > 240 || !Number.isInteger(e5) || e5 < 5 || e5 > 400) return json({ error: 'Los tiempos estimados tienen que ser números enteros de minutos (BO3 entre 5 y 240, BO5 entre 5 y 400).' });
      const plan = buildSchedule(ctx.defs, start, { bo3: e3, bo5: e5 });
      const rows = ctx.defs.map((d) => ({ tournament_id: ctx.t.id, match_id: d.id, scheduled_at: new Date(plan[d.id].start).toISOString(), conditional: plan[d.id].conditional }));
      const { error } = await sb.from('match_schedule').upsert(rows);
      if (error) return json({ error: error.message });
      await sb.from('tournaments').update({ planned_start: new Date(start).toISOString(), est_bo3_min: e3, est_bo5_min: e5 }).eq('id', ctx.t.id);
      await audit(sb, who.email, published ? 'REGENERATE_SCHEDULE' : 'GENERATE_SCHEDULE', 'match_schedule', ctx.t.id, ctx.schedule, Object.fromEntries(rows.map((r) => [r.match_id, r.scheduled_at])));
      return json({ ok: true, matches: rows.length });
    }

    if (b.action === 'publish') {
      if (!Object.keys(ctx.schedule).length) return json({ error: 'Primero generá el calendario.' });
      if (published) return json({ error: 'El calendario ya está publicado.' });
      const when = new Date().toISOString();
      const { error } = await sb.from('tournaments').update({ schedule_published_at: when }).eq('id', ctx.t.id);
      if (error) return json({ error: error.message });
      await audit(sb, who.email, 'PUBLISH_SCHEDULE', 'tournaments', ctx.t.id, null, { schedule_published_at: when });
      return json({ ok: true });
    }

    if (b.action === 'reschedule') {
      if (who.role === 'organizer') return json({ error: 'Solo un administrador puede reprogramar.' });
      if (!published) return json({ error: 'El calendario todavía no está publicado: generalo de nuevo.' });
      const def = ctx.defs.find((d) => d.id === b.match_id);
      const reason = (b.reason ?? '').trim();
      const at = b.scheduled_at ? Date.parse(b.scheduled_at) : NaN;
      if (!def || !ctx.schedule[def.id]) return json({ error: 'Partido inexistente.' });
      if (Number.isNaN(at)) return json({ error: 'Hora inválida.' });
      if (reason.length < 5) return json({ error: 'Explicá el motivo de la reprogramación.' });
      if (ctx.results[def.id]) return json({ error: 'Ese partido ya tiene resultado.' });
      // No puede empezar antes de que terminen (en el peor caso) los partidos que lo alimentan.
      for (const f of feeders(def)) {
        const fd = ctx.defs.find((d) => d.id === f);
        if (fd && ctx.schedule[f] && at < Date.parse(ctx.schedule[f]) + durationMs(fd.bestOf, est)) return json({ error: `No puede empezar antes de que termine «${fd.label}».` });
      }
      const row = { tournament_id: ctx.t.id, match_id: def.id, scheduled_at: new Date(at).toISOString(), conditional: def.id === 'GF2' };
      const { error } = await sb.from('match_schedule').upsert(row);
      if (error) return json({ error: error.message });
      await audit(sb, who.email, 'RESCHEDULE', 'match_schedule', key(def.id), { scheduled_at: ctx.schedule[def.id] }, { scheduled_at: row.scheduled_at, reason });
      return json({ ok: true });
    }
    return json({ error: 'Acción desconocida.' });
  } catch (e) {
    return json({ error: (e as Error).message });
  }
});
