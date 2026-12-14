-- Favoritos por usuario. Cada fila guarda una copia de los datos que la app necesita
-- para mostrar el favorito sin volver a consultar la API (nombre, código, coordenadas, color).

create table if not exists public.favorite_stops (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  stop_id    text        not null,
  code       text        not null,
  name       text        not null,
  lat        double precision not null,
  lon        double precision not null,
  alias      text,                                  -- nombre propio opcional ("Casa", "Trabajo")
  position   integer     not null default 0,        -- orden elegido por el usuario
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, stop_id),
  constraint favorite_stops_alias_len check (alias is null or char_length(alias) <= 40)
);

create table if not exists public.favorite_lines (
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  route_id    text        not null,
  short_name  text        not null,
  long_name   text,
  color       text,
  position    integer     not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, route_id),
  constraint favorite_lines_color_hex check (color is null or color ~ '^[0-9A-Fa-f]{6}$')
);

-- Mantener updated_at al día.
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists favorite_stops_touch on public.favorite_stops;
create trigger favorite_stops_touch before update on public.favorite_stops
  for each row execute function public.touch_updated_at();

drop trigger if exists favorite_lines_touch on public.favorite_lines;
create trigger favorite_lines_touch before update on public.favorite_lines
  for each row execute function public.touch_updated_at();

-- Row Level Security: cada usuario solo ve y modifica lo suyo.
alter table public.favorite_stops enable row level security;
alter table public.favorite_lines enable row level security;

drop policy if exists "own stops" on public.favorite_stops;
create policy "own stops" on public.favorite_stops
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own lines" on public.favorite_lines;
create policy "own lines" on public.favorite_lines
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Límite defensivo para que un cliente no pueda llenar la tabla.
create or replace function public.limit_favorites() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  key_col text := tg_argv[0];
  key_val text := to_jsonb(new) ->> tg_argv[0];
begin
  -- Un upsert de un favorito que ya existe no cuenta como alta nueva.
  execute format('select count(*) from public.%I where user_id = $1 and %I <> $2', tg_table_name, key_col)
    into n using new.user_id, key_val;
  if n >= 200 then
    raise exception 'Límite de favoritos alcanzado (200)';
  end if;
  return new;
end $$;

drop trigger if exists favorite_stops_limit on public.favorite_stops;
create trigger favorite_stops_limit before insert on public.favorite_stops
  for each row execute function public.limit_favorites('stop_id');

drop trigger if exists favorite_lines_limit on public.favorite_lines;
create trigger favorite_lines_limit before insert on public.favorite_lines
  for each row execute function public.limit_favorites('route_id');
