// Calendario automático: cada partido empieza cuando termina, en el peor caso, todo lo que lo alimenta.
// Los partidos que pueden jugarse a la vez empiezan a la misma hora.
import { feeders } from './engine.ts';
import type { MatchDef } from './engine.ts';

export const GAME_MINUTES = 10; // 5 min para invitar + 5 min para aceptar, por partida
export const durationMs = (bestOf: number): number => bestOf * GAME_MINUTES * 60_000; // BO3: 30 min, BO5: 50 min

export interface Planned { start: number; end: number; conditional: boolean }

export function buildSchedule(defs: MatchDef[], startMs: number): Record<string, Planned> {
  const out: Record<string, Planned> = {};
  for (const d of defs) {
    const fs = feeders(d);
    const start = fs.length ? Math.max(...fs.map((f) => out[f].end)) : startMs;
    out[d.id] = { start, end: start + durationMs(d.bestOf), conditional: d.id === 'GF2' }; // el Reset solo se juega si hace falta
  }
  return out;
}
