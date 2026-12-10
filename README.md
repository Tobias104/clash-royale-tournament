# Torneo Clash Royale en vivo

Doble eliminación para 8 o 16 jugadores (bracket principal, de perdedores, repechaje, Gran Final con Reset), series BO3/BO5,
resultados cargados **a mano** por los administradores y colaboradores, roles, registro de cambios e historial de torneos.

**Stack gratis:** React + TypeScript + Vite (GitHub Pages) · Supabase (base de datos, login, tiempo real, funciones, almacenamiento de logos).

## Estructura
- `src/` sitio web (`layout.ts` dibuja el bracket para 8 o 16 jugadores; `ui.tsx` banderas, botones con estado, avisos).
- `supabase/functions/_shared/` reglas del torneo, series y calendario (probadas).
- `supabase/migrations/` scripts de la base de datos (0002 a 0007). `supabase/dashboard/` las funciones en un solo archivo para pegar en Supabase.
- `supabase/unschedule.sql` detiene la revisión automática (ya no existe). `supabase/limpiar_pruebas.sql` borra los torneos de prueba.
- `tests/` y los `*.test.ts` de `_shared`: pruebas automáticas. `supabase/tests/permisos.sql`: prueba de permisos para el SQL Editor.

## Cómo funciona ahora
- **Todo es manual.** Nada se decide solo: ni resultados, ni derrotas por plazo, ni campeón. Solo el dueño y los administradores/colaboradores cargan cada partida desde el cajón "Partidas de la serie" de cada enfrentamiento (los demás no lo ven).
- La API de Clash Royale (con tu clave `CR_API_KEY`) solo se usa para **mostrar** datos de cada jugador y del clan: trofeos, liga, últimas batallas, último mazo, insignias.
- Los horarios se guardan en UTC y cada persona los ve en su zona horaria.

## Secciones del sitio
Torneo actual · Reglas (bracket de ejemplo y comparación con la CRL 2026) · Historial · Perfil (país, zona horaria, Player Tag) · Panel (personal).
Para el escudo del torneo de fondo, guardá la imagen como `public/logo.png`.

## Pruebas
`node --experimental-strip-types supabase/functions/_shared/engine.test.ts` (y `series.test.ts`), `tests/layout.test.ts`, `tests/stats.test.ts`, `tests/integration.test.ts`.
