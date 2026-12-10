// Calendario automático: cada partido empieza cuando termina, en el peor caso, todo lo que lo alimenta.
// Los partidos que pueden jugarse a la vez empiezan a la misma hora.
import { feeders } from './engine.ts';
import type { MatchDef } from './engine.ts';

export const GAME_MINUTES = 10; // 5 min para invitar + 5 min para aceptar, por partida
// Estimación (en minutos) de lo que dura una serie. Por defecto: BO3 30 min y BO5 50 min; la organización puede cambiarlas.
export interface Estimates { bo3: number; bo5: number }
export const DEFAULT_EST: Estimates = { bo3: 30, bo5: 50 };
export const durationMs = (bestOf: number, est: Estimates = DEFAULT_EST): number => (bestOf === 5 ? est.bo5 : est.bo3) * 60_000;

export interface Planned { start: number; end: number; conditional: boolean }

export function buildSchedule(defs: MatchDef[], startMs: number, est: Estimates = DEFAULT_EST): Record<string, Planned> {
  const out: Record<string, Planned> = {};
  for (const d of defs) {
    const fs = feeders(d);
    const start = fs.length ? Math.max(...fs.map((f) => out[f].end)) : startMs;
    out[d.id] = { start, end: start + durationMs(d.bestOf, est), conditional: d.id === 'GF2' }; // el Reset solo se juega si hace falta
  }
  return out;
}

export interface Tanda { start: number; ids: string[]; conditional: boolean }

/** Agrupa en "tandas" los partidos que empiezan a la misma hora. */
export function groupTandas(rows: { id: string; start: number; conditional?: boolean }[]): Tanda[] {
  const by = new Map<number, { id: string; conditional: boolean }[]>();
  for (const r of rows) by.set(r.start, [...(by.get(r.start) ?? []), { id: r.id, conditional: !!r.conditional }]);
  return [...by.entries()].sort((x, y) => x[0] - y[0]).map(([start, list]) => ({ start, ids: list.map((x) => x.id), conditional: list.every((x) => x.conditional) }));
}
