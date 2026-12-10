// Ejecutar: node --experimental-strip-types tests/stats.test.ts
import assert from 'node:assert/strict';
import { aggregate, stateOf, tournamentStats } from '../src/stats.ts';
import type { TItem } from '../src/stats.ts';
import { COUNTRIES, browserZone, countryFromZone, flagOf, flagUrl, fmtDate } from '../src/countries.ts';
import { BYE, isReal, winsNeeded } from '../supabase/functions/_shared/engine.ts';
import type { Result } from '../supabase/functions/_shared/engine.ts';

let checks = 0;
const ok = (c: unknown, m: string) => { checks++; assert.ok(c, m); };

function simulate(id: string, size: 8 | 16, tags: string[], seed: number): TItem {
  let s = seed;
  const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const slots = Array.from({ length: size }, (_, i) => i).sort(() => rnd() - 0.5).slice(0, tags.length);
  const participants = tags.map((tag, i) => ({ id: `${id}-p${i}`, slot: slots[i], display_name: `N${tag}`, player_tag: tag }));
  const item: TItem = { t: { id, size, status: 'finished', bo_overrides: {} }, participants, results: [] };
  for (let n = 0; n < 200; n++) {
    const { defs, state } = stateOf(item);
    const next = defs.map((d) => state[d.id]).find((m) => !m.result && !m.auto && !m.skipped && isReal(m.a) && isReal(m.b));
    if (!next) break;
    const aWins = rnd() < 0.5;
    const need = winsNeeded(next.def.bestOf);
    const low = rnd() < 0.5 ? 0 : need - 1;
    item.results.push({ match_id: next.def.id, winner: (aWins ? next.a : next.b) as string, score_a: aWins ? need : low, score_b: aWins ? low : need } as Result);
  }
  return item;
}

const tagsA = ['#AAA1', '#BBB2', '#CCC3', '#DDD4', '#EEE5', '#FFF6', '#GGG7']; // 7 jugadores: hay un pase libre
const tagsB = Array.from({ length: 12 }, (_, i) => `#T${i + 1}X`);
tagsB[0] = '#AAA1'; tagsB[1] = '#BBB2'; // dos jugadores repiten en el segundo torneo
const items = [simulate('t1', 8, tagsA, 7), simulate('t2', 16, tagsB, 99), simulate('t3', 8, tagsA.slice(0, 5), 5)];

for (const it of items) {
  const s = tournamentStats(it);
  ok(s.champion !== null && s.runnerUp !== null, 'cada torneo tiene campeón y subcampeón');
  const played = stateOf(it).state;
  const real = Object.values(played).filter((m) => m.result && !m.auto).length;
  ok(Object.values(s.rows).reduce((a, r) => a + r.wins, 0) === real, 'las victorias suman exactamente las series jugadas');
  ok(Object.values(s.rows).reduce((a, r) => a + r.losses, 0) === real, 'las derrotas también');
  ok(!(BYE in s.rows), 'el BYE no tiene estadísticas');
}
const all = aggregate(items);
ok(all.reduce((a, p) => a + p.titles, 0) === 3 && all.reduce((a, p) => a + p.runnerUps, 0) === 3, 'un campeón y un subcampeón por torneo');
const a1 = all.find((p) => p.tag === '#AAA1')!;
ok(a1.participations === 3, 'un jugador que juega tres torneos suma tres participaciones');
ok(all.reduce((a, p) => a + p.participations, 0) === 7 + 12 + 5, 'participaciones totales');
ok(all.reduce((a, p) => a + p.wins, 0) === all.reduce((a, p) => a + p.losses, 0), 'victorias = derrotas en total');
ok(aggregate([{ ...items[0], t: { ...items[0].t, status: 'live' } }]).length === 0, 'los torneos sin terminar no cuentan');
// un campeón nunca tiene más de una derrota
for (const it of items) { const s = tournamentStats(it); ok((s.rows[s.champion as string]?.losses ?? 0) <= 1, 'el campeón tiene a lo sumo 1 derrota'); }

// Países y zonas horarias
const codes = new Set(COUNTRIES.map((c) => c.code));
ok(codes.size === COUNTRIES.length, 'códigos de país únicos');
for (const c of COUNTRIES) {
  ok(c.zones.length >= 1 && flagOf(c.code).length > 0, `${c.name}: zonas y bandera`);
  for (const z of c.zones) { new Intl.DateTimeFormat('es', { timeZone: z }).format(new Date()); checks++; }
}
ok(COUNTRIES.find((c) => c.code === 'MX')!.zones.length > 1, 'México tiene varias zonas horarias');
ok(COUNTRIES.find((c) => c.code === 'ES')!.zones.includes('Atlantic/Canary'), 'España incluye Canarias');
ok(['AR', 'MX', 'ES', 'CO', 'PE', 'CL', 'UY', 'VE'].every((c) => codes.has(c)), 'países clave presentes');
// La hora se guarda en UTC y se muestra distinta por zona sin alterar el instante
const iso = '2026-12-01T20:00:00Z';
const ar = fmtDate(iso, 'America/Argentina/Buenos_Aires'), es = fmtDate(iso, 'Europe/Madrid'), mx = fmtDate(iso, 'America/Mexico_City');
ok(ar.includes('17:00') && es.includes('21:00') && mx.includes('14:00'), `conversión de zonas: ${ar} | ${es} | ${mx}`);
ok(fmtDate(null, 'UTC') === '—' && fmtDate(iso, 'Zona/Inexistente').endsWith('Z'), 'valores vacíos o zona inválida no rompen');
ok(browserZone().length > 0, 'zona del navegador');
// País sugerido según la zona horaria y banderas como imagen
ok(countryFromZone('America/Argentina/Buenos_Aires') === 'AR' && countryFromZone('America/Buenos_Aires') === 'AR' && countryFromZone('America/Argentina/Cordoba') === 'AR', 'Argentina');
ok(countryFromZone('America/Mexico_City') === 'MX' && countryFromZone('America/Tijuana') === 'MX' && countryFromZone('Europe/Madrid') === 'ES' && countryFromZone('Atlantic/Canary') === 'ES', 'México y España con varias zonas');
ok(countryFromZone('Asia/Tokyo') === null, 'zona de otro país: sin sugerencia');
for (const c of COUNTRIES) ok(flagUrl(c.code) === `https://flagcdn.com/w40/${c.code.toLowerCase()}.png`, `bandera de ${c.name}`);
// Las 20:00 UTC caen al día siguiente en zonas adelantadas: la fecha también se convierte
ok(fmtDate('2026-12-01T23:30:00Z', 'Europe/Madrid').includes('2/12') || fmtDate('2026-12-01T23:30:00Z', 'Europe/Madrid').includes('02'), 'el día también se convierte (en España ya es 2 de diciembre)');
console.log(`OK: ${checks} comprobaciones`);
