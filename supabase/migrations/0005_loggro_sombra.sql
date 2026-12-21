-- ============================================================
-- Loggro / Ayenda PMS — MODO SOMBRA (solo lectura)
--
-- Tablas APARTE: no tocan `reservations` ni el calendario.
-- Si algo sale mal, se pueden borrar sin afectar nada:
--   drop table if exists public.loggro_reservas, public.loggro_sesion;
-- ============================================================

-- Sesión con Loggro (token de 1 hora que da el código OTP).
-- RLS activo y SIN políticas: nadie desde la página puede leer el token,
-- solo la función de Netlify con la clave de servicio.
create table if not exists public.loggro_sesion (
  id            int primary key default 1 check (id = 1),
  token         text,
  token_at      timestamptz,
  last_ok_at    timestamptz,
  last_sync_at  timestamptz,
  last_error    text,
  updated_at    timestamptz not null default now()
);
alter table public.loggro_sesion enable row level security;
insert into public.loggro_sesion (id) values (1) on conflict (id) do nothing;

-- Copia de las reservas tal como las tiene Loggro, para compararlas con el calendario.
create table if not exists public.loggro_reservas (
  id          bigint primary key,          -- id de la reserva en Loggro/Ayenda
  status      text,
  stage       text,                        -- confirm_registered | checkin_registered | checkout_registered
  total       numeric,
  start_at    date,
  end_at      date,
  adults      int,
  children    int,
  creada_en   timestamptz,
  raw         jsonb,
  synced_at   timestamptz not null default now()
);
create index if not exists loggro_reservas_fechas_idx on public.loggro_reservas (start_at, end_at);
alter table public.loggro_reservas enable row level security;

drop policy if exists "loggro_reservas lectura admin" on public.loggro_reservas;
create policy "loggro_reservas lectura admin" on public.loggro_reservas
  for select to authenticated using (true);
