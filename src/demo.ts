// Jugadores de ejemplo para el botón "Rellenar" (sirven para probar el torneo sin cargar jugadores reales).
// Los nombres son de figuras conocidas de Clash Royale; los Player Tags son inventados (no son los reales),
// por eso la pestaña de datos de Clash Royale puede mostrar "Jugador no encontrado": es lo esperado en una prueba.
export const DEMO_NAMES = [
  'Mohamed Light', 'Morten', 'Ryley', 'Jack', 'Mugi', 'Surgical Goblin', 'SirTag', 'Nickatnyte',
  'Orange Juice Gaming', 'B-Rad', 'Ash', 'Chief Pat', 'Jugador de prueba 13', 'Jugador de prueba 14', 'Jugador de prueba 15', 'Jugador de prueba 16',
];

export interface DemoRow { name: string; tag: string; clan: string; clanTag: string; country: string; logo: string; logoBg: string }

export const demoRows = (size: number): DemoRow[] =>
  Array.from({ length: size }, (_, i) => ({
    name: DEMO_NAMES[i], tag: `#PRUEBA${String(i + 1).padStart(2, '0')}`, clan: 'Clan de prueba', clanTag: '', country: '', logo: '', logoBg: '',
  }));
