# Pasos para publicar esta versión (en este orden)

1. **Supabase → SQL Editor:** ejecutar `supabase/migrations/0007_manual.sql` (también detiene la revisión automática si estaba activada).
2. **Opcional, para empezar de cero:** ejecutar `supabase/limpiar_pruebas.sql`. Borra TODOS los torneos (por ejemplo el de prueba que se terminó solo). No toca cuentas ni personal.
3. **Supabase → Edge Functions:** actualizar `result`, `game`, `schedule` y `player` pegando el contenido de cada archivo de `supabase/dashboard/` (entrar a la función, pestaña Code, Ctrl+A, pegar, Deploy updates). La función `sync` ya no se usa: se puede borrar.
4. **GitHub → Add file → Upload files:** subir `index.html`, las carpetas `src`, `supabase` y `tests`, y los archivos `README.md` y `PASOS.md`. Esperar la tilde verde en Actions y abrir la página con Ctrl + F5.
5. **Probar:** Panel → crear torneo → "Rellenar con jugadores de prueba" → Iniciar torneo → tocar un enfrentamiento → abrir "Partidas de la serie" abajo y cargar un ganador.
