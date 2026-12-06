# Torneo Clash Royale en vivo

Doble eliminación para 8 o 16 jugadores (bracket principal, de perdedores, repechaje, Gran Final con Reset), series BO3/BO5,
resultados en tiempo real, roles, registro de cambios e historial de torneos.

**Stack gratis:** React + TypeScript + Vite (GitHub Pages) · Supabase (base de datos, login, tiempo real, funciones).

## Estructura
- `src/` sitio web (`layout.ts` dibuja el bracket para 8 o 16 jugadores).
- `supabase/functions/_shared/engine.ts` reglas del torneo (probadas): `node --experimental-strip-types supabase/functions/_shared/engine.test.ts`
- `tests/layout.test.ts` comprueba que no haya cajas superpuestas ni flechas cruzando cajas.
- `supabase/migrations/0002_v2.sql` tablas, permisos (RLS), roles y auditoría.
- `supabase/functions/` funciones del servidor (`result`, `sync`, `player`) y `supabase/dashboard/` las mismas en un solo archivo para pegar en el panel de Supabase.

## Puesta en marcha
1. Subir `src` y `supabase` al repositorio (GitHub compila y publica solo).
2. Supabase → SQL Editor → ejecutar en orden `supabase/migrations/0002_v2.sql`, `0003_series_calendar.sql`, `0004_profiles.sql`, `0005_visual.sql` y `0006_evidence.sql`.
3. Supabase → Edge Functions → crear una función por cada archivo de `supabase/dashboard/` (`result`, `game`, `schedule`, `sync`, `player`), pegando su contenido, con la verificación de JWT desactivada.
4. Secretos de las funciones: `CR_API_KEY` (clave de Clash Royale con la IP 45.79.218.79) y `CRON_SECRET`; después ejecutar `supabase/cron.sql` para que `sync` corra cada minuto.

## Pruebas
- `node --experimental-strip-types supabase/functions/_shared/engine.test.ts` reglas del torneo (doble eliminación, Reset, byes).
- `.../series.test.ts` series, plazos y calendario. `tests/layout.test.ts` dibujo del bracket. `tests/stats.test.ts` estadísticas y zonas horarias.
- `tests/integration.test.ts` torneos completos simulados de punta a punta.
- `supabase/tests/permisos.sql` prueba de permisos para correr en el SQL Editor de Supabase.

## Secciones del sitio
Torneo actual (bracket con zoom y cuenta regresiva) · Reglas (con bracket de ejemplo y comparación con la CRL 2026) · Historial (torneos finalizados y estadísticas acumuladas) · Perfil (país, zona horaria, Player Tag) · Panel (personal).

## Aspecto
El bracket sigue el diseño de la primera página del PDF. Al tocar un enfrentamiento la cámara se acerca a su rama y se abre una vista de dos mitades enfrentadas con los datos de cada jugador (país, clan y logo cargados por la organización; trofeos, liga, últimas 5 batallas, insignias y mazo desde la API oficial). El fondo es fijo y animado; todo respeta la preferencia de "reducir movimiento" del sistema. Para el escudo del torneo de fondo, guardá la imagen como `public/logo.png`.

## Cómo se juega una serie
Cada enfrentamiento es un BO3 o BO5 de batallas amistosas 1v1. Partida 1: invita el de arriba; 2: el de abajo; 3: el ganador de la 1; 4: el rival del que invitó en la 3; 5: otra vez el ganador de la 1.
Plazos: 5 min para enviar la invitación y 5 min para aceptarla; quien no cumple pierde esa partida (no la serie). `sync` detecta las batallas de la API; si una aparece fuera de plazo queda marcada para revisión.
La API no informa cuándo se envía ni se acepta una invitación: esos horarios los registra el personal desde la ventana del enfrentamiento.

## Roles
Dueño: todo y los roles. Administrador: resultados, participantes, torneos. Organizador: crea torneos y carga participantes.
Moderador: solo lectura del personal y del registro de cambios. Los permisos se aplican en la base de datos y en las funciones, no solo en la pantalla.
