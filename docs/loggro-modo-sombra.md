# Loggro / Ayenda PMS — Modo sombra

Integración **de solo lectura** con la API de Loggro Alojamientos (el PMS de Ayenda,
`aos.ayenda.co`). Sirve para **comparar** las reservas de Ayenda con el calendario de la
página, sin cambiar nada.

## Qué hace y qué NO hace

| Hace | No hace |
|---|---|
| Lee las reservas de Loggro y las copia en la tabla aparte `loggro_reservas` | No toca la tabla `reservations` ni el calendario |
| Compara con el calendario y muestra diferencias en **Admin → Loggro (prueba)** | No crea, modifica ni cancela reservas en Ayenda (está bloqueado en el código) |
| Consulta disponibilidad y tarifas (si hay API Key) | No reemplaza al robot de Gmail (Loggro no da nombre del huésped ni habitación) |
| Sincroniza sola cada 10 minutos mientras haya sesión | No hace nada si está apagado |

## Piezas

- `supabase/migrations/0005_loggro_sombra.sql`: tablas `loggro_sesion` (token, sin acceso desde la página) y `loggro_reservas`.
- `netlify/lib/loggro.mts`: núcleo, con el candado de solo lectura.
- `netlify/functions/loggro.mts`: endpoint del panel; solo responde a usuarios con sesión en el admin.
- `netlify/functions/loggro-sync.mts`: sincronización automática cada 10 minutos.
- `components/LoggroSombra.tsx`: pestaña **Loggro (prueba)**.

## Cómo activarlo (paso a paso)

1. **Supabase → SQL Editor**: pegar y correr todo `supabase/migrations/0005_loggro_sombra.sql`.
2. **Netlify → Site configuration → Environment variables**, agregar:

   | Variable | Valor |
   |---|---|
   | `LOGGRO_ENABLED` | `1` |
   | `LOGGRO_PHONE` | celular de Beto con el que entra a Ayenda (sin +57) |
   | `LOGGRO_AREA_CODE` | `57` (opcional; es el valor por defecto) |
   | `LOGGRO_DOCUMENTO` | cédula/NIT con que está registrado el hotel |
   | `LOGGRO_API_KEY` | (cuando soporte la entregue) API Key de integración externa |
   | `LOGGRO_HOTEL_ID` | (cuando se sepa) id del hotel; se puede buscar desde la pestaña |
   | `LOGGRO_BASE` | **no ponerla** para usar el servidor de pruebas. Para producción: `https://aos.ayenda.co` |

   `SUPABASE_SERVICE_KEY` ya existe (la usan los correos).
3. **Deploys → Trigger deploy** para que tome las variables.
4. **Admin → Loggro (prueba)** → **Enviar código** → Beto recibe el código por SMS/WhatsApp →
   escribirlo → **Conectar** → **Sincronizar ahora**.

## Apagarlo

- Rápido: en Netlify cambiar `LOGGRO_ENABLED` a `0` y volver a desplegar. Todo sigue funcionando como antes.
- Desde el panel: **Desconectar** (detiene la sincronización hasta pedir otro código).
- Borrar los datos: `drop table if exists public.loggro_reservas, public.loggro_sesion;`

## Cosas a confirmar con soporte de Loggro

- El token del código dura 1 hora sin uso. La sincronización cada 10 minutos lo mantiene vivo,
  pero si se cae hay que pedir otro código. Preguntar si hay token de larga duración o API Key que sirva para listar reservas.
- "Cada inicio de sesión invalida el anterior": confirmar que no saca a Beto de su app de Ayenda.
- Si el `id` de las reservas de la API es el mismo número de reserva que llega en los correos
  (`ayenda-<número>` en el calendario). La comparación asume que sí; si no, todo saldría como
  "no está en el calendario" y habría que ajustar el cruce.
- El servidor de pruebas necesita un usuario/hotel de prueba registrado allá.
