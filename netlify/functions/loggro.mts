// ============================================================
// Loggro / Ayenda PMS — MODO SOMBRA: endpoint para el panel admin.
// Solo responde a usuarios que iniciaron sesión en el panel (token de Supabase).
//
// POST /.netlify/functions/loggro  { action, ... }
//   estado           → configuración (sin secretos), sesión y prueba de conexión
//   enviar_codigo    → Loggro manda un código por SMS/WhatsApp al celular de Beto
//   validar_codigo   → { otp } guarda la sesión (token de 1 hora)
//   sincronizar      → copia las reservas de Loggro a loggro_reservas (solo lectura)
//   buscar_hotel     → lista hoteles del documento (requiere API Key)
//   disponibilidad   → { start_date, end_date, adults } cupos y tarifas (requiere API Key)
//   desconectar      → olvida la sesión
// Ver netlify/lib/loggro.mts para las reglas de seguridad y variables.
// ============================================================
import {
  SUPABASE_URL, SUPABASE_ANON_KEY, cfg, ventana, leerSesion, salud, enviarCodigo, validarCodigo,
  cerrarSesion, sincronizar, buscarHotel, disponibilidad, LoggroError,
} from '../lib/loggro.mts';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

async function usuarioDelPanel(req: Request) {
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer\s+\S+/.test(auth)) return null;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: auth } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return u?.id ? u : null;
}

const mascara = (tel: string) => (tel ? '•••' + tel.slice(-4) : '');

export default async (req: Request) => {
  if (req.method !== 'POST') return json(405, { error: 'Usa POST desde el panel.' });
  if (!(await usuarioDelPanel(req))) return json(401, { error: 'Inicia sesión en el panel.' });

  let body: any = {};
  try { body = await req.json(); } catch { /* vacío */ }
  const c = cfg();

  try {
    switch (body.action) {
      case 'estado': {
        let sesion = null, conexion: { ok: boolean; detalle: string } | null = null;
        try { const s = await leerSesion(); sesion = { conectado: !!s.token, desde: s.token_at, ultimo_ok: s.last_ok_at, ultima_sync: s.last_sync_at, ultimo_error: s.last_error }; }
        catch (e: any) { sesion = { conectado: false, ultimo_error: String(e?.message || e) }; }
        if (c.enabled) {
          try { const h = await salud(); conexion = { ok: true, detalle: typeof h === 'object' ? JSON.stringify(h).slice(0, 120) : String(h) }; }
          catch (e: any) { conexion = { ok: false, detalle: String(e?.message || e) }; }
        }
        return json(200, {
          encendido: c.enabled,
          servidor: c.produccion ? 'producción' : 'pruebas',
          base: c.base,
          celular: mascara(c.phone),
          tiene_documento: !!c.documento,
          tiene_api_key: !!c.apiKey,
          hotel_id: c.hotelId || null,
          clave_servicio: c.serviceKey,
          ventana: ventana(),
          sesion, conexion,
        });
      }
      case 'enviar_codigo':
        await enviarCodigo();
        return json(200, { ok: true, mensaje: `Código enviado al celular ${mascara(c.phone)} (SMS y WhatsApp). Si no llega en 2 minutos, vuelve a intentar.` });
      case 'validar_codigo':
        await validarCodigo(body.otp);
        return json(200, { ok: true, mensaje: 'Conectado con Loggro.' });
      case 'sincronizar': {
        const r = await sincronizar();
        return json(200, { ok: true, mensaje: `Sincronizadas ${r.total} reservas de Loggro.`, ...r });
      }
      case 'buscar_hotel':
        return json(200, { ok: true, hoteles: await buscarHotel() });
      case 'disponibilidad':
        return json(200, { ok: true, data: await disponibilidad(String(body.start_date || ''), String(body.end_date || ''), Number(body.adults || 1)) });
      case 'desconectar':
        await cerrarSesion();
        return json(200, { ok: true, mensaje: 'Sesión con Loggro cerrada.' });
      default:
        return json(400, { error: 'Acción desconocida.' });
    }
  } catch (e: any) {
    const status = e instanceof LoggroError && e.status ? (e.status >= 500 ? 502 : 400) : 400;
    return json(status, { error: String(e?.message || e) });
  }
};
