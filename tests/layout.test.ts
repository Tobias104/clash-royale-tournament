// Ejecutar: node --experimental-strip-types tests/layout.test.ts   (genera tests/layout-8.json y layout-16.json)
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { buildLayout, focusBox, PW, refKey } from '../src/layout.ts';
import type { Size } from '../supabase/functions/_shared/engine.ts';

let checks = 0;
const ok = (c: unknown, m: string) => { checks++; assert.ok(c, m); };

for (const size of [8, 16] as Size[]) {
  const L = buildLayout(size);
  writeFileSync(`tests/layout-${size}.json`, JSON.stringify(L));
  const keys = new Set(L.pills.map((p) => p.key));
  ok(keys.size === L.pills.length, 'claves únicas');
  // 1) Toda referencia de cada partido tiene pastilla, y hay una pastilla por jugador
  for (const d of L.defs) if (d.id !== 'GF2') for (const s of [d.a, d.b]) ok(keys.has(refKey(s)), `${size}: falta la pastilla de ${refKey(s)} (${d.id})`);
  ok(L.pills.filter((p) => p.seed !== undefined).length === size, 'una pastilla por lugar');
  // 2) Todo dentro del lienzo y sin superposiciones
  for (const p of L.pills) ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= L.w && p.y + p.h <= L.h, `${p.key} dentro del lienzo`);
  for (let i = 0; i < L.pills.length; i++) for (let j = i + 1; j < L.pills.length; j++) {
    const a = L.pills[i], b = L.pills[j];
    const sep = a.x + a.w + 4 <= b.x || b.x + b.w + 4 <= a.x || a.y + a.h + 4 <= b.y || b.y + b.h + 4 <= a.y;
    ok(sep, `${size}: se superponen ${a.key} y ${b.key}`);
  }
  // 3) Las conexiones: nacen en el borde de su pastilla, las flechas terminan en el borde de otra, y ningún tramo atraviesa una pastilla
  const byKey = new Map(L.pills.map((p) => [p.key, p]));
  const onEdge = (p: { x: number; y: number; w: number; h: number }, x: number, y: number) => {
    const xs = [p.x, p.x + p.w, p.x + p.w / 2], ys = [p.y, p.y + p.h, p.y + p.h / 2];
    return xs.some((v) => Math.abs(v - x) < 0.6) && ys.some((v) => Math.abs(v - y) < 0.6);
  };
  for (const e of L.edges) {
    const pts: [number, number][] = [];
    let cx = 0, cy = 0;
    for (const m of e.d.matchAll(/([MHV])(-?[\d.]+)(?: (-?[\d.]+))?/g)) {
      if (m[1] === 'M') { cx = Number(m[2]); cy = Number(m[3]); }
      else if (m[1] === 'H') cx = Number(m[2]);
      else cy = Number(m[2]);
      pts.push([cx, cy]);
    }
    ok(onEdge(byKey.get(e.from)!, pts[0][0], pts[0][1]), `${size}: la conexión ${e.match} no sale del borde de ${e.from}`);
    if (e.arrow) {
      const [x, y] = pts[pts.length - 1];
      ok(L.pills.some((p) => onEdge(p, x, y)), `${size}: la flecha de ${e.match} no termina en una pastilla (${x},${y})`);
    }
    for (let i = 1; i < pts.length; i++) {
      const [x1, y1] = pts[i - 1], [x2, y2] = pts[i];
      for (const p of L.pills) {
        const l = p.x + 1.5, r = p.x + p.w - 1.5, t = p.y + 1.5, b = p.y + p.h - 1.5;
        const hit = Math.max(Math.min(x1, x2), l) < Math.min(Math.max(x1, x2), r) + 1e-9 && Math.max(Math.min(y1, y2), t) < Math.min(Math.max(y1, y2), b) + 1e-9
          && (x1 === x2 ? x1 > l && x1 < r && Math.max(Math.min(y1, y2), t) < Math.min(Math.max(y1, y2), b) : y1 > t && y1 < b && Math.max(Math.min(x1, x2), l) < Math.min(Math.max(x1, x2), r));
        ok(!hit, `${size}: un tramo de ${e.match} atraviesa ${p.key}`);
      }
    }
  }
  // 4) Todas las flechas llegan a sus destinos: cada pastilla que no es de entrada recibe una
  const arrows = L.edges.filter((e) => e.arrow && !e.drop).length;
  ok(arrows === L.defs.filter((d) => d.id !== 'GF2').length, `${size}: una flecha por partido (${arrows})`);
  console.log(`${size} jugadores: lienzo ${L.w}x${L.h}, ${L.pills.length} pastillas, ${L.edges.length} conexiones`);
}
// Enfoque de cada enfrentamiento: la caja incluye a sus jugadores y queda dentro del lienzo
for (const size of [8, 16] as Size[]) {
  const L = buildLayout(size);
  for (const d of L.defs) {
    const b = focusBox(L, d.id);
    ok(b !== null && b.keys.length >= 2, `${size}: enfoque de ${d.id}`);
    for (const k of b!.keys) { const p = L.pills.find((q) => q.key === k)!; ok(p.x >= b!.x && p.y >= b!.y && p.x + p.w <= b!.x + b!.w + 0.01 && p.y + p.h <= b!.y + b!.h + 0.01, `${size}: ${d.id} abarca ${k}`); }
    ok(b!.x >= 0 && b!.y >= 0 && b!.x + b!.w <= L.w && b!.y + b!.h <= L.h, `${size}: enfoque de ${d.id} dentro del lienzo`);
  }
  ok(focusBox(L, 'GF2')!.keys.includes('champ'), `${size}: el Reset enfoca la Gran Final`);
}
// Con 8 jugadores el lienzo es el del PDF (1456 x 819)
const l8 = buildLayout(8);
ok(l8.w === 1456 && l8.h === 819, `medidas del PDF (${l8.w}x${l8.h})`);
ok(PW === 109, 'ancho de pastilla del PDF');
console.log(`OK: ${checks} comprobaciones`);
