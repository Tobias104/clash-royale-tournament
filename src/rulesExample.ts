// Torneo de ejemplo para la pestaña Reglas: 8 jugadores con las primeras rondas jugadas.
import { buildBracket, resolve } from './lib';
import type { Result, Slot } from './lib';

export const EXAMPLE_NAMES = new Map<string, string>(Array.from({ length: 8 }, (_, i) => [`e${i + 1}`, `Jugador ${i + 1}`] as [string, string]));
export const EXAMPLE_SLOTS: Slot[] = Array.from({ length: 8 }, (_, i) => `e${i + 1}`);
const R = (match_id: string, winner: string, score_a: number, score_b: number): Result => ({ match_id, winner, score_a, score_b });
export const EXAMPLE_RESULTS: Record<string, Result> = Object.fromEntries([
  R('W1.1', 'e1', 2, 0), R('W1.2', 'e4', 1, 2), R('W1.3', 'e5', 2, 0), R('W1.4', 'e8', 0, 2), // cuartos
  R('W2.1', 'e1', 3, 1), R('W2.2', 'e8', 2, 3), // semifinales
  R('L1.1', 'e2', 2, 0), R('L1.2', 'e6', 1, 2), // primera ronda de perdedores
].map((r) => [r.match_id, r]));
export const EXAMPLE_STATE = resolve(buildBracket(8), EXAMPLE_SLOTS, EXAMPLE_RESULTS);
