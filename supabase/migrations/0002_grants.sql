-- Los proyectos nuevos de Supabase no otorgan permisos automáticos sobre tablas nuevas.
-- Solo los usuarios con sesión (rol authenticated) acceden; RLS limita cada fila a su dueño.
-- El rol anon (sin sesión) queda sin acceso a propósito.

grant select, insert, update, delete on public.favorite_stops to authenticated;
grant select, insert, update, delete on public.favorite_lines to authenticated;

revoke all on public.favorite_stops from anon;
revoke all on public.favorite_lines from anon;
