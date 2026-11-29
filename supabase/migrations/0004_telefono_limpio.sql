-- ============================================================
-- BetoTours · Teléfono del cliente: nunca guardar "0" ni basura
-- Ejecutar en: Supabase Dashboard → SQL Editor → New query → Run
--
-- Problema: las reservas de Ayenda llegaban con teléfono "0". El correo de
-- Ayenda trae "Teléfonos: 0, 3001234567" (fijo vacío + celular) y el robot de
-- Gmail se quedaba con el primero ("0"). Además, si llega un segundo correo
-- de la misma reserva, el robot podía reemplazar un teléfono bueno por "0".
--
-- Esta regla corre en la base de datos, venga la reserva de donde venga:
--   • Un teléfono con menos de 7 dígitos (ej. "0") se guarda como vacío.
--   • Al actualizar, si llega un teléfono malo o vacío y ya había uno bueno,
--     se conserva el bueno.
-- ============================================================

create or replace function public.limpiar_telefono_reserva()
returns trigger language plpgsql as $$
begin
  if length(regexp_replace(coalesce(new.guest_phone, ''), '\D', '', 'g')) < 7 then
    if tg_op = 'UPDATE'
       and length(regexp_replace(coalesce(old.guest_phone, ''), '\D', '', 'g')) >= 7 then
      new.guest_phone := old.guest_phone;   -- conservar el teléfono bueno
    else
      new.guest_phone := null;              -- "0" o basura → vacío
    end if;
  end if;
  return new;
end $$;

drop trigger if exists limpiar_telefono on public.reservations;
create trigger limpiar_telefono
  before insert or update on public.reservations
  for each row execute function public.limpiar_telefono_reserva();

-- Limpiar los "0" que ya quedaron guardados
update public.reservations
set guest_phone = null
where guest_phone is not null
  and length(regexp_replace(guest_phone, '\D', '', 'g')) < 7;

-- ✅ Listo.
